// スロット台の3D模型（three.js）。本物のパチスロ筐体の作りを、みんなでマージ版で再現する。
// ・黒いつやのある本体、ふちに色が流れる LED、上のランプ（色で示唆）
// ・液晶: 別の3D画面（Lcd3D）を、台の中の画面として貼る
// ・リール: 円筒に半透明のリールシート（フィルム）を巻き、後ろからコマごとに照らす（リールフラッシュもできる）
// ・左のサブ液晶（ちびキャラ・トロフィー）、右の飾り、7セグのクレジット・払い出し表示
// ・ボタン: 中に LED が入った透けるストップボタン、虹色のリングが回る PUSH ボタン、MAX BET。正面からは玉が見える短いレバー
// ・腰パネル、スピーカーの網、メダルの受け皿
// 軽くするため: WebGL は1つ。光は少なく、光り物は発光の色＋光のにじみ（ブルーム）で見せる
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { N } from './core.ts';
import type { Sym } from './core.ts';

export type LedMode = 'normal' | 'hot' | 'rainbow' | 'off';
export type ReelFlash = 'none' | 'all' | 'blink' | 'center' | 'rainbow';
type Hit = { kind: 'stop'; r: number } | { kind: 'lever' } | { kind: 'bet' } | { kind: 'push' };

const REEL_R = 2.4;
const REEL_W = 1.95;
const CELL_A = (Math.PI * 2) / N;

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** 7セグの数字を描く（赤い LED） */
function draw7seg(g: CanvasRenderingContext2D, text: string, w: number, h: number) {
  g.fillStyle = '#120404';
  g.fillRect(0, 0, w, h);
  const segs: Record<string, number[]> = {
    '0': [1, 1, 1, 1, 1, 1, 0], '1': [0, 1, 1, 0, 0, 0, 0], '2': [1, 1, 0, 1, 1, 0, 1], '3': [1, 1, 1, 1, 0, 0, 1], '4': [0, 1, 1, 0, 0, 1, 1],
    '5': [1, 0, 1, 1, 0, 1, 1], '6': [1, 0, 1, 1, 1, 1, 1], '7': [1, 1, 1, 0, 0, 0, 0], '8': [1, 1, 1, 1, 1, 1, 1], '9': [1, 1, 1, 1, 0, 1, 1], ' ': [0, 0, 0, 0, 0, 0, 0],
  };
  const n = text.length;
  const cw = w / n;
  for (let i = 0; i < n; i++) {
    const s = segs[text[i]!] ?? segs[' ']!;
    const x = i * cw + cw * 0.18;
    const sw = cw * 0.62;
    const sh = h * 0.78;
    const y = h * 0.11;
    const t = Math.max(2, cw * 0.11);
    const on = (k: number) => { g.fillStyle = s[k] ? '#ff3a1a' : '#2a0a06'; g.shadowColor = s[k] ? '#ff2a00' : 'transparent'; g.shadowBlur = s[k] ? 8 : 0; };
    const hz = (yy: number, k: number) => { on(k); g.fillRect(x + t, yy, sw - 2 * t, t); };
    const vt = (xx: number, yy: number, k: number) => { on(k); g.fillRect(xx, yy, t, sh / 2 - t); };
    hz(y, 0); vt(x + sw - t, y + t, 1); vt(x + sw - t, y + sh / 2, 2); hz(y + sh - t, 3); vt(x, y + sh / 2, 4); vt(x, y + t, 5); hz(y + sh / 2 - t / 2, 6);
  }
}

