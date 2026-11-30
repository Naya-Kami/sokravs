import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { BattleResultData, GrailRuleType } from '../types';

interface BattleHistoryModalProps {
  open: boolean;
  history: BattleResultData[];
  onClose: () => void;
}

const winnerBadge: Record<BattleResultData['winner'], { label: string; className: string }> = {
  attacker: { label: '⚔️ 攻撃側勝利', className: 'bg-yellow-500/20 text-yellow-300 border-yellow-500/60' },
  defender: { label: '🛡️ 迎撃勝利', className: 'bg-sky-500/20 text-sky-300 border-sky-500/60' },
  draw: { label: '🤝 引き分け', className: 'bg-gray-600/30 text-gray-200 border-gray-500/60' },
  walkover: { label: '🏳️ 不戦敗', className: 'bg-purple-500/20 text-purple-300 border-purple-500/60' },
};

const ruleMetricLabel: Record<GrailRuleType, string> = {
  highest_might: '武力（高い方が勝ち）',
  highest_wisdom: '知力（高い方が勝ち）',
  highest_total: '武力＋知力合計（高い方が勝ち）',
  lowest_might: '武力（低い方が勝ち）',
  lowest_wisdom: '知力（低い方が勝ち）',
  no_effect_might: '効果無効・武力（高い方が勝ち）',
  no_effect_wisdom: '効果無効・知力（高い方が勝ち）',
  name_length: 'キメラ名の文字数（長い方が勝ち）',
  underdog: '下剋上・殿堂0体+500合計',
  chaos_swap_arms: '混沌・両腕入れ替え合計',
  lucky_seven: '強運77・合計下2桁の近さ',
};

const BattleHistoryModal: React.FC<BattleHistoryModalProps> = ({ open, history, onClose }) => {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ duration: 0.2 }}
            onClick={e => e.stopPropagation()}
            className="bg-gray-900 border-2 border-yellow-500/80 rounded-2xl p-5 max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl"
          >
            <div className="flex items-center justify-between mb-3 pb-2 border-b border-gray-800">
              <h3 className="text-lg font-black text-yellow-400">
                📋 バトル結果履歴・聖杯計算内訳 ({history.length}件)
              </h3>
              <button
                type="button"
                onClick={onClose}
                className="text-xs bg-gray-800 hover:bg-gray-700 px-3 py-1.5 rounded-lg text-gray-200 font-bold"
              >
                閉じる
              </button>
            </div>

            {history.length === 0 ? (
              <div className="text-center text-gray-400 text-sm py-12">
                まだバトル結果がありません。偉人を召喚して対戦するとここに詳細な内訳が記録されます。
              </div>
            ) : (
              <div className="overflow-y-auto space-y-3 pr-1">
                {history.map((item, idx) => {
                  const badge = winnerBadge[item.winner];
                  const bd = item.breakdown;
                  return (
                    <div
                      key={item.id ?? `${idx}-${item.attackerName}-${item.defenderName}`}
                      className="bg-gray-800/85 border border-gray-700 rounded-xl p-3.5 space-y-2.5"
                    >
                      {/* ヘッダー */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-bold text-gray-400">
                            #{history.length - idx}
                          </span>
                          <span className={`text-xs font-black px-2 py-0.5 rounded-full border ${badge.className}`}>
                            {badge.label}
                          </span>
                          {bd && (
                            <span className="text-[11px] bg-yellow-950/70 border border-yellow-700/60 text-yellow-200 px-2 py-0.5 rounded">
                              ⚱️ {bd.grailName}
                            </span>
                          )}
                        </div>
                        {item.timestamp && (
                          <span className="text-[10px] text-gray-500">
                            {new Date(item.timestamp).toLocaleTimeString('ja-JP', {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </span>
                        )}
                      </div>

                      {/* 対戦カード */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <div className="bg-gray-900/90 rounded-lg p-2.5 border border-gray-700/80">
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-bold text-yellow-300">⚔️ 攻撃: {item.attackerName}</span>
                            {bd?.attackerEffectsNegated && (
                              <span className="text-[10px] bg-red-900/70 text-red-200 px-1.5 py-0.5 rounded">
                                効果無効
                              </span>
                            )}
                          </div>
                          <div className="font-black text-white truncate">{item.attackerChimera.name}</div>
                          {bd && (
                            <div className="mt-1.5 text-[11px] text-gray-300 space-y-0.5">
                              <div>
                                素ステ: ⚔️{bd.attackerBase.might} / 🧠{bd.attackerBase.wisdom}
                              </div>
                              <div className="font-bold text-white">
                                最終値: <span className="text-red-400">⚔️{bd.attackerFinal.might}</span> /{' '}
                                <span className="text-blue-400">🧠{bd.attackerFinal.wisdom}</span>
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="bg-gray-900/90 rounded-lg p-2.5 border border-gray-700/80">
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-bold text-sky-300">🛡️ 防御: {item.defenderName}</span>
                            {bd?.defenderEffectsNegated && item.defenderChimera && (
                              <span className="text-[10px] bg-red-900/70 text-red-200 px-1.5 py-0.5 rounded">
                                効果無効
                              </span>
                            )}
                          </div>
                          {item.defenderChimera ? (
                            <>
                              <div className="font-black text-white truncate">{item.defenderChimera.name}</div>
                              {bd?.defenderBase && bd.defenderFinal && (
                                <div className="mt-1.5 text-[11px] text-gray-300 space-y-0.5">
                                  <div>
                                    素ステ: ⚔️{bd.defenderBase.might} / 🧠{bd.defenderBase.wisdom}
                                  </div>
                                  <div className="font-bold text-white">
                                    最終値: <span className="text-red-400">⚔️{bd.defenderFinal.might}</span> /{' '}
                                    <span className="text-blue-400">🧠{bd.defenderFinal.wisdom}</span>
                                  </div>
                                </div>
                              )}
                            </>
                          ) : (
                            <div className="text-gray-400 italic mt-1">召喚せず不戦敗</div>
                          )}
                        </div>
                      </div>

                      {/* 聖杯ルール別比較スコア */}
                      {bd && bd.attackerScore !== null && bd.defenderScore !== null && (
                        <div className="bg-yellow-950/30 border border-yellow-800/50 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-yellow-200 font-bold">
                            判定軸: {ruleMetricLabel[bd.grailRuleType]}
                          </span>
                          <div className="flex items-center gap-2">
                            {bd.nearMissDiff != null && (
                              <span className="text-[10px] font-black bg-orange-900/80 text-orange-200 border border-orange-500/60 px-2 py-0.5 rounded-full">
                                🔥 わずか {bd.nearMissDiff} 差の激戦！
                              </span>
                            )}
                            <span className="font-black text-white">
                              {item.attackerName} <span className="text-yellow-300">[{bd.attackerScore}]</span>
                              {' vs '}
                              {item.defenderName} <span className="text-sky-300">[{bd.defenderScore}]</span>
                            </span>
                          </div>
                        </div>
                      )}

                      {/* 詳細ログ */}
                      <div className="text-[11px] text-gray-300 bg-gray-950/60 rounded-lg p-2 space-y-0.5">
                        {item.log.map((line, i) => (
                          <div key={i}>{line}</div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default BattleHistoryModal;
