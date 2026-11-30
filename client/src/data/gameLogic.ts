import type { Chimera, GrailCard, PartCard, BattleResultData, EffectType } from '../types';

export interface BuildChimeraOptions {
  applySynergies?: boolean;
  applyAging?: boolean;
  isBluff?: boolean;
  shout?: string;
  summonerId?: string;
}

interface SynergyDef {
  id: string;
  label: string;
  members: string[];
  minCount: number;
  mightBonus: number;
  wisdomBonus: number;
}

const SYNERGY_GROUPS: SynergyDef[] = [
  { id: 'sengoku', label: '戦国三英傑', members: ['織田信長', '豊臣秀吉', '徳川家康'], minCount: 2, mightBonus: 200, wisdomBonus: 200 },
  { id: 'bakumatsu', label: '幕末・黒船開国', members: ['坂本龍馬', 'ペリー'], minCount: 2, mightBonus: 250, wisdomBonus: 150 },
  { id: 'ancient', label: '古代地中海', members: ['ソクラテス', 'クレオパトラ', 'カエサル'], minCount: 2, mightBonus: 150, wisdomBonus: 250 },
  { id: 'science', label: '科学の革命', members: ['アインシュタイン', 'ガリレオ', 'ダ・ヴィンチ'], minCount: 2, mightBonus: 0, wisdomBonus: 350 },
  { id: 'france', label: 'フランス革命組', members: ['ナポレオン', 'ジャンヌ', 'アントワネット'], minCount: 2, mightBonus: 250, wisdomBonus: 250 },
  { id: 'japan_mystic', label: '和の神秘と剣', members: ['卑弥呼', '安倍晴明', '宮本武蔵'], minCount: 2, mightBonus: 200, wisdomBonus: 200 },
];

const RIGHT_PREFIX: Record<string, string> = {
  ソクラテス: '無知の知・',
  織田信長: '第六天魔王・',
  クレオパトラ: '絶世の・',
  アインシュタイン: '相対性・',
  ナポレオン: '不可能無き・',
  坂本龍馬: '夜明けの・',
  宮本武蔵: '二天一流・',
  カエサル: 'ルビコン・',
  ジャンヌ: '聖女の・',
  'ダ・ヴィンチ': '万能の・',
  アントワネット: '薔薇の・',
  卑弥呼: '邪馬台・',
  'チンギス・ハン': '蒼き狼・',
  モーツァルト: '鎮魂の・',
  豊臣秀吉: '一夜城・',
  ガリレオ: '地動説・',
  徳川家康: '鳴くまで待つ・',
  ナイチンゲール: '白衣の・',
  安倍晴明: '式神招来・',
  ペリー: '黒船・',
};

const BODY_CORE: Record<string, string> = {
  ソクラテス: '問答無用',
  織田信長: '本能寺炎上',
  クレオパトラ: '毒蛇の抱擁',
  アインシュタイン: 'E=mc²',
  ナポレオン: '皇帝進撃',
  坂本龍馬: '大政奉還',
  宮本武蔵: '巌流島一閃',
  カエサル: '賽は投げられた',
  ジャンヌ: 'オルレアン解放',
  'ダ・ヴィンチ': 'モナリザ閃光',
  アントワネット: 'お菓子砲',
  卑弥呼: '鬼道呪術',
  'チンギス・ハン': '草原大帝国',
  モーツァルト: '魔笛交響曲',
  豊臣秀吉: '天下統一',
  ガリレオ: '星界の観測',
  徳川家康: '泰平のタヌキ',
  ナイチンゲール: '統計救護陣',
  安倍晴明: '五芒星結界',
  ペリー: '開国砲撃',
};

const LEFT_SUFFIX: Record<string, string> = {
  ソクラテス: '毒杯フィニッシュ',
  織田信長: '鉄砲三段撃ち',
  クレオパトラ: '黄金の誘惑',
  アインシュタイン: '光速ブレイク',
  ナポレオン: '砲兵一斉射',
  坂本龍馬: '維新スラッシュ',
  宮本武蔵: '五輪奥義',
  カエサル: '征服宣言',
  ジャンヌ: '聖旗突撃',
  'ダ・ヴィンチ': '鏡文字の秘術',
  アントワネット: 'ギロチン・フィナーレ',
  卑弥呼: '金印封印',
  'チンギス・ハン': '騎馬大突撃',
  モーツァルト: 'レクイエム',
  豊臣秀吉: '醍醐の花吹雪',
  ガリレオ: 'ピサの落下撃',
  徳川家康: '天ぷらカウンター',
  ナイチンゲール: 'ランプ・ヒール',
  安倍晴明: '陰陽反転撃',
  ペリー: '条約締結インパクト',
};

