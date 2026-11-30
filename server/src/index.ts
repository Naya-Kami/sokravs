import express from 'express';
import { createServer, type Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import type {
  Room, Player, Chimera, PublicGameState, PublicPlayer, PublicRoomSummary,
  ServerToClientEvents, ClientToServerEvents, PartCard, GameMode, BotPersonality,
  ConnectionQuality, MvpAwards, GrailCard, SummonPreset, ReactionEmoji
} from './types';
import { HERO_CARDS, GRAIL_CARDS, CHAOS_GRAIL_CARDS, shuffle } from './data';
import { buildChimera, resolveBattle } from './gameLogic';
import { chooseSummonParts, chooseTargetPlayer, chooseBestStealPart } from './botAi';

export interface GameServerOptions {
  interceptTimeoutMs?: number;
  stealTimeoutMs?: number;
  disconnectTurnTimeoutMs?: number;
  turnTimeoutMs?: number | null;
  simultaneousTimeoutMs?: number;
  timerGraceMs?: number;
  botActionDelayMs?: number;
  maxRooms?: number;
  roomIdleTtlMs?: number;
  shuffleFn?: <T>(arr: T[]) => T[];
  discordTokenEndpoint?: string;
  allowedOrigins?: string[];
  quiet?: boolean;
}

export interface GameServerInstance {
  app: express.Express;
  httpServer: HttpServer;
  io: Server<ClientToServerEvents, ServerToClientEvents>;
  rooms: Map<string, Room>;
  close: () => Promise<void>;
}

const VALID_REACTIONS = new Set<ReactionEmoji>(['👏', '🔥', '😂', '😱', '👑']);
const BOT_NAMES: Record<BotPersonality, string[]> = {
  brawn: ['🤖剛腕ロボ・タケシ', '🤖脳筋AI・ブルータス'],
  wisdom: ['🤖参謀AI・ソクラテス改', '🤖電脳軍師・晴明'],
  chaos: ['🤖カオスAI・黒船', '🤖混沌ボット・タヌキ'],
};

function sanitizeAvatarUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, 256);
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function getConnectionQuality(player: Player): ConnectionQuality {
  if (player.isBot) return 'good';
  if (!player.connected) return 'offline';
  if (player.pingMs === undefined) return 'good';
  if (player.pingMs < 120) return 'good';
  if (player.pingMs < 280) return 'fair';
  return 'poor';
}

