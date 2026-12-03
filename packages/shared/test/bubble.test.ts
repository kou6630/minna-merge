// シャボン玉と、シャッターが全部開いたあとの共通納品
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BUBBLE_MS, ENERGY_MAX, GOAL_BLOCK, GOAL_ENERGY, GOAL_MAX, GOAL_MIN, addPlayer, apply, blockInPlay, bubbleCost, canOrder, cellAt, chainOfKind, cloneWorld, commonsFromJson, commonsToJson,
  createCommons, createWorld, emptyWorld, ensureCommonOrders, ensureWorldOrders, goalNeed, kindOf, maxTierOfKind, mulberry32, parseAction, producedChains, syncWorldToCommons,
} from '../src/index.ts';
import type { Item, World } from '../src/index.ts';

const T0 = 1_800_000_000_000;
const rng = mulberry32(5);

function setup() {
  const w = emptyWorld();
  for (let bx = 8; bx < 12; bx++) for (let by = 8; by < 12; by++) w.blocks[by * 20 + bx] = 1;
  addPlayer(w, 'a', 'A', T0, mulberry32(1));
  return { w, p: w.players.get('a')! };
}
function put(w: World, kind: number, cell: number): Item {
  const it: Item = { id: w.nextId++, kind, cell };
  w.items.set(it.id, it);
  w.cells[cell] = it.id;
  return it;
}
function merge(w: World, tier: number, now = T0) {
  const a = put(w, kindOf('bread', tier), cellAt(45, 45));
  const b = put(w, kindOf('bread', tier), cellAt(46, 45));
  return { b, r: apply(w, 'a', { t: 'drop', item: a.id, cell: b.cell }, now, rng) };
}

test('シャボン: Lv3同士を合成すると、Lv4がシャボンに入ってもう1個出る（毎回）。Lv3以下では出ない', () => {
  const { w, p } = setup();
  assert.ok(merge(w, 2).r.ok);
  assert.equal(p.bubbles?.length ?? 0, 0);
  for (const it of [...w.items.values()]) if (it.cell === cellAt(46, 45)) { w.items.delete(it.id); w.cells[it.cell] = 0; }
  const { b, r } = merge(w, 3);
  assert.ok(r.ok);
  assert.equal(b.kind, kindOf('bread', 4));
  assert.equal(p.bubbles!.length, 1);
  const bub = p.bubbles![0]!;
  assert.equal(bub.kind, kindOf('bread', 4));
  assert.equal(bub.until, T0 + BUBBLE_MS);
  // マスはふさがない（盤面のアイテムではない）
  assert.equal(w.cells[bub.cell], 0);
  // セーブ・複製しても残る
  assert.deepEqual(cloneWorld(w).players.get('a')!.bubbles, p.bubbles);
});

test('シャボン: 30秒で消える。消えたあとは割れない', () => {
  const { w, p } = setup();
  merge(w, 3);
  p.gems = 100;
  const id = p.bubbles![0]!.id;
  const late = apply(w, 'a', { t: 'popBubble', bubble: id }, T0 + BUBBLE_MS, rng);
  assert.ok(!late.ok && late.reason === 'no-bubble');
  assert.equal(p.gems, 100);
  // 次の操作で、記録からも消える
  const it = put(w, kindOf('bread', 1), cellAt(50, 50));
  assert.ok(apply(w, 'a', { t: 'grab', item: it.id }, T0 + BUBBLE_MS, rng).ok);
  assert.equal(p.bubbles!.length, 0);
});

test('シャボン: ジェムで割ると、ふつうのアイテムになる。ジェムが足りないと割れない', () => {
  const { w, p } = setup();
  merge(w, 3);
  const bub = p.bubbles![0]!;
  const cost = bubbleCost(bub.kind);
  assert.equal(cost, 5);
  p.gems = cost - 1;
  const no = apply(w, 'a', { t: 'popBubble', bubble: bub.id }, T0 + 1000, rng);
  assert.ok(!no.ok && no.reason === 'gems');
  p.gems = cost + 2;
  const r = apply(w, 'a', { t: 'popBubble', bubble: bub.id }, T0 + 1000, rng);
  assert.ok(r.ok);
  assert.equal(p.gems, 2);
  assert.equal(p.bubbles!.length, 0);
  const sp = r.ops.find((o) => o.t === 'spawn');
  assert.ok(sp && sp.t === 'spawn' && sp.item.kind === bub.kind && sp.item.cell === bub.cell);
  // もう動かせる
  assert.ok(apply(w, 'a', { t: 'grab', item: sp.item.id }, T0 + 1000, rng).ok);
  const again = apply(w, 'a', { t: 'popBubble', bubble: bub.id }, T0 + 1000, rng);
  assert.ok(!again.ok && again.reason === 'no-bubble');
});

