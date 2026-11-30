import type { Chimera } from '../types';

const PROFILE_KEY = 'socratesla_player_profile_v1';
const LIGHT_MODE_KEY = 'socratesla_light_mode';

export interface PlayerProfile {
  gamesPlayed: number;
  wins: number;
  totalSummons: number;
  highestTotal: number;
  soloBossClears: number;
  lastSoloClearDate: string | null;
  unlockedTitles: string[];
  activeTitle: string;
  savedChimeras: Array<{
    key: string;
    chimera: Chimera;
    createdAt: number;
  }>;
}

const DEFAULT_PROFILE: PlayerProfile = {
  gamesPlayed: 0,
  wins: 0,
  totalSummons: 0,
  highestTotal: 0,
  soloBossClears: 0,
  lastSoloClearDate: null,
  unlockedTitles: ['駆け出し召喚師'],
  activeTitle: '駆け出し召喚師',
  savedChimeras: [],
};

export function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return { ...DEFAULT_PROFILE };
    const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
    return {
      ...DEFAULT_PROFILE,
      ...parsed,
      unlockedTitles: Array.isArray(parsed.unlockedTitles) && parsed.unlockedTitles.length > 0
        ? parsed.unlockedTitles
        : DEFAULT_PROFILE.unlockedTitles,
      savedChimeras: Array.isArray(parsed.savedChimeras) ? parsed.savedChimeras : [],
    };
  } catch {
    return { ...DEFAULT_PROFILE };
  }
}

export function saveProfile(profile: PlayerProfile) {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // 容量制限時は無視
  }
}

function addTitle(profile: PlayerProfile, title: string) {
  if (!profile.unlockedTitles.includes(title)) {
    profile.unlockedTitles.push(title);
  }
}

export function recordSummonedChimera(chimera: Chimera): PlayerProfile {
  const profile = loadProfile();
  profile.totalSummons += 1;
  if (chimera.stats.total > profile.highestTotal) {
    profile.highestTotal = chimera.stats.total;
  }

  if (chimera.badges?.includes('👑 完全体')) addTitle(profile, '完全体召喚師');
  if (chimera.badges?.includes('💪 脳筋の極み')) addTitle(profile, '筋肉の哲学者');
  if (chimera.badges?.includes('🎓 叡智の怪物')) addTitle(profile, '真理の探究者');
  if (chimera.stats.total >= 4000) addTitle(profile, '神話級クリエイター');
  if (chimera.stats.total % 100 === 77) addTitle(profile, '豪運77の申し子');

  const key = `${chimera.right.id}-${chimera.body.id}-${chimera.left.id}-${chimera.equipment?.id ?? 'none'}`;
  const deduped = profile.savedChimeras.filter(item => item.key !== key);
  deduped.unshift({ key, chimera, createdAt: Date.now() });
  profile.savedChimeras = deduped.slice(0, 30);

  saveProfile(profile);
  return profile;
}

export function recordGameFinished(won: boolean): PlayerProfile {
  const profile = loadProfile();
  profile.gamesPlayed += 1;
  if (won) {
    profile.wins += 1;
    addTitle(profile, '聖杯の覇者');
    if (profile.wins >= 5) addTitle(profile, '伝説のキメラマスター');
  }
  saveProfile(profile);
  return profile;
}

export function recordSoloBossClear(dateStr: string): PlayerProfile {
  const profile = loadProfile();
  profile.soloBossClears += 1;
  profile.lastSoloClearDate = dateStr;
  addTitle(profile, '歴史ボス討伐者');
  saveProfile(profile);
  return profile;
}

export function isLightModeEnabled(): boolean {
  return localStorage.getItem(LIGHT_MODE_KEY) === 'true';
}

export function setLightModeEnabled(val: boolean) {
  localStorage.setItem(LIGHT_MODE_KEY, String(val));
}
