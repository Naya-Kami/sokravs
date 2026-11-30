import { HERO_CARDS, GRAIL_CARDS, CHAOS_GRAIL_CARDS } from '../data/cards';
import { buildChimera, resolveBattle } from '../data/gameLogic';
import type {
  BotPersonality,
  Chimera,
  ClientToServerEvents,
  GameMode,
  GamePhase,
  GrailCard,
  MvpAwards,
  PartCard,
  PublicGameState,
  PublicPlayer,
  ReactionEmoji,
  ServerToClientEvents,
  SummonPreset,
} from '../types';

type LocalEventName = keyof ServerToClientEvents | 'connect' | 'connect_error' | 'disconnect';
type ListenerFn = (...args: unknown[]) => void;

interface LocalPlayer {
  id: string;
  name: string;
  avatarUrl?: string;
  hand: PartCard[];
  hallOfFame: Chimera[];
  ready: boolean;
  connected: boolean;
  isBot: boolean;
  botPersonality?: BotPersonality;
  insuranceAvailable: boolean;
  tributeUsed: boolean;
  interceptPreset: SummonPreset | null;
  nextTurnQueue: SummonPreset | null;
  timeBankMs: number;
  stealCount: number;
  pendingBonusDraws: number;
}

interface LocalRoom {
  id: string;
  roomName: string;
  mode: GameMode;
  players: LocalPlayer[];
  deck: PartCard[];
  discardPile: PartCard[];
  grailDeck: GrailCard[];
  currentGrail: GrailCard | null;
  phase: GamePhase;
  battleLog: string[];
  winner: string | null;
  isDraw: boolean;
  turnIndex: number;
  turnNumber: number;
  grailTurnsElapsed: number;
  turnPlayerId: string | null;
  pendingAttackerId: string | null;
  pendingDefenderId: string | null;
  pendingChimera: Chimera | null;
  defeatedPlayerIds: string[];
  stealableParts: PartCard[];
  interceptDeadline: number | null;
  winTargetCount: number;
  rematchVoterIds: string[];
  bets: Record<string, 'attacker' | 'defender' | 'draw'>;
  activeEvent: string | null;
  stateVersion: number;
  customCards: PartCard[];
  simultaneousSubmissions: Record<string, { chimera: Chimera | null; keepCardId?: string | null }>;
}

const BOT_NAMES: Record<BotPersonality, string[]> = {
  brawn: ['🤖剛腕ロボ・タケシ', '🤖脳筋AI・ブルータス'],
  wisdom: ['🤖参謀AI・ソクラテス改', '🤖電脳軍師・晴明'],
  chaos: ['🤖カオスAI・黒船', '🤖混沌ボット・タヌキ'],
};

const HUMAN_ID = 'local-human-1';
const HAND_SIZE = 7;

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function chooseBotParts(
  hand: PartCard[],
  grail: GrailCard | null,
  personality: BotPersonality,
  extended: boolean,
  aging: boolean
): { right: PartCard; body: PartCard; left: PartCard; equipment: PartCard | null } | null {
  const rights = hand.filter(c => c.type === 'right_arm');
  const bodies = hand.filter(c => c.type === 'body');
  const lefts = hand.filter(c => c.type === 'left_arm');
  const equips = hand.filter(c => c.type === 'equipment');
  if (rights.length === 0 || bodies.length === 0 || lefts.length === 0) return null;

  const eqList: Array<PartCard | null> = [null, ...equips];
  let best: { right: PartCard; body: PartCard; left: PartCard; equipment: PartCard | null } | null = null;
  let bestScore = -Infinity;

  for (const r of rights) {
    for (const b of bodies) {
      for (const l of lefts) {
        for (const eq of eqList) {
          const c = buildChimera(r, b, l, eq, { applySynergies: extended, applyAging: aging });
          let score = c.stats.total;
          if (personality === 'chaos') {
            score = c.name.length * 120 + (c.synergies?.length ?? 0) * 300 + Math.random() * 400;
          } else if (grail) {
            switch (grail.ruleType) {
              case 'highest_might':
              case 'no_effect_might':
                score = c.stats.might;
                break;
              case 'highest_wisdom':
              case 'no_effect_wisdom':
                score = c.stats.wisdom;
                break;
              case 'lowest_might':
                score = -c.stats.might;
                break;
              case 'lowest_wisdom':
                score = -c.stats.wisdom;
                break;
              case 'name_length':
                score = c.name.length * 300;
                break;
              case 'lucky_seven':
                score = -Math.abs((c.stats.total % 100) - 77);
                break;
              default:
                score = c.stats.total;
            }
          }
          if (score > bestScore) {
            bestScore = score;
            best = { right: r, body: b, left: l, equipment: eq };
          }
        }
      }
    }
  }
  return best;
}

export class LocalDemoSocket {
  connected = false;
  private listeners = new Map<string, Set<ListenerFn>>();
  private room: LocalRoom | null = null;
  private botTimer: ReturnType<typeof setTimeout> | null = null;
  private phaseTimer: ReturnType<typeof setTimeout> | null = null;

  connect() {
    if (this.connected) return;
    this.connected = true;
    setTimeout(() => {
      this.dispatch('connect');
      this.emitRoomsList();
    }, 20);
  }

  disconnect() {
    this.clearTimers();
    this.connected = false;
    this.dispatch('disconnect');
  }

  on<E extends LocalEventName>(event: E, fn: (...args: never[]) => void) {
    const key = String(event);
    let set = this.listeners.get(key);
    if (!set) {
      set = new Set();
      this.listeners.set(key, set);
    }
    set.add(fn as unknown as ListenerFn);
    return this;
  }

  off<E extends LocalEventName>(event: E, fn?: (...args: never[]) => void) {
    const key = String(event);
    if (!fn) {
      this.listeners.delete(key);
      return this;
    }
    this.listeners.get(key)?.delete(fn as unknown as ListenerFn);
    return this;
  }

  private dispatch(event: string, ...args: unknown[]) {
    this.listeners.get(event)?.forEach(fn => {
      try {
        fn(...args);
      } catch {
        // noop
      }
    });
  }