test('シャボン: 高いレベルほどジェムが多く要る', () => {
  assert.deepEqual([4, 5, 6, 7, 8].map((t) => bubbleCost(kindOf('bread', t))), [5, 10, 20, 25, 35]);
  assert.equal(maxTierOfKind(kindOf('bread', 1)), 8);
});

test('シャボン: 上に物を置くと、となりへよける。空きがなければ消える', () => {
  const { w, p } = setup();
  merge(w, 3);
  const from = p.bubbles![0]!.cell;
  const it = put(w, kindOf('bread', 1), cellAt(50, 50));
  apply(w, 'a', { t: 'grab', item: it.id }, T0, rng);
  assert.ok(apply(w, 'a', { t: 'drop', item: it.id, cell: from }, T0, rng).ok);
  assert.equal(p.bubbles!.length, 1);
  assert.notEqual(p.bubbles![0]!.cell, from);
  assert.equal(w.cells[p.bubbles![0]!.cell], 0);
  // 全部うめる
  for (let y = 40; y < 60; y++) for (let x = 40; x < 60; x++) if (!w.cells[cellAt(x, y)]) put(w, kindOf('veg', 1), cellAt(x, y));
  assert.ok(apply(w, 'a', { t: 'grab', item: it.id }, T0, rng).ok);
  assert.equal(p.bubbles!.length, 0);
});

test('シャボン: 続けて合成しても、同じマスには重ならない', () => {
  const { w, p } = setup();
  for (let i = 0; i < 6; i++) {
    const a = put(w, kindOf('bread', 3), cellAt(44, 42 + i * 2));
    const b = put(w, kindOf('bread', 3), cellAt(45, 42 + i * 2));
    assert.ok(apply(w, 'a', { t: 'drop', item: a.id, cell: b.cell }, T0 + i, rng).ok);
  }
  assert.equal(p.bubbles!.length, 6);
  assert.equal(new Set(p.bubbles!.map((b) => b.cell)).size, 6);
});

test('シャボン: 届いた操作の形を確かめる', () => {
  assert.deepEqual(parseAction({ t: 'popBubble', bubble: 3 }), { t: 'popBubble', bubble: 3 });
  assert.equal(parseAction({ t: 'popBubble' }), null);
  assert.equal(parseAction({ t: 'popBubble', bubble: 'x' }), null);
});

test('共通納品: 数は人数に合わせる。前と同じ品物は続けて頼まない', () => {
  const crew = (people: number) => ({ people, level: 20, chains: ['bread', 'veg'] });
  assert.equal(goalNeed(crew(1), rng).count, GOAL_MIN);
  assert.equal(goalNeed(crew(4), rng).count, 20);
  assert.equal(goalNeed(crew(99), rng).count, GOAL_MAX);
  for (let i = 0; i < 200; i++) assert.notEqual(goalNeed(crew(1), rng, kindOf('bread', 4)).kind, kindOf('bread', 4));
});

test('共通納品: 今いる人が作れる品物だけを頼む。だれも作れなくなったら、数はそのままで品物を差しかえる', () => {
  const w = createWorld(mulberry32(8));
  for (let i = 0; i < w.blocks.length; i++) if (blockInPlay(i)) w.blocks[i] = 1;
  addPlayer(w, 'a', 'A', T0, mulberry32(1));
  const p = w.players.get('a')!;
  p.level = 25; // レベルは高くても、動く発生器はパン窯だけ
  assert.deepEqual(producedChains(w, p), ['bread']);
  for (let i = 0; i < 30; i++) {
    w.worldOrders = [];
    ensureWorldOrders(w, rng);
    assert.equal(chainOfKind(w.worldOrders[0]!.needs[0]!.kind).key, 'bread');
  }
  const o = w.worldOrders[0]!;
  o.needs[0] = { kind: kindOf('fish', 4), count: 5, have: 3 };
  ensureWorldOrders(w, rng);
  assert.equal(w.worldOrders[0]!.id, o.id);
  assert.equal(chainOfKind(w.worldOrders[0]!.needs[0]!.kind).key, 'bread');
  assert.equal(w.worldOrders[0]!.needs[0]!.have, 3);
  assert.ok(canOrder(p, w.worldOrders[0]!.needs[0]!.kind, producedChains(w, p)));
});

