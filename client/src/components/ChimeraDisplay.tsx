import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Download, Volume2 } from 'lucide-react';
import type { Chimera } from '../types';
import { exportChimeraCardPng } from '../lib/cardExporter';
import { ttsManager } from '../lib/tts';
import { resolveAssetUrl, cleanGameText } from '../lib/assets';
import GameIcon from './GameIcon';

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
  const partSize = compact ? 'w-[54px] h-[82px]' : 'w-[84px] sm:w-[96px] h-[126px] sm:h-[142px]';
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
      initial={animateAssembly && !lightMode ? { opacity: 0, scale: 0.95 } : false}
      animate={{ opacity: 1, scale: 1 }}
      transition={lightMode ? { duration: 0 } : { duration: 0.26, ease: 'easeOut' }}
      className={`wood-panel rounded-[6px] ${compact ? 'p-2.5' : 'p-3.5'} ${
        isBluff
          ? 'kenney-frame-crimson'
          : highlight
          ? 'kenney-frame-ornate'
          : 'kenney-frame-gold'
      }`}
    >
      {/* 上部ラベル帯 */}
      {label && (
        <div className="flex items-center justify-center gap-2 text-[11px] tracking-wider text-[#d9be82] font-bold mb-1.5">
          <span>{label}</span>
          {(chimera.likeCount ?? 0) > 0 && (
            <span className="inline-flex items-center gap-1 bg-[#3a2a16] border border-[#8f6d34] text-[#f2dc9c] px-2 py-0.5 rounded-[3px] text-[10px]">
              <GameIcon name="laurel" className="w-3 h-3" />
              <span className="font-num">{chimera.likeCount}</span>
            </span>
          )}
        </div>
      )}

      {/* 三連結合された偉人名プレート */}
      <div className="parchment-card rounded-[3px] px-2.5 py-1.5 mb-2 border border-[#8f6e3d] text-center">
        <div className={`font-brush font-bold ${compact ? 'text-sm' : 'text-lg sm:text-xl'} text-[#1b1108] tracking-wide leading-snug`}>
          <span>{chimera.right.partName.replace(/・/g, '')}</span>
          <span className="text-[#5c2c16]">{isBluff ? '？？？' : chimera.body.partName.replace(/・/g, '')}</span>
          <span>{chimera.left.partName.replace(/・/g, '')}</span>
        </div>
        {!compact && chimera.ultimateName && (
          <div className="text-[11px] font-serif-jp font-bold text-[#852119] mt-0.5">
            奥義「{chimera.ultimateName}」
          </div>
        )}
      </div>

      {/* 召喚口上吹き出し */}
      {chimera.shout && (
        <div className="text-center mb-2">
          <span className="inline-block parchment-card border border-[#8f6e3d] text-[#23160c] font-serif-jp text-[11px] font-bold px-3 py-0.5 rounded-[3px]">
            「{chimera.shout}」
          </span>
        </div>
      )}

      {/* 3枚密着結合トリプティク肖像画 + 装備紋章 */}
      <div className="flex justify-center items-center mb-2.5">
        {lightMode ? (
          <div className="flex items-center gap-1.5 text-[11px] font-serif-jp text-[#e8dac0] bg-[#160f0a] px-3 py-2 rounded-[3px] border border-[#6e5330]">
            <span>{chimera.right.originName}</span>
            <span className="text-[#9e7d4b]">×</span>
            <span>{isBluff ? '伏せ胴体' : chimera.body.originName}</span>
            <span className="text-[#9e7d4b]">×</span>
            <span>{chimera.left.originName}</span>
          </div>
        ) : (
          <div className="relative inline-flex items-center">
            {/* 一枚の額縁の中で右腕・胴体・左腕が隙間ゼロで繋がる */}
            <div className="inline-flex border-2 border-[#c8a256] bg-[#0e0906] shadow-[0_6px_16px_rgba(0,0,0,0.7)] overflow-hidden rounded-[2px]">
              <motion.div
                initial={animateAssembly ? { x: -24, opacity: 0 } : false}
                animate={{ x: 0, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 320, damping: 26 }}
                className={`${partSize} border-r border-[#c8a256]/35`}
                style={getPartStyle('right_arm', chimera.right.imageUrl)}
              />
              {isBluff ? (
                <div className={`${partSize} border-r border-[#c8a256]/35 bg-[#241014] flex flex-col items-center justify-center text-[#d98a7c] gap-1`}>
                  <GameIcon name="mask" className="w-7 h-7" />
                  <span className="text-[10px] font-serif-jp font-bold">伏せ札</span>
                </div>
              ) : (
                <motion.div
                  initial={animateAssembly ? { y: -14, opacity: 0 } : false}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 320, damping: 26, delay: 0.04 }}
                  className={`${partSize} border-r border-[#c8a256]/35`}
                  style={getPartStyle('body', chimera.body.imageUrl)}
                />
              )}
              <motion.div
                initial={animateAssembly ? { x: 24, opacity: 0 } : false}
                animate={{ x: 0, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 320, damping: 26, delay: 0.08 }}
                className={partSize}
                style={getPartStyle('left_arm', chimera.left.imageUrl)}
              />
            </div>

            {/* 装備レリック札 */}
            {chimera.equipment && (
              isBluff ? (
                <div
                  className={`${compact ? 'w-10 h-14' : 'w-14 h-20'} ml-2 rounded-[3px] border border-[#b85a4c] bg-[#241014] flex items-center justify-center text-[#d98a7c] flex-shrink-0 shadow-md`}
                >
                  <GameIcon name="mask" className="w-5 h-5" />
                </div>
              ) : (
                <motion.div
                  initial={animateAssembly ? { scale: 0.7, opacity: 0 } : false}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 340, damping: 24, delay: 0.12 }}
                  className={`${compact ? 'w-11 h-14' : 'w-14 h-20'} ml-2 rounded-[3px] border-2 border-[#c8a256] bg-[#140e09] bg-cover bg-center flex-shrink-0 shadow-md`}
                  style={{ backgroundImage: `url(${resolveAssetUrl(chimera.equipment.imageUrl)})` }}
                  title={`装備: ${chimera.equipment.partName}`}
                />
              )
            )}
          </div>
        )}
      </div>

      {/* 結合されたフレーバー解説文（羊皮紙帯） */}
      <div className={`parchment-card rounded-[3px] px-2.5 py-1.5 mb-2 border border-[#8f6e3d]/80 text-center font-serif-jp ${compact ? 'text-[10px]' : 'text-xs'} leading-relaxed text-[#24180d]`}>
        「{chimera.right.description}
        {chimera.equipment ? <span className="font-bold text-[#632229]">{chimera.equipment.description}</span> : null}
        {isBluff ? '？？？の力を秘め、' : chimera.body.description}
        {chimera.left.description}」
      </div>

      {/* 武力 / 知力 / 総合 刻印プレート */}
      <div className="grid grid-cols-3 divide-x divide-[#5c4424] bg-[#160f09] border border-[#6e522d] rounded-[3px] text-xs">
        <div className="py-1.5 px-1 flex items-center justify-center gap-1 text-[#df6859] font-bold">
          <GameIcon name="swords" className="w-3.5 h-3.5" />
          <span className="text-[10px] text-[#bba586]">武</span>
          <span className="font-num">{isBluff ? '???' : chimera.stats.might}</span>
        </div>
        <div className="py-1.5 px-1 flex items-center justify-center gap-1 text-[#6fa8dc] font-bold">
          <GameIcon name="owl" className="w-3.5 h-3.5" />
          <span className="text-[10px] text-[#bba586]">知</span>
          <span className="font-num">{isBluff ? '???' : chimera.stats.wisdom}</span>
        </div>
        <div className="py-1.5 px-1 flex items-center justify-center gap-1 text-[#ebd089] font-bold">
          <GameIcon name="laurel" className="w-3.5 h-3.5" />
          <span className="text-[10px] text-[#bba586]">合</span>
          <span className="font-num">{isBluff ? '???' : chimera.stats.total}</span>
        </div>
      </div>

      {/* 歴史シナジー・称号タグ */}
      {!compact && ((chimera.synergies?.length ?? 0) > 0 || (chimera.badges?.length ?? 0) > 0) && (
        <div className="mt-2 flex flex-wrap justify-center gap-1">
          {chimera.synergies?.map(syn => (
            <span
              key={syn}
              className="text-[10px] font-bold bg-[#382713] border border-[#9e7a38] text-[#f0d690] px-2 py-0.5 rounded-[2px]"
            >
              {cleanGameText(syn)}
            </span>
          ))}
          {chimera.badges?.map(badge => (
            <span
              key={badge}
              className="text-[10px] bg-[#241a12] border border-[#5c4528] text-[#d6c5a9] px-2 py-0.5 rounded-[2px]"
            >
              {cleanGameText(badge)}
            </span>
          ))}
        </div>
      )}

      {/* 特殊効果 */}
      {!isBluff && (chimera.body.effect || chimera.equipment?.effect) && (
        <div className="mt-2 flex flex-col gap-1">
          {chimera.body.effect && (
            <div className="text-center text-[#cfe3d4] text-[11px] bg-[#193024] border border-[#3f6b52] rounded-[3px] px-2 py-0.5">
              胴体効果：{chimera.body.effect}
            </div>
          )}
          {chimera.equipment && (
            <div className="text-center text-[#edd3ce] text-[11px] bg-[#36181d] border border-[#783842] rounded-[3px] px-2 py-0.5">
              {chimera.equipment.partName}：{chimera.equipment.effect ?? ''}
            </div>
          )}
        </div>
      )}

      {/* 史実風うそ年表 */}
      {!compact && chimera.chronicle && !isBluff && (
        <div className="mt-2 text-[10px] font-serif-jp text-[#c9b799] bg-[#140e09]/80 border border-[#4a361e] rounded-[3px] px-2.5 py-1.5 leading-snug">
          {chimera.chronicle}
        </div>
      )}

      {/* 保存・口上ボタン */}
      {showExportActions && !compact && !isBluff && (
        <div className="mt-2.5 flex justify-center gap-2">
          <button
            type="button"
            onClick={() => void handleExportPng()}
            disabled={exporting}
            className="btn-wood inline-flex items-center gap-1.5 text-[11px] px-3 py-1 rounded-[3px] font-bold"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exporting ? '版画生成中...' : 'カード画像保存'}</span>
          </button>
          {ttsManager.isSupported() && (
            <button
              type="button"
              onClick={handleSpeak}
              className="btn-wood inline-flex items-center gap-1.5 text-[11px] px-3 py-1 rounded-[3px] font-bold"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span>口上読み上げ</span>
            </button>
          )}
        </div>
      )}
    </motion.div>
  );
};

export default ChimeraDisplay;
