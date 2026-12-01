// スロット液晶（2D Canvas）。きれいな2Dイラスト・キャラ・粒子・筆文字演出を軽く滑らかに描く。
// 800×600（4:3）。座標は中央 (0,0)、横 -4〜+4、縦 -3〜+3（1単位 = 100px）で扱う
export type Ambient = 'petal' | 'dust' | 'firefly' | 'flour' | 'festival' | 'gold' | 'storm' | 'mystic' | 'none';

const W = 800;
const H = 600;
const S = 100;
const cx = (x: number) => W / 2 + x * S;
const cy = (y: number) => H / 2 - y * S;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const easeOut = (x: number) => 1 - (1 - clamp01(x)) ** 3;
const easeInOut = (x: number) => { const t = clamp01(x); return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2; };
const backOut = (x: number) => { const t = clamp01(x); const c = 1.7; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

const BRUSH = 'Yuji Boku';
const BRUSH_CHARS = '好機合体狙激熱確定商店街大成功倍超連結前兆回想継続復活祝大入後日談突入残念また来てねマージ図柄をえ！？ラッシュタイムチャンス鬼極サービス引き戻し完走おめでとう揃い0123456789+枚GLv第話続くつづく舞台移動大勝負';
let brushP: Promise<void> | null = null;
function loadBrushFont(): Promise<void> {
  if (!brushP) {
    brushP = (async () => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = `https://fonts.googleapis.com/css2?family=${BRUSH.replace(/ /g, '+')}&text=${encodeURIComponent([...new Set(BRUSH_CHARS)].join(''))}&display=swap`;
      document.head.append(link);
      await new Promise((r) => { link.onload = r; link.onerror = r; setTimeout(r, 1500); });
      await Promise.race([document.fonts.load(`100px "${BRUSH}"`, '好機'), new Promise((r) => setTimeout(r, 1500))]).catch(() => {});
    })();
  }
  return brushP;
}

type Tween = { t0: number; dur: number; fn: (k: number) => void; done?: () => void };
type Spark = { x: number; y: number; vx: number; vy: number; col: string; life: number; age: number; size: number; drag: number; grav: number; tw: number; kind: 'dot' | 'petal' | 'confetti' | 'rain'; rot: number; vrot: number };
type CharSlot = { img: HTMLImageElement; baseX: number; baseY: number; h: number; x: number; y: number; sx: number; sy: number; op: number; flash: number; auraCol: string; aura: number; phase: number; leaving?: boolean };
type Overlay = { render: (g: CanvasRenderingContext2D, t: number) => void; dead?: boolean };

export type LcdScene = { update(dt: number): void; draw(g: CanvasRenderingContext2D, t: number): void };

