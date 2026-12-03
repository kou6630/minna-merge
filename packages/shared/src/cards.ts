// カード集めイベント（1か月だけのイベント）。
// パックを開けてカードを集め、セット・アルバムがそろうとごほうび。ダブりは星になり、交換所でパックなどと交換できる。
// 画面の絵（カードの一枚絵）はまだ。カードの枠・名前のプレートはレア度ごとに同じ形を使う
import { CHAIN_BY_KEY, itemName, jstDay, kindOf } from './defs.ts';

export type PackType = 'wood' | 'silver' | 'gold';
export const PACK_TYPES: PackType[] = ['wood', 'silver', 'gold'];
export const PACK_NAME: Record<PackType, string> = { wood: '木のパック', silver: '銀のパック', gold: '金のパック' };

/** パックの中身: n 枚を odds（★1〜★5 の%）で引く。あとの段は「★3以上が必ず」などの枠 */
export const PACKS: Record<PackType, { n: number; odds: number[] }[]> = {
  wood: [{ n: 4, odds: [58, 28, 11, 2.5, 0.5] }],
  silver: [{ n: 4, odds: [48, 32, 15, 4, 1] }, { n: 1, odds: [0, 0, 80, 16, 4] }],
  gold: [{ n: 5, odds: [36, 34, 21, 7, 2] }, { n: 1, odds: [0, 0, 0, 82, 18] }],
};
/** 木のパックが開けるときに昇格する確率 */
export const PROMO_RATE = 0.03;
/** 昇格したときに、どこで止まるか（%） */
export const PROMO_STOP: { to: PromoRank; p: number }[] = [
  { to: 'silver', p: 40 },
  { to: 'gold', p: 30 },
  { to: 'rainbow', p: 30 },
];
/** 昇格した先。虹は昇格でしか出ない（持ち物には入らない） */
export type PromoRank = 'silver' | 'gold' | 'rainbow';
export const PROMO_NAME: Record<PromoRank, string> = { silver: '銀のパック', gold: '金のパック', rainbow: '虹のパック' };
/** 虹のパック: 金と同じ確率で4枚 ＋ ★5 が2枚（1枚は、まだ持っていない★5） */
const RAINBOW_ROW = { n: 4, odds: [36, 34, 21, 7, 2] };
// バランスのめやす（31日の試算）: ミッションを毎日ぜんぶ → 約9割が24日目ごろにコンプ。
// ナイスタッチ5回以外ぜんぶ → 約7割。アイテム30個をしない日が多い人 → コンプはむずかしいが、やさしい・ふつうのセットはそろう
/** 天井: 金のパックをこの回数あけるまでに★5が出なければ、その回は、まだ持っていない★5が必ず出る */
export const CARD_PITY = 8;
/** 同じ星の中で、まだ持っていないカードの出やすさ（持っているカードの何倍か） */
export const NEW_CARD_WEIGHT = 3;
/** ダブり1枚でもらえる星（★1〜★5） */
export const DUPE_STARS = [1, 2, 4, 8, 16];
/** 星の交換所（pick は、まだ持っていないカードを1枚えらぶ。星の数は CARD_PICK_COST） */
export const CARD_TRADE = { silver: 50, gold: 100, pick: 80 } as const;
export type CardTrade = keyof typeof CARD_TRADE;
/** 交換所で、まだ持っていないカードを1枚えらぶときの星（★1〜★5） */
export const CARD_PICK_COST = [80, 80, 120, 250, 400];
/** イベントが終わったとき、残った星1つをこのコインに変える */
export const STAR_TO_COINS = 2;
/** イベントが終わったとき、開けていないパック1つをこのコインに変える（交換所の星の値打ちと同じくらい） */
export const PACK_TO_COINS: Record<PackType, number> = { wood: 40, silver: 100, gold: 200 };

