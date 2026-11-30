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
  | 'no_effect_wisdom';

export type GamePhase =
  | 'waiting'
  | 'player_action'
  | 'intercept_wait'
  | 'steal_part'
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
}

export interface Player {
  id: string;        // socket.id
  token: string;     // 再接続用セッション識別子
  name: string;
  avatarUrl?: string;
  hand: PartCard[];
  hallOfFame: Chimera[];
  ready: boolean;
  connected: boolean;
}

export interface Room {
  id: string;
  players: Player[];
  deck: PartCard[];
  discardPile: PartCard[];
  grailDeck: GrailCard[];
  currentGrail: GrailCard | null;
  phase: GamePhase;
  battleLog: string[];
  winner: string | null;
  isDraw: boolean;
  turnIndex: number;
  turnPlayerId: string | null;
  pendingAttackerId: string | null;
  pendingDefenderId: string | null;
  pendingChimera: Chimera | null;
  defeatedPlayerIds: string[];
  stealableParts: PartCard[];
  interceptDeadline: number | null;
  winTargetCount: number;
  rematchVoterIds: string[];
}

export interface PublicPlayer {
  id: string;
  name: string;
  avatarUrl?: string;
  handCount: number;
  hallOfFame: Chimera[];
  ready: boolean;
  connected: boolean;
}

export interface PublicGameState {
  roomId: string;
  phase: GamePhase;
  players: PublicPlayer[];
  currentGrail: GrailCard | null;
  grailDeckCount: number;
  deckCount: number;
  discardPileCount: number;
  battleLog: string[];
  winner: string | null;
  isDraw: boolean;
  turnPlayerId: string | null;
  pendingAttackerId: string | null;
  pendingDefenderId: string | null;
  pendingChimera: Chimera | null;
  defeatedPlayerIds: string[];
  stealableParts: PartCard[];
  interceptDeadline: number | null;
  winTargetCount: number;
  rematchVoterIds: string[];
  myHand: PartCard[];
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

export interface ServerToClientEvents {
  room_joined: (data: { roomId: string; playerId: string }) => void;
  left_room: () => void;
  game_state: (state: PublicGameState) => void;
  error: (msg: string) => void;
  battle_result: (data: BattleResultData) => void;
}

export interface ClientToServerEvents {
  join_room: (data: { roomId: string; playerName: string; playerToken: string; avatarUrl?: string }) => void;
  ready: () => void;
  unready: () => void;
  leave_room: () => void;
  restart_game: () => void;
  cancel_restart_game: () => void;
  exchange_hand: (data: { keepCardId: string | null }) => void;
  summon: (data: {
    targetId: string;
    rightId: string;
    bodyId: string;
    leftId: string;
    equipmentId?: string | null;
  }) => void;
  intercept: (data: {
    rightId: string;
    bodyId: string;
    leftId: string;
    equipmentId?: string | null;
  }) => void;
  forfeit_intercept: () => void;
  steal_part: (data: { cardId: string }) => void;
}
