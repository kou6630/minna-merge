// 機械割のシミュレーション: node apps/client/src/slot/sim.ts [ゲーム数]
import { SlotMachine, symAt, N } from './core.ts';
const G = Number(process.argv[2] ?? 2_000_000);
for (let set = 1; set <= 6; set++) {
  const m = new SlotMachine(set);
  let inM = 0, out = 0, atG = 0, mismatch = 0, normalG = 0, normalIn = 0, normalOut = 0;
  const firstHit: number[] = [];
  let sinceAt = 0;
  for (let g = 0; g < G; g++) {
    const st = m.start();
    const inAt = m.inAt;
    if (!st.free) inM += 3;
    if (inAt) atG++;
    // 押し順: AT 中はナビどおり、通常時はでたらめ（左から押す人が多い: 左 60%）
    const first = st.nav ?? (Math.random() < 0.6 ? 0 : Math.random() < 0.5 ? 1 : 2);
    const order = [first, ...[0, 1, 2].filter((r) => r !== first)];
    for (const r of order) {
      let p = Math.floor(Math.random() * N);
      // 7 をそろえる合図のときは、目押しする（ねらった絵柄が中段に来る位置で押す）
      if (st.special) for (let k = 0; k < N; k++) if (symAt(r, p + 2) === st.special) break; else p++;
      m.stop(r, p);
    }
    const e = m.end();
    out += e.payout;
    if (!inAt && !m.inAt) { normalG++; if (!st.free) normalIn += 3; normalOut += e.payout; }
    sinceAt++;
    for (const n of e.notices) if (n.t === 'atStart') { firstHit.push(sinceAt); sinceAt = 0; }
    void mismatch;
  }
  // リプレイ分も含めた機械割（入れたメダル: リプレイで払わなかった分は入れていない）
  const rate = (out / inM) * 100;
  const avgHit = firstHit.length ? (G / m.counts.at).toFixed(0) : '-';
  console.log(`設定${set}: 機械割 ${rate.toFixed(1)}%  AT初当たり 1/${avgHit}  CZ 1/${(G / m.counts.cz).toFixed(0)} 成功${((m.counts.czOk / m.counts.cz) * 100).toFixed(0)}%  AT中のゲーム割合 ${(atG / G * 100).toFixed(1)}%  通常時コイン持ち ${(50 / ((normalIn - normalOut) / normalG)).toFixed(0)}G/50枚`);
}
