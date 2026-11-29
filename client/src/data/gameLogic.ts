import type { Chimera, GrailCard, PartCard, BattleResultData, EffectType } from '../types';

function collectEffects(c: Chimera): Array<{ type: EffectType; value: number }> {
  const list: Array<{ type: EffectType; value: number }> = [];
  if (c.body.effectType) {
    list.push({ type: c.body.effectType, value: c.body.effectValue ?? 0 });
  }
  if (c.equipment?.effectType) {
    list.push({ type: c.equipment.effectType, value: c.equipment.effectValue ?? 0 });
  }
  return list;
}

function calcBaseStats(right: PartCard, body: PartCard, left: PartCard, equipment?: PartCard | null) {
  const might = Math.max(0, right.might + body.might + left.might + (equipment?.might ?? 0));
  const wisdom = Math.max(0, right.wisdom + body.wisdom + left.wisdom + (equipment?.wisdom ?? 0));
  return { might, wisdom };
}

function applySelfEffects(
  baseMight: number,
  baseWisdom: number,
  effects: Array<{ type: EffectType; value: number }>
): { might: number; wisdom: number } {
  let might = baseMight;
  let wisdom = baseWisdom;

  for (const eff of effects) {
    if (eff.type === 'wisdom_boost') wisdom += eff.value;
    if (eff.type === 'might_boost') might += eff.value;
    if (eff.type === 'both_boost') {
      might += eff.value;
      wisdom += eff.value;
    }
  }
  for (const eff of effects) {
    if (eff.type === 'swap_stats') {
      [might, wisdom] = [wisdom, might];
    }
  }
  return { might: Math.max(0, might), wisdom: Math.max(0, wisdom) };
}

export function buildChimera(
  right: PartCard,
  body: PartCard,
  left: PartCard,
  equipment?: PartCard | null
): Chimera {
  const base = calcBaseStats(right, body, left, equipment);
  const dummy: Chimera = {
    right,
    body,
    left,
    equipment: equipment ?? null,
    name: `${right.partName}${body.partName}${left.partName}`,
    description: equipment
      ? `${right.description}${equipment.description}${body.description}${left.description}`
      : `${right.description}${body.description}${left.description}`,
    stats: { might: base.might, wisdom: base.wisdom, total: base.might + base.wisdom },
    einsteinUsed: false,
  };
  const applied = applySelfEffects(base.might, base.wisdom, collectEffects(dummy));
  dummy.stats = {
    might: applied.might,
    wisdom: applied.wisdom,
    total: applied.might + applied.wisdom,
  };
  return dummy;
}

// 未使用警告防止のためプレビューやローカル確認でも使えるよう残す
export type { BattleResultData, GrailCard };
