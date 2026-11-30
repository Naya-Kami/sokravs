import type { Chimera, GrailCard, PartCard, BattleResultData, EffectType } from './types';

// キメラが持つ特殊効果（胴体・装備）を列挙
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

// 素のステータス合計（装備の数値修正はパーツ基本値として合算）
function calcBaseStats(right: PartCard, body: PartCard, left: PartCard, equipment?: PartCard | null) {
  const might = Math.max(0, right.might + body.might + left.might + (equipment?.might ?? 0));
  const wisdom = Math.max(0, right.wisdom + body.wisdom + left.wisdom + (equipment?.wisdom ?? 0));
  return { might, wisdom };
}

// 自己バフ効果適用（プレビュー表示および通常時用）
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

// -------------------------------------------------------
// キメラ組み立て（表示・プレビュー用のステータス計算）
// -------------------------------------------------------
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

// -------------------------------------------------------
// バトル判定（聖杯・無効化・全特殊効果を厳密に適用）
// -------------------------------------------------------
export function resolveBattle(
  attackerChimera: Chimera,
  defenderChimera: Chimera,
  grail: GrailCard,
  attackerName: string,
  defenderName: string
): BattleResultData {
  const log: string[] = [];

  const isNoEffectGrail = grail.ruleType === 'no_effect_might' || grail.ruleType === 'no_effect_wisdom';
  const aEffects = collectEffects(attackerChimera);
  const dEffects = collectEffects(defenderChimera);

  const dHasCancel = !isNoEffectGrail && dEffects.some(e => e.type === 'cancel_effect');
  const aHasCancel = !isNoEffectGrail && aEffects.some(e => e.type === 'cancel_effect');

  const aEffectsActive = !isNoEffectGrail && !dHasCancel;
  const dEffectsActive = !isNoEffectGrail && !aHasCancel;

  if (isNoEffectGrail) {
    log.push(`聖杯「${grail.name}」の効果により、双方の特殊効果は無効化！`);
  } else {
    if (dHasCancel) log.push(`${defenderName} の効果発動！${attackerName} の特殊効果を無効化！`);
    if (aHasCancel) log.push(`${attackerName} の効果発動！${defenderName} の特殊効果を無効化！`);
  }

  // 素のステータスから再計算
  const aBase = calcBaseStats(attackerChimera.right, attackerChimera.body, attackerChimera.left, attackerChimera.equipment);
  const dBase = calcBaseStats(defenderChimera.right, defenderChimera.body, defenderChimera.left, defenderChimera.equipment);

  let { might: aM, wisdom: aW } = aEffectsActive
    ? applySelfEffects(aBase.might, aBase.wisdom, aEffects)
    : aBase;
  let { might: dM, wisdom: dW } = dEffectsActive
    ? applySelfEffects(dBase.might, dBase.wisdom, dEffects)
    : dBase;

  // 相手への弱体化効果
  if (aEffectsActive) {
    for (const eff of aEffects) {
      if (eff.type === 'might_reduce') {
        dM = Math.max(0, dM - eff.value);
        log.push(`${attackerName} の効果: ${defenderName} の武力-${eff.value} (→${dM})`);
      }
      if (eff.type === 'wisdom_reduce') {
        dW = Math.max(0, dW - eff.value);
        log.push(`${attackerName} の効果: ${defenderName} の知力-${eff.value} (→${dW})`);
      }
    }
  }
  if (dEffectsActive) {
    for (const eff of dEffects) {
      if (eff.type === 'might_reduce') {
        aM = Math.max(0, aM - eff.value);
        log.push(`${defenderName} の効果: ${attackerName} の武力-${eff.value} (→${aM})`);
      }
      if (eff.type === 'wisdom_reduce') {
        aW = Math.max(0, aW - eff.value);
        log.push(`${defenderName} の効果: ${attackerName} の知力-${eff.value} (→${aW})`);
      }
    }
  }

  let aScore = 0;
  let dScore = 0;
  let aDisplayScore = 0;
  let dDisplayScore = 0;
  let ruleDesc = '';

  switch (grail.ruleType) {
    case 'highest_might':
    case 'no_effect_might':
      aScore = aM; dScore = dM;
      aDisplayScore = aM; dDisplayScore = dM;
      ruleDesc = `武力勝負: ${attackerName}[${aM}] vs ${defenderName}[${dM}]`;
      break;
    case 'highest_wisdom':
    case 'no_effect_wisdom':
      aScore = aW; dScore = dW;
      aDisplayScore = aW; dDisplayScore = dW;
      ruleDesc = `知力勝負: ${attackerName}[${aW}] vs ${defenderName}[${dW}]`;
      break;
    case 'highest_total':
      aScore = aM + aW; dScore = dM + dW;
      aDisplayScore = aScore; dDisplayScore = dScore;
      ruleDesc = `合計値勝負: ${attackerName}[${aScore}] vs ${defenderName}[${dScore}]`;
      break;
    case 'lowest_might':
      aScore = -aM; dScore = -dM;
      aDisplayScore = aM; dDisplayScore = dM;
      ruleDesc = `反転武力勝負(低い方が勝ち): ${attackerName}[${aM}] vs ${defenderName}[${dM}]`;
      break;
    case 'lowest_wisdom':
      aScore = -aW; dScore = -dW;
      aDisplayScore = aW; dDisplayScore = dW;
      ruleDesc = `反転知力勝負(低い方が勝ち): ${attackerName}[${aW}] vs ${defenderName}[${dW}]`;
      break;
  }
  log.push(ruleDesc);

  let winner: BattleResultData['winner'];

  if (aScore > dScore) {
    // 防御側が「最初の敗北を引き分けに」効果を持つ場合
    const dDrawOnDefeat = dEffectsActive && !defenderChimera.einsteinUsed && dEffects.some(e => e.type === 'draw_on_defeat');
    if (dDrawOnDefeat) {
      defenderChimera.einsteinUsed = true;
      log.push(`${defenderName} の特殊効果発動！最初の敗北を引き分けにした！`);
      winner = 'draw';
    } else {
      log.push(`⚔️ ${attackerName} の「${attackerChimera.name}」の勝利！`);
      winner = 'attacker';
    }
  } else if (dScore > aScore) {
    // 攻撃側が「最初の敗北を引き分けに」効果を持つ場合
    const aDrawOnDefeat = aEffectsActive && !attackerChimera.einsteinUsed && aEffects.some(e => e.type === 'draw_on_defeat');
    if (aDrawOnDefeat) {
      attackerChimera.einsteinUsed = true;
      log.push(`${attackerName} の特殊効果発動！最初の敗北を引き分けにした！`);
      winner = 'draw';
    } else {
      log.push(`🛡️ ${defenderName} の「${defenderChimera.name}」の勝利！`);
      winner = 'defender';
    }
  } else {
    log.push('引き分け！');
    winner = 'draw';
  }

  const now = Date.now();
  return {
    id: `battle-${now}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: now,
    attackerName,
    defenderName,
    attackerChimera,
    defenderChimera,
    winner,
    log,
    breakdown: {
      grailName: grail.name,
      grailRuleType: grail.ruleType,
      grailDescription: grail.description,
      attackerBase: aBase,
      defenderBase: dBase,
      attackerFinal: { might: aM, wisdom: aW },
      defenderFinal: { might: dM, wisdom: dW },
      attackerScore: aDisplayScore,
      defenderScore: dDisplayScore,
      effectsNegatedByGrail: isNoEffectGrail,
      attackerEffectsNegated: !aEffectsActive,
      defenderEffectsNegated: !dEffectsActive,
    },
  };
}
