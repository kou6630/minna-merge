// 「特大ケーキを届け切れ！」のレイヤー分離 60fps アニメーション演出
// 背景（横スクロール）＋ミサキ（6コマ・スプライト）＋3段ケーキ（独立物理揺れ）＋テーブル＋飛び散るイチゴ
export type CakePhase = 's1' | 's2' | 's3' | 'win' | 'lose';

export type CakeAssets = {
  bg: string;
  table: string;
  misaki: [string, string, string, string, string, string];
  cakeWhole: string;
  cakeTilt: string;
  cakeSplat: string;
  berry: string;
};

type FlyingBerry = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  size: number;
  age: number;
  life: number;
  half: 0 | 1; // 0 = イチゴ, 1 = 生クリーム
};

type Dust = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  age: number;
  life: number;
};

const W = 800;
const H = 600;
const GROUND_Y = 552;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOut = (v: number) => 1 - (1 - clamp01(v)) ** 3;
const backOut = (v: number) => {
  const t = clamp01(v);
  const c = 1.7;
  return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
};

export class CakeAnimScene {
  private phase: CakePhase = 's1';
  private phaseT = 0;
  private scrollX = 0;
  private runT = 0;
  private berryCooldown = 0;
  private dustCooldown = 0;
  private berries: FlyingBerry[] = [];
  private dusts: Dust[] = [];

  private bg: HTMLImageElement | null = null;
  private table: HTMLImageElement | null = null;
  private misaki: (HTMLImageElement | null)[] = [null, null, null, null, null, null];
  private cakeWhole: HTMLImageElement | null = null;
  private cakeTilt: HTMLImageElement | null = null;
  private cakeSplat: HTMLImageElement | null = null;
  private berry: HTMLImageElement | null = null;

  constructor(load: (url: string) => Promise<HTMLImageElement>, assets: CakeAssets) {
    void load(assets.bg).then((im) => { this.bg = im; });
    void load(assets.table).then((im) => { this.table = im; });
    assets.misaki.forEach((u, i) => { void load(u).then((im) => { this.misaki[i] = im; }); });
    void load(assets.cakeWhole).then((im) => { this.cakeWhole = im; });
    void load(assets.cakeTilt).then((im) => { this.cakeTilt = im; });
    void load(assets.cakeSplat).then((im) => { this.cakeSplat = im; });
    void load(assets.berry).then((im) => { this.berry = im; });
  }

  setPhase(next: CakePhase) {
    this.phase = next;
    this.phaseT = 0;
    if (next === 'lose') {
      // 失敗瞬間: イチゴ＆クリームが派手に飛び散る！
      for (let i = 0; i < 11; i++) {
        const ang = -Math.PI * 0.92 + Math.random() * Math.PI * 0.84;
        const spd = 190 + Math.random() * 290;
        this.berries.push({
          x: 505 + (Math.random() - 0.5) * 70,
          y: 355 + (Math.random() - 0.5) * 40,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 90,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 14,
          size: 36 + Math.random() * 24,
          age: 0,
          life: 1.5,
          half: i % 2 === 0 ? 0 : 1,
        });
      }
    }
  }

