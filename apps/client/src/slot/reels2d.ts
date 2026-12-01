// スロットの2Dリール描画: 正しい縦横比のまま絵柄を描き、上下の丸み影・回転ぶれ・フラッシュを再現
import { N, symAt } from './core.ts';
import type { Sym } from './core.ts';

export type ReelFlash = 'none' | 'all' | 'blink' | 'center' | 'rainbow';

export class Reels2D {
  readonly canvases: HTMLCanvasElement[] = [];
  private ctxs: CanvasRenderingContext2D[] = [];
  private flash: ReelFlash = 'none';
  private flashT = 0;
  private t = 0;

  constructor(private symImgs: Record<Sym, HTMLImageElement>, private rw = 104, private rh = 180) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (let r = 0; r < 3; r++) {
      const c = document.createElement('canvas');
      c.width = Math.round(rw * dpr);
      c.height = Math.round(rh * dpr);
      c.className = 'sl-reel';
      const g = c.getContext('2d')!;
      g.scale(dpr, dpr);
      this.canvases.push(c);
      this.ctxs.push(g);
    }
  }

  setFlash(f: ReelFlash, ms = 1400) {
    this.flash = f;
    this.flashT = ms / 1000;
  }

  draw(dt: number, pos: number[], blur: number[]) {
    this.t += dt;
    this.flashT = Math.max(0, this.flashT - dt);
    const f = this.flashT > 0 ? this.flash : 'none';
    const cellH = this.rh / 3;

    for (let r = 0; r < 3; r++) {
      const g = this.ctxs[r]!;
      const p = pos[r] ?? 0;
      const bl = blur[r] ?? 0;

      // リール白地（ほのかにクリームがかった本物のフィルム色）
      const bg = g.createLinearGradient(0, 0, 0, this.rh);
      bg.addColorStop(0, '#cfc6b8');
      bg.addColorStop(0.18, '#faf5eb');
      bg.addColorStop(0.5, '#fffdf8');
      bg.addColorStop(0.82, '#faf5eb');
      bg.addColorStop(1, '#cfc6b8');
      g.fillStyle = bg;
      g.fillRect(0, 0, this.rw, this.rh);

      // 5コマ分描いて上下の切れ目を滑らかに（番号が大きいほど上に来る＝下へ回転）
      const base = Math.floor(p);
      const frac = p - base;
      for (let d = -2; d <= 2; d++) {
        const idx = base + d;
        // d = 0 が中段、d = +1 が上段（y 小さい）、d = -1 が下段（y 大きい）
        const cy = this.rh / 2 + (frac - d) * cellH;
        if (cy < -cellH || cy > this.rh + cellH) continue;
        const sym = symAt(r, idx);
        const im = this.symImgs[sym];
        if (!im?.complete || !im.naturalWidth) continue;

        // 円筒の丸み: 上下の端だけほんの少し縦に縮む（潰れない程度）
        const dist = Math.min(1, Math.abs(cy - this.rh / 2) / (this.rh * 0.55));
        const perspY = 1 - dist * dist * 0.14;
        const maxW = this.rw * 0.84;
        const maxH = cellH * 0.88;
        const ar = im.naturalWidth / im.naturalHeight;
        let dw = maxW;
        let dh = dw / ar;
        if (dh > maxH) { dh = maxH; dw = dh * ar; }
        dh *= perspY;

        if (bl > 0.15) {
          // 回転中の縦モーションブラー（軽く3重描画）
          g.save();
          g.globalAlpha = 0.24;
          const off = bl * 10;
          g.drawImage(im, (this.rw - dw) / 2, cy - dh / 2 - off, dw, dh);
          g.drawImage(im, (this.rw - dw) / 2, cy - dh / 2 + off, dw, dh);
          g.globalAlpha = 0.72;
          g.drawImage(im, (this.rw - dw) / 2, cy - dh / 2, dw, dh);
          g.restore();
        } else {
          g.drawImage(im, (this.rw - dw) / 2, cy - dh / 2, dw, dh);
        }
      }

      // コマの間のうすい区切り線
      g.strokeStyle = 'rgba(120, 95, 70, 0.08)';
      g.lineWidth = 1;
      for (let d = -1; d <= 2; d++) {
        const y = this.rh / 2 + (frac - d + 0.5) * cellH;
        g.beginPath(); g.moveTo(0, y); g.lineTo(this.rw, y); g.stroke();
      }

      // 後ろからのLEDフラッシュ演出
      if (f !== 'none') {
        g.save();
        if (f === 'center') {
          g.fillStyle = 'rgba(10, 6, 18, 0.55)';
          g.fillRect(0, 0, this.rw, cellH);
          g.fillRect(0, cellH * 2, this.rw, cellH);
          g.fillStyle = `rgba(255, 225, 110, ${0.18 + Math.abs(Math.sin(this.t * 14)) * 0.18})`;
          g.fillRect(0, cellH, this.rw, cellH);
        } else if (f === 'blink') {
          if (Math.sin(this.t * 22 + r) > 0) {
            g.fillStyle = 'rgba(255, 235, 160, 0.35)';
            g.fillRect(0, 0, this.rw, this.rh);
          } else {
            g.fillStyle = 'rgba(10, 6, 18, 0.45)';
            g.fillRect(0, 0, this.rw, this.rh);
          }
        } else if (f === 'rainbow') {
          g.fillStyle = `hsla(${(this.t * 280 + r * 110) % 360}, 95%, 65%, 0.32)`;
          g.fillRect(0, 0, this.rw, this.rh);
        } else {
          g.fillStyle = `rgba(255, 235, 170, ${Math.abs(Math.sin(this.t * 12)) * 0.32})`;
          g.fillRect(0, 0, this.rw, this.rh);
        }
        g.restore();
      }

      // ドラム上下の立体シャドウ
      const sh = g.createLinearGradient(0, 0, 0, this.rh);
      sh.addColorStop(0, 'rgba(10, 6, 18, 0.55)');
      sh.addColorStop(0.16, 'rgba(10, 6, 18, 0.12)');
      sh.addColorStop(0.35, 'rgba(0, 0, 0, 0)');
      sh.addColorStop(0.65, 'rgba(0, 0, 0, 0)');
      sh.addColorStop(0.84, 'rgba(10, 6, 18, 0.12)');
      sh.addColorStop(1, 'rgba(10, 6, 18, 0.55)');
      g.fillStyle = sh;
      g.fillRect(0, 0, this.rw, this.rh);
    }
    void N;
  }
}
