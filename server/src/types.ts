// ゲームで使う共通型定義（client/src/types.ts と同一内容を維持）

export type PartType = 'right_arm' | 'body' | 'left_arm' | 'equipment';

export type EffectType =
  | 'wisdom_boost'
  | 'might_boost'
  | 'both_boost'
  | 'might_reduce'
  | 'wisdom_reduce'
  | 'cancel_effect'
  | 'draw_on_defeat'
  | 'swap_stats';

export type GrailRuleType =
  | 'highest_might'
  | 'highest_wisdom'
  | 'highest_total'
  | 'lowest_might'
  | 'lowest_wisdom'
  | 'no_effect_might'
  | 'no_effect_wisdom'
  | 'name_length'
  | 'underdog'
  | 'chaos_swap_arms'
  | 'lucky_seven';

export type GameMode = 'standard' | 'chaos' | 'simultaneous';

export type BotPersonality = 'brawn' | 'wisdom' | 'chaos';

export type ConnectionQuality = 'good' | 'fair' | 'poor' | 'offline';

export type ReactionEmoji = '👏' | '🔥' | '😂' | '😱' | '👑';

export type GamePhase =
  | 'waiting'
  | 'player_action'
  | 'intercept_wait'
  | 'steal_part'
  | 'simultaneous_pick'
  | 'game_over';

export interface PartCard {
  id: string;
  type: PartType;
  originName: string;
  partName: string;
  might: number;
  wisdom: number;
  imageUrl: string;
  description: string;
  effect?: string;
  effectType?: EffectType;
  effectValue?: number;
  agedTurns?: number;
  customFlag?: boolean;
}

export interface GrailCard {
  id: string;
  name: string;
  ruleType: GrailRuleType;
  description: string;
}

export interface Chimera {
  right: PartCard;
  body: PartCard;
  left: PartCard;
  equipment?: PartCard | null;
  name: string;
  description: string;
  stats: { might: number; wisdom: number; total: number };
  einsteinUsed?: boolean;
  ultimateName?: string;
  synergies?: string[];
  badges?: string[];
  chronicle?: string;
  isBluff?: boolean;
  shout?: string;
  likeCount?: number;
  summonerId?: string;
}

export interface SummonPreset {
  rightId: string;
  bodyId: string;
  leftId: string;
  equipmentId?: string | null;
  targetId?: string;
  isBluff?: boolean;
  shout?: string;
}

export interface Player {
  id: string;        // socket.id または bot-...
  token: string;     // 再接続用セッション識別子
  name: string;
  avatarUrl?: string;
  hand: PartCard[];
  hallOfFame: Chimera[];
  ready: boolean;
  connected: boolean;
  isBot?: boolean;
  botPersonality?: BotPersonality;
  pingMs?: number;
  insuranceAvailable?: boolean;
  tributeUsed?: boolean;
  interceptPreset?: SummonPreset | null;
  nextTurnQueue?: SummonPreset | null;
  timeBankMs?: number;
  stealCount?: number;
  pendingBonusDraws?: number;
}

export interface Spectator {
  id: string;
  name: string;
  avatarUrl?: string;
}

export interface SimultaneousSubmission {
  playerId: string;
  chimera: Chimera | null; // null = パス / 手札交換
  keepCardId?: string | null;
}

export interface Room {
  id: string;
  roomName?: string;
  isPublic: boolean;
  mode: GameMode;
  players: Player[];
  spectators: Spectator[];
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
  lastActivityAt: number;
  customCards: PartCard[];
  simultaneousSubmissions: Record<string, SimultaneousSubmission>;
}

export interface PublicPlayer {
  id: string;
  name: string;
  avatarUrl?: string;
  handCount: number;
  hallOfFame: Chimera[];
  ready: boolean;
  connected: boolean;
  isBot?: boolean;
  botPersonality?: BotPersonality;
  pingMs?: number;
  connectionQuality?: ConnectionQuality;
  insuranceAvailable?: boolean;
  tributeUsed?: boolean;
  hasInterceptPreset?: boolean;
  hasNextTurnQueue?: boolean;
  timeBankMs?: number;
  stealCount?: number;
}

export interface PublicRoomSummary {
  roomId: string;
  roomName: string;
  mode: GameMode;
  phase: GamePhase;
  playerCount: number;
  maxPlayers: number;
  spectatorCount: number;
}

export interface MvpAwards {
  strongest?: { playerName: string; chimeraName: string; total: number } | null;
  mostLiked?: { playerName: string; chimeraName: string; likes: number } | null;
  mostSteals?: { playerName: string; count: number } | null;
}

