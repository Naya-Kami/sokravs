import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Swords, Brain, Sparkles, Camera, Volume2, Flame, EyeOff, Award, ThumbsUp } from 'lucide-react';
import type { Chimera } from '../types';
import { exportChimeraCardPng } from '../lib/cardExporter';
import { ttsManager } from '../lib/tts';
import { resolveAssetUrl } from '../lib/assets';

interface ChimeraDisplayProps {
  chimera: Chimera;
  label?: string;
  highlight?: boolean;
  compact?: boolean;
  animateAssembly?: boolean;
  lightMode?: boolean;
  showExportActions?: boolean;
}

const getPartStyle = (type: string, imageUrl: string): React.CSSProperties => {
  let backgroundPosition = 'center center';
  if (type === 'right_arm') backgroundPosition = 'left center';
  if (type === 'left_arm') backgroundPosition = 'right center';
  return {
    backgroundImage: `url(${resolveAssetUrl(imageUrl)})`,
    backgroundSize: '300% 100%',
    backgroundPosition,
    backgroundRepeat: 'no-repeat',
  };
};

const ChimeraDisplay: React.FC<ChimeraDisplayProps> = ({
  chimera,
  label,
  highlight,
  compact,
  animateAssembly = false,
  lightMode = false,
  showExportActions = false,
}) => {
  const [exporting, setExporting] = useState(false);
  const partW = compact ? 'w-14 h-22' : 'w-24 sm:w-28 h-36 sm:h-40';
  const assemblyKey = `${chimera.right.id}-${chimera.body.id}-${chimera.left.id}-${chimera.equipment?.id ?? 'none'}`;
  const isBluff = Boolean(chimera.isBluff);

  const handleExportPng = async () => {
    setExporting(true);
    await exportChimeraCardPng(chimera);
    setExporting(false);
  };

  const handleSpeak = () => {
    const line = `${chimera.name}！${chimera.ultimateName ? `奥義、${chimera.ultimateName}！` : ''}${chimera.description}${chimera.shout ? `。${chimera.shout}` : ''}`;
    ttsManager.speak(line, true);
  };

  return (
    <motion.div
      key={animateAssembly ? assemblyKey : undefined}
      initial={animateAssembly && !lightMode ? { opacity: 0, scale: 0.94, y: 8 } : false}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={lightMode ? { duration: 0 } : { type: 'spring', stiffness: 300, damping: 24 }}
      className={`rounded-2xl overflow-hidden transition-all ${
        isBluff
          ? 'bg-gradient-to-b from-stone-900 via-stone-950 to-black border border-amber-400/50 shadow-xl'
          : highlight
          ? 'brass-panel border-amber-300/75 shadow-2xl shadow-amber-900/30'
          : 'brass-panel'
      } ${compact ? 'p-2.5' : 'p-4'}`}
    >
      {/* ラベル＆いいね数 */}
      {label && (
        <div className="flex items-center justify-between text-[11px] text-amber-200/75 font-bold mb-1.5 tracking-wider">
          <span>{label}</span>
          {(chimera.likeCount ?? 0) > 0 && (
            <span className="inline-flex items-center gap-1 bg-amber-900/50 border border-amber-400/40 text-amber-200 px-2 py-0.5 rounded-full text-[10px]">
              <ThumbsUp className="w-3 h-3" /> {chimera.likeCount}
            </span>
          )}
        </div>
      )}

      {/* 部位別カラーリング済みキメラ名（しっぽり明朝） */}
      <div className={`font-display text-center font-extrabold ${compact ? 'text-sm' : 'text-xl sm:text-2xl'} tracking-wider leading-snug`}>
        <span className="text-sky-300">{chimera.right.partName}</span>
        <span className="text-amber-200">{chimera.body.partName}</span>
        <span className="text-emerald-300">{chimera.left.partName}</span>
      </div>

      {/* 奥義名 */}
      {!compact && chimera.ultimateName && (
        <div className="flex items-center justify-center gap-1 text-xs font-bold text-amber-400/95 mt-0.5 mb-2 tracking-wide">
          <Flame className="w-3.5 h-3.5 text-orange-400 flex-shrink-0" />
          <span className="truncate">奥義「{chimera.ultimateName}」</span>
        </div>
      )}

      {/* 召喚セリフ */}
      {chimera.shout && (
        <div className="text-center mb-2">
          <span className="inline-block parchment-plate text-xs font-black px-3 py-0.5 rounded-full shadow">
            「{chimera.shout}」
          </span>
        </div>
      )}

      {/* 3分割アート額縁（隙間なくピタッと合体） */}
      <div className="flex justify-center items-end gap-2 my-2">
        {lightMode ? (
          <div className="flex gap-1.5 text-xs text-stone-200 bg-black/50 px-4 py-3 rounded-xl border border-amber-500/30">
            <span className="text-sky-300 font-bold">{chimera.right.originName}</span>
            <span className="text-amber-500">×</span>
            <span className="text-amber-200 font-bold">{isBluff ? '？？？' : chimera.body.originName}</span>
            <span className="text-amber-500">×</span>
            <span className="text-emerald-300 font-bold">{chimera.left.originName}</span>
          </div>
        ) : (
          <div className="relative flex items-center justify-center">
            <div className="flex rounded-xl overflow-hidden border-2 border-amber-400/60 shadow-[0_10px_28px_rgba(0,0,0,0.65)] bg-stone-950">
              <motion.div
                initial={animateAssembly ? { x: -40, opacity: 0 } : false}
                animate={{ x: 0, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 340, damping: 24 }}
                className={partW}
                style={getPartStyle('right_arm', chimera.right.imageUrl)}
              />
              {isBluff ? (
                <div className={`${partW} bg-gradient-to-b from-stone-800 to-stone-950 border-x border-amber-400/40 flex flex-col items-center justify-center text-amber-300 gap-1`}>
                  <EyeOff className="w-7 h-7" />
                  <span className="text-xs font-black tracking-widest">覆面</span>
                </div>
              ) : (
                <motion.div
                  initial={animateAssembly ? { y: -22, scale: 0.88, opacity: 0 } : false}
                  animate={{ y: 0, scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 340, damping: 24, delay: 0.04 }}
                  className={`${partW} border-x border-amber-300/20`}
                  style={getPartStyle('body', chimera.body.imageUrl)}
                />
              )}
              <motion.div
                initial={animateAssembly ? { x: 40, opacity: 0 } : false}
                animate={{ x: 0, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 340, damping: 24, delay: 0.08 }}
                className={partW}
                style={getPartStyle('left_arm', chimera.left.imageUrl)}
              />
            </div>

            {chimera.equipment && (
              isBluff ? (
                <div className={`${compact ? 'w-10 h-14' : 'w-14 h-20'} ml-2 rounded-lg border border-amber-400/50 bg-stone-900 flex items-center justify-center text-amber-300 font-black shadow-lg`}>
                  ？
                </div>
              ) : (
                <motion.div
                  initial={animateAssembly ? { scale: 0.4, rotate: -16, opacity: 0 } : false}
                  animate={{ scale: 1, rotate: 0, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 360, damping: 20, delay: 0.14 }}
                  className={`${compact ? 'w-10 h-14' : 'w-14 h-20'} ml-2 rounded-lg border-2 border-amber-300/70 bg-stone-950 bg-cover bg-center flex-shrink-0 shadow-lg`}
                  style={{ backgroundImage: `url(${resolveAssetUrl(chimera.equipment.imageUrl)})` }}
                  title={`装備: ${chimera.equipment.partName}`}
                />
              )
            )}
          </div>
        )}
      </div>

      {/* ステータス真鍮バー */}
      <div className="grid grid-cols-3 gap-1.5 bg-black/50 border border-amber-300/25 rounded-xl py-1.5 px-2.5 text-xs sm:text-sm mt-2">
        <div className="flex items-center justify-center gap-1 font-black text-rose-300">
          <Swords className="w-3.5 h-3.5 text-rose-400" />
          <span>{isBluff ? '???' : chimera.stats.might}</span>
        </div>
        <div className="flex items-center justify-center gap-1 font-black text-sky-300 border-x border-amber-200/15">
          <Brain className="w-3.5 h-3.5 text-sky-400" />
          <span>{isBluff ? '???' : chimera.stats.wisdom}</span>
        </div>
        <div className="flex items-center justify-center gap-1 font-black text-amber-300">
          <Award className="w-3.5 h-3.5 text-amber-400" />
          <span>{isBluff ? '???' : chimera.stats.total}</span>
        </div>
      </div>

      {/* 結合解説文 */}
      <div className={`text-center ${compact ? 'text-[10px]' : 'text-xs'} leading-relaxed mt-2 px-1 text-stone-200/90`}>
        「<span className="text-sky-200">{chimera.right.description}</span>
        {chimera.equipment && <span className="text-amber-300">{chimera.equipment.description}</span>}
        <span className="text-amber-100">{chimera.body.description}</span>
        <span className="text-emerald-200">{chimera.left.description}</span>」
      </div>

      {/* シナジー・相性診断タグ */}
      {!compact && ((chimera.synergies?.length ?? 0) > 0 || (chimera.badges?.length ?? 0) > 0) && (
        <div className="mt-2 flex flex-wrap justify-center gap-1">
          {chimera.synergies?.map(syn => (
            <span key={syn} className="text-[10px] font-bold bg-amber-900/50 border border-amber-400/50 text-amber-200 px-2 py-0.5 rounded-full">
              {syn}
            </span>
          ))}
          {chimera.badges?.map(badge => (
            <span key={badge} className="text-[10px] bg-stone-800/90 border border-stone-600/60 text-stone-200 px-2 py-0.5 rounded-full">
              {badge}
            </span>
          ))}
        </div>
      )}

      {/* 特殊効果まとめ */}
      {(chimera.body.effect || chimera.equipment?.effect) && (
        <div className="mt-2 flex flex-col gap-1">
          {chimera.body.effect && (
            <div className="flex items-center justify-center gap-1 text-emerald-200 text-[11px] font-bold bg-emerald-950/55 border border-emerald-500/35 rounded-lg px-2.5 py-1">
              <Sparkles className="w-3 h-3 text-emerald-400 flex-shrink-0" />
              <span>胴体効果: {chimera.body.effect}</span>
            </div>
          )}
          {chimera.equipment && (
            <div className="flex items-center justify-center gap-1 text-amber-200 text-[11px] font-bold bg-amber-950/45 border border-amber-500/35 rounded-lg px-2.5 py-1">
              <span>{chimera.equipment.partName}: {chimera.equipment.effect ?? ''}</span>
            </div>
          )}
        </div>
      )}

      {/* うそ年表 */}
      {!compact && chimera.chronicle && !isBluff && (
        <div className="mt-2 text-[10px] text-stone-300/80 bg-black/35 border border-amber-200/10 rounded-lg px-2.5 py-1.5 leading-relaxed">
          {chimera.chronicle}
        </div>
      )}

      {/* PNG保存 & 口上再生 */}
      {showExportActions && !compact && !isBluff && (
        <div className="mt-2.5 flex justify-center gap-2">
          <button
            type="button"
            onClick={() => void handleExportPng()}
            disabled={exporting}
            className="inline-flex items-center gap-1.5 text-[11px] bg-stone-800 hover:bg-stone-700 border border-amber-400/35 text-amber-100 px-3 py-1 rounded-lg font-bold transition-colors"
          >
            <Camera className="w-3.5 h-3.5" />
            {exporting ? '生成中...' : 'カードPNG保存'}
          </button>
          {ttsManager.isSupported() && (
            <button
              type="button"
              onClick={handleSpeak}
              className="inline-flex items-center gap-1.5 text-[11px] bg-emerald-950/80 hover:bg-emerald-900 border border-emerald-400/35 text-emerald-100 px-3 py-1 rounded-lg font-bold transition-colors"
            >
              <Volume2 className="w-3.5 h-3.5" />
              口上再生
            </button>
          )}
        </div>
      )}
    </motion.div>
  );
};

export default ChimeraDisplay;
