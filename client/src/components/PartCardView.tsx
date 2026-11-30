import React from 'react';
import { motion } from 'framer-motion';
import { Swords, Brain, Sparkles, Check, Shield } from 'lucide-react';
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

const typeMeta: Record<string, { label: string; badge: string; accent: string }> = {
  right_arm: {
    label: '右腕',
    badge: 'bg-sky-950/90 text-sky-200 border-sky-400/50',
    accent: 'from-sky-400/35 to-transparent',
  },
  body: {
    label: '胴体',
    badge: 'bg-amber-950/90 text-amber-200 border-amber-400/60',
    accent: 'from-amber-400/40 to-transparent',
  },
  left_arm: {
    label: '左腕',
    badge: 'bg-emerald-950/90 text-emerald-200 border-emerald-400/50',
    accent: 'from-emerald-400/35 to-transparent',
  },
  equipment: {
    label: '装備',
    badge: 'bg-rose-950/90 text-rose-200 border-rose-400/50',
    accent: 'from-rose-400/35 to-transparent',
  },
};

const PartCardView: React.FC<PartCardProps> = ({ card, selected, onClick, dimmed, lightMode }) => {
  const formatStat = (val: number) => (card.type === 'equipment' && val >= 0 ? `+${val}` : `${val}`);
  const isAged = (card.agedTurns ?? 0) >= 3;
  const meta = typeMeta[card.type] ?? {
    label: card.type,
    badge: 'bg-stone-900 text-stone-200 border-stone-500/40',
    accent: 'from-amber-400/30 to-transparent',
  };

  return (
    <motion.div
      layout={!lightMode}
      whileHover={onClick && !lightMode ? { y: -8, scale: 1.04 } : undefined}
      whileTap={onClick && !lightMode ? { scale: 0.96 } : undefined}
      animate={{
        scale: selected ? 1.05 : 1,
        y: selected ? -8 : 0,
        opacity: dimmed ? 0.42 : 1,
      }}
      transition={lightMode ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 26 }}
      onClick={onClick}
      title={`${card.originName} — ${card.description}${card.effect ? ` [${card.effect}]` : ''}`}
      className={`
        tcg-card relative flex-shrink-0 cursor-pointer rounded-xl select-none w-[7.5rem]
        ${selected ? 'tcg-card-selected' : isAged ? 'border-amber-300/80' : ''}
      `}
    >
      {/* 上端の微細アクセントライン */}
      <div className={`h-1 w-full bg-gradient-to-r ${meta.accent}`} />

      {/* ポートレート窓 */}
      <div className="p-1.5 pb-1">
        <div
          className="w-full h-[5.75rem] rounded-lg bg-stone-950 relative overflow-hidden border border-amber-200/20 shadow-inner"
          style={lightMode ? undefined : getPartStyle(card)}
        >
          {lightMode && (
            <div className="w-full h-full flex items-center justify-center bg-stone-900 text-amber-200/60">
              <Shield className="w-6 h-6" />
            </div>
          )}
          <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-black/80 via-black/30 to-transparent pointer-events-none" />

          <span
            className={`absolute top-1 left-1 text-[10px] font-bold px-1.5 py-0.5 rounded border backdrop-blur-xs ${meta.badge}`}
          >
            {meta.label}
          </span>

          {selected && (
            <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-amber-400 text-stone-950 flex items-center justify-center shadow">
              <Check className="w-3.5 h-3.5 stroke-[3]" />
            </span>
          )}

          {!selected && isAged && (
            <span
              className="absolute top-1 right-1 text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-300 text-stone-950 shadow"
              title="手札で熟成！+100/+100"
            >
              秘蔵
            </span>
          )}

          {!selected && card.customFlag && !isAged && (
            <span className="absolute top-1 right-1 text-[9px] font-black px-1.5 py-0.5 rounded bg-rose-600 text-white shadow">
              自作
            </span>
          )}

          <div className="absolute bottom-1 left-1.5 right-1.5 text-[10px] text-amber-100/90 font-medium truncate">
            {card.originName}
          </div>
        </div>
      </div>

      {/* 銘板エリア */}
      <div className="px-2 pb-2 pt-0.5">
        <div className="font-display text-amber-200 font-bold text-[13px] leading-tight truncate tracking-wide">
          {card.partName}
        </div>

        {/* 武力・知力プレート */}
        <div className="mt-1.5 grid grid-cols-2 gap-1 bg-black/45 border border-amber-200/15 rounded-md px-1.5 py-1 text-[11px] font-bold">
          <span className="flex items-center gap-0.5 text-rose-300">
            <Swords className="w-3 h-3 flex-shrink-0 text-rose-400" />
            {formatStat(card.might)}
          </span>
          <span className="flex items-center justify-end gap-0.5 text-sky-300">
            <Brain className="w-3 h-3 flex-shrink-0 text-sky-400" />
            {formatStat(card.wisdom)}
          </span>
        </div>

        {card.effect ? (
          <div
            className="mt-1.5 flex items-center gap-1 text-emerald-300 text-[10px] font-bold bg-emerald-950/50 border border-emerald-500/30 rounded px-1.5 py-0.5 truncate"
            title={card.effect}
          >
            <Sparkles className="w-2.5 h-2.5 flex-shrink-0" />
            <span className="truncate">{card.effect}</span>
          </div>
        ) : (
          <div className="mt-1.5 text-stone-400 text-[10px] truncate px-0.5" title={card.description}>
            {card.description}
          </div>
        )}
      </div>
    </motion.div>
  );
};

export default PartCardView;
