import { test } from 'node:test';
import assert from 'node:assert/strict';
import { N, REELS, SlotMachine, judge } from '../src/slot/core.ts';

test('リールは21コマ', () => {
  for (const r of REELS) assert.equal(r.length, N);
});

test('当たっていない役は、どこで押してもそろわない。ナビどおりならベルは毎回9枚', () => {
  const m = new SlotMachine(1);
  let bad = 0;
  for (let g = 0; g < 40000; g++) {
    const st = m.start();
    const first = st.nav ?? Math.floor(Math.random() * 3);
    const order = [first, ...[0, 1, 2].filter((r) => r !== first)];
    const stops: number[] = [];
    for (const r of order) stops[r] = m.stop(r, Math.floor(Math.random() * N));
    const j = judge(stops);
    const e = m.end();
    const f = st.flag;
    // ハズレ・押し順ベルの不正解では、何も払わない
    if (f === 'HZ' && (j.payout || j.replay) && !st.special) bad++;
    if (f === 'RP' && !e.replay) bad++;
    if (!['WCH', 'SCH', 'KAKU'].includes(f) && j.cherry !== 'none') bad++;
    if (st.nav !== null && e.payout !== 9) bad++;
  }
  assert.equal(bad, 0);
});

test('左リールに BAR を狙えば、弱/強チェリーは下段（強は中右に合体停止）、確定チェリーは中段に止まる', () => {
  const b = REELS[0]!.indexOf('BAR'); // b=3: 上段BAR→c=2, 中段BAR→c=3, 下段BAR→c=4
  for (const flag of ['WCH', 'SCH', 'KAKU'] as const) {
    // BAR 上段付近（c=1, 2）を狙う
    for (const p of [b - 2, b - 1]) {
      const m = new SlotMachine(1);
      (m as unknown as { draw: () => string }).draw = () => flag;
      m.start();
      const c0 = m.stop(0, (p + N) % N);
      const c1 = m.stop(1, 0);
      const c2 = m.stop(2, 0);
      const j = judge([c0, c1, c2]);
      if (flag === 'KAKU') {
        assert.equal(j.cherry, 'center', `${flag} p=${p}`);
      } else {
        assert.equal(j.cherry, 'lower', `${flag} p=${p}`);
        if (flag === 'WCH') assert.equal(j.mg, 0, `弱チェリーは中右に合体図柄なし p=${p}`);
        if (flag === 'SCH') assert.ok(j.mg >= 1, `強チェリーは中右に合体図柄あり p=${p}`);
      }
      m.end();
    }
  }
});