export type CardMissionKey = 'login' | 'merge' | 'tap' | 'deliver' | 'items' | 'glow' | 'coins' | 'tier5';
/** デイリーミッション（日本時間の夜0時に新しくなる）。終わるとパックが1つ入る */
export const CARD_MISSIONS: { key: CardMissionKey; n: number; pack: PackType; text: string }[] = [
  { key: 'login', n: 1, pack: 'wood', text: 'ゲームに入る' },
  { key: 'merge', n: 30, pack: 'wood', text: 'マージを30回する' },
  { key: 'tap', n: 20, pack: 'wood', text: '発生器を20回タップする' },
  { key: 'deliver', n: 5, pack: 'wood', text: '注文を5回納品する' },
  { key: 'glow', n: 1, pack: 'wood', text: 'ナイスタッチを1回する' },
  { key: 'coins', n: 300, pack: 'wood', text: 'コインを300集める' },
  { key: 'tier5', n: 10, pack: 'silver', text: 'レベル5以上のアイテムを10個作る' },
  { key: 'glow', n: 5, pack: 'silver', text: 'ナイスタッチを5回する' },
  { key: 'merge', n: 80, pack: 'silver', text: 'マージを80回する' },
  // 2個注文の人が増えても同じくらいの重さになるように、注文の回数ではなくアイテムの個数で数える
  { key: 'items', n: 30, pack: 'gold', text: '注文のアイテムを30個納品する' },
];

/** ごほうび。items: [系列, レベル, 個数]（まだ開いていない系列ならコインに変える）/ gifts: プレゼント箱のレベル（1白 2青 3赤 4紫） */
export type CardReward = {
  energy?: number;
  gems?: number;
  coins?: number;
  items?: [string, number, number][];
  gifts?: number[];
  /** 自分の発生器をぜんぶ満タン */
  genFull?: boolean;
  /** 記念のバッジ */
  badge?: string;
};

export type CardSetLevel = 'easy' | 'normal' | 'hard' | 'top';
export const CARD_SET_LEVEL_NAME: Record<CardSetLevel, string> = { easy: 'やさしい', normal: 'ふつう', hard: 'むずかしい', top: 'いちばん' };
/** セットのむずかしさごとの、★1〜★5 の枚数（どれも12枚） */
export const CARD_SET_MIX: Record<CardSetLevel, number[]> = {
  easy: [5, 4, 2, 1, 0],
  normal: [4, 3, 2, 2, 1],
  hard: [2, 3, 2, 3, 2],
  top: [1, 1, 2, 4, 4],
};

export type CardSetDef = { key: string; name: string; level: CardSetLevel; chains: string[]; reward: CardReward };
export type CardDef = { id: number; set: number; star: number; name: string; kind?: number };
export type CardEventDef = {
  id: string;
  name: string;
  /** 日本時間の日付（'2027-01-01' の形）。start が空なら、イベントはやっていない */
  start: string;
  end: string;
  sets: CardSetDef[];
  album: CardReward;
};

