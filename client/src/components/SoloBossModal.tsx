import React, { useMemo, useState } from 'react';
import { HERO_CARDS, ALL_GRAIL_CARDS } from '../data/cards';
import { buildChimera, estimateInterceptTendency } from '../data/gameLogic';
import { recordSoloBossClear, recordSummonedChimera } from '../lib/profile';
import { soundManager } from '../lib/sound';
import type { Chimera, GrailCard, PartCard } from '../types';
import ChimeraDisplay from './ChimeraDisplay';
import PartCardView from './PartCardView';

interface SoloBossModalProps {
  onClose: () => void;
  onCleared?: () => void;
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function getDailySeed(): { dateStr: string; seed: number } {
  const dateStr = new Date().toISOString().slice(0, 10);
  let hash = 0;
  for (const ch of dateStr) {
    hash = (hash * 31 + ch.charCodeAt(0)) % 1000000007;
  }
  return { dateStr, seed: hash || 12345 };
}

interface BossStage {
  stageName: string;
  grail: GrailCard;
  bossChimera: Chimera;
}

const SoloBossModal: React.FC<SoloBossModalProps> = ({ onClose, onCleared }) => {
  const { dateStr, seed } = useMemo(() => getDailySeed(), []);

  const initialSetup = useMemo(() => {
    const rng = seededRandom(seed);
    const pick = <T,>(arr: T[]): T => arr[Math.floor(rng() * arr.length)];
    const shuffleSeeded = <T,>(arr: T[]): T[] => {
      const a = [...arr];
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };

    const rights = HERO_CARDS.filter(c => c.type === 'right_arm');
    const bodies = HERO_CARDS.filter(c => c.type === 'body');
    const lefts = HERO_CARDS.filter(c => c.type === 'left_arm');
    const equips = HERO_CARDS.filter(c => c.type === 'equipment');
    const grails = shuffleSeeded(ALL_GRAIL_CARDS.filter(g => g.ruleType !== 'chaos_swap_arms'));

    const stages: BossStage[] = [
      {
        stageName: '第1関門：乱世の刺客',
        grail: grails[0],
        bossChimera: buildChimera(pick(rights), pick(bodies), pick(lefts), null, { applySynergies: true }),
      },
      {
        stageName: '第2関門：時空の賢王',
        grail: grails[1],
        bossChimera: buildChimera(pick(rights), pick(bodies), pick(lefts), pick(equips), { applySynergies: true }),
      },
      {
        stageName: '最終決戦：日替わり超魔王',
        grail: grails[2],
        bossChimera: buildChimera(pick(rights), pick(bodies), pick(lefts), pick(equips), { applySynergies: true }),
      },
    ];

    // プレイヤーに各部位が揃う初期手札10枚を配布
    const hand: PartCard[] = [
      ...shuffleSeeded(rights).slice(0, 3),
      ...shuffleSeeded(bodies).slice(0, 3),
      ...shuffleSeeded(lefts).slice(0, 3),
      ...shuffleSeeded(equips).slice(0, 2),
    ];

    return { stages, hand };
  }, [seed]);

  const [stageIdx, setStageIdx] = useState(0);
  const [hand, setHand] = useState<PartCard[]>(initialSetup.hand);
  const [selectedR, setSelectedR] = useState<PartCard | null>(null);
  const [selectedB, setSelectedB] = useState<PartCard | null>(null);
  const [selectedL, setSelectedL] = useState<PartCard | null>(null);
  const [selectedEq, setSelectedEq] = useState<PartCard | null>(null);
  const [rerollsLeft, setRerollsLeft] = useState(2);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [cleared, setCleared] = useState(false);

  const stage = initialSetup.stages[stageIdx];
  const preview = selectedR && selectedB && selectedL
    ? buildChimera(selectedR, selectedB, selectedL, selectedEq, { applySynergies: true })
    : null;
  const tendency = preview ? estimateInterceptTendency(preview, stage.bossChimera, stage.grail) : null;

  const handleChallenge = () => {
    if (!preview || !tendency) return;
    recordSummonedChimera(preview);

    if (tendency.status === 'win') {
      soundManager.playVictory();
      // 使ったパーツを消費し、ボスのパーツから1枚補充＋ランダム2枚補充
      const used = new Set([preview.right.id, preview.body.id, preview.left.id, ...(preview.equipment ? [preview.equipment.id] : [])]);
      const nextHand = hand.filter(c => !used.has(c.id));
      const pool = HERO_CARDS.filter(c => !nextHand.some(h => h.id === c.id));
      const extra: PartCard[] = [];
      for (const t of ['right_arm', 'body', 'left_arm'] as const) {
        const cand = pool.find(c => c.type === t && !extra.some(e => e.id === c.id));
        if (cand) extra.push(cand);
      }
      setHand([...nextHand, ...extra]);
      setSelectedR(null);
      setSelectedB(null);
      setSelectedL(null);
      setSelectedEq(null);

      if (stageIdx + 1 >= initialSetup.stages.length) {
        soundManager.playHallOfFame();
        recordSoloBossClear(dateStr);
        onCleared?.();
        setCleared(true);
        setResultMsg(`🏆 3連戦完全制覇！「${dateStr}」の日替わりボスを討伐し、称号「歴史ボス討伐者」を獲得しました！`);
      } else {
        setStageIdx(prev => prev + 1);
        setResultMsg(`⚔️ 撃破成功！「${preview.name}」で勝利し、パーツを補充して次の関門へ！`);
      }
    } else {
      soundManager.playDefeat();
      setResultMsg(`💥 ${tendency.label} — この組み合わせでは勝てない！パーツを組み直すか、手札入替を試そう！`);
    }
  };

  const handleReroll = () => {
    if (rerollsLeft <= 0) return;
    soundManager.playSelect();
    const rng = seededRandom(seed + rerollsLeft * 777 + stageIdx * 31);
    const shufflePart = <T,>(arr: T[]) => [...arr].sort(() => rng() - 0.5);
    setHand([
      ...shufflePart(HERO_CARDS.filter(c => c.type === 'right_arm')).slice(0, 3),
      ...shufflePart(HERO_CARDS.filter(c => c.type === 'body')).slice(0, 3),
      ...shufflePart(HERO_CARDS.filter(c => c.type === 'left_arm')).slice(0, 3),
      ...shufflePart(HERO_CARDS.filter(c => c.type === 'equipment')).slice(0, 2),
    ]);
    setRerollsLeft(r => r - 1);
    setSelectedR(null);
    setSelectedB(null);
    setSelectedL(null);
    setSelectedEq(null);
    setResultMsg('🔄 新しい手札を引きました！');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3">
      <div className="brass-panel rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden text-white">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-amber-200/15 bg-black/40">
          <div>
            <h2 className="font-display text-lg font-extrabold text-amber-200">ソロ：日替わり歴史ボス討伐（{dateStr}）</h2>
            <p className="text-xs text-stone-400">1人用チャレンジ！3体のボスを今の聖杯ルールに合わせて撃破しよう</p>
          </div>
          <button onClick={onClose} className="bg-stone-800 hover:bg-stone-700 border border-stone-600 text-xs font-bold px-3 py-1.5 rounded-lg">
            閉じる
          </button>
        </div>

        <div className="p-4 overflow-y-auto flex-1 flex flex-col gap-3">
          {/* 進行度 & 聖杯 */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-black/40 rounded-xl p-3 border border-amber-300/35">
            <div>
              <div className="text-xs font-bold text-amber-300">
                STAGE {stageIdx + 1} / {initialSetup.stages.length} — {stage.stageName}
              </div>
              <div className="font-display text-base font-extrabold text-amber-100 mt-0.5">
                聖杯「{stage.grail.name}」：{stage.grail.description}
              </div>
            </div>
            <button
              onClick={handleReroll}
              disabled={rerollsLeft <= 0 || cleared}
              className="text-xs font-bold bg-stone-800 hover:bg-stone-700 border border-amber-300/35 disabled:opacity-40 text-amber-100 px-3 py-1.5 rounded-lg"
            >
              緊急手札入替（残{rerollsLeft}回）
            </button>
          </div>

          {resultMsg && (
            <div className={`text-sm font-bold px-4 py-2.5 rounded-xl border ${cleared ? 'bg-emerald-950/70 border-emerald-400/60 text-emerald-200' : 'bg-black/45 border-amber-400/50 text-amber-200'}`}>
              {resultMsg}
            </div>
          )}

          {/* ボス vs 自分のプレビュー */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
            <ChimeraDisplay chimera={stage.bossChimera} label="立ちはだかるボス" />
            {preview ? (
              <div>
                <ChimeraDisplay chimera={preview} label="あなたの編成" highlight showExportActions />
                {tendency && (
                  <div className={`mt-2 text-center text-xs font-black py-1.5 rounded-lg ${
                    tendency.status === 'win'
                      ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-400/60'
                      : 'bg-rose-950/70 text-rose-300 border border-rose-500/50'
                  }`}>
                    勝敗予測：{tendency.label}
                  </div>
                )}
                {!cleared && (
                  <button
                    onClick={handleChallenge}
                    className="btn-gold w-full mt-2 font-black py-2.5 rounded-xl text-base"
                  >
                    このキメラで挑戦する！
                  </button>
                )}
              </div>
            ) : (
              <div className="border-2 border-dashed border-amber-300/30 bg-black/25 rounded-2xl p-6 text-center text-sm text-stone-300">
                下の手札から「右腕」「胴体」「左腕」（＋任意で装備）を選んでボスに挑もう！
              </div>
            )}
          </div>

          {/* 手札 */}
          {!cleared && (
            <div className="bg-gray-950/80 rounded-xl p-3 border border-gray-800 grid grid-cols-1 md:grid-cols-2 gap-3">
              {(['right_arm', 'body', 'left_arm', 'equipment'] as const).map(type => {
                const list = hand.filter(c => c.type === type);
                const selected =
                  type === 'right_arm' ? selectedR :
                  type === 'body' ? selectedB :
                  type === 'left_arm' ? selectedL : selectedEq;
                const setter =
                  type === 'right_arm' ? setSelectedR :
                  type === 'body' ? setSelectedB :
                  type === 'left_arm' ? setSelectedL : setSelectedEq;
                const title =
                  type === 'right_arm' ? '💪 右腕' :
                  type === 'body' ? '👕 胴体' :
                  type === 'left_arm' ? '🦾 左腕' : '🗡️ 装備（任意）';
                return (
                  <div key={type}>
                    <div className="text-xs font-bold text-gray-400 mb-1">{title}</div>
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {list.map(c => (
                        <PartCardView
                          key={c.id}
                          card={c}
                          selected={selected?.id === c.id}
                          onClick={() => {
                            soundManager.playSelect();
                            setter(prev => (prev?.id === c.id ? null : c));
                          }}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SoloBossModal;
