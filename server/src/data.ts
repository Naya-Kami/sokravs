import type { PartCard, GrailCard } from './types';

// -------------------------------------------------------
// 完全日本語版 マスターデータ（20体60パーツ + 装備8種 + 聖杯8種）
// -------------------------------------------------------
export const HERO_CARDS: PartCard[] = [
  // 1. ソクラテス
  { id: 'socrates_right', type: 'right_arm', originName: 'ソクラテス', partName: 'ソクラ・', might: 200, wisdom: 900, imageUrl: '/images/socrates_base_1787219326006.jpg', description: '古代ギリシャの' },
  { id: 'socrates_body', type: 'body', originName: 'ソクラテス', partName: '・テ・', might: 200, wisdom: 800, imageUrl: '/images/socrates_base_1787219326006.jpg', description: '無知の知を説いた哲学者であり、', effect: '知力+300', effectType: 'wisdom_boost', effectValue: 300 },
  { id: 'socrates_left', type: 'left_arm', originName: 'ソクラテス', partName: '・テス', might: 100, wisdom: 900, imageUrl: '/images/socrates_base_1787219326006.jpg', description: '毒杯を仰いで世を去った。' },

  // 2. 織田信長
  { id: 'nobunaga_right', type: 'right_arm', originName: '織田信長', partName: '織田・', might: 900, wisdom: 400, imageUrl: '/images/nobunaga_base_1787219462694.jpg', description: '尾張のうつけと呼ばれ、' },
  { id: 'nobunaga_body', type: 'body', originName: '織田信長', partName: '・信・', might: 900, wisdom: 300, imageUrl: '/images/nobunaga_base_1787219462694.jpg', description: '比叡山を焼き討ちにした魔王は、', effect: '相手武力-200', effectType: 'might_reduce', effectValue: 200 },
  { id: 'nobunaga_left', type: 'left_arm', originName: '織田信長', partName: '・長', might: 800, wisdom: 500, imageUrl: '/images/nobunaga_base_1787219462694.jpg', description: '本能寺の炎に消えた。' },

  // 3. クレオパトラ
  { id: 'cleopatra_right', type: 'right_arm', originName: 'クレオパトラ', partName: 'クレオ・', might: 200, wisdom: 900, imageUrl: '/images/cleopatra_base_1787219473370.jpg', description: '絶世の美女と謳われ、' },
  { id: 'cleopatra_body', type: 'body', originName: 'クレオパトラ', partName: '・パト・', might: 300, wisdom: 800, imageUrl: '/images/cleopatra_base_1787219473370.jpg', description: 'ローマの英雄を虜にした女王は、', effect: '相手効果無効', effectType: 'cancel_effect' },
  { id: 'cleopatra_left', type: 'left_arm', originName: 'クレオパトラ', partName: '・ラ', might: 200, wisdom: 900, imageUrl: '/images/cleopatra_base_1787219473370.jpg', description: '毒蛇に噛まれて生涯を閉じた。' },

  // 4. アインシュタイン
  { id: 'einstein_right', type: 'right_arm', originName: 'アインシュタイン', partName: 'アイン・', might: 100, wisdom: 1200, imageUrl: '/images/einstein_base_1787219483254.jpg', description: '相対性理論を打ち立て、' },
  { id: 'einstein_body', type: 'body', originName: 'アインシュタイン', partName: '・シュタ・', might: 100, wisdom: 1100, imageUrl: '/images/einstein_base_1787219483254.jpg', description: '舌を出した写真で有名な物理学者は、', effect: '最初の敗北を引分に', effectType: 'draw_on_defeat' },
  { id: 'einstein_left', type: 'left_arm', originName: 'アインシュタイン', partName: '・イン', might: 200, wisdom: 1100, imageUrl: '/images/einstein_base_1787219483254.jpg', description: '神はサイコロを振らないと語った。' },

  // 5. ナポレオン
  { id: 'napoleon_right', type: 'right_arm', originName: 'ナポレオン', partName: 'ナポ・', might: 800, wisdom: 600, imageUrl: '/images/napoleon_base_1787219494730.jpg', description: '余の辞書に不可能はないと叫び、' },
  { id: 'napoleon_body', type: 'body', originName: 'ナポレオン', partName: '・レ・', might: 800, wisdom: 500, imageUrl: '/images/napoleon_base_1787219494730.jpg', description: 'ヨーロッパを制覇した皇帝だが、', effect: '武力と知力入替', effectType: 'swap_stats' },
  { id: 'napoleon_left', type: 'left_arm', originName: 'ナポレオン', partName: '・オン', might: 700, wisdom: 600, imageUrl: '/images/napoleon_base_1787219494730.jpg', description: 'セントヘレナ島へ流された。' },

  // 6. 坂本龍馬
  { id: 'ryoma_right', type: 'right_arm', originName: '坂本龍馬', partName: '坂本・', might: 700, wisdom: 700, imageUrl: '/images/ryoma.jpg', description: '土佐藩を脱藩して、' },
  { id: 'ryoma_body', type: 'body', originName: '坂本龍馬', partName: '・龍・', might: 600, wisdom: 700, imageUrl: '/images/ryoma.jpg', description: '薩長同盟を仲介した風雲児は、', effect: '武力・知力+200', effectType: 'both_boost', effectValue: 200 },
  { id: 'ryoma_left', type: 'left_arm', originName: '坂本龍馬', partName: '・馬', might: 600, wisdom: 800, imageUrl: '/images/ryoma.jpg', description: '日本の夜明けを見ることなく散った。' },

  // 7. 宮本武蔵
  { id: 'musashi_right', type: 'right_arm', originName: '宮本武蔵', partName: '宮本・', might: 1200, wisdom: 300, imageUrl: '/images/musashi.jpg', description: '二刀流を編み出し、' },
  { id: 'musashi_body', type: 'body', originName: '宮本武蔵', partName: '・武・', might: 1100, wisdom: 300, imageUrl: '/images/musashi.jpg', description: '巌流島で小次郎を破った剣豪は、', effect: '武力+400', effectType: 'might_boost', effectValue: 400 },
  { id: 'musashi_left', type: 'left_arm', originName: '宮本武蔵', partName: '・蔵', might: 1100, wisdom: 400, imageUrl: '/images/musashi.jpg', description: '晩年に五輪書を書き残した。' },

  // 8. ユリウス・カエサル
  { id: 'caesar_right', type: 'right_arm', originName: 'カエサル', partName: 'ユリウス・', might: 800, wisdom: 800, imageUrl: '/images/caesar.jpg', description: 'ブルータスお前もかと嘆き、' },
  { id: 'caesar_body', type: 'body', originName: 'カエサル', partName: '・カエ・', might: 700, wisdom: 800, imageUrl: '/images/caesar.jpg', description: 'ルビコン川を渡った独裁官は、', effect: '相手知力-200', effectType: 'wisdom_reduce', effectValue: 200 },
  { id: 'caesar_left', type: 'left_arm', originName: 'カエサル', partName: '・サル', might: 700, wisdom: 800, imageUrl: '/images/caesar.jpg', description: '来た、見た、勝ったと宣言した。' },

  // 9. ジャンヌ・ダルク
  { id: 'jeanne_right', type: 'right_arm', originName: 'ジャンヌ', partName: 'ジャンヌ・', might: 900, wisdom: 500, imageUrl: '/images/jeanne.jpg', description: '神のお告げを聞いて立ち上がり、' },
  { id: 'jeanne_body', type: 'body', originName: 'ジャンヌ', partName: '・ダ・', might: 800, wisdom: 500, imageUrl: '/images/jeanne.jpg', description: 'オルレアンを解放した聖女は、', effect: '相手効果無効', effectType: 'cancel_effect' },
  { id: 'jeanne_left', type: 'left_arm', originName: 'ジャンヌ', partName: '・ルク', might: 800, wisdom: 600, imageUrl: '/images/jeanne.jpg', description: 'のちにフランスの守護聖人となった。' },

  // 10. レオナルド・ダ・ヴィンチ
  { id: 'davinci_right', type: 'right_arm', originName: 'ダ・ヴィンチ', partName: 'ダ・', might: 300, wisdom: 1100, imageUrl: '/images/davinci.svg', description: 'モナ・リザの微笑みを描き、' },
  { id: 'davinci_body', type: 'body', originName: 'ダ・ヴィンチ', partName: '・ヴィン・', might: 200, wisdom: 1000, imageUrl: '/images/davinci.svg', description: 'ヘリコプターまで設計した万能人は、', effect: '知力+400', effectType: 'wisdom_boost', effectValue: 400 },
  { id: 'davinci_left', type: 'left_arm', originName: 'ダ・ヴィンチ', partName: '・チ', might: 300, wisdom: 1000, imageUrl: '/images/davinci.svg', description: '鏡文字で秘密の日記をつづった。' },

  // 11. マリー・アントワネット
  { id: 'antoinette_right', type: 'right_arm', originName: 'アントワネット', partName: 'アントワ・', might: 200, wisdom: 600, imageUrl: '/images/antoinette.jpg', description: 'パンがなければお菓子をと囁き、' },
  { id: 'antoinette_body', type: 'body', originName: 'アントワネット', partName: '・ネッ・', might: 100, wisdom: 700, imageUrl: '/images/antoinette.jpg', description: 'ヴェルサイユの薔薇と称された王妃は、', effect: '相手武力-300', effectType: 'might_reduce', effectValue: 300 },
  { id: 'antoinette_left', type: 'left_arm', originName: 'アントワネット', partName: '・ト', might: 200, wisdom: 500, imageUrl: '/images/antoinette.jpg', description: 'ギロチンの露と消えた。' },

  // 12. 卑弥呼
  { id: 'himiko_right', type: 'right_arm', originName: '卑弥呼', partName: '卑・', might: 100, wisdom: 800, imageUrl: '/images/himiko.jpg', description: '鬼道を用いて人々を惑わせ、' },
  { id: 'himiko_body', type: 'body', originName: '卑弥呼', partName: '・弥・', might: 200, wisdom: 800, imageUrl: '/images/himiko.jpg', description: '邪馬台国を治めた謎多き女王は、', effect: '知力+300', effectType: 'wisdom_boost', effectValue: 300 },
  { id: 'himiko_left', type: 'left_arm', originName: '卑弥呼', partName: '・呼', might: 100, wisdom: 900, imageUrl: '/images/himiko.jpg', description: '魏から親魏倭王の金印を授かった。' },

  // 13. チンギス・ハン
  { id: 'genghis_right', type: 'right_arm', originName: 'チンギス・ハン', partName: 'チンギス・', might: 1100, wisdom: 400, imageUrl: '/images/genghis.svg', description: '草原の民を束ねて、' },
  { id: 'genghis_body', type: 'body', originName: 'チンギス・ハン', partName: '・ハ・', might: 1000, wisdom: 400, imageUrl: '/images/genghis.svg', description: '史上最大の帝国を築いた蒼き狼は、', effect: '武力+400', effectType: 'might_boost', effectValue: 400 },
  { id: 'genghis_left', type: 'left_arm', originName: 'チンギス・ハン', partName: '・ン', might: 1000, wisdom: 500, imageUrl: '/images/genghis.svg', description: 'ユーラシア大陸を駆け抜けた。' },

  // 14. モーツァルト
  { id: 'mozart_right', type: 'right_arm', originName: 'モーツァルト', partName: 'モーツァ・', might: 200, wisdom: 900, imageUrl: '/images/mozart.svg', description: '幼くして神童と呼ばれ、' },
  { id: 'mozart_body', type: 'body', originName: 'モーツァルト', partName: '・ル・', might: 100, wisdom: 900, imageUrl: '/images/mozart.svg', description: '天上の旋律を奏でた天才作曲家は、', effect: '知力+300', effectType: 'wisdom_boost', effectValue: 300 },
  { id: 'mozart_left', type: 'left_arm', originName: 'モーツァルト', partName: '・ト', might: 200, wisdom: 800, imageUrl: '/images/mozart.svg', description: '借金に追われつつ名曲を生んだ。' },

  // 15. 豊臣秀吉
  { id: 'hideyoshi_right', type: 'right_arm', originName: '豊臣秀吉', partName: '豊臣・', might: 600, wisdom: 800, imageUrl: '/images/hideyoshi.svg', description: '草履を懐で温めて出世し、' },
  { id: 'hideyoshi_body', type: 'body', originName: '豊臣秀吉', partName: '・秀・', might: 500, wisdom: 900, imageUrl: '/images/hideyoshi.svg', description: '一夜城を築いて天下を取った猿は、', effect: '武力・知力+200', effectType: 'both_boost', effectValue: 200 },
  { id: 'hideyoshi_left', type: 'left_arm', originName: '豊臣秀吉', partName: '・吉', might: 600, wisdom: 800, imageUrl: '/images/hideyoshi.svg', description: '醍醐の花見のあとに世を去った。' },

  // 16. ガリレオ・ガリレイ
  { id: 'galileo_right', type: 'right_arm', originName: 'ガリレオ', partName: 'ガリ・', might: 200, wisdom: 1000, imageUrl: '/images/galileo.svg', description: 'それでも地球は回っていると呟き、' },
  { id: 'galileo_body', type: 'body', originName: 'ガリレオ', partName: '・レ・', might: 200, wisdom: 1000, imageUrl: '/images/galileo.svg', description: '木星の衛星を発見した天文学者は、', effect: '武力と知力入替', effectType: 'swap_stats' },
  { id: 'galileo_left', type: 'left_arm', originName: 'ガリレオ', partName: '・オ', might: 300, wisdom: 900, imageUrl: '/images/galileo.svg', description: 'ピサの斜塔から玉を落とした。' },

  // 17. 徳川家康
  { id: 'ieyasu_right', type: 'right_arm', originName: '徳川家康', partName: '徳川・', might: 700, wisdom: 800, imageUrl: '/images/ieyasu.svg', description: '鳴かぬなら鳴くまで待とうと耐え忍び、' },
  { id: 'ieyasu_body', type: 'body', originName: '徳川家康', partName: '・家・', might: 600, wisdom: 900, imageUrl: '/images/ieyasu.svg', description: '260年の泰平を開いたタヌキは、', effect: '最初の敗北を引分に', effectType: 'draw_on_defeat' },
  { id: 'ieyasu_left', type: 'left_arm', originName: '徳川家康', partName: '・康', might: 700, wisdom: 800, imageUrl: '/images/ieyasu.svg', description: '天ぷらを食べすぎて旅立ったという。' },

  // 18. ナイチンゲール
  { id: 'nightingale_right', type: 'right_arm', originName: 'ナイチンゲール', partName: 'ナイチン・', might: 300, wisdom: 900, imageUrl: '/images/nightingale.svg', description: 'クリミアの天使と讃えられ、' },
  { id: 'nightingale_body', type: 'body', originName: 'ナイチンゲール', partName: '・ゲー・', might: 200, wisdom: 1000, imageUrl: '/images/nightingale.svg', description: '統計学で医療を変えた看護師は、', effect: '相手武力-200', effectType: 'might_reduce', effectValue: 200 },
  { id: 'nightingale_left', type: 'left_arm', originName: 'ナイチンゲール', partName: '・ル', might: 300, wisdom: 900, imageUrl: '/images/nightingale.svg', description: '毎夜ランプを手に病棟を巡回した。' },

  // 19. 安倍晴明
  { id: 'seimei_right', type: 'right_arm', originName: '安倍晴明', partName: '安倍・', might: 400, wisdom: 1000, imageUrl: '/images/seimei.svg', description: '式神を自在に操り、' },
  { id: 'seimei_body', type: 'body', originName: '安倍晴明', partName: '・晴・', might: 300, wisdom: 1000, imageUrl: '/images/seimei.svg', description: '京の都の怨霊を鎮めた大陰陽師は、', effect: '相手知力-300', effectType: 'wisdom_reduce', effectValue: 300 },
  { id: 'seimei_left', type: 'left_arm', originName: '安倍晴明', partName: '・明', might: 400, wisdom: 900, imageUrl: '/images/seimei.svg', description: '狐の子孫であるという伝説が残る。' },

  // 20. マシュー・ペリー
  { id: 'perry_right', type: 'right_arm', originName: 'ペリー', partName: 'マシュー・', might: 900, wisdom: 500, imageUrl: '/images/perry.svg', description: '四隻の黒船を率いて来航し、' },
  { id: 'perry_body', type: 'body', originName: 'ペリー', partName: '・ペ・', might: 800, wisdom: 600, imageUrl: '/images/perry.svg', description: '鎖国日本の眠りを覚ました提督は、', effect: '武力+300', effectType: 'might_boost', effectValue: 300 },
  { id: 'perry_left', type: 'left_arm', originName: 'ペリー', partName: '・リー', might: 800, wisdom: 500, imageUrl: '/images/perry.svg', description: '開国を迫って条約を結ばせた。' },

  // 装備カード（8枚）
  { id: 'eq_muramasa', type: 'equipment', originName: '装備', partName: '【妖刀村正】', might: 500, wisdom: -100, imageUrl: '/images/eq_muramasa.svg', description: '妖気を放つ名刀を振るい、', effect: '武力+500 / 知力-100' },
  { id: 'eq_excalibur', type: 'equipment', originName: '装備', partName: '【聖剣】', might: 400, wisdom: 200, imageUrl: '/images/eq_excalibur.svg', description: '選ばれし者の聖剣を掲げ、', effect: '武力+400 / 知力+200' },
  { id: 'eq_apple', type: 'equipment', originName: '装備', partName: '【知恵の果実】', might: 0, wisdom: 500, imageUrl: '/images/eq_apple.svg', description: '禁断の知恵を一口かじり、', effect: '知力+500' },
  { id: 'eq_aegis', type: 'equipment', originName: '装備', partName: '【イージスの盾】', might: 300, wisdom: 300, imageUrl: '/images/eq_aegis.svg', description: 'あらゆる災厄を退ける盾を構え、', effect: '相手効果無効', effectType: 'cancel_effect' },
  { id: 'eq_telescope', type: 'equipment', originName: '装備', partName: '【天体望遠鏡】', might: -100, wisdom: 600, imageUrl: '/images/eq_telescope.svg', description: '宇宙の真理を覗き込み、', effect: '知力+600 / 武力-100' },
  { id: 'eq_crown', type: 'equipment', originName: '装備', partName: '【覇王の王冠】', might: 350, wisdom: 350, imageUrl: '/images/eq_crown.svg', description: '黄金の王冠を頭上に戴き、', effect: '武力+350 / 知力+350' },
  { id: 'eq_quill', type: 'equipment', originName: '装備', partName: '【賢者の羽ペン】', might: 100, wisdom: 400, imageUrl: '/images/eq_quill.svg', description: '不朽の名著を記す羽ペンを握り、', effect: '相手武力-200', effectType: 'might_reduce', effectValue: 200 },
  { id: 'eq_gunbai', type: 'equipment', originName: '装備', partName: '【風林火山の軍配】', might: 400, wisdom: 100, imageUrl: '/images/eq_gunbai.svg', description: '疾きこと風の如き軍配で采配し、', effect: '相手知力-200', effectType: 'wisdom_reduce', effectValue: 200 },
];