export class Lcd2D {
  readonly canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private imgs = new Map<string, Promise<HTMLImageElement>>();
  private scene: LcdScene | null = null;
  private bgPrev: HTMLImageElement | null = null;
  private bgCurr: HTMLImageElement | null = null;
  private bgFade = 1;
  private chars: CharSlot[] = [];
  private sparks: Spark[] = [];
  private overlays: Overlay[] = [];
  private tweens: Tween[] = [];
  private t = 0;
  private ambient: Ambient = 'none';
  private extraTimer = 0;
  private shakeAmp = 0;
  private zoom = 1;
  private flashCol = '#ffffff';
  private flashOp = 0;
  private raysCol: string = '#ffd24a';
  private raysOp = 0;
  private raysTimer = 0;
  private speedCol = '#ffffff';
  private speedOp = 0;
  private speedHoriz = false;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.canvas.className = 'sl-lcd-canvas';
    this.g = this.canvas.getContext('2d')!;
  }

  load(url: string): Promise<HTMLImageElement> {
    let p = this.imgs.get(url);
    if (!p) {
      p = new Promise<HTMLImageElement>((res) => {
        const im = new Image();
        im.onload = () => res(im);
        im.onerror = () => res(im);
        im.src = url;
      });
      this.imgs.set(url, p);
    }
    return p;
  }

  preload(urls: string[]) {
    for (const u of urls) void this.load(u);
  }

  private tween(dur: number, fn: (k: number) => void): Promise<void> {
    return new Promise((res) => this.tweens.push({ t0: this.t, dur, fn, done: res }));
  }

  private wait(ms: number) {
    return this.tween(ms / 1000, () => {});
  }

  setScene(scene: LcdScene | null, ambient: Ambient = 'none') {
    this.scene = scene;
    this.ambient = ambient;
    if (scene) this.chars = [];
  }

  async setStage(bgUrl: string, chars: { url: string; x: number; h?: number }[], ambient: Ambient) {
    this.scene = null;
    const [bg, ...cimgs] = await Promise.all([this.load(bgUrl), ...chars.map((c) => this.load(c.url))]);
    if (bg.naturalWidth > 0) {
      this.bgPrev = this.bgCurr;
      this.bgCurr = bg;
      this.bgFade = 0;
      void this.tween(0.55, (q) => { this.bgFade = easeOut(q); if (q >= 1) this.bgPrev = null; });
    }
    // 古いキャラを下へふわっと退場
    for (const c of this.chars) {
      if (c.leaving) continue;
      c.leaving = true;
      const y0 = c.y;
      void this.tween(0.28, (q) => { c.y = y0 + easeInOut(q) * 90; c.op = 1 - q; }).then(() => {
        this.chars = this.chars.filter((x) => x !== c);
      });
    }
    chars.forEach((c, i) => {
      const im = cimgs[i]!;
      if (!im.naturalWidth) return;
      const hPx = (c.h ?? 4.6) * S;
      const baseX = cx(c.x);
      const baseY = H + 8;
      const slot: CharSlot = { img: im, baseX, baseY, h: hPx, x: baseX, y: baseY + 140, sx: 1, sy: 1, op: 0, flash: 0, auraCol: '#ffd24a', aura: 0, phase: rand(0, 6.28) };
      this.chars.push(slot);
      void this.tween(0.45, (q) => {
        slot.y = baseY + 140 * (1 - backOut(q));
        slot.op = Math.min(1, q * 2.5);
      });
    });
    this.ambient = ambient;
  }

  async swapChar(url: string, i = 0) {
    const active = this.chars.filter((c) => !c.leaving);
    const c = active[i];
    if (!c) return;
    const im = await this.load(url);
    if (!im.naturalWidth) return;
    c.img = im;
    c.flash = 0.7;
    void this.tween(0.3, (q) => { c.flash = 0.7 * (1 - q); });
    void this.jump(i, 0.45);
  }

  jump(i = 0, h = 0.8) {
    const c = this.chars.filter((x) => !x.leaving)[i];
    if (!c) return Promise.resolve();
    return this.tween(0.48, (q) => {
      const dy = Math.sin(Math.PI * q) * h * S;
      const sq = q < 0.16 ? 1 - (q / 0.16) * 0.12 : q > 0.84 ? 0.88 + ((q - 0.84) / 0.16) * 0.12 : 1.04;
      c.y = c.baseY - dy;
      c.sx = 2 - sq;
      c.sy = sq;
    });
  }

  tremble(i = 0, ms = 500) {
    const c = this.chars.filter((x) => !x.leaving)[i];
    if (!c) return Promise.resolve();
    return this.tween(ms / 1000, (q) => { c.x = c.baseX + (q < 1 ? rand(-6, 6) : 0); });
  }

  aura(color: string, on: boolean, i = 0) {
    const c = this.chars.filter((x) => !x.leaving)[i];
    if (!c) return;
    c.auraCol = color;
    const a0 = c.aura;
    void this.tween(0.3, (q) => { c.aura = lerp(a0, on ? 1 : 0, q); });
  }

  /** 白飛びしないよう、最大不透明度を控えめに抑える */
  flash(color = '#ffffff', ms = 300, peak = 0.7) {
    this.flashCol = color;
    const cap = Math.min(0.48, peak * 0.55);
    return this.tween(ms / 1000, (q) => {
      this.flashOp = (q < 0.15 ? q / 0.15 : 1 - (q - 0.15) / 0.85) * cap;
    });
  }

  dark(ms = 600) {
    this.flashCol = '#090612';
    return this.tween(ms / 1000, (q) => {
      this.flashOp = (q < 0.12 ? 0.72 : 0.72 * (1 - (q - 0.12) / 0.88));
    });
  }

  shake(amp = 0.15, ms = 360) {
    const px = amp * 55;
    this.shakeAmp = Math.max(this.shakeAmp, px);
    return this.tween(ms / 1000, (q) => { this.shakeAmp = q >= 1 ? 0 : px * (1 - q); });
  }

  punch(z = 1.12, ms = 450) {
    const target = Math.min(1.18, z);
    return this.tween(ms / 1000, (q) => {
      this.zoom = q < 0.2 ? lerp(1, target, q / 0.2) : lerp(target, 1, easeInOut((q - 0.2) / 0.8));
    });
  }

  speedLines(color: string, ms: number, horizontal = false, peak = 0.8) {
    this.speedCol = color;
    this.speedHoriz = horizontal;
    const cap = Math.min(0.55, peak * 0.65);
    return this.tween(Math.min(ms, 4000) / 1000, (q) => {
      this.speedOp = (q < 0.1 ? q / 0.1 : q > 0.8 ? (1 - q) / 0.2 : 1) * cap;
    });
  }

  raysOn(color: string, ms = 0, peak = 1) {
    this.raysCol = color;
    const a0 = this.raysOp;
    const cap = Math.min(0.36, peak * 0.34);
    if (this.raysTimer) { window.clearTimeout(this.raysTimer); this.raysTimer = 0; }
    void this.tween(0.35, (q) => { this.raysOp = lerp(a0, cap, q); });
    if (ms) this.raysTimer = window.setTimeout(() => this.raysOff(), ms);
  }

  raysOff() {
    if (this.raysTimer) { window.clearTimeout(this.raysTimer); this.raysTimer = 0; }
    const a0 = this.raysOp;
    void this.tween(0.4, (q) => { this.raysOp = lerp(a0, 0, q); });
  }

  burst(x: number, y: number, color: string, n = 60, speed = 5, o: { c2?: string; grav?: number; life?: number; size?: number } = {}) {
    const px = cx(x);
    const py = cy(y);
    const cnt = Math.min(80, Math.round(n * 0.45));
    for (let i = 0; i < cnt; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = speed * S * rand(0.35, 1.05);
      this.addSpark({
        x: px, y: py, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        col: o.c2 && i % 3 === 0 ? o.c2 : color,
        life: (o.life ?? 1.0) * rand(0.65, 1.15), age: 0,
        size: ((o.size ?? 0.1) * S) * rand(0.5, 1.3),
        drag: 2.2, grav: -(o.grav ?? -1.5) * S * 0.5, tw: i % 3 === 0 ? rand(8, 18) : 0,
        kind: 'dot', rot: 0, vrot: 0,
      });
    }
  }

  shock(x: number, y: number, color: string, size = 6) {
    const px = cx(x);
    const py = cy(y);
    let qNow = 0;
    const ov: Overlay = {
      render(g) {
        const r = (0.3 + easeOut(qNow) * size * 0.45) * S;
        g.save();
        g.globalAlpha = (1 - qNow) * 0.75;
        g.strokeStyle = color;
        g.lineWidth = Math.max(2, (1 - qNow) * 14);
        g.beginPath();
        g.arc(px, py, r, 0, Math.PI * 2);
        g.stroke();
        g.restore();
      },
    };
    this.overlays.push(ov);
    return this.tween(0.5, (q) => { qNow = q; }).then(() => { ov.dead = true; });
  }

  confetti(n = 90) {
    const cols = ['#ff8fd0', '#ffe066', '#7cf0b8', '#7cbcff', '#c9a2ff', '#ffffff', '#ff6b6b'];
    const cnt = Math.min(120, Math.round(n * 0.6));
    for (let i = 0; i < cnt; i++) {
      this.addSpark({
        x: rand(0, W), y: rand(-140, -10), vx: rand(-35, 35), vy: rand(90, 170),
        col: cols[i % cols.length]!, life: rand(2.6, 4.2), age: 0,
        size: rand(7, 13), drag: 0.2, grav: 15, tw: 0, kind: 'confetti', rot: rand(0, 6), vrot: rand(-6, 6),
      });
    }
  }

  firework(x = rand(-3, 3), y = rand(0.8, 2.2), color?: string) {
    const cs = ['#ffd24a', '#ff6fcf', '#6fd3ff', '#8dff9a', '#ffffff'];
    this.burst(x, y, color ?? cs[Math.floor(Math.random() * cs.length)]!, 70, 3.2, { c2: '#ffffff', grav: -1.1, life: 1.3, size: 0.08 });
  }

  async kanji(text: string, o: { color?: string; size?: number; y?: number; ms?: number } = {}) {
    await loadBrushFont();
    const lines = text.split('\n');
    const col = o.color ?? 'gold';
    const fontSize = Math.round((o.size ?? 1.8) * 62);
    const py = cy(o.y ?? 0.25);
    let scale = 2.2;
    let op = 0;
    const ov: Overlay = {
      render(g) {
        g.save();
        g.translate(W / 2, py);
        g.scale(scale, scale);
        g.globalAlpha = op;
        g.font = `800 ${fontSize}px "${BRUSH}", "Hiragino Mincho ProN", "Yu Mincho", serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineJoin = 'round';
        const lh = fontSize * 1.15;
        const y0 = -((lines.length - 1) * lh) / 2;
        lines.forEach((line, idx) => {
          const ly = y0 + idx * lh;
          g.strokeStyle = '#140610';
          g.lineWidth = Math.max(8, fontSize * 0.16);
          g.strokeText(line, 0, ly);
          const lg = g.createLinearGradient(0, ly - fontSize / 2, 0, ly + fontSize / 2);
          const cs = col === 'red' ? ['#fff0f0', '#ff4055', '#9a0018']
            : col === 'white' ? ['#ffffff', '#eef2ff', '#a8b0c8']
            : col === 'purple' ? ['#ffe8ff', '#d07aff', '#5a1290']
            : col === 'rainbow' ? ['#ff8fd0', '#ffe066', '#7cf0b8', '#7cbcff']
            : ['#fffbe0', '#ffd24a', '#b8680a'];
          cs.forEach((c, k) => lg.addColorStop(k / (cs.length - 1), c));
          g.fillStyle = lg;
          g.shadowColor = col === 'red' ? 'rgba(255,40,70,0.8)' : 'rgba(255,210,80,0.8)';
          g.shadowBlur = 14;
          g.fillText(line, 0, ly);
        });
        g.restore();
      },
    };
    this.overlays.push(ov);
    void this.shake(0.14, 280);
    this.burst(0, o.y ?? 0.25, col === 'red' ? '#ff3b55' : '#ffd24a', 50, 4.2);
    await this.tween(0.26, (q) => { scale = lerp(2.2, 1, backOut(q)); op = Math.min(1, q * 3); });
    await this.wait(o.ms ?? 850);
    await this.tween(0.22, (q) => { op = 1 - q; scale = 1 + q * 0.18; });
    ov.dead = true;
  }

  async faceCut(url: string, color: string, ms = 1200) {
    const im = await this.load(url);
    if (!im.naturalWidth) return;
    let bx = 0;
    let fx = W + 240;
    let op = 1;
    const ov: Overlay = {
      render(g) {
        g.save();
        g.globalAlpha = op;
        g.translate(W / 2, H / 2);
        g.rotate(-0.14);
        const bw = W * 1.4 * bx;
        const bh = 230;
        const lg = g.createLinearGradient(-bw / 2, 0, bw / 2, 0);
        if (color === 'rainbow') {
          lg.addColorStop(0, '#ff8fd0'); lg.addColorStop(0.35, '#ffe066'); lg.addColorStop(0.7, '#7cf0b8'); lg.addColorStop(1, '#7cbcff');
        } else {
          lg.addColorStop(0, '#120816'); lg.addColorStop(0.5, color); lg.addColorStop(1, '#120816');
        }
        g.fillStyle = lg;
        g.fillRect(-bw / 2, -bh / 2, bw, bh);
        g.fillStyle = 'rgba(255,255,255,0.92)';
        g.fillRect(-bw / 2, -bh / 2, bw, 6);
        g.fillRect(-bw / 2, bh / 2 - 6, bw, 6);
        g.beginPath();
        g.rect(-W, -bh / 2 + 6, W * 2, bh - 12);
        g.clip();
        g.rotate(0.14);
        const ar = im.naturalWidth / im.naturalHeight;
        const dh = 460;
        const dw = dh * ar;
        g.drawImage(im, fx - W / 2 - dw / 2, -145, dw, dh);
        g.restore();
      },
    };
    this.overlays.push(ov);
    void this.speedLines('#ffffff', ms + 250, true, 0.7);
    void this.flash(color === 'rainbow' ? '#ffffff' : color, 200, 0.45);
    void this.shake(0.1, 260);
    await this.tween((ms + 250) / 1000, (q) => {
      const s = q * (ms + 250) / 1000;
      bx = Math.min(1, s * 6);
      fx = s < 0.2 ? lerp(W + 220, W * 0.56, easeOut(s / 0.2))
        : s < ms / 1000 ? lerp(W * 0.56, W * 0.48, (s - 0.2) / (ms / 1000))
        : lerp(W * 0.48, -260, ((s - ms / 1000) / 0.25) ** 2);
      op = q > 0.85 ? 1 - (q - 0.85) / 0.15 : 1;
    });
    ov.dead = true;
  }

  async cutin(url: string, color: string) {
    const im = await this.load(url);
    if (!im.naturalWidth) return;
    let bx = 0;
    let cxPos = -260;
    let op = 1;
    const ov: Overlay = {
      render(g) {
        g.save();
        g.globalAlpha = op;
        g.translate(W / 2, H * 0.52);
        g.rotate(-0.09);
        const bw = W * 1.4 * bx;
        const bh = 210;
        const lg = g.createLinearGradient(-bw / 2, 0, bw / 2, 0);
        if (color === 'rainbow') {
          lg.addColorStop(0, '#ff8fd0'); lg.addColorStop(0.35, '#ffe066'); lg.addColorStop(0.7, '#7cf0b8'); lg.addColorStop(1, '#7cbcff');
        } else {
          lg.addColorStop(0, '#120816'); lg.addColorStop(0.45, color); lg.addColorStop(1, '#120816');
        }
        g.fillStyle = lg;
        g.fillRect(-bw / 2, -bh / 2, bw, bh);
        g.fillStyle = '#ffffff';
        g.fillRect(-bw / 2, -bh / 2, bw, 5);
        g.fillRect(-bw / 2, bh / 2 - 5, bw, 5);
        g.restore();
        g.save();
        g.globalAlpha = op;
        const ar = im.naturalWidth / im.naturalHeight;
        const dh = 410;
        const dw = dh * ar;
        g.shadowColor = 'rgba(0,0,0,0.45)';
        g.shadowBlur = 16;
        g.drawImage(im, cxPos - dw / 2, H - dh + 20, dw, dh);
        g.restore();
      },
    };
    this.overlays.push(ov);
    void this.speedLines('#ffffff', 1350, true, 0.65);
    void this.flash(color === 'rainbow' ? '#ffffff' : color, 200, 0.4);
    await this.tween(1.4, (q) => {
      bx = q < 0.12 ? q / 0.12 : 1;
      cxPos = q < 0.2 ? lerp(-220, 210, easeOut(q / 0.2))
        : q < 0.8 ? lerp(210, 245, (q - 0.2) / 0.6)
        : lerp(245, W + 260, ((q - 0.8) / 0.2) ** 2);
      op = q > 0.84 ? 1 - (q - 0.84) / 0.16 : 1;
    });
    ov.dead = true;
  }

  async miniParade(urls: string[], gold = false) {
    const ims = await Promise.all(urls.map((u) => this.load(u)));
    const items = ims.filter((i) => i.naturalWidth > 0).map((im, i) => ({ im, d: i * 0.16, ph: rand(0, 6) }));
    if (!items.length) return;
    let qNow = 0;
    const self = this;
    const ov: Overlay = {
      render(g) {
        for (const it of items) {
          const k = clamp01((qNow * 2.1 - it.d) / 1.5);
          if (k <= 0 || k >= 1) continue;
          const x = lerp(-80, W + 80, k);
          const y = H - 90 - Math.abs(Math.sin(k * 18 + it.ph)) * 34;
          const ar = it.im.naturalWidth / it.im.naturalHeight;
          const dh = 128;
          const dw = dh * ar;
          g.save();
          g.translate(x, y);
          g.rotate(Math.sin(k * 18 + it.ph) * 0.12);
          if (gold) { g.shadowColor = '#ffd24a'; g.shadowBlur = 16; }
          g.drawImage(it.im, -dw / 2, -dh / 2, dw, dh);
          g.restore();
          if (gold && Math.random() < 0.2) self.addSpark({ x, y, vx: 0, vy: -40, col: '#ffd24a', life: 0.5, age: 0, size: 6, drag: 1, grav: 0, tw: 10, kind: 'dot', rot: 0, vrot: 0 });
        }
      },
    };
    this.overlays.push(ov);
    await this.tween(2.1, (q) => { qNow = q; });
    ov.dead = true;
  }

  async itemRush(urls: string[], n = 20) {
    const ims = (await Promise.all(urls.map((u) => this.load(u)))).filter((i) => i.naturalWidth > 0);
    if (!ims.length) return;
    const list = Array.from({ length: Math.min(24, n) }, (_, i) => ({
      im: ims[i % ims.length]!, y: rand(90, H - 90), d: rand(0, 0.55), s: rand(56, 98), sp: rand(3, 6),
    }));
    let qNow = 0;
    const ov: Overlay = {
      render(g) {
        for (const it of list) {
          const k = clamp01((qNow * 1.7 - it.d) / 1.0);
          if (k <= 0 || k >= 1) continue;
          const x = lerp(-100, W + 100, k);
          g.save();
          g.translate(x, it.y);
          g.rotate(k * it.sp);
          g.drawImage(it.im, -it.s / 2, -it.s / 2, it.s, it.s);
          g.restore();
        }
      },
    };
    this.overlays.push(ov);
    await this.tween(1.7, (q) => { qNow = q; });
    ov.dead = true;
  }

  async bigSymbol(url: string, color = '#ffd24a', hold = 800) {
    const im = await this.load(url);
    if (!im.naturalWidth) return;
    let sc = 0.1;
    let op = 1;
    const ov: Overlay = {
      render(g) {
        const ar = im.naturalWidth / im.naturalHeight;
        const dh = 260 * sc;
        const dw = dh * ar;
        g.save();
        g.globalAlpha = op;
        g.shadowColor = color === 'rainbow' ? '#ff8fd0' : color;
        g.shadowBlur = 24;
        g.drawImage(im, W / 2 - dw / 2, H / 2 - dh / 2 - 10, dw, dh);
        g.restore();
      },
    };
    this.overlays.push(ov);
    this.raysOn(color, hold + 800, 1);
    await this.tween(0.45, (q) => { sc = backOut(q); });
    void this.flash('#ffffff', 220, 0.45);
    void this.shock(0, 0.1, color === 'rainbow' ? '#ff8fd0' : color, 6);
    this.burst(0, 0.1, color === 'rainbow' ? '#ff8fd0' : color, 80, 5.5, { c2: '#ffffff' });
    void this.shake(0.14, 300);
    await this.tween(hold / 1000, (q) => { sc = 1 + Math.sin(q * Math.PI * 4) * 0.04; });
    await this.tween(0.25, (q) => { op = 1 - q; sc = 1 + q * 0.25; });
    ov.dead = true;
  }

  async merge(urlA: string, urlC: string, color = '#ffd24a') {
    const [ia, ic] = await Promise.all([this.load(urlA), this.load(urlC)]);
    let phase = 0;
    let qNow = 0;
    const ov: Overlay = {
      render(g) {
        g.save();
        if (phase === 0 && ia.naturalWidth) {
          const e = qNow * qNow;
          const dx = lerp(290, 26, e);
          const dy = -Math.sin(qNow * Math.PI) * 55;
          const sz = 128;
          for (const side of [-1, 1]) {
            g.save();
            g.translate(W / 2 + side * dx, H * 0.45 + dy);
            g.rotate(side * -qNow * 3.2);
            g.shadowColor = color;
            g.shadowBlur = 14;
            g.drawImage(ia, -sz / 2, -sz / 2, sz, sz);
            g.restore();
          }
        } else if (phase > 0 && ic.naturalWidth) {
          const sc = phase === 1 ? backOut(qNow) : 1;
          const op = phase === 2 ? 1 - qNow : 1;
          const yOff = phase === 2 ? -qNow * 65 : 0;
          const sz = 195 * sc;
          g.globalAlpha = op;
          g.shadowColor = color;
          g.shadowBlur = 22;
          g.drawImage(ic, W / 2 - sz / 2, H * 0.44 - sz / 2 + yOff, sz, sz);
        }
        g.restore();
      },
    };
    this.overlays.push(ov);
    void this.speedLines('#ffffff', 520, false, 0.45);
    await this.tween(0.42, (q) => { qNow = q; });
    phase = 1;
    void this.flash('#fff6c8', 220, 0.45);
    void this.shock(0, 0.2, color, 5.5);
    this.burst(0, 0.2, color, 70, 5, { c2: '#ffffff' });
    void this.shake(0.1, 240);
    await this.tween(0.45, (q) => { qNow = q; });
    await this.wait(420);
    phase = 2;
    await this.tween(0.28, (q) => { qNow = q; });
    ov.dead = true;
  }

  private addSpark(s: Spark) {
    if (this.sparks.length >= 220) this.sparks.shift();
    this.sparks.push(s);
  }

  update(dt: number) {
    this.t += dt;
    const t = this.t;
    const list = this.tweens;
    this.tweens = [];
    for (const tw of list) {
      const k = tw.dur > 0 ? (t - tw.t0) / tw.dur : 1;
      tw.fn(Math.min(1, k));
      if (k >= 1) tw.done?.();
      else this.tweens.push(tw);
    }
    if (this.scene) this.scene.update(dt);
    this.ambientTick(dt);
    this.updateSparks(dt);
    this.overlays = this.overlays.filter((o) => !o.dead);
    this.draw(t);
  }

  private ambientTick(dt: number) {
    const a = this.ambient;
    const r = Math.random();
    if (a === 'petal' && r < dt * 7) this.addSpark({ x: rand(-30, W), y: -15, vx: rand(18, 46), vy: rand(42, 74), col: '#ffb7d8', life: 9, age: 0, size: rand(8, 13), drag: 0, grav: 0, tw: 0, kind: 'petal', rot: rand(0, 6), vrot: rand(-2, 2) });
    if (a === 'dust' && r < dt * 10) this.addSpark({ x: rand(0, W), y: rand(60, H), vx: rand(-8, 8), vy: rand(-18, -6), col: '#ffe2a8', life: 4, age: 0, size: rand(3, 6), drag: 0, grav: 0, tw: rand(2, 5), kind: 'dot', rot: 0, vrot: 0 });
    if (a === 'firefly' && r < dt * 8) this.addSpark({ x: rand(0, W), y: rand(160, H), vx: rand(-14, 14), vy: rand(-22, -6), col: '#d8ff8a', life: 4.5, age: 0, size: rand(4, 7), drag: 0, grav: 0, tw: rand(3, 6), kind: 'dot', rot: 0, vrot: 0 });
    if (a === 'flour' && r < dt * 14) this.addSpark({ x: rand(0, W), y: rand(0, H), vx: rand(-10, 10), vy: rand(-14, 14), col: '#ffffff', life: 2.5, age: 0, size: rand(3, 6), drag: 0, grav: 0, tw: rand(4, 8), kind: 'dot', rot: 0, vrot: 0 });
    if (a === 'gold' && r < dt * 24) this.addSpark({ x: rand(0, W), y: H + 10, vx: rand(-20, 20), vy: rand(-170, -80), col: '#ffd24a', life: 2.4, age: 0, size: rand(4, 8), drag: 0.2, grav: 0, tw: rand(5, 10), kind: 'dot', rot: 0, vrot: 0 });
    if (a === 'mystic' && r < dt * 10) this.addSpark({ x: rand(0, W), y: rand(80, H), vx: rand(-6, 6), vy: rand(-30, -10), col: '#c7a4ff', life: 3.5, age: 0, size: rand(4, 7), drag: 0, grav: 0, tw: rand(3, 6), kind: 'dot', rot: 0, vrot: 0 });
    if (a === 'storm' && r < dt * 40) this.addSpark({ x: rand(0, W + 80), y: -20, vx: -80, vy: 620, col: '#b8d0ff', life: 1.1, age: 0, size: 16, drag: 0, grav: 0, tw: 0, kind: 'rain', rot: 0, vrot: 0 });
    this.extraTimer -= dt;
    if (this.extraTimer <= 0) {
      if (a === 'festival') { this.firework(rand(-3.2, 3.2), rand(0.9, 2.2)); this.extraTimer = rand(0.85, 1.7); }
      else if (a === 'storm') { if (Math.random() < 0.35) void this.flash('#c9b6ff', 180, 0.35); this.extraTimer = rand(1.8, 3.6); }
      else this.extraTimer = 1;
    }
  }

  private updateSparks(dt: number) {
    let w = 0;
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i]!;
      s.age += dt;
      if (s.age >= s.life) continue;
      const d = s.drag ? Math.exp(-s.drag * dt) : 1;
      s.vx *= d;
      s.vy = s.vy * d + s.grav * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.kind === 'petal' || s.kind === 'confetti') s.x += Math.sin(this.t * 2.4 + i) * 24 * dt;
      s.rot += s.vrot * dt;
      this.sparks[w++] = s;
    }
    this.sparks.length = w;
  }

  private drawCover(g: CanvasRenderingContext2D, im: HTMLImageElement, alpha: number, drift: number) {
    if (!im.naturalWidth || alpha <= 0) return;
    const scale = Math.max(W / im.naturalWidth, H / im.naturalHeight) * (1.03 + Math.sin(drift * 0.25) * 0.015);
    const dw = im.naturalWidth * scale;
    const dh = im.naturalHeight * scale;
    const dx = (W - dw) / 2 + Math.sin(drift * 0.18) * 6;
    const dy = (H - dh) / 2 + Math.cos(drift * 0.15) * 4;
    g.save();
    g.globalAlpha = alpha;
    g.drawImage(im, dx, dy, dw, dh);
    g.restore();
  }

  private draw(t: number) {
    const g = this.g;
    g.clearRect(0, 0, W, H);
    g.fillStyle = '#120b1a';
    g.fillRect(0, 0, W, H);

    g.save();
    const sx = this.shakeAmp ? rand(-1, 1) * this.shakeAmp : 0;
    const sy = this.shakeAmp ? rand(-1, 1) * this.shakeAmp : 0;
    g.translate(W / 2 + sx, H / 2 + sy);
    g.scale(this.zoom, this.zoom);
    g.translate(-W / 2, -H / 2);

    // 1. カスタムアニメ演出 または 背景イラスト
    if (this.scene) {
      this.scene.draw(g, t);
    } else {
      if (this.bgPrev && this.bgFade < 1) this.drawCover(g, this.bgPrev, 1, t);
      if (this.bgCurr) this.drawCover(g, this.bgCurr, this.bgFade, t);
    }

    // 2. 光の筋（後ろで回る）
    if (this.raysOp > 0.005) {
      g.save();
      g.translate(W / 2, H / 2);
      g.rotate(t * 0.35);
      g.globalCompositeOperation = 'screen';
      const n = 16;
      for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2;
        const a1 = a0 + Math.PI / n * 0.85;
        g.beginPath();
        g.moveTo(0, 0);
        g.arc(0, 0, 560, a0, a1);
        g.closePath();
        g.fillStyle = this.raysCol === 'rainbow' ? `hsla(${(i * 26 + t * 80) % 360}, 95%, 70%, ${this.raysOp})` : this.raysCol;
        if (this.raysCol !== 'rainbow') g.globalAlpha = this.raysOp;
        g.fill();
      }
      g.restore();
    }

    // 3. キャラ
    for (const c of this.chars) {
      if (c.op <= 0.005 || !c.img.naturalWidth) continue;
      const ar = c.img.naturalWidth / c.img.naturalHeight;
      const breath = 1 + Math.sin(t * 2.2 + c.phase) * 0.012;
      const dh = c.h * c.sy * breath;
      const dw = c.h * ar * c.sx;
      const sway = Math.sin(t * 1.4 + c.phase) * 3;
      g.save();
      g.globalAlpha = c.op;
      g.translate(c.x + sway, c.y);
      if (c.aura > 0.02) {
        g.shadowColor = c.auraCol;
        g.shadowBlur = 28 * c.aura;
      } else {
        g.shadowColor = 'rgba(0,0,0,0.45)';
        g.shadowBlur = 14;
      }
      g.drawImage(c.img, -dw / 2, -dh, dw, dh);
      if (c.flash > 0.02) {
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = c.flash * 0.45;
        g.drawImage(c.img, -dw / 2, -dh, dw, dh);
      }
      g.restore();
    }

    // 4. 粒子
    for (const s of this.sparks) {
      const k = s.age / s.life;
      let a = k < 0.12 ? k / 0.12 : 1 - (k - 0.12) / 0.88;
      if (s.tw) a *= 0.45 + 0.55 * Math.abs(Math.sin(s.age * s.tw));
      g.save();
      g.globalAlpha = clamp01(a);
      if (s.kind === 'dot') {
        g.globalCompositeOperation = 'lighter';
        g.fillStyle = s.col;
        g.beginPath();
        g.arc(s.x, s.y, s.size * 0.5, 0, Math.PI * 2);
        g.fill();
      } else if (s.kind === 'petal') {
        g.translate(s.x, s.y);
        g.rotate(s.rot);
        g.fillStyle = s.col;
        g.beginPath();
        g.ellipse(0, 0, s.size * 0.65, s.size * 0.35, 0, 0, Math.PI * 2);
        g.fill();
      } else if (s.kind === 'confetti') {
        g.translate(s.x, s.y);
        g.rotate(s.rot);
        g.fillStyle = s.col;
        g.fillRect(-s.size * 0.5, -s.size * 0.3, s.size, s.size * 0.6);
      } else {
        g.strokeStyle = s.col;
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(s.x, s.y);
        g.lineTo(s.x + 3, s.y - s.size);
        g.stroke();
      }
      g.restore();
    }

    // 5. 集中線
    if (this.speedOp > 0.01) {
      g.save();
      g.globalAlpha = this.speedOp;
      g.strokeStyle = this.speedCol;
      g.lineWidth = 2;
      if (this.speedHoriz) {
        for (let i = 0; i < 26; i++) {
          const y = ((i * 29 + Math.floor(t * 90)) % H);
          const x = ((i * 173 + t * 1400) % (W + 300)) - 150;
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + 140, y); g.stroke();
        }
      } else {
        for (let i = 0; i < 40; i++) {
          const a = (i / 40) * Math.PI * 2 + (t * 0.6) % 0.15;
          const r0 = 170 + ((i * 47 + t * 240) % 90);
          g.beginPath();
          g.moveTo(W / 2 + Math.cos(a) * r0, H / 2 + Math.sin(a) * r0);
          g.lineTo(W / 2 + Math.cos(a) * 540, H / 2 + Math.sin(a) * 540);
          g.stroke();
        }
      }
      g.restore();
    }

    // 6. 演出オーバーレイ（カットイン・合体・大図柄・筆文字）
    for (const ov of this.overlays) ov.render(g, t);

    // 7. フラッシュ / 暗転
    if (this.flashOp > 0.005) {
      g.save();
      g.globalAlpha = this.flashOp;
      g.fillStyle = this.flashCol;
      g.fillRect(0, 0, W, H);
      g.restore();
    }

    g.restore();

    // 8. 画面ふちのうすいビネット（液晶の締まり）
    const vg = g.createRadialGradient(W / 2, H / 2, 230, W / 2, H / 2, 520);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(8,4,16,0.38)');
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);
  }
}