test('共通納品: 注文からだけ進む（直接は渡せない）', () => {
  const w = createWorld(mulberry32(8));
  for (let i = 0; i < w.blocks.length; i++) if (blockInPlay(i)) w.blocks[i] = 1;
  addPlayer(w, 'a', 'A', T0, mulberry32(1));
  ensureWorldOrders(w, rng);
  const o = w.worldOrders.find((x) => x.block === GOAL_BLOCK)!;
  const it = put(w, o.needs[0]!.kind, cellAt(8, 92));
  const r = apply(w, 'a', { t: 'contribute', order: o.id, item: it.id }, T0, rng);
  assert.ok(!r.ok && r.reason === 'no-order');
});

test('共通納品（みんなで）: シャッターが全部開くまでは出ず、全部開くと1つ出る。ほかの盤面にも同じ物が届く', () => {
  const c = createCommons();
  ensureCommonOrders(c, 10, rng);
  assert.ok(c.orders.length && c.orders.every((o) => o.block !== GOAL_BLOCK));
  for (let i = 0; i < c.blocks.length; i++) if (blockInPlay(i)) c.blocks[i] = 1;
  ensureCommonOrders(c, 10, rng, { people: 3, level: 10, chains: ['bread', 'flower'] });
  assert.equal(c.orders.length, 1);
  assert.equal(c.orders[0]!.block, GOAL_BLOCK);
  assert.equal(c.orders[0]!.needs[0]!.count, 15);
  // もう一度呼んでも、途中の数はそのまま
  c.orders[0]!.needs[0]!.have = 4;
  ensureCommonOrders(c, 10, rng, { people: 8, level: 10, chains: ['veg'] });
  assert.equal(c.orders[0]!.needs[0]!.have, 4);
  assert.deepEqual(commonsFromJson(JSON.parse(JSON.stringify(commonsToJson(c)))).orders, c.orders);
  const w = createWorld(mulberry32(2));
  syncWorldToCommons(w, c, rng);
  assert.deepEqual(w.worldOrders, c.orders);
});

test('共通納品（ひとり）: 注文で渡すと数が進み、そろうとスタミナ50と次の品物', () => {
  const w = createWorld(mulberry32(3));
  for (let i = 0; i < w.blocks.length; i++) if (blockInPlay(i)) w.blocks[i] = 1;
  ensureWorldOrders(w, rng);
  addPlayer(w, 'a', 'A', T0, mulberry32(1));
  const p = w.players.get('a')!;
  const goal = w.worldOrders.find((o) => o.block === GOAL_BLOCK)!;
  assert.equal(w.worldOrders.length, 1);
  const n = goal.needs[0]!;
  n.have = n.count - 1;
  const kind = n.kind;
  p.orders[0]!.needs = [{ kind, count: 1, have: 0 }];
  p.energy = ENERGY_MAX;
  p.level = 20; // レベルが低いと、頼める品物が1種類しかない
  let cell = 0;
  for (let i = 0; i < w.cells.length; i++) if (!w.cells[i] && w.blocks[Math.floor(Math.floor(i / 100) / 5) * 20 + Math.floor((i % 100) / 5)]) { cell = i; break; }
  const it = put(w, kind, cell);
  const r = apply(w, 'a', { t: 'deliver', order: p.orders[0]!.id, item: it.id }, T0, rng);
  assert.ok(r.ok, JSON.stringify(r));
  const e = r.events.find((x) => x.t === 'goalDone');
  assert.ok(e && e.t === 'goalDone' && e.energy === GOAL_ENERGY && e.kind === kind);
  // 上限をこえてもらえる（レベルアップした分があれば、それも足される）
  assert.ok(p.energy >= ENERGY_MAX + GOAL_ENERGY);
  assert.ok(!r.events.some((x) => x.t === 'unlock'));
  assert.equal(w.worldOrders.length, 1);
  assert.notEqual(w.worldOrders[0]!.id, goal.id);
  assert.notEqual(w.worldOrders[0]!.needs[0]!.kind, kind);
  assert.equal(w.worldOrders[0]!.needs[0]!.have, 0);
});