export function generateUltimateName(right: PartCard, body: PartCard, left: PartCard, equipment?: PartCard | null): string {
  const p = RIGHT_PREFIX[right.originName] ?? `${right.originName}流・`;
  const c = BODY_CORE[body.originName] ?? body.originName;
  const s = LEFT_SUFFIX[left.originName] ?? `${left.originName}撃`;
  const eq = equipment ? `【${equipment.partName.replace(/【|】/g, '')}】` : '';
  return `${eq}${p}${c}${s}`;
}

export function detectSynergies(right: PartCard, body: PartCard, left: PartCard): {
  labels: string[];
  mightBonus: number;
  wisdomBonus: number;
} {
  const labels: string[] = [];
  let mightBonus = 0;
  let wisdomBonus = 0;

  if (right.originName === body.originName && body.originName === left.originName) {
    labels.push(`完全復活【${right.originName}】(+400/+400)`);
    mightBonus += 400;
    wisdomBonus += 400;
  }

  const uniqueOrigins = new Set([right.originName, body.originName, left.originName]);
  for (const group of SYNERGY_GROUPS) {
    const matched = group.members.filter(m => uniqueOrigins.has(m));
    if (matched.length >= group.minCount) {
      labels.push(`${group.label}(+${group.mightBonus}/+${group.wisdomBonus})`);
      mightBonus += group.mightBonus;
      wisdomBonus += group.wisdomBonus;
    }
  }

  return { labels, mightBonus, wisdomBonus };
}

export function detectBadges(
  right: PartCard,
  body: PartCard,
  left: PartCard,
  equipment: PartCard | null | undefined,
  might: number,
  wisdom: number,
  name: string,
  description: string
): string[] {
  const badges: string[] = [];
  const origins = new Set([right.originName, body.originName, left.originName]);
  if (origins.size === 1) badges.push('👑 完全体');
  if (origins.size === 3) badges.push('🌀 時空崩壊キメラ');
  if (might - wisdom >= 1400) badges.push('💪 脳筋の極み');
  if (wisdom - might >= 1400) badges.push('🎓 叡智の怪物');
  if (Math.abs(might - wisdom) <= 300 && might + wisdom >= 3000) badges.push('⚖️ 文武両道');
  if (name.length >= 16) badges.push('📖 ラノベ級長名');
  if (/死|消えた|噛まれて|露|散った|流された/.test(description)) badges.push('💀 死亡フラグ満開');
  if ((right.agedTurns ?? 0) >= 3 || (body.agedTurns ?? 0) >= 3 || (left.agedTurns ?? 0) >= 3 || (equipment?.agedTurns ?? 0) >= 3) {
    badges.push('✨ 秘蔵熟成');
  }
  return badges;
}

export function generateChronicle(right: PartCard, body: PartCard, left: PartCard, equipment?: PartCard | null): string {
  const year = 1200 + ((right.might + body.wisdom + left.might) % 820);
  const eqText = equipment ? `${equipment.partName}を手に` : '';
  return `【民明書房刊】西暦${year}年、${right.originName}の剛腕と${body.originName}の魂、${left.originName}の技巧が奇跡的に融合。${eqText}歴史教科書を3ページほど書き換えたとされる。`;
}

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