// リール: 半透明のフィルムを後ろから照らす。行（上・中・下）ごとの明るさと、回るときのぶれ
const reelVS = `varying vec2 vUv; varying vec3 vN; varying vec3 vW;
  void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const reelFS = `uniform sampler2D map; uniform float blur; uniform vec3 rows; uniform float base; uniform float cy; uniform vec3 tint;
  varying vec2 vUv; varying vec3 vN; varying vec3 vW;
  void main(){
    // 円筒の uv.x は周（=リールの回る向き）。シートは縦長なので、そのまま v に使う
    vec2 uv = vec2(1.0 - vUv.y, vUv.x); // 左右の反転を直す
    vec3 c = texture2D(map, uv).rgb;
    if (blur > 0.01) { float d = blur * 0.012; c = (c + texture2D(map, uv + vec2(0.0, d)).rgb + texture2D(map, uv - vec2(0.0, d)).rgb + texture2D(map, uv + vec2(0.0, d * 2.0)).rgb + texture2D(map, uv - vec2(0.0, d * 2.0)).rgb) / 5.0; }
    // 行の明るさ（後ろの LED）: 画面の高さで上・中・下を分ける
    float y = (vW.y - cy) / ${(REEL_R * 2 * Math.sin(CELL_A * 1.5)).toFixed(3)};
    float top = smoothstep(0.12, 0.25, y), bot = smoothstep(-0.12, -0.25, y), mid = 1.0 - top - bot;
    float light = (base + dot(vec3(top, mid, bot), rows) * 0.62) * 0.82;
    // 円筒の陰（正面から外れるほど暗い）
    float face = clamp(vN.z, 0.0, 1.0);
    vec3 col = c * tint * light * (0.25 + 0.75 * pow(face, 1.6));
    gl_FragColor = vec4(col, 1.0);
  }`;

export class Cabinet3D {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private t = 0;
  private reels: THREE.Mesh[] = [];
  private reelMats: THREE.ShaderMaterial[] = [];
  private reelCy = 0;
  private ledMat!: THREE.ShaderMaterial;
  private ledMode: LedMode = 'normal';
  private topLamp!: THREE.MeshStandardMaterial;
  private topColor = new THREE.Color('#ff6fd0');
  private lcdMesh!: THREE.Mesh;
  private lcdMat!: THREE.MeshBasicMaterial;
  private subTex!: THREE.CanvasTexture;
  private subImg: HTMLImageElement | null = null;
  private subTrophy: { color: string; label: string } | null = null;
  private credit!: THREE.CanvasTexture;
  private pay!: THREE.CanvasTexture;
  private stops: { g: THREE.Group; led: THREE.MeshBasicMaterial; cap: THREE.MeshPhysicalMaterial; press: number }[] = [];
  private bet!: { g: THREE.Group; led: THREE.MeshBasicMaterial; press: number };
  private push!: { g: THREE.Group; ring: THREE.Mesh; ringMat: THREE.MeshBasicMaterial; dome: THREE.MeshPhysicalMaterial; on: boolean; press: number };
  private lever!: { arm: THREE.Group; knob: THREE.MeshPhysicalMaterial; ang: number; vel: number };
  private flash: ReelFlash = 'none';
  private flashT = 0;
  private hitables: THREE.Object3D[] = [];
  private ray = new THREE.Raycaster();
  /** 液晶の画面上の位置（DOM の文字を重ねるため） */
  lcdRect = { x: 0, y: 0, w: 0, h: 0 };
  onHit: (h: Hit) => void = () => {};

  constructor(private w: number, private h: number, private symImgs: Record<Sym, HTMLImageElement>, panelUrl: string) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    this.renderer.setSize(w, h);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.canvas = this.renderer.domElement;
    this.canvas.className = 'cab-gl';
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.background = new THREE.Color('#15101e');
    this.scene.environmentIntensity = 0.32;
    this.camera = new THREE.PerspectiveCamera(26, w / h, 1, 200);
    this.camera.position.set(0, -0.8, 44);
    this.camera.lookAt(0, -0.4, 0);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.35));
    const key = new THREE.DirectionalLight(0xffffff, 1.2);
    key.position.set(-8, 14, 20);
    this.scene.add(key);
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(w / 2, h / 2), 0.42, 0.35, 0.93));
    this.composer.addPass(new OutputPass());
    this.build(panelUrl);
    this.measureLcd();
    this.canvas.addEventListener('pointerdown', (e) => this.pick(e));
  }

  // ---------- 組み立て ----------
  private build(panelUrl: string) {
    const S = this.scene;
    const body = new THREE.MeshPhysicalMaterial({ color: 0x0c0c12, metalness: 0.2, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.15 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xb8bcc8, metalness: 1, roughness: 0.28 });
    const darkChrome = new THREE.MeshStandardMaterial({ color: 0x6a6d78, metalness: 1, roughness: 0.3 });
    const black = new THREE.MeshStandardMaterial({ color: 0x050507, roughness: 0.6 });
    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, r = 0.12) => {
      const o = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), m);
      o.position.set(x, y, z);
      S.add(o);
      return o;
    };
    // 本体（全体）と、少し前に出たパーツ
    box(10.6, 18.6, 2, body, 0, 0, -1.2, 0.5);
    box(9.9, 1.5, 1, body, 0, 8.55, -0.2, 0.4); // 上のかざり
    // 上: スピーカー（丸い網）と、まん中のランプ
    const grill = canvasTex(128, 128, (g) => {
      g.fillStyle = '#111';
      g.fillRect(0, 0, 128, 128);
      g.fillStyle = '#000';
      for (let y = 4; y < 128; y += 8) for (let x = (y / 8) % 2 ? 8 : 4; x < 128; x += 8) { g.beginPath(); g.arc(x, y, 2.4, 0, Math.PI * 2); g.fill(); }
    });
    for (const sx of [-3.9, 3.9]) {
      const sp = new THREE.Mesh(new THREE.CircleGeometry(0.62, 40), new THREE.MeshStandardMaterial({ map: grill, roughness: 0.8 }));
      sp.position.set(sx, 8.55, 0.32);
      S.add(sp);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.06, 12, 48), darkChrome);
      ring.position.set(sx, 8.55, 0.32);
      S.add(ring);
    }
    this.topLamp = new THREE.MeshStandardMaterial({ color: 0x220011, emissive: this.topColor.clone(), emissiveIntensity: 1.6, roughness: 0.2 });
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.75, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), this.topLamp);
    lamp.rotation.x = Math.PI / 2;
    lamp.scale.set(2.2, 1, 0.55);
    lamp.position.set(0, 8.6, 0.25);
    S.add(lamp);
    // 液晶（ふちは黒、まわりに細い銀）
    box(9.2, 7.1, 0.5, black, 0, 4.4, -0.15, 0.25);
    const lw = 8.6;
    const lh = lw * 0.75;
    // 液晶は少し暗めに（白い光の演出で、台の光のにじみと重なって画面全体が白くならないように）
    this.lcdMat = new THREE.MeshBasicMaterial({ color: 0xdedede, toneMapped: false });
    this.lcdMesh = new THREE.Mesh(new THREE.PlaneGeometry(lw, lh), this.lcdMat);
    this.lcdMesh.position.set(0, 4.4, 0.12);
    S.add(this.lcdMesh);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(lw, lh), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.06, roughness: 0.05, metalness: 0, clearcoat: 1 }));
    glass.position.set(0, 4.4, 0.16);
    S.add(glass);
    // リール部: 黒いパネル、銀の枠、リール3本
    // リール部: 窓のまわりを囲む黒いパネル（まん中は穴。奥にリールが見える）
    {
      const cy = -0.6, ww = REEL_W * 3 + 0.3, wh = 2.45;
      box(9.9, (4.2 - wh) / 2 + 0.1, 0.8, body, 0, cy + wh / 2 + (4.2 - wh) / 4, -0.35, 0.2);
      box(9.9, (4.2 - wh) / 2 + 0.1, 0.8, body, 0, cy - wh / 2 - (4.2 - wh) / 4, -0.35, 0.2);
      box((9.9 - ww) / 2, wh, 0.8, body, -(ww / 2 + (9.9 - ww) / 4), cy, -0.35, 0.2);
      box((9.9 - ww) / 2, wh, 0.8, body, ww / 2 + (9.9 - ww) / 4, cy, -0.35, 0.2);
    }
    this.reelCy = -0.6;
    const winW = REEL_W * 3 + 0.3;
    const winH = 2.45;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    back.position.set(0, this.reelCy, -3.2);
    S.add(back);
    const strip = this.reelStrip();
    for (let r = 0; r < 3; r++) {
      const mat = new THREE.ShaderMaterial({
        uniforms: { map: { value: strip }, blur: { value: 0 }, rows: { value: new THREE.Vector3(1, 1, 1) }, base: { value: 0.35 }, cy: { value: this.reelCy }, tint: { value: new THREE.Color(1, 1, 1) } },
        vertexShader: reelVS, fragmentShader: reelFS,
      });
      const m = new THREE.Mesh(new THREE.CylinderGeometry(REEL_R, REEL_R, REEL_W - 0.06, 84, 1, true), mat);
      m.rotation.z = Math.PI / 2;
      m.position.set((r - 1) * REEL_W, this.reelCy, -REEL_R + 0.25);
      S.add(m);
      this.reels.push(m);
      this.reelMats.push(mat);
    }
    // リール窓の枠（銀）と、窓のガラスの反射
    const fr = (w: number, h: number, x: number, y: number) => box(w, h, 0.25, chrome, x, y, 0.22, 0.08);
    fr(winW + 0.3, 0.16, 0, this.reelCy + winH / 2 + 0.05);
    fr(winW + 0.3, 0.16, 0, this.reelCy - winH / 2 - 0.05);
    fr(0.16, winH + 0.2, -winW / 2 - 0.08, this.reelCy);
    fr(0.16, winH + 0.2, winW / 2 + 0.08, this.reelCy);
    for (const x of [-REEL_W / 2, REEL_W / 2]) box(0.07, winH, 0.15, darkChrome, x, this.reelCy, -0.05, 0.03);
    const shine = new THREE.Mesh(new THREE.PlaneGeometry(winW, winH), new THREE.MeshBasicMaterial({
      map: canvasTex(64, 256, (g) => { const lg = g.createLinearGradient(0, 0, 64, 256); lg.addColorStop(0, 'rgba(255,255,255,0.18)'); lg.addColorStop(0.35, 'rgba(255,255,255,0.02)'); lg.addColorStop(0.6, 'rgba(255,255,255,0)'); lg.addColorStop(1, 'rgba(255,255,255,0.06)'); g.fillStyle = lg; g.fillRect(0, 0, 64, 256); }),
      transparent: true, depthWrite: false,
    }));
    shine.position.set(0, this.reelCy, 0.32);
    S.add(shine);
    // 中段のライン（赤い細い線）
    const line = new THREE.Mesh(new THREE.PlaneGeometry(winW, 0.03), new THREE.MeshBasicMaterial({ color: 0xff3050, transparent: true, opacity: 0.6 }));
    line.position.set(0, this.reelCy, 0.31);
    S.add(line);
    // 左のサブ液晶、右の飾り
    box(1.05, 3.1, 0.4, black, -4.45, this.reelCy, 0.0, 0.18);
    this.subTex = canvasTex(160, 360, () => {});
    const sub = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 2.6), new THREE.MeshBasicMaterial({ map: this.subTex, toneMapped: false }));
    sub.position.set(-4.45, this.reelCy, 0.22);
    S.add(sub);
    box(0.8, 3.1, 0.4, black, 4.5, this.reelCy, 0.0, 0.18);
    const deco = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 2.8), new THREE.MeshBasicMaterial({
      map: canvasTex(64, 256, (g) => {
        const lg = g.createLinearGradient(0, 0, 0, 256);
        lg.addColorStop(0, '#2a0626'); lg.addColorStop(0.5, '#5a0f4a'); lg.addColorStop(1, '#2a0626');
        g.fillStyle = lg; g.fillRect(0, 0, 64, 256);
        for (let i = 0; i < 9; i++) { g.fillStyle = '#ff9ae0'; g.beginPath(); g.arc(32, 16 + i * 28, 7, 0, Math.PI * 2); g.fill(); }
      }), toneMapped: false,
    }));
    deco.position.set(4.5, this.reelCy, 0.22);
    S.add(deco);
    // 7セグ（クレジット・払い出し）
    const seg = (x: number) => {
      const t = canvasTex(192, 64, (g) => draw7seg(g, '   0', 192, 64));
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.4), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
      m.position.set(x, -2.6, 0.16);
      S.add(m);
      return t;
    };
    box(9.6, 0.62, 0.5, black, 0, -2.6, -0.1, 0.12);
    this.credit = seg(-3.3);
    this.pay = seg(3.3);
    // ボタンの段（手前に張り出した台）
    box(10.2, 1.9, 2.4, body, 0, -3.85, 0.25, 0.35);
    box(10.0, 0.1, 2.2, darkChrome, 0, -2.95, 0.3, 0.04);
    // ストップボタン（銀の輪＋中の LED＋透ける赤いふた）
    for (let r = 0; r < 3; r++) {
      const g = new THREE.Group();
      g.position.set((r - 1) * 1.55, -3.75, 1.48);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.11, 16, 48), chrome);
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.2, 40), black);
      cup.rotation.x = Math.PI / 2;
      cup.position.z = -0.08;
      const led = new THREE.MeshBasicMaterial({ color: 0x220000, toneMapped: false });
      const ledM = new THREE.Mesh(new THREE.CircleGeometry(0.4, 40), led);
      ledM.position.z = 0.03;
      const cap = new THREE.MeshPhysicalMaterial({ color: 0xff3048, transmission: 0.75, thickness: 0.4, roughness: 0.22, ior: 1.45, clearcoat: 1, transparent: true });
      const capM = new THREE.Mesh(new THREE.SphereGeometry(0.44, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), cap);
      capM.rotation.x = Math.PI / 2;
      capM.scale.set(1, 0.42, 1);
      capM.position.z = 0.04;
      g.add(ring, cup, ledM, capM);
      g.userData.hit = { kind: 'stop', r } satisfies Hit;
      S.add(g);
      this.hitables.push(g);
      this.stops.push({ g, led, cap, press: 0 });
    }
    // MAX BET（右上、四角い透けるボタン）
    {
      const g = new THREE.Group();
      g.position.set(3.85, -3.2, 1.3);
      const base = new THREE.Mesh(new RoundedBoxGeometry(1.1, 0.55, 0.3, 3, 0.08), darkChrome);
      const led = new THREE.MeshBasicMaterial({
        map: canvasTex(128, 64, (c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 128, 64); c.fillStyle = '#7a2a00'; c.font = '800 24px sans-serif'; c.textAlign = 'center'; c.fillText('MAX BET', 64, 42); }),
        color: 0x553311, toneMapped: false,
      });
      const top = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.38), led);
      top.position.z = 0.16;
      g.add(base, top);
      g.userData.hit = { kind: 'bet' } satisfies Hit;
      S.add(g);
      this.hitables.push(g);
      this.bet = { g, led, press: 0 };
    }
    // PUSH ボタン（まん中の手前。透けるドームの中で、虹色のリングが回る）
    {
      const g = new THREE.Group();
      g.position.set(0, -4.55, 1.6);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.1, 16, 48), chrome);
      const ringMat = new THREE.MeshBasicMaterial({ color: 0x222222, toneMapped: false });
      const inner = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.06, 12, 48), ringMat);
      inner.position.z = 0.05;
      const dome = new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 0.85, thickness: 0.5, roughness: 0.12, ior: 1.5, clearcoat: 1, transparent: true });
      const domeM = new THREE.Mesh(new THREE.SphereGeometry(0.56, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), dome);
      domeM.rotation.x = Math.PI / 2;
      domeM.scale.set(1, 0.55, 1);
      g.add(ring, inner, domeM);
      g.scale.setScalar(0.9);
      g.userData.hit = { kind: 'push' } satisfies Hit;
      S.add(g);
      this.hitables.push(g);
      this.push = { g, ring: inner, ringMat, dome, on: false, press: 0 };
    }
    // レバー（左。台座から手前へ短く出た棒と玉。正面からは、ほぼ玉だけが見える）
    {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.25, 32), chrome);
      base.rotation.x = Math.PI / 2;
      base.position.set(-4.0, -3.55, 1.45);
      S.add(base);
      const arm = new THREE.Group();
      arm.position.set(-4.0, -3.55, 1.55);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.7, 16), chrome);
      rod.rotation.x = Math.PI / 2;
      rod.position.z = 0.35;
      const knob = new THREE.MeshPhysicalMaterial({ color: 0x1a1a22, roughness: 0.15, clearcoat: 1, metalness: 0.1 });
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.34, 32, 20), knob);
      ball.position.z = 0.78;
      arm.add(rod, ball);
      arm.rotation.x = 0.35;
      arm.userData.hit = { kind: 'lever' } satisfies Hit;
      S.add(arm);
      this.hitables.push(arm);
      this.lever = { arm, knob, ang: 0, vel: 0 };
    }
    // 腰パネル（絵＋光るふち）
    box(10.0, 3.3, 0.6, body, 0, -6.5, -0.2, 0.3);
    const panelTex = new THREE.TextureLoader().load(panelUrl, (t) => { t.colorSpace = THREE.SRGBColorSpace; });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(9.0, 2.75), new THREE.MeshStandardMaterial({ map: panelTex, emissive: 0xffffff, emissiveMap: panelTex, emissiveIntensity: 0.32, roughness: 0.25 }));
    panelTex.repeat.set(1, 2.75 / 9.0 * 3);
    panelTex.offset.set(0, (1 - panelTex.repeat.y) * 0.75);
    panel.position.set(0, -6.5, 0.12);
    S.add(panel);
    // 下: スピーカーの網と受け皿
    for (const sx of [-3.3, 3.3]) {
      const g = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.8), new THREE.MeshStandardMaterial({ map: grill, roughness: 0.8 }));
      g.position.set(sx, -8.55, 0.12);
      S.add(g);
    }
    box(10.6, 1.2, 1.2, body, 0, -8.6, -0.3, 0.3);
    box(4.2, 0.5, 1.6, darkChrome, 0, -8.7, 0.4, 0.2);
    // ふちの LED（左右と上をなぞる管）。色が流れる
    this.ledMat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, mode: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform float time; uniform float mode; varying vec2 vUv;
        vec3 hue(float h){ return clamp(abs(mod(h*6.0+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.); }
        void main(){ float u = vUv.x; vec3 c;
          if (mode < 0.5) c = mix(vec3(1.0,0.3,0.85), vec3(0.6,0.3,1.0), 0.5 + 0.5 * sin(u * 18.0 - time * 2.5));
          else if (mode < 1.5) c = mix(vec3(1.0,0.15,0.05), vec3(1.0,0.75,0.1), 0.5 + 0.5 * sin(u * 40.0 - time * 12.0));
          else if (mode < 2.5) c = hue(fract(u * 3.0 - time * 0.6));
          else c = vec3(0.05);
          gl_FragColor = vec4(c * 1.35, 1.0); }`,
      toneMapped: false,
    });
    const tube = (pts: [number, number][]) => {
      const curve = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0.35)));
      const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 120, 0.05, 8, false), this.ledMat);
      S.add(m);
    };
    tube([[-5.05, -5.0], [-5.1, -1], [-5.0, 3], [-4.8, 7.4], [-4.2, 8.2], [-2.2, 9.2], [0, 9.35], [2.2, 9.2], [4.2, 8.2], [4.8, 7.4], [5.0, 3], [5.1, -1], [5.05, -5.0]]);
    tube([[-4.95, -5.05], [-4.95, -7.95], [4.95, -7.95], [4.95, -5.05], [-4.95, -5.05]]);
  }

  /** リールシート: 21コマを縦に並べた絵。白いフィルムの上に絵柄 */
  private reelStrip() {
    const cw = 160;
    const ch = 140;
    return canvasTex(cw, ch * N, (g) => {
      g.fillStyle = '#fbf6ea';
      g.fillRect(0, 0, cw, ch * N);
      for (let i = 0; i < N; i++) {
        // シートの上から下へ: 番号の大きい順（リールが下へ回るので、中段の上に次の番号が来る）
        const y = (N - 1 - i) * ch;
        g.strokeStyle = 'rgba(120,90,60,0.12)';
        g.strokeRect(0, y, cw, ch);
        void y;
      }
    });
  }

  /** リールシートに、絵柄を描きこむ（絵が読み込めてから） */
  paintStrip(reels: Sym[][]) {
    reels.forEach((list, r) => {
      const cw = 160;
      const ch = 140;
      const tex = canvasTex(cw, ch * N, (g) => {
        g.fillStyle = '#fbf6ea';
        g.fillRect(0, 0, cw, ch * N);
        for (let i = 0; i < N; i++) {
          const y = (N - 1 - i) * ch;
          const im = this.symImgs[list[i]!];
          if (im?.complete && im.naturalWidth) {
            const s = ch * 0.84;
            const ar = im.naturalWidth / im.naturalHeight;
            const w = ar > 1 ? s : s * ar;
            const h = ar > 1 ? s / ar : s;
            g.drawImage(im, (cw - w) / 2, y + (ch - h) / 2, w, h);
          }
        }
      });
      tex.wrapT = THREE.RepeatWrapping;
      this.reelMats[r]!.uniforms.map!.value = tex;
    });
  }

  /** 液晶に貼る絵（Lcd3D の出力） */
  setLcdTexture(t: THREE.Texture) {
    if (this.lcdMat.map !== t) { this.lcdMat.map = t; this.lcdMat.needsUpdate = true; }
  }

  private measureLcd() {
    const g = this.lcdMesh.geometry as THREE.PlaneGeometry;
    const { width, height } = g.parameters;
    const p = this.lcdMesh.position;
    const a = new THREE.Vector3(p.x - width / 2, p.y + height / 2, p.z).project(this.camera);
    const b = new THREE.Vector3(p.x + width / 2, p.y - height / 2, p.z).project(this.camera);
    const x0 = (a.x + 1) / 2 * this.w;
    const y0 = (1 - a.y) / 2 * this.h;
    const x1 = (b.x + 1) / 2 * this.w;
    const y1 = (1 - b.y) / 2 * this.h;
    this.lcdRect = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  private pick(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    const v = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(v, this.camera);
    const hit = this.ray.intersectObjects(this.hitables, true)[0];
    let o: THREE.Object3D | null = hit?.object ?? null;
    while (o && !o.userData.hit) o = o.parent;
    if (o) this.onHit(o.userData.hit as Hit);
  }

  // ---------- 外から動かす ----------
  /** リールの位置（中段の番号、小数）と回る速さ（ぶれ） */
  setReel(r: number, pos: number, blur: number) {
    const m = this.reels[r]!;
    // 番号 pos が正面に来る角度（シートの i 番目のまん中は、周の (i+0.5)/N の所）
    m.rotation.x = pos * CELL_A + CELL_A / 2;
    this.reelMats[r]!.uniforms.blur!.value = blur;
  }
  setLed(mode: LedMode) { this.ledMode = mode; }
  setTopLamp(color: THREE.ColorRepresentation) { this.topColor.set(color); }
  setReelFlash(f: ReelFlash, ms = 1500) { this.flash = f; this.flashT = ms / 1000; }
  setCredit(n: number) { this.seg(this.credit, n); }
  setPay(n: number) { this.seg(this.pay, n); }
  private seg(t: THREE.CanvasTexture, n: number) {
    const c = t.image as HTMLCanvasElement;
    draw7seg(c.getContext('2d')!, String(Math.max(0, Math.min(9999, Math.floor(n)))).padStart(4, ' '), c.width, c.height);
    t.needsUpdate = true;
  }
  /** ボタンのランプ */
  setLamps(o: { stops: boolean[]; bet: boolean; push: boolean; lever: boolean }) {
    this.stops.forEach((s, i) => { s.led.color.set(o.stops[i] ? '#ff5a3a' : '#1a0404'); s.cap.emissive.set(o.stops[i] ? '#ff2a10' : '#000000'); s.cap.emissiveIntensity = o.stops[i] ? 0.6 : 0; });
    this.bet.led.color.set(o.bet ? '#ffb04a' : '#3a2410');
    this.push.on = o.push;
    this.lever.knob.emissive.set(o.lever ? '#30203a' : '#000000');
  }
  pressStop(r: number) { const s = this.stops[r]; if (s) s.press = 1; }
  pressBet() { this.bet.press = 1; }
  pressPush() { this.push.press = 1; }
  pullLever() { this.lever.vel = 11; }
  /** サブ液晶: ちびキャラ、または終了画面のトロフィー */
  setSub(img: HTMLImageElement | null, trophy: { color: string; label: string } | null = null) {
    this.subImg = img;
    this.subTrophy = trophy;
  }

  // ---------- 毎フレーム ----------
  render(dt: number) {
    this.t += dt;
    const t = this.t;
    (this.ledMat.uniforms.time!.value as number) = t;
    this.ledMat.uniforms.time!.value = t;
    this.ledMat.uniforms.mode!.value = { normal: 0, hot: 1, rainbow: 2, off: 3 }[this.ledMode];
    // 上のランプ: ゆっくり明るさがゆれる
    this.topLamp.emissive.copy(this.topColor).multiplyScalar(0.75 + Math.sin(t * 3) * 0.2);
    // リールの後ろの照明（リールフラッシュ）
    this.flashT = Math.max(0, this.flashT - dt);
    const f = this.flashT > 0 ? this.flash : 'none';
    for (let r = 0; r < 3; r++) {
      const u = this.reelMats[r]!.uniforms;
      let rows = new THREE.Vector3(1, 1, 1);
      let base = 0.38;
      let tint = new THREE.Color(1, 1, 1);
      if (f === 'all') { const k = Math.abs(Math.sin(t * 14)); rows = new THREE.Vector3(k, k, k).multiplyScalar(1.6); }
      else if (f === 'blink') { const k = Math.sin(t * 22 + r) > 0 ? 1.8 : 0.1; rows = new THREE.Vector3(k, k, k); base = 0.2; }
      else if (f === 'center') { rows = new THREE.Vector3(0.1, 2, 0.1); base = 0.15; }
      else if (f === 'rainbow') { tint = new THREE.Color().setHSL((t * 0.8 + r * 0.33) % 1, 0.9, 0.6); rows = new THREE.Vector3(1.4, 1.4, 1.4); }
      u.rows!.value = rows;
      u.base!.value = base;
      u.tint!.value = tint;
    }
    // ボタンの押しこみ
    for (const s of this.stops) { s.press = Math.max(0, s.press - dt * 6); s.g.position.z = 1.48 - Math.sin(s.press * Math.PI) * 0.12; }
    this.bet.press = Math.max(0, this.bet.press - dt * 6);
    this.bet.g.position.z = 1.3 - Math.sin(this.bet.press * Math.PI) * 0.1;
    this.push.press = Math.max(0, this.push.press - dt * 5);
    this.push.g.position.z = 1.6 - Math.sin(this.push.press * Math.PI) * 0.18;
    // PUSH: 合図のときは虹色のリングが回って明るく
    if (this.push.on) {
      this.push.ringMat.color.setHSL((t * 0.9) % 1, 1, 0.6);
      this.push.ring.rotation.z = t * 4;
      this.push.dome.emissive.setHSL((t * 0.9) % 1, 1, 0.35);
      this.push.dome.emissiveIntensity = 0.8;
    } else {
      this.push.ringMat.color.set('#2a2a30');
      this.push.dome.emissiveIntensity = 0;
    }
    // レバー: バネで戻る
    const L = this.lever;
    L.vel += (-150 * L.ang - 10 * L.vel) * dt;
    L.ang = Math.max(-0.1, Math.min(0.7, L.ang + L.vel * dt));
    L.arm.rotation.x = 0.35 + L.ang;
    // サブ液晶
    this.drawSub(t);
    this.composer.render();
  }

  private subLast = -1;
  private drawSub(t: number) {
    const k = Math.floor(t * 12);
    if (k === this.subLast) return;
    this.subLast = k;
    const c = this.subTex.image as HTMLCanvasElement;
    const g = c.getContext('2d')!;
    const W = c.width;
    const H = c.height;
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#2a0a3a');
    bg.addColorStop(1, '#0a0418');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    // 星のきらめき
    for (let i = 0; i < 14; i++) {
      const a = (Math.sin(t * 2 + i * 1.7) + 1) / 2;
      g.fillStyle = `rgba(255,220,255,${a * 0.8})`;
      g.fillRect((i * 37) % W, (i * 71 + 20) % H, 2, 2);
    }
    if (this.subTrophy) {
      const tr = this.subTrophy;
      g.save();
      g.translate(W / 2, H * 0.45);
      g.scale(1 + Math.sin(t * 4) * 0.04, 1 + Math.sin(t * 4) * 0.04);
      if (this.trophyImg?.complete && this.trophyImg.naturalWidth) {
        g.filter = tr.color === 'rainbow' ? `hue-rotate(${(t * 200) % 360}deg) saturate(2)` : tr.color === 'silver' ? 'grayscale(1) brightness(1.3)' : tr.color === 'bronze' ? 'sepia(1) hue-rotate(-20deg) brightness(0.8)' : tr.color === 'kirin' ? 'sepia(0.6) contrast(1.3)' : 'none';
        g.drawImage(this.trophyImg, -70, -80, 140, 140);
        g.filter = 'none';
      }
      g.restore();
      g.fillStyle = '#fff';
      g.font = '800 20px sans-serif';
      g.textAlign = 'center';
      g.fillText(tr.label, W / 2, H - 30);
    } else if (this.subImg?.complete && this.subImg.naturalWidth) {
      const bob = Math.sin(t * 3) * 6;
      const s = W * 0.95;
      g.drawImage(this.subImg, (W - s) / 2, H - s * 1.05 + bob, s, s);
    }
    this.subTex.needsUpdate = true;
  }
  trophyImg: HTMLImageElement | null = null;
}
