import React, { useMemo, useState } from 'react';
import { HERO_CARDS, ALL_GRAIL_CARDS } from '../data/cards';
import { buildChimera, estimateInterceptTendency } from '../data/gameLogic';
import { recordSoloBossClear, recordSummonedChimera } from '../lib/profile';
import { soundManager } from '../lib/sound';
import type { Chimera, GrailCard, PartCard } from '../types';
import ChimeraDisplay from './ChimeraDisplay';
import PartCardView from './PartCardView';
import GameIcon from './GameIcon';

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

const PART_ORDER: Record<PartCard['type'], number> = {
  right_arm: 0,
  body: 1,
  left_arm: 2,
  equipment: 3,
};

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
        stageName: '第一関門：乱世の刺客',
        grail: grails[0],
        bossChimera: buildChimera(pick(rights), pick(bodies), pick(lefts), null, { applySynergies: true }),
      },
      {
        stageName: '第二関門：時空の賢王',
        grail: grails[1],
        bossChimera: buildChimera(pick(rights), pick(bodies), pick(lefts), pick(equips), { applySynergies: true }),
      },
      {
        stageName: '最終決戦：日替わり超魔王',
        grail: grails[2],
        bossChimera: buildChimera(pick(rights), pick(bodies), pick(lefts), pick(equips), { applySynergies: true }),
      },
    ];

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
  const preview =
    selectedR && selectedB && selectedL
      ? buildChimera(selectedR, selectedB, selectedL, selectedEq, { applySynergies: true })
      : null;
  const tendency = preview ? estimateInterceptTendency(preview, stage.bossChimera, stage.grail) : null;

  const sortedHand = [...hand].sort((a, b) => PART_ORDER[a.type] - PART_ORDER[b.type]);

  const handleChallenge = () => {
    if (!preview || !tendency) return;
    recordSummonedChimera(preview);

    if (tendency.status === 'win') {
      soundManager.playVictory();
      const used = new Set([
        preview.right.id,
        preview.body.id,
        preview.left.id,
        ...(preview.equipment ? [preview.equipment.id] : []),
      ]);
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
        setResultMsg(
          `三連戦完全制覇！「${dateStr}」の日替わり討伐を達成し、称号「歴史ボス討伐者」を獲得しました。`
        );
      } else {
        setStageIdx(prev => prev + 1);
        setResultMsg(`撃破成功！「${preview.name}」で勝利し、部位カードを補充して次の関門へ進みます。`);
      }
    } else {
      soundManager.playDefeat();
      setResultMsg(`${tendency.label} — この編成では突破できません。部位を組み直すか手札入替を試してください。`);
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
    setResultMsg('新しい手札を引き直しました。');
  };

  const isSelected = (c: PartCard) => {
    if (c.type === 'right_arm') return selectedR?.id === c.id;
    if (c.type === 'body') return selectedB?.id === c.id;
    if (c.type === 'left_arm') return selectedL?.id === c.id;
    return selectedEq?.id === c.id;
  };

  const toggleSelect = (c: PartCard) => {
    soundManager.playSelect();
    if (c.type === 'right_arm') setSelectedR(prev => (prev?.id === c.id ? null : c));
    else if (c.type === 'body') setSelectedB(prev => (prev?.id === c.id ? null : c));
    else if (c.type === 'left_arm') setSelectedL(prev => (prev?.id === c.id ? null : c));
    else setSelectedEq(prev => (prev?.id === c.id ? null : c));
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-3">
      <div className="wood-panel kenney-frame-ornate max-w-5xl w-full max-h-[94vh] flex flex-col overflow-hidden">
        {/* ヘッダー */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-[#5c4424]">
          <div>
            <h2 className="text-lg font-serif-jp font-extrabold text-[#ebd089] flex items-center gap-2">
              <GameIcon name="helm" className="w-5 h-5" />
              <span>日替わり歴史討伐戦（{dateStr}）</span>
            </h2>
            <p className="text-xs text-[#baa684] font-serif-jp">
              一人用試練：聖杯の掟を読み解き、立ちはだかる三体の強敵を連続撃破せよ
            </p>
          </div>
          <button type="button" onClick={onClose} className="btn-wood text-xs font-bold px-3 py-1.5 rounded-[3px]">
            閉じる
          </button>
        </div>

        <div className="p-4 overflow-y-auto flex-1 flex flex-col gap-3">
          {/* 進行状況＆聖杯 */}
          <div className="parchment-panel rounded-[4px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-bold text-[#78221a]">
                第 {stageIdx + 1} 戦 / 全 {initialSetup.stages.length} 戦 — {stage.stageName}
              </div>
              <div className="text-sm font-serif-jp font-extrabold text-[#1d1208] flex items-center gap-1.5 mt-0.5">
                <GameIcon name="grail" className="w-4 h-4 text-[#8f641e]" />
                <span>
                  聖杯「{stage.grail.name}」：{stage.grail.description}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleReroll}
              disabled={rerollsLeft <= 0 || cleared}
              className="btn-wood text-xs font-bold px-3 py-1.5 rounded-[3px] inline-flex items-center gap-1.5"
            >
              <GameIcon name="exchange" className="w-3.5 h-3.5 text-[#ebd089]" />
              <span>手札総入替（残{rerollsLeft}回）</span>
            </button>
          </div>

          {resultMsg && (
            <div
              className={`text-xs sm:text-sm font-serif-jp font-bold px-4 py-2.5 rounded-[4px] border ${
                cleared
                  ? 'bg-[#173625] border-[#529973] text-[#e3f5ea]'
                  : 'bg-[#2a1d11] border-[#9e7a38] text-[#f2dfae]'
              }`}
            >
              {resultMsg}
            </div>
          )}

          {/* 盤面：敵将 vs 自分の編成 */}
          <div className="baize-mat rounded-[5px] p-3.5 grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
            <ChimeraDisplay chimera={stage.bossChimera} label="立ちはだかる強敵" />

            {preview ? (
              <div>
                <ChimeraDisplay chimera={preview} label="あなたの錬成陣" highlight showExportActions />
                {tendency && (
                  <div
                    className={`mt-2 text-center text-xs font-serif-jp font-bold py-1.5 rounded-[3px] border ${
                      tendency.status === 'win'
                        ? 'bg-[#173625] text-[#bfead0] border-[#4e8f6b]'
                        : 'bg-[#3b1512] text-[#f2cfc9] border-[#a84339]'
                    }`}
                  >
                    勝敗予測：{tendency.label.replace(/[\p{Extended_Pictographic}\u2600-\u27BF]\uFE0F?\s*/gu, '')}
                  </div>
                )}
                {!cleared && (
                  <button
                    type="button"
                    onClick={handleChallenge}
                    className="w-full mt-2 btn-brass font-serif-jp font-extrabold py-2 rounded-[4px] text-base inline-flex items-center justify-center gap-2"
                  >
                    <GameIcon name="swords" className="w-4 h-4" />
                    <span>この偉人で挑む</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="h-full min-h-[200px] border border-dashed border-[#c8a256]/55 bg-[#0d1912]/55 rounded-[5px] p-5 flex flex-col items-center justify-center text-center gap-2">
                <GameIcon name="seal" className="w-8 h-8 text-[#c8a256]/70" />
                <div className="text-sm font-serif-jp font-bold text-[#e6d7ba]">
                  下の手札から「右腕・胴体・左腕（＋装備）」を選んでください
                </div>
                <div className="text-xs text-[#9fb0a3]">
                  三部位を揃えると、聖杯規定に基づく勝敗予測がここに表示されます
                </div>
              </div>
            )}
          </div>

          {/* 統一手札ラック */}
          {!cleared && (
            <div className="bg-[#160f0a] rounded-[4px] px-3 py-2 border border-[#523d22] shrink-0">
              <div className="text-[11px] font-serif-jp font-bold text-[#d6c5a5] mb-1.5">
                所持手札（{sortedHand.length}枚 — 右腕・胴体・左腕・装備順）
              </div>
              <div className="flex items-end gap-2 overflow-x-auto pt-2 pb-1">
                {sortedHand.map(c => (
                  <PartCardView
                    key={c.id}
                    card={c}
                    compact
                    selected={isSelected(c)}
                    onClick={() => toggleSelect(c)}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SoloBossModal;
