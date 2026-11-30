import React, { useState } from 'react';
import { motion } from 'framer-motion';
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
  const partW = compact ? 'w-12 h-20' : 'w-20 h-32';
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
      initial={animateAssembly && !lightMode ? { opacity: 0, scale: 0.92 } : false}
      animate={{ opacity: 1, scale: 1 }}
      transition={lightMode ? { duration: 0 } : { duration: 0.28, ease: 'easeOut' }}
      className={`rounded-xl p-3 border-2 ${
        isBluff
          ? 'border-fuchsia-500 bg-fuchsia-950/30 shadow-lg shadow-fuchsia-500/15'
          : highlight
          ? 'border-yellow-400 bg-yellow-950/30 shadow-lg shadow-yellow-500/10'
          : 'border-gray-600 bg-gray-800/90'
      }`}
    >
      {label && (
        <div className="text-center text-gray-400 text-xs mb-1 font-bold flex items-center justify-center gap-2">
          <span>{label}</span>
          {(chimera.likeCount ?? 0) > 0 && (
            <span className="bg-amber-900/70 text-amber-200 px-1.5 py-0.5 rounded-full text-[10px]">
              👏 {chimera.likeCount}
            </span>
          )}
        </div>
      )}

      {/* 部位別カラーリング済みキメラ名 */}
      <div className={`text-center font-black ${compact ? 'text-xs' : 'text-base'} mb-0.5 tracking-wide`}>
        <span className="text-sky-300">{chimera.right.partName}</span>
        <span className="text-amber-300">{chimera.body.partName}</span>
        <span className="text-emerald-300">{chimera.left.partName}</span>
      </div>

      {/* 奥義名 */}
      {!compact && chimera.ultimateName && (
        <div className="text-center text-[11px] font-bold text-orange-300 mb-1">
          🔥 奥義「{chimera.ultimateName}」
        </div>
      )}

      {/* 召喚セリフ */}
      {chimera.shout && (
        <div className="text-center mb-1.5">
          <span className="inline-block bg-yellow-400 text-black text-[11px] font-black px-2.5 py-0.5 rounded-full">
            💬「{chimera.shout}」
          </span>
        </div>
      )}

      {/* 部位別カラーリング済み解説文 */}
      <div className={`text-center ${compact ? 'text-[10px]' : 'text-xs'} leading-relaxed mb-2 px-1`}>
        「
        <span className="text-sky-200">{chimera.right.description}</span>
        {chimera.equipment && <span className="text-purple-300">{chimera.equipment.description}</span>}
        <span className="text-amber-200">{chimera.body.description}</span>
        <span className="text-emerald-200">{chimera.left.description}</span>
        」
      </div>

      {/* 3分割画像 + 装備 */}
      <div className="flex gap-0.5 justify-center items-center mb-2 overflow-hidden">
        {lightMode ? (
          <div className="flex gap-1 text-[11px] text-gray-300 bg-gray-900 px-3 py-2 rounded border border-gray-700">
            <span className="text-sky-300">{chimera.right.originName}</span>
            <span>×</span>
            <span className="text-amber-300">{isBluff ? '？？？' : chimera.body.originName}</span>
            <span>×</span>
            <span className="text-emerald-300">{chimera.left.originName}</span>
          </div>
        ) : (
          <>
            <motion.div
              initial={animateAssembly ? { x: -32, opacity: 0 } : false}
              animate={{ x: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 320, damping: 24 }}
              className={`${partW} rounded-l border border-sky-700/70`}
              style={getPartStyle('right_arm', chimera.right.imageUrl)}
            />
            {isBluff ? (
              <div className={`${partW} border-y border-fuchsia-500 bg-fuchsia-950/90 flex items-center justify-center text-2xl font-black text-fuchsia-300`}>
                ？
              </div>
            ) : (
              <motion.div
                initial={animateAssembly ? { y: -16, scale: 0.85, opacity: 0 } : false}
                animate={{ y: 0, scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 320, damping: 24, delay: 0.04 }}
                className={`${partW} border-y border-amber-700/70`}
                style={getPartStyle('body', chimera.body.imageUrl)}
              />
            )}
            <motion.div
              initial={animateAssembly ? { x: 32, opacity: 0 } : false}
              animate={{ x: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 320, damping: 24, delay: 0.08 }}
              className={`${partW} rounded-r border border-emerald-700/70`}
              style={getPartStyle('left_arm', chimera.left.imageUrl)}
            />
            {chimera.equipment && (
              isBluff ? (
                <div className={`${compact ? 'w-10 h-14' : 'w-14 h-20'} ml-1.5 rounded border border-fuchsia-400 bg-fuchsia-950 flex items-center justify-center text-sm font-black text-fuchsia-300 flex-shrink-0`}>
                  ？
                </div>
              ) : (
                <motion.div
                  initial={animateAssembly ? { scale: 0.5, rotate: -12, opacity: 0 } : false}
                  animate={{ scale: 1, rotate: 0, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 340, damping: 22, delay: 0.14 }}
                  className={`${compact ? 'w-10 h-14' : 'w-14 h-20'} ml-1.5 rounded border border-purple-400 bg-gray-900 bg-cover bg-center flex-shrink-0`}
                  style={{ backgroundImage: `url(${resolveAssetUrl(chimera.equipment.imageUrl)})` }}
                  title={`装備: ${chimera.equipment.partName}`}
                />
              )
            )}
          </>
        )}
      </div>

      {/* ステータス */}
      <div className="flex justify-around bg-gray-900 rounded-lg py-1 px-2 text-xs">
        <span className="text-red-400 font-bold">⚔️ 武力 {isBluff ? '???' : chimera.stats.might}</span>
        <span className="text-blue-400 font-bold">🧠 知力 {isBluff ? '???' : chimera.stats.wisdom}</span>
        <span className="text-purple-400 font-bold">合計 {isBluff ? '???' : chimera.stats.total}</span>
      </div>

      {/* シナジー・相性診断バッジ */}
      {!compact && ((chimera.synergies?.length ?? 0) > 0 || (chimera.badges?.length ?? 0) > 0) && (
        <div className="mt-1.5 flex flex-wrap justify-center gap-1">
          {chimera.synergies?.map(syn => (
            <span key={syn} className="text-[10px] font-bold bg-amber-900/60 border border-amber-500/60 text-amber-200 px-1.5 py-0.5 rounded">
              ⚡ {syn}
            </span>
          ))}
          {chimera.badges?.map(badge => (
            <span key={badge} className="text-[10px] bg-gray-700/80 text-gray-200 px-1.5 py-0.5 rounded">
              {badge}
            </span>
          ))}
        </div>
      )}

      {/* 特殊効果まとめ */}
      {(chimera.body.effect || chimera.equipment?.effect) && (
        <div className="mt-1.5 flex flex-col gap-1">
          {chimera.body.effect && (
            <div className="text-center text-green-300 text-[11px] bg-green-900/40 border border-green-800/60 rounded px-2 py-0.5">
              ✨ 胴体効果: {chimera.body.effect}
            </div>
          )}
          {chimera.equipment && (
            <div className="text-center text-purple-300 text-[11px] bg-purple-900/40 border border-purple-800/60 rounded px-2 py-0.5">
              🗡️ {chimera.equipment.partName}: {chimera.equipment.effect ?? ''}
            </div>
          )}
        </div>
      )}

      {/* うそ年表 */}
      {!compact && chimera.chronicle && !isBluff && (
        <div className="mt-1.5 text-[10px] text-gray-400 bg-gray-900/70 rounded px-2 py-1 leading-snug">
          {chimera.chronicle}
        </div>
      )}

      {/* PNG保存 & 音声再生 */}
      {showExportActions && !compact && !isBluff && (
        <div className="mt-2 flex justify-center gap-2">
          <button
            type="button"
            onClick={() => void handleExportPng()}
            disabled={exporting}
            className="text-[11px] bg-gray-700 hover:bg-gray-600 text-gray-100 px-2.5 py-1 rounded-lg font-bold transition-colors"
          >
            {exporting ? '生成中...' : '📸 カードPNG保存'}
          </button>
          {ttsManager.isSupported() && (
            <button
              type="button"
              onClick={handleSpeak}
              className="text-[11px] bg-indigo-900/80 hover:bg-indigo-800 text-indigo-100 px-2.5 py-1 rounded-lg font-bold transition-colors"
            >
              🗣️ 口上再生
            </button>
          )}
        </div>
      )}
    </motion.div>
  );
};

export default ChimeraDisplay;