export function createGameServer(options: GameServerOptions = {}): GameServerInstance {
  const HAND_SIZE = 7;
  const INTERCEPT_TIMEOUT_MS = options.interceptTimeoutMs ?? 30000;
  const STEAL_TIMEOUT_MS = options.stealTimeoutMs ?? 20000;
  const DISCONNECT_TURN_TIMEOUT_MS = options.disconnectTurnTimeoutMs ?? 15000;
  const TURN_TIMEOUT_MS = options.turnTimeoutMs === undefined ? 45000 : options.turnTimeoutMs;
  const SIMULTANEOUS_TIMEOUT_MS = options.simultaneousTimeoutMs ?? 35000;
  const BOT_ACTION_DELAY_MS = options.botActionDelayMs ?? 650;
  const MAX_ROOMS = options.maxRooms ?? 100;
  const ROOM_IDLE_TTL_MS = options.roomIdleTtlMs ?? 2 * 60 * 60 * 1000;
  const shuffleCards = options.shuffleFn ?? shuffle;
  const discordTokenEndpoint = options.discordTokenEndpoint ?? 'https://discord.com/api/oauth2/token';
  const quiet = options.quiet ?? false;

  const getGraceMs = (baseTimeoutMs: number): number => {
    if (options.timerGraceMs !== undefined) return options.timerGraceMs;
    return baseTimeoutMs >= 5000 ? 2000 : 0;
  };

  const envOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const allowedOrigins = options.allowedOrigins ?? envOrigins;
  const corsOrigin = allowedOrigins.length > 0 ? allowedOrigins : '*';

  // -------------------------------------------------------
  // サーバー初期設定
  // -------------------------------------------------------
  const app = express();
  app.use(cors({ origin: corsOrigin }));
  app.use(express.json());
  const httpServer = createServer(app);
  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    cors: { origin: corsOrigin, methods: ['GET', 'POST'] },
  });

  const rooms = new Map<string, Room>();
  const roomTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const botTimers = new Map<string, ReturnType<typeof setTimeout>>();
  const socketToSpectatingRoom = new Map<string, string>();

  // 定期クリーンアップ（放置ルーム自動削除）
  const cleanupInterval = setInterval(() => {
    const now = Date.now();
    rooms.forEach((room, roomId) => {
      const hasConnectedHuman = room.players.some(p => !p.isBot && p.connected);
      if ((!hasConnectedHuman && room.spectators.length === 0) || now - room.lastActivityAt > ROOM_IDLE_TTL_MS) {
        clearRoomTimer(roomId);
        clearBotTimer(roomId);
        rooms.delete(roomId);
      }
    });
  }, 60 * 1000);
  if (typeof cleanupInterval.unref === 'function') {
    cleanupInterval.unref();
  }

  // -------------------------------------------------------
  // ユーティリティ
  // -------------------------------------------------------
  function clearRoomTimer(roomId: string) {
    const t = roomTimers.get(roomId);
    if (t) {
      clearTimeout(t);
      roomTimers.delete(roomId);
    }
  }

  function clearBotTimer(roomId: string) {
    const t = botTimers.get(roomId);
    if (t) {
      clearTimeout(t);
      botTimers.delete(roomId);
    }
  }

  function touchRoom(room: Room) {
    room.lastActivityAt = Date.now();
  }

  function addLog(room: Room, msg: string) {
    touchRoom(room);
    room.battleLog.push(msg);
    if (room.battleLog.length > 80) {
      room.battleLog.shift();
    }
    if (!quiet) {
      console.log(`[Room ${room.id}] ${msg}`);
    }
  }

  function isExtendedMode(mode: GameMode): boolean {
    return mode === 'chaos' || mode === 'simultaneous';
  }

  function buildChimeraForRoom(
    room: Room,
    right: PartCard,
    body: PartCard,
    left: PartCard,
    equipment?: PartCard | null,
    extra?: { isBluff?: boolean; shout?: string; summonerId?: string }
  ): Chimera {
    const extended = isExtendedMode(room.mode);
    return buildChimera(right, body, left, equipment, {
      applySynergies: extended,
      applyAging: room.mode === 'chaos',
      isBluff: extra?.isBluff,
      shout: extra?.shout,
      summonerId: extra?.summonerId,
    });
  }

  function maskBluffChimera(chimera: Chimera): Chimera {
    const maskedBody: PartCard = {
      ...chimera.body,
      originName: '覆面',
      partName: '・？？？・',
      might: 0,
      wisdom: 0,
      description: '（覆面召喚中：バトル開始まで正体と効果は秘密）',
      effect: '？？？',
      effectType: undefined,
      effectValue: undefined,
    };
    const maskedEquip: PartCard | null = chimera.equipment
      ? {
          ...chimera.equipment,
          originName: '覆面装備',
          partName: '【？？？】',
          might: 0,
          wisdom: 0,
          description: '（秘密の装備）',
          effect: '？？？',
          effectType: undefined,
          effectValue: undefined,
        }
      : null;
    return {
      ...chimera,
      body: maskedBody,
      equipment: maskedEquip,
      name: `${chimera.right.partName}・？？？・${chimera.left.partName}`,
      description: `${chimera.right.description}（正体不明のオーラを纏い、）${chimera.left.description}`,
      stats: { might: 0, wisdom: 0, total: 0 },
      ultimateName: '奥義【？？？】',
      synergies: [],
      badges: ['🎭 覆面召喚'],
      chronicle: '【情報統制中】バトルで正体が明かされるまで詳細は伏せられている。',
    };
  }

  function drawCards(room: Room, count: number): PartCard[] {
    const drawn: PartCard[] = [];
    for (let i = 0; i < count; i++) {
      if (room.deck.length === 0) {
        if (room.discardPile.length === 0) break;
        room.deck = shuffleCards([...room.discardPile]).map(c => ({ ...c, agedTurns: 0 }));
        room.discardPile = [];
        addLog(room, '山札が尽きたため、捨て札をシャッフルして山札を再構築！');
      }
      const card = room.deck.shift();
      if (card) drawn.push({ ...card, agedTurns: 0 });
    }
    return drawn;
  }

  function refillHandToLimit(room: Room, player: Player) {
    const need = HAND_SIZE - player.hand.length;
    if (need > 0) {
      player.hand.push(...drawCards(room, need));
    }
  }

  function discardChimeraParts(room: Room, chimera: Chimera) {
    room.discardPile.push(
      { ...chimera.right, agedTurns: 0 },
      { ...chimera.body, agedTurns: 0 },
      { ...chimera.left, agedTurns: 0 }
    );
    if (chimera.equipment) {
      room.discardPile.push({ ...chimera.equipment, agedTurns: 0 });
    }
  }

  function getRoomSummaries(): PublicRoomSummary[] {
    const list: PublicRoomSummary[] = [];
    rooms.forEach(room => {
      if (!room.isPublic) return;
      list.push({
        roomId: room.id,
        roomName: room.roomName || room.id,
        mode: room.mode,
        phase: room.phase,
        playerCount: room.players.length,
        maxPlayers: 4,
        spectatorCount: room.spectators.length,
      });
    });
    return list;
  }

  function broadcastRoomsList() {
    io.emit('rooms_list', getRoomSummaries());
  }

  function computeMvpAwards(room: Room): MvpAwards {
    let strongest: MvpAwards['strongest'] = null;
    let mostLiked: MvpAwards['mostLiked'] = null;
    let mostSteals: MvpAwards['mostSteals'] = null;

    for (const p of room.players) {
      if ((p.stealCount ?? 0) > 0 && (!mostSteals || (p.stealCount ?? 0) > mostSteals.count)) {
        mostSteals = { playerName: p.name, count: p.stealCount ?? 0 };
      }
      for (const c of p.hallOfFame) {
        if (!strongest || c.stats.total > strongest.total) {
          strongest = { playerName: p.name, chimeraName: c.name, total: c.stats.total };
        }
        const likes = c.likeCount ?? 0;
        if (likes > 0 && (!mostLiked || likes > mostLiked.likes)) {
          mostLiked = { playerName: p.name, chimeraName: c.name, likes };
        }
      }
    }
    return { strongest, mostLiked, mostSteals };
  }

  function createRoom(
    id: string,
    opts?: { mode?: GameMode; isPublic?: boolean; roomName?: string }
  ): Room {
    const mode = opts?.mode ?? 'standard';
    const deck = shuffleCards([...HERO_CARDS]);
    const grailPool = mode === 'chaos' ? [...GRAIL_CARDS, ...CHAOS_GRAIL_CARDS] : [...GRAIL_CARDS];
    const grailDeck = shuffleCards(grailPool);
    return {
      id,
      roomName: opts?.roomName || id,
      isPublic: Boolean(opts?.isPublic),
      mode,
      players: [],
      spectators: [],
      deck,
      discardPile: [],
      grailDeck,
      currentGrail: grailDeck[0] ?? null,
      phase: 'waiting',
      battleLog: ['ルームを作成しました。参加者を待っています...'],
      winner: null,
      isDraw: false,
      turnIndex: 0,
      turnNumber: 0,
      grailTurnsElapsed: 0,
      turnPlayerId: null,
      pendingAttackerId: null,
      pendingDefenderId: null,
      pendingChimera: null,
      defeatedPlayerIds: [],
      stealableParts: [],
      interceptDeadline: null,
      winTargetCount: 3,
      rematchVoterIds: [],
      bets: {},
      activeEvent: null,
      stateVersion: 1,
      lastActivityAt: Date.now(),
      customCards: [],
      simultaneousSubmissions: {},
    };
  }

  function toPublicState(room: Room, requesterId: string, isSpectator = false): PublicGameState {
    const myPlayer = isSpectator ? undefined : room.players.find(p => p.id === requesterId);
    const shouldMaskBluff =
      room.pendingChimera?.isBluff &&
      room.phase === 'intercept_wait' &&
      requesterId !== room.pendingAttackerId;

    return {
      roomId: room.id,
      roomName: room.roomName,
      isPublic: room.isPublic,
      mode: room.mode,
      phase: room.phase,
      players: room.players.map((p): PublicPlayer => ({
        id: p.id,
        name: p.name,
        avatarUrl: p.avatarUrl,
        handCount: p.hand.length,
        hallOfFame: p.hallOfFame,
        ready: p.ready,
        connected: p.connected,
        isBot: p.isBot,
        botPersonality: p.botPersonality,
        pingMs: p.pingMs,
        connectionQuality: getConnectionQuality(p),
        insuranceAvailable: p.insuranceAvailable ?? true,
        tributeUsed: p.tributeUsed ?? false,
        hasInterceptPreset: Boolean(p.interceptPreset),
        hasNextTurnQueue: Boolean(p.nextTurnQueue),
        timeBankMs: p.timeBankMs ?? 0,
        stealCount: p.stealCount ?? 0,
      })),
      spectators: room.spectators,
      isSpectator,
      currentGrail: room.currentGrail,
      grailDeckCount: room.grailDeck.length,
      deckCount: room.deck.length,
      discardPileCount: room.discardPile.length,
      battleLog: room.battleLog,
      winner: room.winner,
      isDraw: room.isDraw,
      turnPlayerId: room.turnPlayerId,
      turnNumber: room.turnNumber,
      grailTurnsElapsed: room.grailTurnsElapsed,
      pendingAttackerId: room.pendingAttackerId,
      pendingDefenderId: room.pendingDefenderId,
      pendingChimera: room.pendingChimera
        ? (shouldMaskBluff ? maskBluffChimera(room.pendingChimera) : room.pendingChimera)
        : null,
      defeatedPlayerIds: room.defeatedPlayerIds,
      stealableParts: !isSpectator && room.pendingAttackerId === requesterId ? room.stealableParts : [],
      interceptDeadline: room.interceptDeadline,
      winTargetCount: room.winTargetCount,
      rematchVoterIds: room.rematchVoterIds,
      myHand: myPlayer?.hand ?? [],
      serverTime: Date.now(),
      stateVersion: room.stateVersion,
      bets: room.bets,
      activeEvent: room.activeEvent,
      simultaneousSubmittedIds: Object.keys(room.simultaneousSubmissions),
      customCardsCount: room.customCards.length,
      mvpAwards: room.phase === 'game_over' ? computeMvpAwards(room) : undefined,
    };
  }

  function broadcastState(room: Room) {
    room.stateVersion += 1;
    touchRoom(room);
    room.players.forEach(p => {
      if (p.connected && !p.isBot) {
        io.to(p.id).emit('game_state', toPublicState(room, p.id, false));
      }
    });
    room.spectators.forEach(s => {
      io.to(s.id).emit('game_state', toPublicState(room, s.id, true));
    });
  }

  function canPlayerSummon(player: Player): boolean {
    const hasRight = player.hand.some(c => c.type === 'right_arm');
    const hasBody = player.hand.some(c => c.type === 'body');
    const hasLeft = player.hand.some(c => c.type === 'left_arm');
    return hasRight && hasBody && hasLeft;
  }

  function finishGameByScore(room: Room, reason: string) {
    clearRoomTimer(room.id);
    clearBotTimer(room.id);
    const maxHall = Math.max(...room.players.map(p => p.hallOfFame.length));
    const topByCount = room.players.filter(p => p.hallOfFame.length === maxHall);

    let winners = topByCount;
    if (topByCount.length > 1) {
      const scoreOf = (p: Player) => p.hallOfFame.reduce((sum, c) => sum + c.stats.total, 0);
      const maxTotal = Math.max(...topByCount.map(scoreOf));
      winners = topByCount.filter(p => scoreOf(p) === maxTotal);
    }

    room.phase = 'game_over';
    room.pendingAttackerId = null;
    room.pendingDefenderId = null;
    room.pendingChimera = null;
    room.interceptDeadline = null;
    room.rematchVoterIds = [];
    room.bets = {};

    if (winners.length === 1) {
      room.isDraw = false;
      room.winner = winners[0].name;
      addLog(room, `🏆 ${reason}のため、${room.winner} の勝利！`);
    } else {
      room.isDraw = true;
      room.winner = winners.map(p => p.name).join('・');
      addLog(room, `🤝 ${reason}のため、${room.winner} の引き分け！`);
    }
    broadcastRoomsList();
  }

  function awardBetRewards(room: Room, actualWinner: 'attacker' | 'defender' | 'draw' | 'walkover') {
    const mapped = actualWinner === 'walkover' ? 'attacker' : actualWinner;
    const entries = Object.entries(room.bets);
    if (entries.length === 0) return;

    for (const [voterId, pick] of entries) {
      if (pick !== mapped) continue;
      const voter = room.players.find(p => p.id === voterId);
      if (voter) {
        voter.pendingBonusDraws = (voter.pendingBonusDraws ?? 0) + 1;
        addLog(room, `🎯 予想的中！${voter.name} は次のターン開始時に追加ドロー+1を獲得！`);
      }
    }
    room.bets = {};
  }

  function extractPartsFromHand(
    hand: PartCard[],
    rightId: string,
    bodyId: string,
    leftId: string,
    equipmentId?: string | null
  ): { right: PartCard; body: PartCard; left: PartCard; equipment: PartCard | null } | null {
    const right = hand.find(c => c.id === rightId && c.type === 'right_arm');
    const body = hand.find(c => c.id === bodyId && c.type === 'body');
    const left = hand.find(c => c.id === leftId && c.type === 'left_arm');
    if (!right || !body || !left) return null;

    let equipment: PartCard | null = null;
    if (equipmentId) {
      equipment = hand.find(c => c.id === equipmentId && c.type === 'equipment') ?? null;
      if (!equipment) return null;
    }

    const usedIds = new Set([right.id, body.id, left.id, ...(equipment ? [equipment.id] : [])]);
    const expectedSize = equipment ? 4 : 3;
    if (usedIds.size !== expectedSize) return null;

    return { right, body, left, equipment };
  }

  function applyTimeBankReward(player: Player, deadline: number | null) {
    if (!deadline || player.isBot) return;
    const remaining = deadline - Date.now();
    if (remaining >= 10000) {
      // 素早く操作したら +5秒 貯金（最大30秒）
      player.timeBankMs = Math.min(30000, (player.timeBankMs ?? 0) + 5000);
    }
  }

  // -------------------------------------------------------
  // AIボット / 自動進行スケジューラ
  // -------------------------------------------------------
  function scheduleBotOrAutoAction(room: Room) {
    clearBotTimer(room.id);
    if (room.phase === 'waiting' || room.phase === 'game_over') return;

    if (room.phase === 'simultaneous_pick') {
      const bots = room.players.filter(p => p.isBot && !room.simultaneousSubmissions[p.id]);
      if (bots.length === 0) return;
      const timer = setTimeout(() => {
        const r = rooms.get(room.id);
        if (!r || r.phase !== 'simultaneous_pick') return;
        for (const bot of r.players) {
          if (!bot.isBot || r.simultaneousSubmissions[bot.id]) continue;
          const chosen = chooseSummonParts(bot.hand, r.currentGrail, bot.botPersonality ?? 'brawn', {
            applySynergies: true,
          });
          if (chosen) {
            const usedIds = new Set([chosen.right.id, chosen.body.id, chosen.left.id, ...(chosen.equipment ? [chosen.equipment.id] : [])]);
            bot.hand = bot.hand.filter(c => !usedIds.has(c.id));
            r.simultaneousSubmissions[bot.id] = {
              playerId: bot.id,
              chimera: buildChimeraForRoom(r, chosen.right, chosen.body, chosen.left, chosen.equipment, { summonerId: bot.id }),
            };
          } else {
            r.simultaneousSubmissions[bot.id] = {
              playerId: bot.id,
              chimera: null,
              keepCardId: bot.hand[0]?.id ?? null,
            };
          }
        }
        tryResolveSimultaneous(r);
      }, BOT_ACTION_DELAY_MS);
      botTimers.set(room.id, timer);
      return;
    }

    if (room.phase === 'player_action' && room.turnPlayerId) {
      const tp = room.players.find(p => p.id === room.turnPlayerId);
      if (!tp) return;

      // 事前予約キューがある接続中プレイヤーは即自動実行
      if (!tp.isBot && tp.connected && tp.nextTurnQueue) {
        const queue = tp.nextTurnQueue;
        tp.nextTurnQueue = null;
        const timer = setTimeout(() => {
          const r = rooms.get(room.id);
          if (!r || r.phase !== 'player_action' || r.turnPlayerId !== tp.id) return;
          const target = r.players.find(pl => pl.id === queue.targetId && pl.id !== tp.id) ?? chooseTargetPlayer(r, tp);
          const parts = extractPartsFromHand(tp.hand, queue.rightId, queue.bodyId, queue.leftId, queue.equipmentId);
          if (target && parts) {
            performSummon(r, tp, target, parts, Boolean(queue.isBluff), queue.shout);
          } else {
            addLog(r, `⚠️ ${tp.name} の予約召喚は条件不一致のため解除されました`);
            broadcastState(r);
          }
        }, 180);
        botTimers.set(room.id, timer);
        return;
      }

      if (tp.isBot) {
        const timer = setTimeout(() => {
          const r = rooms.get(room.id);
          if (!r || r.phase !== 'player_action' || r.turnPlayerId !== tp.id) return;
          const chosen = chooseSummonParts(tp.hand, r.currentGrail, tp.botPersonality ?? 'brawn', {
            applySynergies: isExtendedMode(r.mode),
            applyAging: r.mode === 'chaos',
          });
          const target = chooseTargetPlayer(r, tp);
          if (chosen && target) {
            performSummon(r, tp, target, chosen, tp.botPersonality === 'chaos' && Math.random() < 0.3, 'AI演算完了！');
          } else {
            performExchangeHand(r, tp, tp.hand[0]?.id ?? null);
          }
        }, BOT_ACTION_DELAY_MS);
        botTimers.set(room.id, timer);
      }
      return;
    }

    if (room.phase === 'intercept_wait' && room.pendingDefenderId) {
      const def = room.players.find(p => p.id === room.pendingDefenderId);
      if (!def) return;

      // 事前予約セット済みの場合は即応（またはボット）
      if (def.isBot) {
        const timer = setTimeout(() => {
          const r = rooms.get(room.id);
          if (!r || r.phase !== 'intercept_wait' || r.pendingDefenderId !== def.id) return;
          const chosen = chooseSummonParts(def.hand, r.currentGrail, def.botPersonality ?? 'brawn', {
            applySynergies: isExtendedMode(r.mode),
            applyAging: r.mode === 'chaos',
          });
          if (chosen) {
            performIntercept(r, def, chosen, false, '迎撃システム起動！');
          } else {
            resolveForfeit(r, def.id);
          }
        }, BOT_ACTION_DELAY_MS);
        botTimers.set(room.id, timer);
      } else if (def.connected && def.interceptPreset) {
        const preset = def.interceptPreset;
        def.interceptPreset = null;
        const timer = setTimeout(() => {
          const r = rooms.get(room.id);
          if (!r || r.phase !== 'intercept_wait' || r.pendingDefenderId !== def.id) return;
          const parts = extractPartsFromHand(def.hand, preset.rightId, preset.bodyId, preset.leftId, preset.equipmentId);
          if (parts) {
            addLog(r, `⚡ ${def.name} の「事前予約キメラ」が自動迎撃！`);
            performIntercept(r, def, parts, Boolean(preset.isBluff), preset.shout);
          } else {
            broadcastState(r);
          }
        }, 250);
        botTimers.set(room.id, timer);
      }
      return;
    }

    if (room.phase === 'steal_part' && room.pendingAttackerId) {
      const att = room.players.find(p => p.id === room.pendingAttackerId);
      if (att?.isBot && room.stealableParts.length > 0) {
        const timer = setTimeout(() => {
          const r = rooms.get(room.id);
          if (!r || r.phase !== 'steal_part' || r.stealableParts.length === 0) return;
          const pick = chooseBestStealPart(r.stealableParts, r.currentGrail) ?? r.stealableParts[0];
          finalizeStealPart(r, pick.id, false);
        }, BOT_ACTION_DELAY_MS);
        botTimers.set(room.id, timer);
      }
    }
  }

  function scheduleTurnTimers(room: Room) {
    if (room.phase !== 'player_action' || !room.turnPlayerId) return;
    const current = room.players.find(p => p.id === room.turnPlayerId);
    if (!current) return;

    clearRoomTimer(room.id);

    // 切断中の人間プレイヤー: 15秒待ってからスキップ（またはカオス/AI代打）
    if (!current.connected && !current.isBot) {
      const turnId = current.id;
      room.interceptDeadline = Date.now() + DISCONNECT_TURN_TIMEOUT_MS;
      const timer = setTimeout(() => {
        const r = rooms.get(room.id);
        if (!r || r.phase !== 'player_action' || r.turnPlayerId !== turnId) return;
        const p = r.players.find(pl => pl.id === turnId);
        if (!p || p.connected) return;
        if (isExtendedMode(r.mode)) {
          const chosen = chooseSummonParts(p.hand, r.currentGrail, 'brawn', { applySynergies: true });
          const target = chooseTargetPlayer(r, p);
          if (chosen && target) {
            addLog(r, `🤖 ${p.name} は切断中のためスマートAIが代打召喚！`);
            performSummon(r, p, target, chosen, false, 'AI代打！');
            return;
          }
        }
        addLog(r, `⏭️ ${p.name} は切断中のためターンをスキップしました`);
        advanceTurn(r);
      }, DISCONNECT_TURN_TIMEOUT_MS);
      roomTimers.set(room.id, timer);
      return;
    }

    // 接続中の人間プレイヤー用ターン制限時間（持ち時間貯金込み）
    if (!current.isBot && TURN_TIMEOUT_MS !== null && TURN_TIMEOUT_MS > 0) {
      const bank = current.timeBankMs ?? 0;
      const displayWait = TURN_TIMEOUT_MS + bank;
      const grace = getGraceMs(displayWait);
      room.interceptDeadline = Date.now() + displayWait;
      const turnId = current.id;
      const timer = setTimeout(() => {
        const r = rooms.get(room.id);
        if (!r || r.phase !== 'player_action' || r.turnPlayerId !== turnId) return;
        const p = r.players.find(pl => pl.id === turnId);
        if (!p) return;
        p.timeBankMs = 0;
        addLog(r, `⌛ 時間切れ！${p.name} は手札を1枚残して自動交換した`);
        performExchangeHand(r, p, p.hand[0]?.id ?? null);
      }, displayWait + grace);
      roomTimers.set(room.id, timer);
    } else {
      room.interceptDeadline = null;
    }
  }

  // -------------------------------------------------------
  // ゲーム開始・進行制御
  // -------------------------------------------------------
  function startGame(room: Room) {
    clearRoomTimer(room.id);
    clearBotTimer(room.id);
    const customPool = room.customCards.map(c => ({ ...c, agedTurns: 0 }));
    room.deck = shuffleCards([...HERO_CARDS, ...customPool]).map(c => ({ ...c, agedTurns: 0 }));
    room.discardPile = [];
    const grailPool = room.mode === 'chaos' ? [...GRAIL_CARDS, ...CHAOS_GRAIL_CARDS] : [...GRAIL_CARDS];
    room.grailDeck = shuffleCards(grailPool);
    room.currentGrail = room.grailDeck[0] ?? null;
    room.battleLog = ['ゲームスタート！'];
    room.winner = null;
    room.isDraw = false;
    room.turnIndex = 0;
    room.turnNumber = 1;
    room.grailTurnsElapsed = 0;
    room.pendingAttackerId = null;
    room.pendingDefenderId = null;
    room.pendingChimera = null;
    room.defeatedPlayerIds = [];
    room.stealableParts = [];
    room.interceptDeadline = null;
    room.rematchVoterIds = [];
    room.bets = {};
    room.activeEvent = null;
    room.simultaneousSubmissions = {};
    room.winTargetCount = room.players.length <= 2 ? 3 : 2;

    room.players.forEach(p => {
      p.hallOfFame = [];
      p.hand = drawCards(room, HAND_SIZE);
      p.ready = false;
      p.insuranceAvailable = true;
      p.tributeUsed = false;
      p.interceptPreset = null;
      p.nextTurnQueue = null;
      p.timeBankMs = 0;
      p.stealCount = 0;
      p.pendingBonusDraws = 0;
    });

    if (room.currentGrail) {
      addLog(room, `最初の聖杯:「${room.currentGrail.name}」（${room.currentGrail.description}）`);
    }
    addLog(room, `勝利条件: 殿堂入り ${room.winTargetCount} 体達成で優勝！`);

    if (room.mode === 'simultaneous') {
      startSimultaneousRound(room);
      return;
    }

    room.phase = 'player_action';
    room.turnPlayerId = room.players[0].id;
    const firstPlayer = room.players[0];
    firstPlayer.hand.push(...drawCards(room, 1));
    addLog(room, `▶ ${firstPlayer.name} のターン！（山札から1枚ドロー）`);

    scheduleTurnTimers(room);
    broadcastState(room);
    scheduleBotOrAutoAction(room);
    broadcastRoomsList();
  }

  function startSimultaneousRound(room: Room) {
    clearRoomTimer(room.id);
    clearBotTimer(room.id);
    room.phase = 'simultaneous_pick';
    room.turnPlayerId = null;
    room.simultaneousSubmissions = {};
    room.players.forEach(p => {
      refillHandToLimit(room, p);
    });
    const grace = getGraceMs(SIMULTANEOUS_TIMEOUT_MS);
    room.interceptDeadline = Date.now() + SIMULTANEOUS_TIMEOUT_MS;
    addLog(room, `⚡ ラウンド${room.turnNumber} 同時召喚スタート！全員一斉にキメラを組んで出撃せよ！`);

    const timer = setTimeout(() => {
      const r = rooms.get(room.id);
      if (!r || r.phase !== 'simultaneous_pick') return;
      for (const p of r.players) {
        if (!r.simultaneousSubmissions[p.id]) {
          const chosen = chooseSummonParts(p.hand, r.currentGrail, 'brawn', { applySynergies: true });
          if (chosen) {
            const usedIds = new Set([chosen.right.id, chosen.body.id, chosen.left.id, ...(chosen.equipment ? [chosen.equipment.id] : [])]);
            p.hand = p.hand.filter(c => !usedIds.has(c.id));
            r.simultaneousSubmissions[p.id] = {
              playerId: p.id,
              chimera: buildChimeraForRoom(r, chosen.right, chosen.body, chosen.left, chosen.equipment, { summonerId: p.id }),
            };
          } else {
            r.simultaneousSubmissions[p.id] = { playerId: p.id, chimera: null, keepCardId: p.hand[0]?.id ?? null };
          }
        }
      }
      tryResolveSimultaneous(r);
    }, SIMULTANEOUS_TIMEOUT_MS + grace);
    roomTimers.set(room.id, timer);

    broadcastState(room);
    scheduleBotOrAutoAction(room);
  }

  function tryResolveSimultaneous(room: Room) {
    if (room.phase !== 'simultaneous_pick') return;
    const allSubmitted = room.players.every(p => Boolean(room.simultaneousSubmissions[p.id]));
    if (!allSubmitted) {
      broadcastState(room);
      return;
    }

    clearRoomTimer(room.id);
    clearBotTimer(room.id);
    const grail = room.currentGrail;
    if (!grail) return;

    const activeEntries: Array<{ player: Player; chimera: Chimera }> = [];
    for (const p of room.players) {
      const sub = room.simultaneousSubmissions[p.id];
      if (!sub?.chimera) {
        // 手札交換
        const keep = sub?.keepCardId ? p.hand.find(c => c.id === sub.keepCardId) : null;
        const discarded = p.hand.filter(c => !keep || c.id !== keep.id);
        room.discardPile.push(...discarded.map(c => ({ ...c, agedTurns: 0 })));
        p.hand = keep ? [keep] : [];
        refillHandToLimit(room, p);
        addLog(room, `🔄 ${p.name} はパスして手札を交換した`);
      } else {
        activeEntries.push({ player: p, chimera: sub.chimera });
      }
    }

    if (activeEntries.length === 0) {
      addLog(room, '全員がパス！次のラウンドへ進みます');
      room.turnNumber += 1;
      startSimultaneousRound(room);
      return;
    }

    // 順位決定（総当たり勝ち数＋最終決戦）
    let champion = activeEntries[0];
    for (let i = 1; i < activeEntries.length; i++) {
      const challenger = activeEntries[i];
      const res = resolveBattle(
        champion.chimera,
        challenger.chimera,
        grail,
        champion.player.name,
        challenger.player.name,
        {
          applySynergies: true,
          enableNemesis: true,
          attackerHallCount: champion.player.hallOfFame.length,
          defenderHallCount: challenger.player.hallOfFame.length,
        }
      );
      io.in(room.id).emit('battle_result', res);
      if (res.winner === 'defender') {
        discardChimeraParts(room, champion.chimera);
        champion = challenger;
      } else if (res.winner === 'attacker') {
        discardChimeraParts(room, challenger.chimera);
      } else {
        discardChimeraParts(room, challenger.chimera);
      }
    }

    champion.player.hallOfFame.push(champion.chimera);
    champion.player.stealCount = (champion.player.stealCount ?? 0) + 1;
    addLog(room, `🏆 一斉バトル制覇！${champion.player.name} の「${champion.chimera.name}」が聖杯「${grail.name}」を獲得！`);
    advanceGrail(room);
    if (checkWinner(room)) {
      broadcastState(room);
      return;
    }
    room.turnNumber += 1;
    startSimultaneousRound(room);
  }

  function tryStartRematchIfAllAgreed(room: Room): boolean {
    if (room.phase !== 'game_over') return false;
    const connectedHumans = room.players.filter(p => !p.isBot && p.connected);
    const connectedIds = new Set(connectedHumans.map(p => p.id));
    room.rematchVoterIds = room.rematchVoterIds.filter(id => connectedIds.has(id));

    const totalConnected = room.players.filter(p => p.connected);
    if (totalConnected.length < 2 || connectedHumans.length === 0) return false;
    const allAgreed = connectedHumans.every(p => room.rematchVoterIds.includes(p.id));
    if (!allAgreed) return false;

    const droppedCount = room.players.length - totalConnected.length;
    room.players = totalConnected;
    room.rematchVoterIds = [];
    if (droppedCount > 0) {
      addLog(room, `🔁 切断中の ${droppedCount} 人を除外し、接続中の ${room.players.length} 人で再戦を開始します！`);
    } else {
      addLog(room, `🔁 全員が再戦に同意しました！新しいゲームを開始します！`);
    }
    startGame(room);
    return true;
  }

  function advanceGrail(room: Room) {
    room.grailDeck.shift();
    room.grailTurnsElapsed = 0;
    room.currentGrail = room.grailDeck[0] ?? null;
    if (room.currentGrail) {
      addLog(room, `次の聖杯が公開された:「${room.currentGrail.name}」（${room.currentGrail.description}）`);
    } else {
      addLog(room, 'すべての聖杯が尽きた！');
    }
  }

  function checkWinner(room: Room): boolean {
    const winner = room.players.find(p => p.hallOfFame.length >= room.winTargetCount);
    if (winner) {
      clearRoomTimer(room.id);
      clearBotTimer(room.id);
      room.winner = winner.name;
      room.isDraw = false;
      room.phase = 'game_over';
      room.pendingAttackerId = null;
      room.pendingDefenderId = null;
      room.pendingChimera = null;
      room.interceptDeadline = null;
      room.rematchVoterIds = [];
      room.bets = {};
      addLog(room, `🏆 ${winner.name} が ${room.winTargetCount} 体を殿堂入りさせて優勝しました！`);
      broadcastRoomsList();
      return true;
    }
    if (!room.currentGrail) {
      finishGameByScore(room, '聖杯切れ');
      return true;
    }
    return false;
  }

  function maybeTriggerChaosTurnEffects(room: Room) {
    if (room.mode !== 'chaos') return;
    room.activeEvent = null;
    room.grailTurnsElapsed += 1;

    // 3ターン経過で聖杯が突然変異（膠着打破）
    if (room.grailTurnsElapsed >= 3 && room.grailDeck.length > 1) {
      room.grailTurnsElapsed = 0;
      const oldGrail = room.grailDeck.shift();
      if (oldGrail) room.grailDeck.push(oldGrail);
      room.currentGrail = room.grailDeck[0] ?? null;
      if (room.currentGrail) {
        room.activeEvent = `⚡ 聖杯突然変異！「${room.currentGrail.name}」に変化！`;
        addLog(room, room.activeEvent);
      }
    }

    // 5ターンごとに時空の歪み（黒船左腕回し）
    if (room.turnNumber > 1 && room.turnNumber % 5 === 0 && room.players.length >= 2) {
      const leftIndices = room.players.map(p => p.hand.findIndex(c => c.type === 'left_arm'));
      if (leftIndices.every(i => i >= 0)) {
        const extracted = room.players.map((p, idx) => p.hand.splice(leftIndices[idx], 1)[0]);
        for (let i = 0; i < room.players.length; i++) {
          const nextIdx = (i + 1) % room.players.length;
          room.players[nextIdx].hand.push(extracted[i]);
        }
        room.activeEvent = '🚢 時空イベント【黒船来航】！全員の左腕パーツが右隣のプレイヤーへ渡った！';
        addLog(room, room.activeEvent);
      }
    }
  }

  function advanceTurn(room: Room) {
    clearRoomTimer(room.id);
    clearBotTimer(room.id);

    // 前のターンプレイヤーの手札を7枚まで補充
    const prevPlayer = room.players.find(p => p.id === room.turnPlayerId);
    if (prevPlayer && prevPlayer.hand.length < HAND_SIZE) {
      const before = prevPlayer.hand.length;
      refillHandToLimit(room, prevPlayer);
      addLog(room, `${prevPlayer.name} はターン終了時に手札を7枚まで補充（+${prevPlayer.hand.length - before}枚）`);
    }

    // カオスモード時：手札の熟成カウントを進める
    if (room.mode === 'chaos') {
      room.players.forEach(p => {
        p.hand.forEach(c => {
          c.agedTurns = (c.agedTurns ?? 0) + 1;
        });
      });
    }

    // 山札・捨て札が完全枯渇し、かつ誰も召喚できない場合は判定終了
    if (room.deck.length === 0 && room.discardPile.length === 0 && !room.players.some(canPlayerSummon)) {
      finishGameByScore(room, '山札・捨て札枯渇により召喚不能');
      broadcastState(room);
      return;
    }

    room.pendingAttackerId = null;
    room.pendingDefenderId = null;
    room.pendingChimera = null;
    room.defeatedPlayerIds = [];
    room.stealableParts = [];
    room.interceptDeadline = null;
    room.bets = {};
    room.phase = 'player_action';
    room.turnNumber += 1;

    maybeTriggerChaosTurnEffects(room);

    // 接続中（またはボット）の次のプレイヤーを優先
    let nextIdx = (room.turnIndex + 1) % room.players.length;
    for (let i = 0; i < room.players.length; i++) {
      const candidateIdx = (room.turnIndex + 1 + i) % room.players.length;
      if (room.players[candidateIdx].connected) {
        nextIdx = candidateIdx;
        break;
      }
    }
    room.turnIndex = nextIdx;
    const nextPlayer = room.players[room.turnIndex];
    room.turnPlayerId = nextPlayer.id;

    // 次のターンプレイヤーが1枚ドロー（＋勝敗予想的中ボーナスドロー）
    const bonusDraws = nextPlayer.pendingBonusDraws ?? 0;
    nextPlayer.pendingBonusDraws = 0;
    nextPlayer.hand.push(...drawCards(room, 1 + bonusDraws));
    addLog(
      room,
      bonusDraws > 0
        ? `▶ ${nextPlayer.name} のターン！（1枚ドロー ＋ 予想的中ボーナス+${bonusDraws}枚！）`
        : `▶ ${nextPlayer.name} のターン！（山札から1枚ドロー）`
    );

    scheduleTurnTimers(room);
    broadcastState(room);
    scheduleBotOrAutoAction(room);
  }

  // -------------------------------------------------------
  // 迎え撃ち・勝ち抜きバトル制御
  // -------------------------------------------------------
  function moveToInterceptWait(room: Room, defenderId: string) {
    clearRoomTimer(room.id);
    clearBotTimer(room.id);
    const defender = room.players.find(p => p.id === defenderId);
    if (!defender) return;

    room.phase = 'intercept_wait';
    room.pendingDefenderId = defenderId;
    room.bets = {};

    // 切断中のプレイヤーに迎え撃つ場合は5秒のみ待機して迅速に解決
    const effectiveWaitMs = !defender.connected && !defender.isBot
      ? Math.min(5000, INTERCEPT_TIMEOUT_MS)
      : INTERCEPT_TIMEOUT_MS + ((defender.pingMs ?? 0) >= 200 ? 3000 : 0);
    const graceMs = getGraceMs(effectiveWaitMs);

    room.interceptDeadline = Date.now() + effectiveWaitMs;

    addLog(room, `🛡️ ${defender.name} に攻撃！迎え撃つか不戦敗（降参）を選択してください`);
    broadcastState(room);
    scheduleBotOrAutoAction(room);

    const timer = setTimeout(() => {
      const r = rooms.get(room.id);
      if (!r || r.phase !== 'intercept_wait' || r.pendingDefenderId !== defenderId) return;

      // 九死に一生（通信保護チケット）: 1試合1回だけ自動最強防衛！
      if ((defender.insuranceAvailable ?? true) && canPlayerSummon(defender)) {
        const autoParts = chooseSummonParts(defender.hand, r.currentGrail, 'brawn', {
          applySynergies: isExtendedMode(r.mode),
          applyAging: r.mode === 'chaos',
        });
        if (autoParts) {
          defender.insuranceAvailable = false;
          addLog(r, `🛟 九死に一生チケット発動！時間切れのため ${defender.name} の自動防衛キメラが出撃！`);
          performIntercept(r, defender, autoParts, false, '緊急自動防衛！');
          return;
        }
      }

      addLog(r, `⌛ 時間切れ！${defender.name} は迎え撃てず不戦敗となった！`);
      resolveForfeit(r, defenderId);
    }, effectiveWaitMs + graceMs);
    roomTimers.set(room.id, timer);
  }

  function resolveForfeit(room: Room, defenderId: string) {
    clearRoomTimer(room.id);
    clearBotTimer(room.id);
    const attacker = room.players.find(p => p.id === room.pendingAttackerId);
    const defender = room.players.find(p => p.id === defenderId);
    if (!attacker || !defender || !room.pendingChimera) return;

    const revealedAttacker = { ...room.pendingChimera, isBluff: false };
    room.pendingChimera = revealedAttacker;

    const log: string[] = [`${defender.name} は召喚できず不戦敗！`];
    if (defender.hand.length > 0) {
      const idx = Math.floor(Math.random() * defender.hand.length);
      const stolen = defender.hand.splice(idx, 1)[0];
      attacker.hand.push(stolen);
      attacker.stealCount = (attacker.stealCount ?? 0) + 1;
      log.push(`${attacker.name} は ${defender.name} の手札から「${stolen.partName}」を奪った！`);
    } else {
      log.push(`${defender.name} の手札が0枚のため奪えなかった。`);
    }
    log.forEach(l => addLog(room, l));

    awardBetRewards(room, 'walkover');

    const now = Date.now();
    const grail = room.currentGrail;
    io.in(room.id).emit('battle_result', {
      id: `battle-${now}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: now,
      attackerName: attacker.name,
      defenderName: defender.name,
      attackerChimera: revealedAttacker,
      defenderChimera: null,
      winner: 'walkover',
      log,
      breakdown: grail ? {
        grailName: grail.name,
        grailRuleType: grail.ruleType,
        grailDescription: grail.description,
        attackerBase: {
          might: revealedAttacker.stats.might,
          wisdom: revealedAttacker.stats.wisdom,
        },
        defenderBase: null,
        attackerFinal: {
          might: revealedAttacker.stats.might,
          wisdom: revealedAttacker.stats.wisdom,
        },
        defenderFinal: null,
        attackerScore: null,
        defenderScore: null,
        effectsNegatedByGrail: grail.ruleType === 'no_effect_might' || grail.ruleType === 'no_effect_wisdom',
        attackerEffectsNegated: false,
        defenderEffectsNegated: false,
      } : undefined,
    });

    handleAttackerWinStep(room, defenderId);
  }

  function handleAttackerWinStep(room: Room, beatenPlayerId: string) {
    if (!room.defeatedPlayerIds.includes(beatenPlayerId)) {
      room.defeatedPlayerIds.push(beatenPlayerId);
    }
    const attacker = room.players.find(p => p.id === room.pendingAttackerId);
    if (!attacker || !room.pendingChimera) return;

    const attackerIdx = room.players.findIndex(p => p.id === attacker.id);
    let nextTarget: Player | null = null;
    for (let offset = 1; offset < room.players.length; offset++) {
      const candidate = room.players[(attackerIdx + offset) % room.players.length];
      if (candidate.id !== attacker.id && !room.defeatedPlayerIds.includes(candidate.id)) {
        nextTarget = candidate;
        break;
      }
    }

    if (nextTarget) {
      addLog(room, `🔥 勝ち抜きバトル継続！${attacker.name} の「${room.pendingChimera.name}」が ${nextTarget.name} へ迫る！`);
      moveToInterceptWait(room, nextTarget.id);
    } else {
      attacker.hallOfFame.push(room.pendingChimera);
      addLog(room, `🏆 全員撃破！${attacker.name} の「${room.pendingChimera.name}」が聖杯「${room.currentGrail?.name ?? ''}」を獲得して殿堂入り！`);
      advanceGrail(room);
      if (checkWinner(room)) {
        broadcastState(room);
      } else {
        advanceTurn(room);
      }
    }
  }

  function finalizeStealPart(room: Room, cardId: string, equipImmediately = false) {
    clearRoomTimer(room.id);
    clearBotTimer(room.id);
    const attacker = room.players.find(p => p.id === room.pendingAttackerId);
    const defenderId = room.pendingDefenderId;
    if (!attacker || !defenderId) return;

    const targetIdx = room.stealableParts.findIndex(c => c.id === cardId);
    const stolenIdx = targetIdx >= 0 ? targetIdx : 0;
    const stolen = room.stealableParts.splice(stolenIdx, 1)[0];

    if (stolen) {
      attacker.stealCount = (attacker.stealCount ?? 0) + 1;
      if (equipImmediately && room.pendingChimera) {
        // 現地調達：現在のキメラの同部位と即座に入れ替え！
        const cur = room.pendingChimera;
        let replaced: PartCard | null = null;
        let nextRight = cur.right;
        let nextBody = cur.body;
        let nextLeft = cur.left;
        let nextEquip = cur.equipment ?? null;

        if (stolen.type === 'right_arm') { replaced = cur.right; nextRight = stolen; }
        else if (stolen.type === 'body') { replaced = cur.body; nextBody = stolen; }
        else if (stolen.type === 'left_arm') { replaced = cur.left; nextLeft = stolen; }
        else if (stolen.type === 'equipment') { replaced = cur.equipment ?? null; nextEquip = stolen; }

        if (replaced) room.discardPile.push({ ...replaced, agedTurns: 0 });
        const rebuilt = buildChimeraForRoom(room, nextRight, nextBody, nextLeft, nextEquip, {
          shout: cur.shout,
          summonerId: attacker.id,
        });
        rebuilt.einsteinUsed = cur.einsteinUsed;
        rebuilt.likeCount = cur.likeCount ?? 0;
        room.pendingChimera = rebuilt;
        addLog(room, `🔧 現地調達！${attacker.name} は奪った「${stolen.partName}」をそのまま合体させ「${rebuilt.name}」へ進化！`);
      } else {
        attacker.hand.push({ ...stolen, agedTurns: 0 });
        addLog(room, `🎁 ${attacker.name} は勝利報酬として相手の「${stolen.partName}」を奪って手札に加えた！`);
      }
    }
    if (room.stealableParts.length > 0) {
      room.discardPile.push(...room.stealableParts.map(c => ({ ...c, agedTurns: 0 })));
    }
    room.stealableParts = [];

    handleAttackerWinStep(room, defenderId);
  }

  function performExchangeHand(room: Room, player: Player, keepCardId: string | null) {
    let keptCard: PartCard | null = null;
    if (keepCardId) {
      keptCard = player.hand.find(c => c.id === keepCardId) ?? null;
    }

    const discarded = player.hand.filter(c => !keptCard || c.id !== keptCard.id);
    room.discardPile.push(...discarded.map(c => ({ ...c, agedTurns: 0 })));
    player.hand = keptCard ? [keptCard] : [];

    refillHandToLimit(room, player);
    addLog(
      room,
      keptCard
        ? `🔄 ${player.name} は「${keptCard.partName}」を残して手札をすべて交換した！`
        : `🔄 ${player.name} は手札を7枚引き直した！`
    );

    advanceTurn(room);
  }

  function performSummon(
    room: Room,
    attacker: Player,
    defender: Player,
    parts: { right: PartCard; body: PartCard; left: PartCard; equipment: PartCard | null },
    isBluff = false,
    shout?: string
  ) {
    applyTimeBankReward(attacker, room.interceptDeadline);

    const usedIds = new Set([parts.right.id, parts.body.id, parts.left.id, ...(parts.equipment ? [parts.equipment.id] : [])]);
    attacker.hand = attacker.hand.filter(c => !usedIds.has(c.id));

    const chimera = buildChimeraForRoom(room, parts.right, parts.body, parts.left, parts.equipment, {
      isBluff,
      shout,
      summonerId: attacker.id,
    });
    room.pendingChimera = chimera;
    room.pendingAttackerId = attacker.id;
    room.defeatedPlayerIds = [];
    room.stealableParts = [];

    addLog(
      room,
      isBluff
        ? `🎭 ${attacker.name} が覆面キメラ「${chimera.right.partName}・？？？・${chimera.left.partName}」を召喚し、${defender.name} に攻撃！`
        : `⚡ ${attacker.name} が「${chimera.name}」（武力:${chimera.stats.might} / 知力:${chimera.stats.wisdom}）を召喚し、${defender.name} に攻撃！`
    );

    moveToInterceptWait(room, defender.id);
  }

  function performIntercept(
    room: Room,
    defender: Player,
    parts: { right: PartCard; body: PartCard; left: PartCard; equipment: PartCard | null },
    isBluff = false,
    shout?: string
  ) {
    const attacker = room.players.find(p => p.id === room.pendingAttackerId);
    if (!attacker || !room.pendingChimera || !room.currentGrail) return;

    applyTimeBankReward(defender, room.interceptDeadline);
    clearRoomTimer(room.id);
    clearBotTimer(room.id);

    const usedIds = new Set([parts.right.id, parts.body.id, parts.left.id, ...(parts.equipment ? [parts.equipment.id] : [])]);
    defender.hand = defender.hand.filter(c => !usedIds.has(c.id));

    const defenderChimera = buildChimeraForRoom(room, parts.right, parts.body, parts.left, parts.equipment, {
      isBluff,
      shout,
      summonerId: defender.id,
    });

    if (room.pendingChimera.isBluff) {
      room.pendingChimera.isBluff = false;
      addLog(room, `🎭 覆面解除！攻撃側の正体は「${room.pendingChimera.name}」（武力:${room.pendingChimera.stats.might} / 知力:${room.pendingChimera.stats.wisdom}）だった！`);
    }

    addLog(
      room,
      `🛡️ ${defender.name} が「${defenderChimera.name}」（武力:${defenderChimera.stats.might} / 知力:${defenderChimera.stats.wisdom}）で迎え撃った！`
    );

    const extended = isExtendedMode(room.mode);
    const result = resolveBattle(
      room.pendingChimera,
      defenderChimera,
      room.currentGrail,
      attacker.name,
      defender.name,
      {
        applySynergies: extended,
        applyAging: room.mode === 'chaos',
        enableNemesis: extended,
        attackerHallCount: attacker.hallOfFame.length,
        defenderHallCount: defender.hallOfFame.length,
      }
    );
    result.log.forEach(l => addLog(room, l));
    awardBetRewards(room, result.winner);
    io.in(room.id).emit('battle_result', result);

    if (result.winner === 'attacker') {
      // 混沌の聖杯で腕が入れ替わっている場合、元の戦闘データ更新
      room.pendingChimera = result.attackerChimera;
      const partsList: PartCard[] = [
        result.defenderChimera?.right ?? defenderChimera.right,
        result.defenderChimera?.body ?? defenderChimera.body,
        result.defenderChimera?.left ?? defenderChimera.left,
        ...((result.defenderChimera?.equipment ?? defenderChimera.equipment)
          ? [(result.defenderChimera?.equipment ?? defenderChimera.equipment)!]
          : []),
      ];
      room.stealableParts = partsList;
      room.phase = 'steal_part';
      const grace = getGraceMs(STEAL_TIMEOUT_MS);
      room.interceptDeadline = Date.now() + STEAL_TIMEOUT_MS;
      addLog(room, `🎁 ${attacker.name} は ${defender.name} のパーツから1枚奪えます！`);
      broadcastState(room);
      scheduleBotOrAutoAction(room);

      const timer = setTimeout(() => {
        const r = rooms.get(room.id);
        if (!r || r.phase !== 'steal_part' || r.stealableParts.length === 0) return;
        finalizeStealPart(r, r.stealableParts[0].id, false);
      }, STEAL_TIMEOUT_MS + grace);
      roomTimers.set(room.id, timer);
    } else {
      discardChimeraParts(room, result.attackerChimera);
      discardChimeraParts(room, result.defenderChimera ?? defenderChimera);
      addLog(room, `💥 勝ち抜きストップ！両者の偉人は捨て札となりターン終了！`);
      advanceTurn(room);
    }
  }

  // -------------------------------------------------------
  // Socket.io イベントハンドラ
  // -------------------------------------------------------
  io.on('connection', (socket: Socket<ClientToServerEvents, ServerToClientEvents>) => {
    if (!quiet) console.log(`接続: ${socket.id}`);

    socket.on('list_rooms', () => {
      socket.emit('rooms_list', getRoomSummaries());
    });

    socket.on('ping_check', (payload) => {
      const clientTs = typeof payload?.clientTs === 'number' ? payload.clientTs : Date.now();
      socket.emit('pong_reply', { clientTs, serverTs: Date.now() });
      const room = [...rooms.values()].find(r => r.players.some(p => p.id === socket.id));
      if (room) {
        const player = room.players.find(p => p.id === socket.id);
        const rtt = Date.now() - clientTs;
        if (player && rtt >= 0 && rtt < 10000) {
          player.pingMs = rtt;
        }
      }
    });

    // ---- ルーム参加（再接続＆観戦対応） ----
    socket.on('join_room', (payload) => {
      const rawRoomId = typeof payload?.roomId === 'string' ? payload.roomId.trim() : '';
      const rawName = typeof payload?.playerName === 'string' ? payload.playerName.trim() : '';
      const rawToken = typeof payload?.playerToken === 'string' ? payload.playerToken.trim() : '';

      const roomId = rawRoomId.slice(0, 32);
      const playerName = rawName.slice(0, 24);
      const playerToken = rawToken.slice(0, 64);
      const avatarUrl = sanitizeAvatarUrl(payload?.avatarUrl);

      if (!roomId || !playerName || !playerToken) {
        socket.emit('error', 'ルームIDとプレイヤー名を正しく入力してください');
        return;
      }

      let room = rooms.get(roomId);
      if (!room) {
        if (payload?.spectate) {
          socket.emit('error', '指定されたルームが見つかりません');
          return;
        }
        if (rooms.size >= MAX_ROOMS) {
          socket.emit('error', 'サーバーのルーム上限に達しています。時間をおいて再度お試しください');
          return;
        }
        const mode: GameMode =
          payload?.mode === 'chaos' || payload?.mode === 'simultaneous' ? payload.mode : 'standard';
        const roomName = typeof payload?.roomName === 'string' && payload.roomName.trim()
          ? payload.roomName.trim().slice(0, 32)
          : roomId;
        room = createRoom(roomId, {
          mode,
          isPublic: Boolean(payload?.isPublic),
          roomName,
        });
        rooms.set(roomId, room);
      }

      // 観戦参加
      if (payload?.spectate) {
        socket.join(roomId);
        socketToSpectatingRoom.set(socket.id, roomId);
        if (!room.spectators.some(s => s.id === socket.id)) {
          room.spectators.push({ id: socket.id, name: playerName, avatarUrl });
        }
        addLog(room, `👁️ ${playerName} が観戦に参加しました`);
        socket.emit('room_joined', { roomId, playerId: socket.id, isSpectator: true });
        socket.emit('game_state', toPublicState(room, socket.id, true));
        broadcastState(room);
        return;
      }

      // 同一トークンによる再接続チェック
      const existing = room.players.find(p => p.token === playerToken);
      if (existing) {
        const oldId = existing.id;
        existing.id = socket.id;
        existing.name = playerName || existing.name;
        if (avatarUrl) existing.avatarUrl = avatarUrl;
        existing.connected = true;
        if (room.turnPlayerId === oldId) {
          room.turnPlayerId = socket.id;
          if (room.phase === 'player_action') {
            scheduleTurnTimers(room);
          }
        }
        if (room.pendingAttackerId === oldId) room.pendingAttackerId = socket.id;
        if (room.pendingDefenderId === oldId) room.pendingDefenderId = socket.id;
        room.defeatedPlayerIds = room.defeatedPlayerIds.map(id => (id === oldId ? socket.id : id));
        room.rematchVoterIds = room.rematchVoterIds.map(id => (id === oldId ? socket.id : id));
        if (room.bets[oldId]) {
          room.bets[socket.id] = room.bets[oldId];
          delete room.bets[oldId];
        }
        if (room.simultaneousSubmissions[oldId]) {
          room.simultaneousSubmissions[socket.id] = {
            ...room.simultaneousSubmissions[oldId],
            playerId: socket.id,
          };
          delete room.simultaneousSubmissions[oldId];
        }

        socket.join(roomId);
        addLog(room, `🔄 ${existing.name} が再接続しました`);
        socket.emit('room_joined', { roomId, playerId: socket.id });
        broadcastState(room);
        return;
      }

      if (room.phase !== 'waiting') {
        socket.emit('error', 'このルームはすでにゲームが開始されています');
        return;
      }
      if (room.players.length >= 4) {
        socket.emit('error', 'ルームが満員です（最大4人）');
        return;
      }

      const player: Player = {
        id: socket.id,
        token: playerToken,
        name: playerName,
        avatarUrl,
        hand: [],
        hallOfFame: [],
        ready: false,
        connected: true,
        insuranceAvailable: true,
        tributeUsed: false,
        timeBankMs: 0,
        stealCount: 0,
        pendingBonusDraws: 0,
      };
      room.players.push(player);
      socket.join(roomId);
      addLog(room, `${playerName} が入室しました (${room.players.length}人)`);

      socket.emit('room_joined', { roomId, playerId: socket.id });
      broadcastState(room);
      broadcastRoomsList();
    });

    // ---- CPUボット追加 / 削除 ----
    socket.on('add_bot', (payload) => {
      const room = [...rooms.values()].find(r => r.players.some(p => p.id === socket.id));
      if (!room || room.phase !== 'waiting') return;
      if (room.players.length >= 4) {
        socket.emit('error', 'ルームが満員です（最大4人）');
        return;
      }

      const personality: BotPersonality =
        payload?.personality === 'wisdom' || payload?.personality === 'chaos'
          ? payload.personality
          : 'brawn';
      const botIndex = room.players.filter(p => p.isBot).length;
      const pool = BOT_NAMES[personality];
      const name = pool[botIndex % pool.length];
      const botId = `bot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const bot: Player = {
        id: botId,
        token: `tok-${botId}`,
        name,
        hand: [],
        hallOfFame: [],
        ready: true,
        connected: true,
        isBot: true,
        botPersonality: personality,
        insuranceAvailable: true,
        tributeUsed: false,
        timeBankMs: 0,
        stealCount: 0,
      };
      room.players.push(bot);
      addLog(room, `${bot.name}（CPU）が参戦しました！`);
      broadcastState(room);
      broadcastRoomsList();
    });

    socket.on('remove_bot', ({ botId }) => {
      const room = [...rooms.values()].find(r => r.players.some(p => p.id === socket.id));
      if (!room || room.phase !== 'waiting') return;
      const idx = room.players.findIndex(p => p.id === botId && p.isBot);
      if (idx === -1) return;
      const [removed] = room.players.splice(idx, 1);
      addLog(room, `${removed.name} を外しました`);
      broadcastState(room);
      broadcastRoomsList();
    });

    // ---- カスタム自作カード追加（待合室） ----
    socket.on('add_custom_card', (payload) => {
      const room = [...rooms.values()].find(r => r.players.some(p => p.id === socket.id));
      if (!room || room.phase !== 'waiting') return;
      if (room.customCards.length >= 8) {
        socket.emit('error', 'カスタムカードは1部屋あたり最大8枚までです');
        return;
      }

      const originName = typeof payload?.originName === 'string' ? payload.originName.trim().slice(0, 12) : '';
      const partName = typeof payload?.partName === 'string' ? payload.partName.trim().slice(0, 14) : '';
      const description = typeof payload?.description === 'string' ? payload.description.trim().slice(0, 40) : '';
      const type = payload?.type;
      if (!originName || !partName || !description || !['right_arm', 'body', 'left_arm'].includes(type)) {
        socket.emit('error', 'カスタムカードの入力内容を正しく記入してください');
        return;
      }
      const might = Math.max(0, Math.min(1300, Math.round(Number(payload.might) || 0)));
      const wisdom = Math.max(0, Math.min(1300, Math.round(Number(payload.wisdom) || 0)));

      const card: PartCard = {
        id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        type,
        originName,
        partName,
        might,
        wisdom,
        imageUrl: '/images/davinci.svg',
        description,
        customFlag: true,
      };
      room.customCards.push(card);
      addLog(room, `✨ カスタムパーツ「${card.partName}」（⚔️${might} / 🧠${wisdom}）が山札に追加された！`);
      broadcastState(room);
    });

    // ---- 準備完了 / 解除 / 退室 ----
    socket.on('ready', () => {
      const room = [...rooms.values()].find(r => r.players.some(p => p.id === socket.id));
      if (!room || room.phase !== 'waiting') return;

      const player = room.players.find(p => p.id === socket.id);
      if (!player) return;

      player.ready = true;
      addLog(room, `${player.name} が準備完了！`);

      const allReady = room.players.length >= 2 && room.players.every(p => p.ready);
      if (allReady) {
        startGame(room);
      } else {
        broadcastState(room);
      }
    });

    socket.on('unready', () => {
      const room = [...rooms.values()].find(r => r.players.some(p => p.id === socket.id));
      if (!room || room.phase !== 'waiting') return;

      const player = room.players.find(p => p.id === socket.id);
      if (!player || !player.ready) return;

      player.ready = false;
      addLog(room, `${player.name} が準備を解除しました`);
      broadcastState(room);
    });

    socket.on('leave_room', () => {
      // 観戦者退室
      const specRoomId = socketToSpectatingRoom.get(socket.id);
      if (specRoomId) {
        const specRoom = rooms.get(specRoomId);
        if (specRoom) {
          specRoom.spectators = specRoom.spectators.filter(s => s.id !== socket.id);
          socket.leave(specRoomId);
          socketToSpectatingRoom.delete(socket.id);
          socket.emit('left_room');
          broadcastState(specRoom);
        }
        return;
      }

      rooms.forEach((room, roomId) => {
        const idx = room.players.findIndex(p => p.id === socket.id);
        if (idx === -1) return;
        if (room.phase !== 'waiting' && room.phase !== 'game_over') {
          socket.emit('error', '対戦中は退室できません');
          return;
        }

        const [removed] = room.players.splice(idx, 1);
        room.rematchVoterIds = room.rematchVoterIds.filter(id => id !== socket.id);
        socket.leave(roomId);
        addLog(room, `${removed.name} が退室しました`);
        socket.emit('left_room');

        const activeHumanCount = room.players.filter(p => !p.isBot && p.connected).length;
        if (activeHumanCount === 0 && room.spectators.length === 0) {
          clearRoomTimer(roomId);
          clearBotTimer(roomId);
          rooms.delete(roomId);
          broadcastRoomsList();
        } else if (!tryStartRematchIfAllAgreed(room)) {
          broadcastState(room);
          broadcastRoomsList();
        }
      });
    });

    // ---- 再戦投票 ----
    socket.on('restart_game', () => {
      const room = [...rooms.values()].find(r => r.players.some(p => p.id === socket.id));
      if (!room || room.phase !== 'game_over') return;

      const player = room.players.find(p => p.id === socket.id);
      if (!player) return;

      const connectedPlayers = room.players.filter(p => p.connected);
      if (connectedPlayers.length < 2) {
        socket.emit('error', '再戦するには接続中のプレイヤーが2人以上必要です');
        return;
      }

      const connectedHumans = connectedPlayers.filter(p => !p.isBot);
      if (!room.rematchVoterIds.includes(socket.id)) {
        room.rematchVoterIds.push(socket.id);
        addLog(room, `🔁 ${player.name} が再戦を希望しました (${room.rematchVoterIds.length}/${connectedHumans.length})`);
      }

      if (!tryStartRematchIfAllAgreed(room)) {
        broadcastState(room);
      }
    });

    socket.on('cancel_restart_game', () => {
      const room = [...rooms.values()].find(r => r.players.some(p => p.id === socket.id));
      if (!room || room.phase !== 'game_over') return;

      const player = room.players.find(p => p.id === socket.id);
      if (!player) return;

      if (room.rematchVoterIds.includes(socket.id)) {
        room.rematchVoterIds = room.rematchVoterIds.filter(id => id !== socket.id);
        addLog(room, `↩️ ${player.name} が再戦希望を取り消しました`);
        broadcastState(room);
      }
    });

    // ---- 手札交換 ----
    socket.on('exchange_hand', ({ keepCardId }) => {
      const room = [...rooms.values()].find(r => r.players.some(p => p.id === socket.id));
      if (!room || room.phase !== 'player_action') return;
      if (room.turnPlayerId !== socket.id) {
        socket.emit('error', 'あなたのターンではありません');
        return;
      }

      const player = room.players.find(p => p.id === socket.id);
      if (!player) return;

      if (keepCardId && !player.hand.some(c => c.id === keepCardId)) {
        socket.emit('error', '残すカードが手札に見つかりません');
        return;
      }

      applyTimeBankReward(player, room.interceptDeadline);
      performExchangeHand(room, player, keepCardId);
    });

    // ---- 聖杯への貢ぎ物（1試合1回：手札1枚を捨てて聖杯書き換え） ----
    socket.on('tribute_grail', ({ discardCardId }) => {
      const room = [...rooms.values()].find(r => r.players.some(p => p.id === socket.id));
      if (!room || room.phase !== 'player_action') return;
      if (room.turnPlayerId !== socket.id) {
        socket.emit('error', 'あなたのターンではありません');
        return;
      }

      const player = room.players.find(p => p.id === socket.id);
      if (!player || player.tributeUsed) {
        socket.emit('error', '聖杯書き換えは1試合に1回までです');
        return;
      }

      const idx = player.hand.findIndex(c => c.id === discardCardId);
      if (idx === -1) {
        socket.emit('error', '生贄にするカードが手札に見つかりません');
        return;
      }

      const [sacrificed] = player.hand.splice(idx, 1);
      room.discardPile.push({ ...sacrificed, agedTurns: 0 });
      player.tributeUsed = true;

      const candidatePool: GrailCard[] = shuffleCards(
        (room.mode === 'chaos' ? [...GRAIL_CARDS, ...CHAOS_GRAIL_CARDS] : [...GRAIL_CARDS])
          .filter(g => g.id !== room.currentGrail?.id)
      );
      if (candidatePool.length > 0) {
        room.currentGrail = candidatePool[0];
        room.grailTurnsElapsed = 0;
        addLog(room, `🍷 聖杯への貢ぎ物！${player.name} が「${sacrificed.partName}」を捧げ、聖杯が「${room.currentGrail.name}」（${room.currentGrail.description}）に書き換わった！`);
      }
      broadcastState(room);
    });

    // ---- 偉人召喚＆相手指名攻撃 ----
    socket.on('summon', ({ targetId, rightId, bodyId, leftId, equipmentId, isBluff, shout }) => {
      const room = [...rooms.values()].find(r => r.players.some(p => p.id === socket.id));
      if (!room || room.phase !== 'player_action' || !room.currentGrail) return;
      if (room.turnPlayerId !== socket.id) {
        socket.emit('error', 'あなたのターンではありません');
        return;
      }

      const attacker = room.players.find(p => p.id === socket.id);
      const defender = room.players.find(p => p.id === targetId && p.id !== socket.id);
      if (!attacker || !defender) {
        socket.emit('error', '有効な攻撃対象が選ばれていません');
        return;
      }

      const parts = extractPartsFromHand(attacker.hand, rightId, bodyId, leftId, equipmentId);
      if (!parts) {
        socket.emit('error', '召喚に必要なパーツが正しく選ばれていません');
        return;
      }

      performSummon(room, attacker, defender, parts, Boolean(isBluff), shout);
    });

    // ---- 迎え撃つ ----
    socket.on('intercept', ({ rightId, bodyId, leftId, equipmentId, isBluff, shout }) => {
      const room = [...rooms.values()].find(r => r.players.some(p => p.id === socket.id));
      if (!room || room.phase !== 'intercept_wait' || !room.currentGrail) return;
      if (room.pendingDefenderId !== socket.id) {
        socket.emit('error', '迎え撃つ順番ではありません');
        return;
      }

      const defender = room.players.find(p => p.id === socket.id);
      if (!defender) return;

      const parts = extractPartsFromHand(defender.hand, rightId, bodyId, leftId, equipmentId);
      if (!parts) {
        socket.emit('error', '迎え撃ちに必要なパーツが正しく選ばれていません');
        return;
      }

      performIntercept(room, defender, parts, Boolean(isBluff), shout);
    });

    // ---- 不戦敗 / 降参 ----
    socket.on('forfeit_intercept', () => {
      const room = [...rooms.values()].find(r => r.players.some(p => p.id === socket.id));
      if (!room || room.phase !== 'intercept_wait') return;
      if (room.pendingDefenderId !== socket.id) return;

      resolveForfeit(room, socket.id);
    });

    // ---- 勝利時のパーツ1枚奪取（現地調達オプション付き） ----
    socket.on('steal_part', ({ cardId, equipImmediately }) => {
      const room = [...rooms.values()].find(r => r.players.some(p => p.id === socket.id));
      if (!room || room.phase !== 'steal_part') return;
      if (room.pendingAttackerId !== socket.id) return;

      finalizeStealPart(room, cardId, Boolean(equipImmediately));
    });

    // ---- 事前予約（迎え撃ちプリセット / 次ターンキュー） ----
    socket.on('set_intercept_preset', ({ preset }) => {
      const room = [...rooms.values()].find(r => r.players.some(p => p.id === socket.id));
      if (!room) return;
      const player = room.players.find(p => p.id === socket.id);
      if (!player) return;

      if (!preset) {
        player.interceptPreset = null;
        broadcastState(room);
        return;
      }
      const parts = extractPartsFromHand(player.hand, preset.rightId, preset.bodyId, preset.leftId, preset.equipmentId);
      if (!parts) {
        socket.emit('error', '予約するパーツが手札に見つかりません');
        return;
      }
      player.interceptPreset = preset;
      broadcastState(room);
    });

    socket.on('set_next_turn_queue', ({ queue }) => {
      const room = [...rooms.values()].find(r => r.players.some(p => p.id === socket.id));
      if (!room) return;
      const player = room.players.find(p => p.id === socket.id);
      if (!player) return;

      if (!queue) {
        player.nextTurnQueue = null;
        broadcastState(room);
        return;
      }
      const parts = extractPartsFromHand(player.hand, queue.rightId, queue.bodyId, queue.leftId, queue.equipmentId);
      if (!parts) {
        socket.emit('error', '予約するパーツが手札に見つかりません');
        return;
      }
      player.nextTurnQueue = queue;
      broadcastState(room);
    });

    // ---- 同時出しモード提出 ----
    socket.on('submit_simultaneous', (payload) => {
      const room = [...rooms.values()].find(r => r.players.some(p => p.id === socket.id));
      if (!room || room.phase !== 'simultaneous_pick') return;
      const player = room.players.find(p => p.id === socket.id);
      if (!player || room.simultaneousSubmissions[player.id]) return;

      if (payload.rightId && payload.bodyId && payload.leftId) {
        const parts = extractPartsFromHand(
          player.hand,
          payload.rightId,
          payload.bodyId,
          payload.leftId,
          payload.equipmentId
        );
        if (!parts) {
          socket.emit('error', '召喚に必要なパーツが正しく選ばれていません');
          return;
        }
        const usedIds = new Set([parts.right.id, parts.body.id, parts.left.id, ...(parts.equipment ? [parts.equipment.id] : [])]);
        player.hand = player.hand.filter(c => !usedIds.has(c.id));
        const chimera = buildChimeraForRoom(room, parts.right, parts.body, parts.left, parts.equipment, {
          shout: payload.shout,
          summonerId: player.id,
        });
        room.simultaneousSubmissions[player.id] = { playerId: player.id, chimera };
      } else {
        room.simultaneousSubmissions[player.id] = {
          playerId: player.id,
          chimera: null,
          keepCardId: payload.exchangeKeepCardId ?? null,
        };
      }

      addLog(room, `✅ ${player.name} がセット完了！`);
      tryResolveSimultaneous(room);
    });

    // ---- 観戦・待機プレイヤーの勝敗予想 ----
    socket.on('place_bet', ({ pick }) => {
      const room = [...rooms.values()].find(
        r => r.players.some(p => p.id === socket.id) || r.spectators.some(s => s.id === socket.id)
      );
      if (!room || room.phase !== 'intercept_wait') return;
      if (socket.id === room.pendingAttackerId || socket.id === room.pendingDefenderId) {
        socket.emit('error', '当事者は勝敗予想できません');
        return;
      }
      if (!['attacker', 'defender', 'draw'].includes(pick)) return;
      room.bets[socket.id] = pick;
      broadcastState(room);
    });

    // ---- スタンプリアクション＆ベストキメラ投票 ----
    socket.on('send_reaction', ({ emoji, targetChimera }) => {
      if (!VALID_REACTIONS.has(emoji)) return;
      const room = [...rooms.values()].find(
        r => r.players.some(p => p.id === socket.id) || r.spectators.some(s => s.id === socket.id)
      );
      if (!room) return;

      const sender =
        room.players.find(p => p.id === socket.id)?.name ||
        room.spectators.find(s => s.id === socket.id)?.name ||
        '誰か';

      let targetChimeraName: string | undefined;
      if (targetChimera && room.pendingChimera) {
        room.pendingChimera.likeCount = (room.pendingChimera.likeCount ?? 0) + 1;
        targetChimeraName = room.pendingChimera.isBluff ? '覆面キメラ' : room.pendingChimera.name;
      }

      io.in(room.id).emit('reaction_received', {
        id: `react-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        senderName: sender,
        emoji,
        targetChimeraName,
        timestamp: Date.now(),
      });
    });

    // ---- 切断 ----
    socket.on('disconnect', () => {
      if (!quiet) console.log(`切断: ${socket.id}`);

      const specRoomId = socketToSpectatingRoom.get(socket.id);
      if (specRoomId) {
        socketToSpectatingRoom.delete(socket.id);
        const specRoom = rooms.get(specRoomId);
        if (specRoom) {
          specRoom.spectators = specRoom.spectators.filter(s => s.id !== socket.id);
          broadcastState(specRoom);
        }
      }

      rooms.forEach((room, roomId) => {
        const idx = room.players.findIndex(p => p.id === socket.id);
        if (idx === -1) return;
        const player = room.players[idx];

        if (room.phase === 'waiting') {
          room.players.splice(idx, 1);
          addLog(room, `${player.name} が退出しました`);
        } else {
          player.connected = false;
          room.rematchVoterIds = room.rematchVoterIds.filter(id => id !== socket.id);
          addLog(room, `⚠️ ${player.name} の接続が切れました（再接続待ち）`);
        }

        const activeHumanCount = room.players.filter(p => !p.isBot && p.connected).length;
        if (activeHumanCount === 0 && room.spectators.length === 0) {
          clearRoomTimer(roomId);
          clearBotTimer(roomId);
          rooms.delete(roomId);
          broadcastRoomsList();
        } else {
          if (room.phase === 'player_action' && room.turnPlayerId === player.id) {
            scheduleTurnTimers(room);
          }
          if (!tryStartRematchIfAllAgreed(room)) {
            broadcastState(room);
            broadcastRoomsList();
          }
        }
      });
    });
  });

  // -------------------------------------------------------
  // 公開ルーム一覧 & Discord Activity OAuth2 トークン交換
  // -------------------------------------------------------
  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: getRoomSummaries() });
  });

  app.post('/api/token', async (req, res) => {
    const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
    if (!code) {
      res.status(400).json({ error: 'Authorization code is required' });
      return;
    }

    const clientId = process.env.DISCORD_CLIENT_ID || process.env.VITE_DISCORD_CLIENT_ID || '';
    const clientSecret = process.env.DISCORD_CLIENT_SECRET || '';
    if (!clientId || !clientSecret) {
      res.status(500).json({ error: 'Discord OAuth2 credentials are not configured on the server' });
      return;
    }

    try {
      const response = await fetch(discordTokenEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          grant_type: 'authorization_code',
          code,
        }),
      });

      const payload = (await response.json()) as { access_token?: string; error?: string; error_description?: string };
      if (!response.ok || !payload.access_token) {
        res.status(502).json({
          error: payload.error_description || payload.error || 'Failed to exchange Discord OAuth2 token',
        });
        return;
      }

      res.json({ access_token: payload.access_token });
    } catch {
      res.status(502).json({ error: 'Failed to reach Discord OAuth2 endpoint' });
    }
  });

  // -------------------------------------------------------
  // ヘルスチェック & 本番ビルド静的配信
  // -------------------------------------------------------
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', rooms: rooms.size });
  });

  const clientDistDir = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.get('/{*splat}', (req, res, next) => {
      if (req.path.startsWith('/socket.io') || req.path.startsWith('/api') || req.path === '/health') {
        return next();
      }
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  async function close(): Promise<void> {
    clearInterval(cleanupInterval);
    roomTimers.forEach(t => clearTimeout(t));
    roomTimers.clear();
    botTimers.forEach(t => clearTimeout(t));
    botTimers.clear();
    await new Promise<void>(resolve => {
      io.close(() => {
        if (httpServer.listening) {
          httpServer.close(() => resolve());
        } else {
          resolve();
        }
      });
    });
  }

  return { app, httpServer, io, rooms, close };
}

if (require.main === module) {
  const PORT = Number(process.env.PORT) || 3001;
  const { httpServer } = createGameServer();
  httpServer.listen(PORT, () => {
    console.log(`Socket.io サーバー起動中: http://localhost:${PORT}`);
  });
}
