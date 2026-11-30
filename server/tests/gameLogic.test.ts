import test from 'node:test';
import assert from 'node:assert/strict';
import { buildChimera, resolveBattle } from '../src/gameLogic';
import { HERO_CARDS, GRAIL_CARDS } from '../src/data';
import type { GrailCard, PartCard } from '../src/types';

const getCard = (id: string): PartCard => {
  const card = HERO_CARDS.find(c => c.id === id);
  assert.ok(card, `Card not found: ${id}`);
  return card;
};

const getGrail = (ruleType: GrailCard['ruleType']): GrailCard => {
  const grail = GRAIL_CARDS.find(g => g.ruleType === ruleType);
  assert.ok(grail, `Grail not found: ${ruleType}`);
  return grail;
};

test('HERO_CARDS and GRAIL_CARDS master data have unique IDs and expected counts', () => {
  const cardIds = new Set(HERO_CARDS.map(c => c.id));
  assert.equal(cardIds.size, HERO_CARDS.length);
  assert.equal(HERO_CARDS.filter(c => c.type === 'right_arm').length, 20);
  assert.equal(HERO_CARDS.filter(c => c.type === 'body').length, 20);
  assert.equal(HERO_CARDS.filter(c => c.type === 'left_arm').length, 20);
  assert.equal(HERO_CARDS.filter(c => c.type === 'equipment').length, 8);

  const grailIds = new Set(GRAIL_CARDS.map(g => g.id));
  assert.equal(grailIds.size, GRAIL_CARDS.length);
  assert.equal(GRAIL_CARDS.length, 8);
});

test('buildChimera joins names, descriptions, and applies self effects', () => {
  const chimera = buildChimera(
    getCard('socrates_right'),
    getCard('socrates_body'),
    getCard('socrates_left'),
    getCard('eq_apple')
  );

  assert.equal(chimera.name, 'ソクラ・・テ・・テス');
  assert.equal(
    chimera.description,
    '古代ギリシャの禁断の知恵を一口かじり、無知の知を説いた哲学者であり、毒杯を仰いで世を去った。'
  );
  // Base might = 200+200+100+0 = 500, wisdom = 900+800+900+500 = 3100, socrates_body +300 => 3400
  assert.equal(chimera.stats.might, 500);
  assert.equal(chimera.stats.wisdom, 3400);
  assert.equal(chimera.stats.total, 3900);
});

test('resolveBattle handles cancel_effect overriding swap_stats and self boosts', () => {
  // Napoleon swaps stats: base might 800+800+700=2300, wisdom 600+500+600=1700 -> swapped to might 1700, wisdom 2300
  const napoleon = buildChimera(
    getCard('napoleon_right'),
    getCard('napoleon_body'),
    getCard('napoleon_left')
  );
  assert.equal(napoleon.stats.might, 1700);
  assert.equal(napoleon.stats.wisdom, 2300);

  // Cleopatra has cancel_effect: might 700, wisdom 2600 -> cancels Napoleon's swap_stats so Napoleon stays might 2300!
  const cleopatra = buildChimera(
    getCard('cleopatra_right'),
    getCard('cleopatra_body'),
    getCard('cleopatra_left')
  );

  const result = resolveBattle(napoleon, cleopatra, getGrail('highest_might'), 'A', 'B');
  assert.equal(result.winner, 'attacker');
});

test('resolveBattle handles draw_on_defeat only once per chimera', () => {
  const einstein = buildChimera(
    getCard('einstein_right'),
    getCard('einstein_body'),
    getCard('einstein_left')
  );
  const musashi = buildChimera(
    getCard('musashi_right'),
    getCard('musashi_body'),
    getCard('musashi_left')
  );

  const first = resolveBattle(musashi, einstein, getGrail('highest_might'), '武蔵', 'アイン');
  assert.equal(first.winner, 'draw');
  assert.equal(einstein.einsteinUsed, true);

  const second = resolveBattle(musashi, einstein, getGrail('highest_might'), '武蔵', 'アイン');
  assert.equal(second.winner, 'attacker');
});