  private clearTimers() {
    if (this.botTimer) {
      clearTimeout(this.botTimer);
      this.botTimer = null;
    }
    if (this.phaseTimer) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
  }

  private emitRoomsList() {
    this.dispatch('rooms_list', []);
  }

  private isExtended(room: LocalRoom): boolean {
    return room.mode === 'chaos' || room.mode === 'simultaneous';
  }

  private addLog(room: LocalRoom, msg: string) {
    room.battleLog.push(msg);
    if (room.battleLog.length > 80) room.battleLog.shift();
  }

  private drawCards(room: LocalRoom, count: number): PartCard[] {
    const drawn: PartCard[] = [];
    for (let i = 0; i < count; i++) {
      if (room.deck.length === 0) {
        if (room.discardPile.length === 0) break;
        room.deck = shuffle(room.discardPile).map(c => ({ ...c, agedTurns: 0 }));
        room.discardPile = [];
        this.addLog(room, '山札が尽きたため、捨て札をシャッフルして山札を再構築！');
      }
      const card = room.deck.shift();
      if (card) drawn.push({ ...card, agedTurns: 0 });
    }
    return drawn;
  }

  private refillHand(room: LocalRoom, p: LocalPlayer) {
    const need = HAND_SIZE - p.hand.length;
    if (need > 0) p.hand.push(...this.drawCards(room, need));
  }

  private discardChimera(room: LocalRoom, c: Chimera) {
    room.discardPile.push(
      { ...c.right, agedTurns: 0 },
      { ...c.body, agedTurns: 0 },
      { ...c.left, agedTurns: 0 }
    );
    if (c.equipment) room.discardPile.push({ ...c.equipment, agedTurns: 0 });
  }

  private maskBluff(c: Chimera): Chimera {
    return {
      ...c,
      body: {
        ...c.body,
        originName: '覆面',
        partName: '・？？？・',
        might: 0,
        wisdom: 0,
        description: '（覆面召喚中：バトル開始まで正体と効果は秘密）',
        effect: '？？？',
        effectType: undefined,
        effectValue: undefined,
      },
      equipment: c.equipment
        ? {
            ...c.equipment,
            originName: '覆面装備',
            partName: '【？？？】',
            might: 0,
            wisdom: 0,
            description: '（秘密の装備）',
            effect: '？？？',
            effectType: undefined,
            effectValue: undefined,
          }
        : null,
      name: `${c.right.partName}・？？？・${c.left.partName}`,
      description: `${c.right.description}（正体不明のオーラを纏い、）${c.left.description}`,
      stats: { might: 0, wisdom: 0, total: 0 },
      ultimateName: '奥義【？？？】',
      synergies: [],
      badges: ['🎭 覆面召喚'],
      chronicle: '【情報統制中】バトルで正体が明かされるまで詳細は伏せられている。',
    };
  }

  private computeMvp(room: LocalRoom): MvpAwards {
    let strongest: MvpAwards['strongest'] = null;
    let mostLiked: MvpAwards['mostLiked'] = null;
    let mostSteals: MvpAwards['mostSteals'] = null;
    for (const p of room.players) {
      if (p.stealCount > 0 && (!mostSteals || p.stealCount > mostSteals.count)) {
        mostSteals = { playerName: p.name, count: p.stealCount };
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

  private broadcast() {
    const room = this.room;
    if (!room) return;
    room.stateVersion += 1;
    const me = room.players.find(p => p.id === HUMAN_ID);
    const shouldMask =
      room.pendingChimera?.isBluff &&
      room.phase === 'intercept_wait' &&
      room.pendingAttackerId !== HUMAN_ID;

    const state: PublicGameState = {
      roomId: room.id,
      roomName: room.roomName,
      isPublic: false,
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
        pingMs: 1,
        connectionQuality: 'good',
        insuranceAvailable: p.insuranceAvailable,
        tributeUsed: p.tributeUsed,
        hasInterceptPreset: Boolean(p.interceptPreset),
        hasNextTurnQueue: Boolean(p.nextTurnQueue),
        timeBankMs: p.timeBankMs,
        stealCount: p.stealCount,
      })),
      spectators: [],
      isSpectator: false,
      currentGrail: room.currentGrail,
      grailDeckCount: room.grailDeck.length,
      deckCount: room.deck.length,
      discardPileCount: room.discardPile.length,
      battleLog: [...room.battleLog],
      winner: room.winner,
      isDraw: room.isDraw,
      turnPlayerId: room.turnPlayerId,
      turnNumber: room.turnNumber,
      grailTurnsElapsed: room.grailTurnsElapsed,
      pendingAttackerId: room.pendingAttackerId,
      pendingDefenderId: room.pendingDefenderId,
      pendingChimera: room.pendingChimera
        ? (shouldMask ? this.maskBluff(room.pendingChimera) : room.pendingChimera)
        : null,
      defeatedPlayerIds: [...room.defeatedPlayerIds],
      stealableParts: room.pendingAttackerId === HUMAN_ID ? [...room.stealableParts] : [],
      interceptDeadline: room.interceptDeadline,
      winTargetCount: room.winTargetCount,
      rematchVoterIds: [...room.rematchVoterIds],
      myHand: me ? [...me.hand] : [],
      serverTime: Date.now(),
      stateVersion: room.stateVersion,
      bets: { ...room.bets },
      activeEvent: room.activeEvent,
      simultaneousSubmittedIds: Object.keys(room.simultaneousSubmissions),
      customCardsCount: room.customCards.length,
      mvpAwards: room.phase === 'game_over' ? this.computeMvp(room) : undefined,
    };
    this.dispatch('game_state', state);
  }

