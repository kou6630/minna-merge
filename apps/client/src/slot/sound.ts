// スロットの効果音（音のファイルは使わず、その場で作る）
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
const ac = () => {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
};
export function setMuted(m: boolean) { muted = m; if (master) master.gain.value = m ? 0 : 0.5; }
export const isMuted = () => muted;

function tone(freq: number, dur: number, opts: { type?: OscillatorType; vol?: number; at?: number; slide?: number; attack?: number } = {}) {
  if (muted) return;
  const a = ac();
  const t = a.currentTime + (opts.at ?? 0);
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = opts.type ?? 'square';
  o.frequency.setValueAtTime(freq, t);
  if (opts.slide) o.frequency.exponentialRampToValueAtTime(opts.slide, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(opts.vol ?? 0.15, t + (opts.attack ?? 0.005));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master!);
  o.start(t);
  o.stop(t + dur + 0.02);
}
function noise(dur: number, opts: { vol?: number; at?: number; hp?: number; lp?: number } = {}) {
  if (muted) return;
  const a = ac();
  const t = a.currentTime + (opts.at ?? 0);
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = a.createBufferSource();
  s.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = opts.lp ? 'lowpass' : 'highpass';
  f.frequency.value = opts.lp ?? opts.hp ?? 800;
  const g = a.createGain();
  g.gain.value = opts.vol ?? 0.2;
  s.connect(f).connect(g).connect(master!);
  s.start(t);
}

export const sfx = {
  bet() { tone(1320, 0.05, { vol: 0.08 }); tone(1760, 0.05, { vol: 0.08, at: 0.05 }); },
  lever() { noise(0.08, { vol: 0.35, lp: 900 }); tone(180, 0.12, { type: 'triangle', vol: 0.25 }); },
  stop() { noise(0.05, { vol: 0.3, lp: 2500 }); tone(140, 0.06, { type: 'triangle', vol: 0.2 }); },
  coin(n: number) { for (let i = 0; i < Math.min(n, 15); i++) tone(2093 + (i % 2) * 300, 0.06, { vol: 0.06, at: i * 0.06, type: 'sine' }); },
  replay() { [784, 988, 1175].forEach((f, i) => tone(f, 0.12, { vol: 0.1, at: i * 0.07, type: 'triangle' })); },
  /** キュイン（期待度が高いとき） */
  kyuin() { tone(600, 0.9, { type: 'sawtooth', vol: 0.12, slide: 2400, attack: 0.05 }); tone(900, 0.9, { type: 'square', vol: 0.05, slide: 3600, attack: 0.05 }); },
  /** 予告の「ピコン」 */
  notice(level: number) { const b = 660 + level * 110; tone(b, 0.12, { type: 'triangle', vol: 0.12 }); tone(b * 1.5, 0.18, { type: 'triangle', vol: 0.12, at: 0.08 }); },
  cutin() { noise(0.25, { vol: 0.25, hp: 1500 }); tone(440, 0.3, { type: 'sawtooth', vol: 0.08, slide: 880 }); },
  /** CZ・AT の告知 */
  fanfare(big = false) {
    const seq = big ? [523, 659, 784, 1047, 784, 1047, 1319, 1568] : [659, 784, 988, 1319];
    seq.forEach((f, i) => { tone(f, 0.22, { type: 'square', vol: 0.09, at: i * 0.11 }); tone(f / 2, 0.22, { type: 'triangle', vol: 0.1, at: i * 0.11 }); });
  },
  add() { [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, 0.15, { type: 'square', vol: 0.07, at: i * 0.06 })); },
  freeze() { if (muted) return; tone(60, 1.6, { type: 'sine', vol: 0.4, slide: 30 }); noise(1.2, { vol: 0.12, lp: 300 }); },
  push() { tone(220, 0.08, { type: 'square', vol: 0.15 }); },
  fail() { [392, 330, 262].forEach((f, i) => tone(f, 0.25, { type: 'triangle', vol: 0.1, at: i * 0.18 })); },
};
