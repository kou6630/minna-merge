// スロット台「マージラッシュ」の画面: パチスロ化物語の演出・筐体・倍倍チャンスを忠実にマージ版へ再現。
// まだゲームの中からは開けない（?slot で開く）。メダルはこのブラウザだけのもの
import './slot.css';
import { kindOf } from '@minna/shared';
import { AT_SET, BAI_NAME, CZ_GAMES, FLAG_NAME, MODE_NAME, N, RARE, REELS, REN_NAME, SlotMachine, TENJO_GAMES, endScreen, visible } from './core.ts';
import type { AimMgColor, BaiPanel, EndInfo, Flag, Lock, Notice, StartInfo, Sym } from './core.ts';
import { isMuted, setMuted, sfx } from './sound.ts';
import { Lcd2D } from './lcd2d.ts';
import type { Ambient } from './lcd2d.ts';
import { CakeAnimScene } from './cakeAnim.ts';
import type { CakeAssets, CakePhase } from './cakeAnim.ts';
import { Reels2D } from './reels2d.ts';
import type { ReelFlash } from './reels2d.ts';

const V = '20261202f';
const A = (p: string) => `assets/${p}?v=${V}`;
const SYM_IMG: Record<Sym, string> = {
  R7: A('slot/sym-r7.png'), G7: A('slot/sym-g7.png'), BAR: A('slot/sym-bar.png'), RP: A('slot/sym-rp.png'),
  BL: A('slot/sym-bl.png'), CH: A('slot/sym-ch.png'), SU: A('slot/sym-su.png'), CF: A('slot/sym-cf.png'), MG: A('slot/sym-mg.png'),
};
type Char = { key: string; name: string; img: string; lines: string[] };
const CHARS: Char[] = [
  { key: 'reina', name: 'レイナ', img: A('story/reina_smile.png'), lines: ['今日はいける気がする！', 'ほら、なにか動き出しそうだよ？', 'わたしにまかせて！'] },
  { key: 'gorou', name: 'ゴロウ', img: A('story/gorou_smile.png'), lines: ['焼きたてだぞ！', 'がっはっは、いい風が吹いてるな！'] },
  { key: 'misaki', name: 'ミサキ', img: A('story/misaki_smile.png'), lines: ['甘いものはいかが？', 'とっておき、用意したよ！'] },
  { key: 'haruto', name: 'ハルト', img: A('story/haruto_smile.png'), lines: ['一杯どう？', '……面白い展開になりそうだね'] },
  { key: 'kiyo', name: 'キヨ', img: A('story/kiyo_smile.png'), lines: ['あらまぁ、いいことありそうねぇ', 'そろそろ賑やかになるよ'] },
  { key: 'daigo', name: 'ダイゴ', img: A('story/daigo_smile.png'), lines: ['気合いだーっ！', 'まだまだこれからだぞ！'] },
  { key: 'momo', name: 'モモ', img: A('story/momo_smile.png'), lines: ['がんばれー！', 'わくわくするね！'] },
];

/** ストーリー連続演出（1G目・2G目・3G目＋成功/失敗の専用イラストつきで毎回場面が進展する） */
type StoryEp = {
  key: string;
  charKey: string;
  title: string;
  goal: string;
  stepBgs: [string, string, string];
  winBg: string;
  loseBg: string;
  steps: [string, string, string];
  winLine: string;
  loseLine: string;
};
const EPISODES: StoryEp[] = [
  {
    key: 'shutter', charKey: 'reina', title: 'シャッターをこじ開けろ！', goal: 'シャッターを開ければ成功！',
    stepBgs: [A('slot/ep-shutter-s1.webp'), A('slot/ep-shutter-try.webp'), A('slot/ep-shutter-s3.webp')],
    winBg: A('slot/ep-shutter-win.webp'), loseBg: A('slot/ep-shutter-lose.webp'),
    steps: ['重く閉まったシャッター…開けられるか！？', 'すき間から光が漏れてきた…あと少し！', 'いけっ！ 一気に押し上げろ！！'],
    winLine: 'やった！ シャッターが開いたよ！！', loseLine: 'うぅ…ビクともしなかった…',
  },
  {
    key: 'bakery', charKey: 'gorou', title: '奇跡の焼きたてパンを救え！', goal: '焦げる前に救い出せば成功！',
    stepBgs: [A('slot/ep-bakery-s1.webp'), A('slot/ep-bakery-try.webp'), A('slot/ep-bakery-s3.webp')],
    winBg: A('slot/ep-bakery-win.webp'), loseBg: A('slot/ep-bakery-lose.webp'),
    steps: ['窯の火が強すぎる…このままじゃ焦げるぞ！', '今だ！ 黄金色に焼き上がる瞬間を狙え！', '頼むぞ…完璧な焼き上がりを見せてくれ！！'],
    winLine: 'がっはっは！ 最高傑作の完成だ！！', loseLine: 'くそっ…真っ黒に焦がしちまった…',
  },
  {
    key: 'cake', charKey: 'misaki', title: '特大ケーキを届け切れ！', goal: '崩さずに届け切れば成功！',
    stepBgs: [A('slot/ep-cake-s1.webp'), A('slot/ep-cake-try.webp'), A('slot/ep-cake-s3.webp')],
    winBg: A('slot/ep-cake-win.webp'), loseBg: A('slot/ep-cake-lose.webp'),
    steps: ['特大3段ケーキ、慎重に運ばなきゃ…！', '大きく傾いてきた…バランスを保って！', 'テーブルは目の前！ そのまま受け止めて！！'],
    winLine: '完璧に届けられたよ！ やったね！！', loseLine: 'あわわっ…クリームが崩れちゃった…',
  },
];

/** 化物語ふうの黒コマ・赤コマ（レバーON時に一瞬差し込まれるカット割り） */
const BLACK_KOMA = [
  { text: '静かな商店街。', num: '012' },
  { text: '閉まったシャッターが、並んでいる。', num: '024' },
  { text: '夕暮れ時、微かな匂いがした。', num: '037' },
  { text: 'まだ、諦めていない。', num: '051' },
  { text: '誰かが、待っている気がする。', num: '068' },
];
const RED_KOMA = [
  { text: '――シャッターの奥から、光が差した。', num: '077' },
  { text: '今度こそ、開く気がする。', num: '088' },
  { text: '商店街が、目を覚ます。', num: '099' },
  { text: '奇跡は、もう目の前。', num: '100' },
];

const ITEM_CHAINS = ['bread', 'sweets', 'fruit', 'flower', 'coffee', 'snack'];
const POSE: Record<string, string> = {
  reina: A('slot/reina-point.png'), gorou: A('slot/gorou-shout.png'), misaki: A('slot/misaki-cake.png'), haruto: A('slot/haruto-cool.png'),
  kiyo: A('story/kiyo_smile.png'), daigo: A('slot/daigo-flex.png'), momo: A('slot/momo-surprise.png'),
};
const CUT_COLOR = ['#4aa8ff', '#4aa8ff', '#3fc46b', '#ff3b55', '#ffbf1f', 'rainbow'];
const AURA_COLOR = ['#4aa8ff', '#3fc46b', '#ff3b55', '#ffffff'];
const CAKE_ASSETS: CakeAssets = {
  bg: A('slot/an-cake-bg.webp'),
  table: A('slot/an-cake-table.png'),
  misaki: [
    A('slot/an-misaki-0.png'), A('slot/an-misaki-1.png'), A('slot/an-misaki-2.png'),
    A('slot/an-misaki-3.png'), A('slot/an-misaki-4.png'), A('slot/an-misaki-5.png'),
  ],
  cakeWhole: A('slot/an-cake-whole.png'),
  cakeTilt: A('slot/an-cake-tilt.png'),
  cakeSplat: A('slot/an-cake-splat.png'),
  berry: A('slot/an-cake-berry.png'),
};
const LCD_BG = (k: string) => A(`slot/lcd-${k}.webp`);
const MG_INDICES = REELS.map((l) => l.map((s, i) => (s === 'MG' ? i : -1)).filter((i) => i >= 0));
const nearestMg = (r: number, p: number) => {
  const list = MG_INDICES[r]!;
  let best = list[0]!;
  let bestD = Infinity;
  for (const idx of list) {
    const d = (((idx - p) % N) + N) % N;
    if (d < bestD) { bestD = d; best = idx; }
  }
  return best;
};
const loadImg = (src: string) => { const i = new Image(); i.src = src; return i; };
const itemImg = (chain: string, tier: number) => A(`items/${kindOf(chain, tier)}.png`);
const COLORS = ['white', 'blue', 'green', 'red', 'gold', 'rainbow'] as const;
type Hot = 0 | 1 | 2 | 3 | 4 | 5;
type LedMode = 'normal' | 'hot' | 'rainbow' | 'off';

const SAVE_KEY = 'minna-merge:slot2';
const WAIT_MS = 1600;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const rnd = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)]!;
const rand2 = (a: number, b: number) => a + Math.random() * (b - a);
const chance = (p: number) => Math.random() < p;

function todaySetting(): number {
  const q = Number(new URLSearchParams(location.search).get('set'));
  if (q >= 1 && q <= 6) return q;
  const d = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
  let h = 0;
  for (const c of d + 'merge') h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const r = (h % 1000) / 1000;
  const w = [30, 25, 18, 12, 10, 5];
  let acc = 0;
  for (let i = 0; i < 6; i++) { acc += w[i]! / 100; if (r < acc) return i + 1; }
  return 1;
}