export const GRAIL_CARDS: GrailCard[] = [
  { id: 'g1', name: '剛力の聖杯', ruleType: 'highest_might', description: '武力が高い方が勝ち' },
  { id: 'g2', name: '叡智の聖杯', ruleType: 'highest_wisdom', description: '知力が高い方が勝ち' },
  { id: 'g3', name: '覇道の聖杯', ruleType: 'highest_total', description: '武力＋知力の合計が高い方が勝ち' },
  { id: 'g4', name: '逆転の聖杯', ruleType: 'lowest_might', description: '武力が低い方が勝ち' },
  { id: 'g5', name: '愚者の聖杯', ruleType: 'lowest_wisdom', description: '知力が低い方が勝ち' },
  { id: 'g6', name: '無垢なる武の聖杯', ruleType: 'no_effect_might', description: '特殊効果すべて無効・武力が高い方が勝ち' },
  { id: 'g7', name: '静寂なる知の聖杯', ruleType: 'no_effect_wisdom', description: '特殊効果すべて無効・知力が高い方が勝ち' },
  { id: 'g8', name: '決戦の聖杯', ruleType: 'highest_total', description: '武力＋知力の合計が高い方が勝ち' },
];

export const CHAOS_GRAIL_CARDS: GrailCard[] = [
  { id: 'cg1', name: '字数の聖杯', ruleType: 'name_length', description: 'キメラの名前（文字数）が長い方が勝ち！' },
  { id: 'cg2', name: '下剋上の聖杯', ruleType: 'underdog', description: '殿堂入り0体なら全ステ+500で合計値勝負！' },
  { id: 'cg3', name: '混沌の聖杯', ruleType: 'chaos_swap_arms', description: '戦闘時に双方の右腕と左腕が入れ替わり合計勝負！' },
  { id: 'cg4', name: '強運の聖杯', ruleType: 'lucky_seven', description: '合計値の下2桁が「77」に近い方が勝ち！' },
];

export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