export const CARD_EVENT: CardEventDef = {
  id: 'cards-shotengai',
  name: 'よみがえれ商店街',
  // 日本時間 2026-12-31 の 23:59 まで（end の日の終わりまでイベント中）。公開した日から遊べるように、開始は12月1日
  start: '2026-12-01',
  end: '2026-12-31',
  sets: [
    { key: 'bakery', name: 'パン屋', level: 'easy', chains: ['bread', 'pizza'], reward: { energy: 100, gems: 5, items: [['bread', 5, 2]] } },
    { key: 'cake', name: 'ケーキ屋', level: 'normal', chains: ['sweets'], reward: { energy: 150, gems: 10, items: [['sweets', 5, 2]] } },
    { key: 'greengrocer', name: '八百屋', level: 'easy', chains: ['veg', 'fruit'], reward: { energy: 100, gems: 5, items: [['veg', 5, 2]] } },
    { key: 'florist', name: '花屋', level: 'easy', chains: ['flower'], reward: { energy: 100, gems: 5, items: [['flower', 6, 1]] } },
    { key: 'fishmonger', name: '魚屋', level: 'hard', chains: ['fish', 'shellfish'], reward: { energy: 250, gems: 20, items: [['fish', 6, 2]] } },
    { key: 'zakka', name: '雑貨屋', level: 'normal', chains: ['goods', 'cookware'], reward: { energy: 150, gems: 10, gifts: [2] } },
    { key: 'carpenter', name: '棟梁と工具', level: 'hard', chains: ['tools'], reward: { energy: 250, gems: 20, genFull: true } },
    { key: 'cafe', name: '喫茶店', level: 'normal', chains: ['coffee', 'tea'], reward: { energy: 200, gems: 10 } },
    { key: 'dagashi', name: '駄菓子屋', level: 'normal', chains: ['snack', 'drink'], reward: { energy: 150, gems: 10, gifts: [3] } },
    { key: 'guests', name: '商店街のお客さん', level: 'easy', chains: [], reward: { energy: 100, gems: 5, coins: 500 } },
    { key: 'festival', name: '商店街のお祭り', level: 'hard', chains: [], reward: { energy: 250, gems: 20, gifts: [4] } },
    { key: 'reina', name: 'レイナと仲間たち', level: 'top', chains: [], reward: { energy: 500, gems: 50, gifts: [4] } },
  ],
  album: { energy: 2000, gems: 300, gifts: [4, 3, 3], badge: 'cards-shotengai' },
};

/** 一枚絵のカードの名前（「お店 ★数-番号」→ 名前）。名前がまだないカードは「お店 ★数-番号」のまま */
export const CARD_TITLES: Record<string, string> = {
  'パン屋 ★4-1': '焼きたての朝',
  'ケーキ屋 ★3-2': '宝石のショーケース',
  'ケーキ屋 ★4-1': '午後のティータイム',
  'ケーキ屋 ★4-2': 'お誕生日のケーキ',
  'ケーキ屋 ★5-1': '夢のウェディングケーキ',
  '八百屋 ★4-1': '朝どれの店先',
  '花屋 ★2-4': '小さなブーケ',
  '花屋 ★3-1': '花あふれる店先',
  '花屋 ★3-2': '春の花かご',
  '花屋 ★4-1': '花のアーチの温室',
  '喫茶店 ★4-1': '午後のカフェラテ',
  '魚屋 ★4-1': '朝の市場',
  '魚屋 ★4-2': '貝の網焼き',
  '魚屋 ★4-3': '焼き魚の定食',
  '魚屋 ★5-1': '大きなマグロ',
  '魚屋 ★5-2': '宝石の海鮮丼',
  '雑貨屋 ★4-1': 'アンティークの棚',
  '雑貨屋 ★4-2': 'キッチン道具の壁',
  '雑貨屋 ★5-1': 'からくり時計の店',
  '棟梁と工具 ★4-1': '職人の作業台',
  '棟梁と工具 ★4-2': '木の香りの工房',
  '棟梁と工具 ★4-3': '道具箱',
  '棟梁と工具 ★5-1': '棟上げの日',
  '棟梁と工具 ★5-2': '匠の大工道具',
  '喫茶店 ★4-2': 'ナポリタンとクリームソーダ',
  '喫茶店 ★5-1': 'サイフォンの香り',
  '駄菓子屋 ★4-1': 'ずらり駄菓子の棚',
  '駄菓子屋 ★4-2': 'ラムネと夏の縁側',
  '駄菓子屋 ★5-1': '駄菓子屋の夕暮れ',
  '商店街のお客さん ★1-1': 'おつかいの男の子',
  '商店街のお客さん ★1-2': '学校帰りの寄り道',
  '商店街のお客さん ★1-3': '夕方のお買い物',
  '商店街のお客さん ★1-4': '朝のコーヒー',
  '商店街のお客さん ★1-5': 'おばあちゃんの買い物かご',
  '商店街のお客さん ★2-1': 'ベンチでひと休み',
  '商店街のお客さん ★2-2': '雨の日の商店街',
  '商店街のお客さん ★2-3': '親子でお買い物',
  '商店街のお客さん ★2-4': '食べ歩きコロッケ',
  '商店街のお客さん ★3-1': '仲よし夫婦の散歩',
  '商店街のお客さん ★3-2': 'にぎわう夕方',
  '商店街のお客さん ★4-1': '満員の商店街',
  '商店街のお祭り ★1-1': 'ちょうちん',
  '商店街のお祭り ★1-2': 'うちわ',
  '商店街のお祭り ★2-1': '金魚すくい',
  '商店街のお祭り ★2-2': 'わたあめの屋台',
  '商店街のお祭り ★2-3': 'ヨーヨーつり',
  '商店街のお祭り ★3-1': 'やきそばの屋台',
  '商店街のお祭り ★3-2': 'おみこし',
  '商店街のお祭り ★4-1': '盆おどりのやぐら',
  '商店街のお祭り ★4-2': '夜店の通り',
  '商店街のお祭り ★4-3': 'たいこのダイゴ',
  '商店街のお祭り ★5-1': '夜空の大花火',
  '商店街のお祭り ★5-2': 'お祭りの夜',
  'レイナと仲間たち ★1-1': 'おはよう商店街',
  'レイナと仲間たち ★2-1': 'モモのおてつだい',
  'レイナと仲間たち ★3-1': 'パン屋のゴロウさん',
  'レイナと仲間たち ★3-2': 'パティシエのミサキ',
  'レイナと仲間たち ★4-1': '喫茶店のハルト',
  'レイナと仲間たち ★4-2': '駄菓子屋のキヨさん',
  'レイナと仲間たち ★4-3': 'トレーナーのダイゴ',
  'レイナと仲間たち ★4-4': '揚げ物屋のタクミ',
  'レイナと仲間たち ★5-1': 'レイナとモモ',
  'レイナと仲間たち ★5-2': 'みんなで記念写真',
  'レイナと仲間たち ★5-3': '浴衣で花火見物',
  'レイナと仲間たち ★5-4': 'よみがえった商店街',
};