// ---------- リール（動きだけ。絵は Reels2D が描く） ----------
class Reel {
  pos = 0;
  speed = 0;
  spinning = false;
  private target: number | null = null;
  private lockT = 0;
  private lock: Lock = 'none';
  private lockBase = 0;
  bounce = 0;
  constructor(private r: number) {
    this.pos = Math.floor(Math.random() * N);
  }
  start(lock: Lock) {
    this.spinning = true;
    this.target = null;
    this.speed = 0;
    this.lock = lock;
    this.lockBase = this.pos;
    this.lockT = { none: 0, short: 0.5 + this.r * 0.08, long: 1.5 + this.r * 0.15, freeze: 3.4, super: 4.6 }[lock];
  }
  get locked() { return this.lockT > 0; }
  pressIndex() { return ((Math.ceil(this.pos - 1e-6) % N) + N) % N; }
  stopAt(c: number) {
    const p = Math.ceil(this.pos - 1e-6);
    const k = (((c - p) % N) + N) % N;
    this.target = p + k;
  }
  update(dt: number) {
    if (this.spinning && this.lockT > 0) {
      this.lockT -= dt;
      const t = this.lockT;
      if (this.lock === 'short') this.pos = this.lockBase + Math.sin(t * 40) * 0.12 * Math.min(1, t * 4);
      else if (this.lock === 'long') this.pos = this.lockBase + (Math.sin(t * 9) > 0.6 ? -0.25 : 0) + Math.sin(t * 50) * 0.04;
      else this.pos -= dt * (this.lock === 'super' ? 3.2 : 1.4);
      if (this.lockT <= 0) this.lockBase = this.pos;
    } else if (this.spinning) {
      const max = 26;
      if (this.target === null) {
        this.speed = Math.min(max, this.speed + dt * 120);
        this.pos += this.speed * dt;
      } else {
        this.pos += max * dt;
        if (this.pos >= this.target) {
          this.pos = this.target;
          this.spinning = false;
          this.bounce = 1;
        }
      }
    }
    if (this.bounce > 0) this.bounce = Math.max(0, this.bounce - dt * 7);
  }
  get stopped() { return !this.spinning; }
  get viewPos() { return this.pos - Math.sin(this.bounce * Math.PI) * 0.07 * this.bounce; }
  get blur() { return this.spinning && this.lockT <= 0 ? Math.min(1, this.speed / 26) : 0; }
}

// ---------- 画面 ----------
export function startSlot() {
  document.body.classList.add('slot-page');
  for (const id of ['title', 'bootLoading']) { const e = document.getElementById(id); if (e) e.hidden = true; }
  new SlotUi();
}

class SlotUi {
  private m: SlotMachine;
  private medals = 1000;
  private net = 0;
  private payout = 0;
  private reels: Reel[] = [];
  private phase: 'idle' | 'spin' | 'busy' = 'idle';
  private stopped = [false, false, false];
  private order: number[] = [];
  private cur: StartInfo | null = null;
  private lastStart = 0;
  private lastNormalGames = 0;
  private history: number[] = [];
  private hits: { kind: 'AT' | 'CZ'; games: number; got?: number; ok?: boolean }[] = [];

  private root!: HTMLElement;
  private stage!: HTMLElement;
  private cab!: HTMLElement;
  private histEl!: HTMLElement;
  private dataEl!: HTMLElement;
  private mobSheetBody!: HTMLElement;
  private isMobile = false;
  private topLamp!: HTMLElement;
  private subCrest!: HTMLElement;
  private subTrophy!: HTMLElement;
  private creditEl!: HTMLElement;
  private payEl!: HTMLElement;
  private lampReplay!: HTMLElement;
  private lampStart!: HTMLElement;
  private modeLamps!: Record<'cz' | 'at' | 'bai', HTMLElement>;
  private leverBtn!: HTMLButtonElement;
  private betBtn!: HTMLButtonElement;
  private stopBtns: HTMLButtonElement[] = [];
  private pushBtnEl!: HTMLButtonElement;

  private lcd!: HTMLElement;
  private auraFrame!: HTMLElement;
  private fx!: HTMLElement;
  private info!: HTMLElement;
  private nav!: HTMLElement;
  private push: (() => void) | null = null;
  private debug = new URLSearchParams(location.search).has('debug');
  private symImgs!: Record<Sym, HTMLImageElement>;
  private reels2d!: Reels2D;
  private gl!: Lcd2D;
  private cakeAnim!: CakeAnimScene;
  private stageBg = '';
  private pushPending: (() => void) | null = null;
  /** 連続演出（本前兆またはガセ前兆の最大3Gストーリー） */
  private episode: { ep: StoryEp; step: number; real: boolean; maxSteps: number } | null = null;
  private mgShown = 0;
  private czShow = { mem: 0, ooiri: false };
  private czChar: Char | null = null;
  private onStop: Record<number, (() => void) | undefined> = {};

  constructor() {
    this.m = new SlotMachine(todaySetting());
    this.load();
    this.symImgs = Object.fromEntries(Object.entries(SYM_IMG).map(([k, src]) => [k, loadImg(src)])) as Record<Sym, HTMLImageElement>;
    this.reels = [0, 1, 2].map((r) => new Reel(r));
    this.build();
    this.fit();
    addEventListener('resize', () => this.fit());
    addEventListener('orientationchange', () => setTimeout(() => this.fit(), 80));
    visualViewport?.addEventListener('resize', () => this.fit());
    addEventListener('keydown', (e) => this.key(e));
    let last = performance.now();
    const loop = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      for (const r of this.reels) r.update(dt);
      this.reels2d.draw(dt, this.reels.map((r) => r.viewPos), this.reels.map((r) => r.blur));
      this.gl.update(dt);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    this.refresh();
    this.setStage(true);
    if (this.debug) (window as unknown as Record<string, unknown>).__slot = this;
    if (import.meta.env.DEV) (window as unknown as { __slot: SlotUi }).__slot = this;
  }

  // ---------- 保存 ----------
  private load() {
    try {
      const s = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null');
      if (!s) return;
      this.medals = s.medals ?? 1000;
      this.history = s.history ?? [];
      this.net = s.net ?? 0;
      this.hits = s.hits ?? [];
      const { setting: _s, ...rest } = s.m ?? {};
      // 古い形式の倍チャンス保存データがあれば安全に通常ATへ戻す
      if (rest.bai && !Array.isArray(rest.bai.queue)) { rest.bai = null; if (rest.state === 'bai') rest.state = 'at'; }
      Object.assign(this.m, rest);
    } catch { /* 新しく始める */ }
  }
  private save() {
    try {
      const { setting: _s, ...m } = Object.fromEntries(Object.entries(this.m).filter(([k]) => !['rng', 'cur'].includes(k)));
      localStorage.setItem(SAVE_KEY, JSON.stringify({ medals: this.medals, net: this.net, hits: this.hits.slice(0, 30), history: this.history.slice(-3000), m }));
    } catch { /* 保存できなくても遊べる */ }
  }

