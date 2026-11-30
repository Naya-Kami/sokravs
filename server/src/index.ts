import express from 'express';
import { createServer } from 'http';
import { Server, Socket } from 'socket.io';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import type {
  Room, Player, Chimera, PublicGameState, PublicPlayer,
  ServerToClientEvents, ClientToServerEvents, PartCard
} from './types';
import { HERO_CARDS, GRAIL_CARDS, shuffle } from './data';
import { buildChimera, resolveBattle } from './gameLogic';

// -------------------------------------------------------
// サーバー初期設定
// -------------------------------------------------------
const app = express();
app.use(cors());
const httpServer = createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
});

const rooms = new Map<string, Room>();
const roomTimers = new Map<string, ReturnType<typeof setTimeout>>();

const HAND_SIZE = 7;
const INTERCEPT_TIMEOUT_MS = 30000;
const STEAL_TIMEOUT_MS = 20000;
const DISCONNECT_TURN_TIMEOUT_MS = 15000;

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

function addLog(room: Room, msg: string) {
  room.battleLog.push(msg);
  if (room.battleLog.length > 60) {
    room.battleLog.shift();
  }
  console.log(`[Room ${room.id}] ${msg}`);
}

function drawCards(room: Room, count: number): PartCard[] {
  const drawn: PartCard[] = [];
  for (let i = 0; i < count; i++) {
    if (room.deck.length === 0) {
      if (room.discardPile.length === 0) break;
      room.deck = shuffle([...room.discardPile]);
      room.discardPile = [];
      addLog(room, '山札が尽きたため、捨て札をシャッフルして山札を再構築！');
    }
    const card = room.deck.shift();
    if (card) drawn.push(card);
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
  room.discardPile.push(chimera.right, chimera.body, chimera.left);
  if (chimera.equipment) {
    room.discardPile.push(chimera.equipment);
  }
}

function createRoom(id: string): Room {
  const deck = shuffle([...HERO_CARDS]);
  const grailDeck = shuffle([...GRAIL_CARDS]);
  return {
    id,
    players: [],
    deck,
    discardPile: [],
    grailDeck,
    currentGrail: grailDeck[0] ?? null,
    phase: 'waiting',
    battleLog: ['ルームを作成しました。参加者を待っています...'],
    winner: null,
    isDraw: false,
    turnIndex: 0,
    turnPlayerId: null,
    pendingAttackerId: null,
    pendingDefenderId: null,
    pendingChimera: null,
    defeatedPlayerIds: [],
    stealableParts: [],
    interceptDeadline: null,
    winTargetCount: 3,
  };
}

function toPublicState(room: Room, requesterId: string): PublicGameState {
  const myPlayer = room.players.find(p => p.id === requesterId);
  return {
    roomId: room.id,
    phase: room.phase,
    players: room.players.map((p): PublicPlayer => ({
      id: p.id,
      name: p.name,
      handCount: p.hand.length,
      hallOfFame: p.hallOfFame,
      ready: p.ready,
      connected: p.connected,
    })),
    currentGrail: room.currentGrail,
    grailDeckCount: room.grailDeck.length,
    deckCount: room.deck.length,
    discardPileCount: room.discardPile.length,
    battleLog: room.battleLog,
    winner: room.winner,
    isDraw: room.isDraw,
    turnPlayerId: room.turnPlayerId,
    pendingAttackerId: room.pendingAttackerId,
    pendingDefenderId: room.pendingDefenderId,
    pendingChimera: room.pendingChimera,
    defeatedPlayerIds: room.defeatedPlayerIds,
    stealableParts: room.pendingAttackerId === requesterId ? room.stealableParts : [],
    interceptDeadline: room.interceptDeadline,
    winTargetCount: room.winTargetCount,
    myHand: myPlayer?.hand ?? [],
  };
}

function broadcastState(room: Room) {
  room.players.forEach(p => {
    if (p.connected) {
      io.to(p.id).emit('game_state', toPublicState(room, p.id));
    }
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

  if (winners.length === 1) {
    room.isDraw = false;
    room.winner = winners[0].name;
    addLog(room, `🏆 ${reason}のため、${room.winner} の勝利！`);
  } else {
    room.isDraw = true;
    room.winner = winners.map(p => p.name).join('・');
    addLog(room, `🤝 ${reason}のため、${room.winner} の引き分け！`);
  }
}

function scheduleDisconnectTurnSkip(room: Room) {
  if (room.phase !== 'player_action' || !room.turnPlayerId) return;
  const current = room.players.find(p => p.id === room.turnPlayerId);
  if (!current || current.connected) return;

  clearRoomTimer(room.id);
  const turnId = current.id;
  const timer = setTimeout(() => {
    const r = rooms.get(room.id);
    if (!r || r.phase !== 'player_action' || r.turnPlayerId !== turnId) return;
    const p = r.players.find(pl => pl.id === turnId);
    if (!p || p.connected) return;
    addLog(r, `⏭️ ${p.name} は切断中のためターンをスキップしました`);
    advanceTurn(r);
  }, DISCONNECT_TURN_TIMEOUT_MS);
  roomTimers.set(room.id, timer);
}

// -------------------------------------------------------
// ゲーム開始・進行制御
// -------------------------------------------------------
function startGame(room: Room) {
  clearRoomTimer(room.id);
  room.deck = shuffle([...HERO_CARDS]);
  room.discardPile = [];
  room.grailDeck = shuffle([...GRAIL_CARDS]);
  room.currentGrail = room.grailDeck[0] ?? null;
  room.phase = 'player_action';
  room.battleLog = ['ゲームスタート！'];
  room.winner = null;
  room.isDraw = false;
  room.turnIndex = 0;
  room.turnPlayerId = room.players[0].id;
  room.pendingAttackerId = null;
  room.pendingDefenderId = null;
  room.pendingChimera = null;
  room.defeatedPlayerIds = [];
  room.stealableParts = [];
  room.interceptDeadline = null;
  room.winTargetCount = room.players.length <= 2 ? 3 : 2;

  room.players.forEach(p => {
    p.hallOfFame = [];
    p.hand = drawCards(room, HAND_SIZE);
    p.ready = false;
  });

  if (room.currentGrail) {
    addLog(room, `最初の聖杯:「${room.currentGrail.name}」（${room.currentGrail.description}）`);
  }
  addLog(room, `勝利条件: 殿堂入り ${room.winTargetCount} 体達成で優勝！`);

  // 先攻プレイヤーのターン開始時1ドロー
  const firstPlayer = room.players[0];
  firstPlayer.hand.push(...drawCards(room, 1));
  addLog(room, `▶ ${firstPlayer.name} のターン！（山札から1枚ドロー）`);

  broadcastState(room);
  scheduleDisconnectTurnSkip(room);
}

function advanceGrail(room: Room) {
  room.grailDeck.shift();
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
    room.winner = winner.name;
    room.isDraw = false;
    room.phase = 'game_over';
    room.pendingAttackerId = null;
    room.pendingDefenderId = null;
    room.pendingChimera = null;
    room.interceptDeadline = null;
    addLog(room, `🏆 ${winner.name} が ${room.winTargetCount} 体を殿堂入りさせて優勝しました！`);
    return true;
  }
  if (!room.currentGrail) {
    finishGameByScore(room, '聖杯切れ');
    return true;
  }
  return false;
}

function advanceTurn(room: Room) {
  clearRoomTimer(room.id);

  // 前のターンプレイヤーの手札を7枚まで補充
  const prevPlayer = room.players.find(p => p.id === room.turnPlayerId);
  if (prevPlayer && prevPlayer.hand.length < HAND_SIZE) {
    const before = prevPlayer.hand.length;
    refillHandToLimit(room, prevPlayer);
    addLog(room, `${prevPlayer.name} はターン終了時に手札を7枚まで補充（+${prevPlayer.hand.length - before}枚）`);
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
  room.phase = 'player_action';

  // 接続中の次のプレイヤーを優先（全員切断中の場合はそのまま次へ）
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

  // 次のターンプレイヤーが1枚ドロー
  nextPlayer.hand.push(...drawCards(room, 1));
  addLog(room, `▶ ${nextPlayer.name} のターン！（山札から1枚ドロー）`);

  broadcastState(room);
  scheduleDisconnectTurnSkip(room);
}

// -------------------------------------------------------
// 迎え撃ち・勝ち抜きバトル制御
// -------------------------------------------------------
function moveToInterceptWait(room: Room, defenderId: string) {
  clearRoomTimer(room.id);
  const defender = room.players.find(p => p.id === defenderId);
  if (!defender) return;

  room.phase = 'intercept_wait';
  room.pendingDefenderId = defenderId;
  room.interceptDeadline = Date.now() + INTERCEPT_TIMEOUT_MS;

  addLog(room, `🛡️ ${defender.name} に攻撃！迎え撃つか不戦敗（降参）を選択してください`);
  broadcastState(room);

  // タイムアウト時は不戦敗扱い
  const timer = setTimeout(() => {
    const r = rooms.get(room.id);
    if (!r || r.phase !== 'intercept_wait' || r.pendingDefenderId !== defenderId) return;
    addLog(r, `⌛ 時間切れ！${defender.name} は迎え撃てず不戦敗となった！`);
    resolveForfeit(r, defenderId);
  }, INTERCEPT_TIMEOUT_MS);
  roomTimers.set(room.id, timer);
}

function resolveForfeit(room: Room, defenderId: string) {
  clearRoomTimer(room.id);
  const attacker = room.players.find(p => p.id === room.pendingAttackerId);
  const defender = room.players.find(p => p.id === defenderId);
  if (!attacker || !defender || !room.pendingChimera) return;

  const log: string[] = [`${defender.name} は召喚できず不戦敗！`];
  if (defender.hand.length > 0) {
    const idx = Math.floor(Math.random() * defender.hand.length);
    const stolen = defender.hand.splice(idx, 1)[0];
    attacker.hand.push(stolen);
    log.push(`${attacker.name} は ${defender.name} の手札から「${stolen.partName}」を奪った！`);
  } else {
    log.push(`${defender.name} の手札が0枚のため奪えなかった。`);
  }
  log.forEach(l => addLog(room, l));

  io.in(room.id).emit('battle_result', {
    attackerName: attacker.name,
    defenderName: defender.name,
    attackerChimera: room.pendingChimera,
    defenderChimera: null,
    winner: 'walkover',
    log,
  });

  handleAttackerWinStep(room, defenderId);
}

function handleAttackerWinStep(room: Room, beatenPlayerId: string) {
  if (!room.defeatedPlayerIds.includes(beatenPlayerId)) {
    room.defeatedPlayerIds.push(beatenPlayerId);
  }
  const attacker = room.players.find(p => p.id === room.pendingAttackerId);
  if (!attacker || !room.pendingChimera) return;

  // 次の未対戦プレイヤー（攻撃者から時計回り順）を探す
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
    // 全員撃破 → 殿堂入り達成！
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

function finalizeStealPart(room: Room, cardId: string) {
  clearRoomTimer(room.id);
  const attacker = room.players.find(p => p.id === room.pendingAttackerId);
  const defenderId = room.pendingDefenderId;
  if (!attacker || !defenderId) return;

  const targetIdx = room.stealableParts.findIndex(c => c.id === cardId);
  const stolenIdx = targetIdx >= 0 ? targetIdx : 0;
  const stolen = room.stealableParts.splice(stolenIdx, 1)[0];

  if (stolen) {
    attacker.hand.push(stolen);
    addLog(room, `🎁 ${attacker.name} は勝利報酬として相手の「${stolen.partName}」を奪って手札に加えた！`);
  }
  if (room.stealableParts.length > 0) {
    room.discardPile.push(...room.stealableParts);
  }
  room.stealableParts = [];

  handleAttackerWinStep(room, defenderId);
}

// -------------------------------------------------------
// パーツ手札検証ヘルパー
// -------------------------------------------------------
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

// -------------------------------------------------------
// Socket.io イベントハンドラ
// -------------------------------------------------------
io.on('connection', (socket: Socket<ClientToServerEvents, ServerToClientEvents>) => {
  console.log(`接続: ${socket.id}`);

  // ---- ルーム参加（再接続対応） ----
  socket.on('join_room', (payload) => {
    const rawRoomId = typeof payload?.roomId === 'string' ? payload.roomId.trim() : '';
    const rawName = typeof payload?.playerName === 'string' ? payload.playerName.trim() : '';
    const rawToken = typeof payload?.playerToken === 'string' ? payload.playerToken.trim() : '';

    const roomId = rawRoomId.slice(0, 32);
    const playerName = rawName.slice(0, 24);
    const playerToken = rawToken.slice(0, 64);

    if (!roomId || !playerName || !playerToken) {
      socket.emit('error', 'ルームIDとプレイヤー名を正しく入力してください');
      return;
    }

    let room = rooms.get(roomId);
    if (!room) {
      room = createRoom(roomId);
      rooms.set(roomId, room);
    }

    // 同一トークンによる再接続チェック
    const existing = room.players.find(p => p.token === playerToken);
    if (existing) {
      const oldId = existing.id;
      existing.id = socket.id;
      existing.name = playerName || existing.name;
      existing.connected = true;
      if (room.turnPlayerId === oldId) {
        room.turnPlayerId = socket.id;
        if (room.phase === 'player_action') clearRoomTimer(room.id);
      }
      if (room.pendingAttackerId === oldId) room.pendingAttackerId = socket.id;
      if (room.pendingDefenderId === oldId) room.pendingDefenderId = socket.id;
      room.defeatedPlayerIds = room.defeatedPlayerIds.map(id => (id === oldId ? socket.id : id));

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
      hand: [],
      hallOfFame: [],
      ready: false,
      connected: true,
    };
    room.players.push(player);
    socket.join(roomId);
    addLog(room, `${playerName} が入室しました (${room.players.length}人)`);

    socket.emit('room_joined', { roomId, playerId: socket.id });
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
    rooms.forEach((room, roomId) => {
      const idx = room.players.findIndex(p => p.id === socket.id);
      if (idx === -1) return;
      if (room.phase !== 'waiting' && room.phase !== 'game_over') {
        socket.emit('error', '対戦中は退室できません');
        return;
      }

      const [removed] = room.players.splice(idx, 1);
      socket.leave(roomId);
      addLog(room, `${removed.name} が退室しました`);
      socket.emit('left_room');

      const activeCount = room.players.filter(p => p.connected).length;
      if (activeCount === 0) {
        clearRoomTimer(roomId);
        rooms.delete(roomId);
      } else {
        broadcastState(room);
      }
    });
  });

  // ---- 再戦 ----
  socket.on('restart_game', () => {
    const room = [...rooms.values()].find(r => r.players.some(p => p.id === socket.id));
    if (!room || room.phase !== 'game_over') return;
    if (room.players.length < 2) {
      socket.emit('error', '対戦相手がいません');
      return;
    }
    startGame(room);
  });

  // ---- 手札交換（1枚残して残り捨て札 → 7枚まで引き直す） ----
  socket.on('exchange_hand', ({ keepCardId }) => {
    const room = [...rooms.values()].find(r => r.players.some(p => p.id === socket.id));
    if (!room || room.phase !== 'player_action') return;
    if (room.turnPlayerId !== socket.id) {
      socket.emit('error', 'あなたのターンではありません');
      return;
    }

    const player = room.players.find(p => p.id === socket.id);
    if (!player) return;

    let keptCard: PartCard | null = null;
    if (keepCardId) {
      keptCard = player.hand.find(c => c.id === keepCardId) ?? null;
      if (!keptCard) {
        socket.emit('error', '残すカードが手札に見つかりません');
        return;
      }
    }

    const discarded = player.hand.filter(c => !keptCard || c.id !== keptCard.id);
    room.discardPile.push(...discarded);
    player.hand = keptCard ? [keptCard] : [];

    refillHandToLimit(room, player);
    addLog(
      room,
      keptCard
        ? `🔄 ${player.name} は「${keptCard.partName}」を残して手札をすべて交換した！`
        : `🔄 ${player.name} は手札を7枚引き直した！`
    );

    advanceTurn(room);
  });

  // ---- 偉人召喚＆相手指名攻撃 ----
  socket.on('summon', ({ targetId, rightId, bodyId, leftId, equipmentId }) => {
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

    const usedIds = new Set([parts.right.id, parts.body.id, parts.left.id, ...(parts.equipment ? [parts.equipment.id] : [])]);
    attacker.hand = attacker.hand.filter(c => !usedIds.has(c.id));

    const chimera = buildChimera(parts.right, parts.body, parts.left, parts.equipment);
    room.pendingChimera = chimera;
    room.pendingAttackerId = attacker.id;
    room.defeatedPlayerIds = [];
    room.stealableParts = [];

    addLog(
      room,
      `⚡ ${attacker.name} が「${chimera.name}」（武力:${chimera.stats.might} / 知力:${chimera.stats.wisdom}）を召喚し、${defender.name} に攻撃！`
    );

    moveToInterceptWait(room, defender.id);
  });

  // ---- 迎え撃つ ----
  socket.on('intercept', ({ rightId, bodyId, leftId, equipmentId }) => {
    const room = [...rooms.values()].find(r => r.players.some(p => p.id === socket.id));
    if (!room || room.phase !== 'intercept_wait' || !room.currentGrail) return;
    if (room.pendingDefenderId !== socket.id) {
      socket.emit('error', '迎え撃つ順番ではありません');
      return;
    }

    const attacker = room.players.find(p => p.id === room.pendingAttackerId);
    const defender = room.players.find(p => p.id === socket.id);
    if (!attacker || !defender || !room.pendingChimera) return;

    const parts = extractPartsFromHand(defender.hand, rightId, bodyId, leftId, equipmentId);
    if (!parts) {
      socket.emit('error', '迎え撃ちに必要なパーツが正しく選ばれていません');
      return;
    }

    clearRoomTimer(room.id);

    const usedIds = new Set([parts.right.id, parts.body.id, parts.left.id, ...(parts.equipment ? [parts.equipment.id] : [])]);
    defender.hand = defender.hand.filter(c => !usedIds.has(c.id));

    const defenderChimera = buildChimera(parts.right, parts.body, parts.left, parts.equipment);
    addLog(
      room,
      `🛡️ ${defender.name} が「${defenderChimera.name}」（武力:${defenderChimera.stats.might} / 知力:${defenderChimera.stats.wisdom}）で迎え撃った！`
    );

    const result = resolveBattle(
      room.pendingChimera,
      defenderChimera,
      room.currentGrail,
      attacker.name,
      defender.name
    );
    result.log.forEach(l => addLog(room, l));
    io.in(room.id).emit('battle_result', result);

    if (result.winner === 'attacker') {
      // 防御側が出したパーツを並べて、攻撃側が1枚奪取するフェーズへ
      const partsList: PartCard[] = [
        defenderChimera.right,
        defenderChimera.body,
        defenderChimera.left,
        ...(defenderChimera.equipment ? [defenderChimera.equipment] : []),
      ];
      room.stealableParts = partsList;
      room.phase = 'steal_part';
      room.interceptDeadline = Date.now() + STEAL_TIMEOUT_MS;
      addLog(room, `🎁 ${attacker.name} は ${defender.name} のパーツから1枚奪えます！`);
      broadcastState(room);

      const timer = setTimeout(() => {
        const r = rooms.get(room.id);
        if (!r || r.phase !== 'steal_part' || r.stealableParts.length === 0) return;
        finalizeStealPart(r, r.stealableParts[0].id);
      }, STEAL_TIMEOUT_MS);
      roomTimers.set(room.id, timer);
    } else {
      // 攻撃側の敗北または引き分け → 両方の偉人を破棄してターン終了
      discardChimeraParts(room, room.pendingChimera);
      discardChimeraParts(room, defenderChimera);
      addLog(room, `💥 勝ち抜きストップ！両者の偉人は捨て札となりターン終了！`);
      advanceTurn(room);
    }
  });

  // ---- 不戦敗 / 降参 ----
  socket.on('forfeit_intercept', () => {
    const room = [...rooms.values()].find(r => r.players.some(p => p.id === socket.id));
    if (!room || room.phase !== 'intercept_wait') return;
    if (room.pendingDefenderId !== socket.id) return;

    resolveForfeit(room, socket.id);
  });

  // ---- 勝利時のパーツ1枚奪取 ----
  socket.on('steal_part', ({ cardId }) => {
    const room = [...rooms.values()].find(r => r.players.some(p => p.id === socket.id));
    if (!room || room.phase !== 'steal_part') return;
    if (room.pendingAttackerId !== socket.id) return;

    finalizeStealPart(room, cardId);
  });

  // ---- 切断 ----
  socket.on('disconnect', () => {
    console.log(`切断: ${socket.id}`);
    rooms.forEach((room, roomId) => {
      const idx = room.players.findIndex(p => p.id === socket.id);
      if (idx === -1) return;
      const player = room.players[idx];

      if (room.phase === 'waiting') {
        room.players.splice(idx, 1);
        addLog(room, `${player.name} が退出しました`);
      } else {
        player.connected = false;
        addLog(room, `⚠️ ${player.name} の接続が切れました（再接続待ち）`);
      }

      const activeCount = room.players.filter(p => p.connected).length;
      if (activeCount === 0) {
        clearRoomTimer(roomId);
        rooms.delete(roomId);
      } else {
        if (room.phase === 'player_action' && room.turnPlayerId === player.id) {
          scheduleDisconnectTurnSkip(room);
        }
        broadcastState(room);
      }
    });
  });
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
    if (req.path.startsWith('/socket.io')) return next();
    res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

const PORT = Number(process.env.PORT) || 3001;
httpServer.listen(PORT, () => {
  console.log(`Socket.io サーバー起動中: http://localhost:${PORT}`);
});