/** イベントのカードの一覧（セットの順、各セット★1から）。★1〜★3 は、そのお店のアイテムの絵を使う（絵がない所は仮の名前） */
export function cardList(ev: CardEventDef = CARD_EVENT): CardDef[] {
  const out: CardDef[] = [];
  ev.sets.forEach((s, si) => {
    const kinds = s.chains.flatMap((c) => (CHAIN_BY_KEY.get(c)?.tiers ?? []).map((_, t) => kindOf(c, t + 1)));
    let ki = 0;
    CARD_SET_MIX[s.level].forEach((n, i) => {
      const star = i + 1;
      for (let j = 0; j < n; j++) {
        const kind = star <= 3 ? kinds[ki++] : undefined;
        const key = `${s.name} ★${star}-${j + 1}`;
        const name = kind !== undefined ? itemName(kind) : (CARD_TITLES[key] ?? key);
        out.push({ id: out.length, set: si, star, name, ...(kind !== undefined ? { kind } : {}) });
      }
    });
  });
  return out;
}
let cache: { ev: CardEventDef; list: CardDef[] } | null = null;
export function cards(): CardDef[] {
  if (cache?.ev !== CARD_EVENT || cache.list.length === 0) cache = { ev: CARD_EVENT, list: cardList() };
  return cache.list;
}

/** プレイヤーのカードの記録（今のイベントの分） */
export type CardState = {
  ev: string;
  /** ミッションの日（日本時間） */
  day: string;
  prog: Partial<Record<CardMissionKey, number>>;
  /** 今日終わったミッションの番号 */
  done: number[];
  /** まだ開けていないパック */
  packs: Record<PackType, number>;
  /** カードごとの持っている枚数 */
  owned: number[];
  stars: number;
  /** ★5 が出ないまま開けた金のパックの数 */
  pity: number;
  /** そろったセットの番号 */
  sets: number[];
  album?: boolean;
  /** 交換所の金のパック・カードえらびを使った日 */
  tradeGold?: string;
  tradePick?: string;
  /** イベントが終わって、星とパックをコインに変えた */
  settled?: boolean;
  /** そのとき変えた星・パックの数と、コイン（あとで入ったときのお知らせ用） */
  settledStars?: number;
  settledPacks?: number;
  settledCoins?: number;
};

