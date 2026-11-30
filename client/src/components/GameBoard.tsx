import React, { useState, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Trophy,
  History,
  BookOpen,
  HelpCircle,
  Volume2,
  VolumeX,
  Music,
  Mic,
  Zap,
  ScrollText,
  Swords,
  Shield,
  RefreshCw,
  Wine,
  LogOut,
  Clock,
  Sparkles,
  Eye,
  EyeOff,
  Crown,
  Layers,
  X,
  ChevronRight,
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
import PartCardView from './PartCardView';
import ChimeraDisplay from './ChimeraDisplay';
import BattleHistoryModal from './BattleHistoryModal';
import ImpactOverlay, { type ImpactBurst } from './ImpactOverlay';

interface GameBoardProps {
  gameState: PublicGameState;
  myId: string;
  serverOffsetMs: number;
  battleHistory: BattleResultData[];
  floatingReactions: ReactionBroadcast[];
  impactBurst: ImpactBurst | null;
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
  if (!avatarUrl) return null;
  const cls = size === 'md' ? 'w-7 h-7' : 'w-5 h-5';
  return (
    <img
      src={avatarUrl}
      alt={name}
      className={`${cls} rounded-full object-cover border border-amber-300/40 flex-shrink-0`}
    />
  );
};

const qualityDot: Record<ConnectionQuality, { dotClass: string; label: string }> = {
  good: { dotClass: 'bg-emerald-400', label: '快適' },
  fair: { dotClass: 'bg-amber-400', label: 'やや遅延' },
  poor: { dotClass: 'bg-rose-500', label: '不安定' },
  offline: { dotClass: 'bg-stone-500', label: '切断' },
};

const MODE_BADGE: Record<string, string> = {
  standard: 'スタンダード',
  chaos: 'カオスDX',
  simultaneous: '同時スピード',
};

const REACTION_EMOJIS: ReactionEmoji[] = ['👏', '🔥', '😂', '😱', '👑'];

type HandFilter = 'all' | 'right_arm' | 'body' | 'left_arm' | 'equipment';

const GameBoard: React.FC<GameBoardProps> = ({
  gameState,
  myId,
  serverOffsetMs,
  battleHistory,
  floatingReactions,
  impactBurst,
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
  const [exchangeMode, setExchangeMode] = useState(false);
  const [tributeMode, setTributeMode] = useState(false);
  const [keepCard, setKeepCard] = useState<PartCard | null>(null);
  const [isBluff, setIsBluff] = useState(false);
  const [shoutText, setShoutText] = useState('');
  const [equipOnSteal, setEquipOnSteal] = useState(false);
  const [chantVersion, setChantVersion] = useState<number | null>(null);
  const [handFilter, setHandFilter] = useState<HandFilter>('all');
  const [showLogDrawer, setShowLogDrawer] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const boardRef = useRef<HTMLDivElement | null>(null);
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

  // インパクト発生時の画面シェイク（DOMクラス操作で不要な再描画なし）
  useEffect(() => {
    if (!impactBurst || lightMode) return;
    const el = boardRef.current;
    if (!el) return;
    el.classList.remove('animate-impact-shake');
    void el.offsetWidth;
    el.classList.add('animate-impact-shake');
    const t = setTimeout(() => el.classList.remove('animate-impact-shake'), 400);
    return () => clearTimeout(t);
  }, [impactBurst, lightMode]);

  // サーバー時刻オフセット込みカウントダウン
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

  const maxSec =
    gameState.phase === 'player_action' ? 45 :
    gameState.phase === 'simultaneous_pick' ? 35 :
    gameState.phase === 'steal_part' ? 20 : 30;
  const timerPercent = gameState.interceptDeadline
    ? Math.min(100, Math.max(0, Math.round((remainingSec / maxSec) * 100)))
    : 100;

  const handIds = new Set(gameState.myHand.map(c => c.id));
  const canSelectParts =
    !isSpectator &&
    (isMyTurn ||
      isMyIntercept ||
      (isSimultaneousPick && !mySimultaneousDone) ||
      gameState.phase === 'player_action' ||
      gameState.phase === 'intercept_wait');

  const effectiveExchangeMode = (isMyTurn || (isSimultaneousPick && !mySimultaneousDone)) && exchangeMode;
  const effectiveTributeMode = isMyTurn && tributeMode && !(me?.tributeUsed);

  const activeRight = canSelectParts && selectedRight && handIds.has(selectedRight.id) ? selectedRight : null;
  const activeBody = canSelectParts && selectedBody && handIds.has(selectedBody.id) ? selectedBody : null;
  const activeLeft = canSelectParts && selectedLeft && handIds.has(selectedLeft.id) ? selectedLeft : null;
  const activeEquip = canSelectParts && selectedEquip && handIds.has(selectedEquip.id) ? selectedEquip : null;
  const activeKeepCard = (effectiveExchangeMode || effectiveTributeMode) && keepCard && handIds.has(keepCard.id) ? keepCard : null;

  const effectiveTargetId = opponents.some(o => o.id === selectedTargetId)
    ? selectedTargetId
    : (opponents[0]?.id ?? '');

  const rightArms = gameState.myHand.filter(c => c.type === 'right_arm');
  const bodies = gameState.myHand.filter(c => c.type === 'body');
  const leftArms = gameState.myHand.filter(c => c.type === 'left_arm');
  const equipments = gameState.myHand.filter(c => c.type === 'equipment');

  const canBuildChimera = rightArms.length > 0 && bodies.length > 0 && leftArms.length > 0;
  const isExtended = gameState.mode === 'chaos' || gameState.mode === 'simultaneous';
  const previewChimera = activeRight && activeBody && activeLeft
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
  const latestLog = gameState.battleLog[gameState.battleLog.length - 1] ?? '';

  const resetSelection = () => {
    setSelectedRight(null);
    setSelectedBody(null);
    setSelectedLeft(null);
    setSelectedEquip(null);
    setIsBluff(false);
    setShoutText('');
  };

  const handleCardClick = (card: PartCard) => {
    if (effectiveExchangeMode || effectiveTributeMode) {
      soundManager.playSelect();
      setKeepCard(prev => (prev?.id === card.id ? null : card));
      return;
    }
    if (!canSelectParts) return;
    soundManager.playSelect();
    if (card.type === 'right_arm') setSelectedRight(prev => (prev?.id === card.id ? null : card));
    if (card.type === 'body') setSelectedBody(prev => (prev?.id === card.id ? null : card));
    if (card.type === 'left_arm') setSelectedLeft(prev => (prev?.id === card.id ? null : card));
    if (card.type === 'equipment') setSelectedEquip(prev => (prev?.id === card.id ? null : card));
  };

  const handleAutoPickStrongest = () => {
    if (!canBuildChimera || !canSelectParts) return;
    soundManager.playSelect();
    const rule = gameState.currentGrail?.ruleType;
    const scorePart = (c: PartCard) => {
      if (rule === 'highest_wisdom' || rule === 'no_effect_wisdom') return c.wisdom;
      if (rule === 'highest_might' || rule === 'no_effect_might') return c.might;
      if (rule === 'lowest_might') return -c.might;
      if (rule === 'lowest_wisdom') return -c.wisdom;
      if (rule === 'name_length') return c.partName.length * 100;
      return c.might + c.wisdom;
    };
    const bestOf = (arr: PartCard[]) => [...arr].sort((a, b) => scorePart(b) - scorePart(a))[0] ?? null;
    setSelectedRight(bestOf(rightArms));
    setSelectedBody(bestOf(bodies));
    setSelectedLeft(bestOf(leftArms));
    setSelectedEquip(equipments.length > 0 ? bestOf(equipments) : null);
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
    if (kind === 'intercept') onSetInterceptPreset(preset);
    else onSetNextTurnQueue(preset);
  };

  const visibleHandCards: PartCard[] =
    handFilter === 'all'
      ? [...rightArms, ...bodies, ...leftArms, ...equipments]
      : gameState.myHand.filter(c => c.type === handFilter);

  const isCardSelected = (card: PartCard): boolean => {
    if (effectiveExchangeMode || effectiveTributeMode) return activeKeepCard?.id === card.id;
    if (card.type === 'right_arm') return activeRight?.id === card.id;
    if (card.type === 'body') return activeBody?.id === card.id;
    if (card.type === 'left_arm') return activeLeft?.id === card.id;
    return activeEquip?.id === card.id;
  };

  const isCardDimmed = (card: PartCard): boolean => {
    if (effectiveExchangeMode || effectiveTributeMode) {
      return activeKeepCard !== null && activeKeepCard.id !== card.id;
    }
    if (card.type === 'right_arm') return activeRight !== null && activeRight.id !== card.id;
    if (card.type === 'body') return activeBody !== null && activeBody.id !== card.id;
    if (card.type === 'left_arm') return activeLeft !== null && activeLeft.id !== card.id;
    return activeEquip !== null && activeEquip.id !== card.id;
  };

  return (
    <div ref={boardRef} className="min-h-screen flex flex-col max-w-6xl mx-auto px-2.5 sm:px-4 py-2.5 gap-2.5 relative">
      {/* Canvas 衝撃波＆紙吹雪エフェクト */}
      <ImpactOverlay burst={impactBurst} disabled={lightMode} />

      {/* フローティングスタンプリアクション */}
      <div className="fixed top-16 right-4 z-40 pointer-events-none flex flex-col items-end gap-1.5">
        <AnimatePresence>
          {floatingReactions.map(r => (
            <motion.div
              key={r.id}
              initial={{ opacity: 0, y: 16, scale: 0.8 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -24, scale: 0.9 }}
              className="brass-panel rounded-full px-3 py-1 text-sm font-bold flex items-center gap-1.5"
            >
              <span className="text-lg">{r.emoji}</span>
              <span className="text-xs text-amber-100">{r.senderName}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* 召喚口上カットイン演出 */}
      <AnimatePresence>
        {summonBanner && (
          <motion.div
            key={summonBanner.key}
            initial={lightMode ? false : { opacity: 0, y: -44, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -28, scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 320, damping: 24 }}
            onClick={onDismissSummonBanner}
            className="fixed top-4 left-1/2 -translate-x-1/2 z-40 w-[92vw] max-w-xl cursor-pointer"
          >
            <div className="bg-gradient-to-r from-stone-950/95 via-amber-950/95 to-stone-950/95 border-2 border-amber-300/80 rounded-2xl px-6 py-3.5 shadow-2xl text-center backdrop-blur-md">
              <div className="text-[11px] font-bold tracking-[0.2em] text-amber-300 uppercase">
                偉人召喚 — {summonBanner.attackerName}
              </div>
              <div className="font-display text-xl sm:text-2xl font-extrabold text-white mt-0.5 tracking-wider">
                {summonBanner.chimera.name}
              </div>
              {summonBanner.chimera.ultimateName && (
                <div className="text-xs font-bold text-amber-300 mt-0.5">
                  奥義「{summonBanner.chimera.ultimateName}」
                </div>
              )}
              <div className="text-xs text-stone-200 mt-1 italic leading-relaxed">
                「{summonBanner.chimera.description}」
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 殿堂入り祝福バナー */}
      <AnimatePresence>
        {hallOfFameBanner && (
          <motion.div
            key={hallOfFameBanner.key}
            initial={lightMode ? false : { opacity: 0, scale: 0.85, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: -16 }}
            transition={{ type: 'spring', stiffness: 300, damping: 22 }}
            onClick={onDismissHallOfFameBanner}
            className="fixed top-6 left-1/2 -translate-x-1/2 z-40 w-[92vw] max-w-lg cursor-pointer"
          >
            <div className="bg-gradient-to-r from-emerald-950/95 via-amber-900/95 to-emerald-950/95 border-2 border-amber-300 rounded-2xl px-6 py-3.5 shadow-2xl text-center">
              <div className="inline-flex items-center gap-1.5 text-xs font-black text-amber-300 tracking-widest">
                <Crown className="w-4 h-4" /> 殿堂入り達成・聖杯獲得！
              </div>
              <div className="font-display text-lg font-extrabold text-white mt-0.5">
                {hallOfFameBanner.playerName} の「{hallOfFameBanner.chimeraName}」
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* バトル履歴モーダル */}
      <BattleHistoryModal
        open={showBattleHistory}
        history={battleHistory}
        onClose={onCloseBattleHistory}
      />

      {/* バトルログ・スライドドロワー */}
      <AnimatePresence>
        {showLogDrawer && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowLogDrawer(false)}
            className="fixed inset-0 bg-black/60 z-50 flex justify-end"
          >
            <motion.div
              initial={{ x: 320 }}
              animate={{ x: 0 }}
              exit={{ x: 320 }}
              transition={{ type: 'spring', stiffness: 320, damping: 30 }}
              onClick={e => e.stopPropagation()}
              className="w-full max-w-sm h-full bg-stone-950 border-l border-amber-400/35 p-4 flex flex-col shadow-2xl"
            >
              <div className="flex items-center justify-between pb-3 border-b border-amber-200/15">
                <h3 className="font-display text-base font-bold text-amber-200 flex items-center gap-2">
                  <ScrollText className="w-4 h-4 text-amber-400" /> 対戦年表ログ
                </h3>
                <button
                  onClick={() => setShowLogDrawer(false)}
                  className="p-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto mt-3 space-y-1.5 pr-1">
                {gameState.battleLog.slice().reverse().map((log, i) => (
                  <div key={i} className="text-xs text-stone-200/90 bg-stone-900/70 border border-stone-800 rounded-lg px-2.5 py-2 leading-relaxed">
                    {log}
                  </div>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ルールガイドモーダル */}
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
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              onClick={e => e.stopPropagation()}
              className="brass-panel rounded-2xl p-5 max-w-lg w-full max-h-[85vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between mb-3 pb-2 border-b border-amber-200/15">
                <h3 className="font-display text-lg font-extrabold text-amber-200">遊び方・ルール解説</h3>
                <button
                  onClick={() => setShowRules(false)}
                  className="text-xs bg-stone-800 hover:bg-stone-700 px-3 py-1 rounded-lg text-stone-200 font-bold"
                >
                  閉じる
                </button>
              </div>
              <div className="text-xs text-stone-200 space-y-3 leading-relaxed">
                <div>
                  <div className="font-bold text-amber-300 mb-0.5">勝利条件</div>
                  <p>2人対戦時は先に3体、3〜4人対戦時は先に2体の偉人を殿堂入りさせたプレイヤーの優勝です。</p>
                </div>
                <div>
                  <div className="font-bold text-amber-300 mb-0.5">キメラ合体＆勝ち抜きバトル</div>
                  <p>手札から「右腕」「胴体」「左腕」（＋任意で装備）を1枚ずつ選んで召喚！攻撃相手を倒すとパーツを1枚奪取でき、全員倒すと聖杯を獲得して殿堂入りします。</p>
                </div>
                <div>
                  <div className="font-bold text-amber-300 mb-0.5">オリジナル戦術＆ラグ保険</div>
                  <ul className="list-disc pl-4 space-y-1">
                    <li><b>覆面ブラフ召喚</b>：胴体・装備を伏せて攻撃できます。</li>
                    <li><b>聖杯書き換え（1試合1回）</b>：手札1枚を生贄に現在の聖杯ルールを変更。</li>
                    <li><b>現地調達</b>：奪ったパーツを即座に自分のキメラへ上書き合体。</li>
                    <li><b>九死に一生保険</b>：迎撃時間切れでも1試合1回だけ自動最強防衛。</li>
                  </ul>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ゲーム終了オーバーレイ */}
      <AnimatePresence>
        {gameState.phase === 'game_over' && gameState.winner && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92 }}
              className="brass-panel border-2 border-amber-300 rounded-2xl p-6 max-w-lg w-full max-h-[92vh] overflow-y-auto text-center"
            >
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-amber-400/15 border border-amber-300/60 text-amber-300 mb-2">
                <Trophy className="w-8 h-8" />
              </div>
              <div className="font-display text-2xl sm:text-3xl font-extrabold text-amber-200 mb-1 tracking-wide">
                {gameState.isDraw ? `引き分け（${gameState.winner}）` : `${gameState.winner} の優勝`}
              </div>
              <p className="text-stone-300 text-xs mb-4">
                {isSpectator
                  ? '観戦お疲れ様でした！'
                  : '接続中のプレイヤー全員が同意すると次の試合が始まります。'}
              </p>

              {/* MVP 3冠表彰 */}
              {gameState.mvpAwards && (gameState.mvpAwards.strongest || gameState.mvpAwards.mostLiked || gameState.mvpAwards.mostSteals) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-4 text-left">
                  {gameState.mvpAwards.strongest && (
                    <div className="bg-amber-950/50 border border-amber-400/40 rounded-xl p-2.5">
                      <div className="text-[10px] font-bold text-amber-300">最強キメラ賞</div>
                      <div className="font-display text-xs font-bold text-white truncate mt-0.5">{gameState.mvpAwards.strongest.chimeraName}</div>
                      <div className="text-[10px] text-stone-300">{gameState.mvpAwards.strongest.playerName} (計{gameState.mvpAwards.strongest.total})</div>
                    </div>
                  )}
                  {gameState.mvpAwards.mostLiked && (
                    <div className="bg-emerald-950/50 border border-emerald-400/40 rounded-xl p-2.5">
                      <div className="text-[10px] font-bold text-emerald-300">人気ベスト賞</div>
                      <div className="font-display text-xs font-bold text-white truncate mt-0.5">{gameState.mvpAwards.mostLiked.chimeraName}</div>
                      <div className="text-[10px] text-stone-300">{gameState.mvpAwards.mostLiked.playerName} ({gameState.mvpAwards.mostLiked.likes}票)</div>
                    </div>
                  )}
                  {gameState.mvpAwards.mostSteals && (
                    <div className="bg-sky-950/50 border border-sky-400/40 rounded-xl p-2.5">
                      <div className="text-[10px] font-bold text-sky-300">最多撃破賞</div>
                      <div className="font-display text-xs font-bold text-white truncate mt-0.5">{gameState.mvpAwards.mostSteals.playerName}</div>
                      <div className="text-[10px] text-stone-300">奪取 {gameState.mvpAwards.mostSteals.count}回</div>
                    </div>
                  )}
                </div>
              )}

              <div className="bg-black/45 border border-amber-200/15 rounded-xl p-3 mb-4 text-left max-h-48 overflow-y-auto">
                <div className="flex items-center justify-between text-xs text-stone-400 font-bold mb-2">
                  <span>最終スコア</span>
                  <span className="text-amber-300">
                    再戦同意: {connectedRematchCount} / {connectedHumans.length}人
                  </span>
                </div>
                {gameState.players.map(p => {
                  const voted = rematchVoters.has(p.id);
                  return (
                    <div key={p.id} className="flex items-center justify-between text-sm py-1.5 border-b border-stone-800 last:border-0 gap-2">
                      <span className="font-bold flex items-center gap-1.5 min-w-0">
                        <PlayerAvatar name={p.name} avatarUrl={p.avatarUrl} />
                        <span className="truncate">{p.name}</span>
                      </span>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className="text-amber-300 text-xs font-bold">殿堂 {p.hallOfFame.length}体</span>
                        {p.isBot ? (
                          <span className="text-[10px] bg-stone-800 text-stone-300 px-2 py-0.5 rounded">CPU</span>
                        ) : p.connected ? (
                          <span className={`text-[11px] font-bold px-2 py-0.5 rounded ${voted ? 'bg-emerald-900/70 text-emerald-200' : 'bg-stone-800 text-stone-400'}`}>
                            {voted ? '再戦希望' : '待機中'}
                          </span>
                        ) : (
                          <span className="text-[11px] bg-rose-950/70 text-rose-300 px-2 py-0.5 rounded">除外</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-col gap-2">
                {!isSpectator && (
                  !myRematchVoted ? (
                    <button
                      onClick={onRestart}
                      disabled={!canVoteRematch}
                      className="btn-gold w-full font-black py-3 rounded-xl text-base"
                    >
                      {canVoteRematch ? 'もう一度遊ぶ（再戦に投票）' : '接続中プレイヤーが2人以上必要です'}
                    </button>
                  ) : (
                    <button
                      onClick={onCancelRestart}
                      className="w-full bg-emerald-800 hover:bg-emerald-700 text-white font-black py-3 rounded-xl text-sm border border-emerald-400/50"
                    >
                      再戦希望済み（クリックで取消）
                    </button>
                  )
                )}
                {battleHistory.length > 0 && (
                  <button
                    onClick={onOpenBattleHistory}
                    className="w-full bg-stone-800 hover:bg-stone-700 text-amber-200 font-bold py-2 rounded-xl text-xs border border-amber-300/30"
                  >
                    バトル結果履歴を見る ({battleHistory.length}件)
                  </button>
                )}
                <button
                  onClick={onLeaveRoom}
                  className="w-full bg-transparent hover:bg-stone-800 text-stone-300 font-bold py-2 rounded-xl text-xs border border-stone-700"
                >
                  トップ画面に戻る
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 1. スリム・真鍮トップバー */}
      <header className="brass-panel rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-display font-bold text-amber-200 tracking-wide">
            {MODE_BADGE[gameState.mode ?? 'standard'] ?? gameState.mode}
          </span>
          <span className="text-stone-500">|</span>
          <span className="text-stone-300">Turn <b className="text-white">{gameState.turnNumber ?? 1}</b></span>
          <span className="inline-flex items-center gap-1 text-stone-300">
            <Layers className="w-3.5 h-3.5 text-amber-400" />
            山札 <b className="text-white">{gameState.deckCount}</b> / 捨札 <b className="text-stone-200">{gameState.discardPileCount}</b>
          </span>
          <span className="text-amber-300 font-bold">
            目標 {gameState.winTargetCount}体
          </span>
          {isSpectator && (
            <div className="flex items-center gap-1.5">
              <span className="inline-flex items-center gap-1 bg-sky-950/90 border border-sky-400/50 text-sky-200 px-2 py-0.5 rounded-full text-[10px] font-bold">
                <Eye className="w-3 h-3" /> 観戦中
              </span>
              <button
                onClick={onLeaveRoom}
                className="inline-flex items-center gap-1 bg-rose-900/80 hover:bg-rose-800 text-rose-100 px-2 py-0.5 rounded-full text-[10px] font-bold"
              >
                <LogOut className="w-3 h-3" /> 退室
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <button
            onClick={() => setShowLogDrawer(true)}
            className="inline-flex items-center gap-1 bg-stone-800/90 hover:bg-stone-700 border border-stone-600/60 text-stone-200 px-2 py-1 rounded-lg text-[11px] font-bold"
            title="対戦年表ログを開く"
          >
            <ScrollText className="w-3.5 h-3.5 text-amber-300" />
            <span className="hidden sm:inline">ログ</span>
          </button>
          <button
            onClick={onOpenBattleHistory}
            className="inline-flex items-center gap-1 bg-stone-800/90 hover:bg-stone-700 border border-stone-600/60 text-amber-200 px-2 py-1 rounded-lg text-[11px] font-bold"
            title="バトル結果履歴"
          >
            <History className="w-3.5 h-3.5" />
            <span>{battleHistory.length > 0 ? battleHistory.length : '履歴'}</span>
          </button>
          <button
            onClick={onOpenEncyclopedia}
            className="inline-flex items-center gap-1 bg-stone-800/90 hover:bg-stone-700 border border-stone-600/60 text-stone-200 px-2 py-1 rounded-lg text-[11px] font-bold"
            title="キメラ図鑑・戦績"
          >
            <BookOpen className="w-3.5 h-3.5 text-amber-300" />
            <span className="hidden sm:inline">図鑑</span>
          </button>
          <button
            onClick={() => setShowRules(true)}
            className="p-1.5 bg-stone-800/90 hover:bg-stone-700 border border-stone-600/60 text-stone-200 rounded-lg"
            title="ルール"
          >
            <HelpCircle className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onToggleSeMute}
            className={`p-1.5 rounded-lg border ${seMuted ? 'bg-stone-900 border-stone-700 text-stone-500' : 'bg-emerald-950/70 border-emerald-500/40 text-emerald-300'}`}
            title="効果音切替"
          >
            {seMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
          <button
            onClick={onToggleBgm}
            className={`p-1.5 rounded-lg border ${bgmEnabled ? 'bg-amber-950/70 border-amber-400/50 text-amber-200' : 'bg-stone-900 border-stone-700 text-stone-500'}`}
            title="BGM切替"
          >
            <Music className="w-3.5 h-3.5" />
          </button>
          {typeof window !== 'undefined' && 'speechSynthesis' in window && (
            <button
              onClick={onToggleTts}
              className={`p-1.5 rounded-lg border ${ttsEnabled ? 'bg-amber-950/70 border-amber-400/50 text-amber-200' : 'bg-stone-900 border-stone-700 text-stone-500'}`}
              title="口上読み上げ切替"
            >
              <Mic className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            onClick={onToggleLightMode}
            className={`inline-flex items-center gap-0.5 px-2 py-1 rounded-lg border text-[11px] font-bold ${lightMode ? 'bg-sky-950/80 border-sky-400/50 text-sky-200' : 'bg-stone-900 border-stone-700 text-stone-400'}`}
            title="軽量モード"
          >
            <Zap className="w-3 h-3" />
            <span className="hidden sm:inline">軽量</span>
          </button>
        </div>
      </header>

      {/* 2. 対戦相手シート（クリックで攻撃対象を指名可能） */}
      <section className={`grid grid-cols-1 gap-2 ${opponents.length >= 4 ? 'sm:grid-cols-2 lg:grid-cols-4' : opponents.length === 1 ? 'sm:grid-cols-1 max-w-md mx-auto w-full' : 'sm:grid-cols-3'}`}>
        {opponents.map(op => {
          const isTurn = gameState.turnPlayerId === op.id;
          const isDefending = gameState.phase === 'intercept_wait' && gameState.pendingDefenderId === op.id;
          const isBeaten = gameState.defeatedPlayerIds.includes(op.id);
          const isTargeted = isMyTurn && effectiveTargetId === op.id;
          const q = qualityDot[op.connectionQuality ?? (op.connected ? 'good' : 'offline')];
          return (
            <button
              type="button"
              key={op.id}
              onClick={() => {
                if (isMyTurn) {
                  soundManager.playSelect();
                  setSelectedTargetId(op.id);
                }
              }}
              className={`text-left rounded-xl px-3 py-2 transition-all border ${
                isDefending
                  ? 'bg-rose-950/50 border-rose-400 shadow-lg shadow-rose-950/40'
                  : isTargeted
                  ? 'bg-amber-950/40 border-amber-300 shadow-md'
                  : isTurn
                  ? 'bg-emerald-950/40 border-emerald-400/70'
                  : 'brass-panel hover:border-amber-300/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className={`w-2 h-2 rounded-full flex-shrink-0 ${q.dotClass}`} title={`通信: ${q.label}`} />
                  <PlayerAvatar name={op.name} avatarUrl={op.avatarUrl} />
                  <span className="font-bold text-sm text-stone-100 truncate">{op.name}</span>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  {isTargeted && opponents.length > 1 && (
                    <span className="text-[10px] bg-amber-400 text-stone-950 px-1.5 py-0.5 rounded font-black">標的</span>
                  )}
                  {isDefending && <span className="text-[10px] bg-rose-600 text-white px-1.5 py-0.5 rounded font-bold">迎撃中</span>}
                  {isBeaten && <span className="text-[10px] bg-stone-700 text-stone-300 px-1.5 py-0.5 rounded">撃破済</span>}
                </div>
              </div>
              <div className="mt-1.5 flex items-center justify-between text-xs text-stone-300">
                <span>手札 <b className="text-white">{op.handCount}</b>枚</span>
                <div className="flex items-center gap-1">
                  {Array.from({ length: gameState.winTargetCount }).map((_, idx) => (
                    <Crown
                      key={idx}
                      className={`w-3.5 h-3.5 ${idx < op.hallOfFame.length ? 'text-amber-300 fill-amber-300' : 'text-stone-700'}`}
                    />
                  ))}
                  <span className="text-[11px] text-amber-200 font-bold ml-0.5">
                    {op.hallOfFame.length}/{gameState.winTargetCount}
                  </span>
                </div>
              </div>
            </button>
          );
        })}
      </section>

      {/* 3. 主役のバトルアリーナ卓（ベルベットテーブル） */}
      <main className="tabletop-surface rounded-2xl border border-amber-400/40 p-3 sm:p-5 flex flex-col gap-3.5 relative overflow-hidden">
        {/* 上部：聖杯メダリオン ＋ 進行タイマー ＋ 最新1行ティッカー */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 pb-3 border-b border-amber-200/15">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-amber-300/25 to-amber-700/20 border border-amber-300/60 flex items-center justify-center flex-shrink-0 shadow-inner">
              <Trophy className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold tracking-widest text-amber-300/80 uppercase">
                  現在の聖杯（残{gameState.grailDeckCount}）
                </span>
                {gameState.activeEvent && (
                  <span className="text-[10px] font-bold bg-amber-500/20 border border-amber-400/60 text-amber-200 px-2 py-0.5 rounded-full">
                    {gameState.activeEvent}
                  </span>
                )}
              </div>
              <div className="font-display text-lg sm:text-xl font-extrabold text-amber-100 leading-tight">
                {gameState.currentGrail?.name ?? '聖杯なし'}
                <span className="font-sans text-xs font-medium text-amber-200/85 ml-2">
                  {gameState.currentGrail?.description ?? ''}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-col items-start md:items-end gap-1 min-w-[200px]">
            {gameState.interceptDeadline ? (
              <div className="w-full md:w-52">
                <div className="flex items-center justify-between text-[11px] font-bold mb-1">
                  <span className="inline-flex items-center gap-1 text-stone-300">
                    <Clock className="w-3.5 h-3.5 text-amber-300" />
                    {isMyTurn ? 'あなたの思考時間' : isMyIntercept ? '迎撃タイムリミット' : isSimultaneousPick ? '同時召喚締切' : '残り時間'}
                  </span>
                  <span className={remainingSec <= 10 ? 'text-rose-400 font-black animate-pulse' : 'text-amber-200'}>
                    {remainingSec}秒
                  </span>
                </div>
                <div className="h-1.5 w-full bg-black/50 rounded-full overflow-hidden border border-amber-200/15">
                  <div
                    className={`h-full transition-all duration-300 ${remainingSec <= 10 ? 'bg-rose-500' : 'bg-gradient-to-r from-amber-500 to-amber-300'}`}
                    style={{ width: `${timerPercent}%` }}
                  />
                </div>
              </div>
            ) : null}

            {latestLog && (
              <button
                type="button"
                onClick={() => setShowLogDrawer(true)}
                className="text-[11px] text-stone-300/90 hover:text-amber-200 truncate max-w-full md:max-w-xs inline-flex items-center gap-1"
              >
                <span className="truncate">{latestLog}</span>
                <ChevronRight className="w-3 h-3 flex-shrink-0 text-amber-400" />
              </button>
            )}
          </div>
        </div>

        {/* ステージ本体：フェーズごとの体験 */}
        {gameState.phase === 'intercept_wait' && gameState.pendingChimera ? (
          <div className="space-y-3">
            <div className="text-center">
              <div className="font-display text-base sm:text-lg font-bold text-amber-100">
                <span className="text-amber-300">{pendingAttacker?.name}</span> の猛攻 — <span className="text-rose-300">{pendingDefender?.name}</span> は迎え撃てるか？
              </div>
            </div>

            <div className={`grid grid-cols-1 ${isMyIntercept ? 'lg:grid-cols-12' : ''} gap-4 items-center`}>
              <div className={isMyIntercept ? 'lg:col-span-5' : 'max-w-md mx-auto w-full'}>
                <ChimeraDisplay
                  chimera={gameState.pendingChimera}
                  label={`攻撃側: ${pendingAttacker?.name ?? ''}`}
                  highlight
                  animateAssembly
                  lightMode={lightMode}
                  showExportActions
                />
              </div>

              {isMyIntercept && (
                <>
                  <div className="lg:col-span-2 flex flex-col items-center justify-center gap-2">
                    <div className="font-display text-3xl font-black text-amber-300 tracking-widest drop-shadow">
                      VS
                    </div>
                    {interceptTendency && (
                      <div className="w-full bg-black/50 border border-amber-200/20 rounded-xl p-2 text-center">
                        <div className={`text-[11px] font-black mb-1 ${
                          interceptTendency.status === 'win' ? 'text-emerald-300' :
                          interceptTendency.status === 'lose' ? 'text-rose-300' : 'text-amber-200'
                        }`}>
                          {interceptTendency.label}
                        </div>
                        <div className="w-full h-2 bg-rose-950 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-gradient-to-r from-emerald-400 to-sky-400 transition-all duration-200"
                            style={{ width: `${interceptTendency.ratio}%` }}
                          />
                        </div>
                      </div>
                    )}
                    <button
                      onClick={onForfeit}
                      className="text-[11px] bg-stone-800 hover:bg-stone-700 text-stone-300 border border-stone-600 px-3 py-1.5 rounded-lg font-bold"
                    >
                      不戦敗（降参）
                    </button>
                  </div>

                  <div className="lg:col-span-5">
                    {previewChimera ? (
                      <div className="space-y-2.5">
                        <ChimeraDisplay chimera={previewChimera} label="あなたの迎撃キメラ" highlight animateAssembly lightMode={lightMode} />
                        <button
                          onClick={handleInterceptClick}
                          disabled={isChanting}
                          className="btn-crimson w-full font-black py-3 rounded-xl text-base flex items-center justify-center gap-2"
                        >
                          <Shield className="w-5 h-5" />
                          {isChanting ? '迎撃詠唱中…' : 'この偉人で迎え撃つ！'}
                        </button>
                      </div>
                    ) : (
                      <div className="rounded-2xl border-2 border-dashed border-amber-300/35 bg-black/25 p-6 text-center space-y-2">
                        <div className="font-display text-base font-bold text-amber-200">
                          {canBuildChimera ? '手札から3部位を選んで迎え撃て！' : '迎撃できる3部位が揃っていません'}
                        </div>
                        <p className="text-xs text-stone-300">
                          {canBuildChimera
                            ? '下の手札から「右腕・胴体・左腕」をクリックするとここに合体します。'
                            : '「不戦敗（降参）」を選ぶと手札からランダムに1枚奪われます。'}
                        </p>
                        {canBuildChimera && (
                          <button
                            onClick={handleAutoPickStrongest}
                            className="inline-flex items-center gap-1.5 text-xs font-bold bg-amber-950/80 hover:bg-amber-900 border border-amber-400/50 text-amber-200 px-3 py-1.5 rounded-lg"
                          >
                            <Sparkles className="w-3.5 h-3.5" /> おまかせ最強セット
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* リアクション＆勝敗予想バー */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2 border-t border-amber-200/10">
              <div className="flex items-center gap-1.5">
                {REACTION_EMOJIS.map(emoji => (
                  <button
                    key={emoji}
                    onClick={() => {
                      soundManager.playReaction();
                      onSendReaction(emoji, emoji === '👏' || emoji === '🔥');
                    }}
                    className="bg-black/45 hover:bg-stone-800 border border-amber-200/20 rounded-full px-2.5 py-1 text-sm transition-transform active:scale-90"
                  >
                    {emoji}
                  </button>
                ))}
              </div>

              {canBet && (
                <div className="flex flex-wrap items-center gap-1.5 bg-black/40 border border-amber-300/30 rounded-xl px-3 py-1.5">
                  <span className="text-[11px] font-bold text-amber-200">勝敗予想(+1ドロー):</span>
                  {([
                    { pick: 'attacker', label: `${pendingAttacker?.name ?? '攻撃'}勝` },
                    { pick: 'defender', label: `${pendingDefender?.name ?? '防御'}勝` },
                    { pick: 'draw', label: '引分' },
                  ] as const).map(opt => (
                    <button
                      key={opt.pick}
                      onClick={() => {
                        soundManager.playSelect();
                        onPlaceBet(opt.pick);
                      }}
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-lg border ${
                        myBet === opt.pick
                          ? 'bg-amber-400 text-stone-950 border-amber-200'
                          : 'bg-stone-900 text-stone-300 border-stone-700 hover:border-amber-400/60'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : gameState.phase === 'steal_part' ? (
          <div className="text-center py-3 space-y-3">
            {isMySteal ? (
              <>
                <div className="font-display text-xl font-extrabold text-amber-200">
                  勝利報酬 — 相手のパーツを1枚奪取せよ！
                </div>
                <div className="flex justify-center">
                  <label className="inline-flex items-center gap-2 text-xs bg-amber-950/60 border border-amber-400/50 px-3.5 py-1.5 rounded-full cursor-pointer">
                    <input
                      type="checkbox"
                      checked={equipOnSteal}
                      onChange={e => setEquipOnSteal(e.target.checked)}
                    />
                    <span className="font-bold text-amber-200">
                      現地調達モード（奪ったパーツを今のキメラに即上書き合体）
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
              <div className="text-sm text-amber-200 font-bold py-6">
                {pendingAttacker?.name} が奪うパーツを選んでいます…
              </div>
            )}
          </div>
        ) : (
          /* player_action / simultaneous_pick：合体スロット＆召喚コントロール */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
            {/* 左7列：合体スロット または 完成プレビュー */}
            <div className="lg:col-span-7">
              {previewChimera && !effectiveExchangeMode && !effectiveTributeMode ? (
                <ChimeraDisplay
                  chimera={previewChimera}
                  label="錬成プレビュー"
                  highlight
                  animateAssembly
                  lightMode={lightMode}
                  showExportActions
                />
              ) : (
                <div className="rounded-2xl border border-amber-300/25 bg-black/30 p-4 sm:p-5">
                  <div className="flex items-center justify-between mb-3">
                    <span className="font-display text-sm sm:text-base font-bold text-amber-200">
                      {isSimultaneousPick
                        ? mySimultaneousDone
                          ? '提出完了 — 他プレイヤー待ち'
                          : `同時バトル出撃セット (${gameState.simultaneousSubmittedIds?.length ?? 0}/${gameState.players.length}人完了)`
                        : isMyTurn
                        ? 'あなたのターン — 3部位をセットして偉人を召喚'
                        : `${turnPlayer?.name ?? '相手'} のアクション待ち（事前予約も可能）`}
                    </span>
                    {canBuildChimera && !isSpectator && !mySimultaneousDone && !effectiveExchangeMode && !effectiveTributeMode && (
                      <button
                        type="button"
                        onClick={handleAutoPickStrongest}
                        className="inline-flex items-center gap-1 text-[11px] font-bold bg-amber-950/70 hover:bg-amber-900 border border-amber-400/50 text-amber-200 px-2.5 py-1 rounded-lg"
                      >
                        <Sparkles className="w-3.5 h-3.5" /> おまかせ編成
                      </button>
                    )}
                  </div>

                  {/* 視覚的な合体空きスロット4枠 */}
                  {!isSpectator && (
                    <div className="grid grid-cols-4 gap-2">
                      {([
                        { label: '右腕', card: activeRight, color: 'border-sky-400/45 text-sky-300' },
                        { label: '胴体', card: activeBody, color: 'border-amber-400/55 text-amber-200' },
                        { label: '左腕', card: activeLeft, color: 'border-emerald-400/45 text-emerald-300' },
                        { label: '装備(任意)', card: activeEquip, color: 'border-rose-400/40 text-rose-300' },
                      ] as const).map(slot => (
                        <button
                          type="button"
                          key={slot.label}
                          onClick={() => {
                            if (slot.card) handleCardClick(slot.card);
                          }}
                          className={`rounded-xl border-2 border-dashed p-2 min-h-[5.5rem] flex flex-col items-center justify-center text-center transition-colors ${
                            slot.card
                              ? `${slot.color} bg-stone-900/90 border-solid`
                              : 'border-stone-700 bg-black/25 text-stone-500'
                          }`}
                        >
                          <span className="text-[10px] font-bold opacity-80">{slot.label}</span>
                          {slot.card ? (
                            <>
                              <span className="font-display text-xs font-bold text-white mt-1 line-clamp-1">
                                {slot.card.partName}
                              </span>
                              <span className="text-[10px] text-stone-300 mt-0.5">
                                {slot.card.might}/{slot.card.wisdom}
                              </span>
                            </>
                          ) : (
                            <span className="text-[10px] mt-1">未選択</span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}

                  {!canBuildChimera && isMyTurn && (
                    <div className="mt-3 text-xs text-amber-200 bg-amber-950/60 border border-amber-400/40 rounded-lg px-3 py-2 text-center font-bold">
                      手札に3部位が揃っていません。右の「手札交換（1枚残し）」で引き直してください。
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 右5列：アクションコマンドパネル */}
            <div className="lg:col-span-5 flex flex-col gap-2.5">
              {!isSpectator && (isMyTurn || (isSimultaneousPick && !mySimultaneousDone)) && (
                <>
                  {/* 召喚セリフ & 覆面ブラフ */}
                  {previewChimera && !effectiveExchangeMode && !effectiveTributeMode && (
                    <div className="bg-black/35 border border-amber-200/20 rounded-xl p-3 space-y-2">
                      <input
                        value={shoutText}
                        onChange={e => setShoutText(e.target.value)}
                        maxLength={24}
                        placeholder="召喚セリフを添える（任意）"
                        className="w-full bg-stone-900/90 border border-stone-700 focus:border-amber-400 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none"
                      />
                      {!isSimultaneousPick && (
                        <label className="inline-flex items-center gap-2 text-xs cursor-pointer text-amber-100">
                          <input
                            type="checkbox"
                            checked={isBluff}
                            onChange={e => setIsBluff(e.target.checked)}
                          />
                          <EyeOff className="w-3.5 h-3.5 text-amber-300" />
                          <span className="font-bold">覆面ブラフ召喚（胴体・装備を隠す）</span>
                        </label>
                      )}
                    </div>
                  )}

                  {/* メイン召喚ボタン */}
                  {isMyTurn && !effectiveExchangeMode && !effectiveTributeMode && (
                    <button
                      onClick={handleSummonClick}
                      disabled={!previewChimera || !effectiveTargetId || isChanting}
                      className="btn-gold w-full py-3.5 px-5 rounded-xl font-black text-base flex items-center justify-center gap-2"
                    >
                      <Swords className="w-5 h-5" />
                      {isChanting
                        ? '召喚詠唱中…'
                        : previewChimera
                        ? `「${opponents.find(o => o.id === effectiveTargetId)?.name ?? '相手'}」に召喚して攻撃！`
                        : '3部位を選んで召喚'}
                    </button>
                  )}

                  {isSimultaneousPick && !mySimultaneousDone && !effectiveExchangeMode && (
                    <button
                      onClick={handleSimultaneousSubmit}
                      disabled={!previewChimera || isChanting}
                      className="btn-gold w-full py-3.5 px-5 rounded-xl font-black text-base flex items-center justify-center gap-2"
                    >
                      <Swords className="w-5 h-5" />
                      {isChanting ? '召喚詠唱中…' : 'この偉人で一斉出撃！'}
                    </button>
                  )}

                  {/* サブアクション：手札交換・聖杯書き換え */}
                  {!effectiveExchangeMode && !effectiveTributeMode ? (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        onClick={() => {
                          soundManager.playSelect();
                          setExchangeMode(true);
                          setTributeMode(false);
                          setKeepCard(null);
                        }}
                        className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold border transition-colors ${
                          !canBuildChimera
                            ? 'bg-amber-400 text-stone-950 border-amber-200 animate-pulse'
                            : 'bg-stone-900/90 hover:bg-stone-800 text-stone-200 border-stone-700'
                        }`}
                      >
                        <RefreshCw className="w-3.5 h-3.5" /> 手札交換
                      </button>

                      {isMyTurn && !me?.tributeUsed && gameState.myHand.length > 0 && (
                        <button
                          onClick={() => {
                            soundManager.playSelect();
                            setTributeMode(true);
                            setExchangeMode(false);
                            setKeepCard(null);
                          }}
                          className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold bg-rose-950/70 hover:bg-rose-900 text-rose-100 border border-rose-500/40 transition-colors"
                        >
                          <Wine className="w-3.5 h-3.5" /> 聖杯書き換え(残1)
                        </button>
                      )}
                    </div>
                  ) : effectiveExchangeMode ? (
                    <div className="bg-sky-950/50 border border-sky-400/45 rounded-xl p-3 space-y-2">
                      <p className="text-xs text-sky-100 font-bold">
                        手札に残す1枚を下から選んで確定してください（残りは7枚まで引き直し）。
                      </p>
                      <div className="flex gap-2">
                        <button
                          onClick={handleConfirmExchange}
                          disabled={gameState.myHand.length > 0 && !activeKeepCard}
                          className="flex-1 bg-emerald-600 disabled:bg-stone-800 disabled:text-stone-500 hover:bg-emerald-500 text-white text-xs font-bold py-2 px-3 rounded-lg"
                        >
                          {gameState.myHand.length === 0
                            ? '7枚引き直す'
                            : activeKeepCard
                            ? `「${activeKeepCard.partName}」を残して交換確定`
                            : '残す1枚を選択'}
                        </button>
                        <button
                          onClick={() => { setExchangeMode(false); setKeepCard(null); }}
                          className="bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-bold py-2 px-3 rounded-lg"
                        >
                          取消
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-rose-950/50 border border-rose-400/45 rounded-xl p-3 space-y-2">
                      <p className="text-xs text-rose-100 font-bold">
                        聖杯に捧げる生贄カードを1枚選んでください（1試合1回、聖杯ルールを変更）。
                      </p>
                      <div className="flex gap-2">
                        <button
                          onClick={handleConfirmTribute}
                          disabled={!activeKeepCard}
                          className="flex-1 bg-rose-600 disabled:bg-stone-800 disabled:text-stone-500 hover:bg-rose-500 text-white text-xs font-bold py-2 px-3 rounded-lg"
                        >
                          {activeKeepCard ? `「${activeKeepCard.partName}」を捧げて聖杯変更` : '生贄1枚を選択'}
                        </button>
                        <button
                          onClick={() => { setTributeMode(false); setKeepCard(null); }}
                          className="bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-bold py-2 px-3 rounded-lg"
                        >
                          取消
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}

              {/* 相手ターン中の予約操作 */}
              {!isMyTurn && !isMyIntercept && !isSimultaneousPick && !isSpectator && gameState.phase !== 'game_over' && (
                <div className="bg-black/35 border border-amber-200/20 rounded-xl p-3 space-y-2">
                  <div className="text-xs font-bold text-amber-200">待ち時間の事前予約（ラグ対策）</div>
                  {previewChimera ? (
                    <div className="flex flex-col gap-1.5">
                      <button
                        onClick={() => handleSavePreset('intercept')}
                        className="w-full bg-sky-900/80 hover:bg-sky-800 border border-sky-400/40 text-sky-100 text-xs font-bold py-2 rounded-lg"
                      >
                        自動迎え撃ち予約にセット
                      </button>
                      <button
                        onClick={() => handleSavePreset('nextTurn')}
                        className="w-full bg-amber-900/70 hover:bg-amber-800 border border-amber-400/40 text-amber-100 text-xs font-bold py-2 rounded-lg"
                      >
                        次の自ターン即召喚に予約
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-stone-400">
                      手札から3部位を選ぶと、自動迎撃や次ターン即召喚を予約できます。
                    </p>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    {me?.hasInterceptPreset && (
                      <button
                        onClick={() => onSetInterceptPreset(null)}
                        className="text-[11px] bg-sky-950 text-sky-200 px-2 py-0.5 rounded border border-sky-400/50"
                      >
                        自動迎撃予約中（解除）
                      </button>
                    )}
                    {me?.hasNextTurnQueue && (
                      <button
                        onClick={() => onSetNextTurnQueue(null)}
                        className="text-[11px] bg-amber-950 text-amber-200 px-2 py-0.5 rounded border border-amber-400/50"
                      >
                        次ターン予約中（解除）
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* 4. 下部：プレイヤー手札ドック（1段スリム＋部位フィルタタブ） */}
      {!isSpectator && (
        <section className="brass-panel rounded-2xl p-3">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2">
              <PlayerAvatar name={me?.name ?? 'あなた'} avatarUrl={me?.avatarUrl} size="md" />
              <span className="font-display font-bold text-sm sm:text-base text-amber-100">
                {me?.name ?? 'あなた'} の手札
              </span>
              <span className="text-xs text-stone-400">({gameState.myHand.length}枚)</span>
              <span className="inline-flex items-center gap-1 text-xs bg-amber-950/70 border border-amber-400/40 text-amber-200 px-2 py-0.5 rounded-full font-bold">
                <Crown className="w-3 h-3 text-amber-300" />
                {me?.hallOfFame.length ?? 0}/{gameState.winTargetCount}
              </span>
              {(me?.timeBankMs ?? 0) > 0 && (
                <span className="text-[10px] bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 px-2 py-0.5 rounded-full font-bold">
                  貯金 +{Math.round((me?.timeBankMs ?? 0) / 1000)}s
                </span>
              )}
            </div>

            {/* 部位フィルタタブ */}
            <div className="flex flex-wrap items-center gap-1">
              {([
                { id: 'all', label: `すべて(${gameState.myHand.length})` },
                { id: 'right_arm', label: `右腕(${rightArms.length})` },
                { id: 'body', label: `胴体(${bodies.length})` },
                { id: 'left_arm', label: `左腕(${leftArms.length})` },
                { id: 'equipment', label: `装備(${equipments.length})` },
              ] as const).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setHandFilter(tab.id)}
                  className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border transition-colors ${
                    handFilter === tab.id
                      ? 'bg-amber-400 text-stone-950 border-amber-200'
                      : 'bg-stone-900/80 text-stone-300 border-stone-700 hover:border-amber-400/50'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {visibleHandCards.length === 0 ? (
            <div className="py-8 text-center text-xs text-stone-500">
              この部位のカードは手札にありません
            </div>
          ) : (
            <div className="flex gap-2.5 overflow-x-auto pt-3 pb-2 px-1">
              {visibleHandCards.map(card => (
                <PartCardView
                  key={card.id}
                  card={card}
                  selected={isCardSelected(card)}
                  dimmed={isCardDimmed(card)}
                  lightMode={lightMode}
                  onClick={() => handleCardClick(card)}
                />
              ))}
            </div>
          )}
        </section>
      )}

      {/* 自分の殿堂入りギャラリー */}
      {me && me.hallOfFame.length > 0 && (
        <section className="brass-panel rounded-2xl p-3">
          <div className="font-display text-amber-200 font-bold text-sm mb-2 flex items-center gap-1.5">
            <Crown className="w-4 h-4 text-amber-300" />
            あなたの殿堂入り偉人 ({me.hallOfFame.length} / {gameState.winTargetCount}体)
          </div>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {me.hallOfFame.map((c, i) => (
              <div key={`${c.name}-${i}`} className="w-64 flex-shrink-0">
                <ChimeraDisplay chimera={c} compact lightMode={lightMode} />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

export default GameBoard;