  update(dt: number) {
    this.phaseT += dt;
    const spd =
      this.phase === 's1' ? 115 :
      this.phase === 's2' ? 320 :
      this.phase === 's3' ? Math.max(0, 260 * (1 - clamp01(this.phaseT / 0.55))) :
      0;
    this.scrollX += spd * dt;
    this.runT += dt * (this.phase === 's2' ? 13.5 : 8.2);

    // 走行中の足元ほこり
    if (this.phase === 's1' || this.phase === 's2') {
      this.dustCooldown -= dt;
      if (this.dustCooldown <= 0) {
        this.dustCooldown = this.phase === 's2' ? 0.08 : 0.17;
        this.dusts.push({
          x: 245 + (Math.random() - 0.5) * 28,
          y: GROUND_Y - 6,
          vx: -(85 + Math.random() * 90),
          vy: -(25 + Math.random() * 45),
          r: 8 + Math.random() * 11,
          age: 0,
          life: 0.45,
        });
      }
    }

    // 2話・3話でぐらつくケーキからイチゴがぽろぽろ飛び出す
    if (this.phase === 's2' || this.phase === 's3') {
      this.berryCooldown -= dt;
      if (this.berryCooldown <= 0) {
        this.berryCooldown = this.phase === 's3' ? 0.24 : 0.36;
        const bx = this.phase === 's3' ? 500 : 395;
        const by = this.phase === 's3' ? 270 : 245;
        this.berries.push({
          x: bx + (Math.random() - 0.5) * 40,
          y: by + (Math.random() - 0.5) * 24,
          vx: (Math.random() - 0.35) * 180,
          vy: -(130 + Math.random() * 140),
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 11,
          size: 32 + Math.random() * 18,
          age: 0,
          life: 1.15,
          half: Math.random() < 0.55 ? 0 : 1,
        });
      }
    }

    for (let i = this.berries.length - 1; i >= 0; i--) {
      const b = this.berries[i]!;
      b.age += dt;
      if (b.age >= b.life) { this.berries.splice(i, 1); continue; }
      b.vy += 560 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.rot += b.vrot * dt;
      if (b.y > GROUND_Y - 10) {
        b.y = GROUND_Y - 10;
        b.vy *= -0.32;
        b.vx *= 0.72;
      }
    }
    for (let i = this.dusts.length - 1; i >= 0; i--) {
      const d = this.dusts[i]!;
      d.age += dt;
      if (d.age >= d.life) { this.dusts.splice(i, 1); continue; }
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.r += 24 * dt;
    }
  }

  private drawScrollingBg(g: CanvasRenderingContext2D) {
    const im = this.bg;
    if (!im || !im.naturalWidth) return;
    const scale = H / im.naturalHeight;
    const tw = im.naturalWidth * scale;
    const period = tw * 2;
    const off = ((this.scrollX % period) + period) % period;
    // 通常＋左右反転を交互に並べることで継ぎ目のない滑らかな無限スクロール
    for (let k = -1; k <= 2; k++) {
      const x0 = k * tw - off;
      if (x0 > W + 4 || x0 + tw < -4) continue;
      const flip = ((k % 2) + 2) % 2 === 1;
      g.save();
      if (flip) {
        g.translate(x0 + tw, 0);
        g.scale(-1, 1);
        g.drawImage(im, 0, 0, tw + 1, H);
      } else {
        g.drawImage(im, x0, 0, tw + 1, H);
      }
      g.restore();
    }
  }

  private drawSprite(
    g: CanvasRenderingContext2D,
    im: HTMLImageElement | null,
    x: number,
    y: number,
    targetH: number,
    anchorY = 1,
    rot = 0,
    sx = 1,
    sy = 1,
  ) {
    if (!im || !im.naturalWidth) return;
    const ar = im.naturalWidth / im.naturalHeight;
    const dh = targetH;
    const dw = dh * ar;
    g.save();
    g.translate(x, y);
    if (rot) g.rotate(rot);
    if (sx !== 1 || sy !== 1) g.scale(sx, sy);
    g.drawImage(im, -dw / 2, -dh * anchorY, dw, dh);
    g.restore();
  }

  draw(g: CanvasRenderingContext2D, t: number) {
    g.save();
    // 3話クライマックスはテーブル＆ミサキへじわっとカメラズーム！
    if (this.phase === 's3') {
      const z = 1 + easeOut(this.phaseT / 0.65) * 0.11;
      g.translate(W * 0.56, H * 0.54);
      g.scale(z, z);
      g.translate(-W * 0.56, -H * 0.54);
    }

    // 1. スクロール商店街背景
    this.drawScrollingBg(g);

    // 2. 第2話・第3話の背景スピードライン（走りの臨場感）
    if (this.phase === 's2' || this.phase === 's3') {
      g.save();
      g.globalAlpha = this.phase === 's3' ? 0.34 : 0.24;
      g.strokeStyle = this.phase === 's3' ? '#ffe080' : '#ffffff';
      g.lineWidth = 2.5;
      for (let i = 0; i < 16; i++) {
        const y = (i * 39 + Math.floor(t * 70)) % (H - 90);
        const x = W - (((i * 211 + t * 1550) % (W + 260)) - 130);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x - 165, y);
        g.stroke();
      }
      g.restore();
    }