export function cardEventActive(now: number, ev: CardEventDef = CARD_EVENT): boolean {
  if (!ev.start) return false;
  const d = jstDay(now);
  return ev.start <= d && d <= ev.end;
}

function freshState(now: number): CardState {
  return {
    ev: CARD_EVENT.id, day: jstDay(now), prog: {}, done: [],
    packs: { wood: 0, silver: 0, gold: 0 }, owned: cards().map(() => 0), stars: 0, pity: 0, sets: [],
  };
}

type CardHolder = { cards?: CardState; cardHistory?: Record<string, number[]> };

/** 今のイベントの記録（日が変わっていればミッションを新しくする）。イベント中でなければ null */
export function cardState(p: CardHolder, now: number): CardState | null {
  if (!cardEventActive(now)) return null;
  if (!p.cards || p.cards.ev !== CARD_EVENT.id) {
    if (p.cards) p.cardHistory = { ...(p.cardHistory ?? {}), [p.cards.ev]: p.cards.owned };
    p.cards = freshState(now);
  }
  const c = p.cards;
  const d = jstDay(now);
  if (c.day !== d) {
    c.day = d;
    c.prog = {};
    c.done = [];
  }
  return c;
}

/** イベントが終わっていたら、残った星と開けていないパックをコインに変える（1回だけ）。変えたコインを返す */
export function cardSettle(p: CardHolder & { coins: number }, now: number): number {
  const c = p.cards;
  if (!c || c.settled) return 0;
  if (c.ev === CARD_EVENT.id && cardEventActive(now)) return 0;
  if (c.ev === CARD_EVENT.id && CARD_EVENT.start && jstDay(now) < CARD_EVENT.start) return 0;
  const packs = PACK_TYPES.reduce((a, t) => a + (c.packs[t] ?? 0), 0);
  const coins = c.stars * STAR_TO_COINS + PACK_TYPES.reduce((a, t) => a + (c.packs[t] ?? 0) * PACK_TO_COINS[t], 0);
  p.coins += coins;
  c.settledStars = c.stars;
  c.settledPacks = packs;
  c.settledCoins = coins;
  c.stars = 0;
  c.packs = { wood: 0, silver: 0, gold: 0 };
  c.settled = true;
  return coins;
}

/**
 * ミッションを進める。新しく終わったミッションの番号を返す（パックはもう入っている）。
 * n がマイナス（売ったのを元に戻したなど）で、終わっていたミッションに届かなくなったら、まだ開けていないパックを返してもらう
 */
export function cardTrack(p: CardHolder, key: CardMissionKey, n: number, now: number): number[] {
  const c = cardState(p, now);
  if (!c || !n) return [];
  c.prog[key] = Math.max(0, (c.prog[key] ?? 0) + n);
  if (n < 0) {
    CARD_MISSIONS.forEach((m, i) => {
      if (m.key !== key || !c.done.includes(i) || (c.prog[key] ?? 0) >= m.n || !(c.packs[m.pack] > 0)) return;
      c.done = c.done.filter((x) => x !== i);
      c.packs[m.pack]--;
    });
    return [];
  }
  const fin: number[] = [];
  CARD_MISSIONS.forEach((m, i) => {
    if (m.key !== key || c.done.includes(i) || (c.prog[key] ?? 0) < m.n) return;
    c.done.push(i);
    c.packs[m.pack]++;
    fin.push(i);
  });
  return fin;
}

