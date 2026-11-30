import React from 'react';
import { motion } from 'framer-motion';
import type { PartCard } from '../types';
import { resolveAssetUrl } from '../lib/assets';

interface PartCardProps {
  card: PartCard;
  selected?: boolean;
  onClick?: () => void;
  dimmed?: boolean;
  lightMode?: boolean;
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

const typeLabel: Record<string, string> = {
  right_arm: '右腕',
  body: '胴体',
  left_arm: '左腕',
  equipment: '装備',
};

const typeBadgeColor: Record<string, string> = {
  right_arm: 'bg-sky-900 text-sky-300',
  body: 'bg-amber-900 text-amber-300',
  left_arm: 'bg-emerald-900 text-emerald-300',
  equipment: 'bg-purple-900 text-purple-300',
};

const PartCardView: React.FC<PartCardProps> = ({ card, selected, onClick, dimmed, lightMode }) => {
  const formatStat = (val: number) => (card.type === 'equipment' && val >= 0 ? `+${val}` : `${val}`);
  const isAged = (card.agedTurns ?? 0) >= 3;

  return (
    <motion.div
      layout={!lightMode}
      whileHover={onClick && !lightMode ? { y: -4, scale: 1.04 } : undefined}
      whileTap={onClick && !lightMode ? { scale: 0.96 } : undefined}
      animate={{
        scale: selected ? 1.05 : 1,
        y: selected ? -4 : 0,
        opacity: dimmed ? 0.45 : 1,
      }}
      transition={lightMode ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 28 }}
      onClick={onClick}
      title={card.description}
      className={`
        relative flex-shrink-0 cursor-pointer rounded-lg overflow-hidden transition-colors duration-150
        border-2 bg-gray-900 select-none
        ${selected ? 'border-yellow-400 shadow-yellow-400/40 shadow-lg ring-2 ring-yellow-400/50' : isAged ? 'border-amber-400/80' : 'border-gray-600'}
        ${onClick ? 'hover:border-yellow-300' : ''}
        w-28
      `}
    >
      {/* 画像 */}
      <div className="w-full h-24 bg-gray-950 relative" style={lightMode ? undefined : getPartStyle(card)}>
        {lightMode && (
          <div className="w-full h-full flex items-center justify-center text-2xl bg-gray-900 text-gray-400">
            {card.type === 'equipment' ? '🗡️' : '🗿'}
          </div>
        )}
        <span className={`absolute top-1 left-1 text-[10px] font-bold px-1.5 py-0.5 rounded ${typeBadgeColor[card.type] ?? 'bg-gray-800 text-gray-200'}`}>
          {typeLabel[card.type] ?? card.type}
        </span>
        {isAged && (
          <span className="absolute top-1 right-1 text-[9px] font-black px-1 py-0.5 rounded bg-amber-500 text-black" title="手札で熟成！+100/+100">
            ✨秘蔵
          </span>
        )}
        {card.customFlag && !isAged && (
          <span className="absolute top-1 right-1 text-[9px] font-black px-1 py-0.5 rounded bg-pink-600 text-white">
            ⭐自作
          </span>
        )}
      </div>

      {/* カード情報 */}
      <div className="px-1.5 py-1.5">
        <div className="text-yellow-300 font-bold text-xs truncate">{card.partName}</div>
        <div className="text-gray-400 text-[10px] truncate">{card.originName}</div>
        <div className="flex justify-between gap-1 mt-1 text-xs font-bold">
          <span className="text-red-400">⚔️{formatStat(card.might)}</span>
          <span className="text-blue-400">🧠{formatStat(card.wisdom)}</span>
        </div>
        {card.effect ? (
          <div className="text-green-400 text-[10px] mt-1 truncate font-medium" title={card.effect}>
            ✨{card.effect}
          </div>
        ) : (
          <div className="text-gray-500 text-[10px] mt-1 truncate" title={card.description}>
            {card.description}
          </div>
        )}
      </div>
    </motion.div>
  );
};

export default PartCardView;
