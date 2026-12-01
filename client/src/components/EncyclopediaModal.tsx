import React, { useState } from 'react';
import { loadProfile, saveProfile, type PlayerProfile } from '../lib/profile';
import ChimeraDisplay from './ChimeraDisplay';
import GameIcon from './GameIcon';

interface EncyclopediaModalProps {
  onClose: () => void;
  onProfileChange?: (profile: PlayerProfile) => void;
}

const EncyclopediaModal: React.FC<EncyclopediaModalProps> = ({ onClose, onProfileChange }) => {
  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());

  const handleSelectTitle = (title: string) => {
    const next = { ...profile, activeTitle: title };
    saveProfile(next);
    setProfile(next);
    onProfileChange?.(next);
  };

  const winRate = profile.gamesPlayed > 0 ? Math.round((profile.wins / profile.gamesPlayed) * 100) : 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-3">
      <div className="wood-panel kenney-frame-ornate max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#5c4424]">
          <div>
            <h2 className="text-lg font-serif-jp font-extrabold text-[#ebd089] flex items-center gap-2">
              <GameIcon name="quill" className="w-5 h-5" />
              <span>偉人錬成図鑑・戦績帳</span>
            </h2>
            <p className="text-xs text-[#baa684] font-serif-jp">これまでに世に送り出したキメラ偉人と対局戦績の記録</p>
          </div>
          <button type="button" onClick={onClose} className="btn-wood text-xs font-bold px-3 py-1.5 rounded-[3px]">
            閉じる
          </button>
        </div>

        <div className="p-4 overflow-y-auto flex-1 flex flex-col gap-4">
          {/* 戦績サマリー銘板 */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {[
              { label: '対局数', value: `${profile.gamesPlayed}` },
              { label: '優勝数', value: `${profile.wins} (${winRate}%)` },
              { label: '総召喚数', value: `${profile.totalSummons}` },
              { label: '最高総合値', value: `${profile.highestTotal}` },
              { label: '討伐達成', value: `${profile.soloBossClears}` },
            ].map(stat => (
              <div key={stat.label} className="parchment-card rounded-[3px] p-2.5 text-center border border-[#8f6e3d]">
                <div className="text-[11px] font-serif-jp font-bold text-[#5c4630]">{stat.label}</div>
                <div className="text-lg font-num font-bold text-[#1d1208] mt-0.5">{stat.value}</div>
              </div>
            ))}
          </div>

          {/* 称号選択 */}
          <div className="parchment-panel rounded-[4px] p-3.5">
            <div className="text-xs font-serif-jp font-extrabold text-[#21160d] mb-2 flex items-center gap-1.5">
              <GameIcon name="laurel" className="w-4 h-4 text-[#78221a]" />
              <span>獲得済み称号（押して名乗る称号を切替）</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {profile.unlockedTitles.map(title => {
                const active = profile.activeTitle === title;
                return (
                  <button
                    key={title}
                    type="button"
                    onClick={() => handleSelectTitle(title)}
                    className={`text-xs font-serif-jp font-bold px-3 py-1 rounded-[3px] transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#7c221a] text-[#fbf2e1] border border-[#52130e]'
                        : 'bg-[#f8efe0] text-[#2b1d11] border border-[#9e7d4b] hover:border-[#5c3e1d]'
                    }`}
                  >
                    {active ? `◆ ${title}` : title}
                  </button>
                );
              })}
            </div>
          </div>

          {/* キメラ図鑑 */}
          <div>
            <div className="text-xs font-serif-jp font-bold text-[#ebd089] mb-2 flex items-center gap-1.5">
              <GameIcon name="scroll" className="w-4 h-4" />
              <span>召喚済みキメラ図録（最新 {profile.savedChimeras.length} / 30 体）</span>
            </div>
            {profile.savedChimeras.length === 0 ? (
              <div className="baize-mat rounded-[4px] p-8 text-center text-sm font-serif-jp text-[#c2cfc4]">
                まだ図録に記されたキメラがありません。対局卓や日替わり討伐戦で偉人を合体させましょう。
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {profile.savedChimeras.map(entry => (
                  <ChimeraDisplay key={entry.key} chimera={entry.chimera} showExportActions />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default EncyclopediaModal;