function rollStar(odds: number[], rng: () => number): number {
  let r = rng() * odds.reduce((a, b) => a + b, 0);
  for (let i = 0; i < odds.length; i++) {
    r -= odds[i]!;
    if (r < 0) return i + 1;
  }
  let top = 1;
  odds.forEach((o, i) => { if (o > 0) top = i + 1; });
  return top;
}

function pickCard(c: CardState, star: number, rng: () => number, onlyNew = false): number {
  const pool = cards().filter((d) => d.star === star && (!onlyNew || !c.owned[d.id]));
  const list = pool.length ? pool : cards().filter((d) => d.star === star);
  const w = list.map((d) => (c.owned[d.id] ? 1 : NEW_CARD_WEIGHT));
  let r = rng() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < list.length; i++) {
    r -= w[i]!;
    if (r < 0) return list[i]!.id;
  }
  return list[list.length - 1]!.id;
}

/** カードを1枚入れる。ダブりなら星。新しいカードなら true */
function addCard(c: CardState, id: number): boolean {
  const fresh = !c.owned[id];
  if (!fresh) c.stars += DUPE_STARS[cards()[id]!.star - 1]!;
  c.owned[id] = (c.owned[id] ?? 0) + 1;
  return fresh;
}

/** そろったばかりのセットと、アルバムがそろったか */
function checkDone(c: CardState): { sets: number[]; album: boolean } {
  const sets: number[] = [];
  CARD_EVENT.sets.forEach((_, si) => {
    if (c.sets.includes(si)) return;
    if (cards().every((d) => d.set !== si || (c.owned[d.id] ?? 0) > 0)) {
      c.sets.push(si);
      sets.push(si);
    }
  });
  const album = !c.album && c.sets.length === CARD_EVENT.sets.length;
  if (album) c.album = true;
  return { sets, album };
}

export type CardOpenResult = { cards: number[]; fresh: boolean[]; stars: number; sets: number[]; album: boolean; promo?: PromoRank };

/** 木のパックの昇格。しなければ undefined */
function rollPromo(pack: PackType, rng: () => number): PromoRank | undefined {
  if (pack !== 'wood' || rng() >= PROMO_RATE) return undefined;
  let r = rng() * PROMO_STOP.reduce((a, s) => a + s.p, 0);
  for (const s of PROMO_STOP) {
    r -= s.p;
    if (r < 0) return s.to;
  }
  return PROMO_STOP[PROMO_STOP.length - 1]!.to;
}

/** パックを開ける（パックの数は呼ぶ前に確かめる） */
export function openPack(c: CardState, pack: PackType, rng: () => number): CardOpenResult {
  c.packs[pack]--;
  const stars0 = c.stars;
  const got: number[] = [];
  const fresh: boolean[] = [];
  const promo = rollPromo(pack, rng);
  const put = (star: number, onlyNew: boolean) => {
    const id = pickCard(c, star, rng, onlyNew);
    got.push(id);
    fresh.push(addCard(c, id));
  };
  if (promo === 'rainbow') {
    for (let i = 0; i < RAINBOW_ROW.n; i++) put(rollStar(RAINBOW_ROW.odds, rng), false);
    put(5, true);
    put(5, false);
  } else {
    const pity = pack === 'gold' && c.pity >= CARD_PITY - 1;
    const rows = PACKS[promo ?? pack];
    rows.forEach((row, ri) => {
      for (let i = 0; i < row.n; i++) {
        const last = ri === rows.length - 1 && i === row.n - 1;
        put(pity && last ? 5 : rollStar(row.odds, rng), pity && last);
      }
    });
  }
  const five = got.some((id) => cards()[id]!.star === 5);
  if (five) c.pity = 0;
  else if (pack === 'gold') c.pity++;
  return { cards: got, fresh, stars: c.stars - stars0, ...checkDone(c), ...(promo ? { promo } : {}) };
}

/** 交換所でカードを1枚えらぶ */
export function pickWithStars(c: CardState, id: number): CardOpenResult {
  const fresh = addCard(c, id);
  return { cards: [id], fresh: [fresh], stars: 0, ...checkDone(c) };
}