function calcBaseStats(
  right: PartCard,
  body: PartCard,
  left: PartCard,
  equipment?: PartCard | null,
  options?: { applySynergies?: boolean; applyAging?: boolean }
) {
  let might = right.might + body.might + left.might + (equipment?.might ?? 0);
  let wisdom = right.wisdom + body.wisdom + left.wisdom + (equipment?.wisdom ?? 0);

  if (options?.applyAging) {
    for (const p of [right, body, left, ...(equipment ? [equipment] : [])]) {
      if ((p.agedTurns ?? 0) >= 3) {
        might += 100;
        wisdom += 100;
      }
    }
  }

  if (options?.applySynergies) {
    const syn = detectSynergies(right, body, left);
    might += syn.mightBonus;
    wisdom += syn.wisdomBonus;
  }

  return { might: Math.max(0, might), wisdom: Math.max(0, wisdom) };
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
  equipment?: PartCard | null,
  options?: BuildChimeraOptions
): Chimera {
  const base = calcBaseStats(right, body, left, equipment, {
    applySynergies: options?.applySynergies,
    applyAging: options?.applyAging,
  });
  const name = `${right.partName}${body.partName}${left.partName}`;
  const description = equipment
    ? `${right.description}${equipment.description}${body.description}${left.description}`
    : `${right.description}${body.description}${left.description}`;
  const syn = detectSynergies(right, body, left);

  const dummy: Chimera = {
    right,
    body,
    left,
    equipment: equipment ?? null,
    name,
    description,
    stats: { might: base.might, wisdom: base.wisdom, total: base.might + base.wisdom },
    einsteinUsed: false,
    ultimateName: generateUltimateName(right, body, left, equipment),
    synergies: syn.labels,
    badges: [],
    chronicle: generateChronicle(right, body, left, equipment),
    isBluff: Boolean(options?.isBluff),
    shout: options?.shout?.trim() ? options.shout.trim().slice(0, 24) : undefined,
    likeCount: 0,
    summonerId: options?.summonerId,
  };
  const applied = applySelfEffects(base.might, base.wisdom, collectEffects(dummy));
  dummy.stats = {
    might: applied.might,
    wisdom: applied.wisdom,
    total: applied.might + applied.wisdom,
  };
  dummy.badges = detectBadges(right, body, left, equipment, applied.might, applied.wisdom, name, description);
  return dummy;
}

/** 迎え撃ち時の勝敗シーソーメーター用プレビュー */
export function estimateInterceptTendency(
  myPreview: Chimera,
  attacker: Chimera,
  grail: GrailCard | null
): { status: 'win' | 'lose' | 'draw' | 'unknown'; label: string; ratio: number } {
  if (!grail) return { status: 'unknown', label: '聖杯情報なし', ratio: 50 };
  if (attacker.isBluff || grail.ruleType === 'chaos_swap_arms') {
    return { status: 'unknown', label: '？？？ 予測不能（覆面または混沌聖杯）', ratio: 50 };
  }

  const noEff = grail.ruleType === 'no_effect_might' || grail.ruleType === 'no_effect_wisdom';
  const aBase = calcBaseStats(attacker.right, attacker.body, attacker.left, attacker.equipment);
  const dBase = calcBaseStats(myPreview.right, myPreview.body, myPreview.left, myPreview.equipment);

  const aEffs = collectEffects(attacker);
  const dEffs = collectEffects(myPreview);
  const aCancel = !noEff && aEffs.some(e => e.type === 'cancel_effect');
  const dCancel = !noEff && dEffs.some(e => e.type === 'cancel_effect');

  let { might: aM, wisdom: aW } = (!noEff && !dCancel) ? attacker.stats : aBase;
  let { might: dM, wisdom: dW } = (!noEff && !aCancel) ? myPreview.stats : dBase;

  if (!noEff && !dCancel) {
    for (const e of aEffs) {
      if (e.type === 'might_reduce') dM = Math.max(0, dM - e.value);
      if (e.type === 'wisdom_reduce') dW = Math.max(0, dW - e.value);
    }
  }
  if (!noEff && !aCancel) {
    for (const e of dEffs) {
      if (e.type === 'might_reduce') aM = Math.max(0, aM - e.value);
      if (e.type === 'wisdom_reduce') aW = Math.max(0, aW - e.value);
    }
  }

  let myScore = 0;
  let attScore = 0;
  switch (grail.ruleType) {
    case 'highest_might':
    case 'no_effect_might':
      myScore = dM; attScore = aM; break;
    case 'highest_wisdom':
    case 'no_effect_wisdom':
      myScore = dW; attScore = aW; break;
    case 'highest_total':
    case 'underdog':
      myScore = dM + dW; attScore = aM + aW; break;
    case 'lowest_might':
      myScore = -dM; attScore = -aM; break;
    case 'lowest_wisdom':
      myScore = -dW; attScore = -aW; break;
    case 'name_length':
      myScore = myPreview.name.length; attScore = attacker.name.length; break;
    case 'lucky_seven':
      myScore = -Math.abs(((dM + dW) % 100) - 77);
      attScore = -Math.abs(((aM + aW) % 100) - 77);
      break;
  }

  if (myScore > attScore) {
    const diff = myScore - attScore;
    const ratio = Math.min(92, 58 + Math.round(diff / 50));
    return { status: 'win', label: `有利！ (+${diff})`, ratio };
  }
  if (attScore > myScore) {
    const diff = attScore - myScore;
    const ratio = Math.max(8, 42 - Math.round(diff / 50));
    return { status: 'lose', label: `劣勢… (-${diff})`, ratio };
  }
  return { status: 'draw', label: '互角（引き分け見込み）', ratio: 50 };
}

