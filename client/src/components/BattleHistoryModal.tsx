import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { BattleResultData, GrailRuleType } from '../types';
import GameIcon from './GameIcon';

interface BattleHistoryModalProps {
  open: boolean;
  history: BattleResultData[];
  onClose: () => void;
}

const winnerBadge: Record<BattleResultData['winner'], { label: string; className: string }> = {
  attacker: { label: '攻撃側勝利', className: 'bg-[#7c221a] text-[#fbf2e1] border-[#a84339]' },
  defender: { label: '迎撃側勝利', className: 'bg-[#1e4366] text-[#e8f2fa] border-[#4877a3]' },
  draw: { label: '引き分け', className: 'bg-[#4a3b28] text-[#efe4ce] border-[#7d6647]' },
  walkover: { label: '不戦勝', className: 'bg-[#54381e] text-[#f5ebd6] border-[#8c643b]' },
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
            initial={{ opacity: 0, scale: 0.95, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ duration: 0.2 }}
            onClick={e => e.stopPropagation()}
            className="parchment-panel kenney-frame-sepia p-5 max-w-2xl w-full max-h-[85vh] flex flex-col"
          >
            <div className="flex items-center justify-between mb-3 pb-2 border-b border-[#9e7d4b]">
              <h3 className="text-lg font-serif-jp font-extrabold text-[#21160d] flex items-center gap-2">
                <GameIcon name="scroll" className="w-5 h-5 text-[#6e4920]" />
                <span>決闘履歴・聖杯計算内訳 ({history.length}件)</span>
              </h3>
              <button
                type="button"
                onClick={onClose}
                className="btn-wood text-xs px-3 py-1.5 rounded-[3px] font-bold"
              >
                閉じる
              </button>
            </div>

            {history.length === 0 ? (
              <div className="text-center text-[#5c4630] font-serif-jp text-sm py-12">
                まだ決闘の記録がありません。偉人を召喚して対局すると内訳が記帳されます。
              </div>
            ) : (
              <div className="overflow-y-auto space-y-3 pr-1">
                {history.map((item, idx) => {
                  const badge = winnerBadge[item.winner];
                  const bd = item.breakdown;
                  return (
                    <div
                      key={item.id ?? `${idx}-${item.attackerName}-${item.defenderName}`}
                      className="bg-[#f8efe0]/85 border border-[#9e7d4b] rounded-[4px] p-3.5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-num font-bold text-[#6e5638]">
                            #{history.length - idx}
                          </span>
                          <span className={`text-[11px] font-bold px-2 py-0.5 rounded-[2px] border ${badge.className}`}>
                            {badge.label}
                          </span>
                          {bd && (
                            <span className="text-[11px] bg-[#382713] text-[#f2dfae] px-2 py-0.5 rounded-[2px] inline-flex items-center gap-1">
                              <GameIcon name="grail" className="w-3 h-3" />
                              <span>{bd.grailName}</span>
                            </span>
                          )}
                        </div>
                        {item.timestamp && (
                          <span className="text-[10px] font-num text-[#6e5638]">
                            {new Date(item.timestamp).toLocaleTimeString('ja-JP', {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        <div className="bg-[#efe2c6] rounded-[3px] p-2.5 border border-[#b59764]">
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-bold text-[#78221a]">攻撃：{item.attackerName}</span>
                            {bd?.attackerEffectsNegated && (
                              <span className="text-[10px] bg-[#6e2119] text-[#fbf2e1] px-1.5 py-0.5 rounded-[2px]">
                                効果無効
                              </span>
                            )}
                          </div>
                          <div className="font-serif-jp font-extrabold text-[#1b1108] truncate">
                            {item.attackerChimera.name}
                          </div>
                          {bd && (
                            <div className="mt-1 text-[11px] text-[#4a361e] space-y-0.5 font-num">
                              <div>
                                素値：武 {bd.attackerBase.might} ／ 知 {bd.attackerBase.wisdom}
                              </div>
                              <div className="font-bold text-[#1b1108]">
                                最終：<span className="text-[#8c2219]">武 {bd.attackerFinal.might}</span> ／{' '}
                                <span className="text-[#1c4469]">知 {bd.attackerFinal.wisdom}</span>
                              </div>
                            </div>
                          )}
                        </div>

                        <div className="bg-[#efe2c6] rounded-[3px] p-2.5 border border-[#b59764]">
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-bold text-[#1c4469]">迎撃：{item.defenderName}</span>
                            {bd?.defenderEffectsNegated && item.defenderChimera && (
                              <span className="text-[10px] bg-[#6e2119] text-[#fbf2e1] px-1.5 py-0.5 rounded-[2px]">
                                効果無効
                              </span>
                            )}
                          </div>
                          {item.defenderChimera ? (
                            <>
                              <div className="font-serif-jp font-extrabold text-[#1b1108] truncate">
                                {item.defenderChimera.name}
                              </div>
                              {bd?.defenderBase && bd.defenderFinal && (
                                <div className="mt-1 text-[11px] text-[#4a361e] space-y-0.5 font-num">
                                  <div>
                                    素値：武 {bd.defenderBase.might} ／ 知 {bd.defenderBase.wisdom}
                                  </div>
                                  <div className="font-bold text-[#1b1108]">
                                    最終：<span className="text-[#8c2219]">武 {bd.defenderFinal.might}</span> ／{' '}
                                    <span className="text-[#1c4469]">知 {bd.defenderFinal.wisdom}</span>
                                  </div>
                                </div>
                              )}
                            </>
                          ) : (
                            <div className="text-[#6e5638] font-serif-jp mt-1">召喚せず不戦敗</div>
                          )}
                        </div>
                      </div>

                      {bd && bd.attackerScore !== null && bd.defenderScore !== null && (
                        <div className="bg-[#23180e] text-[#efe4ce] rounded-[3px] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-[#d6ba78] font-serif-jp font-bold">
                            判定基準：{ruleMetricLabel[bd.grailRuleType]}
                          </span>
                          <div className="flex items-center gap-2 font-num">
                            {bd.nearMissDiff != null && (
                              <span className="text-[10px] font-bold bg-[#7c221a] text-[#fbf2e1] px-2 py-0.5 rounded-[2px]">
                                僅差 {bd.nearMissDiff}
                              </span>
                            )}
                            <span className="font-bold">
                              {item.attackerName} <span className="text-[#ebd089]">[{bd.attackerScore}]</span> vs{' '}
                              {item.defenderName} <span className="text-[#9ec5e8]">[{bd.defenderScore}]</span>
                            </span>
                          </div>
                        </div>
                      )}

                      <div className="text-[11px] font-serif-jp text-[#2b1d11] bg-[#e6d5b2]/70 rounded-[3px] p-2 space-y-0.5">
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
