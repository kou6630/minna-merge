// カード集めイベント
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  CARD_EVENT, CARD_MISSIONS, CARD_PICK_COST, CARD_PITY, CARD_SET_MIX, CARD_TRADE, PACK_TO_COINS, PROMO_RATE, STAR_TO_COINS, addPlayer, apply, cardState, cardTrackEvents, cards, cellAt,
  emptyWorld, kindOf, mulberry32, openPack, parseAction,
} from '../src/index.ts';
import type { Item, Player, World } from '../src/index.ts';

const DAY = 86400_000;
const T0 = Date.UTC(2027, 0, 10, 3); // 日本時間 2027-01-10 昼
const rng = mulberry32(7);
const on = () => { CARD_EVENT.start = '2027-01-01'; CARD_EVENT.end = '2027-01-31'; };
const off = () => { CARD_EVENT.start = ''; CARD_EVENT.end = ''; };
after(off);

function setup(): { w: World; p: Player } {
  const w = emptyWorld();
  for (let bx = 8; bx < 12; bx++) for (let by = 8; by < 12; by++) w.blocks[by * 20 + bx] = 1;
  addPlayer(w, 'a', 'Aさん', T0);
  return { w, p: w.players.get('a')! };
}
function put(w: World, kind: number, x: number, y: number): Item {
  const it: Item = { id: w.nextId++, kind, cell: cellAt(x, y) };
  w.items.set(it.id, it);
  w.cells[it.cell] = it.id;
  return it;
}

test('カードは12セット×12枚。むずかしさごとの★の数・★5は全部で14枚', () => {
  const all = cards();
  assert.equal(all.length, 144);
  CARD_EVENT.sets.forEach((s, si) => {
    const list = all.filter((d) => d.set === si);
    assert.equal(list.length, 12);
    assert.deepEqual([1, 2, 3, 4, 5].map((st) => list.filter((d) => d.star === st).length), CARD_SET_MIX[s.level]);
  });
  assert.equal(all.filter((d) => d.star === 5).length, 14);
  assert.equal(CARD_MISSIONS.length, 10);
  assert.deepEqual(['wood', 'silver', 'gold'].map((t) => CARD_MISSIONS.filter((m) => m.pack === t).length), [6, 3, 1]);
});

test('イベントをやっていないときは、パックを開けられない', () => {
  off();
  const { w } = setup();
  const r = apply(w, 'a', { t: 'cardOpen', pack: 'wood' }, T0, rng);
  assert.ok(!r.ok && r.reason === 'no-event');
});

test('ゲームに入ると「ゲームに入る」が終わり、マージで「マージ」が進む', () => {
  on();
  const { w, p } = setup();
  const c = cardState(p, T0)!;
  assert.ok(c.done.includes(0));
  assert.equal(c.packs.wood, 1);
  const a = put(w, kindOf('bread', 5), 45, 45);
  const b = put(w, kindOf('bread', 5), 47, 45);
  const r = apply(w, 'a', { t: 'drop', item: a.id, cell: b.cell }, T0, rng);
  assert.ok(r.ok);
  assert.equal(c.prog.merge, 1);
  assert.equal(c.prog.tier5, 1);
  // マージ30回・80回で木と銀
  const ev = cardTrackEvents(p, 'merge', 79, T0);
  assert.deepEqual(ev.map((e) => e.t === 'cardMission' && e.mission), [1, 8]);
  assert.equal(c.packs.wood, 2);
  assert.equal(c.packs.silver, 1);
  // 次の日はミッションが新しくなる（パックは残る）
  const c2 = cardState(p, T0 + DAY)!;
  assert.deepEqual(c2.done, []);
  assert.equal(c2.packs.silver, 1);
});

test('パックの枚数と、必ず出る★', () => {
  on();
  const { w, p } = setup();
  const c = cardState(p, T0)!;
  const all = cards();
  for (let i = 0; i < 30; i++) {
    for (const [pack, n, min] of [['wood', 4, 1], ['silver', 5, 3], ['gold', 6, 4]] as const) {
      c.packs[pack] = 1;
      c.pity = 0;
      const r = apply(w, 'a', { t: 'cardOpen', pack }, T0, rng);
      assert.ok(r.ok);
      const e = r.events.find((x) => x.t === 'cardPack');
      assert.ok(e && e.t === 'cardPack');
      if (e.promo) continue; // 木の昇格は下のテストで
      assert.equal(e.cards.length, n);
      assert.ok(Math.max(...e.cards.map((id) => all[id]!.star)) >= min);
    }
  }
  const r = apply(w, 'a', { t: 'cardOpen', pack: 'gold' }, T0, rng);
  assert.ok(!r.ok && r.reason === 'no-pack');
});

