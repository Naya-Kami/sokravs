import type { BotPersonality, Chimera, GrailCard, PartCard, Player, Room } from './types';
import { buildChimera } from './gameLogic';

export interface ChosenParts {
  right: PartCard;
  body: PartCard;
  left: PartCard;
  equipment: PartCard | null;
}

function scoreChimeraForGrail(chimera: Chimera, grail: GrailCard | null, personality: BotPersonality): number {
  if (personality === 'chaos') {
    // カオス性格は文字数や見た目ネタを好む
    return chimera.name.length * 120 + (chimera.synergies?.length ?? 0) * 300 + Math.random() * 400;
  }

  const m = chimera.stats.might;
  const w = chimera.stats.wisdom;

  if (!grail) return m + w;

  switch (grail.ruleType) {
    case 'highest_might':
    case 'no_effect_might':
      return m + (personality === 'brawn' ? 200 : 0);
    case 'highest_wisdom':
    case 'no_effect_wisdom':
      return w + (personality === 'wisdom' ? 200 : 0);
    case 'lowest_might':
      return -m;
    case 'lowest_wisdom':
      return -w;
    case 'name_length':
      return chimera.name.length * 300;
    case 'lucky_seven':
      return -Math.abs(((m + w) % 100) - 77);
    default:
      return m + w + (personality === 'brawn' ? m * 0.1 : w * 0.1);
  }
}

export function chooseSummonParts(
  hand: PartCard[],
  grail: GrailCard | null,
  personality: BotPersonality = 'brawn',
  options?: { applySynergies?: boolean; applyAging?: boolean }
): ChosenParts | null {
  const rights = hand.filter(c => c.type === 'right_arm');
  const bodies = hand.filter(c => c.type === 'body');
  const lefts = hand.filter(c => c.type === 'left_arm');
  const equips = hand.filter(c => c.type === 'equipment');

  if (rights.length === 0 || bodies.length === 0 || lefts.length === 0) {
    return null;
  }

  const equipCandidates: Array<PartCard | null> = [null, ...equips];
  let best: ChosenParts | null = null;
  let bestScore = -Infinity;

  for (const r of rights) {
    for (const b of bodies) {
      for (const l of lefts) {
        for (const eq of equipCandidates) {
          const chimera = buildChimera(r, b, l, eq, options);
          const score = scoreChimeraForGrail(chimera, grail, personality);
          if (score > bestScore) {
            bestScore = score;
            best = { right: r, body: b, left: l, equipment: eq };
          }
        }
      }
    }
  }

  return best;
}

export function chooseTargetPlayer(room: Room, attacker: Player): Player | null {
  const candidates = room.players.filter(p => p.id !== attacker.id);
  if (candidates.length === 0) return null;
  // 殿堂入りが多い相手や手札が少ない相手を優先ターゲットにする
  const sorted = [...candidates].sort((a, b) => {
    const hallDiff = b.hallOfFame.length - a.hallOfFame.length;
    if (hallDiff !== 0) return hallDiff;
    return a.hand.length - b.hand.length;
  });
  return sorted[0] ?? null;
}

export function chooseBestStealPart(parts: PartCard[], grail: GrailCard | null): PartCard | null {
  if (parts.length === 0) return null;
  const sorted = [...parts].sort((a, b) => {
    const scoreOf = (p: PartCard) => {
      if (grail?.ruleType === 'highest_wisdom' || grail?.ruleType === 'no_effect_wisdom') return p.wisdom;
      if (grail?.ruleType === 'lowest_might') return -p.might;
      if (grail?.ruleType === 'lowest_wisdom') return -p.wisdom;
      return p.might + p.wisdom;
    };
    return scoreOf(b) - scoreOf(a);
  });
  return sorted[0] ?? parts[0];
}