export interface ResolveBattleOptions {
  applySynergies?: boolean;
  applyAging?: boolean;
  enableNemesis?: boolean;
  attackerHallCount?: number;
  defenderHallCount?: number;
}

function hasOrigin(c: Chimera, origin: string): boolean {
  return c.right.originName === origin || c.body.originName === origin || c.left.originName === origin;
}

export function resolveBattle(
  attackerChimera: Chimera,
  defenderChimera: Chimera,
  grail: GrailCard,
  attackerName: string,
  defenderName: string,
  options?: ResolveBattleOptions
): BattleResultData {
  const log: string[] = [];
  const nemesisLogs: string[] = [];

  let workingAttacker = attackerChimera;
  let workingDefender = defenderChimera;
  if (grail.ruleType === 'chaos_swap_arms') {
    workingAttacker = buildChimera(
      defenderChimera.right,
      attackerChimera.body,
      defenderChimera.left,
      attackerChimera.equipment,
      { applySynergies: options?.applySynergies, applyAging: options?.applyAging }
    );
    workingDefender = buildChimera(
      attackerChimera.right,
      defenderChimera.body,
      attackerChimera.left,
      defenderChimera.equipment,
      { applySynergies: options?.applySynergies, applyAging: options?.applyAging }
    );
    log.push('🌀 混沌の聖杯発動！双方の両腕が時空を超えて入れ替わった！');
  }

  const isNoEffectGrail = grail.ruleType === 'no_effect_might' || grail.ruleType === 'no_effect_wisdom';
  const aEffects = collectEffects(workingAttacker);
  const dEffects = collectEffects(workingDefender);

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

  const aBase = calcBaseStats(
    workingAttacker.right,
    workingAttacker.body,
    workingAttacker.left,
    workingAttacker.equipment,
    { applySynergies: options?.applySynergies, applyAging: options?.applyAging }
  );
  const dBase = calcBaseStats(
    workingDefender.right,
    workingDefender.body,
    workingDefender.left,
    workingDefender.equipment,
    { applySynergies: options?.applySynergies, applyAging: options?.applyAging }
  );

  let { might: aM, wisdom: aW } = aEffectsActive
    ? applySelfEffects(aBase.might, aBase.wisdom, aEffects)
    : aBase;
  let { might: dM, wisdom: dW } = dEffectsActive
    ? applySelfEffects(dBase.might, dBase.wisdom, dEffects)
    : dBase;

  if (grail.ruleType === 'underdog') {
    if ((options?.attackerHallCount ?? 0) === 0) {
      aM += 500;
      aW += 500;
      log.push(`🔥 下剋上の聖杯: ${attackerName} は殿堂入り0体のため武力・知力+500！`);
    }
    if ((options?.defenderHallCount ?? 0) === 0) {
      dM += 500;
      dW += 500;
      log.push(`🔥 下剋上の聖杯: ${defenderName} は殿堂入り0体のため武力・知力+500！`);
    }
  }

  if (options?.enableNemesis && !isNoEffectGrail) {
    if (hasOrigin(workingAttacker, '織田信長') && (hasOrigin(workingDefender, '徳川家康') || hasOrigin(workingDefender, '豊臣秀吉'))) {
      aM += 200;
      const msg = `⚔️ 因縁マッチ！${attackerName} の織田信長が威圧し武力+200！`;
      nemesisLogs.push(msg);
      log.push(msg);
    }
    if (hasOrigin(workingDefender, '織田信長') && (hasOrigin(workingAttacker, '徳川家康') || hasOrigin(workingAttacker, '豊臣秀吉'))) {
      dM += 200;
      const msg = `⚔️ 因縁マッチ！${defenderName} の織田信長が威圧し武力+200！`;
      nemesisLogs.push(msg);
      log.push(msg);
    }
    if (hasOrigin(workingAttacker, 'クレオパトラ') && hasOrigin(workingDefender, 'カエサル')) {
      dW = Math.max(0, dW - 250);
      const msg = `🐍 因縁マッチ！クレオパトラがカエサルを魅了し ${defenderName} の知力-250！`;
      nemesisLogs.push(msg);
      log.push(msg);
    }
    if (hasOrigin(workingDefender, 'クレオパトラ') && hasOrigin(workingAttacker, 'カエサル')) {
      aW = Math.max(0, aW - 250);
      const msg = `🐍 因縁マッチ！クレオパトラがカエサルを魅了し ${attackerName} の知力-250！`;
      nemesisLogs.push(msg);
      log.push(msg);
    }
    if ((hasOrigin(workingAttacker, 'アインシュタイン') && hasOrigin(workingDefender, 'ガリレオ')) ||
        (hasOrigin(workingDefender, 'アインシュタイン') && hasOrigin(workingAttacker, 'ガリレオ'))) {
      aW += 200;
      dW += 200;
      const msg = '🔭 因縁マッチ！物理学者対決で双方の知力+200！';
      nemesisLogs.push(msg);
      log.push(msg);
    }
  }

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
    case 'underdog':
    case 'chaos_swap_arms':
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
    case 'name_length':
      aScore = workingAttacker.name.length;
      dScore = workingDefender.name.length;
      aDisplayScore = aScore;
      dDisplayScore = dScore;
      ruleDesc = `字数勝負: ${attackerName}[${aScore}文字] vs ${defenderName}[${dScore}文字]`;
      break;
    case 'lucky_seven': {
      const aMod = (aM + aW) % 100;
      const dMod = (dM + dW) % 100;
      aScore = -Math.abs(aMod - 77);
      dScore = -Math.abs(dMod - 77);
      aDisplayScore = aMod;
      dDisplayScore = dMod;
      ruleDesc = `強運77勝負(下2桁が77に近い方が勝ち): ${attackerName}[下2桁:${aMod}] vs ${defenderName}[下2桁:${dMod}]`;
      break;
    }
  }
  log.push(ruleDesc);

  let winner: BattleResultData['winner'];
  const rawDiff = Math.abs(aDisplayScore - dDisplayScore);
  const nearMissDiff = rawDiff > 0 && rawDiff <= 150 ? rawDiff : null;

  if (aScore > dScore) {
    const dDrawOnDefeat = dEffectsActive && !defenderChimera.einsteinUsed && dEffects.some(e => e.type === 'draw_on_defeat');
    if (dDrawOnDefeat) {
      defenderChimera.einsteinUsed = true;
      log.push(`${defenderName} の特殊効果発動！最初の敗北を引き分けにした！`);
      winner = 'draw';
    } else {
      log.push(`⚔️ ${attackerName} の「${workingAttacker.name}」の勝利！`);
      winner = 'attacker';
    }
  } else if (dScore > aScore) {
    const aDrawOnDefeat = aEffectsActive && !attackerChimera.einsteinUsed && aEffects.some(e => e.type === 'draw_on_defeat');
    if (aDrawOnDefeat) {
      attackerChimera.einsteinUsed = true;
      log.push(`${attackerName} の特殊効果発動！最初の敗北を引き分けにした！`);
      winner = 'draw';
    } else {
      log.push(`🛡️ ${defenderName} の「${workingDefender.name}」の勝利！`);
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
    attackerChimera: { ...workingAttacker, isBluff: false },
    defenderChimera: { ...workingDefender, isBluff: false },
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
      nemesisLogs: nemesisLogs.length > 0 ? nemesisLogs : undefined,
      nearMissDiff,
    },
  };
}

export type { BattleResultData, GrailCard };
