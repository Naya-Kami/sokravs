import React, { useState, useEffect } from 'react';
import type { PublicGameState, PartCard } from '../types';
import { buildChimera } from '../data/gameLogic';
import PartCardView from './PartCardView';
import ChimeraDisplay from './ChimeraDisplay';

interface GameBoardProps {
  gameState: PublicGameState;
  myId: string;
  onSummon: (
    targetId: string,
    rightId: string,
    bodyId: string,
    leftId: string,
    equipmentId?: string | null
  ) => void;
  onIntercept: (
    rightId: string,
    bodyId: string,
    leftId: string,
    equipmentId?: string | null
  ) => void;
  onForfeit: () => void;
  onExchangeHand: (keepCardId: string | null) => void;
  onStealPart: (cardId: string) => void;
  onRestart: () => void;
  onLeaveRoom: () => void;
}

const GameBoard: React.FC<GameBoardProps> = ({
  gameState,
  myId,
  onSummon,
  onIntercept,
  onForfeit,
  onExchangeHand,
  onStealPart,
  onRestart,
  onLeaveRoom,
}) => {
  const [selectedRight, setSelectedRight] = useState<PartCard | null>(null);
  const [selectedBody, setSelectedBody] = useState<PartCard | null>(null);
  const [selectedLeft, setSelectedLeft] = useState<PartCard | null>(null);
  const [selectedEquip, setSelectedEquip] = useState<PartCard | null>(null);
  const [selectedTargetId, setSelectedTargetId] = useState<string>('');
  const [exchangeMode, setExchangeMode] = useState(false);
  const [keepCard, setKeepCard] = useState<PartCard | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [showRules, setShowRules] = useState(false);

  const me = gameState.players.find(p => p.id === myId);
  const opponents = gameState.players.filter(p => p.id !== myId);

  const isMyTurn = gameState.turnPlayerId === myId && gameState.phase === 'player_action';
  const isMyIntercept = gameState.phase === 'intercept_wait' && gameState.pendingDefenderId === myId;
  const isMySteal = gameState.phase === 'steal_part' && gameState.pendingAttackerId === myId;

  // カウントダウン用インターバル（setIntervalコールバック内でのみstate更新）
  useEffect(() => {
    if (!gameState.interceptDeadline) return;
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => clearInterval(id);
  }, [gameState.interceptDeadline]);

  const remainingSec = gameState.interceptDeadline
    ? Math.max(0, Math.ceil((gameState.interceptDeadline - nowMs) / 1000))
    : 0;

  // 手札・フェーズに応じた有効選択状態の派生計算
  const handIds = new Set(gameState.myHand.map(c => c.id));
  const canSelectParts = isMyTurn || isMyIntercept;
  const effectiveExchangeMode = isMyTurn && exchangeMode;

  const activeRight = canSelectParts && selectedRight && handIds.has(selectedRight.id) ? selectedRight : null;
  const activeBody = canSelectParts && selectedBody && handIds.has(selectedBody.id) ? selectedBody : null;
  const activeLeft = canSelectParts && selectedLeft && handIds.has(selectedLeft.id) ? selectedLeft : null;
  const activeEquip = canSelectParts && selectedEquip && handIds.has(selectedEquip.id) ? selectedEquip : null;
  const activeKeepCard = effectiveExchangeMode && keepCard && handIds.has(keepCard.id) ? keepCard : null;

  const effectiveTargetId = opponents.some(o => o.id === selectedTargetId)
    ? selectedTargetId
    : (opponents[0]?.id ?? '');

  const rightArms = gameState.myHand.filter(c => c.type === 'right_arm');
  const bodies = gameState.myHand.filter(c => c.type === 'body');
  const leftArms = gameState.myHand.filter(c => c.type === 'left_arm');
  const equipments = gameState.myHand.filter(c => c.type === 'equipment');

  const canBuildChimera = rightArms.length > 0 && bodies.length > 0 && leftArms.length > 0;
  const previewChimera = activeRight && activeBody && activeLeft
    ? buildChimera(activeRight, activeBody, activeLeft, activeEquip)
    : null;

  const turnPlayer = gameState.players.find(p => p.id === gameState.turnPlayerId);
  const pendingAttacker = gameState.players.find(p => p.id === gameState.pendingAttackerId);
  const pendingDefender = gameState.players.find(p => p.id === gameState.pendingDefenderId);

  const handleSummonClick = () => {
    if (!previewChimera || !effectiveTargetId) return;
    onSummon(
      effectiveTargetId,
      previewChimera.right.id,
      previewChimera.body.id,
      previewChimera.left.id,
      previewChimera.equipment?.id ?? null
    );
    setSelectedRight(null);
    setSelectedBody(null);
    setSelectedLeft(null);
    setSelectedEquip(null);
  };

  const handleInterceptClick = () => {
    if (!previewChimera) return;
    onIntercept(
      previewChimera.right.id,
      previewChimera.body.id,
      previewChimera.left.id,
      previewChimera.equipment?.id ?? null
    );
    setSelectedRight(null);
    setSelectedBody(null);
    setSelectedLeft(null);
    setSelectedEquip(null);
  };

  const handleConfirmExchange = () => {
    if (gameState.myHand.length > 0 && !activeKeepCard) return;
    onExchangeHand(activeKeepCard?.id ?? null);
    setExchangeMode(false);
    setKeepCard(null);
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
        <div className="flex gap-2 overflow-x-auto pb-1.5">
          {cards.map(c => {
            const isSelected = effectiveExchangeMode ? activeKeepCard?.id === c.id : selected?.id === c.id;
            const isDimmed = effectiveExchangeMode
              ? activeKeepCard !== null && activeKeepCard.id !== c.id
              : selected !== null && selected.id !== c.id;
            return (
              <PartCardView
                key={c.id}
                card={c}
                selected={isSelected}
                dimmed={isDimmed}
                onClick={() => {
                  if (effectiveExchangeMode) {
                    setKeepCard(prev => (prev?.id === c.id ? null : c));
                  } else if (canSelectParts) {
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
    <div className="min-h-screen bg-gray-950 text-white flex flex-col p-2 sm:p-4 gap-3 max-w-6xl mx-auto">

      {/* ルール・効果ガイドモーダル */}
      {showRules && (
        <div
          onClick={() => setShowRules(false)}
          className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"
        >
          <div
            onClick={e => e.stopPropagation()}
            className="bg-gray-900 border-2 border-blue-500 rounded-2xl p-5 max-w-lg w-full max-h-[85vh] overflow-y-auto shadow-2xl"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-lg font-black text-blue-400">📖 遊び方・公式ルール</h3>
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
                <div className="font-bold text-yellow-300 mb-0.5">⚡ 自分のターン</div>
                <p>ターン開始時に山札から1枚ドローします。その後、以下のどちらかを選びます：</p>
                <ul className="list-disc pl-4 mt-1 space-y-0.5">
                  <li><b>偉人召喚＆攻撃</b>：手札から「右腕・胴体・左腕（＋任意で装備1枚）」を合成して相手を1人指名します。</li>
                  <li><b>手札交換</b>：手札に1枚だけ残して残りをすべて捨て、7枚まで引き直してターン終了します。</li>
                </ul>
              </div>
              <div>
                <div className="font-bold text-yellow-300 mb-0.5">🔥 勝ち抜きバトルと殿堂入り</div>
                <p>攻撃側が勝利すると防御側の出したパーツから1枚奪取でき、同じ偉人のまま次の対戦相手へ連続攻撃します。全員を撃破すると聖杯を獲得して殿堂入り！途中で負けるか引き分けると両者の偉人は捨て札になります。</p>
              </div>
              <div>
                <div className="font-bold text-yellow-300 mb-0.5">🏳️ 不戦敗</div>
                <p>迎え撃つパーツが揃わない・温存したい場合は降参できます。ただし手札からランダムに1枚奪われます。</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ゲーム終了オーバーレイ */}
      {gameState.phase === 'game_over' && gameState.winner && (
        <div className="fixed inset-0 bg-black/85 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border-4 border-yellow-500 rounded-2xl p-6 max-w-lg w-full text-center shadow-2xl">
            <div className="text-6xl mb-3">{gameState.isDraw ? '🤝' : '🏆'}</div>
            <div className="text-3xl font-black text-yellow-400 mb-2">
              {gameState.isDraw ? `引き分け（${gameState.winner}）` : `${gameState.winner} の優勝！`}
            </div>
            <p className="text-gray-300 text-sm mb-4">
              {gameState.isDraw
                ? '同点のため引き分けとなりました！'
                : '決着がつきました！'}
            </p>
            <div className="bg-gray-800 rounded-xl p-3 mb-5 text-left max-h-48 overflow-y-auto">
              <div className="text-xs text-gray-400 font-bold mb-2">最終スコア</div>
              {gameState.players.map(p => (
                <div key={p.id} className="flex justify-between text-sm py-1 border-b border-gray-700 last:border-0">
                  <span className="font-bold">{p.name}</span>
                  <span className="text-yellow-300">殿堂入り {p.hallOfFame.length} 体</span>
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-2">
              <button
                onClick={onRestart}
                className="w-full bg-yellow-500 hover:bg-yellow-400 text-black font-black py-3 rounded-xl text-lg transition-colors"
              >
                🔁 同じメンバーでもう一度遊ぶ
              </button>
              <button
                onClick={onLeaveRoom}
                className="w-full bg-gray-800 hover:bg-gray-700 text-gray-300 font-bold py-2.5 rounded-xl text-sm transition-colors border border-gray-700"
              >
                トップ画面に戻る
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 上段: 聖杯情報 + 山札 + バトルログ */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
        <div className="md:col-span-5 bg-gray-800 rounded-xl p-3 border-2 border-yellow-600 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs text-yellow-400 font-bold mb-1">
              <span>⚱️ 現在の聖杯ルール</span>
              <div className="flex items-center gap-1.5">
                <span className="bg-yellow-900/60 px-2 py-0.5 rounded text-yellow-200">
                  優勝条件: {gameState.winTargetCount}体
                </span>
                <button
                  onClick={() => setShowRules(true)}
                  className="bg-gray-700 hover:bg-gray-600 text-gray-200 px-2 py-0.5 rounded transition-colors"
                >
                  📖 ルール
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
          <div className="flex gap-3 text-gray-400 text-xs mt-2 pt-2 border-t border-gray-700">
            <span>残り聖杯: <b className="text-white">{gameState.grailDeckCount}</b>枚</span>
            <span>山札: <b className="text-white">{gameState.deckCount}</b>枚</span>
            <span>捨て札: <b className="text-white">{gameState.discardPileCount}</b>枚</span>
          </div>
        </div>

        <div className="md:col-span-7 bg-gray-900 rounded-xl p-3 border border-gray-700 max-h-36 overflow-y-auto">
          <div className="text-gray-400 text-xs font-bold mb-1">📜 バトルログ</div>
          {gameState.battleLog.slice().reverse().map((log, i) => (
            <div key={i} className="text-xs text-gray-300 border-b border-gray-800/80 py-1">
              {log}
            </div>
          ))}
        </div>
      </div>

      {/* 他プレイヤー一覧 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {opponents.map(op => {
          const isTurn = gameState.turnPlayerId === op.id;
          const isDefending = gameState.phase === 'intercept_wait' && gameState.pendingDefenderId === op.id;
          const isBeaten = gameState.defeatedPlayerIds.includes(op.id);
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
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-sm flex items-center gap-1">
                  {isTurn && <span className="text-green-400">▶</span>}
                  {op.name}
                  {!op.connected && <span className="text-[10px] text-red-400">(切断中)</span>}
                </span>
                <div className="flex gap-1">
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
        {gameState.phase === 'player_action' && (
          <div className="text-center py-2">
            {isMyTurn ? (
              <div>
                <div className="text-green-400 font-black text-base sm:text-lg">
                  ⚡ あなたのターンです！（ターン開始ドロー済み）
                </div>
                {canBuildChimera ? (
                  <p className="text-gray-300 text-xs mt-1">
                    手札から「右腕・胴体・左腕（＋装備）」を選んで相手を攻撃するか、「手札交換」を行ってください。
                  </p>
                ) : (
                  <p className="text-amber-300 text-xs font-bold mt-1">
                    ⚠️ 手札に「右腕・胴体・左腕」が揃っていないため召喚できません。「🔄 手札交換（1枚残し）」を行ってください。
                  </p>
                )}
              </div>
            ) : (
              <div className="text-gray-300 font-bold text-sm py-2">
                ⏳ <span className="text-green-300">{turnPlayer?.name}</span> がアクションを選択中...
              </div>
            )}
          </div>
        )}

        {gameState.phase === 'intercept_wait' && gameState.pendingChimera && (
          <div className="flex flex-col items-center gap-3">
            <div className="text-center">
              <span className="bg-red-600 text-white text-xs font-black px-3 py-1 rounded-full">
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
              />
            </div>

            {isMyIntercept ? (
              <div className="w-full max-w-md bg-red-950/50 border border-red-500 rounded-xl p-3 text-center">
                {canBuildChimera ? (
                  <p className="text-red-200 text-xs font-bold mb-2">
                    下の自分の手札から「右腕・胴体・左腕」を選んで迎え撃つか、降参してください。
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
                <p className="text-xs text-gray-300 mb-3">
                  奪いたいカードを1枚クリックしてください（自分の手札に加わります）
                </p>
                <div className="flex flex-wrap justify-center gap-3">
                  {gameState.stealableParts.map(card => (
                    <PartCardView
                      key={card.id}
                      card={card}
                      onClick={() => onStealPart(card.id)}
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

      {/* 合成プレビュー & 召喚/迎撃アクション */}
      {previewChimera && canSelectParts && !effectiveExchangeMode && (
        <div className="bg-gray-800 rounded-xl p-3 border-2 border-yellow-500">
          <div className="text-center text-yellow-400 font-bold text-sm mb-2">
            ⚗️ 錬成プレビュー
          </div>
          <div className="max-w-md mx-auto">
            <ChimeraDisplay chimera={previewChimera} highlight />
          </div>

          {isMyTurn && (
            <div className="mt-3 flex flex-col items-center gap-2">
              {opponents.length > 1 && (
                <div className="flex flex-wrap items-center justify-center gap-1.5">
                  <span className="text-xs text-gray-300 font-bold">攻撃対象:</span>
                  {opponents.map(op => (
                    <button
                      key={op.id}
                      onClick={() => setSelectedTargetId(op.id)}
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
                className="bg-yellow-500 hover:bg-yellow-400 text-black font-black py-2.5 px-6 rounded-xl text-base shadow-lg transition-colors"
              >
                ⚡ 「{opponents.find(o => o.id === effectiveTargetId)?.name ?? '相手'}」に召喚して攻撃！
              </button>
            </div>
          )}

          {isMyIntercept && (
            <div className="mt-3 flex justify-center">
              <button
                onClick={handleInterceptClick}
                className="bg-red-600 hover:bg-red-500 text-white font-black py-2.5 px-6 rounded-xl text-base shadow-lg transition-colors"
              >
                🛡️ この偉人で迎え撃つ！
              </button>
            </div>
          )}
        </div>
      )}

      {/* 自分の手札エリア */}
      <div className="bg-gray-900 rounded-xl p-3 border border-gray-700">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <span className="font-black text-sm sm:text-base">
              {me?.name ?? 'あなた'} の手札 ({gameState.myHand.length}枚)
            </span>
            <span className="text-xs bg-purple-900/70 border border-purple-700 text-purple-200 px-2 py-0.5 rounded">
              🏆 殿堂: {me?.hallOfFame.length ?? 0} / {gameState.winTargetCount}
            </span>
          </div>

          {isMyTurn && (
            <div className="flex gap-2">
              {!effectiveExchangeMode ? (
                <button
                  onClick={() => {
                    setExchangeMode(true);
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
              ) : (
                <div className="flex gap-2">
                  <button
                    onClick={handleConfirmExchange}
                    disabled={gameState.myHand.length > 0 && !activeKeepCard}
                    className="bg-green-600 disabled:bg-gray-700 disabled:text-gray-500 hover:bg-green-500 text-white text-xs font-bold py-1.5 px-3 rounded-lg transition-colors"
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
              )}
            </div>
          )}
        </div>

        {effectiveExchangeMode && (
          <div className="bg-sky-950/60 border border-sky-700 text-sky-200 text-xs rounded-lg p-2 mb-3 text-center">
            手札に<strong>残したいカードを1枚だけ</strong>選んでください（それ以外は捨て札になり、7枚まで引き直してターン終了します）。
          </div>
        )}

        {renderHandSection('右腕パーツ', rightArms, activeRight, setSelectedRight)}
        {renderHandSection('胴体パーツ', bodies, activeBody, setSelectedBody)}
        {renderHandSection('左腕パーツ', leftArms, activeLeft, setSelectedLeft)}
        {renderHandSection('装備カード', equipments, activeEquip, setSelectedEquip, true)}
      </div>

      {/* 自分の殿堂入りスロット */}
      {me && me.hallOfFame.length > 0 && (
        <div className="bg-gray-800 rounded-xl p-3 border border-purple-700">
          <div className="text-purple-300 font-bold text-sm mb-2">
            🏛 あなたの殿堂入り偉人 ({me.hallOfFame.length} / {gameState.winTargetCount}体)
          </div>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {me.hallOfFame.map((c, i) => (
              <div key={i} className="w-64 flex-shrink-0">
                <ChimeraDisplay chimera={c} compact />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default GameBoard;
