import React from 'react';
import { motion } from 'framer-motion';
import type { PartCard } from '../types';
import { resolveAssetUrl } from '../lib/assets';
import GameIcon from './GameIcon';

interface PartCardProps {
  card: PartCard;
  selected?: boolean;
  onClick?: () => void;
  dimmed?: boolean;
  lightMode?: boolean;
  compact?: boolean;
}

const getPartStyle = (card: PartCard): React.CSSProperties => {
  const url = resolveAssetUrl(card.imageUrl);
  if (card.type === 'equipment') {
    return {
      backgroundImage: `url(${url})`,
      backgroundSize: 'cover',
      backgroundPosition: 'center',
      backgroundRepeat: 'no-repeat',
    };
  }
  let backgroundPosition = 'center center';
  if (card.type === 'right_arm') backgroundPosition = 'left center';
  if (card.type === 'left_arm') backgroundPosition = 'right center';
  return {
    backgroundImage: `url(${url})`,
    backgroundSize: '300% 100%',
    backgroundPosition,
    backgroundRepeat: 'no-repeat',
  };
};

const TYPE_META: Record<
  PartCard['type'],
  { label: string; mark: string; headerBg: string; headerText: string }
> = {
  right_arm: {
    label: '右腕',
    mark: '◁',
    headerBg: 'bg-[#253b4a]',
    headerText: 'text-[#e8dfc8]',
  },
  body: {
    label: '胴体',
    mark: '◇',
    headerBg: 'bg-[#54381e]',
    headerText: 'text-[#f2e5c6]',
  },
  left_arm: {
    label: '左腕',
    mark: '▷',
    headerBg: 'bg-[#234232]',
    headerText: 'text-[#e6eedf]',
  },
  equipment: {
    label: '装備',
    mark: '❖',
    headerBg: 'bg-[#572229]',
    headerText: 'text-[#f4e2dc]',
  },
};

const PartCardView: React.FC<PartCardProps> = ({
  card,
  selected,
  onClick,
  dimmed,
  lightMode,
  compact = false,
}) => {
  const formatStat = (val: number) => (card.type === 'equipment' && val >= 0 ? `+${val}` : `${val}`);
  const isAged = (card.agedTurns ?? 0) >= 3;
  const meta = TYPE_META[card.type];

  return (
    <motion.div
      layout={!lightMode}
      whileHover={onClick && !lightMode ? { y: -7 } : undefined}
      whileTap={onClick && !lightMode ? { scale: 0.97 } : undefined}
      animate={{
        y: selected ? -10 : 0,
        opacity: dimmed ? 0.42 : 1,
      }}
      transition={lightMode ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 30 }}
      onClick={onClick}
      title={`${card.originName} — ${card.description}${card.effect ? `（効果: ${card.effect}）` : ''}`}
      className={`
        parchment-card relative flex-shrink-0 select-none rounded-[5px] overflow-hidden
        transition-shadow duration-150
        ${compact ? 'w-[104px]' : 'w-[118px] sm:w-[126px]'}
        ${onClick ? 'cursor-pointer' : ''}
        ${
          selected
            ? 'ring-2 ring-[#ebcb75] border-2 border-[#c89d42] shadow-[0_14px_24px_rgba(0,0,0,0.72),0_0_12px_rgba(235,203,117,0.45)] z-10'
            : isAged
            ? 'border-2 border-[#b88930]'
            : 'border border-[#755730] hover:border-[#c59b48]'
        }
      `}
    >
      {/* 部位ヘッダー帯 */}
      <div className={`flex items-center justify-between gap-1 px-1.5 py-0.5 text-[10px] tracking-wider ${meta.headerBg} ${meta.headerText}`}>
        <span className="font-bold whitespace-nowrap shrink-0">
          {meta.mark} {meta.label}
        </span>
        <span className="truncate opacity-85 text-[9px]">{card.originName}</span>
      </div>

      {/* 接続用カード名プレート（本家ソクラテスラ準拠で上部に大きく明朝体配置） */}
      <div className="px-1.5 py-1 text-center border-b border-[#bfa57a] bg-[#f7eed9]/80">
        <div className="font-serif-jp font-extrabold text-[12px] sm:text-[13px] leading-tight text-[#1c1208] truncate">
          {card.partName}
        </div>
      </div>

      {/* 肖像画フレーム */}
      <div
        className={`w-full ${compact ? 'h-[82px]' : 'h-[96px] sm:h-[104px]'} bg-[#140e09] relative border-b border-[#8c6d3f]`}
        style={lightMode ? undefined : getPartStyle(card)}
      >
        {lightMode && (
          <div className="w-full h-full flex flex-col items-center justify-center bg-[#1e150e] text-[#cbb386] gap-1">
            <GameIcon name={card.type === 'equipment' ? 'katana' : 'columns'} className="w-6 h-6 opacity-75" />
            <span className="text-[10px] font-serif-jp">{card.originName}</span>
          </div>
        )}
        {/* 内側金縁ヘアライン */}
        <div className="pointer-events-none absolute inset-[3px] border border-[#d6b36a]/35" />

        {isAged && (
          <span
            className="absolute top-1 right-1 text-[9px] font-bold px-1.5 py-0.5 rounded-[2px] bg-[#8f6518] text-[#fbf3df] border border-[#ebd089] shadow"
            title="手札熟成ボーナス +100/+100"
          >
            秘蔵
          </span>
        )}
        {card.customFlag && !isAged && (
          <span className="absolute top-1 right-1 text-[9px] font-bold px-1.5 py-0.5 rounded-[2px] bg-[#7c221c] text-[#f9ece8] border border-[#d68a7c]">
            特注
          </span>
        )}
      </div>

      {/* 効果・解説文欄 */}
      <div className="px-1.5 py-1 min-h-[34px] flex items-center justify-center text-center border-b border-[#cbb388]/70 bg-[#efe2c4]/65">
        {card.effect ? (
          <div className="text-[9.5px] leading-[1.25] font-bold text-[#78221a] line-clamp-2">
            【効果】{card.effect}
          </div>
        ) : (
          <div className="text-[9.5px] leading-[1.25] font-serif-jp text-[#3b2a18] line-clamp-2">
            {card.description}
          </div>
        )}
      </div>

      {/* 武力 / 知力 刻印フッター */}
      <div className="grid grid-cols-2 divide-x divide-[#bfa57a] bg-[#e5d3ae] text-[11px]">
        <div className="flex items-center justify-center gap-1 py-1 text-[#8c2219] font-bold">
          <GameIcon name="swords" className="w-3 h-3 opacity-90" />
          <span className="font-num tracking-tight">{formatStat(card.might)}</span>
        </div>
        <div className="flex items-center justify-center gap-1 py-1 text-[#1c4469] font-bold">
          <GameIcon name="owl" className="w-3 h-3 opacity-90" />
          <span className="font-num tracking-tight">{formatStat(card.wisdom)}</span>
        </div>
      </div>
    </motion.div>
  );
};

export default PartCardView;
