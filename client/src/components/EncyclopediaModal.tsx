import React, { useState } from 'react';
import { loadProfile, saveProfile, type PlayerProfile } from '../lib/profile';
import ChimeraDisplay from './ChimeraDisplay';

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

  const winRate = profile.gamesPlayed > 0
    ? Math.round((profile.wins / profile.gamesPlayed) * 100)
    : 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3">
      <div className="brass-panel rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden text-white">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-amber-200/15 bg-black/40">
          <div>
            <h2 className="font-display text-lg font-extrabold text-amber-200">キメラ図鑑・戦績・称号</h2>
            <p className="text-xs text-stone-400">これまでに召喚した偉人たちとあなたの戦績</p>
          </div>
          <button onClick={onClose} className="bg-stone-800 hover:bg-stone-700 border border-stone-600 text-xs font-bold px-3 py-1.5 rounded-lg">
            閉じる
          </button>
        </div>

        <div className="p-4 overflow-y-auto flex-1 flex flex-col gap-4">
          {/* 戦績サマリー */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <div className="bg-black/40 border border-amber-200/15 rounded-xl p-3 text-center">
              <div className="text-xs text-stone-400">対戦数</div>
              <div className="text-xl font-black text-white">{profile.gamesPlayed}</div>
            </div>
            <div className="bg-black/40 border border-amber-200/15 rounded-xl p-3 text-center">
              <div className="text-xs text-stone-400">勝利数</div>
              <div className="text-xl font-black text-amber-300">{profile.wins} ({winRate}%)</div>
            </div>
            <div className="bg-black/40 border border-amber-200/15 rounded-xl p-3 text-center">
              <div className="text-xs text-stone-400">総召喚数</div>
              <div className="text-xl font-black text-sky-300">{profile.totalSummons}</div>
            </div>
            <div className="bg-black/40 border border-amber-200/15 rounded-xl p-3 text-center">
              <div className="text-xs text-stone-400">最高総合値</div>
              <div className="text-xl font-black text-amber-200">{profile.highestTotal}</div>
            </div>
            <div className="bg-black/40 border border-amber-200/15 rounded-xl p-3 text-center">
              <div className="text-xs text-stone-400">ソロ討伐</div>
              <div className="text-xl font-black text-emerald-300">{profile.soloBossClears}</div>
            </div>
          </div>

          {/* 称号選択 */}
          <div className="bg-black/35 rounded-xl p-3 border border-amber-200/15">
            <div className="text-xs font-bold text-amber-300 mb-2">
              解除済み称号（クリックで装備中称号を切替）
            </div>
            <div className="flex flex-wrap gap-2">
              {profile.unlockedTitles.map(title => {
                const active = profile.activeTitle === title;
                return (
                  <button
                    key={title}
                    onClick={() => handleSelectTitle(title)}
                    className={`text-xs font-bold px-3 py-1 rounded-full border transition-colors ${
                      active
                        ? 'bg-amber-400 text-stone-950 border-amber-200'
                        : 'bg-stone-900 text-stone-300 border-stone-700 hover:border-amber-400/60'
                    }`}
                  >
                    {active ? `★ ${title}` : title}
                  </button>
                );
              })}
            </div>
          </div>

          {/* キメラ図鑑 */}
          <div>
            <div className="text-xs font-bold text-stone-300 mb-2">
              召喚済みキメラ図鑑（最新 {profile.savedChimeras.length} / 30 件）
            </div>
            {profile.savedChimeras.length === 0 ? (
              <div className="bg-black/35 border border-stone-800 rounded-xl p-8 text-center text-sm text-stone-400">
                まだ召喚されたキメラがありません。対戦やソロ討伐で偉人を合体させよう！
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {profile.savedChimeras.map(entry => (
                  <ChimeraDisplay
                    key={entry.key}
                    chimera={entry.chimera}
                    showExportActions
                  />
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