  private addBotToRoom(room: LocalRoom, personality: BotPersonality) {
    if (room.players.length >= 4) {
      this.dispatch('error', 'ルームが満員です（最大4人）');
      return;
    }
    const idx = room.players.filter(p => p.isBot).length;
    const pool = BOT_NAMES[personality];
    const botId = `bot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    room.players.push({
      id: botId,
      name: pool[idx % pool.length],
      hand: [],
      hallOfFame: [],
      ready: true,
      connected: true,
      isBot: true,
      botPersonality: personality,
      insuranceAvailable: true,
      tributeUsed: false,
      interceptPreset: null,
      nextTurnQueue: null,
      timeBankMs: 0,
      stealCount: 0,
      pendingBonusDraws: 0,
    });
    this.addLog(room, `${pool[idx % pool.length]}（CPU）が参戦しました！`);
  }

  private extractParts(
    hand: PartCard[],
    rightId: string,
    bodyId: string,
    leftId: string,
    equipmentId?: string | null
  ) {
    const right = hand.find(c => c.id === rightId && c.type === 'right_arm');
    const body = hand.find(c => c.id === bodyId && c.type === 'body');
    const left = hand.find(c => c.id === leftId && c.type === 'left_arm');
    if (!right || !body || !left) return null;
    let equipment: PartCard | null = null;
    if (equipmentId) {
      equipment = hand.find(c => c.id === equipmentId && c.type === 'equipment') ?? null;
      if (!equipment) return null;
    }
    return { right, body, left, equipment };
  }

  private startGame(room: LocalRoom) {
    this.clearTimers();
    if (room.players.length < 2) {
      this.addBotToRoom(room, 'brawn');
    }
    room.deck = shuffle([...HERO_CARDS, ...room.customCards]).map(c => ({ ...c, agedTurns: 0 }));
    room.discardPile = [];
    const grails = room.mode === 'chaos' ? [...GRAIL_CARDS, ...CHAOS_GRAIL_CARDS] : [...GRAIL_CARDS];
    room.grailDeck = shuffle(grails);
    room.currentGrail = room.grailDeck[0] ?? null;
    room.battleLog = ['🧪 ローカルテストプレイ開始！'];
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
      p.hand = this.drawCards(room, HAND_SIZE);
      p.ready = p.isBot;
      p.insuranceAvailable = true;
      p.tributeUsed = false;
      p.interceptPreset = null;
      p.nextTurnQueue = null;
      p.timeBankMs = 0;
      p.stealCount = 0;
      p.pendingBonusDraws = 0;
    });

    if (room.currentGrail) {
      this.addLog(room, `最初の聖杯:「${room.currentGrail.name}」（${room.currentGrail.description}）`);
    }
    this.addLog(room, `勝利条件: 殿堂入り ${room.winTargetCount} 体達成で優勝！`);

    if (room.mode === 'simultaneous') {
      this.startSimultaneousRound(room);
      return;
    }

    room.phase = 'player_action';
    room.turnPlayerId = room.players[0].id;
    room.players[0].hand.push(...this.drawCards(room, 1));
    room.interceptDeadline = Date.now() + 45000;
    this.addLog(room, `▶ ${room.players[0].name} のターン！（山札から1枚ドロー）`);
    this.broadcast();
    this.scheduleNextAction(room);
  }

  private startSimultaneousRound(room: LocalRoom) {
    this.clearTimers();
    room.phase = 'simultaneous_pick';
    room.turnPlayerId = null;
    room.simultaneousSubmissions = {};
    room.players.forEach(p => this.refillHand(room, p));
    room.interceptDeadline = Date.now() + 35000;
    this.addLog(room, `⚡ ラウンド${room.turnNumber} 同時召喚スタート！全員一斉にキメラを組んで出撃せよ！`);
    this.broadcast();

    this.botTimer = setTimeout(() => {
      if (!this.room || this.room.phase !== 'simultaneous_pick') return;
      for (const p of this.room.players) {
        if (!p.isBot || this.room.simultaneousSubmissions[p.id]) continue;
        const chosen = chooseBotParts(p.hand, this.room.currentGrail, p.botPersonality ?? 'brawn', true, false);
        if (chosen) {
          const used = new Set([chosen.right.id, chosen.body.id, chosen.left.id, ...(chosen.equipment ? [chosen.equipment.id] : [])]);
          p.hand = p.hand.filter(c => !used.has(c.id));
          this.room.simultaneousSubmissions[p.id] = {
            chimera: buildChimera(chosen.right, chosen.body, chosen.left, chosen.equipment, {
              applySynergies: true,
              summonerId: p.id,
            }),
          };
        } else {
          this.room.simultaneousSubmissions[p.id] = { chimera: null, keepCardId: p.hand[0]?.id ?? null };
        }
      }
      this.tryResolveSimultaneous(this.room);
    }, 500);
  }

  private tryResolveSimultaneous(room: LocalRoom) {
    if (!room.players.every(p => Boolean(room.simultaneousSubmissions[p.id]))) {
      this.broadcast();
      return;
    }
    this.clearTimers();
    const grail = room.currentGrail;
    if (!grail) return;

    const entries: Array<{ player: LocalPlayer; chimera: Chimera }> = [];
    for (const p of room.players) {
      const sub = room.simultaneousSubmissions[p.id];
      if (!sub?.chimera) {
        const keep = sub?.keepCardId ? p.hand.find(c => c.id === sub.keepCardId) : null;
        room.discardPile.push(...p.hand.filter(c => !keep || c.id !== keep.id).map(c => ({ ...c, agedTurns: 0 })));
        p.hand = keep ? [keep] : [];
        this.refillHand(room, p);
        this.addLog(room, `🔄 ${p.name} はパスして手札を交換した`);
      } else {
        entries.push({ player: p, chimera: sub.chimera });
      }
    }

    if (entries.length === 0) {
      this.addLog(room, '全員がパス！次のラウンドへ進みます');
      room.turnNumber += 1;
      this.startSimultaneousRound(room);
      return;
    }

    let champion = entries[0];
    for (let i = 1; i < entries.length; i++) {
      const challenger = entries[i];
      const res = resolveBattle(champion.chimera, challenger.chimera, grail, champion.player.name, challenger.player.name, {
        applySynergies: true,
        enableNemesis: true,
        attackerHallCount: champion.player.hallOfFame.length,
        defenderHallCount: challenger.player.hallOfFame.length,
      });
      this.dispatch('battle_result', res);
      if (res.winner === 'defender') {
        this.discardChimera(room, champion.chimera);
        champion = challenger;
      } else {
        this.discardChimera(room, challenger.chimera);
      }
    }

    champion.player.hallOfFame.push(champion.chimera);
    champion.player.stealCount += 1;
    this.addLog(room, `🏆 一斉バトル制覇！${champion.player.name} の「${champion.chimera.name}」が聖杯「${grail.name}」を獲得！`);
    this.advanceGrail(room);
    if (this.checkWinner(room)) {
      this.broadcast();
      return;
    }
    room.turnNumber += 1;
    this.startSimultaneousRound(room);
  }

  private advanceGrail(room: LocalRoom) {
    room.grailDeck.shift();
    room.grailTurnsElapsed = 0;
    room.currentGrail = room.grailDeck[0] ?? null;
    if (room.currentGrail) {
      this.addLog(room, `次の聖杯が公開された:「${room.currentGrail.name}」（${room.currentGrail.description}）`);
    }
  }

  private checkWinner(room: LocalRoom): boolean {
    const win = room.players.find(p => p.hallOfFame.length >= room.winTargetCount);
    if (win) {
      this.clearTimers();
      room.phase = 'game_over';
      room.winner = win.name;
      room.isDraw = false;
      room.pendingChimera = null;
      room.interceptDeadline = null;
      this.addLog(room, `🏆 ${win.name} が ${room.winTargetCount} 体を殿堂入りさせて優勝しました！`);
      return true;
    }
    if (!room.currentGrail) {
      this.clearTimers();
      const maxHall = Math.max(...room.players.map(p => p.hallOfFame.length));
      const tops = room.players.filter(p => p.hallOfFame.length === maxHall);
      room.phase = 'game_over';
      room.isDraw = tops.length > 1;
      room.winner = tops.map(p => p.name).join('・');
      room.pendingChimera = null;
      room.interceptDeadline = null;
      this.addLog(room, `🏆 聖杯切れのため ${room.winner} の${room.isDraw ? '引き分け' : '勝利'}！`);
      return true;
    }
    return false;
  }

  private advanceTurn(room: LocalRoom) {
    this.clearTimers();
    const prev = room.players.find(p => p.id === room.turnPlayerId);
    if (prev && prev.hand.length < HAND_SIZE) {
      this.refillHand(room, prev);
    }

    if (room.mode === 'chaos') {
      room.players.forEach(p => p.hand.forEach(c => { c.agedTurns = (c.agedTurns ?? 0) + 1; }));
      room.activeEvent = null;
      room.grailTurnsElapsed += 1;
      if (room.grailTurnsElapsed >= 3 && room.grailDeck.length > 1) {
        room.grailTurnsElapsed = 0;
        const old = room.grailDeck.shift();
        if (old) room.grailDeck.push(old);
        room.currentGrail = room.grailDeck[0] ?? null;
        if (room.currentGrail) {
          room.activeEvent = `⚡ 聖杯突然変異！「${room.currentGrail.name}」に変化！`;
          this.addLog(room, room.activeEvent);
        }
      }
      if (room.turnNumber > 1 && room.turnNumber % 5 === 0) {
        const idxList = room.players.map(p => p.hand.findIndex(c => c.type === 'left_arm'));
        if (idxList.every(i => i >= 0)) {
          const moved = room.players.map((p, idx) => p.hand.splice(idxList[idx], 1)[0]);
          room.players.forEach((_, idx) => {
            room.players[(idx + 1) % room.players.length].hand.push(moved[idx]);
          });
          room.activeEvent = '🚢 時空イベント【黒船来航】！全員の左腕パーツが右隣へ渡った！';
          this.addLog(room, room.activeEvent);
        }
      }
    }

    room.pendingAttackerId = null;
    room.pendingDefenderId = null;
    room.pendingChimera = null;
    room.defeatedPlayerIds = [];
    room.stealableParts = [];
    room.bets = {};
    room.phase = 'player_action';
    room.turnNumber += 1;
    room.turnIndex = (room.turnIndex + 1) % room.players.length;
    const next = room.players[room.turnIndex];
    room.turnPlayerId = next.id;
    const bonus = next.pendingBonusDraws;
    next.pendingBonusDraws = 0;
    next.hand.push(...this.drawCards(room, 1 + bonus));
    room.interceptDeadline = next.isBot ? null : Date.now() + 45000 + next.timeBankMs;
    this.addLog(
      room,
      bonus > 0
        ? `▶ ${next.name} のターン！（1枚ドロー ＋ 予想的中ボーナス+${bonus}枚！）`
        : `▶ ${next.name} のターン！（山札から1枚ドロー）`
    );
    this.broadcast();
    this.scheduleNextAction(room);
  }

  private awardBets(room: LocalRoom, winner: 'attacker' | 'defender' | 'draw' | 'walkover') {
    const mapped = winner === 'walkover' ? 'attacker' : winner;
    for (const [id, pick] of Object.entries(room.bets)) {
      if (pick === mapped) {
        const voter = room.players.find(p => p.id === id);
        if (voter) {
          voter.pendingBonusDraws += 1;
          this.addLog(room, `🎯 予想的中！${voter.name} は次の自ターンに追加ドロー+1を獲得！`);
        }
      }
    }
    room.bets = {};
  }

  private moveToIntercept(room: LocalRoom, defenderId: string) {
    this.clearTimers();
    const def = room.players.find(p => p.id === defenderId);
    if (!def) return;
    room.phase = 'intercept_wait';
    room.pendingDefenderId = defenderId;
    room.bets = {};
    room.interceptDeadline = Date.now() + 30000;
    this.addLog(room, `🛡️ ${def.name} に攻撃！迎え撃つか不戦敗を選択してください`);
    this.broadcast();
    this.scheduleNextAction(room);
  }

  private performSummon(
    room: LocalRoom,
    attacker: LocalPlayer,
    defender: LocalPlayer,
    parts: { right: PartCard; body: PartCard; left: PartCard; equipment: PartCard | null },
    isBluff = false,
    shout?: string
  ) {
    if (!attacker.isBot && room.interceptDeadline && room.interceptDeadline - Date.now() >= 10000) {
      attacker.timeBankMs = Math.min(30000, attacker.timeBankMs + 5000);
    }
    const used = new Set([parts.right.id, parts.body.id, parts.left.id, ...(parts.equipment ? [parts.equipment.id] : [])]);
    attacker.hand = attacker.hand.filter(c => !used.has(c.id));
    const chimera = buildChimera(parts.right, parts.body, parts.left, parts.equipment, {
      applySynergies: this.isExtended(room),
      applyAging: room.mode === 'chaos',
      isBluff,
      shout,
      summonerId: attacker.id,
    });
    room.pendingChimera = chimera;
    room.pendingAttackerId = attacker.id;
    room.defeatedPlayerIds = [];
    room.stealableParts = [];
    this.addLog(
      room,
      isBluff
        ? `🎭 ${attacker.name} が覆面キメラ「${chimera.right.partName}・？？？・${chimera.left.partName}」を召喚し、${defender.name} に攻撃！`
        : `⚡ ${attacker.name} が「${chimera.name}」（武力:${chimera.stats.might} / 知力:${chimera.stats.wisdom}）を召喚し、${defender.name} に攻撃！`
    );
    this.moveToIntercept(room, defender.id);
  }

  private performIntercept(
    room: LocalRoom,
    defender: LocalPlayer,
    parts: { right: PartCard; body: PartCard; left: PartCard; equipment: PartCard | null },
    isBluff = false,
    shout?: string
  ) {
    const attacker = room.players.find(p => p.id === room.pendingAttackerId);
    if (!attacker || !room.pendingChimera || !room.currentGrail) return;
    this.clearTimers();

    const used = new Set([parts.right.id, parts.body.id, parts.left.id, ...(parts.equipment ? [parts.equipment.id] : [])]);
    defender.hand = defender.hand.filter(c => !used.has(c.id));
    const defChimera = buildChimera(parts.right, parts.body, parts.left, parts.equipment, {
      applySynergies: this.isExtended(room),
      applyAging: room.mode === 'chaos',
      isBluff,
      shout,
      summonerId: defender.id,
    });
    if (room.pendingChimera.isBluff) {
      room.pendingChimera.isBluff = false;
      this.addLog(room, `🎭 覆面解除！攻撃側の正体は「${room.pendingChimera.name}」だった！`);
    }
    this.addLog(room, `🛡️ ${defender.name} が「${defChimera.name}」で迎え撃った！`);

    const extended = this.isExtended(room);
    const result = resolveBattle(room.pendingChimera, defChimera, room.currentGrail, attacker.name, defender.name, {
      applySynergies: extended,
      applyAging: room.mode === 'chaos',
      enableNemesis: extended,
      attackerHallCount: attacker.hallOfFame.length,
      defenderHallCount: defender.hallOfFame.length,
    });
    result.log.forEach(l => this.addLog(room, l));
    this.awardBets(room, result.winner);
    this.dispatch('battle_result', result);

    if (result.winner === 'attacker') {
      room.pendingChimera = result.attackerChimera;
      const d = result.defenderChimera ?? defChimera;
      room.stealableParts = [d.right, d.body, d.left, ...(d.equipment ? [d.equipment] : [])];
      room.phase = 'steal_part';
      room.interceptDeadline = Date.now() + 20000;
      this.addLog(room, `🎁 ${attacker.name} は ${defender.name} のパーツから1枚奪えます！`);
      this.broadcast();
      this.scheduleNextAction(room);
    } else {
      this.discardChimera(room, result.attackerChimera);
      this.discardChimera(room, result.defenderChimera ?? defChimera);
      this.addLog(room, '💥 勝ち抜きストップ！両者の偉人は捨て札となりターン終了！');
      this.advanceTurn(room);
    }
  }

  private resolveForfeit(room: LocalRoom, defenderId: string) {
    this.clearTimers();
    const attacker = room.players.find(p => p.id === room.pendingAttackerId);
    const defender = room.players.find(p => p.id === defenderId);
    if (!attacker || !defender || !room.pendingChimera) return;

    const revealed = { ...room.pendingChimera, isBluff: false };
    room.pendingChimera = revealed;
    const log = [`${defender.name} は召喚できず不戦敗！`];
    if (defender.hand.length > 0) {
      const idx = Math.floor(Math.random() * defender.hand.length);
      const stolen = defender.hand.splice(idx, 1)[0];
      attacker.hand.push(stolen);
      attacker.stealCount += 1;
      log.push(`${attacker.name} は ${defender.name} の手札から「${stolen.partName}」を奪った！`);
    }
    log.forEach(l => this.addLog(room, l));
    this.awardBets(room, 'walkover');
    this.dispatch('battle_result', {
      id: `battle-${Date.now()}`,
      timestamp: Date.now(),
      attackerName: attacker.name,
      defenderName: defender.name,
      attackerChimera: revealed,
      defenderChimera: null,
      winner: 'walkover',
      log,
      breakdown: room.currentGrail
        ? {
            grailName: room.currentGrail.name,
            grailRuleType: room.currentGrail.ruleType,
            grailDescription: room.currentGrail.description,
            attackerBase: { might: revealed.stats.might, wisdom: revealed.stats.wisdom },
            defenderBase: null,
            attackerFinal: { might: revealed.stats.might, wisdom: revealed.stats.wisdom },
            defenderFinal: null,
            attackerScore: null,
            defenderScore: null,
            effectsNegatedByGrail: false,
            attackerEffectsNegated: false,
            defenderEffectsNegated: false,
          }
        : undefined,
    });
    this.handleAttackerWinStep(room, defenderId);
  }

  private finalizeSteal(room: LocalRoom, cardId: string, equipImmediately: boolean) {
    this.clearTimers();
    const attacker = room.players.find(p => p.id === room.pendingAttackerId);
    const defenderId = room.pendingDefenderId;
    if (!attacker || !defenderId) return;

    const idx = room.stealableParts.findIndex(c => c.id === cardId);
    const stolen = room.stealableParts.splice(idx >= 0 ? idx : 0, 1)[0];
    if (stolen) {
      attacker.stealCount += 1;
      if (equipImmediately && room.pendingChimera) {
        const cur = room.pendingChimera;
        let nextR = cur.right;
        let nextB = cur.body;
        let nextL = cur.left;
        let nextEq = cur.equipment ?? null;
        if (stolen.type === 'right_arm') nextR = stolen;
        else if (stolen.type === 'body') nextB = stolen;
        else if (stolen.type === 'left_arm') nextL = stolen;
        else if (stolen.type === 'equipment') nextEq = stolen;
        const rebuilt = buildChimera(nextR, nextB, nextL, nextEq, {
          applySynergies: this.isExtended(room),
          applyAging: room.mode === 'chaos',
          shout: cur.shout,
          summonerId: attacker.id,
        });
        rebuilt.einsteinUsed = cur.einsteinUsed;
        rebuilt.likeCount = cur.likeCount ?? 0;
        room.pendingChimera = rebuilt;
        this.addLog(room, `🔧 現地調達！${attacker.name} は「${stolen.partName}」を即合体させ「${rebuilt.name}」へ進化！`);
      } else {
        attacker.hand.push({ ...stolen, agedTurns: 0 });
        this.addLog(room, `🎁 ${attacker.name} は相手の「${stolen.partName}」を奪って手札に加えた！`);
      }
    }
    room.discardPile.push(...room.stealableParts.map(c => ({ ...c, agedTurns: 0 })));
    room.stealableParts = [];
    this.handleAttackerWinStep(room, defenderId);
  }

  private handleAttackerWinStep(room: LocalRoom, beatenId: string) {
    if (!room.defeatedPlayerIds.includes(beatenId)) room.defeatedPlayerIds.push(beatenId);
    const attacker = room.players.find(p => p.id === room.pendingAttackerId);
    if (!attacker || !room.pendingChimera) return;
    const attIdx = room.players.findIndex(p => p.id === attacker.id);
    let nextTarget: LocalPlayer | null = null;
    for (let o = 1; o < room.players.length; o++) {
      const cand = room.players[(attIdx + o) % room.players.length];
      if (cand.id !== attacker.id && !room.defeatedPlayerIds.includes(cand.id)) {
        nextTarget = cand;
        break;
      }
    }
    if (nextTarget) {
      this.addLog(room, `🔥 勝ち抜きバトル継続！${attacker.name} の「${room.pendingChimera.name}」が ${nextTarget.name} へ迫る！`);
      this.moveToIntercept(room, nextTarget.id);
    } else {
      attacker.hallOfFame.push(room.pendingChimera);
      this.addLog(room, `🏆 全員撃破！${attacker.name} の「${room.pendingChimera.name}」が聖杯「${room.currentGrail?.name ?? ''}」を獲得して殿堂入り！`);
      this.advanceGrail(room);
      if (this.checkWinner(room)) this.broadcast();
      else this.advanceTurn(room);
    }
  }

  private performExchange(room: LocalRoom, player: LocalPlayer, keepCardId: string | null) {
    const keep = keepCardId ? player.hand.find(c => c.id === keepCardId) ?? null : null;
    room.discardPile.push(...player.hand.filter(c => !keep || c.id !== keep.id).map(c => ({ ...c, agedTurns: 0 })));
    player.hand = keep ? [keep] : [];
    this.refillHand(room, player);
    this.addLog(
      room,
      keep
        ? `🔄 ${player.name} は「${keep.partName}」を残して手札をすべて交換した！`
        : `🔄 ${player.name} は手札を7枚引き直した！`
    );
    this.advanceTurn(room);
  }

  private scheduleNextAction(room: LocalRoom) {
    this.clearTimers();
    if (room.phase === 'waiting' || room.phase === 'game_over') return;

    if (room.phase === 'player_action' && room.turnPlayerId) {
      const tp = room.players.find(p => p.id === room.turnPlayerId);
      if (!tp) return;
      if (!tp.isBot && tp.nextTurnQueue) {
        const q = tp.nextTurnQueue;
        tp.nextTurnQueue = null;
        this.botTimer = setTimeout(() => {
          if (!this.room || this.room.phase !== 'player_action' || this.room.turnPlayerId !== tp.id) return;
          const target = this.room.players.find(p => p.id === q.targetId && p.id !== tp.id) ?? this.room.players.find(p => p.id !== tp.id);
          const parts = this.extractParts(tp.hand, q.rightId, q.bodyId, q.leftId, q.equipmentId);
          if (target && parts) this.performSummon(this.room, tp, target, parts, Boolean(q.isBluff), q.shout);
          else this.broadcast();
        }, 250);
        return;
      }
      if (tp.isBot) {
        this.botTimer = setTimeout(() => {
          if (!this.room || this.room.phase !== 'player_action' || this.room.turnPlayerId !== tp.id) return;
          const chosen = chooseBotParts(tp.hand, this.room.currentGrail, tp.botPersonality ?? 'brawn', this.isExtended(this.room), this.room.mode === 'chaos');
          const target = this.room.players.filter(p => p.id !== tp.id).sort((a, b) => b.hallOfFame.length - a.hallOfFame.length)[0];
          if (chosen && target) {
            this.performSummon(this.room, tp, target, chosen, tp.botPersonality === 'chaos' && Math.random() < 0.3, 'AI演算完了！');
          } else {
            this.performExchange(this.room, tp, tp.hand[0]?.id ?? null);
          }
        }, 700);
      }
      return;
    }

    if (room.phase === 'intercept_wait' && room.pendingDefenderId) {
      const def = room.players.find(p => p.id === room.pendingDefenderId);
      if (!def) return;
      if (def.isBot) {
        this.botTimer = setTimeout(() => {
          if (!this.room || this.room.phase !== 'intercept_wait' || this.room.pendingDefenderId !== def.id) return;
          const chosen = chooseBotParts(def.hand, this.room.currentGrail, def.botPersonality ?? 'brawn', this.isExtended(this.room), this.room.mode === 'chaos');
          if (chosen) this.performIntercept(this.room, def, chosen, false, '迎撃システム起動！');
          else this.resolveForfeit(this.room, def.id);
        }, 750);
      } else if (def.interceptPreset) {
        const pr = def.interceptPreset;
        def.interceptPreset = null;
        this.botTimer = setTimeout(() => {
          if (!this.room || this.room.phase !== 'intercept_wait' || this.room.pendingDefenderId !== def.id) return;
          const parts = this.extractParts(def.hand, pr.rightId, pr.bodyId, pr.leftId, pr.equipmentId);
          if (parts) {
            this.addLog(this.room, `⚡ ${def.name} の「事前予約キメラ」が自動迎撃！`);
            this.performIntercept(this.room, def, parts, Boolean(pr.isBluff), pr.shout);
          } else {
            this.broadcast();
          }
        }, 300);
      } else {
        // 人間防御側のタイムアウト＋九死に一生保険
        this.phaseTimer = setTimeout(() => {
          if (!this.room || this.room.phase !== 'intercept_wait' || this.room.pendingDefenderId !== def.id) return;
          if (def.insuranceAvailable) {
            const auto = chooseBotParts(def.hand, this.room.currentGrail, 'brawn', this.isExtended(this.room), this.room.mode === 'chaos');
            if (auto) {
              def.insuranceAvailable = false;
              this.addLog(this.room, `🛟 九死に一生チケット発動！時間切れのため ${def.name} の自動防衛キメラが出撃！`);
              this.performIntercept(this.room, def, auto, false, '緊急自動防衛！');
              return;
            }
          }
          this.resolveForfeit(this.room, def.id);
        }, 32000);
      }
      return;
    }

    if (room.phase === 'steal_part' && room.pendingAttackerId) {
      const att = room.players.find(p => p.id === room.pendingAttackerId);
      if (att?.isBot && room.stealableParts.length > 0) {
        this.botTimer = setTimeout(() => {
          if (!this.room || this.room.phase !== 'steal_part' || this.room.stealableParts.length === 0) return;
          const best = [...this.room.stealableParts].sort((a, b) => (b.might + b.wisdom) - (a.might + a.wisdom))[0];
          this.finalizeSteal(this.room, best.id, false);
        }, 650);
      }
    }
  }

  emit<E extends keyof ClientToServerEvents>(
    event: E,
    ...args: Parameters<ClientToServerEvents[E]>
  ) {
    const payload = args[0] as Record<string, unknown> | undefined;

    switch (event) {
      case 'list_rooms':
        this.emitRoomsList();
        return;

      case 'ping_check':
        this.dispatch('pong_reply', {
          clientTs: Number(payload?.clientTs) || Date.now(),
          serverTs: Date.now(),
        });
        return;

      case 'join_room': {
        const roomId = String(payload?.roomId || 'demo-room').trim() || 'demo-room';
        const playerName = String(payload?.playerName || 'プレイヤー').trim() || 'プレイヤー';
        const mode: GameMode =
          payload?.mode === 'standard' || payload?.mode === 'simultaneous' ? payload.mode : 'chaos';
        const roomName = String(payload?.roomName || roomId).trim() || roomId;

        if (!this.room || this.room.id !== roomId) {
          this.clearTimers();
          this.room = {
            id: roomId,
            roomName,
            mode,
            players: [
              {
                id: HUMAN_ID,
                name: playerName,
                avatarUrl: typeof payload?.avatarUrl === 'string' ? payload.avatarUrl : undefined,
                hand: [],
                hallOfFame: [],
                ready: false,
                connected: true,
                isBot: false,
                insuranceAvailable: true,
                tributeUsed: false,
                interceptPreset: null,
                nextTurnQueue: null,
                timeBankMs: 0,
                stealCount: 0,
                pendingBonusDraws: 0,
              },
            ],
            deck: [],
            discardPile: [],
            grailDeck: [],
            currentGrail: null,
            phase: 'waiting',
            battleLog: ['🧪 テストプレイ部屋を作成しました（CPUは自由に追加・変更できます）'],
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
            customCards: [],
            simultaneousSubmissions: {},
          };
          // テストプレイですぐ遊べるようにCPUを1体自動配置
          this.addBotToRoom(this.room, 'brawn');
        }
        this.dispatch('room_joined', { roomId: this.room.id, playerId: HUMAN_ID });
        this.broadcast();
        return;
      }

      case 'add_bot': {
        if (!this.room || this.room.phase !== 'waiting') return;
        const personality: BotPersonality =
          payload?.personality === 'wisdom' || payload?.personality === 'chaos'
            ? payload.personality
            : 'brawn';
        this.addBotToRoom(this.room, personality);
        this.broadcast();
        return;
      }

      case 'remove_bot': {
        if (!this.room || this.room.phase !== 'waiting') return;
        const botId = String(payload?.botId || '');
        this.room.players = this.room.players.filter(p => !(p.isBot && p.id === botId));
        this.broadcast();
        return;
      }

      case 'add_custom_card': {
        if (!this.room || this.room.phase !== 'waiting') return;
        if (this.room.customCards.length >= 8) {
          this.dispatch('error', 'カスタムカードは1部屋あたり最大8枚までです');
          return;
        }
        const type = String(payload?.type || '') as PartCard['type'];
        const originName = String(payload?.originName || '').trim().slice(0, 12);
        const partName = String(payload?.partName || '').trim().slice(0, 14);
        const description = String(payload?.description || '').trim().slice(0, 40);
        if (!originName || !partName || !description) return;
        this.room.customCards.push({
          id: `custom_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
          type,
          originName,
          partName,
          might: Math.max(0, Math.min(1300, Math.round(Number(payload?.might) || 0))),
          wisdom: Math.max(0, Math.min(1300, Math.round(Number(payload?.wisdom) || 0))),
          imageUrl: '/images/davinci.svg',
          description,
          customFlag: true,
        });
        this.addLog(this.room, `✨ カスタムパーツ「${partName}」を山札に追加しました！`);
        this.broadcast();
        return;
      }

      case 'ready': {
        if (!this.room || this.room.phase !== 'waiting') return;
        const me = this.room.players.find(p => p.id === HUMAN_ID);
        if (me) me.ready = true;
        this.startGame(this.room);
        return;
      }

      case 'unready': {
        if (!this.room || this.room.phase !== 'waiting') return;
        const me = this.room.players.find(p => p.id === HUMAN_ID);
        if (me) me.ready = false;
        this.broadcast();
        return;
      }

      case 'leave_room':
        this.clearTimers();
        this.room = null;
        this.dispatch('left_room');
        return;

      case 'restart_game':
        if (!this.room || this.room.phase !== 'game_over') return;
        this.startGame(this.room);
        return;

      case 'cancel_restart_game':
        return;

      case 'exchange_hand': {
        if (!this.room || this.room.phase !== 'player_action' || this.room.turnPlayerId !== HUMAN_ID) return;
        const me = this.room.players.find(p => p.id === HUMAN_ID);
        if (!me) return;
        this.performExchange(this.room, me, (payload?.keepCardId as string | null) ?? null);
        return;
      }

      case 'tribute_grail': {
        if (!this.room || this.room.phase !== 'player_action' || this.room.turnPlayerId !== HUMAN_ID) return;
        const me = this.room.players.find(p => p.id === HUMAN_ID);
        if (!me || me.tributeUsed) return;
        const discardId = String(payload?.discardCardId || '');
        const idx = me.hand.findIndex(c => c.id === discardId);
        if (idx === -1) return;
        const [sacrificed] = me.hand.splice(idx, 1);
        this.room.discardPile.push({ ...sacrificed, agedTurns: 0 });
        me.tributeUsed = true;
        const pool = shuffle(
          (this.room.mode === 'chaos' ? [...GRAIL_CARDS, ...CHAOS_GRAIL_CARDS] : [...GRAIL_CARDS])
            .filter(g => g.id !== this.room?.currentGrail?.id)
        );
        if (pool[0]) {
          this.room.currentGrail = pool[0];
          this.room.grailTurnsElapsed = 0;
          this.addLog(this.room, `🍷 聖杯への貢ぎ物！聖杯が「${pool[0].name}」（${pool[0].description}）に書き換わった！`);
        }
        this.broadcast();
        return;
      }

      case 'summon': {
        if (!this.room || this.room.phase !== 'player_action' || this.room.turnPlayerId !== HUMAN_ID) return;
        const me = this.room.players.find(p => p.id === HUMAN_ID);
        const target = this.room.players.find(p => p.id === String(payload?.targetId || '') && p.id !== HUMAN_ID);
        if (!me || !target) return;
        const parts = this.extractParts(
          me.hand,
          String(payload?.rightId || ''),
          String(payload?.bodyId || ''),
          String(payload?.leftId || ''),
          (payload?.equipmentId as string | null) ?? null
        );
        if (!parts) return;
        this.performSummon(this.room, me, target, parts, Boolean(payload?.isBluff), typeof payload?.shout === 'string' ? payload.shout : undefined);
        return;
      }

      case 'intercept': {
        if (!this.room || this.room.phase !== 'intercept_wait' || this.room.pendingDefenderId !== HUMAN_ID) return;
        const me = this.room.players.find(p => p.id === HUMAN_ID);
        if (!me) return;
        const parts = this.extractParts(
          me.hand,
          String(payload?.rightId || ''),
          String(payload?.bodyId || ''),
          String(payload?.leftId || ''),
          (payload?.equipmentId as string | null) ?? null
        );
        if (!parts) return;
        this.performIntercept(this.room, me, parts, Boolean(payload?.isBluff), typeof payload?.shout === 'string' ? payload.shout : undefined);
        return;
      }

      case 'forfeit_intercept':
        if (!this.room || this.room.phase !== 'intercept_wait' || this.room.pendingDefenderId !== HUMAN_ID) return;
        this.resolveForfeit(this.room, HUMAN_ID);
        return;

      case 'steal_part':
        if (!this.room || this.room.phase !== 'steal_part' || this.room.pendingAttackerId !== HUMAN_ID) return;
        this.finalizeSteal(this.room, String(payload?.cardId || ''), Boolean(payload?.equipImmediately));
        return;

      case 'set_intercept_preset': {
        if (!this.room) return;
        const me = this.room.players.find(p => p.id === HUMAN_ID);
        if (me) {
          me.interceptPreset = (payload?.preset as SummonPreset | null) ?? null;
          this.broadcast();
        }
        return;
      }

      case 'set_next_turn_queue': {
        if (!this.room) return;
        const me = this.room.players.find(p => p.id === HUMAN_ID);
        if (me) {
          me.nextTurnQueue = (payload?.queue as SummonPreset | null) ?? null;
          this.broadcast();
        }
        return;
      }

      case 'submit_simultaneous': {
        if (!this.room || this.room.phase !== 'simultaneous_pick') return;
        const me = this.room.players.find(p => p.id === HUMAN_ID);
        if (!me || this.room.simultaneousSubmissions[HUMAN_ID]) return;
        if (payload?.rightId && payload?.bodyId && payload?.leftId) {
          const parts = this.extractParts(
            me.hand,
            String(payload.rightId),
            String(payload.bodyId),
            String(payload.leftId),
            (payload.equipmentId as string | null) ?? null
          );
          if (!parts) return;
          const used = new Set([parts.right.id, parts.body.id, parts.left.id, ...(parts.equipment ? [parts.equipment.id] : [])]);
          me.hand = me.hand.filter(c => !used.has(c.id));
          this.room.simultaneousSubmissions[HUMAN_ID] = {
            chimera: buildChimera(parts.right, parts.body, parts.left, parts.equipment, {
              applySynergies: true,
              shout: typeof payload.shout === 'string' ? payload.shout : undefined,
              summonerId: HUMAN_ID,
            }),
          };
        } else {
          this.room.simultaneousSubmissions[HUMAN_ID] = {
            chimera: null,
            keepCardId: (payload?.exchangeKeepCardId as string | null) ?? null,
          };
        }
        this.tryResolveSimultaneous(this.room);
        return;
      }

      case 'place_bet': {
        if (!this.room || this.room.phase !== 'intercept_wait') return;
        const pick = payload?.pick;
        if (pick === 'attacker' || pick === 'defender' || pick === 'draw') {
          this.room.bets[HUMAN_ID] = pick;
          this.broadcast();
        }
        return;
      }

      case 'send_reaction': {
        if (!this.room) return;
        const emoji = payload?.emoji as ReactionEmoji;
        const me = this.room.players.find(p => p.id === HUMAN_ID);
        if (payload?.targetChimera && this.room.pendingChimera) {
          this.room.pendingChimera.likeCount = (this.room.pendingChimera.likeCount ?? 0) + 1;
        }
        this.dispatch('reaction_received', {
          id: `react-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          senderName: me?.name ?? 'プレイヤー',
          emoji,
          timestamp: Date.now(),
        });
        return;
      }
    }
  }
}