test('木のパックの昇格: 銀・金・虹（虹は★5が2枚で、1枚は持っていない★5）', () => {
  on();
  const all = cards();
  const seq = (vals: number[]) => { const rest = mulberry32(3); return () => (vals.length ? vals.shift()! : rest()); };
  const open = (vals: number[], prep?: (c: ReturnType<typeof cardState> & object) => void) => {
    const { w, p } = setup();
    const c = cardState(p, T0)!;
    prep?.(c);
    c.packs.wood = 1;
    const r = apply(w, 'a', { t: 'cardOpen', pack: 'wood' }, T0, seq(vals));
    assert.ok(r.ok);
    const e = r.events.find((x) => x.t === 'cardPack');
    assert.ok(e && e.t === 'cardPack');
    return e;
  };
  const plain = open([0.5]);
  assert.equal(plain.promo, undefined);
  assert.equal(plain.cards.length, 4);
  const silver = open([0.01, 0.1]);
  assert.equal(silver.promo, 'silver');
  assert.equal(silver.cards.length, 5);
  const gold = open([0.01, 0.5]);
  assert.equal(gold.promo, 'gold');
  assert.equal(gold.cards.length, 6);
  // ★5 を1枚だけ残して全部持っている → 虹の5枚目は、その1枚
  const fives = all.filter((d) => d.star === 5);
  const left = fives[3]!.id;
  const rb = open([0.01, 0.99], (c) => { for (const d of fives) if (d.id !== left) c.owned[d.id] = 1; });
  assert.equal(rb.promo, 'rainbow');
  assert.equal(rb.cards.length, 6);
  assert.equal(all[rb.cards[4]!]!.star, 5);
  assert.equal(all[rb.cards[5]!]!.star, 5);
  assert.equal(rb.cards[4], left);
  assert.equal(rb.fresh[4], true);
});

test('木のパックの昇格は、だいたい3%', () => {
  on();
  const { p } = setup();
  const c = cardState(p, T0)!;
  const r = mulberry32(11);
  const N = 20000;
  let n = 0;
  c.packs.wood = N;
  for (let i = 0; i < N; i++) if (openPack(c, 'wood', r).promo) n++;
  assert.ok(Math.abs(n / N - PROMO_RATE) < 0.005, `${n / N}`);
});

test('天井: ★5が出ないまま10回目の金のパックは、持っていない★5が必ず出る', () => {
  on();
  const { w, p } = setup();
  const c = cardState(p, T0)!;
  const all = cards();
  c.pity = CARD_PITY - 1;
  c.packs.gold = 1;
  const r = apply(w, 'a', { t: 'cardOpen', pack: 'gold' }, T0, () => 0.999);
  assert.ok(r.ok);
  const e = r.events.find((x) => x.t === 'cardPack');
  assert.ok(e && e.t === 'cardPack');
  const five = e.cards.filter((id) => all[id]!.star === 5);
  assert.ok(five.length >= 1);
  assert.equal(c.pity, 0);
});

test('ダブりは星になる。交換所: 金は1日1回、えらべるのは持っていない★3まで', () => {
  on();
  const { w, p } = setup();
  const c = cardState(p, T0)!;
  const all = cards();
  const one = all.find((d) => d.star === 4)!;
  c.owned[one.id] = 1;
  c.stars = 1000;
  // 持っているカードはえらべない
  const bad = apply(w, 'a', { t: 'cardTrade', what: 'pick', card: one.id }, T0, rng);
  assert.ok(!bad.ok && bad.reason === 'bad-card');
  // 星が足りないと、★5 はえらべない
  const s5 = all.find((d) => d.star === 5)!;
  c.stars = CARD_PICK_COST[4]! - 1;
  const short = apply(w, 'a', { t: 'cardTrade', what: 'pick', card: s5.id }, T0, rng);
  assert.ok(!short.ok && short.reason === 'stars');
  c.stars = 1000;
  const s1 = all.find((d) => d.star === 1)!;
  assert.ok(apply(w, 'a', { t: 'cardTrade', what: 'pick', card: s1.id }, T0, rng).ok);
  assert.equal(c.owned[s1.id], 1);
  const s2 = all.find((d) => d.star === 2)!;
  const again = apply(w, 'a', { t: 'cardTrade', what: 'pick', card: s2.id }, T0, rng);
  assert.ok(!again.ok && again.reason === 'today');
  const g1 = apply(w, 'a', { t: 'cardTrade', what: 'gold' }, T0, rng);
  assert.ok(g1.ok && g1.events.some((e) => e.t === 'cardTraded' && e.pack === 'gold'));
  const g2 = apply(w, 'a', { t: 'cardTrade', what: 'gold' }, T0, rng);
  assert.ok(!g2.ok && g2.reason === 'today');
  assert.ok(apply(w, 'a', { t: 'cardTrade', what: 'silver' }, T0, rng).ok);
  assert.ok(apply(w, 'a', { t: 'cardTrade', what: 'silver' }, T0, rng).ok);
  assert.equal(c.stars, 1000 - CARD_PICK_COST[0]! - CARD_TRADE.gold - CARD_TRADE.silver * 2);
  assert.deepEqual([c.packs.gold, c.packs.silver], [1, 2]);
  // 次の日はまた金と交換でき、★5 もえらべる
  assert.ok(apply(w, 'a', { t: 'cardTrade', what: 'gold' }, T0 + DAY, rng).ok);
  const st = c.stars;
  assert.ok(apply(w, 'a', { t: 'cardTrade', what: 'pick', card: s5.id }, T0 + DAY, rng).ok);
  assert.equal(st - c.stars, CARD_PICK_COST[4]);
});

