import React from 'react';
import type { Chimera } from '../types';

interface ChimeraDisplayProps {
  chimera: Chimera;
  label?: string;
  highlight?: boolean;
  compact?: boolean;
}

const getPartStyle = (type: string, imageUrl: string): React.CSSProperties => {
  let backgroundPosition = 'center center';
  if (type === 'right_arm') backgroundPosition = 'left center';
  if (type === 'left_arm') backgroundPosition = 'right center';
  return {
    backgroundImage: `url(${imageUrl})`,
    backgroundSize: '300% 100%',
    backgroundPosition,
    backgroundRepeat: 'no-repeat',
  };
};

const ChimeraDisplay: React.FC<ChimeraDisplayProps> = ({ chimera, label, highlight, compact }) => {
  const partW = compact ? 'w-12 h-20' : 'w-20 h-32';

  return (
    <div className={`rounded-xl p-3 border-2 ${highlight ? 'border-yellow-400 bg-yellow-950/30 shadow-lg shadow-yellow-500/10' : 'border-gray-600 bg-gray-800/90'}`}>
      {label && <div className="text-center text-gray-400 text-xs mb-1 font-bold">{label}</div>}
      <div className={`text-center font-black ${compact ? 'text-xs' : 'text-base'} text-yellow-300 mb-1 tracking-wide`}>
        {chimera.name}
      </div>
      <div className={`text-center text-gray-300 ${compact ? 'text-[10px]' : 'text-xs'} leading-relaxed mb-2 px-1`}>
        「{chimera.description}」
      </div>

      {/* 3分割画像 + 装備 */}
      <div className="flex gap-0.5 justify-center items-center mb-2">
        <div className={`${partW} rounded-l border border-gray-700/80`} style={getPartStyle('right_arm', chimera.right.imageUrl)} />
        <div className={`${partW} border-y border-gray-700/80`} style={getPartStyle('body', chimera.body.imageUrl)} />
        <div className={`${partW} rounded-r border border-gray-700/80`} style={getPartStyle('left_arm', chimera.left.imageUrl)} />
        {chimera.equipment && (
          <div
            className={`${compact ? 'w-10 h-14' : 'w-14 h-20'} ml-1.5 rounded border border-purple-400 bg-gray-900 bg-cover bg-center flex-shrink-0`}
            style={{ backgroundImage: `url(${chimera.equipment.imageUrl})` }}
            title={`装備: ${chimera.equipment.partName}`}
          />
        )}
      </div>

      {/* ステータス */}
      <div className="flex justify-around bg-gray-900 rounded-lg py-1 px-2 text-xs">
        <span className="text-red-400 font-bold">⚔️ 武力 {chimera.stats.might}</span>
        <span className="text-blue-400 font-bold">🧠 知力 {chimera.stats.wisdom}</span>
        <span className="text-purple-400 font-bold">合計 {chimera.stats.total}</span>
      </div>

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
    </div>
  );
};

export default ChimeraDisplay;
