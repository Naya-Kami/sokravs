import React, { useState, useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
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
  if (!avatarUrl) return null;
  const cls = size === 'md' ? 'w-7 h-7' : 'w-5 h-5';
  return (
    <img
      src={avatarUrl}
      alt={name}
      className={`${cls} rounded-full object-cover border border-gray-500 flex-shrink-0`}
    />
  );
};

const qualityDot: Record<ConnectionQuality, { icon: string; label: string }> = {
  good: { icon: '🟢', label: '快適' },
  fair: { icon: '🟡', label: 'やや遅延' },
  poor: { icon: '🔴', label: '不安定' },
  offline: { icon: '⚫', label: '切断' },
};

const MODE_BADGE: Record<string, string> = {
  standard: '⚔️ スタンダード',
  chaos: '🔥 カオスDX',
  simultaneous: '⚡ 同時スピード',
};

const REACTION_EMOJIS: ReactionEmoji[] = ['👏', '🔥', '😂', '😱', '👑'];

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
  const [exchangeMode, setExchangeMode] = useState(false);
  const [tributeMode, setTributeMode] = useState(false);
  const [keepCard, setKeepCard] = useState<PartCard | null>(null);
  const [isBluff, setIsBluff] = useState(false);
  const [shoutText, setShoutText] = useState('');
  const [equipOnSteal, setEquipOnSteal] = useState(false);
  const [chantVersion, setChantVersion] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [showRules, setShowRules] = useState(false);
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

  // サーバー時刻オフセット込みの正確なカウントダウン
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

  const resetSelection = () => {
    setSelectedRight(null);
    setSelectedBody(null);
    setSelectedLeft(null);
    setSelectedEquip(null);
    setIsBluff(false);
    setShoutText('');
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

  const renderHandSection = (
    title: string,
    cards: PartCard[],
    selected: PartCard | null,
    onSelect: (card: PartCard | null) => void,
    optional?: boolean
  ) => (
    <div className="mb-3">
      <div className="text-gray-400 text-xs mb-1 font-bold flex items-center gap-2">
        <span>{title}</span>
        {optional && <span className="text-purple-400 font-normal">（任意）</span>}
        {cards.length === 0 && <span className="text-gray-600 font-normal">なし</span>}
      </div>
      {cards.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1.5 pt-1">
          {cards.map(c => {
            const isSelected = (effectiveExchangeMode || effectiveTributeMode)
              ? activeKeepCard?.id === c.id
              : selected?.id === c.id;
            const isDimmed = (effectiveExchangeMode || effectiveTributeMode)
              ? activeKeepCard !== null && activeKeepCard.id !== c.id
              : selected !== null && selected.id !== c.id;
            return (
              <PartCardView
                key={c.id}
                card={c}
                selected={isSelected}
                dimmed={isDimmed}
                lightMode={lightMode}
                onClick={() => {
                  if (effectiveExchangeMode || effectiveTributeMode) {
                    soundManager.playSelect();
                    setKeepCard(prev => (prev?.id === c.id ? null : c));
                  } else if (canSelectParts) {
                    soundManager.playSelect();
                    onSelect(selected?.id === c.id ? null : c);
                  }
                }}
              />
            );
          })}
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-gray-950 text-white flex flex-col p-2 sm:p-4 gap-3 max-w-6xl mx-auto relative">

      {/* フローティングスタンプリアクション */}
      <div className="fixed top-16 right-4 z-40 pointer-events-none flex flex-col items-end gap-1.5">
        <AnimatePresence>
          {floatingReactions.map(r => (
            <motion.div
              key={r.id}
              initial={{ opacity: 0, y: 16, scale: 0.8 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -24, scale: 0.9 }}
              className="bg-gray-900/90 border border-yellow-500/60 rounded-full px-3 py-1 text-sm font-bold shadow-lg flex items-center gap-1.5"
            >
              <span className="text-lg">{r.emoji}</span>
              <span className="text-xs text-gray-200">{r.senderName}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* 召喚口上カットイン演出 */}
      <AnimatePresence>
        {summonBanner && (
          <motion.div
            key={summonBanner.key}
            initial={lightMode ? false : { opacity: 0, y: -48, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -32, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 320, damping: 24 }}
            onClick={onDismissSummonBanner}
            className="fixed top-4 left-1/2 -translate-x-1/2 z-40 w-[92vw] max-w-xl cursor-pointer"
          >
            <div className="bg-gradient-to-r from-amber-950/95 via-gray-900/95 to-red-950/95 border-2 border-yellow-400 rounded-2xl px-5 py-3.5 shadow-2xl shadow-yellow-500/20 text-center backdrop-blur-sm">
              <div className="text-[11px] font-black tracking-widest text-yellow-400 uppercase">
                ⚡ 偉人召喚！ — {summonBanner.attackerName}
              </div>
              <div className="text-xl sm:text-2xl font-black text-white mt-0.5 tracking-wide">
                {summonBanner.chimera.name}
              </div>
              {summonBanner.chimera.ultimateName && (
                <div className="text-xs font-bold text-orange-300 mt-0.5">
                  奥義「{summonBanner.chimera.ultimateName}」
                </div>
              )}
              <div className="text-xs sm:text-sm text-amber-200 mt-1 italic leading-relaxed">
                「{summonBanner.chimera.description}」
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 殿堂入り祝福バナー演出 */}
      <AnimatePresence>
        {hallOfFameBanner && (
          <motion.div
            key={hallOfFameBanner.key}
            initial={lightMode ? false : { opacity: 0, scale: 0.85, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.9, y: -20 }}
            transition={{ type: 'spring', stiffness: 300, damping: 22 }}
            onClick={onDismissHallOfFameBanner}
            className="fixed top-6 left-1/2 -translate-x-1/2 z-40 w-[92vw] max-w-lg cursor-pointer"
          >
            <div className="bg-gradient-to-r from-purple-950/95 via-amber-950/95 to-purple-950/95 border-2 border-amber-300 rounded-2xl px-5 py-3 shadow-2xl shadow-amber-400/25 text-center">
              <div className="text-xs font-black text-amber-300 tracking-wider">
                🏛 殿堂入り達成！ 聖杯獲得！
              </div>
              <div className="text-base sm:text-lg font-black text-white mt-0.5">
                {hallOfFameBanner.playerName} の「{hallOfFameBanner.chimeraName}」
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* バトル結果履歴モーダル */}
      <BattleHistoryModal
        open={showBattleHistory}
        history={battleHistory}
        onClose={onCloseBattleHistory}
      />

      {/* ルール・効果ガイドモーダル */}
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
              className="bg-gray-900 border-2 border-blue-500 rounded-2xl p-5 max-w-lg w-full max-h-[85vh] overflow-y-auto shadow-2xl"
            >
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-lg font-black text-blue-400">📖 遊び方・ネット対戦ルール</h3>
                <button
                  onClick={() => setShowRules(false)}
                  className="text-xs bg-gray-800 hover:bg-gray-700 px-2.5 py-1 rounded text-gray-300"
                >
                  閉じる
                </button>
              </div>
              <div className="text-xs text-gray-300 space-y-2.5 leading-relaxed">
                <div>
                  <div className="font-bold text-yellow-300 mb-0.5">🏆 勝利条件</div>
                  <p>2人対戦時は先に3体、3〜4人対戦時は先に2体の偉人を「殿堂入り」させたプレイヤーの優勝です。</p>
                </div>
                <div>
                  <div className="font-bold text-yellow-300 mb-0.5">⚡ 新機能＆心理戦</div>
                  <ul className="list-disc pl-4 mt-1 space-y-0.5">
                    <li><b>覆面ブラフ召喚</b>：胴体・装備を「？？？」で隠して攻撃/迎撃できます。</li>
                    <li><b>聖杯への貢ぎ物</b>：1試合1回、手札1枚を生贄にして聖杯ルールを書き換えられます。</li>
                    <li><b>現地調達</b>：バトル勝利時に奪ったパーツを即座に自分のキメラへ合体できます。</li>
                    <li><b>カオスDXモード</b>：歴史コンボ・完全復活+400・因縁ボーナス・3ターン聖杯変異・手札熟成(+100)が発動！</li>
                  </ul>
                </div>
                <div>
                  <div className="font-bold text-yellow-300 mb-0.5">🛡️ ラグ・回線落ち対策</div>
                  <ul className="list-disc pl-4 mt-1 space-y-0.5">
                    <li><b>九死に一生保険（1試合1回）</b>：迎撃時間切れでも自動最強防衛で不戦敗を防ぎます。</li>
                    <li><b>思考貯金（フィッシャー加算）</b>：素早く操作すると持ち時間が最大+30秒貯金されます。</li>
                    <li><b>事前予約＆勝敗予想</b>：待ち時間中に自動迎撃を予約したり、他人のバトル結果を予想して+1ドローを狙えます！</li>
                  </ul>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ゲーム終了オーバーレイ（MVP 3冠表彰＋再戦投票） */}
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
              className="bg-gray-900 border-4 border-yellow-500 rounded-2xl p-6 max-w-lg w-full max-h-[92vh] overflow-y-auto text-center shadow-2xl"
            >
              <div className="text-5xl mb-2">{gameState.isDraw ? '🤝' : '🏆'}</div>
              <div className="text-2xl sm:text-3xl font-black text-yellow-400 mb-1">
                {gameState.isDraw ? `引き分け（${gameState.winner}）` : `${gameState.winner} の優勝！`}
              </div>
              <p className="text-gray-300 text-xs mb-3">
                {isSpectator
                  ? '観戦お疲れ様でした！'
                  : '接続中の人間プレイヤー全員が再戦に同意すると次の試合が始まります。'}
              </p>

              {/* MVP 3冠表彰 */}
              {gameState.mvpAwards && (gameState.mvpAwards.strongest || gameState.mvpAwards.mostLiked || gameState.mvpAwards.mostSteals) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-3 text-left">
                  {gameState.mvpAwards.strongest && (
                    <div className="bg-amber-950/60 border border-amber-500/50 rounded-lg p-2">
                      <div className="text-[10px] font-bold text-amber-300">👑 最強キメラ賞</div>
                      <div className="text-xs font-black text-white truncate">{gameState.mvpAwards.strongest.chimeraName}</div>
                      <div className="text-[10px] text-gray-300">{gameState.mvpAwards.strongest.playerName} (合計{gameState.mvpAwards.strongest.total})</div>
                    </div>
                  )}
                  {gameState.mvpAwards.mostLiked && (
                    <div className="bg-pink-950/60 border border-pink-500/50 rounded-lg p-2">
                      <div className="text-[10px] font-bold text-pink-300">😂 人気ベスト賞</div>
                      <div className="text-xs font-black text-white truncate">{gameState.mvpAwards.mostLiked.chimeraName}</div>
                      <div className="text-[10px] text-gray-300">{gameState.mvpAwards.mostLiked.playerName} (👏{gameState.mvpAwards.mostLiked.likes})</div>
                    </div>
                  )}
                  {gameState.mvpAwards.mostSteals && (
                    <div className="bg-sky-950/60 border border-sky-500/50 rounded-lg p-2">
                      <div className="text-[10px] font-bold text-sky-300">🗡️ 最多撃破賞</div>
                      <div className="text-xs font-black text-white truncate">{gameState.mvpAwards.mostSteals.playerName}</div>
                      <div className="text-[10px] text-gray-300">奪取 {gameState.mvpAwards.mostSteals.count}回</div>
                    </div>
                  )}
                </div>
              )}

              <div className="bg-gray-800 rounded-xl p-3 mb-4 text-left max-h-48 overflow-y-auto">
                <div className="flex items-center justify-between text-xs text-gray-400 font-bold mb-2">
                  <span>最終スコア・再戦状況</span>
                  <span className="text-yellow-300">
                    再戦同意: {connectedRematchCount} / {connectedHumans.length}人
                  </span>
                </div>
                {gameState.players.map(p => {
                  const voted = rematchVoters.has(p.id);
                  return (
                    <div key={p.id} className="flex items-center justify-between text-sm py-1.5 border-b border-gray-700 last:border-0 gap-2">
                      <span className="font-bold flex items-center gap-1.5 min-w-0">
                        <PlayerAvatar name={p.name} avatarUrl={p.avatarUrl} />
                        <span className="truncate">{p.name}</span>
                        {!p.connected && <span className="text-[10px] text-red-400">(切断中)</span>}
                      </span>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className="text-yellow-300 text-xs font-bold">殿堂 {p.hallOfFame.length}体</span>
                        {p.isBot ? (
                          <span className="text-[10px] bg-indigo-900/70 text-indigo-200 px-2 py-0.5 rounded">CPU</span>
                        ) : p.connected ? (
                          <span className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                            voted ? 'bg-green-900/70 text-green-300' : 'bg-gray-700 text-gray-400'
                          }`}>
                            {voted ? '✅ 再戦希望' : '⏳ 待機中'}
                          </span>
                        ) : (
                          <span className="text-[11px] bg-red-950/70 text-red-300 px-2 py-0.5 rounded">
                            除外対象
                          </span>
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
                      className="w-full bg-yellow-500 disabled:bg-gray-700 disabled:text-gray-400 hover:bg-yellow-400 text-black font-black py-3 rounded-xl text-lg transition-colors"
                    >
                      {canVoteRematch ? '🔁 もう一度遊ぶ（再戦投票）' : '接続中プレイヤーが2人以上必要です'}
                    </button>
                  ) : (
                    <button
                      onClick={onCancelRestart}
                      className="w-full bg-emerald-700 hover:bg-emerald-600 text-white font-black py-3 rounded-xl text-base transition-colors"
                    >
                      ✅ 再戦希望済（押して取消）
                    </button>
                  )
                )}
                {battleHistory.length > 0 && (
                  <button
                    onClick={onOpenBattleHistory}
                    className="w-full bg-gray-800 hover:bg-gray-700 text-yellow-300 font-bold py-2 rounded-xl text-sm border border-yellow-700/50"
                  >
                    📋 バトル結果履歴 ({battleHistory.length}件)
                  </button>
                )}
                <button
                  onClick={onLeaveRoom}
                  className="w-full bg-gray-800 hover:bg-gray-700 text-gray-300 font-bold py-2.5 rounded-xl text-sm border border-gray-700"
                >
                  トップ画面に戻る
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 上段: 聖杯情報 + 設定 + バトルログ */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
        <div className="md:col-span-5 bg-gray-800 rounded-xl p-3 border-2 border-yellow-600 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-yellow-400 font-bold mb-1">
              <div className="flex items-center gap-1.5">
                <span>⚱️ 現在の聖杯</span>
                {gameState.mode && (
                  <span className="bg-indigo-900/70 text-indigo-200 px-1.5 py-0.5 rounded text-[10px]">
                    {MODE_BADGE[gameState.mode] ?? gameState.mode}
                  </span>
                )}
                {isSpectator && (
                  <>
                    <span className="bg-cyan-900/80 text-cyan-200 px-1.5 py-0.5 rounded text-[10px]">
                      👁️ 観戦中
                    </span>
                    <button
                      onClick={onLeaveRoom}
                      className="bg-red-900/80 hover:bg-red-800 text-red-100 px-1.5 py-0.5 rounded text-[10px] font-bold"
                    >
                      🚪 退室
                    </button>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <span className="bg-yellow-900/60 px-1.5 py-0.5 rounded text-yellow-200 text-[10px]">
                  優勝:{gameState.winTargetCount}体
                </span>
                <button
                  onClick={onOpenBattleHistory}
                  className="bg-gray-700 hover:bg-gray-600 text-yellow-200 px-1.5 py-0.5 rounded text-[11px]"
                >
                  📋{battleHistory.length > 0 ? battleHistory.length : ''}
                </button>
                <button
                  onClick={onOpenEncyclopedia}
                  className="bg-gray-700 hover:bg-gray-600 text-purple-200 px-1.5 py-0.5 rounded text-[11px]"
                  title="キメラ図鑑・戦績"
                >
                  📖図鑑
                </button>
                <button
                  onClick={() => setShowRules(true)}
                  className="bg-gray-700 hover:bg-gray-600 text-gray-200 px-1.5 py-0.5 rounded text-[11px]"
                >
                  ❓
                </button>
                <button
                  onClick={onToggleSeMute}
                  className={`px-1.5 py-0.5 rounded text-[11px] ${seMuted ? 'bg-gray-700 text-gray-400' : 'bg-emerald-900/70 text-emerald-200'}`}
                  title="効果音切替"
                >
                  {seMuted ? '🔇' : '🔊'}
                </button>
                <button
                  onClick={onToggleBgm}
                  className={`px-1.5 py-0.5 rounded text-[11px] ${bgmEnabled ? 'bg-indigo-800 text-indigo-100' : 'bg-gray-700 text-gray-400'}`}
                  title="BGM切替"
                >
                  🎵
                </button>
                {typeof window !== 'undefined' && 'speechSynthesis' in window && (
                  <button
                    onClick={onToggleTts}
                    className={`px-1.5 py-0.5 rounded text-[11px] ${ttsEnabled ? 'bg-amber-800 text-amber-100' : 'bg-gray-700 text-gray-400'}`}
                    title="召喚口上読み上げ"
                  >
                    🗣️
                  </button>
                )}
                <button
                  onClick={onToggleLightMode}
                  className={`px-1.5 py-0.5 rounded text-[11px] ${lightMode ? 'bg-cyan-800 text-cyan-100' : 'bg-gray-700 text-gray-400'}`}
                  title="低帯域・軽量モード"
                >
                  ⚡軽量
                </button>
              </div>
            </div>
            {gameState.currentGrail ? (
              <>
                <div className="text-lg font-black text-white">{gameState.currentGrail.name}</div>
                <div className="text-yellow-200 text-xs mt-0.5 font-medium">
                  {gameState.currentGrail.description}
                </div>
              </>
            ) : (
              <div className="text-gray-500 text-sm">聖杯なし</div>
            )}
          </div>
          <div className="flex flex-wrap gap-2.5 text-gray-400 text-xs mt-2 pt-2 border-t border-gray-700">
            <span>Turn <b className="text-white">{gameState.turnNumber ?? 1}</b></span>
            <span>聖杯:<b className="text-white">{gameState.grailDeckCount}</b></span>
            <span>山札:<b className="text-white">{gameState.deckCount}</b></span>
            <span>捨札:<b className="text-white">{gameState.discardPileCount}</b></span>
            {(gameState.spectators?.length ?? 0) > 0 && (
              <span className="text-cyan-300">👁️ {gameState.spectators!.length}</span>
            )}
          </div>
        </div>

        <div className="md:col-span-7 bg-gray-900 rounded-xl p-3 border border-gray-700 max-h-36 overflow-y-auto">
          <div className="flex items-center justify-between mb-1">
            <span className="text-gray-400 text-xs font-bold">📜 バトルログ</span>
            {gameState.activeEvent && (
              <span className="text-[11px] font-black bg-amber-900/70 border border-amber-500 text-amber-200 px-2 py-0.5 rounded">
                {gameState.activeEvent}
              </span>
            )}
          </div>
          {gameState.battleLog.slice().reverse().map((log, i) => (
            <div key={i} className="text-xs text-gray-300 border-b border-gray-800/80 py-1">
              {log}
            </div>
          ))}
        </div>
      </div>

      {/* 他プレイヤー一覧 */}
      <div className={`grid grid-cols-1 gap-2 ${opponents.length >= 4 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'}`}>
        {opponents.map(op => {
          const isTurn = gameState.turnPlayerId === op.id;
          const isDefending = gameState.phase === 'intercept_wait' && gameState.pendingDefenderId === op.id;
          const isBeaten = gameState.defeatedPlayerIds.includes(op.id);
          const q = qualityDot[op.connectionQuality ?? (op.connected ? 'good' : 'offline')];
          return (
            <div
              key={op.id}
              className={`bg-gray-800 rounded-xl p-2.5 border-2 transition-colors ${
                isDefending
                  ? 'border-red-500 bg-red-950/20'
                  : isTurn
                  ? 'border-green-500'
                  : 'border-gray-700'
              }`}
            >
              <div className="flex items-center justify-between mb-1 gap-1">
                <span className="font-bold text-sm flex items-center gap-1 min-w-0">
                  {isTurn && <span className="text-green-400">▶</span>}
                  <span title={`通信: ${q.label}${op.pingMs ? ` (${op.pingMs}ms)` : ''}`}>{q.icon}</span>
                  <PlayerAvatar name={op.name} avatarUrl={op.avatarUrl} />
                  <span className="truncate">{op.name}</span>
                </span>
                <div className="flex gap-1 flex-shrink-0">
                  {op.insuranceAvailable && <span className="text-[10px]" title="自動防衛保険あり">🛟</span>}
                  {isDefending && <span className="text-[10px] bg-red-600 px-1.5 py-0.5 rounded font-bold">迎撃中</span>}
                  {isBeaten && <span className="text-[10px] bg-gray-600 px-1.5 py-0.5 rounded">撃破済</span>}
                </div>
              </div>
              <div className="flex justify-between text-xs text-gray-300">
                <span>手札: <b>{op.handCount}</b>枚</span>
                <span className="text-yellow-300">🏆 殿堂: <b>{op.hallOfFame.length}</b> / {gameState.winTargetCount}</span>
              </div>
              {op.hallOfFame.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {op.hallOfFame.map((c, idx) => (
                    <span key={idx} className="text-[10px] bg-purple-900/60 border border-purple-700 text-purple-200 px-1.5 py-0.5 rounded">
                      {c.name}
                    </span>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 中央状況・バトルフィールド */}
      <div className="bg-gray-900/90 rounded-xl p-3 border-2 border-gray-700">
        {gameState.phase === 'simultaneous_pick' && (
          <div className="text-center py-2 space-y-2">
            <div className="flex items-center justify-center gap-2">
              <span className="bg-indigo-600 text-white text-xs font-black px-3 py-1 rounded-full">
                ⚡ 全員同時バトル！（残り {remainingSec} 秒）
              </span>
              <span className="text-xs text-gray-300">
                セット完了: {gameState.simultaneousSubmittedIds?.length ?? 0} / {gameState.players.length}人
              </span>
            </div>
            {mySimultaneousDone ? (
              <div className="text-emerald-400 font-bold text-sm">
                ✅ 提出完了！他プレイヤーのセット完了を待っています...
              </div>
            ) : isSpectator ? (
              <div className="text-cyan-300 text-xs">👁️ 各プレイヤーがキメラを錬成中...</div>
            ) : (
              <div className="text-gray-300 text-xs">
                手札からキメラを組んで「一斉召喚」するか、「手札交換パス」を選んでください！
              </div>
            )}
          </div>
        )}

        {gameState.phase === 'player_action' && (
          <div className="text-center py-2">
            {isMyTurn ? (
              <div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <span className="text-green-400 font-black text-base sm:text-lg">
                    ⚡ あなたのターン！
                  </span>
                  {gameState.interceptDeadline && (
                    <span className={`text-xs font-black px-2.5 py-0.5 rounded-full ${
                      remainingSec <= 10 ? 'bg-red-600 text-white animate-pulse' : 'bg-gray-800 text-yellow-300 border border-yellow-600/50'
                    }`}>
                      ⏱️ 残り {remainingSec}秒
                    </span>
                  )}
                  {(me?.timeBankMs ?? 0) > 0 && (
                    <span className="text-[11px] bg-emerald-950 text-emerald-300 px-2 py-0.5 rounded border border-emerald-700">
                      貯金 +{Math.round((me?.timeBankMs ?? 0) / 1000)}秒
                    </span>
                  )}
                </div>
                {canBuildChimera ? (
                  <p className="text-gray-300 text-xs mt-1">
                    「右腕・胴体・左腕（＋装備）」を合成して攻撃するか、「手札交換」「聖杯書き換え」を選択してください。
                  </p>
                ) : (
                  <p className="text-amber-300 text-xs font-bold mt-1">
                    ⚠️ 召喚パーツが揃っていません。「🔄 手札交換（1枚残し）」を行ってください。
                  </p>
                )}
              </div>
            ) : (
              <div className="text-gray-300 font-bold text-sm py-2 flex flex-wrap items-center justify-center gap-2">
                <span>⏳ <span className="text-green-300">{turnPlayer?.name}</span> がアクションを選択中...</span>
                {gameState.interceptDeadline && (
                  <span className="text-xs bg-gray-800 text-gray-300 px-2 py-0.5 rounded-full">
                    残り {remainingSec}秒
                  </span>
                )}
                {me?.hasNextTurnQueue && (
                  <button
                    onClick={() => onSetNextTurnQueue(null)}
                    className="text-[11px] bg-amber-900/70 text-amber-200 px-2 py-0.5 rounded border border-amber-500"
                  >
                    ⏭️ 次ターン予約中（押して解除）
                  </button>
                )}
                {me?.hasInterceptPreset && (
                  <button
                    onClick={() => onSetInterceptPreset(null)}
                    className="text-[11px] bg-sky-900/70 text-sky-200 px-2 py-0.5 rounded border border-sky-500"
                  >
                    🛡️ 自動迎撃予約中（押して解除）
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {gameState.phase === 'intercept_wait' && gameState.pendingChimera && (
          <div className="flex flex-col items-center gap-3">
            <div className="text-center">
              <span className={`text-white text-xs font-black px-3 py-1 rounded-full ${
                remainingSec <= 10 ? 'bg-red-600 animate-pulse' : 'bg-red-700'
              }`}>
                ⚔️ バトル発生中！（残り {remainingSec} 秒）
              </span>
              <div className="text-sm font-bold mt-2">
                <span className="text-yellow-300">{pendingAttacker?.name}</span> が{' '}
                <span className="text-red-400">{pendingDefender?.name}</span> に攻撃を仕掛けた！
              </div>
            </div>

            <div className="w-full max-w-md">
              <ChimeraDisplay
                chimera={gameState.pendingChimera}
                label={`攻撃側: ${pendingAttacker?.name ?? ''}`}
                highlight
                animateAssembly
                lightMode={lightMode}
                showExportActions
              />
            </div>

            {/* スタンプ連打バー */}
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <span className="text-[11px] text-gray-400 mr-1">リアクション:</span>
              {REACTION_EMOJIS.map(emoji => (
                <button
                  key={emoji}
                  onClick={() => {
                    soundManager.playReaction();
                    onSendReaction(emoji, emoji === '👏' || emoji === '🔥');
                  }}
                  className="bg-gray-800 hover:bg-gray-700 border border-gray-600 rounded-full px-2.5 py-1 text-sm transition-transform active:scale-90"
                >
                  {emoji}
                </button>
              ))}
            </div>

            {/* 待機プレイヤー・観戦者の勝敗予想 */}
            {canBet && (
              <div className="bg-indigo-950/50 border border-indigo-600/60 rounded-xl px-4 py-2 text-center">
                <div className="text-xs font-bold text-indigo-200 mb-1.5">
                  🎯 勝敗予想ベット（的中すると次の自ターンに+1ドロー！）
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {([
                    { pick: 'attacker', label: `⚔️ ${pendingAttacker?.name ?? '攻撃側'} 勝ち` },
                    { pick: 'defender', label: `🛡️ ${pendingDefender?.name ?? '防御側'} 勝ち` },
                    { pick: 'draw', label: '🤝 引き分け' },
                  ] as const).map(opt => (
                    <button
                      key={opt.pick}
                      onClick={() => {
                        soundManager.playSelect();
                        onPlaceBet(opt.pick);
                      }}
                      className={`text-xs font-bold px-3 py-1 rounded-lg border transition-colors ${
                        myBet === opt.pick
                          ? 'bg-yellow-500 text-black border-yellow-300'
                          : 'bg-gray-800 text-gray-200 border-gray-600 hover:border-indigo-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {isMyIntercept ? (
              <div className="w-full max-w-md bg-red-950/50 border border-red-500 rounded-xl p-3 text-center">
                {canBuildChimera ? (
                  <p className="text-red-200 text-xs font-bold mb-2">
                    下の自分の手札から「右腕・胴体・左腕」を選んで迎え撃つか、降参してください。
                    {me?.insuranceAvailable && (
                      <span className="block text-[10px] text-emerald-300 mt-0.5">
                        🛟 九死に一生保険あり（1回だけ時間切れ時に自動防衛）
                      </span>
                    )}
                  </p>
                ) : (
                  <p className="text-yellow-300 text-xs font-bold mb-2">
                    ⚠️ 手札に「右腕・胴体・左腕」が揃っていないため召喚できません！
                  </p>
                )}
                <button
                  onClick={onForfeit}
                  className="bg-gray-700 hover:bg-gray-600 text-white text-xs font-bold py-2 px-4 rounded-lg border border-gray-500 transition-colors"
                >
                  🏳️ 迎え撃たない（不戦敗：手札1枚奪われる）
                </button>
              </div>
            ) : (
              <div className="text-xs text-gray-400">
                ⏳ {pendingDefender?.name} の迎え撃ちを待っています...
              </div>
            )}
          </div>
        )}

        {gameState.phase === 'steal_part' && (
          <div className="text-center py-2">
            {isMySteal ? (
              <div>
                <div className="text-yellow-400 font-black text-base mb-1">
                  🎁 バトル勝利！相手のパーツを1枚奪取しよう（残り {remainingSec} 秒）
                </div>
                <div className="flex items-center justify-center gap-2 mb-3">
                  <label className="inline-flex items-center gap-1.5 text-xs bg-amber-950/70 border border-amber-500/60 px-3 py-1 rounded-full cursor-pointer">
                    <input
                      type="checkbox"
                      checked={equipOnSteal}
                      onChange={e => setEquipOnSteal(e.target.checked)}
                    />
                    <span className="font-bold text-amber-200">
                      🔧 現地調達モード（奪ったパーツを今のキメラに即上書き合体！）
                    </span>
                  </label>
                </div>
                <div className="flex flex-wrap justify-center gap-3">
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
              </div>
            ) : (
              <div className="text-sm text-yellow-300 font-bold">
                🎁 {pendingAttacker?.name} が勝利報酬として奪うパーツを選んでいます...
              </div>
            )}
          </div>
        )}
      </div>

      {/* 合成プレビュー & 召喚/迎撃/予約アクション */}
      <AnimatePresence>
        {previewChimera && canSelectParts && !effectiveExchangeMode && !effectiveTributeMode && (
          <motion.div
            initial={lightMode ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.2 }}
            className="bg-gray-800 rounded-xl p-3 border-2 border-yellow-500"
          >
            <div className="text-center text-yellow-400 font-bold text-sm mb-2">
              ⚗️ 錬成プレビュー
            </div>
            <div className="max-w-md mx-auto">
              <ChimeraDisplay chimera={previewChimera} highlight animateAssembly lightMode={lightMode} showExportActions />
            </div>

            {/* 迎え撃ち勝敗シーソーメーター */}
            {interceptTendency && (
              <div className="max-w-md mx-auto mt-2 bg-gray-900 rounded-xl p-2 border border-gray-700">
                <div className="flex justify-between text-[11px] font-bold mb-1">
                  <span className="text-sky-300">あなた</span>
                  <span className={
                    interceptTendency.status === 'win' ? 'text-emerald-400' :
                    interceptTendency.status === 'lose' ? 'text-red-400' : 'text-amber-300'
                  }>
                    {interceptTendency.label}
                  </span>
                  <span className="text-yellow-300">攻撃側</span>
                </div>
                <div className="w-full h-2.5 bg-red-900/70 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-sky-400 transition-all duration-200"
                    style={{ width: `${interceptTendency.ratio}%` }}
                  />
                </div>
              </div>
            )}

            {/* ブラフ＆召喚セリフ入力 */}
            {(isMyTurn || isMyIntercept || (isSimultaneousPick && !mySimultaneousDone)) && (
              <div className="max-w-md mx-auto mt-2.5 flex flex-wrap items-center justify-center gap-2">
                {!isSimultaneousPick && (
                  <label className="inline-flex items-center gap-1.5 text-xs bg-fuchsia-950/60 border border-fuchsia-600/60 px-2.5 py-1 rounded-lg cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isBluff}
                      onChange={e => setIsBluff(e.target.checked)}
                    />
                    <span className="font-bold text-fuchsia-200">🎭 覆面ブラフ召喚</span>
                  </label>
                )}
                <input
                  value={shoutText}
                  onChange={e => setShoutText(e.target.value)}
                  maxLength={24}
                  placeholder="💬 召喚セリフ（任意）"
                  className="bg-gray-900 border border-gray-600 focus:border-yellow-400 rounded-lg px-2.5 py-1 text-xs text-white w-48 focus:outline-none"
                />
              </div>
            )}

            {isMyTurn && (
              <div className="mt-3 flex flex-col items-center gap-2">
                {opponents.length > 1 && (
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    <span className="text-xs text-gray-300 font-bold">攻撃対象:</span>
                    {opponents.map(op => (
                      <button
                        key={op.id}
                        onClick={() => {
                          soundManager.playSelect();
                          setSelectedTargetId(op.id);
                        }}
                        className={`text-xs font-bold px-3 py-1 rounded-full border transition-colors ${
                          effectiveTargetId === op.id
                            ? 'bg-red-600 border-red-400 text-white'
                            : 'bg-gray-700 border-gray-600 text-gray-300 hover:bg-gray-600'
                        }`}
                      >
                        {op.name}
                      </button>
                    ))}
                  </div>
                )}
                <button
                  onClick={handleSummonClick}
                  disabled={isChanting}
                  className="bg-yellow-500 hover:bg-yellow-400 disabled:bg-amber-700 text-black font-black py-2.5 px-6 rounded-xl text-base shadow-lg transition-colors"
                >
                  {isChanting
                    ? '✨ 召喚詠唱中…'
                    : `⚡ 「${opponents.find(o => o.id === effectiveTargetId)?.name ?? '相手'}」に召喚して攻撃！`}
                </button>
              </div>
            )}

            {isMyIntercept && (
              <div className="mt-3 flex justify-center">
                <button
                  onClick={handleInterceptClick}
                  disabled={isChanting}
                  className="bg-red-600 hover:bg-red-500 disabled:bg-red-900 text-white font-black py-2.5 px-6 rounded-xl text-base shadow-lg transition-colors"
                >
                  {isChanting ? '✨ 迎撃詠唱中…' : '🛡️ この偉人で迎え撃つ！'}
                </button>
              </div>
            )}

            {isSimultaneousPick && !mySimultaneousDone && (
              <div className="mt-3 flex justify-center">
                <button
                  onClick={handleSimultaneousSubmit}
                  disabled={isChanting}
                  className="bg-indigo-500 hover:bg-indigo-400 text-white font-black py-2.5 px-6 rounded-xl text-base shadow-lg transition-colors"
                >
                  {isChanting ? '✨ 召喚詠唱中…' : '⚡ この偉人で一斉出撃！'}
                </button>
              </div>
            )}

            {/* 相手ターン中の事前予約ボタン */}
            {!isMyTurn && !isMyIntercept && !isSimultaneousPick && !isSpectator && gameState.phase !== 'game_over' && (
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <button
                  onClick={() => handleSavePreset('intercept')}
                  className="bg-sky-700 hover:bg-sky-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg"
                >
                  🛡️ 自動迎え撃ち予約にセット
                </button>
                <button
                  onClick={() => handleSavePreset('nextTurn')}
                  className="bg-amber-700 hover:bg-amber-600 text-white text-xs font-bold px-3 py-1.5 rounded-lg"
                >
                  ⏭️ 次の自ターン即召喚に予約
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* 自分の手札エリア（観戦時は非表示） */}
      {!isSpectator && (
        <div className="bg-gray-900 rounded-xl p-3 border border-gray-700">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <PlayerAvatar name={me?.name ?? 'あなた'} avatarUrl={me?.avatarUrl} size="md" />
              <span className="font-black text-sm sm:text-base">
                {me?.name ?? 'あなた'} の手札 ({gameState.myHand.length}枚)
              </span>
              <span className="text-xs bg-purple-900/70 border border-purple-700 text-purple-200 px-2 py-0.5 rounded">
                🏆 殿堂: {me?.hallOfFame.length ?? 0} / {gameState.winTargetCount}
              </span>
            </div>

            {(isMyTurn || (isSimultaneousPick && !mySimultaneousDone)) && (
              <div className="flex flex-wrap gap-2">
                {!effectiveExchangeMode && !effectiveTributeMode ? (
                  <>
                    <button
                      onClick={() => {
                        soundManager.playSelect();
                        setExchangeMode(true);
                        setTributeMode(false);
                        setKeepCard(null);
                      }}
                      className={`${
                        !canBuildChimera
                          ? 'bg-amber-500 hover:bg-amber-400 text-black animate-pulse'
                          : 'bg-sky-700 hover:bg-sky-600 text-white'
                      } text-xs font-bold py-1.5 px-3 rounded-lg transition-colors`}
                    >
                      🔄 手札交換（1枚残し）
                    </button>
                    {isMyTurn && !me?.tributeUsed && gameState.myHand.length > 0 && (
                      <button
                        onClick={() => {
                          soundManager.playSelect();
                          setTributeMode(true);
                          setExchangeMode(false);
                          setKeepCard(null);
                        }}
                        className="bg-purple-800 hover:bg-purple-700 text-purple-100 text-xs font-bold py-1.5 px-3 rounded-lg transition-colors"
                        title="1試合1回：手札1枚を捨てて現在の聖杯を別の聖杯に書き換える"
                      >
                        🍷 聖杯書き換え (残1)
                      </button>
                    )}
                  </>
                ) : effectiveExchangeMode ? (
                  <div className="flex gap-2">
                    <button
                      onClick={handleConfirmExchange}
                      disabled={gameState.myHand.length > 0 && !activeKeepCard}
                      className="bg-green-600 disabled:bg-gray-700 disabled:text-gray-500 hover:bg-green-500 text-white text-xs font-bold py-1.5 px-3 rounded-lg"
                    >
                      {gameState.myHand.length === 0
                        ? '7枚引き直す'
                        : activeKeepCard
                        ? `「${activeKeepCard.partName}」を残して交換確定`
                        : '残す1枚を選択してください'}
                    </button>
                    <button
                      onClick={() => {
                        setExchangeMode(false);
                        setKeepCard(null);
                      }}
                      className="bg-gray-700 hover:bg-gray-600 text-gray-200 text-xs font-bold py-1.5 px-3 rounded-lg"
                    >
                      キャンセル
                    </button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <button
                      onClick={handleConfirmTribute}
                      disabled={!activeKeepCard}
                      className="bg-purple-600 disabled:bg-gray-700 disabled:text-gray-500 hover:bg-purple-500 text-white text-xs font-bold py-1.5 px-3 rounded-lg"
                    >
                      {activeKeepCard
                        ? `「${activeKeepCard.partName}」を捧げて聖杯変更`
                        : '生贄にする1枚を選択'}
                    </button>
                    <button
                      onClick={() => {
                        setTributeMode(false);
                        setKeepCard(null);
                      }}
                      className="bg-gray-700 hover:bg-gray-600 text-gray-200 text-xs font-bold py-1.5 px-3 rounded-lg"
                    >
                      キャンセル
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {effectiveExchangeMode && (
            <div className="bg-sky-950/60 border border-sky-700 text-sky-200 text-xs rounded-lg p-2 mb-3 text-center">
              手札に<strong>残したいカードを1枚だけ</strong>選んでください（それ以外は捨て札になり、7枚まで引き直します）。
            </div>
          )}

          {effectiveTributeMode && (
            <div className="bg-purple-950/60 border border-purple-700 text-purple-200 text-xs rounded-lg p-2 mb-3 text-center">
              聖杯に捧げる<strong>生贄のカードを1枚</strong>選んでください（1試合1回、現在の聖杯ルールを別の聖杯に書き換えます）。
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-4">
            {renderHandSection('右腕パーツ', rightArms, activeRight, setSelectedRight)}
            {renderHandSection('胴体パーツ', bodies, activeBody, setSelectedBody)}
            {renderHandSection('左腕パーツ', leftArms, activeLeft, setSelectedLeft)}
            {renderHandSection('装備カード', equipments, activeEquip, setSelectedEquip, true)}
          </div>
        </div>
      )}

      {/* 自分の殿堂入りスロット */}
      {me && me.hallOfFame.length > 0 && (
        <div className="bg-gray-800 rounded-xl p-3 border border-purple-700">
          <div className="text-purple-300 font-bold text-sm mb-2">
            🏛 あなたの殿堂入り偉人 ({me.hallOfFame.length} / {gameState.winTargetCount}体)
          </div>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {me.hallOfFame.map((c, i) => (
              <motion.div
                key={`${c.name}-${i}`}
                initial={lightMode ? false : { opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                className="w-64 flex-shrink-0"
              >
                <ChimeraDisplay chimera={c} compact lightMode={lightMode} />
              </motion.div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default GameBoard;