    // 3. パーティーテーブル（3話で右から勢いよくフレームイン → 勝利・失敗もそのまま配置）
    const tableVisible = this.phase === 's3' || this.phase === 'win' || this.phase === 'lose';
    const tableX =
      this.phase === 's3'
        ? 980 - easeOut(this.phaseT / 0.52) * 355 // → 625
        : this.phase === 'win'
          ? 560
          : 625;
    const tableTopY = GROUND_Y - 162;
    if (tableVisible) {
      g.save();
      g.fillStyle = 'rgba(20, 8, 28, 0.34)';
      g.beginPath();
      g.ellipse(tableX, GROUND_Y + 4, 128, 20, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
      this.drawSprite(g, this.table, tableX, GROUND_Y + 8, 235, 1);
    }

    // 4. 足元の砂埃
    for (const d of this.dusts) {
      const a = (1 - d.age / d.life) * 0.48;
      g.save();
      g.globalAlpha = a;
      g.fillStyle = '#fff5e6';
      g.beginPath();
      g.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }

    // 5. ミサキ＆3段ケーキ（フェーズごとに生き生きと動く！）
    if (this.phase === 's1' || this.phase === 's2') {
      const seq = [0, 1, 2, 1];
      const frame = seq[Math.floor(this.runT) % seq.length]!;
      const bob = Math.abs(Math.sin(this.runT * Math.PI * 0.5)) * (this.phase === 's2' ? 18 : 11);
      const misakiX = this.phase === 's2' ? 285 + Math.sin(t * 5.2) * 14 : 275 + Math.sin(t * 2.2) * 8;
      const misakiY = GROUND_Y - bob;
      const lean = this.phase === 's2' ? 0.065 + Math.sin(t * 10) * 0.02 : 0.02;

      // 影
      g.save();
      g.fillStyle = 'rgba(20, 8, 28, 0.34)';
      g.beginPath();
      g.ellipse(misakiX, GROUND_Y + 4, 76 - bob * 0.7, 15, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();

      // ミサキ走行スプライト
      this.drawSprite(g, this.misaki[frame]!, misakiX, misakiY, 330, 1, lean);

      // コマごとの手のひら位置に合わせて銀皿の底をピタッと乗せる（ケーキに手が刺さらず顔にも被らない）
      const handOff: Record<number, [number, number]> = {
        0: [138, -174],
        1: [136, -180],
        2: [170, -162],
      };
      const [hx, hy] = handOff[frame] ?? [142, -172];
      const wobble =
        this.phase === 's1'
          ? Math.sin(t * 5.0) * 0.1
          : Math.sin(t * 7.8) * 0.32 + Math.sin(t * 14.5) * 0.06;
      const cakeImg = this.phase === 's2' && Math.abs(wobble) > 0.22 ? this.cakeTilt : this.cakeWhole;
      this.drawSprite(g, cakeImg, misakiX + hx, misakiY + hy, 174, 0.99, wobble);

      // 第2話の焦り汗マーク
      if (this.phase === 's2') {
        g.save();
        g.fillStyle = '#7ad4ff';
        const sw = (t * 2.4) % 1;
        g.globalAlpha = 1 - sw;
        g.beginPath();
        g.ellipse(misakiX - 42 - sw * 28, misakiY - 292 - sw * 18, 6, 11, -0.5, 0, Math.PI * 2);
        g.fill();
        g.restore();
      }
    } else if (this.phase === 's3') {
      // 第3話：テーブル目の前でケーキがグラッと大きく傾き、ミサキが必死に飛び込んで支える！
      const slide = easeOut(this.phaseT / 0.45);
      const misakiX = 250 + slide * 115 + Math.sin(t * 28) * 3;
      const misakiY = GROUND_Y;

      g.save();
      g.fillStyle = 'rgba(20, 8, 28, 0.36)';
      g.beginPath();
      g.ellipse(misakiX, GROUND_Y + 4, 96, 16, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();

      this.drawSprite(g, this.misaki[3]!, misakiX, misakiY, 340, 1);

      // テーブル手前で危険な角度に傾いてプルプル震える3段ケーキ（手の先に収まる位置）
      const tilt = 0.42 + Math.sin(t * 18) * 0.08;
      const cakeX = tableX - 66 + Math.sin(t * 22) * 4;
      const cakeY = tableTopY + 2 + Math.sin(t * 14) * 4;
      this.drawSprite(g, this.cakeTilt ?? this.cakeWhole, cakeX, cakeY, 224, 0.96, tilt);
    } else if (this.phase === 'win') {
      // 成功：ケーキがテーブル中央にピタッと着地！ミサキが隣で歓喜ジャンプ！
      const land = backOut(this.phaseT / 0.38);
      const cakeX = 485 + (tableX - 485) * clamp01(this.phaseT / 0.32);
      const cakeY = tableTopY - Math.sin(clamp01(this.phaseT / 0.35) * Math.PI) * 48 + 4;
      const cakeRot = (1 - clamp01(this.phaseT / 0.32)) * 0.42;

      // 勝利のまばゆいオーラ
      g.save();
      const grad = g.createRadialGradient(tableX, tableTopY - 85, 20, tableX, tableTopY - 85, 230);
      grad.addColorStop(0, 'rgba(255, 245, 175, 0.72)');
      grad.addColorStop(0.55, 'rgba(255, 210, 90, 0.25)');
      grad.addColorStop(1, 'rgba(255, 210, 90, 0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(tableX, tableTopY - 85, 230, 0, Math.PI * 2);
      g.fill();
      g.restore();

      this.drawSprite(g, this.cakeWhole, cakeX, cakeY, 235 * (0.88 + 0.12 * land), 0.9, cakeRot);

      const jump = Math.abs(Math.sin(this.phaseT * 6.5)) * 28;
      const misakiX = 280;
      g.save();
      g.fillStyle = 'rgba(20, 8, 28, 0.32)';
      g.beginPath();
      g.ellipse(misakiX, GROUND_Y + 4, 72 - jump * 0.5, 14, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
      this.drawSprite(g, this.misaki[4]!, misakiX, GROUND_Y - jump, 350, 1);
    } else {
      // 失敗：ケーキがドスンと崩れて飛び散り、ミサキがショックでしゃがみ込む…
      const fall = clamp01(this.phaseT / 0.34);
      const cakeX = 525 + fall * 28;
      const cakeY = tableTopY + 18 + easeOut(fall) * (GROUND_Y - tableTopY - 22);
      const showSplat = this.phaseT > 0.26;
      const misakiX = 280;

      g.save();
      g.fillStyle = 'rgba(10, 6, 22, 0.26)';
      g.fillRect(0, 0, W, H);
      g.restore();

      g.save();
      g.fillStyle = 'rgba(20, 8, 28, 0.36)';
      g.beginPath();
      g.ellipse(misakiX, GROUND_Y + 4, 86, 15, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();

      this.drawSprite(g, this.misaki[5]!, misakiX, GROUND_Y + 6, 305, 1);
      if (showSplat) {
        const sq = backOut((this.phaseT - 0.26) / 0.25);
        this.drawSprite(g, this.cakeSplat ?? this.cakeTilt, cakeX, GROUND_Y + 6, 220, 0.94, 0, 1.06, 0.85 + 0.15 * sq);
      } else {
        this.drawSprite(g, this.cakeTilt ?? this.cakeWhole, cakeX, cakeY, 235, 0.9, 0.45 + fall * 1.15);
      }
    }

    // 6. 飛び散るイチゴ（左半分）＆生クリーム（右半分）
    if (this.berry && this.berry.naturalWidth) {
      const sw = this.berry.naturalWidth / 2;
      const sh = this.berry.naturalHeight;
      for (const b of this.berries) {
        const a = clamp01(1 - Math.max(0, (b.age - b.life * 0.65) / (b.life * 0.35)));
        g.save();
        g.globalAlpha = a;
        g.translate(b.x, b.y);
        g.rotate(b.rot);
        g.drawImage(this.berry, b.half * sw, 0, sw, sh, -b.size / 2, -b.size / 2, b.size, b.size);
        g.restore();
      }
    }

    g.restore();
  }
}