  private onTap(node: HTMLElement, fn: () => void) {
    node.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      e.preventDefault();
      fn();
    });
  }

  // ---------- 筐体の組み立て（パチスロ化物語モチーフの2D筐体） ----------
  private build() {
    this.root = el('div', 'sl-root');
    this.stage = el('div', 'sl-stage');
    this.root.append(this.stage);
    document.body.append(this.root);

    this.cab = el('div', 'sl-cab');
    const pillarL = el('div', 'sl-pillar l');
    const pillarR = el('div', 'sl-pillar r');

    // 1. 上部（スピーカー・トップランプ・タイトルプレート）
    const top = el('div', 'sl-top');
    const spkL = el('div', 'sl-spk');
    const spkR = el('div', 'sl-spk');
    const crest = el('div', 'sl-top-center');
    this.topLamp = el('div', 'sl-toplamp');
    const logo = el('div', 'sl-logo', `<span class="sl-logo-t">マージラッシュ</span><small>よみがえれ商店街</small>`);
    crest.append(this.topLamp, logo);
    top.append(spkL, crest, spkR);

    // 2. 液晶（4:3、黒銀ベゼル＋上部「合」オーナメント）
    const lcdFrame = el('div', 'sl-lcd-frame');
    const crestMark = el('div', 'sl-lcd-crest', '合');
    this.lcd = el('div', 'sl-lcd');
    this.gl = new Lcd2D();
    this.cakeAnim = new CakeAnimScene((u) => this.gl.load(u), CAKE_ASSETS);
    this.gl.preload([
      LCD_BG('day'), LCD_BG('eve'), LCD_BG('night'), LCD_BG('shrine'), LCD_BG('storm'),
      LCD_BG('cz-seal'), LCD_BG('at'), LCD_BG('zone'), LCD_BG('allstars'),
      ...EPISODES.flatMap((ep) => [...ep.stepBgs, ep.winBg, ep.loseBg]),
      ...Object.values(POSE),
    ]);
    this.auraFrame = el('div', 'sl-aura-frame');
    this.info = el('div', 'sl-info');
    this.fx = el('div', 'sl-fx');
    this.nav = el('div', 'sl-nav');
    this.lcd.append(this.gl.canvas, this.auraFrame, this.info, this.nav, this.fx);
    lcdFrame.append(crestMark, this.lcd);

    // 3. リール部（左サイド紋章＆トロフィー窓・中央3リール・右ミニ配当＆状態ランプ）
    const reelsRow = el('div', 'sl-reels');

    // 左サブ窓（ちびキャラは置かず、普段は化物語風の縦紋章パネル。AT終了時のトロフィー時だけ表示）
    const subBox = el('div', 'sl-sub');
    this.subCrest = el('div', 'sl-sub-crest', `<span>合</span><small>MERGE</small>`);
    this.subTrophy = el('div', 'sl-sub-trophy');
    this.subTrophy.hidden = true;
    subBox.append(this.subCrest, this.subTrophy);

    // 中央リール窓
    const win = el('div', 'sl-window');
    this.reels2d = new Reels2D(this.symImgs, 104, 172);
    const reelsInner = el('div', 'sl-reels-inner');
    this.reels2d.canvases.forEach((cv, r) => {
      this.onTap(cv, () => { if (this.phase === 'spin') this.press(r); });
    });
    reelsInner.append(...this.reels2d.canvases);
    const payline = el('div', 'sl-line');
    const glass = el('div', 'sl-win-glass');
    win.append(reelsInner, payline, glass);

    // 右ミニパネル（モードランプ＋小役ガイド）
    const rightPanel = el('div', 'sl-side-info');
    const modeRow = el('div', 'sl-mode-lamps');
    const mkLamp = (label: string, cls: string) => el('span', `sl-mlamp ${cls}`, label);
    this.modeLamps = { cz: mkLamp('CZ', 'cz'), at: mkLamp('AT', 'at'), bai: mkLamp('倍', 'bai') };
    modeRow.append(this.modeLamps.cz, this.modeLamps.at, this.modeLamps.bai);
    const guide = el('div', 'sl-pay-guide', `
      <div><img src="${SYM_IMG.BL}" alt=""><span>9枚</span></div>
      <div><img src="${SYM_IMG.SU}" alt=""><span>5枚</span></div>
      <div><img src="${SYM_IMG.CH}" alt=""><span>2枚</span></div>
      <div><img src="${SYM_IMG.RP}" alt=""><span>RP</span></div>
      <div><img src="${SYM_IMG.MG}" alt=""><span>合体</span></div>
    `);
    rightPanel.append(modeRow, guide);
    reelsRow.append(subBox, win, rightPanel);

    // 4. 操作パネル（上段：7セグ＋状態ランプ / 下段：レバー・MAX BET・無地ストップ3つ・PUSH）
    const panel = el('div', 'sl-panel');
    const panelUp = el('div', 'sl-panel-up');
    const creditWrap = el('div', 'sl-led', `<small>CREDIT</small><b id="slCredit">1000</b>`);
    this.creditEl = creditWrap.querySelector('b')!;
    const statusMid = el('div', 'sl-status-lamps');
    this.lampReplay = el('span', 'sl-ind', 'REPLAY');
    this.lampStart = el('span', 'sl-ind', 'START');
    statusMid.append(this.lampReplay, this.lampStart);
    const payWrap = el('div', 'sl-led', `<small>PAYOUT</small><b id="slPay">0</b>`);
    this.payEl = payWrap.querySelector('b')!;
    panelUp.append(creditWrap, statusMid, payWrap);

    const panelLo = el('div', 'sl-panel-lo');
    // レバー（サミー風の丸玉レバー）
    this.leverBtn = el('button', 'sl-btn sl-lever', `
      <svg class="lv-svg" viewBox="0 0 76 76" aria-hidden="true">
        <defs>
          <radialGradient id="lvBase" cx="40%" cy="35%" r="65%"><stop offset="0%" stop-color="#e8eaf2"/><stop offset="55%" stop-color="#7c8090"/><stop offset="100%" stop-color="#262832"/></radialGradient>
          <radialGradient id="lvBall" cx="34%" cy="28%" r="68%"><stop offset="0%" stop-color="#6c6884"/><stop offset="35%" stop-color="#231c30"/><stop offset="100%" stop-color="#09070e"/></radialGradient>
          <linearGradient id="lvRod" x1="0" y1="0" x2="1" y2="0"><stop offset="0%" stop-color="#6a6e7c"/><stop offset="45%" stop-color="#f2f4fa"/><stop offset="100%" stop-color="#585b68"/></linearGradient>
        </defs>
        <circle cx="38" cy="24" r="15" fill="url(#lvBase)" stroke="#14141a" stroke-width="2"/>
        <circle cx="38" cy="24" r="8" fill="#121218"/>
        <g class="lv-arm">
          <rect x="34.5" y="24" width="7" height="24" rx="3" fill="url(#lvRod)"/>
          <circle cx="38" cy="52" r="16" fill="url(#lvBall)" stroke="#3e3652" stroke-width="1.5"/>
          <ellipse cx="32.5" cy="45.5" rx="5.5" ry="3.2" transform="rotate(-28 32.5 45.5)" fill="rgba(255,255,255,0.42)"/>
        </g>
      </svg>
    `);
    this.leverBtn.type = 'button';
    this.leverBtn.title = 'レバー（Space）';
    this.onTap(this.leverBtn, () => { void this.lever(); });

    // MAX BET
    this.betBtn = el('button', 'sl-btn sl-bet', `<span>MAX<br>BET</span>`);
    this.betBtn.type = 'button';
    this.betBtn.title = 'MAX BET（Space）';
    this.onTap(this.betBtn, () => { void this.lever(); });

    // ストップボタン3つ（実機と同じ無地の丸ボタン・矢印なし）
    const stopsWrap = el('div', 'sl-stops');
    this.stopBtns = [0, 1, 2].map((r) => {
      const b = el('button', 'sl-btn sl-stop', `<span class="ring"></span><span class="cap"></span>`);
      b.type = 'button';
      b.title = `${['左', '中', '右'][r]}ストップ（${['← / Z', '↓ / X', '→ / C'][r]}）`;
      this.onTap(b, () => this.press(r));
      stopsWrap.append(b);
      return b;
    });

    // PUSH ボタン（独立配置）
    this.pushBtnEl = el('button', 'sl-btn sl-pushbtn', `<span class="ring"></span><span class="cap">PUSH</span>`);
    this.pushBtnEl.type = 'button';
    this.pushBtnEl.title = 'PUSH（Enter / Space）';
    this.onTap(this.pushBtnEl, () => this.pushBtn());

    panelLo.append(this.leverBtn, this.betBtn, stopsWrap, this.pushBtnEl);
    panel.append(panelUp, panelLo);

    // 5. 腰パネル
    const koshi = el('div', 'sl-koshi');
    const koshiArt = el('div', 'sl-koshi-art');
    koshiArt.style.backgroundImage = `url(${A('slot/panel.webp')})`;
    const koshiLogo = el('div', 'sl-koshi-logo', `マージラッシュ<small>よみがえれ商店街</small>`);
    koshi.append(koshiArt, koshiLogo);

    // 6. 下部スピーカーとメダル受け皿
    const tray = el('div', 'sl-tray', `<span class="sl-tray-spk"></span><span class="sl-tray-cup"></span><span class="sl-tray-spk"></span>`);

    this.cab.append(pillarL, pillarR, top, lcdFrame, reelsRow, panel, koshi, tray);

    // データカウンター（右）
    const data = el('div', 'sl-data');
    data.innerHTML = `<h3>データ</h3>
      <div class="sl-d"><span>総ゲーム数</span><b id="slTotal">0</b></div>
      <div class="sl-d"><span>現在ゲーム数</span><b id="slGames">0</b></div>
      <div class="sl-d"><span>AT 回数</span><b id="slAt">0</b></div>
      <div class="sl-d"><span>CZ 回数</span><b id="slCz">0</b></div>
      <div class="sl-d"><span>持ちメダル</span><b id="slMed">0</b></div>
      <canvas id="slGraph" width="300" height="140"></canvas>
      <div class="sl-help"><b>遊び方</b><br>スマホ：レバー・MAX BET・丸ボタン・PUSH をタップ（回転中はリール直タップでも停止可）<br>PC：Space でレバー／PUSH、← ↓ →（または Z X C）で停止<br>通常時は、左リールの上段に BAR を狙うとチェリーを取りこぼしません<br>AT 中は、液晶の数字の順に止めるとベルがそろってメダルが増えます</div>
      <div class="sl-tools"><button id="slMute" class="sl-mini">音: ON</button><button id="slAdd" class="sl-mini">メダル +500</button></div>
      <div class="sl-tools"><button id="slCakeWin" class="sl-mini">🍰 ケーキ試作(成功)</button><button id="slCakeLose" class="sl-mini">🍰 ケーキ試作(失敗)</button></div>
      <div id="slDebug" class="sl-debug"></div>`;

    // 当たり履歴（左）
    const hist = el('div', 'sl-hist', `<h3>当たり履歴</h3><ol id="slHits"></ol>
      <div class="sl-spec">CZ「商店街チャンス」: ${CZ_GAMES}G。合体図柄＆小役で毎Gガチ抽選（3個揃いでAT確定）<br>AT「マージラッシュ」: 1セット ${AT_SET}枚〜（差枚数管理）<br>スイカ・チェリー・チャンス目・強ベル・合体図柄で「マージ倍チャンス」抽選<br>解呪連モード滞在中はCZが連チャン！<br>天井: 通常時 ${TENJO_GAMES}G で AT＋倍チャンス確定</div>`);

    this.histEl = hist;
    this.dataEl = data;
    this.stage.append(hist, this.cab, data);

    // スマホ用のデータ・履歴ボタン＆引き出しパネル
    const mobBtn = el('button', 'sl-mob-btn', 'データ');
    mobBtn.type = 'button';
    mobBtn.onclick = () => this.root.classList.add('sheet-open');
    const mobSheet = el('div', 'sl-mob-sheet');
    const mobCard = el('div', 'sl-mob-sheet-card');
    const mobHead = el('div', 'sl-mob-sheet-head', `<b>データ・当たり履歴</b><button type="button" class="sl-mob-close">とじる</button>`);
    this.mobSheetBody = el('div', 'sl-mob-sheet-body');
    mobCard.append(mobHead, this.mobSheetBody);
    mobSheet.append(mobCard);
    mobHead.querySelector<HTMLButtonElement>('.sl-mob-close')!.onclick = () => this.root.classList.remove('sheet-open');
    mobSheet.onclick = (e) => { if (e.target === mobSheet) this.root.classList.remove('sheet-open'); };
    this.root.append(mobBtn, mobSheet);

    data.querySelector<HTMLButtonElement>('#slMute')!.onclick = (e) => {
      setMuted(!isMuted());
      (e.target as HTMLButtonElement).textContent = `音: ${isMuted() ? 'OFF' : 'ON'}`;
    };
    data.querySelector<HTMLButtonElement>('#slAdd')!.onclick = () => { this.medals += 500; this.refresh(); this.save(); };
    data.querySelector<HTMLButtonElement>('#slCakeWin')!.onclick = () => { void this.previewCake(true); };
    data.querySelector<HTMLButtonElement>('#slCakeLose')!.onclick = () => { void this.previewCake(false); };
  }

  /** 素材分離アニメ版「特大ケーキを届け切れ！」の1タップ確認プレビュー */
  private async previewCake(win: boolean) {
    if (this.phase !== 'idle') return;
    this.root.classList.remove('sheet-open');
    this.phase = 'busy';
    this.lamps();
    this.fx.replaceChildren();
    this.nav.replaceChildren();
    const ep = EPISODES.find((e) => e.key === 'cake')!;
    this.episode = { ep, step: 0, real: win, maxSteps: 3 };
    for (let s = 0; s < 3; s++) {
      this.fx.replaceChildren();
      await this.episodeFx(s === 2, win ? 3 : 1);
      await sleep(2300);
    }
    this.fx.replaceChildren();
    if (win) await this.episodeWin(ep);
    else await this.episodeLose(ep);
    this.episode = null;
    this.stageBg = '';
    this.setStage(true);
    this.phase = 'idle';
    this.lamps();
  }

  private fit() {
    const vw = visualViewport?.width ?? innerWidth;
    const vh = visualViewport?.height ?? innerHeight;
    const mobile = vw < 960 || vh > vw * 0.92;
    if (mobile !== this.isMobile) {
      this.isMobile = mobile;
      this.root.classList.toggle('mobile', mobile);
      if (mobile) {
        this.mobSheetBody.append(this.dataEl, this.histEl);
      } else {
        this.root.classList.remove('sheet-open');
        this.stage.prepend(this.histEl);
        this.stage.append(this.dataEl);
      }
    }
    const k = mobile
      ? Math.min((vw - 6) / 560, (vh - 6) / 892)
      : Math.min(vw / 1600, vh / 900);
    this.stage.style.transform = `translate(-50%, -50%) scale(${k})`;
  }

  // ---------- 筐体ランプ・左サブ窓 ----------
  private setLed(mode: LedMode) {
    this.cab.classList.remove('hot', 'rainbow', 'off');
    if (mode !== 'normal') this.cab.classList.add(mode);
  }

  private setTopLamp(color: string) {
    this.topLamp.style.setProperty('--lamp', color);
  }

  private showTrophy(trophy: { color: string; label: string } | null) {
    if (trophy) {
      this.subCrest.hidden = true;
      this.subTrophy.hidden = false;
      this.subTrophy.className = `sl-sub-trophy t-${trophy.color}`;
      this.subTrophy.innerHTML = `<img src="${A('slot/trophy.png')}" alt=""><span>${trophy.label}</span>`;
    } else {
      this.subTrophy.hidden = true;
      this.subCrest.hidden = false;
    }
  }

  private pullLeverFx() {
    this.leverBtn.classList.remove('pull');
    void this.leverBtn.offsetWidth;
    this.leverBtn.classList.add('pull');
  }

  private pressStopFx(r: number) {
    const b = this.stopBtns[r];
    if (!b) return;
    b.classList.remove('hit');
    void b.offsetWidth;
    b.classList.add('hit');
  }

  private key(e: KeyboardEvent) {
    if (e.repeat) return;
    const k = e.key;
    if (k === ' ') {
      e.preventDefault();
      if (this.push || (this.pushPending && this.phase === 'spin')) this.pushBtn();
      else void this.lever();
    }
    if (k === 'Enter') { e.preventDefault(); this.pushBtn(); }
    const map: Record<string, number> = { ArrowLeft: 0, ArrowDown: 1, ArrowRight: 2, z: 0, x: 1, c: 2, Z: 0, X: 1, C: 2, '1': 0, '2': 1, '3': 2 };
    if (k in map) { e.preventDefault(); this.press(map[k]!); }
  }

  private pushBtn() {
    this.pushBtnEl.classList.remove('hit');
    void this.pushBtnEl.offsetWidth;
    this.pushBtnEl.classList.add('hit');
    if (this.push) { const f = this.push; this.push = null; f(); return; }
    if (this.pushPending) { const f = this.pushPending; this.pushPending = null; f(); this.lamps(); }
  }

  private lamps() {
    const idle = this.phase === 'idle' && !this.push;
    this.stopBtns.forEach((b, r) => b.classList.toggle('lit', this.phase === 'spin' && !this.stopped[r] && !this.reels[r]!.locked));
    this.betBtn.classList.toggle('lit', idle && !this.m.replay);
    this.leverBtn.classList.toggle('lit', idle);
    this.pushBtnEl.classList.toggle('lit', !!this.push || !!this.pushPending);
    this.lampReplay.classList.toggle('on', this.m.replay);
    this.lampStart.classList.toggle('on', idle);
    this.modeLamps.cz.classList.toggle('on', this.m.state === 'cz');
    this.modeLamps.at.classList.toggle('on', this.m.state === 'at' || this.m.state === 'back');
    this.modeLamps.bai.classList.toggle('on', this.m.state === 'bai');
  }

  private refresh() {
    this.lamps();
    const set = (id: string, v: string | number) => { const e = document.getElementById(id); if (e) e.textContent = String(v); };
    this.creditEl.textContent = String(Math.max(0, Math.min(9999, Math.floor(this.medals))));
    this.payEl.textContent = String(Math.max(0, Math.min(9999, Math.floor(this.payout))));
    set('slTotal', this.m.totalGames);
    set('slGames', this.m.games);
    set('slAt', this.m.counts.at);
    set('slCz', this.m.counts.cz);
    set('slMed', this.medals);
    this.drawGraph();
    this.renderInfo();
    const ol = document.getElementById('slHits');
    if (ol) {
      ol.innerHTML = this.hits.length ? '' : '<li class="sl-none">まだ当たりはありません</li>';
      for (const h of this.hits.slice(0, 14)) {
        const li = el('li', h.kind === 'AT' ? 'at' : '');
        li.innerHTML = h.kind === 'AT' ? `<span>AT</span><em>${h.games}G</em><b>${h.got === undefined ? '…' : `+${h.got}枚`}</b>` : `<span>CZ</span><em>${h.games}G</em><b>${h.ok === undefined ? '…' : h.ok ? '成功' : '失敗'}</b>`;
        ol.append(li);
      }
    }
    if (this.debug) {
      document.getElementById('slDebug')!.textContent =
        `設定${this.m.setting} / ${MODE_NAME[this.m.mode]} / ${REN_NAME[this.m.ren]} / ${this.m.state} / 前兆 ${this.m.zencho ? `${this.m.zencho.to} ${this.m.zencho.left}` : '-'} / 差枚 ${this.m.diff}` + (this.cur ? ` / 役 ${FLAG_NAME[this.cur.flag]}` : '');
    }
  }

  private drawGraph() {
    const c = document.getElementById('slGraph') as HTMLCanvasElement | null;
    if (!c) return;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = '#0d0a14';
    g.fillRect(0, 0, c.width, c.height);
    const h = this.history.length ? this.history : [0];
    const lo = Math.min(-500, ...h);
    const hi = Math.max(500, ...h);
    const y = (v: number) => c.height - 8 - ((v - lo) / (hi - lo)) * (c.height - 16);
    g.strokeStyle = '#3c3050';
    g.beginPath(); g.moveTo(0, y(0)); g.lineTo(c.width, y(0)); g.stroke();
    g.strokeStyle = '#ffcf4a';
    g.lineWidth = 2;
    g.beginPath();
    h.forEach((v, i) => { const x = (i / Math.max(1, h.length - 1)) * c.width; if (i) g.lineTo(x, y(v)); else g.moveTo(x, y(v)); });
    g.stroke();
    g.fillStyle = '#b4a8c8';
    g.font = '12px sans-serif';
    g.fillText(`差枚 ${h[h.length - 1]! >= 0 ? '+' : ''}${h[h.length - 1]}`, 6, 14);
  }

  // ---------- 液晶の場面（立ち絵は常時置かず、風景・ストーリー場面のみ。キャラは演出時だけ登場） ----------
  private setStage(force = false) {
    const s = this.m.state;
    const z = this.m.zencho;

    // 連続演出中は各話（1G目→2G目→3G目）の専用シーンへ切り替え（ケーキ話は素材分離60fpsアニメ！）
    if (s === 'normal' && this.episode) {
      const idx = Math.max(0, Math.min(2, this.episode.step - 1));
      const sig = `ep|${this.episode.ep.key}|${idx}`;
      if (force || sig !== this.stageBg) {
        this.stageBg = sig;
        if (this.episode.ep.key === 'cake') {
          const phases: CakePhase[] = ['s1', 's2', 's3'];
          this.cakeAnim.setPhase(phases[idx]!);
          this.gl.setScene(this.cakeAnim, idx >= 2 ? 'petal' : 'none');
        } else {
          void this.gl.setStage(this.episode.ep.stepBgs[idx]!, [], idx >= 2 || z?.to === 'at' ? 'storm' : 'dust');
        }
      }
      this.auraFrame.className = 'sl-aura-frame';
      return;
    }

    let bgUrl = LCD_BG('day');
    let key = 'day';
    let amb: Ambient = 'petal';
    if (s === 'cz') {
      key = 'cz-seal';
      bgUrl = LCD_BG('cz-seal');
      amb = 'mystic';
    } else if (s === 'at') {
      key = 'at';
      bgUrl = LCD_BG('at');
      amb = 'festival';
    } else if (s === 'bai') {
      key = 'zone';
      bgUrl = LCD_BG('zone');
      amb = 'gold';
    } else if (s === 'back') {
      key = 'shrine';
      bgUrl = LCD_BG('shrine');
      amb = 'mystic';
    } else if (z) {
      key = z.to === 'at' ? 'storm' : 'night';
      bgUrl = LCD_BG(key);
      amb = z.to === 'at' ? 'storm' : 'firefly';
    } else {
      // 内部状態（通常/高確/超高確）＋解呪連モードに応じてステージを示唆（昼＝通常／夕方＝高確示唆／夜・神社＝超高確・解呪連示唆）
      const m = this.m.mode;
      const w: [string, number][] =
        this.m.ren > 0 ? [['day', 15], ['eve', 25], ['night', 35], ['shrine', 25]] :
        m === 2 ? [['day', 10], ['eve', 25], ['night', 40], ['shrine', 25]] :
        m === 1 ? [['day', 35], ['eve', 48], ['night', 15], ['shrine', 2]] :
        [['day', 68], ['eve', 27], ['night', 5]];
      const cur = this.stageBg.split('|')[0] ?? '';
      if (!force && w.some(([k]) => k === cur) && !chance(0.08)) key = cur;
      else {
        let r = Math.random() * w.reduce((a, [, x]) => a + x, 0);
        for (const [k, x] of w) { r -= x; if (r < 0) { key = k; break; } }
      }
      bgUrl = LCD_BG(key);
      amb = key === 'day' ? 'petal' : key === 'eve' ? 'dust' : key === 'night' ? 'firefly' : 'mystic';
    }

    // CZ中は画面ふちのオーラ枠をレベルに合わせて発光させる（解呪ノ儀と同じ）
    this.auraFrame.className = s === 'cz' ? `sl-aura-frame on a${this.m.czAura}` : 'sl-aura-frame';

    const sig = `${key}|${s}`;
    if (!force && sig === this.stageBg) return;
    const prevParts = this.stageBg.split('|');
    const moved = this.stageBg !== '' && s === 'normal' && prevParts[1] === 'normal' && prevParts[0] !== key;
    this.stageBg = sig;
    void this.gl.setStage(bgUrl, [], amb);
    if (s === 'bai') this.gl.raysOn(this.m.bai?.kind === 'goku' ? 'rainbow' : '#ffd24a', 0, 0.35);
    else this.gl.raysOff();
    if (moved) void this.gl.kanji('舞台移動', { color: key === 'night' || key === 'shrine' ? 'gold' : 'white', size: 0.9, y: 2.0, ms: 650 });
  }

  private panelHtml(p: BaiPanel, first: boolean): string {
    const cls = `sl-bpan k-${p.k} ${first ? 'now' : ''}`;
    if (p.k === 'char') {
      const c = CHARS.find((x) => x.key === p.who) ?? CHARS[0]!;
      return `<div class="${cls}"><img src="${c.img}" alt=""><span>${p.label}</span></div>`;
    }
    return `<div class="${cls}"><b>${p.label}</b></div>`;
  }

  private renderInfo() {
    const m = this.m;
    if (m.state === 'bai' && m.bai) {
      const b = m.bai;
      const est = b.base * b.mult;
      const rail = b.queue.map((p, i) => this.panelHtml(p, i === 0)).join('');
      this.info.innerHTML = `
        <div class="sl-bai-board ${b.kind}">
          <div class="sl-bai-title">${BAI_NAME[b.kind]}</div>
          <div class="sl-bai-eq">
            <span><small>配当</small><b>${b.base}</b><em>枚</em></span>
            <i>×</i>
            <span><small>倍率</small><b>${b.mult}</b><em>倍</em></span>
            <i>=</i>
            <span class="est"><small>獲得予定</small><b>+${est}</b><em>枚</em></span>
          </div>
        </div>
        <div class="sl-bai-rail">
          <div class="sl-bai-cap">NEXT 保留</div>
          <div class="sl-bai-list">${rail}</div>
        </div>`;
    } else if (m.state === 'at') {
      this.info.innerHTML = `<div class="sl-meter ${m.upper ? 'up' : ''}"><small>獲得</small><b>${Math.max(0, m.atGot)}</b><em>残り ${Math.max(0, m.atLeft)}</em></div>${m.baiStock ? `<div class="sl-corner r">倍 ×${m.baiStock}</div>` : ''}`;
    } else if (m.state === 'cz') {
      this.info.innerHTML = `<div class="sl-corner">商店街チャンス <b>残り${m.czLeft}G</b></div>`;
    } else if (m.state === 'back') {
      this.info.innerHTML = `<div class="sl-corner">ラストオーダー <b>残り${m.backLeft}G</b></div>`;
    } else {
      this.info.innerHTML = `<div class="sl-corner r dim">${m.games}G</div>`;
    }
  }

  // ---------- 1ゲーム ----------
  private async lever() {
    if (this.phase !== 'idle' || this.push) return;
    if (this.pushPending) { this.pushPending = null; this.lamps(); }
    const free = this.m.replay;
    if (!free && this.medals < 3) { this.say('reina', 'メダルがないよ…「メダル +500」を押してね', 0, 2500); return; }
    const w = WAIT_MS - (performance.now() - this.lastStart);
    this.phase = 'busy';
    if (!free) { this.medals -= 3; this.net -= 3; sfx.bet(); }
    this.payout = 0;
    this.refresh();
    if (w > 0) await sleep(w);
    this.lastStart = performance.now();
    if (this.m.state === 'normal') this.lastNormalGames = this.m.games + 1;
    const st = this.m.start();
    this.cur = st;
    this.stopped = [false, false, false];
    this.order = [];
    this.mgShown = 0;
    sfx.lever();
    this.pullLeverFx();
    this.fx.replaceChildren();
    this.nav.replaceChildren();
    for (const r of this.reels) r.start(st.lock);
    const hot0 = this.heat(st);
    if (st.lock === 'none' && this.m.state === 'normal' && (st.zencho || hot0 >= 3) && chance(st.zencho ? 0.3 : 0.16)) {
      await this.gisei(Math.min(3, 1 + Math.floor(Math.random() * (hot0 >= 4 ? 3 : 2))));
    }
    this.phase = 'spin';
    this.refresh();
    if (st.lock !== 'none') void this.lockFx(st.lock);
    this.leverEffect(st);
    if (st.nav !== null) this.showNav(st.nav);
    if (st.special) this.showAim(st.special);
    else if (st.aimMg && !this.episode) this.showAimMg(st.aimMg);
    const wait = () => { this.lamps(); if (this.reels.some((r) => r.locked)) requestAnimationFrame(wait); };
    wait();
  }

  private press(r: number) {
    if (this.phase !== 'spin' || this.stopped[r]) return;
    const reel = this.reels[r]!;
    if (reel.locked || reel.speed < 20) return;
    this.stopped[r] = true;
    this.order.push(r);
    // 「合体を狙え！」発生時、停止予定リールはスマホでも気持ちよく最寄りの「合」が中段にビタッと止まる補助つき
    const pressIdx = this.cur?.aimMg && !this.episode && this.cur.mg[r] ? nearestMg(r, reel.pressIndex()) : reel.pressIndex();
    const c = this.m.stop(r, pressIdx);
    reel.stopAt(c);
    sfx.stop();
    this.pressStopFx(r);
    this.lamps();
    this.nav.querySelector(`[data-r="${r}"]`)?.classList.add('done');
    if (visible(r, c).includes('MG')) {
      this.mgShown++;
      setTimeout(() => this.mgFx(this.mgShown), 140);
    }
    const hook = this.onStop[this.order.length - 1];
    if (hook) { this.onStop[this.order.length - 1] = undefined; setTimeout(hook, 120); }
    if (this.order.length === 3) {
      if (this.pushPending) { const f = this.pushPending; this.pushPending = null; f(); }
      void this.afterStop();
    }
  }

  private async afterStop() {
    this.phase = 'busy';
    while (this.reels.some((r) => !r.stopped)) await sleep(16);
    this.fx.querySelector('.sl-aim-mg')?.remove();
    const st = this.cur!;
    const e = this.m.end();
    this.payout = e.payout;
    this.medals += e.payout;
    if (e.payout) sfx.coin(e.payout);
    if (e.replay) sfx.replay();
    if (e.line === 'R7' || e.line === 'G7') {
      this.big(e.line === 'G7' ? 'レイナ7 揃い！' : '赤7 揃い！', 'gold');
      void this.gl.bigSymbol(SYM_IMG[e.line], e.line === 'G7' ? 'rainbow' : '#ff3b55', 600);
    }
    const flash: ReelFlash =
      e.mg >= 3 ? 'center' :
      st.flag === 'KAKU' ? 'rainbow' :
      e.line === 'CHANCE' || e.line === 'CHANCE_B' || e.line === 'SBELL' || st.lock === 'long' || (st.zencho && st.zencho.left <= 1) ? 'blink' :
      'none';
    if (flash !== 'none') this.reels2d.setFlash(flash, 1400);
    if (this.m.inAt && e.payout >= 9) this.gl.burst(0, -2.0, '#ffd24a', 40, 3, { grav: -4, life: 0.9 });
    this.net += e.payout;
    this.history.push(this.net);
    this.refresh();
    this.setLed('normal');
    await this.afterEffects(st, e);
    this.setStage();
    this.refresh();
    this.save();
    this.phase = 'idle';
    this.lamps();
  }

  // ---------- 演出の部品（パチスロ化物語の演出構成） ----------
  private heat(st: StartInfo): number {
    let hot: number = {
      HZ: 0, RP: 0, BELL_L: 0, BELL_C: 0, BELL_R: 0, BELL: 0,
      WCH: 2, SU: 2, CHANCE: 3, CHANCE_B: 3, SCH: 3, SBELL: 4, KAKU: 5,
    }[st.flag];
    if (st.zencho) hot += st.zencho.to === 'at' ? 2 : 1;
    if (st.zencho && st.zencho.left <= 1) hot += 1;
    if (st.lock === 'long') hot += 1;
    if (chance(0.12)) hot += 1;
    return Math.min(5, hot);
  }

  private leverEffect(st: StartInfo) {
    const hot = this.heat(st);
    const col = Math.max(0, Math.min(5, hot - (chance(0.3) ? 1 : 0))) as Hot;
    if (this.m.state === 'bai') return; // 倍倍チャンス中は保留パネル獲得が主役
    if (st.aimMg && !this.episode) {
      if (this.m.state === 'cz') this.czShows();
      return; // 「合体を狙え！」カットインを主役にする
    }
    if (this.m.state === 'at') {
      if (RARE.includes(st.flag) && chance(0.75)) this.cutin(rnd(CHARS), Math.max(2, hot) as Hot);
      else if (RARE.includes(st.flag)) this.koma(true);
      return;
    }
    if (this.m.state === 'cz') {
      if (hot >= 2) {
        this.gl.raysOn(AURA_COLOR[this.m.czAura]!, 1100, 0.7);
        this.say('reina', rnd(['シャッターが揺れてる！', '光が強くなってきたよ！', 'このまま一気にこじ開けよう！']), col);
      }
      this.czShows();
      return;
    }
    if (this.m.state === 'back') {
      if (hot >= 2) this.say('reina', rnd(['まだ終われないよ！', 'もう一回、商店街を盛り上げよう！']), col);
      return;
    }

    // 通常時: 本前兆の残り3G以内、またはガセ連続演出中は最大3Gのストーリー連続演出を展開
    if (st.zencho && st.zencho.left <= 3) {
      if (!this.episode) this.episode = { ep: rnd(EPISODES), step: 0, real: true, maxSteps: Math.max(1, st.zencho.left) };
      void this.episodeFx(st.zencho.left <= 1, hot);
      if (hot >= 3) this.heatUp(hot);
      return;
    }
    if (this.episode) {
      void this.episodeFx(this.episode.step + 1 >= this.episode.maxSteps, hot);
      return;
    }
    // 本前兆の序盤（残り4G以上）: 化物語の「怪異文字」のように「合体」筆文字＋赤コマで前兆を匂わせる
    if (st.zencho) {
      if (chance(0.55)) this.koma(true);
      else if (chance(0.6)) this.kaiiText(hot >= 4 ? 'l' : 'm');
      else this.say(rnd(CHARS).key, null, Math.max(2, col) as Hot);
      if (hot >= 3) this.heatUp(hot);
      return;
    }
    // レア役でたまにガセの連続演出（2Gまたは3G→失敗絵）へ発展してドキドキ感を出す
    if (RARE.includes(st.flag) && chance(0.22)) {
      this.episode = { ep: rnd(EPISODES), step: 0, real: false, maxSteps: chance(0.55) ? 3 : 2 };
      void this.episodeFx(false, hot);
      return;
    }

    const p = [0.09, 0.28, 0.55, 0.8, 0.95, 1][hot]!;
    if (!chance(p)) return;
    const kinds: [string, number][] = [
      ['koma', 26 + hot * 4],
      ['serif', 28],
      ['push', 10 + hot * 3],
      ['moji', 10 + hot * 3],
      ['group', hot >= 2 ? 12 : 2],
      ['cutin', hot >= 3 ? 22 : 2],
    ];
    let r = Math.random() * kinds.reduce((a, [, w]) => a + w, 0);
    let kind = 'koma';
    for (const [k, w] of kinds) { r -= w; if (r < 0) { kind = k; break; } }
    if (kind === 'koma') this.koma(hot >= 2);
    else if (kind === 'serif') this.say(rnd(CHARS).key, null, col);
    else if (kind === 'push') this.pushYokoku(col, hot);
    else if (kind === 'moji') this.moji(col);
    else if (kind === 'group') this.group(col);
    else this.cutin(rnd(CHARS), col);
    if (hot >= 3) this.heatUp(hot);
  }

  /** 化物語名物：シャフト風の「黒コマ／赤コマ」カット割り */
  private koma(red: boolean) {
    const item = rnd(red ? RED_KOMA : BLACK_KOMA);
    const b = el('div', `sl-koma ${red ? 'red' : 'black'}`, `<p>${item.text}</p><small>${item.num}</small>`);
    this.fx.append(b);
    sfx.notice(red ? 3 : 1);
    setTimeout(() => b.remove(), red ? 950 : 700);
  }

  /** 化物語の「怪異」文字出現に相当する「合体」筆文字前兆（小・中・大） */
  private kaiiText(size: 's' | 'm' | 'l') {
    const col = size === 'l' ? 'red' : size === 'm' ? 'gold' : 'white';
    const sz = size === 'l' ? 2.1 : size === 'm' ? 1.45 : 1.05;
    void this.gl.kanji('合体', { color: col, size: sz, ms: 850 });
    sfx.notice(size === 'l' ? 4 : size === 'm' ? 2 : 1);
  }

  private heatUp(hot: number) {
    if (hot >= 4 && chance(0.6)) sfx.kyuin();
    this.setLed('hot');
    void this.gl.shake(0.07 * hot, 320);
  }

  private say(key: string, text: string | null, col: Hot, ms = 2200) {
    const c = CHARS.find((x) => x.key === key) ?? CHARS[0]!;
    const b = el('div', `sl-serif c-${COLORS[col]}`);
    b.innerHTML = `<img src="${c.img}" alt=""><div><small></small><p></p></div>`;
    b.querySelector('small')!.textContent = c.name;
    b.querySelector('p')!.textContent = text ?? rnd(c.lines);
    this.fx.append(b);
    if (col) sfx.notice(col);
    setTimeout(() => b.remove(), ms);
  }

  private tag(text: string, col: 'white' | 'gold' | 'red' | 'rainbow' = 'white', ms = 1600) {
    const b = el('div', `sl-tag c-${col}`);
    b.textContent = text;
    this.fx.append(b);
    setTimeout(() => b.remove(), ms);
  }

  private cutin(c: Char, col: Hot) {
    if (col >= 3 && chance(0.6)) void this.gl.faceCut(POSE[c.key] ?? c.img, CUT_COLOR[col]!);
    else void this.gl.cutin(POSE[c.key] ?? c.img, CUT_COLOR[col]!);
    const b = el('div', `sl-cut-text c-${COLORS[col]}`);
    b.textContent = rnd(c.lines);
    setTimeout(() => this.fx.append(b), 220);
    setTimeout(() => b.remove(), 1450);
    sfx.cutin();
    if (col >= 3) void this.gl.shake(0.12, 380);
  }

  private group(col: Hot) {
    const urls = Array.from({ length: 8 }, () => itemImg(rnd(ITEM_CHAINS), 1 + Math.floor(Math.random() * 6)));
    void this.gl.itemRush(urls, 16 + col * 3);
    if (col >= 3) void this.gl.speedLines(col >= 4 ? '#ffd24a' : '#ff6b6b', 1500, false, 0.6);
    sfx.notice(col);
  }

  private pushYokoku(col: Hot, hot: number) {
    const size = hot >= 4 ? 'l' : hot >= 2 ? 'm' : 's';
    const b = el('div', `sl-push-yokoku ${size}`, `<span class="pk-halo"></span><span class="pk-ring"></span><span class="pk-core"><b>PUSH</b></span>`);
    this.fx.append(b);
    this.pushPending = () => {
      b.remove();
      sfx.push();
      void this.gl.flash('#ffffff', 220, 0.5);
      if (hot >= 3) this.cutin(rnd(CHARS), col);
      else this.say(rnd(CHARS).key, null, col);
    };
    this.onTap(b, () => this.pushBtn());
    this.lamps();
  }

  private moji(col: Hot) {
    const text = col >= 5 ? '確定' : col >= 3 ? '激熱' : '好機';
    const kcol = col >= 5 ? 'rainbow' : col >= 4 ? 'gold' : col >= 3 ? 'red' : col >= 2 ? 'gold' : 'white';
    const size = col >= 4 ? 2.1 : col >= 2 ? 1.65 : 1.3;
    void this.gl.kanji(text, { color: kcol, size, ms: 900 });
    sfx.notice(col);
    if (col >= 3) void this.gl.shake(0.1, 300);
  }

  /** ストーリー連続演出（専用イラスト＋状況テロップ＋チャンスアップ） */
  private async episodeFx(last: boolean, hot: number) {
    const cur = this.episode!;
    cur.step++;
    const stepIdx = Math.min(2, cur.step - 1);
    const titleRed = hot >= 3 || (cur.real && chance(0.45));
    this.setStage(cur.step === 1);
    const card = el('div', `sl-episode ${titleRed ? 'hot' : ''} ${last ? 'last' : ''}`,
      `<small>${last ? '最終決着' : `第${cur.step}話`}</small><b>${cur.ep.title}</b><em>${cur.ep.goal}</em>`);
    this.fx.append(card);
    void this.gl.punch(1.05 + cur.step * 0.02, 460);
    if (cur.step >= 2) this.gl.raysOn(titleRed ? '#ff5068' : '#ffd24a', 1200, 0.6);
    setTimeout(() => card.remove(), 1700);
    const lineCol: Hot = titleRed ? 3 : cur.step >= 2 ? 2 : 0;
    setTimeout(() => this.say(cur.ep.charKey, cur.ep.steps[stepIdx]!, lineCol, 1900), 420);
  }

  private async lockFx(lock: Lock) {
    if (lock === 'short') { void this.gl.shake(0.12, 300); return; }
    if (lock === 'long') {
      void this.gl.shake(0.2, 1200);
      this.setLed('hot');
      sfx.kyuin();
      return;
    }
    const sup = lock === 'super';
    const f = el('div', 'sl-freeze', `<span class="sl-freeze-txt">…</span>`);
    this.fx.append(f);
    this.setLed('off');
    sfx.freeze();
    await sleep(sup ? 2400 : 1700);
    f.remove();
    this.setLed('rainbow');
    setTimeout(() => this.setLed('normal'), sup ? 10000 : 8000);
    this.reels2d.setFlash('rainbow', 5500);
    sfx.fanfare(true);
    await this.gl.setStage(LCD_BG('sky7'), [], 'gold');
    this.stageBg = '';
    void this.gl.flash('#ffffff', 420, 0.7);
    void this.gl.punch(1.15, 650);
    await this.gl.bigSymbol(SYM_IMG.G7, 'rainbow', sup ? 1300 : 700);
    this.big(sup ? '超マージラッシュ確定！！' : 'マージラッシュ確定！！', 'rainbow', 1800);
    this.gl.confetti(sup ? 180 : 120);
    if (sup) for (let i = 0; i < 5; i++) setTimeout(() => this.gl.firework(), i * 220);
  }

  private async gisei(n: number) {
    for (let k = 1; k <= n; k++) {
      await sleep(650);
      for (let r = 0; r < 3; r++) { this.reels[r]!.stopAt(nearestMg(r, this.reels[r]!.pressIndex())); await sleep(150); }
      while (this.reels.some((r) => !r.stopped)) await sleep(16);
      this.reels2d.setFlash('center', 900);
      sfx.kyuin();
      void this.gl.kanji(`合体連結\n${k}`, { color: k >= 3 ? 'rainbow' : k >= 2 ? 'red' : 'gold', size: 1.3, ms: 500 });
      await sleep(950);
      for (const r of this.reels) r.start('none');
    }
  }

  /** 合体図柄（怪異図柄ポジション）停止時の演出 */
  private mgFx(n: number) {
    const col = n >= 3 ? 'rainbow' : n === 2 ? 'red' : 'gold';
    const sz = n >= 3 ? 2.1 : n === 2 ? 1.6 : 1.15;
    void this.gl.kanji(n >= 3 ? '合体揃い！！' : '合体', { color: col, size: sz, y: 0.1, ms: 650 });
    sfx.notice(Math.min(5, n + 1));
    this.gl.burst(rand2(-1.2, 1.2), 0, n >= 3 ? '#ff8fd0' : '#ffd24a', 50 * n, 3 + n);
    if (n >= 2) void this.gl.shake(0.06 * n, 260);
    if (n >= 3) { sfx.kyuin(); this.gl.raysOn('rainbow', 1400, 0.9); }
  }

  private big(text: string, col: 'gold' | 'rainbow' | 'pink' | 'blue', ms = 1800) {
    const t = text.replace(/！+$/, '！');
    const size = Math.max(0.75, Math.min(1.85, 11 / Math.max(1, t.length)));
    void this.gl.kanji(t, { color: col === 'pink' ? 'red' : col === 'blue' ? 'white' : col, size, ms: Math.max(500, ms - 600) });
  }

  private showNav(first: number) {
    const order = [first, ...[0, 1, 2].filter((r) => r !== first)];
    this.nav.replaceChildren(...[0, 1, 2].map((r) => {
      const idx = order.indexOf(r) + 1;
      const d = el('div', `sl-nav-n ${idx === 1 ? 'first' : ''}`, `<span>${idx}</span>`);
      d.dataset.r = String(r);
      return d;
    }));
  }

  private showAim(sym: Sym) {
    const d = el('div', 'sl-aim', `<img src="${SYM_IMG[sym]}" alt=""><b>${sym === 'G7' ? 'レイナ7' : '赤7'}をねらえ！</b>`);
    this.fx.append(d);
    sfx.kyuin();
  }

  /** 化物語名物「怪異を狙え！」に相当する「合体を狙え！」カットイン演出 */
  private showAimMg(color: AimMgColor) {
    const hex = color === 'rainbow' ? 'rainbow' : color === 'red' ? '#ff3858' : color === 'green' ? '#36d672' : '#4aa8ff';
    const c = color === 'red' || color === 'rainbow' ? CHARS[0]! : rnd(CHARS.slice(0, 4));
    if (color === 'red' || color === 'rainbow') void this.gl.faceCut(POSE[c.key] ?? c.img, hex, 1100);
    else void this.gl.cutin(POSE[c.key] ?? c.img, hex);
    void this.gl.speedLines(color === 'rainbow' ? '#ffe066' : hex, 1300, false, color === 'blue' ? 0.35 : 0.65);
    this.setLed(color === 'rainbow' ? 'rainbow' : 'hot');
    if (color === 'red' || color === 'rainbow') void this.gl.shake(0.11, 300);
    const d = el('div', `sl-aim-mg c-${color}`,
      `<img src="${SYM_IMG.MG}" alt=""><div><b>合体を狙え！！</b><small>全リールに「合」図柄を狙え</small></div><img src="${SYM_IMG.MG}" alt="">`);
    this.fx.append(d);
    if (color === 'red' || color === 'rainbow') sfx.kyuin();
    else sfx.cutin();
  }

  private waitPush(label = 'PUSH') {
    const p = el('div', 'sl-push', `<span class="pk-halo"></span><span class="pk-ring"></span><span class="pk-core"><b>${label}</b><small>タップ / PUSH</small></span>`);
    this.fx.append(p);
    return new Promise<void>((res) => {
      const go = () => { sfx.push(); p.remove(); this.lamps(); res(); };
      this.push = go;
      this.lamps();
      this.onTap(p, () => { if (this.push === go) { this.push = null; go(); } });
    });
  }

  /** CZ ラスト3G（解呪ノ儀の決着パート） */
  private czClimax() {
    const m = this.m;
    if (m.czLeft > 3) return;
    const ok = m.czOk;
    const c = this.czChar ?? (this.czChar = rnd(CHARS.filter((x) => x.key !== 'momo')));
    const g = 4 - m.czLeft;
    if (g === 1) void this.gl.kanji('最終決着', { color: 'red', size: 1.4, ms: 900 });
    if (chance(ok ? 0.45 : 0.12)) void this.gl.flash('#ffffff', 750, 0.55);
    if (chance(ok ? 0.25 : 0.02)) this.onStop[0] = () => { void this.gl.flash('#ff2040', 750, 0.6); };
    if (chance(ok ? 0.5 : 0.2)) {
      const hot = ok && chance(0.6);
      this.onStop[2] = () => { void this.gl.faceCut(hot ? POSE.reina! : POSE[c.key]!, hot ? '#ff6fcf' : '#4aa8ff', 900); };
    }
    if (g === 3 && chance(ok ? 0.6 : 0.025)) this.pushYokoku(5, 5);
  }

  private czShows() {
    const m = this.m;
    this.czClimax();
    if (m.czOk && !this.czShow.ooiri && chance(0.03)) {
      this.czShow.ooiri = true;
      const b = el('div', 'sl-ooiri', `<img src="${A('slot/ooiri.png')}" alt=""><b>大入り！</b>`);
      this.fx.append(b);
      sfx.fanfare(true);
      this.gl.raysOn('rainbow', 2000, 1);
      this.gl.confetti(100);
      setTimeout(() => b.remove(), 2400);
    }
    if (m.czLeft <= 2) {
      const ok = m.czOk;
      const p = m.czLeft === 2 ? (ok ? 0.63 : 0.1) : (ok ? (this.czShow.mem ? 0.65 : 0.85) : 0.03);
      if (chance(p)) {
        this.czShow.mem++;
        const gold = ok && chance(0.15);
        void this.memory(this.czShow.mem, gold);
      }
    }
  }

  private async memory(i: number, gold: boolean) {
    const b = el('div', `sl-memory ${gold ? 'gold' : ''}`, `<div class="pic" style="background-image:url(${A(`slot/mem-${Math.min(3, i)}.webp`)})"></div><b>${gold ? '金の回想' : '回想'}</b>`);
    this.fx.append(b);
    sfx.notice(gold ? 5 : 3);
    if (gold) this.gl.raysOn('#ffd24a', 2000, 0.9);
    setTimeout(() => b.remove(), 2400);
  }

  private async afterEffects(st: StartInfo, e: EndInfo) {
    // 連続演出の途中なら「つづく…」、ガセ連続演出の最終ゲームなら失敗シーンを見せる
    if (this.m.state === 'normal' && this.episode) {
      if (this.episode.real && this.m.zencho) {
        this.tag('つづく…', this.m.zencho.to === 'at' ? 'gold' : 'white', 1200);
      } else if (!this.episode.real) {
        if (this.episode.step < this.episode.maxSteps) {
          this.tag('つづく…', 'white', 1200);
        } else {
          await this.episodeLose(this.episode.ep);
          this.episode = null;
          this.stageBg = '';
        }
      }
    }
    for (const n of e.notices) await this.notice(n, st);
    if (this.m.state !== 'normal') this.episode = null;
  }

  private async notice(n: Notice, st: StartInfo) {
    void st;
    switch (n.t) {
      case 'czStart': {
        this.hits.unshift({ kind: 'CZ', games: this.m.games });
        if (this.episode) await this.episodeWin(this.episode.ep);
        this.episode = null;
        this.czShow = { mem: 0, ooiri: false };
        this.czChar = null;
        this.onStop = {};
        this.setStage(true);
        this.renderInfo();
        sfx.fanfare();
        void this.gl.flash('#ffd1e8', 350, 0.6);
        void this.gl.punch(1.1, 550);
        this.gl.raysOn('#ff6fcf', 2000, 0.9);
        this.gl.confetti(80);
        this.big('商店街チャンス 突入！', 'pink', 2100);
        await sleep(1300);
        break;
      }
      case 'czAura':
        this.auraFrame.className = `sl-aura-frame on a${n.level}`;
        void this.gl.flash(AURA_COLOR[n.level]!, 420, 0.55);
        this.gl.raysOn(n.level >= 3 ? 'rainbow' : AURA_COLOR[n.level]!, 900, 0.78);
        this.gl.burst(0, 0, AURA_COLOR[n.level]!, 110, 5.2);
        void this.gl.punch(1.06, 360);
        sfx.notice(n.level + 2);
        this.renderInfo();
        await sleep(500);
        break;
      case 'czEnd':
        if (this.hits[0]?.kind === 'CZ') this.hits[0].ok = n.ok || n.ex;
        void this.gl.speedLines('#ffffff', 4000, false, 0.35);
        await this.waitPush('PUSH');
        void this.gl.speedLines('#ffffff', 10, false, 0);
        this.auraFrame.className = 'sl-aura-frame';
        if (n.ok) {
          await this.gl.setStage(A('slot/ep-shutter-win.webp'), [], 'petal');
          this.stageBg = '';
          void this.gl.flash('#ffffff', 400, 0.65);
          this.gl.raysOn('#ffd24a', 1800, 1);
          this.gl.burst(0, 0, '#ffd24a', 140, 6, { c2: '#ffffff' });
          void this.gl.shake(0.18, 450);
          this.big('マージラッシュ 確定！', 'gold', 1700);
          await sleep(1350);
          if (chance(0.12)) { await this.memory(3, false); this.tag('後日談', 'gold', 1500); await sleep(1400); }
        } else if (n.ex) {
          await this.gl.setStage(A('slot/ep-shutter-lose.webp'), [], 'none');
          this.stageBg = '';
          sfx.fail();
          this.big('ざんねん…', 'blue', 900);
          await sleep(1100);
          await this.gl.setStage(A('slot/ep-shutter-win.webp'), [], 'petal');
          sfx.fanfare(true);
          void this.gl.flash('#ffffff', 450, 0.7);
          this.gl.raysOn('rainbow', 2200, 1);
          this.gl.confetti(140);
          this.big('復活！！ マージラッシュ確定！', 'rainbow', 2000);
          await sleep(1650);
        } else {
          await this.gl.setStage(A('slot/ep-shutter-lose.webp'), [], 'none');
          this.stageBg = '';
          sfx.fail();
          this.big('ざんねん…', 'blue', 1500);
          await sleep(1300);
        }
        break;
      case 'atWin':
        break;
      case 'atStart':
        if (!(this.hits[0]?.kind === 'AT' && this.hits[0].got === undefined)) this.hits.unshift({ kind: 'AT', games: this.lastNormalGames });
        if (this.episode) await this.episodeWin(this.episode.ep);
        this.episode = null;
        await this.atMovie(n.coins, n.upper);
        break;
      case 'add':
        await this.addFx(n.coins, n.by);
        break;
      case 'baiStart':
        this.pushPending = () => {
          const cs: [string, number][] = n.kind === 'goku' ? [['#ff3040', 50], ['rainbow', 50]] : n.kind === 'oni' ? [['#ffd24a', 30], ['#40ff70', 40], ['#ff3040', 30]] : [['#3a8bff', 55], ['#ffd24a', 25], ['#40ff70', 15], ['#ff3040', 5]];
          let r = Math.random() * 100;
          let col = '#3a8bff';
          for (const [c, w] of cs) { r -= w; if (r < 0) { col = c; break; } }
          if (col === 'rainbow') { this.setLed('rainbow'); this.setTopLamp('#ffffff'); } else this.setTopLamp(col);
          sfx.notice(4);
        };
        this.setStage(true);
        sfx.fanfare(true);
        void this.gl.flash(n.kind === 'goku' ? '#ffffff' : n.kind === 'oni' ? '#ff6b6b' : '#fff6c8', 420, 0.65);
        void this.gl.punch(1.12, 600);
        this.gl.burst(0, 0, n.kind === 'oni' ? '#ff3b55' : '#ffd24a', 150, 6.5, { c2: '#ffffff' });
        this.big(`${BAI_NAME[n.kind]} 突入！`, n.kind === 'goku' ? 'rainbow' : 'gold', 1900);
        this.renderInfo();
        await sleep(1400);
        break;
      case 'baiGame':
        await this.baiGameFx(n.panel, n.got, n.survived, n.text, n.service);
        break;
      case 'baiEnd':
        this.gl.raysOff();
        this.setTopLamp('#ff5fc8');
        await this.baiEndFx(n.base, n.mult, n.total);
        break;
      case 'atEnd':
        if (this.hits[0]?.kind === 'AT') this.hits[0].got = Math.max(0, n.got) + (this.hits[0].got ?? 0);
        await this.endScreenFx(n.got);
        break;
      case 'backStart':
        this.setStage(true);
        this.big('ラストオーダー', 'pink', 1500);
        await sleep(1100);
        break;
      case 'backEnd':
        if (n.ok) {
          void this.gl.flash('#ffffff', 450, 0.65);
          this.gl.raysOn('rainbow', 2200, 1);
          this.gl.confetti(120);
          this.big('引き戻し！ もう一回！', 'rainbow', 2200);
          sfx.fanfare(true);
          await sleep(1650);
        } else {
          this.big('また来てね！', 'pink', 1600);
          await sleep(1250);
        }
        break;
      case 'complete':
        await this.gl.setStage(LCD_BG('allstars'), [], 'festival');
        this.stageBg = '';
        this.gl.raysOn('rainbow', 2800, 1);
        for (let i = 0; i < 6; i++) setTimeout(() => this.gl.firework(), i * 240);
        this.gl.confetti(160);
        this.big('完走！ 商店街は大にぎわい！', 'rainbow', 2800);
        sfx.fanfare(true);
        await sleep(2600);
        break;
    }
  }

  /** 連続演出：成功シーンイラスト＋歓喜 */
  private async episodeWin(ep: StoryEp) {
    if (ep.key === 'cake') {
      this.cakeAnim.setPhase('win');
      this.gl.setScene(this.cakeAnim, 'petal');
      this.gl.confetti(100);
    } else {
      await this.gl.setStage(ep.winBg, [], 'petal');
    }
    this.stageBg = '';
    void this.gl.flash('#ffffff', 350, 0.6);
    this.gl.burst(0, 0, '#ffd24a', 120, 5.5, { c2: '#ffffff' });
    this.say(ep.charKey, ep.winLine, 4, 1800);
    this.big('大成功！！', 'gold', 1600);
    await sleep(ep.key === 'cake' ? 2100 : 1350);
  }

  /** 連続演出：失敗シーンイラスト */
  private async episodeLose(ep: StoryEp) {
    if (ep.key === 'cake') {
      this.cakeAnim.setPhase('lose');
      this.gl.setScene(this.cakeAnim, 'none');
      void this.gl.shake(0.18, 380);
    } else {
      await this.gl.setStage(ep.loseBg, [], 'none');
    }
    sfx.fail();
    this.say(ep.charKey, ep.loseLine, 0, 1700);
    this.big('ざんねん…', 'blue', 1400);
    await sleep(ep.key === 'cake' ? 2000 : 1300);
  }

  private async atMovie(coins: number, upper: boolean) {
    this.setLed('rainbow');
    setTimeout(() => this.setLed('normal'), 6000);
    sfx.kyuin();
    await this.gl.dark(450);
    await this.gl.setStage(LCD_BG('allstars'), [], 'festival');
    this.stageBg = '';
    void this.gl.flash('#ffffff', 500, 0.7);
    void this.gl.punch(1.16, 1200);
    this.gl.raysOn('rainbow', 3000, 0.9);
    void this.gl.shake(0.2, 500);
    sfx.fanfare(true);
    for (let i = 0; i < (upper ? 10 : 6); i++) setTimeout(() => this.gl.firework(), 200 + i * 220);
    this.gl.confetti(upper ? 200 : 140);
    const logo = el('div', `sl-at-slam ${upper ? 'up' : ''}`, `<b>${upper ? '超マージラッシュ' : 'マージラッシュ'}</b><small>${coins}枚 スタート！</small>`);
    this.fx.append(logo);
    await sleep(2700);
    logo.classList.add('out');
    await sleep(320);
    logo.remove();
    this.setStage(true);
  }

  private async addFx(coins: number, by: Flag | 'bai') {
    const chain = rnd(ITEM_CHAINS);
    const t = coins >= 250 ? 7 : coins >= 120 ? 6 : coins >= 70 ? 5 : coins >= 40 ? 4 : 3;
    const color = coins >= 250 ? 'rainbow' : coins >= 120 ? '#ff6fcf' : '#ffd24a';
    sfx.add();
    const show = () => {
      const b = el('div', `sl-add-n ${coins >= 120 ? 'big' : ''}`);
      b.textContent = `+${coins}枚`;
      this.fx.append(b);
      setTimeout(() => b.remove(), 1250);
    };
    void by;
    const m = this.gl.merge(itemImg(chain, t - 1), itemImg(chain, t), color === 'rainbow' ? '#ffffff' : color);
    setTimeout(show, 440);
    await m;
    if (coins >= 120) {
      sfx.kyuin();
      await this.gl.bigSymbol(coins >= 250 ? SYM_IMG.G7 : SYM_IMG.R7, color === 'rainbow' ? 'rainbow' : color, 500);
    }
    this.renderInfo();
  }

  /** 倍倍チャンスの1ゲーム演出（先頭保留パネルを獲得／ピンチ回避／スルー） */
  private async baiGameFx(panel: BaiPanel, got: boolean, survived: boolean | undefined, text: string, service: boolean) {
    if (service) {
      this.big('エクストラサービス！！', 'rainbow', 1300);
      sfx.kyuin();
      await sleep(750);
      await this.waitPush('PUSH');
      void this.gl.flash('#ffffff', 420, 0.65);
      this.gl.raysOn('rainbow', 1800, 0.9);
    }
    if (got) {
      sfx.add();
      this.gl.burst(0, 0.2, panel.k === 'char' || panel.k === 'super' || service ? '#ff8fd0' : '#ffd24a', 80, 5);
      if (panel.k === 'char') {
        const c = CHARS.find((x) => x.key === panel.who) ?? CHARS[0]!;
        void this.gl.cutin(POSE[c.key] ?? c.img, '#ffbf1f');
      }
      this.tag(`GET！ ${text}`, service || panel.k === 'super' ? 'rainbow' : 'gold', 1100);
      this.renderInfo();
      await sleep(850);
    } else if (survived === true) {
      sfx.notice(3);
      this.tag('ピンチ回避！ 継続！', 'gold', 900);
      this.renderInfo();
      await sleep(650);
    } else if (survived === false) {
      sfx.fail();
      await sleep(450);
    } else {
      this.renderInfo();
      await sleep(260);
    }
  }

  /** 倍倍チャンス終了時：「最終配当 × 最終倍率 ＝ ＋〇〇〇枚」を一括上乗せ！ */
  private async baiEndFx(base: number, mult: number, total: number) {
    sfx.fanfare(total >= 150);
    void this.gl.flash('#fff2b0', 400, 0.6);
    this.gl.confetti(total >= 150 ? 150 : 80);
    const b = el('div', `sl-bai ${total >= 150 ? 'big' : ''}`,
      `<span class="v">${base}枚</span><span class="x">×</span><span class="m">${mult}倍</span><span class="e">=</span><b>+${total}枚</b>`);
    this.fx.append(b);
    await sleep(1700);
    b.remove();
    this.renderInfo();
  }

  private async endScreenFx(got: number) {
    await this.gl.setStage(LCD_BG('eve'), [], 'dust');
    this.stageBg = '';
    const b = el('div', 'sl-end', `<small>マージラッシュ 終了</small><b>獲得 ${Math.max(0, got)}枚</b>`);
    this.fx.append(b);
    sfx.fanfare();
    await this.waitPush('PUSH');
    const who = endScreen(this.m.setting);
    const url = who === 'reina' ? A('slot/reina-point.png') : who === 'momo' ? A('slot/momo-jump.png') : who === 'gorou' ? A('slot/gorou-thumbs.png') : who === 'haruto' ? A('slot/haruto-cool.png') : null;
    if (who === 'allstars') await this.gl.setStage(LCD_BG('allstars'), [], 'festival');
    else await this.gl.setStage(LCD_BG('eve'), [{ url: url!, x: 0, h: 4.8 }], 'dust');
    this.gl.confetti(90);
    const st = this.m.setting;
    if (st >= 2 && chance(0.06)) {
      const opts: [string, string, number][] = [['bronze', '銅', 2], ['silver', '銀', 3], ['gold', '金', 4], ['kirin', 'キリン柄', 5], ['rainbow', '虹', 6]];
      const ok = opts.filter(([, , min]) => st >= min);
      const [color, label] = ok[Math.floor(Math.random() * ok.length)]!;
      this.showTrophy({ color, label: `${label}トロフィー` });
      setTimeout(() => this.showTrophy(null), 6000);
    }
    await sleep(2300);
    b.remove();
  }
}
