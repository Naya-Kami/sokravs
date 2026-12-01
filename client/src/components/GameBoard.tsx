import React, { useState, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookOpen,
  Check,
  Eye,
  HelpCircle,
  LogOut,
  Music,
  ScrollText,
  Sparkles,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type {
  PublicGameState,
  PartCard,
  Chimera,
  BattleResultData,
  SummonPreset,
  ReactionEmoji,
  ReactionBroadcast,
  ConnectionQuality,
} from '../types';
import { buildChimera, estimateInterceptTendency } from '../data/gameLogic';
import { soundManager } from '../lib/sound';
import { resolveAssetUrl, cleanGameText } from '../lib/assets';
import PartCardView from './PartCardView';
import ChimeraDisplay from './ChimeraDisplay';
import BattleHistoryModal from './BattleHistoryModal';
import GameIcon from './GameIcon';

interface GameBoardProps {
  gameState: PublicGameState;
  myId: string;
  serverOffsetMs: number;
  battleHistory: BattleResultData[];
  floatingReactions: ReactionBroadcast[];
  showBattleHistory: boolean;
  onOpenBattleHistory: () => void;
  onCloseBattleHistory: () => void;
  onOpenEncyclopedia: () => void;
  summonBanner: { key: string; attackerName: string; chimera: Chimera } | null;
  onDismissSummonBanner: () => void;
  hallOfFameBanner: { key: string; playerName: string; chimeraName: string } | null;
  onDismissHallOfFameBanner: () => void;
  seMuted: boolean;
  bgmEnabled: boolean;
  ttsEnabled: boolean;
  lightMode: boolean;
  onToggleSeMute: () => void;
  onToggleBgm: () => void;
  onToggleTts: () => void;
  onToggleLightMode: () => void;
  onSummon: (
    targetId: string,
    rightId: string,
    bodyId: string,
    leftId: string,
    equipmentId?: string | null,
    isBluff?: boolean,
    shout?: string
  ) => void;
  onIntercept: (
    rightId: string,
    bodyId: string,
    leftId: string,
    equipmentId?: string | null,
    isBluff?: boolean,
    shout?: string
  ) => void;
  onForfeit: () => void;
  onExchangeHand: (keepCardId: string | null) => void;
  onStealPart: (cardId: string, equipImmediately?: boolean) => void;
  onTributeGrail: (discardCardId: string) => void;
  onSetInterceptPreset: (preset: SummonPreset | null) => void;
  onSetNextTurnQueue: (queue: SummonPreset | null) => void;
  onSubmitSimultaneous: (payload: {
    rightId?: string;
    bodyId?: string;
    leftId?: string;
    equipmentId?: string | null;
    shout?: string;
    exchangeKeepCardId?: string | null;
  }) => void;
  onPlaceBet: (pick: 'attacker' | 'defender' | 'draw') => void;
  onSendReaction: (emoji: ReactionEmoji, targetChimera?: boolean) => void;
  onRestart: () => void;
  onCancelRestart: () => void;
  onLeaveRoom: () => void;
}

const PlayerAvatar: React.FC<{ name: string; avatarUrl?: string; size?: 'sm' | 'md' }> = ({
  name,
  avatarUrl,
  size = 'sm',
}) => {
  const cls = size === 'md' ? 'w-7 h-7 text-xs' : 'w-5 h-5 text-[10px]';
  if (!avatarUrl) {
    return (
      <span
        className={`${cls} rounded-full bg-[#362617] border border-[#9e7d4b] text-[#ebd089] font-serif-jp font-bold inline-flex items-center justify-center flex-shrink-0`}
      >
        {name.slice(0, 1)}
      </span>
    );
  }
  return (
    <img
      src={avatarUrl}
      alt={name}
      className={`${cls} rounded-full object-cover border border-[#9e7d4b] flex-shrink-0`}
    />
  );
};

const qualityLamp: Record<ConnectionQuality, { color: string; label: string }> = {
  good: { color: 'bg-[#4da36d]', label: '通信良好' },
  fair: { color: 'bg-[#d4a438]', label: 'やや遅延' },
  poor: { color: 'bg-[#c94a38]', label: '通信不安定' },
  offline: { color: 'bg-[#6e655c]', label: '切断中' },
};

const MODE_LABEL: Record<string, string> = {
  standard: '公式準拠',
  chaos: 'カオスDX',
  simultaneous: '同時スピード',
};

const PART_ORDER: Record<PartCard['type'], number> = {
  right_arm: 0,
  body: 1,
  left_arm: 2,
  equipment: 3,
};

const REACTION_EMOJIS: ReactionEmoji[] = ['👏', '🔥', '😂', '😱', '👑'];

type HandFilter = 'all' | PartCard['type'];

const SummoningCircleWatermark: React.FC = () => (
  <svg
    viewBox="0 0 400 400"
    className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[360px] h-[360px] sm:w-[440px] sm:h-[440px] text-[#d8b76c] opacity-[0.07]"
    fill="none"
    stroke="currentColor"
  >
    <circle cx="200" cy="200" r="186" strokeWidth="1.5" />
    <circle cx="200" cy="200" r="172" strokeWidth="0.8" strokeDasharray="6 4" />
    <circle cx="200" cy="200" r="126" strokeWidth="1.2" />
    <polygon points="200,26 351,287 49,287" strokeWidth="1" />
    <polygon points="200,374 351,113 49,113" strokeWidth="1" />
    <rect x="92" y="92" width="216" height="216" transform="rotate(45 200 200)" strokeWidth="0.9" />
    <circle cx="200" cy="200" r="48" strokeWidth="1" />
  </svg>
);

const GameBoard: React.FC<GameBoardProps> = ({
  gameState,
  myId,
  serverOffsetMs,
  battleHistory,
  floatingReactions,
  showBattleHistory,
  onOpenBattleHistory,
  onCloseBattleHistory,
  onOpenEncyclopedia,
  summonBanner,
  onDismissSummonBanner,
  hallOfFameBanner,
  onDismissHallOfFameBanner,
  seMuted,
  bgmEnabled,
  ttsEnabled,
  lightMode,
  onToggleSeMute,
  onToggleBgm,
  onToggleTts,
  onToggleLightMode,
  onSummon,
  onIntercept,
  onForfeit,
  onExchangeHand,
  onStealPart,
  onTributeGrail,
  onSetInterceptPreset,
  onSetNextTurnQueue,
  onSubmitSimultaneous,
  onPlaceBet,
  onSendReaction,
  onRestart,
  onCancelRestart,
  onLeaveRoom,
}) => {
  const [selectedRight, setSelectedRight] = useState<PartCard | null>(null);
  const [selectedBody, setSelectedBody] = useState<PartCard | null>(null);
  const [selectedLeft, setSelectedLeft] = useState<PartCard | null>(null);
  const [selectedEquip, setSelectedEquip] = useState<PartCard | null>(null);
  const [selectedTargetId, setSelectedTargetId] = useState<string>('');
  const [handFilter, setHandFilter] = useState<HandFilter>('all');
  const [exchangeMode, setExchangeMode] = useState(false);
  const [tributeMode, setTributeMode] = useState(false);
  const [keepCard, setKeepCard] = useState<PartCard | null>(null);
  const [isBluff, setIsBluff] = useState(false);
  const [shoutText, setShoutText] = useState('');
  const [equipOnSteal, setEquipOnSteal] = useState(false);
  const [chantVersion, setChantVersion] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [showRules, setShowRules] = useState(false);
  const [showMobileLog, setShowMobileLog] = useState(false);
  const lastTickSecRef = useRef<number>(-1);

  const isSpectator = Boolean(gameState.isSpectator);
  const me = gameState.players.find(p => p.id === myId);
  const opponents = gameState.players.filter(p => p.id !== myId);

  const isMyTurn = !isSpectator && gameState.turnPlayerId === myId && gameState.phase === 'player_action';
  const isMyIntercept = !isSpectator && gameState.phase === 'intercept_wait' && gameState.pendingDefenderId === myId;
  const isMySteal = !isSpectator && gameState.phase === 'steal_part' && gameState.pendingAttackerId === myId;
  const isSimultaneousPick = !isSpectator && gameState.phase === 'simultaneous_pick';
  const mySimultaneousDone = Boolean(gameState.simultaneousSubmittedIds?.includes(myId));

  const isChanting = chantVersion !== null && chantVersion === (gameState.stateVersion ?? 0);

  useEffect(() => {
    if (!gameState.interceptDeadline) return;
    const deadline = gameState.interceptDeadline;
    const id = setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      const sec = Math.max(0, Math.ceil((deadline - (now + serverOffsetMs)) / 1000));
      if (sec > 0 && sec <= 9 && sec !== lastTickSecRef.current) {
        lastTickSecRef.current = sec;
        if (isMyTurn || isMyIntercept || isMySteal || (isSimultaneousPick && !mySimultaneousDone)) {
          soundManager.playUrgentTick();
        }
      }
    }, 500);
    return () => clearInterval(id);
  }, [gameState.interceptDeadline, serverOffsetMs, isMyTurn, isMyIntercept, isMySteal, isSimultaneousPick, mySimultaneousDone]);

  const remainingSec = gameState.interceptDeadline
    ? Math.max(0, Math.ceil((gameState.interceptDeadline - (nowMs + serverOffsetMs)) / 1000))
    : 0;

  const handIds = new Set(gameState.myHand.map(c => c.id));
  const canSelectParts =
    !isSpectator &&
    (isMyTurn ||
      isMyIntercept ||
      (isSimultaneousPick && !mySimultaneousDone) ||
      gameState.phase === 'player_action' ||
      gameState.phase === 'intercept_wait');

  const effectiveExchangeMode = (isMyTurn || (isSimultaneousPick && !mySimultaneousDone)) && exchangeMode;
  const effectiveTributeMode = isMyTurn && tributeMode && !me?.tributeUsed;

  const activeRight = canSelectParts && selectedRight && handIds.has(selectedRight.id) ? selectedRight : null;
  const activeBody = canSelectParts && selectedBody && handIds.has(selectedBody.id) ? selectedBody : null;
  const activeLeft = canSelectParts && selectedLeft && handIds.has(selectedLeft.id) ? selectedLeft : null;
  const activeEquip = canSelectParts && selectedEquip && handIds.has(selectedEquip.id) ? selectedEquip : null;
  const activeKeepCard =
    (effectiveExchangeMode || effectiveTributeMode) && keepCard && handIds.has(keepCard.id) ? keepCard : null;

  const effectiveTargetId = opponents.some(o => o.id === selectedTargetId)
    ? selectedTargetId
    : (opponents[0]?.id ?? '');

  const rightArms = gameState.myHand.filter(c => c.type === 'right_arm');
  const bodies = gameState.myHand.filter(c => c.type === 'body');
  const leftArms = gameState.myHand.filter(c => c.type === 'left_arm');
  const equipments = gameState.myHand.filter(c => c.type === 'equipment');

  const sortedHand = [...gameState.myHand].sort((a, b) => PART_ORDER[a.type] - PART_ORDER[b.type]);
  const visibleHand = handFilter === 'all' ? sortedHand : sortedHand.filter(c => c.type === handFilter);

  const canBuildChimera = rightArms.length > 0 && bodies.length > 0 && leftArms.length > 0;
  const isExtended = gameState.mode === 'chaos' || gameState.mode === 'simultaneous';
  const previewChimera =
    activeRight && activeBody && activeLeft
      ? buildChimera(activeRight, activeBody, activeLeft, activeEquip, {
          applySynergies: isExtended,
          applyAging: gameState.mode === 'chaos',
          isBluff,
          shout: shoutText,
        })
      : null;

  const interceptTendency =
    isMyIntercept && previewChimera && gameState.pendingChimera
      ? estimateInterceptTendency(previewChimera, gameState.pendingChimera, gameState.currentGrail)
      : null;

  const turnPlayer = gameState.players.find(p => p.id === gameState.turnPlayerId);
  const pendingAttacker = gameState.players.find(p => p.id === gameState.pendingAttackerId);
  const pendingDefender = gameState.players.find(p => p.id === gameState.pendingDefenderId);

  const connectedHumans = gameState.players.filter(p => !p.isBot && p.connected);
  const rematchVoters = new Set(gameState.rematchVoterIds ?? []);
  const myRematchVoted = rematchVoters.has(myId);
  const connectedRematchCount = connectedHumans.filter(p => rematchVoters.has(p.id)).length;
  const canVoteRematch = gameState.players.filter(p => p.connected).length >= 2 && connectedHumans.length >= 1;

  const canBet =
    gameState.phase === 'intercept_wait' &&
    myId !== gameState.pendingAttackerId &&
    myId !== gameState.pendingDefenderId;
  const myBet = gameState.bets?.[myId];

  const resetSelection = () => {
    setSelectedRight(null);
    setSelectedBody(null);
    setSelectedLeft(null);
    setSelectedEquip(null);
    setIsBluff(false);
    setShoutText('');
  };

  const toggleHandCard = (c: PartCard) => {
    if (effectiveExchangeMode || effectiveTributeMode) {
      soundManager.playSelect();
      setKeepCard(prev => (prev?.id === c.id ? null : c));
      return;
    }
    if (!canSelectParts) return;
    soundManager.playSelect();
    if (c.type === 'right_arm') setSelectedRight(prev => (prev?.id === c.id ? null : c));
    else if (c.type === 'body') setSelectedBody(prev => (prev?.id === c.id ? null : c));
    else if (c.type === 'left_arm') setSelectedLeft(prev => (prev?.id === c.id ? null : c));
    else if (c.type === 'equipment') setSelectedEquip(prev => (prev?.id === c.id ? null : c));
  };

  const isCardSelectedInHand = (c: PartCard): boolean => {
    if (effectiveExchangeMode || effectiveTributeMode) return activeKeepCard?.id === c.id;
    if (c.type === 'right_arm') return activeRight?.id === c.id;
    if (c.type === 'body') return activeBody?.id === c.id;
    if (c.type === 'left_arm') return activeLeft?.id === c.id;
    return activeEquip?.id === c.id;
  };

  const isCardDimmedInHand = (c: PartCard): boolean => {
    if (effectiveExchangeMode || effectiveTributeMode) {
      return activeKeepCard !== null && activeKeepCard.id !== c.id;
    }
    if (c.type === 'right_arm') return activeRight !== null && activeRight.id !== c.id;
    if (c.type === 'body') return activeBody !== null && activeBody.id !== c.id;
    if (c.type === 'left_arm') return activeLeft !== null && activeLeft.id !== c.id;
    return activeEquip !== null && activeEquip.id !== c.id;
  };

  const handleSummonClick = () => {
    if (!previewChimera || !effectiveTargetId || isChanting) return;
    setChantVersion(gameState.stateVersion ?? 0);
    soundManager.playSummon(previewChimera.stats.total);
    onSummon(
      effectiveTargetId,
      previewChimera.right.id,
      previewChimera.body.id,
      previewChimera.left.id,
      previewChimera.equipment?.id ?? null,
      isBluff,
      shoutText.trim() || undefined
    );
    resetSelection();
  };

  const handleInterceptClick = () => {
    if (!previewChimera || isChanting) return;
    setChantVersion(gameState.stateVersion ?? 0);
    soundManager.playIntercept();
    onIntercept(
      previewChimera.right.id,
      previewChimera.body.id,
      previewChimera.left.id,
      previewChimera.equipment?.id ?? null,
      isBluff,
      shoutText.trim() || undefined
    );
    resetSelection();
  };

  const handleSimultaneousSubmit = () => {
    if (!previewChimera || isChanting) return;
    setChantVersion(gameState.stateVersion ?? 0);
    soundManager.playSummon(previewChimera.stats.total);
    onSubmitSimultaneous({
      rightId: previewChimera.right.id,
      bodyId: previewChimera.body.id,
      leftId: previewChimera.left.id,
      equipmentId: previewChimera.equipment?.id ?? null,
      shout: shoutText.trim() || undefined,
    });
    resetSelection();
  };

  const handleConfirmExchange = () => {
    if (gameState.myHand.length > 0 && !activeKeepCard) return;
    soundManager.playSelect();
    if (isSimultaneousPick) {
      onSubmitSimultaneous({ exchangeKeepCardId: activeKeepCard?.id ?? null });
    } else {
      onExchangeHand(activeKeepCard?.id ?? null);
    }
    setExchangeMode(false);
    setKeepCard(null);
  };

  const handleConfirmTribute = () => {
    if (!activeKeepCard) return;
    soundManager.playIntercept();
    onTributeGrail(activeKeepCard.id);
    setTributeMode(false);
    setKeepCard(null);
  };

  const handleSavePreset = (kind: 'intercept' | 'nextTurn') => {
    if (!previewChimera) return;
    soundManager.playSelect();
    const preset: SummonPreset = {
      rightId: previewChimera.right.id,
      bodyId: previewChimera.body.id,
      leftId: previewChimera.left.id,
      equipmentId: previewChimera.equipment?.id ?? null,
      targetId: effectiveTargetId || undefined,
      isBluff,
      shout: shoutText.trim() || undefined,
    };
    if (kind === 'intercept') {
      onSetInterceptPreset(preset);
    } else {
      onSetNextTurnQueue(preset);
    }
  };

  const renderAltarSlots = (compactSlots = false) => {
    const slots: Array<{
      key: PartCard['type'];
      title: string;
      mark: string;
      card: PartCard | null;
      clear: () => void;
      optional?: boolean;
    }> = [
      { key: 'right_arm', title: '右腕枠', mark: '◁', card: activeRight, clear: () => setSelectedRight(null) },
      { key: 'body', title: '胴体枠', mark: '◇', card: activeBody, clear: () => setSelectedBody(null) },
      { key: 'left_arm', title: '左腕枠', mark: '▷', card: activeLeft, clear: () => setSelectedLeft(null) },
      { key: 'equipment', title: '装備枠', mark: '❖', card: activeEquip, clear: () => setSelectedEquip(null), optional: true },
    ];

    return (
      <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3 py-2">
        {slots.map(slot =>
          slot.card ? (
            <div key={slot.key} className="relative">
              <PartCardView
                card={slot.card}
                compact={compactSlots}
                lightMode={lightMode}
                onClick={() => {
                  soundManager.playSelect();
                  slot.clear();
                }}
              />
              <span className="pointer-events-none absolute -bottom-2 left-1/2 -translate-x-1/2 bg-[#231810] border border-[#9e7d4b] text-[#ebd089] text-[9px] px-1.5 py-0.2 rounded-[2px] whitespace-nowrap">
                押して外す
              </span>
            </div>
          ) : (
            <button
              key={slot.key}
              type="button"
              onClick={() => setHandFilter(prev => (prev === slot.key ? 'all' : slot.key))}
              className={`${
                compactSlots ? 'w-[92px] h-[132px]' : 'w-[104px] sm:w-[116px] h-[156px] sm:h-[168px]'
              } rounded-[5px] border border-dashed ${
                slot.optional ? 'border-[#8c734b]/45 bg-[#0d1912]/45' : 'border-[#c8a256]/65 bg-[#0d1912]/65'
              } hover:border-[#ebd089] flex flex-col items-center justify-center gap-1.5 text-center px-2 transition-colors cursor-pointer`}
            >
              <span className="text-sm font-serif-jp text-[#d8b76c]">{slot.mark}</span>
              <span className="text-xs font-serif-jp font-bold text-[#e6d7ba]">{slot.title}</span>
              <span className="text-[10px] text-[#9e947f]">
                {slot.optional ? '任意' : '下の手札から選択'}
              </span>
            </button>
          )
        )}
      </div>
    );
  };

  const renderAssemblyControls = () => {
    if (!previewChimera) return null;
    return (
      <div className="w-full max-w-lg mx-auto space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <span className="text-xs font-serif-jp font-bold text-[#ebd089] flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            <span>錬成陣完成</span>
          </span>
          <button
            type="button"
            onClick={() => {
              soundManager.playSelect();
              resetSelection();
            }}
            className="text-[11px] text-[#cbb894] hover:text-[#f5ebd6] underline cursor-pointer"
          >
            配置をすべて外す
          </button>
        </div>

        <ChimeraDisplay
          chimera={previewChimera}
          highlight
          animateAssembly
          lightMode={lightMode}
          showExportActions
        />

        {interceptTendency && (
          <div className="wood-panel rounded-[4px] p-2.5">
            <div className="flex justify-between text-[11px] font-bold mb-1">
              <span className="text-[#9ec5e8]">迎撃側（あなた）</span>
              <span
                className={
                  interceptTendency.status === 'win'
                    ? 'text-[#7fd1a0]'
                    : interceptTendency.status === 'lose'
                    ? 'text-[#e37b6d]'
                    : 'text-[#ebd089]'
                }
              >
                {interceptTendency.label}
              </span>
              <span className="text-[#ebd089]">攻撃側</span>
            </div>
            <div className="w-full h-2 bg-[#3d1714] rounded-[2px] overflow-hidden border border-[#6e522d]">
              <div
                className="h-full bg-gradient-to-r from-[#3a845c] to-[#7ab3d6] transition-all duration-200"
                style={{ width: `${interceptTendency.ratio}%` }}
              />
            </div>
          </div>
        )}

        {(isMyTurn || isMyIntercept || (isSimultaneousPick && !mySimultaneousDone)) && (
          <div className="flex flex-wrap items-center justify-center gap-2">
            {!isSimultaneousPick && (
              <label className="inline-flex items-center gap-1.5 text-xs wood-panel px-2.5 py-1.5 rounded-[3px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isBluff}
                  onChange={e => setIsBluff(e.target.checked)}
                />
                <GameIcon name="mask" className="w-3.5 h-3.5 text-[#df8a7c]" />
                <span className="font-bold text-[#ead9b7]">覆面ブラフ召喚</span>
              </label>
            )}
            <input
              value={shoutText}
              onChange={e => setShoutText(e.target.value)}
              maxLength={24}
              placeholder="召喚口上を入力（任意）"
              className="input-antique rounded-[3px] px-2.5 py-1.5 text-xs w-52"
            />
          </div>
        )}

        {isMyTurn && (
          <div className="flex flex-col items-center gap-2 pt-1">
            {opponents.length > 1 && (
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <span className="text-xs text-[#cbb894] font-bold">攻撃相手：</span>
                {opponents.map(op => (
                  <button
                    key={op.id}
                    type="button"
                    onClick={() => {
                      soundManager.playSelect();
                      setSelectedTargetId(op.id);
                    }}
                    className={`text-xs font-bold px-3 py-1 rounded-[3px] transition-colors cursor-pointer ${
                      effectiveTargetId === op.id
                        ? 'btn-crimson'
                        : 'btn-wood'
                    }`}
                  >
                    {op.name}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={handleSummonClick}
              disabled={isChanting}
              className="btn-brass font-serif-jp font-extrabold py-2.5 px-7 rounded-[4px] text-base tracking-wide inline-flex items-center gap-2"
            >
              <GameIcon name="swords" className="w-4 h-4" />
              <span>
                {isChanting
                  ? '召喚詠唱中…'
                  : `「${opponents.find(o => o.id === effectiveTargetId)?.name ?? '相手'}」へ召喚して攻撃`}
              </span>
            </button>
          </div>
        )}

        {isMyIntercept && (
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleInterceptClick}
              disabled={isChanting}
              className="btn-crimson font-serif-jp font-extrabold py-2.5 px-7 rounded-[4px] text-base inline-flex items-center gap-2"
            >
              <GameIcon name="shield" className="w-4 h-4" />
              <span>{isChanting ? '迎撃詠唱中…' : 'この偉人で迎え撃つ'}</span>
            </button>
            <button
              type="button"
              onClick={onForfeit}
              className="btn-wood text-xs font-bold py-2.5 px-4 rounded-[4px]"
            >
              降参する（不戦敗）
            </button>
          </div>
        )}

        {isSimultaneousPick && !mySimultaneousDone && (
          <div className="flex justify-center pt-1">
            <button
              type="button"
              onClick={handleSimultaneousSubmit}
              disabled={isChanting}
              className="btn-brass font-serif-jp font-extrabold py-2.5 px-7 rounded-[4px] text-base inline-flex items-center gap-2"
            >
              <GameIcon name="swords" className="w-4 h-4" />
              <span>{isChanting ? '召喚詠唱中…' : 'この偉人で一斉出撃'}</span>
            </button>
          </div>
        )}

        {!isMyTurn && !isMyIntercept && !isSimultaneousPick && !isSpectator && gameState.phase !== 'game_over' && (
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => handleSavePreset('intercept')}
              className="btn-wood text-xs font-bold px-3.5 py-1.5 rounded-[3px] inline-flex items-center gap-1.5"
            >
              <GameIcon name="shield" className="w-3.5 h-3.5 text-[#9ec5e8]" />
              <span>自動迎撃予約にセット</span>
            </button>
            <button
              type="button"
              onClick={() => handleSavePreset('nextTurn')}
              className="btn-wood text-xs font-bold px-3.5 py-1.5 rounded-[3px] inline-flex items-center gap-1.5"
            >
              <GameIcon name="hourglass" className="w-3.5 h-3.5 text-[#ebd089]" />
              <span>次ターン即召喚に予約</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen tabletop-wood text-[#efe4ce] flex flex-col relative">
      {/* フローティングスタンプ */}
      <div className="fixed top-16 right-4 z-40 pointer-events-none flex flex-col items-end gap-1.5">
        <AnimatePresence>
          {floatingReactions.map(r => (
            <motion.div
              key={r.id}
              initial={{ opacity: 0, y: 14, scale: 0.85 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -20, scale: 0.9 }}
              className="wood-panel border border-[#c59b48] rounded-[4px] px-3 py-1 text-sm font-bold shadow-lg flex items-center gap-2"
            >
              <span className="text-base">{r.emoji}</span>
              <span className="text-xs text-[#ead9b7]">{r.senderName}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* 召喚口上カットイン */}
      <AnimatePresence>
        {summonBanner && (
          <motion.div
            key={summonBanner.key}
            initial={lightMode ? false : { opacity: 0, y: -36, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -24, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 320, damping: 26 }}
            onClick={onDismissSummonBanner}
            className="fixed top-4 left-1/2 -translate-x-1/2 z-40 w-[92vw] max-w-xl cursor-pointer"
          >
            <div className="parchment-panel kenney-frame-sepia px-5 py-3.5 text-center">
              <div className="text-[11px] font-bold tracking-[0.2em] text-[#7c221a]">
                偉人召喚 — {summonBanner.attackerName}
              </div>
              <div className="text-xl sm:text-2xl font-brush font-bold text-[#1b1108] mt-0.5">
                {summonBanner.chimera.name}
              </div>
              {summonBanner.chimera.ultimateName && (
                <div className="text-xs font-serif-jp font-bold text-[#852119] mt-0.5">
                  奥義「{summonBanner.chimera.ultimateName}」
                </div>
              )}
              <div className="text-xs font-serif-jp text-[#3a2816] mt-1 leading-relaxed">
                「{summonBanner.chimera.description}」
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 殿堂入り達成カットイン */}
      <AnimatePresence>
        {hallOfFameBanner && (
          <motion.div
            key={hallOfFameBanner.key}
            initial={lightMode ? false : { opacity: 0, scale: 0.9, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: -16 }}
            onClick={onDismissHallOfFameBanner}
            className="fixed top-6 left-1/2 -translate-x-1/2 z-40 w-[92vw] max-w-lg cursor-pointer"
          >
            <div className="wood-panel kenney-frame-ornate px-5 py-3.5 text-center">
              <div className="text-xs font-bold text-[#ebd089] tracking-widest inline-flex items-center gap-1.5">
                <GameIcon name="trophy" className="w-4 h-4" />
                <span>殿堂入り達成・聖杯獲得</span>
              </div>
              <div className="text-lg font-brush text-[#fbf3df] mt-1">
                {hallOfFameBanner.playerName} の「{hallOfFameBanner.chimeraName}」
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <BattleHistoryModal
        open={showBattleHistory}
        history={battleHistory}
        onClose={onCloseBattleHistory}
      />

      {/* モバイル用戦況録ドロワー */}
      <AnimatePresence>
        {showMobileLog && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowMobileLog(false)}
            className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4 lg:hidden"
          >
            <motion.div
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 20, opacity: 0 }}
              onClick={e => e.stopPropagation()}
              className="parchment-panel kenney-frame-sepia p-4 max-w-md w-full max-h-[75vh] flex flex-col"
            >
              <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#9e7d4b]">
                <h3 className="font-serif-jp font-bold text-base text-[#21160d] flex items-center gap-1.5">
                  <GameIcon name="scroll" className="w-4 h-4 text-[#6e4920]" />
                  <span>戦況年代記</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setShowMobileLog(false)}
                  className="btn-wood text-xs px-2.5 py-1 rounded-[3px]"
                >
                  閉じる
                </button>
              </div>
              <div className="overflow-y-auto space-y-1.5 text-xs font-serif-jp text-[#2b1d11]">
                {gameState.battleLog.slice().reverse().map((log, i) => (
                  <div key={i} className="border-b border-[#bfa477]/60 pb-1">
                    {cleanGameText(log)}
                  </div>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 指南書＆使用素材クレジットモーダル */}
      <AnimatePresence>
        {showRules && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowRules(false)}
            className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={e => e.stopPropagation()}
              className="parchment-panel kenney-frame-sepia p-5 max-w-lg w-full max-h-[85vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between pb-2 mb-3 border-b border-[#9e7d4b]">
                <h3 className="text-lg font-serif-jp font-extrabold text-[#21160d] flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#6e4920]" />
                  <span>召喚士指南書（ルール解説）</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setShowRules(false)}
                  className="btn-wood text-xs px-3 py-1 rounded-[3px]"
                >
                  閉じる
                </button>
              </div>
              <div className="text-xs text-[#2b1d11] space-y-3 leading-relaxed font-serif-jp">
                <div>
                  <div className="font-bold text-sm text-[#78221a] mb-0.5">一、勝利条件</div>
                  <p>2人対戦時は先に3体、3〜4人対戦時は先に2体の偉人を勝ち抜きで「殿堂入り」させた召喚士の優勝です。</p>
                </div>
                <div>
                  <div className="font-bold text-sm text-[#78221a] mb-0.5">二、錬成と心理戦</div>
                  <ul className="list-disc pl-4 space-y-1">
                    <li><b>三部位合成</b>：手札から「右腕・胴体・左腕（＋任意の装備）」を盤面の枠に並べて召喚します。</li>
                    <li><b>覆面ブラフ召喚</b>：胴体と装備を伏せ札にして相手を揺さぶることができます。</li>
                    <li><b>聖杯書換（貢ぎ物）</b>：1試合1回、手札1枚を捧げて現在の聖杯ルールを変更できます。</li>
                    <li><b>現地調達</b>：戦闘勝利時に奪ったパーツをそのまま今の偉人へ上書き合体できます。</li>
                  </ul>
                </div>
                <div>
                  <div className="font-bold text-sm text-[#78221a] mb-0.5">三、通信保護・予約機能</div>
                  <ul className="list-disc pl-4 space-y-1">
                    <li><b>自動防衛保険</b>：1試合1回、迎撃時間切れでも手札から自動で防衛召喚します。</li>
                    <li><b>事前予約・勝敗予想</b>：相手の手番中に迎撃編成を予約したり、他者の決闘結果を予想して+1ドローを狙えます。</li>
                  </ul>
                </div>
                <div className="pt-2 border-t border-[#bfa477] text-[10px] text-[#5c4630] font-sans">
                  <b>素材クレジット</b>：UI枠 Kenney &quot;Fantasy UI Borders&quot; (CC0) ／ リボン装飾 Free Game UI Assets (CC0) ／ 紋章アイコン Lorc, Delapouite et al. via{' '}
                  <a href="https://game-icons.net" target="_blank" rel="noreferrer" className="underline">
                    game-icons.net
                  </a>{' '}
                  (CC BY 3.0) ／ 盤面テクスチャ Subtle Patterns (CC BY-SA 3.0) ／ 歴史肖像画 Wikimedia Commons (Public Domain)
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 終局表彰モーダル */}
      <AnimatePresence>
        {gameState.phase === 'game_over' && gameState.winner && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.93, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="wood-panel kenney-frame-ornate p-6 max-w-lg w-full max-h-[92vh] overflow-y-auto text-center"
            >
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-[#382713] border-2 border-[#ebd089] text-[#ebd089] mb-2">
                <GameIcon name="trophy" className="w-8 h-8" />
              </div>
              <div className="text-2xl sm:text-3xl font-brush text-[#ebd089] mb-1">
                {gameState.isDraw ? `引き分け（${gameState.winner}）` : `${gameState.winner} の優勝`}
              </div>
              <p className="text-[#cbb894] text-xs mb-4">
                {isSpectator
                  ? '観戦お疲れ様でした。'
                  : '接続中の人間プレイヤー全員が同意すると次の対局が始まります。'}
              </p>

              {gameState.mvpAwards &&
                (gameState.mvpAwards.strongest || gameState.mvpAwards.mostLiked || gameState.mvpAwards.mostSteals) && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-4 text-left">
                    {gameState.mvpAwards.strongest && (
                      <div className="parchment-card rounded-[3px] p-2 border border-[#8f6e3d]">
                        <div className="text-[10px] font-bold text-[#78221a] flex items-center gap-1">
                          <GameIcon name="crown" className="w-3 h-3" />
                          <span>最強キメラ賞</span>
                        </div>
                        <div className="text-xs font-serif-jp font-extrabold text-[#1b1108] truncate mt-0.5">
                          {gameState.mvpAwards.strongest.chimeraName}
                        </div>
                        <div className="text-[10px] text-[#4f3a22]">
                          {gameState.mvpAwards.strongest.playerName}（総合 {gameState.mvpAwards.strongest.total}）
                        </div>
                      </div>
                    )}
                    {gameState.mvpAwards.mostLiked && (
                      <div className="parchment-card rounded-[3px] p-2 border border-[#8f6e3d]">
                        <div className="text-[10px] font-bold text-[#234b6e] flex items-center gap-1">
                          <GameIcon name="laurel" className="w-3 h-3" />
                          <span>喝采ベスト賞</span>
                        </div>
                        <div className="text-xs font-serif-jp font-extrabold text-[#1b1108] truncate mt-0.5">
                          {gameState.mvpAwards.mostLiked.chimeraName}
                        </div>
                        <div className="text-[10px] text-[#4f3a22]">
                          {gameState.mvpAwards.mostLiked.playerName}（称賛 {gameState.mvpAwards.mostLiked.likes}）
                        </div>
                      </div>
                    )}
                    {gameState.mvpAwards.mostSteals && (
                      <div className="parchment-card rounded-[3px] p-2 border border-[#8f6e3d]">
                        <div className="text-[10px] font-bold text-[#28543c] flex items-center gap-1">
                          <GameIcon name="swords" className="w-3 h-3" />
                          <span>最多撃破賞</span>
                        </div>
                        <div className="text-xs font-serif-jp font-extrabold text-[#1b1108] truncate mt-0.5">
                          {gameState.mvpAwards.mostSteals.playerName}
                        </div>
                        <div className="text-[10px] text-[#4f3a22]">
                          奪取 {gameState.mvpAwards.mostSteals.count}回
                        </div>
                      </div>
                    )}
                  </div>
                )}

              <div className="bg-[#150f0a] border border-[#5c4424] rounded-[4px] p-3 mb-4 text-left max-h-48 overflow-y-auto">
                <div className="flex items-center justify-between text-xs text-[#bda882] font-bold mb-2">
                  <span>最終戦績・再戦状況</span>
                  <span className="text-[#ebd089] font-num">
                    同意 {connectedRematchCount} / {connectedHumans.length}
                  </span>
                </div>
                {gameState.players.map(p => {
                  const voted = rematchVoters.has(p.id);
                  return (
                    <div
                      key={p.id}
                      className="flex items-center justify-between text-sm py-1.5 border-b border-[#332417] last:border-0 gap-2"
                    >
                      <span className="font-bold flex items-center gap-2 min-w-0">
                        <PlayerAvatar name={p.name} avatarUrl={p.avatarUrl} />
                        <span className="truncate">{p.name}</span>
                        {!p.connected && <span className="text-[10px] text-[#d96b5c]">(切断)</span>}
                      </span>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className="text-[#ebd089] text-xs font-bold">殿堂 {p.hallOfFame.length}体</span>
                        {p.isBot ? (
                          <span className="text-[10px] bg-[#2e2216] border border-[#6e522d] text-[#d6c3a3] px-2 py-0.5 rounded-[2px]">
                            自動人形
                          </span>
                        ) : p.connected ? (
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-[2px] ${
                              voted
                                ? 'bg-[#1f4732] border border-[#4f8f6c] text-[#d6f0e0]'
                                : 'bg-[#291e14] text-[#9e8e76]'
                            }`}
                          >
                            {voted ? '再戦同意' : '待機中'}
                          </span>
                        ) : (
                          <span className="text-[11px] bg-[#3d1714] text-[#e39a90] px-2 py-0.5 rounded-[2px]">
                            除外
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-col gap-2">
                {!isSpectator &&
                  (!myRematchVoted ? (
                    <button
                      type="button"
                      onClick={onRestart}
                      disabled={!canVoteRematch}
                      className="w-full btn-brass font-serif-jp font-extrabold py-2.5 rounded-[4px] text-base"
                    >
                      {canVoteRematch ? 'もう一度対局する（再戦同意）' : '接続中プレイヤーが2人以上必要です'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onCancelRestart}
                      className="w-full btn-jade font-serif-jp font-bold py-2.5 rounded-[4px] text-sm inline-flex items-center justify-center gap-1.5"
                    >
                      <Check className="w-4 h-4" />
                      <span>再戦同意済（押して取消）</span>
                    </button>
                  ))}
                {battleHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={onOpenBattleHistory}
                    className="w-full btn-wood font-bold py-2 rounded-[4px] text-xs"
                  >
                    決闘履歴・計算内訳を見る ({battleHistory.length}件)
                  </button>
                )}
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="w-full btn-wood font-bold py-2 rounded-[4px] text-xs text-[#cbb894]"
                >
                  タイトル画面へ戻る
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* =========================================================
          上段リム：卓情報 + 対面プレイヤー席 + ユーティリティボタン
         ========================================================= */}
      <header className="wood-panel border-b-2 border-[#6b502c] px-3 py-2">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-2">
          {/* 左：タイトル紋章・ターン・モード */}
          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1.5 text-[#ebd089] font-serif-jp font-extrabold text-sm sm:text-base tracking-wide">
              <GameIcon name="grail" className="w-4 h-4" />
              <span>キメラ偉人バトル</span>
            </div>
            {gameState.mode && (
              <span className="text-[10px] font-bold bg-[#332415] border border-[#8c6b32] text-[#e8d3a3] px-2 py-0.5 rounded-[2px]">
                {MODE_LABEL[gameState.mode] ?? gameState.mode}
              </span>
            )}
            <span className="text-[11px] text-[#c7b392] font-num">
              TURN <b className="text-[#f5ebd6]">{gameState.turnNumber ?? 1}</b>
            </span>
            {isSpectator && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold bg-[#1c3645] border border-[#5689a8] text-[#d2e7f5] px-2 py-0.5 rounded-[2px]">
                <Eye className="w-3 h-3" />
                <span>観戦中</span>
              </span>
            )}
          </div>

          {/* 中央：対面プレイヤー席一覧 */}
          <div className="flex flex-wrap items-center gap-2 order-3 xl:order-2 w-full xl:w-auto justify-center">
            {opponents.map(op => {
              const isTurn = gameState.turnPlayerId === op.id;
              const isDefending = gameState.phase === 'intercept_wait' && gameState.pendingDefenderId === op.id;
              const isBeaten = gameState.defeatedPlayerIds.includes(op.id);
              const lamp = qualityLamp[op.connectionQuality ?? (op.connected ? 'good' : 'offline')];

              return (
                <div
                  key={op.id}
                  title={
                    op.hallOfFame.length > 0
                      ? `殿堂入り: ${op.hallOfFame.map(c => c.name).join(' / ')}`
                      : `${op.name}（${lamp.label}）`
                  }
                  className={`flex items-center gap-2.5 px-3 py-1.5 rounded-[4px] border transition-colors ${
                    isDefending
                      ? 'bg-[#3b1512] border-[#c95342]'
                      : isTurn
                      ? 'bg-[#2e2313] border-[#ebd089] shadow-[0_0_10px_rgba(235,208,137,0.2)]'
                      : 'bg-[#17100b] border-[#523c22]'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${lamp.color}`} title={lamp.label} />
                  <PlayerAvatar name={op.name} avatarUrl={op.avatarUrl} />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#f3e7cf]">
                      <span className="truncate max-w-[105px]">{op.name}</span>
                      {isTurn && (
                        <span className="text-[9px] bg-[#9b7226] text-[#fff6e0] px-1.5 py-0.2 rounded-[2px]">
                          手番
                        </span>
                      )}
                      {isDefending && (
                        <span className="text-[9px] bg-[#9e2a22] text-[#fff0ed] px-1.5 py-0.2 rounded-[2px]">
                          迎撃
                        </span>
                      )}
                      {isBeaten && (
                        <span className="text-[9px] bg-[#3b332b] text-[#b8ab99] px-1.5 py-0.2 rounded-[2px]">
                          撃破済
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2.5 text-[10px] text-[#bfa986]">
                      <span className="inline-flex items-center gap-0.5">
                        <GameIcon name="cards" className="w-3 h-3 text-[#c8a256]" />
                        <b className="font-num text-[#efe4ce]">{op.handCount}</b>
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-[#ebd089]">
                        <GameIcon name="laurel" className="w-3 h-3" />
                        <b className="font-num">
                          {op.hallOfFame.length}/{gameState.winTargetCount}
                        </b>
                      </span>
                      {op.insuranceAvailable && (
                        <span className="text-[#88bfa0]" title="自動防衛保険あり">
                          護符有
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 右：ツールバー */}
          <div className="flex items-center gap-1 order-2 xl:order-3">
            <button
              type="button"
              onClick={() => setShowMobileLog(true)}
              className="btn-wood lg:hidden px-2 py-1 rounded-[3px] text-[11px] inline-flex items-center gap-1"
              title="戦況年代記"
            >
              <ScrollText className="w-3.5 h-3.5" />
              <span>戦況</span>
            </button>
            <button
              type="button"
              onClick={onOpenBattleHistory}
              className="btn-wood px-2 py-1 rounded-[3px] text-[11px] inline-flex items-center gap-1"
              title="決闘履歴・計算内訳"
            >
              <GameIcon name="scroll" className="w-3.5 h-3.5 text-[#ebd089]" />
              <span className="hidden sm:inline">戦歴</span>
              {battleHistory.length > 0 && <span className="font-num text-[#ebd089]">{battleHistory.length}</span>}
            </button>
            <button
              type="button"
              onClick={onOpenEncyclopedia}
              className="btn-wood px-2 py-1 rounded-[3px] text-[11px] inline-flex items-center gap-1"
              title="偉人図鑑・戦績・称号"
            >
              <GameIcon name="quill" className="w-3.5 h-3.5 text-[#ebd089]" />
              <span className="hidden sm:inline">図鑑</span>
            </button>
            <button
              type="button"
              onClick={() => setShowRules(true)}
              className="btn-wood px-2 py-1 rounded-[3px] text-[11px] inline-flex items-center gap-1"
              title="遊び方・クレジット"
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">指南</span>
            </button>
            <button
              type="button"
              onClick={onToggleSeMute}
              className={`btn-wood px-2 py-1 rounded-[3px] text-[11px] ${seMuted ? 'opacity-55' : 'text-[#ebd089]'}`}
              title="効果音切替"
            >
              {seMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={onToggleBgm}
              className={`btn-wood px-2 py-1 rounded-[3px] text-[11px] ${bgmEnabled ? 'text-[#ebd089]' : 'opacity-55'}`}
              title="環境音楽切替"
            >
              <Music className="w-3.5 h-3.5" />
            </button>
            {typeof window !== 'undefined' && 'speechSynthesis' in window && (
              <button
                type="button"
                onClick={onToggleTts}
                className={`btn-wood px-2 py-1 rounded-[3px] text-[10px] font-bold ${ttsEnabled ? 'text-[#ebd089]' : 'opacity-55'}`}
                title="召喚口上読み上げ切替"
              >
                詠唱
              </button>
            )}
            <button
              type="button"
              onClick={onToggleLightMode}
              className={`btn-wood px-2 py-1 rounded-[3px] text-[10px] inline-flex items-center gap-0.5 ${lightMode ? 'text-[#ebd089]' : 'opacity-65'}`}
              title="軽量表示切替"
            >
              <Zap className="w-3 h-3" />
              <span className="hidden md:inline">軽量</span>
            </button>
            <button
              type="button"
              onClick={onLeaveRoom}
              className="btn-wood px-2 py-1 rounded-[3px] text-[11px] text-[#df9589] inline-flex items-center gap-1"
              title="卓から退出"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">退室</span>
            </button>
          </div>
        </div>
      </header>

      {/* =========================================================
          中段メイン卓：左(聖杯・山札・殿堂) / 中央(ラシャ布召喚陣) / 右(羊皮紙戦況録)
         ========================================================= */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-2 sm:px-3 py-2.5 grid grid-cols-1 lg:grid-cols-12 gap-2.5 items-stretch">
        {/* 左カラム：聖杯タロットカード ＆ 山札・殿堂棚 */}
        <aside className="lg:col-span-3 flex flex-col gap-2.5">
          {/* 聖杯カード */}
          <div className="parchment-panel kenney-frame-sepia p-3 text-center relative">
            <div className="text-[10px] font-bold tracking-[0.18em] text-[#6e4b20] uppercase mb-1">
              現在の聖杯規定（優勝 {gameState.winTargetCount}体）
            </div>
            {gameState.currentGrail ? (
              <>
                <div className="my-1.5 inline-flex items-center justify-center w-11 h-11 rounded-full bg-[#24180d] border-2 border-[#b58b3e] text-[#ebd089] shadow">
                  <GameIcon name="grail" className="w-6 h-6" />
                </div>
                <div className="font-serif-jp font-extrabold text-base sm:text-lg text-[#1b1108]">
                  {gameState.currentGrail.name}
                </div>
                <div className="kenney-divider-sepia my-1.5" />
                <div className="font-serif-jp text-xs font-bold text-[#6e2119] leading-snug">
                  {gameState.currentGrail.description}
                </div>
              </>
            ) : (
              <div className="text-xs text-[#6e583b] py-3">聖杯なし</div>
            )}

            {/* 山札・捨札・聖杯残数 */}
            <div className="mt-3 pt-2 border-t border-[#bfa477] grid grid-cols-3 text-[11px] text-[#3d2b18]">
              <div>
                <div className="text-[9.5px] text-[#6e5638]">聖杯山</div>
                <div className="font-num font-bold">{gameState.grailDeckCount}</div>
              </div>
              <div>
                <div className="text-[9.5px] text-[#6e5638]">山札</div>
                <div className="font-num font-bold">{gameState.deckCount}</div>
              </div>
              <div>
                <div className="text-[9.5px] text-[#6e5638]">捨札</div>
                <div className="font-num font-bold">{gameState.discardPileCount}</div>
              </div>
            </div>
          </div>

          {/* 自分の殿堂入り棚 */}
          {!isSpectator && me && (
            <div className="wood-panel rounded-[5px] p-3 flex-1">
              <div className="flex items-center justify-between text-xs font-serif-jp font-bold text-[#ebd089] mb-2">
                <span className="inline-flex items-center gap-1.5">
                  <GameIcon name="temple" className="w-3.5 h-3.5" />
                  <span>あなたの殿堂</span>
                </span>
                <span className="font-num">
                  {me.hallOfFame.length} / {gameState.winTargetCount}
                </span>
              </div>
              <div className="space-y-1.5">
                {Array.from({ length: gameState.winTargetCount }).map((_, idx) => {
                  const inducted = me.hallOfFame[idx];
                  return inducted ? (
                    <div
                      key={`${inducted.name}-${idx}`}
                      className="parchment-card rounded-[3px] px-2.5 py-1.5 border border-[#a8823e] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-serif-jp font-extrabold text-xs text-[#1d1208] truncate">
                          {inducted.name}
                        </div>
                        <div className="text-[10px] text-[#5c4427] font-num">
                          武 {inducted.stats.might} ／ 知 {inducted.stats.wisdom}
                        </div>
                      </div>
                      <GameIcon name="laurel" className="w-4 h-4 text-[#8f641e] shrink-0" />
                    </div>
                  ) : (
                    <div
                      key={`empty-${idx}`}
                      className="rounded-[3px] px-2.5 py-2 border border-dashed border-[#523d22] bg-[#150f0a]/60 text-[11px] text-[#7a684f] text-center font-serif-jp"
                    >
                      第 {idx + 1} 聖杯 台座（空席）
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </aside>

        {/* 中央カラム：緑ラシャ布・召喚魔法陣プレイマット */}
        <section className="lg:col-span-6 baize-mat rounded-[6px] p-3 sm:p-4 relative flex flex-col justify-between min-h-[370px] overflow-hidden">
          <SummoningCircleWatermark />

          {/* 上部フェーズ＆タイマー帯 */}
          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#d6b36a]/20">
            <div className="flex flex-wrap items-center gap-2">
              {gameState.phase === 'simultaneous_pick' ? (
                <span className="font-serif-jp font-bold text-sm text-[#ebd089] inline-flex items-center gap-1.5">
                  <GameIcon name="swords" className="w-4 h-4" />
                  <span>
                    一斉召喚フェーズ（提出 {gameState.simultaneousSubmittedIds?.length ?? 0}/{gameState.players.length}）
                  </span>
                </span>
              ) : gameState.phase === 'intercept_wait' ? (
                <span className="font-serif-jp font-bold text-sm text-[#f0a89c] inline-flex items-center gap-1.5">
                  <GameIcon name="swords" className="w-4 h-4" />
                  <span>
                    決闘発生：{pendingAttacker?.name} → {pendingDefender?.name}
                  </span>
                </span>
              ) : gameState.phase === 'steal_part' ? (
                <span className="font-serif-jp font-bold text-sm text-[#ebd089] inline-flex items-center gap-1.5">
                  <GameIcon name="pickup" className="w-4 h-4" />
                  <span>戦利品奪取フェーズ</span>
                </span>
              ) : isMyTurn ? (
                <span className="font-serif-jp font-extrabold text-sm sm:text-base text-[#ebd089] inline-flex items-center gap-1.5">
                  <GameIcon name="seal" className="w-4 h-4 text-[#df6859]" />
                  <span>あなたの手番 — 偉人を錬成して出撃せよ</span>
                </span>
              ) : (
                <span className="font-serif-jp font-bold text-xs sm:text-sm text-[#d1c5ae]">
                  {turnPlayer?.name} が手番を思案中…
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {me?.hasNextTurnQueue && (
                <button
                  type="button"
                  onClick={() => onSetNextTurnQueue(null)}
                  className="btn-wood text-[10px] px-2 py-0.5 rounded-[2px] text-[#ebd089] inline-flex items-center gap-1"
                >
                  <span>次手予約中</span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {me?.hasInterceptPreset && (
                <button
                  type="button"
                  onClick={() => onSetInterceptPreset(null)}
                  className="btn-wood text-[10px] px-2 py-0.5 rounded-[2px] text-[#9ec5e8] inline-flex items-center gap-1"
                >
                  <span>迎撃予約中</span>
                  <X className="w-3 h-3" />
                </button>
              )}
              {gameState.interceptDeadline && (
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-[3px] text-xs font-num font-bold border ${
                    remainingSec <= 10
                      ? 'bg-[#7d1d16] border-[#e88a7d] text-white animate-pulse'
                      : 'bg-[#141f18] border-[#756038] text-[#ebd089]'
                  }`}
                >
                  <GameIcon name="hourglass" className="w-3 h-3" />
                  <span>{remainingSec}s</span>
                </span>
              )}
              {isMyTurn && (me?.timeBankMs ?? 0) > 0 && (
                <span className="text-[10px] bg-[#162d21] border border-[#4a8062] text-[#a7dec0] px-2 py-0.5 rounded-[2px] font-num">
                  +{Math.round((me?.timeBankMs ?? 0) / 1000)}s
                </span>
              )}
            </div>
          </div>

          {/* 中央プレイマット本体 */}
          <div className="relative z-10 flex-1 flex flex-col items-center justify-center py-3">
            {/* 1. パーツ奪取フェーズ */}
            {gameState.phase === 'steal_part' && (
              <div className="text-center w-full space-y-3">
                {isMySteal ? (
                  <>
                    <div className="font-serif-jp font-bold text-sm sm:text-base text-[#ebd089]">
                      勝利報酬：相手の部位カードを1枚選んで奪取してください
                    </div>
                    <div>
                      <label className="inline-flex items-center gap-2 text-xs wood-panel px-3 py-1.5 rounded-[3px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={equipOnSteal}
                          onChange={e => setEquipOnSteal(e.target.checked)}
                        />
                        <span className="font-bold text-[#ebd089]">
                          現地調達（奪ったパーツを今のキメラへ即座に組み込む）
                        </span>
                      </label>
                    </div>
                    <div className="flex flex-wrap justify-center gap-3 pt-1">
                      {gameState.stealableParts.map(card => (
                        <PartCardView
                          key={card.id}
                          card={card}
                          lightMode={lightMode}
                          onClick={() => {
                            soundManager.playSteal();
                            onStealPart(card.id, equipOnSteal);
                          }}
                        />
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="text-sm font-serif-jp text-[#e6d7ba]">
                    {pendingAttacker?.name} が戦利品となるパーツを選んでいます…
                  </div>
                )}
              </div>
            )}

            {/* 2. 決闘・迎撃待機フェーズ */}
            {gameState.phase === 'intercept_wait' && gameState.pendingChimera && (
              <div className="w-full space-y-3">
                <div className="max-w-md mx-auto">
                  <ChimeraDisplay
                    chimera={gameState.pendingChimera}
                    label={`攻撃側：${pendingAttacker?.name ?? ''}`}
                    highlight
                    animateAssembly
                    lightMode={lightMode}
                    showExportActions
                  />
                </div>

                {/* スタンプ送出 */}
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  <span className="text-[11px] text-[#b8c4b9] mr-1 font-serif-jp">喝采・反応：</span>
                  {REACTION_EMOJIS.map(emoji => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => {
                        soundManager.playReaction();
                        onSendReaction(emoji, emoji === '👏' || emoji === '🔥');
                      }}
                      className="btn-wood rounded-[3px] px-2.5 py-0.5 text-sm"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>

                {/* 第三者ベット */}
                {canBet && (
                  <div className="wood-panel rounded-[4px] px-3.5 py-2.5 max-w-md mx-auto text-center">
                    <div className="text-[11px] font-serif-jp font-bold text-[#ebd089] mb-1.5">
                      勝敗予想（的中すると次手番で山札から+1枚獲得）
                    </div>
                    <div className="flex flex-wrap justify-center gap-2">
                      {(
                        [
                          { pick: 'attacker', label: `${pendingAttacker?.name ?? '攻撃側'} 勝利` },
                          { pick: 'defender', label: `${pendingDefender?.name ?? '防御側'} 勝利` },
                          { pick: 'draw', label: '引き分け' },
                        ] as const
                      ).map(opt => (
                        <button
                          key={opt.pick}
                          type="button"
                          onClick={() => {
                            soundManager.playSelect();
                            onPlaceBet(opt.pick);
                          }}
                          className={`text-xs font-bold px-3 py-1 rounded-[3px] ${
                            myBet === opt.pick ? 'btn-brass' : 'btn-wood'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* 自分が防御側のとき：迎撃錬成スロットまたはプレビュー */}
                {isMyIntercept ? (
                  <div className="pt-2 border-t border-[#d6b36a]/25 space-y-2">
                    {previewChimera ? (
                      renderAssemblyControls()
                    ) : (
                      <div className="text-center space-y-2">
                        <div className="text-xs font-serif-jp font-bold text-[#f2cfc9]">
                          {canBuildChimera
                            ? '手札から「右腕・胴体・左腕」を選んで迎え撃つか、降参を選択してください'
                            : '手札に三部位が揃っていないため迎撃召喚できません'}
                          {me?.insuranceAvailable && (
                            <span className="block text-[10px] text-[#9fd9b6] mt-0.5">
                              ※自動防衛護符あり（時間切れ時に1度だけ自動迎撃）
                            </span>
                          )}
                        </div>
                        {canBuildChimera && renderAltarSlots(true)}
                        <button
                          type="button"
                          onClick={onForfeit}
                          className="btn-wood text-xs font-bold py-2 px-5 rounded-[4px]"
                        >
                          迎え撃たずに降参する（手札を1枚奪われる）
                        </button>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-center text-xs font-serif-jp text-[#b8c4b9]">
                    {pendingDefender?.name} が迎撃陣を組んでいます…
                  </div>
                )}
              </div>
            )}

            {/* 3. 通常手番 / 同時選択フェーズ：召喚陣スロット or 錬成完成トリプティク */}
            {(gameState.phase === 'player_action' || gameState.phase === 'simultaneous_pick') && (
              <div className="w-full">
                {isSimultaneousPick && mySimultaneousDone ? (
                  <div className="text-center py-8 space-y-2">
                    <GameIcon name="seal" className="w-10 h-10 text-[#ebd089] mx-auto" />
                    <div className="font-serif-jp font-bold text-base text-[#ebd089]">
                      召喚陣の提出が完了しました
                    </div>
                    <p className="text-xs text-[#c2cfc4]">全召喚士の準備が整い次第、一斉に開帳されます…</p>
                  </div>
                ) : previewChimera ? (
                  renderAssemblyControls()
                ) : (
                  <div className="text-center space-y-2">
                    {!isSpectator ? (
                      <>
                        <div className="text-xs font-serif-jp text-[#d5dfd7]">
                          {isMyTurn && !canBuildChimera ? (
                            <span className="text-[#f2cf8d] font-bold">
                              三部位が揃っていません。下部の「手札入替（1枚残し）」を行ってください。
                            </span>
                          ) : (
                            <span>
                              下の手札から「右腕・胴体・左腕（＋装備）」を選ぶと、この魔法陣上で合体します
                            </span>
                          )}
                        </div>
                        {renderAltarSlots(false)}
                      </>
                    ) : (
                      <div className="py-10 text-sm font-serif-jp text-[#c2cfc4]">
                        召喚士たちの錬成を観戦しています…
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* リボン装飾（盤面下部） */}
          <div className="relative z-10 flex items-center justify-center pt-1 opacity-75">
            <img
              src={resolveAssetUrl('/ui/kenney/divider-gold.png')}
              alt=""
              className="h-3 w-40 object-contain"
              style={{ imageRendering: 'pixelated' }}
            />
          </div>
        </section>

        {/* 右カラム：羊皮紙「戦況年代記」（デスクトップ常時表示） */}
        <aside className="hidden lg:flex lg:col-span-3 parchment-panel kenney-frame-sepia p-3 flex-col max-h-[540px]">
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#9e7d4b]">
            <span className="font-serif-jp font-extrabold text-xs text-[#21160d] inline-flex items-center gap-1.5">
              <GameIcon name="scroll" className="w-3.5 h-3.5 text-[#6e4920]" />
              <span>戦況年代記</span>
            </span>
            {(gameState.spectators?.length ?? 0) > 0 && (
              <span className="text-[10px] text-[#4f3a22] inline-flex items-center gap-1">
                <Eye className="w-3 h-3" />
                <span className="font-num">{gameState.spectators!.length}</span>
              </span>
            )}
          </div>

          {gameState.activeEvent && (
            <div className="mb-2 px-2.5 py-1.5 rounded-[3px] bg-[#6e2119] text-[#fbf2e1] text-[11px] font-serif-jp font-bold">
              {cleanGameText(gameState.activeEvent)}
            </div>
          )}

          <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 text-xs font-serif-jp text-[#281b0f] leading-relaxed">
            {gameState.battleLog.slice().reverse().map((log, i) => (
              <div key={i} className="border-b border-[#bfa477]/55 pb-1 last:border-0">
                {cleanGameText(log)}
              </div>
            ))}
          </div>
        </aside>
      </main>

      {/* =========================================================
          下段ドック：木製カードスタンド（統一手札レール＋部位フィルタ＋手札操作）
         ========================================================= */}
      {!isSpectator && (
        <section className="wood-panel border-t-2 border-[#6b502c] px-3 py-2.5">
          <div className="max-w-[1440px] mx-auto">
            {/* 手札ヘッダーバー */}
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5 mr-1">
                  <PlayerAvatar name={me?.name ?? 'あなた'} avatarUrl={me?.avatarUrl} size="md" />
                  <span className="font-serif-jp font-bold text-sm text-[#f5ebd6]">
                    {me?.name ?? 'あなた'}の手札
                  </span>
                </div>

                {/* 部位絞り込みタブ */}
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { id: 'all', label: `すべて (${gameState.myHand.length})` },
                      { id: 'right_arm', label: `◁ 右腕 (${rightArms.length})` },
                      { id: 'body', label: `◇ 胴体 (${bodies.length})` },
                      { id: 'left_arm', label: `▷ 左腕 (${leftArms.length})` },
                      { id: 'equipment', label: `❖ 装備 (${equipments.length})` },
                    ] as const
                  ).map(tab => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setHandFilter(tab.id)}
                      className={`text-[11px] font-bold px-2.5 py-1 rounded-[3px] transition-colors cursor-pointer ${
                        handFilter === tab.id
                          ? 'bg-[#c59b48] text-[#1c1208]'
                          : 'bg-[#160f0a] text-[#c7b392] border border-[#4f3a20] hover:border-[#8f6d34]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 手札交換・聖杯書き換えアクション */}
              {(isMyTurn || (isSimultaneousPick && !mySimultaneousDone)) && (
                <div className="flex flex-wrap items-center gap-2">
                  {!effectiveExchangeMode && !effectiveTributeMode ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          soundManager.playSelect();
                          setExchangeMode(true);
                          setTributeMode(false);
                          setKeepCard(null);
                        }}
                        className={`${
                          !canBuildChimera ? 'btn-brass animate-pulse' : 'btn-wood'
                        } text-xs font-bold py-1.5 px-3 rounded-[3px] inline-flex items-center gap-1.5`}
                      >
                        <GameIcon name="exchange" className="w-3.5 h-3.5" />
                        <span>手札入替（1枚残し）</span>
                      </button>
                      {isMyTurn && !me?.tributeUsed && gameState.myHand.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            soundManager.playSelect();
                            setTributeMode(true);
                            setExchangeMode(false);
                            setKeepCard(null);
                          }}
                          className="btn-wood text-xs font-bold py-1.5 px-3 rounded-[3px] inline-flex items-center gap-1.5 text-[#ebd089]"
                          title="1試合1回：手札1枚を捧げて聖杯ルールを書き換える"
                        >
                          <GameIcon name="chaliceDrops" className="w-3.5 h-3.5" />
                          <span>聖杯書換（残1）</span>
                        </button>
                      )}
                    </>
                  ) : effectiveExchangeMode ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleConfirmExchange}
                        disabled={gameState.myHand.length > 0 && !activeKeepCard}
                        className="btn-jade text-xs font-bold py-1.5 px-3.5 rounded-[3px]"
                      >
                        {gameState.myHand.length === 0
                          ? '7枚引き直す'
                          : activeKeepCard
                          ? `「${activeKeepCard.partName}」を残して入替確定`
                          : '手元に残す1枚を選んでください'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setExchangeMode(false);
                          setKeepCard(null);
                        }}
                        className="btn-wood text-xs font-bold py-1.5 px-3 rounded-[3px]"
                      >
                        取消
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleConfirmTribute}
                        disabled={!activeKeepCard}
                        className="btn-crimson text-xs font-bold py-1.5 px-3.5 rounded-[3px]"
                      >
                        {activeKeepCard
                          ? `「${activeKeepCard.partName}」を捧げて聖杯変更`
                          : '生贄にする1枚を選んでください'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTributeMode(false);
                          setKeepCard(null);
                        }}
                        className="btn-wood text-xs font-bold py-1.5 px-3 rounded-[3px]"
                      >
                        取消
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {effectiveExchangeMode && (
              <div className="parchment-card rounded-[3px] px-3 py-1.5 mb-2 text-xs font-serif-jp text-center border border-[#8f6e3d]">
                手元に<strong>残したいカードを1枚だけ</strong>選んでください（残りを捨て札にし、7枚まで引き直します）。
              </div>
            )}

            {effectiveTributeMode && (
              <div className="parchment-card rounded-[3px] px-3 py-1.5 mb-2 text-xs font-serif-jp text-center border border-[#8f6e3d]">
                聖杯へ捧げる<strong>生贄カードを1枚</strong>選んでください（現在の聖杯規定を別の聖杯へ書き換えます）。
              </div>
            )}

            {/* 統一手札カードラック */}
            {visibleHand.length === 0 ? (
              <div className="py-6 text-center text-xs text-[#9e8e76] font-serif-jp">
                該当する部位のカードが手札にありません
              </div>
            ) : (
              <div className="flex items-end gap-2 sm:gap-2.5 overflow-x-auto pt-3 pb-1.5 px-1">
                {visibleHand.map(c => (
                  <PartCardView
                    key={c.id}
                    card={c}
                    selected={isCardSelectedInHand(c)}
                    dimmed={isCardDimmedInHand(c)}
                    lightMode={lightMode}
                    onClick={() => toggleHandCard(c)}
                  />
                ))}
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};

export default GameBoard;