export interface PublicGameState {
  roomId: string;
  roomName?: string;
  isPublic?: boolean;
  mode?: GameMode;
  phase: GamePhase;
  players: PublicPlayer[];
  spectators?: Spectator[];
  isSpectator?: boolean;
  currentGrail: GrailCard | null;
  grailDeckCount: number;
  deckCount: number;
  discardPileCount: number;
  battleLog: string[];
  winner: string | null;
  isDraw: boolean;
  turnPlayerId: string | null;
  turnNumber?: number;
  grailTurnsElapsed?: number;
  pendingAttackerId: string | null;
  pendingDefenderId: string | null;
  pendingChimera: Chimera | null;
  defeatedPlayerIds: string[];
  stealableParts: PartCard[];
  interceptDeadline: number | null;
  winTargetCount: number;
  rematchVoterIds: string[];
  myHand: PartCard[];
  serverTime?: number;
  stateVersion?: number;
  bets?: Record<string, 'attacker' | 'defender' | 'draw'>;
  activeEvent?: string | null;
  simultaneousSubmittedIds?: string[];
  customCardsCount?: number;
  mvpAwards?: MvpAwards;
}

export interface BattleBreakdown {
  grailName: string;
  grailRuleType: GrailRuleType;
  grailDescription: string;
  attackerBase: { might: number; wisdom: number };
  defenderBase: { might: number; wisdom: number } | null;
  attackerFinal: { might: number; wisdom: number };
  defenderFinal: { might: number; wisdom: number } | null;
  attackerScore: number | null;
  defenderScore: number | null;
  effectsNegatedByGrail: boolean;
  attackerEffectsNegated: boolean;
  defenderEffectsNegated: boolean;
  nemesisLogs?: string[];
  nearMissDiff?: number | null;
}

export interface BattleResultData {
  id?: string;
  timestamp?: number;
  attackerName: string;
  defenderName: string;
  attackerChimera: Chimera;
  defenderChimera: Chimera | null;
  winner: 'attacker' | 'defender' | 'draw' | 'walkover';
  log: string[];
  breakdown?: BattleBreakdown;
}

export interface ReactionBroadcast {
  id: string;
  senderName: string;
  emoji: ReactionEmoji;
  targetChimeraName?: string;
  timestamp: number;
}

export interface ServerToClientEvents {
  room_joined: (data: { roomId: string; playerId: string; isSpectator?: boolean }) => void;
  left_room: () => void;
  game_state: (state: PublicGameState) => void;
  error: (msg: string) => void;
  battle_result: (data: BattleResultData) => void;
  rooms_list: (rooms: PublicRoomSummary[]) => void;
  reaction_received: (reaction: ReactionBroadcast) => void;
  pong_reply: (data: { clientTs: number; serverTs: number }) => void;
}

export interface ClientToServerEvents {
  join_room: (data: {
    roomId: string;
    playerName: string;
    playerToken: string;
    avatarUrl?: string;
    mode?: GameMode;
    isPublic?: boolean;
    roomName?: string;
    spectate?: boolean;
  }) => void;
  list_rooms: () => void;
  ready: () => void;
  unready: () => void;
  leave_room: () => void;
  restart_game: () => void;
  cancel_restart_game: () => void;
  add_bot: (data?: { personality?: BotPersonality }) => void;
  remove_bot: (data: { botId: string }) => void;
  add_custom_card: (data: {
    type: PartCard['type'];
    originName: string;
    partName: string;
    might: number;
    wisdom: number;
    description: string;
  }) => void;
  exchange_hand: (data: { keepCardId: string | null }) => void;
  summon: (data: {
    targetId: string;
    rightId: string;
    bodyId: string;
    leftId: string;
    equipmentId?: string | null;
    isBluff?: boolean;
    shout?: string;
  }) => void;
  intercept: (data: {
    rightId: string;
    bodyId: string;
    leftId: string;
    equipmentId?: string | null;
    isBluff?: boolean;
    shout?: string;
  }) => void;
  forfeit_intercept: () => void;
  steal_part: (data: { cardId: string; equipImmediately?: boolean }) => void;
  tribute_grail: (data: { discardCardId: string }) => void;
  set_intercept_preset: (data: { preset: SummonPreset | null }) => void;
  set_next_turn_queue: (data: { queue: SummonPreset | null }) => void;
  submit_simultaneous: (data: {
    rightId?: string;
    bodyId?: string;
    leftId?: string;
    equipmentId?: string | null;
    shout?: string;
    exchangeKeepCardId?: string | null;
  }) => void;
  place_bet: (data: { pick: 'attacker' | 'defender' | 'draw' }) => void;
  send_reaction: (data: { emoji: ReactionEmoji; targetChimera?: boolean }) => void;
  ping_check: (data: { clientTs: number }) => void;
}