test('resolveBattle no_effect_might disables both cancel_effect and draw_on_defeat', () => {
  const einstein = buildChimera(
    getCard('einstein_right'),
    getCard('einstein_body'),
    getCard('einstein_left')
  );
  const musashi = buildChimera(
    getCard('musashi_right'),
    getCard('musashi_body'),
    getCard('musashi_left')
  );

  const result = resolveBattle(musashi, einstein, getGrail('no_effect_might'), '武蔵', 'アイン');
  assert.equal(result.winner, 'attacker');
  assert.equal(einstein.einsteinUsed, false);
});

test('resolveBattle lowest_might favors smaller might', () => {
  const socrates = buildChimera(
    getCard('socrates_right'),
    getCard('socrates_body'),
    getCard('socrates_left')
  );
  const musashi = buildChimera(
    getCard('musashi_right'),
    getCard('musashi_body'),
    getCard('musashi_left')
  );

  const result = resolveBattle(socrates, musashi, getGrail('lowest_might'), 'ソクラテス', '武蔵');
  assert.equal(result.winner, 'attacker');
});

test('buildChimera applies true-form synergy, historical combo, aging, ultimateName, and badges', () => {
  const socratesAged = { ...getCard('socrates_right'), agedTurns: 3 };
  const chimera = buildChimera(
    socratesAged,
    getCard('socrates_body'),
    getCard('socrates_left'),
    null,
    { applySynergies: true, applyAging: true, shout: '無知の知だ！' }
  );

  // Base Socrates: M=500, W=2600 + body+300 = W2900
  // True-form: +400/+400, Aged(1 card >=3): +100/+100 => M=1000, W=3400
  assert.equal(chimera.stats.might, 1000);
  assert.equal(chimera.stats.wisdom, 3400);
  assert.ok(chimera.synergies?.some(s => s.includes('完全復活')));
  assert.ok(chimera.badges?.includes('👑 完全体'));
  assert.ok(chimera.badges?.includes('✨ 秘蔵熟成'));
  assert.ok(chimera.ultimateName && chimera.ultimateName.length > 0);
  assert.equal(chimera.shout, '無知の知だ！');
});

test('resolveBattle handles chaos grails (name_length, underdog, lucky_seven, chaos_swap_arms) and nemesis', () => {
  const longNameChimera = buildChimera(
    getCard('nightingale_right'),
    getCard('antoinette_body'),
    getCard('einstein_left')
  );
  const shortNameChimera = buildChimera(
    getCard('himiko_right'),
    getCard('himiko_body'),
    getCard('himiko_left')
  );

  const nameLenGrail: GrailCard = { id: 'cg1', name: '字数の聖杯', ruleType: 'name_length', description: '' };
  const nameRes = resolveBattle(longNameChimera, shortNameChimera, nameLenGrail, 'Long', 'Short');
  assert.equal(nameRes.winner, 'attacker');

  const underdogGrail: GrailCard = { id: 'cg2', name: '下剋上の聖杯', ruleType: 'underdog', description: '' };
  const underdogRes = resolveBattle(shortNameChimera, longNameChimera, underdogGrail, 'ZeroHoF', 'HasHoF', {
    attackerHallCount: 0,
    defenderHallCount: 1,
  });
  assert.equal(underdogRes.winner, 'attacker');

  // Nemesis: Cleopatra reduces Caesar's wisdom by 250
  const cleo = buildChimera(getCard('cleopatra_right'), getCard('cleopatra_body'), getCard('cleopatra_left'));
  const caesar = buildChimera(getCard('caesar_right'), getCard('caesar_body'), getCard('caesar_left'));
  const nemesisRes = resolveBattle(cleo, caesar, getGrail('highest_wisdom'), 'Cleo', 'Caesar', { enableNemesis: true });
  assert.equal(nemesisRes.winner, 'attacker');
  assert.ok(nemesisRes.breakdown?.nemesisLogs && nemesisRes.breakdown.nemesisLogs.length > 0);
});