test('セットがそろうとごほうび（レイナのセットはスタミナ500・紫1）。全部そろうとアルバムのごほうび', () => {
  on();
  const { w, p } = setup();
  const c = cardState(p, T0)!;
  const all = cards();
  const reina = CARD_EVENT.sets.findIndex((s) => s.key === 'reina');
  // レイナのセットの★1だけ残して、ほかは全部持っている
  const last = all.find((d) => d.set === reina && d.star === 1)!;
  for (const d of all) if (d.id !== last.id) c.owned[d.id] = 1;
  for (let si = 0; si < CARD_EVENT.sets.length; si++) if (si !== reina) c.sets.push(si);
  const e0 = p.energy; const g0 = p.gems; const inbox0 = p.inbox.length;
  c.stars = CARD_PICK_COST[0]!;
  const r = apply(w, 'a', { t: 'cardTrade', what: 'pick', card: last.id }, T0, rng);
  assert.ok(r.ok);
  assert.ok(r.events.some((e) => e.t === 'cardSet' && e.set === reina));
  assert.ok(r.events.some((e) => e.t === 'cardAlbum'));
  assert.equal(p.energy - e0, 500 + 2000);
  assert.equal(p.gems - g0, 50 + 300);
  assert.deepEqual(p.inbox.slice(inbox0), [kindOf('gift', 4), kindOf('gift', 4), kindOf('gift', 3), kindOf('gift', 3)]);
  assert.deepEqual(p.badges, [CARD_EVENT.id]);
});

test('イベントが終わると、残った星と開けていないパックはコインに変わる', () => {
  on();
  const { w, p } = setup();
  const c = cardState(p, T0)!;
  c.stars = 40;
  c.packs = { wood: 2, silver: 1, gold: 0 };
  const coins0 = p.coins;
  const end = Date.UTC(2027, 1, 2, 3);
  // 入り直したときに、コインになる（1回だけ）
  addPlayer(w, 'a', 'Aさん', end);
  addPlayer(w, 'a', 'Aさん', end + DAY);
  const want = 40 * STAR_TO_COINS + 2 * PACK_TO_COINS.wood + PACK_TO_COINS.silver;
  assert.equal(p.coins - coins0, want);
  assert.equal(c.stars, 0);
  assert.deepEqual(c.packs, { wood: 0, silver: 0, gold: 0 });
  assert.ok(c.settled);
  // あとで入った人にお知らせを出せるように、変えた数を残す
  assert.deepEqual([c.settledStars, c.settledPacks, c.settledCoins], [40, 3, want]);
});

test('コインのミッションは、売ったのを元に戻すと、まだ開けていないパックを返してもらう', () => {
  on();
  const { p } = setup();
  const c = cardState(p, T0)!;
  const i = CARD_MISSIONS.findIndex((m) => m.key === 'coins');
  const m = CARD_MISSIONS[i]!;
  const w0 = c.packs[m.pack];
  cardTrackEvents(p, 'coins', m.n, T0);
  assert.ok(c.done.includes(i));
  assert.equal(c.packs[m.pack], w0 + 1);
  cardTrackEvents(p, 'coins', -m.n, T0);
  assert.ok(!c.done.includes(i));
  assert.equal(c.packs[m.pack], w0);
  // もう一度集めれば、また終わる
  assert.equal(cardTrackEvents(p, 'coins', m.n, T0).length, 1);
});

test('金のパックのミッションは、注文に渡したアイテムの個数で数える（30個）', () => {
  on();
  const { w, p } = setup();
  const c = cardState(p, T0)!;
  const o = p.orders[0]!;
  p.storage[0] = o.needs[0]!.kind;
  assert.ok(apply(w, 'a', { t: 'deliver', order: o.id, slot: 0 }, T0, rng).ok);
  assert.equal(c.prog.items, 1);
  const i = CARD_MISSIONS.findIndex((m) => m.key === 'items');
  assert.deepEqual([CARD_MISSIONS[i]!.n, CARD_MISSIONS[i]!.pack], [30, 'gold']);
  const g0 = c.packs.gold;
  cardTrackEvents(p, 'items', 29, T0);
  assert.ok(c.done.includes(i));
  assert.equal(c.packs.gold, g0 + 1);
});

test('届いたカードの操作の形を確かめる', () => {
  assert.deepEqual(parseAction({ t: 'cardOpen', pack: 'gold' }), { t: 'cardOpen', pack: 'gold' });
  assert.equal(parseAction({ t: 'cardOpen', pack: 'diamond' }), null);
  assert.deepEqual(parseAction({ t: 'cardTrade', what: 'pick', card: 3 }), { t: 'cardTrade', what: 'pick', card: 3 });
  assert.equal(parseAction({ t: 'cardTrade', what: 'pick' }), null);
});
