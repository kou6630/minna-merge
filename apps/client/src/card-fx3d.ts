// カードパックの特別演出（3D）。必要になったときだけ読み込む（ふだんの読み込みを重くしないように）。
// ・和の庭（★5 確定）: 画面がフリーズしたように真っ暗 → 夕暮れの日本庭園 → 習字の縦書き → カードが登場
// ・花火（★4 以上が2枚以上）: カメラが上を向く → 花火が打ち上がる → ズーム → カードがはじけて登場
// ・灯り（★5）: 雪の夜、明かりの消えた商店街に、手前から奥へ順に明かりがともる → まん中に「あなたとコンビニ ファミリーマート」 → カード
// ・天の川（★5）: 流星群 → その中を突きぬけて宇宙へ → ふり返ると地球 → 朝日の中からカード
// ・福引（★4 以上が2枚以上）: ガラガラが回る → 金の玉 → 鐘が鳴る → くす玉が割れてカード
// ・桜吹雪（★4 以上が2枚以上）: 桜並木 → 花びらがうずになって巻き上がる → はじけてカード
// どれも three.js で、光のにじみ（ブルーム）をかける。タップで早送り
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const V = '20261202';
const url = (p: string) => new URL(`${p}?v=${V}`, document.baseURI).href;
/** 横長の画面（パソコン）では、横長の背景を使う */
const wideScreen = () => innerWidth > innerHeight;
const gardenBg = () => (wideScreen() ? 'assets/fx/garden-wide.webp' : 'assets/fx/garden.webp');
const townBg = () => (wideScreen() ? 'assets/fx/town-wide.webp' : 'assets/fx/town.webp');
export const POEM = ['成せばなり', '成さねばならぬ何事も', '成らぬは人の', '成さぬなりけり'];
const FONT = 'Yuji Boku';

// ---------- 読み込み ----------
const texCache = new Map<string, Promise<THREE.Texture>>();
function loadTex(path: string): Promise<THREE.Texture> {
  let p = texCache.get(path);
  if (!p) {
    p = new THREE.TextureLoader().loadAsync(url(path)).then((t) => { t.colorSpace = THREE.SRGBColorSpace; return t; });
    texCache.set(path, p);
  }
  return p;
}
let fontP: Promise<void> | null = null;
/** 習字の文字（筆の字体）。使う文字だけを読み込む。読めなくても、明朝で続ける */
function loadFont(): Promise<void> {
  if (!fontP) {
    fontP = (async () => {
      const chars = [...new Set(POEM.join(''))].join('');
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = `https://fonts.googleapis.com/css2?family=${FONT.replace(/ /g, '+')}&text=${encodeURIComponent(chars)}&display=block`;
      document.head.append(link);
      await new Promise((r) => { link.onload = r; link.onerror = r; setTimeout(r, 2500); });
      await Promise.race([document.fonts.load(`100px "${FONT}"`, chars), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
    })();
  }
  return fontP;
}
export type FxKind = 'garden' | 'akari' | 'stars' | 'fireworks' | 'fukubiki' | 'sakura';
const sceneBg = (k: string) => (wideScreen() ? `assets/fx/${k}-wide.webp` : `assets/fx/${k}.webp`);
const FILES: Record<FxKind, () => string[]> = {
  garden: () => [gardenBg(), 'assets/fx/lantern.png', 'assets/fx/maple.png', 'assets/fx/leaf.png'],
  fireworks: () => [townBg()],
  akari: () => [sceneBg('akari')],
  stars: () => [sceneBg('stars'), 'assets/fx/earth.png'],
  fukubiki: () => [sceneBg('fukubiki'), 'assets/fx/bell.png'],
  sakura: () => [sceneBg('sakura'), 'assets/fx/branch.png'],
};
/** 灯りの文字（あたたかい丸い字）。使う文字だけを読み込む。読めなくても、ほかの丸い字で続ける */
export const AKARI_TEXT = ['あなたとコンビニ', 'ファミリーマート'];
const AKARI_FONT = 'M PLUS Rounded 1c';
let akariFontP: Promise<void> | null = null;
function loadAkariFont(): Promise<void> {
  if (!akariFontP) {
    akariFontP = (async () => {
      const chars = [...new Set(AKARI_TEXT.join(''))].join('');
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = `https://fonts.googleapis.com/css2?family=${AKARI_FONT.replace(/ /g, '+')}:wght@800&text=${encodeURIComponent(chars)}&display=block`;
      document.head.append(link);
      await new Promise((r) => { link.onload = r; link.onerror = r; setTimeout(r, 2500); });
      await Promise.race([document.fonts.load(`800 100px "${AKARI_FONT}"`, chars), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
    })();
  }
  return akariFontP;
}
/** 演出の前に読み込んでおく（パックをタップする前に呼ぶ） */
export function prepare(kind: FxKind) {
  if (kind === 'garden') void loadFont();
  if (kind === 'akari') void loadAkariFont();
  for (const p of [...FILES[kind](), 'assets/ui/cardback.png']) void loadTex(p);
}
/** 演出を1つ流す（★5 の3つは黒い幕から、★4 の3つは白い幕から始まる） */
export function play(kind: FxKind, host: HTMLElement, faces: HTMLCanvasElement[], fade: HTMLElement, shells: number): Promise<void> {
  switch (kind) {
    case 'garden': return playGarden(host, faces, fade);
    case 'akari': return playAkari(host, faces, fade);
    case 'stars': return playStars(host, faces, fade);
    case 'fireworks': return playFireworks(host, faces, fade, shells);
    case 'fukubiki': return playFukubiki(host, faces, fade);
    case 'sakura': return playSakura(host, faces, fade);
  }
}

// ---------- 小さな道具 ----------
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const easeOut = (x: number) => 1 - (1 - clamp01(x)) ** 3;
const easeInOut = (x: number) => { const t = clamp01(x); return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2; };
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const softDot = () => canvasTex(64, 64, (g) => {
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.25, 'rgba(255,255,255,0.8)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
});

/** 光のつぶ（たくさんを1回で描く）。位置・速さ・色・寿命を CPU で動かす */
class Particles {
  readonly points: THREE.Points;
  private n = 0;
  private pos: Float32Array;
  private vel: Float32Array;
  private col: Float32Array;
  private base: Float32Array;
  private life: Float32Array;
  private age: Float32Array;
  private size: Float32Array;
  private drag: Float32Array;
  private twinkle: Float32Array;
  private geo = new THREE.BufferGeometry();
  gravity = -2.4;
  constructor(private max: number, tex: THREE.Texture) {
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.base = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.age = new Float32Array(max);
    this.size = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.twinkle = new Float32Array(max);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, scale: { value: 300 }, alpha: { value: 1 } },
      vertexShader: `uniform float scale; attribute float size; varying vec3 vC; void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; uniform float alpha; varying vec3 vC; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC * t.a * alpha, t.a * alpha); }`,
      vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
  }
  setScale(px: number) { (this.points.material as THREE.ShaderMaterial).uniforms.scale!.value = px; }
  setAlpha(a: number) { (this.points.material as THREE.ShaderMaterial).uniforms.alpha!.value = a; }
  /** age: 最初から少し時間がたった状態にする（寿命の長い星を、はじめから光らせる） */
  add(p: THREE.Vector3, v: THREE.Vector3, c: THREE.Color, life: number, size: number, drag = 0.6, twinkle = 0, age = 0) {
    let i = this.n < this.max ? this.n++ : Math.floor(Math.random() * this.max);
    if (i < 0) i = 0;
    this.pos.set([p.x, p.y, p.z], i * 3);
    this.vel.set([v.x, v.y, v.z], i * 3);
    this.base.set([c.r, c.g, c.b], i * 3);
    this.life[i] = life;
    this.age[i] = age;
    this.size[i] = size;
    this.drag[i] = drag;
    this.twinkle[i] = twinkle;
  }
  update(dt: number) {
    let w = 0;
    for (let i = 0; i < this.n; i++) {
      const a = (this.age[i]! += dt);
      if (a >= this.life[i]!) continue;
      // 生きているものだけを前につめる
      if (w !== i) {
        for (let k = 0; k < 3; k++) {
          this.pos[w * 3 + k] = this.pos[i * 3 + k]!;
          this.vel[w * 3 + k] = this.vel[i * 3 + k]!;
          this.base[w * 3 + k] = this.base[i * 3 + k]!;
        }
        this.life[w] = this.life[i]!;
        this.age[w] = a;
        this.size[w] = this.size[i]!;
        this.drag[w] = this.drag[i]!;
        this.twinkle[w] = this.twinkle[i]!;
      }
      const d = Math.exp(-this.drag[w]! * dt);
      this.vel[w * 3]! *= d;
      this.vel[w * 3 + 1] = this.vel[w * 3 + 1]! * d + this.gravity * dt;
      this.vel[w * 3 + 2]! *= d;
      for (let k = 0; k < 3; k++) this.pos[w * 3 + k]! += this.vel[w * 3 + k]! * dt;
      const k = a / this.life[w]!;
      let f = k < 0.08 ? k / 0.08 : (1 - k) ** 1.6;
      if (this.twinkle[w]) f *= 0.4 + 0.6 * Math.abs(Math.sin(a * this.twinkle[w]!));
      for (let c = 0; c < 3; c++) this.col[w * 3 + c] = this.base[w * 3 + c]! * f;
      w++;
    }
    this.n = w;
    this.geo.setDrawRange(0, this.n);
    for (const k of ['position', 'color', 'size'] as const) this.geo.getAttribute(k).needsUpdate = true;
  }
}

/** カードの板（表と裏）。表には、光の帯が横切るシェーダー */
function cardMesh(face: THREE.Texture, back: THREE.Texture, h: number) {
  const w = h * (5 / 7);
  const g = new THREE.Group();
  const geo = new THREE.PlaneGeometry(w, h);
  const frontMat = new THREE.ShaderMaterial({
    uniforms: { map: { value: face }, shine: { value: -1 }, glow: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform sampler2D map; uniform float shine; uniform float glow; varying vec2 vUv;
      void main(){ vec4 t = texture2D(map, vUv); float d = vUv.x + vUv.y * 0.6 - shine; float band = exp(-d*d*60.0);
      vec3 c = t.rgb * 0.9 + vec3(1.0,0.95,0.8) * band * 0.35 + vec3(1.0,0.9,0.6) * glow; gl_FragColor = vec4(c, t.a); }`,
    transparent: true,
  });
  const front = new THREE.Mesh(geo, frontMat);
  const backM = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: back, transparent: true }));
  backM.rotation.y = Math.PI;
  g.add(front, backM);
  return { g, frontMat };
}

// ---------- 舞台（共通） ----------
type Stage = {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  canvas: HTMLCanvasElement;
  speed: number;
  dispose(): void;
};

function makeStage(host: HTMLElement, bloom: [number, number, number]): Stage {
  const W = host.clientWidth || innerWidth;
  const H = host.clientHeight || innerHeight;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(W, H);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const canvas = renderer.domElement;
  canvas.className = 'pk-3d';
  host.append(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, W / H, 0.1, 200);
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  composer.addPass(new RenderPass(scene, camera));
  const bp = new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), ...bloom);
  composer.addPass(bp);
  composer.addPass(new OutputPass());
  const st: Stage = {
    renderer, scene, camera, composer, bloom: bp, canvas, speed: 1,
    dispose() {
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        for (const mt of mats) mt.dispose();
      });
      composer.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
  // タップで早送り
  canvas.addEventListener('pointerdown', () => { st.speed = 5; });
  return st;
}

/** 時間で進む台本。update(t) を毎フレーム呼び、t が end をこえたら終わり */
function run(st: Stage, end: number, update: (t: number, dt: number) => void): Promise<void> {
  return new Promise((resolve) => {
    let t = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000) * st.speed;
      last = now;
      t += dt;
      update(t, dt);
      st.composer.render();
      if (t < end) requestAnimationFrame(frame);
      else resolve();
    };
    requestAnimationFrame(frame);
  });
}

/** 距離 d での、画面の半分の高さと幅 */
function halfView(cam: THREE.PerspectiveCamera, d: number) {
  const h = d * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
  return { h, w: h * cam.aspect };
}

// ---------- ★5: 和の庭 ----------
export async function playGarden(host: HTMLElement, faces: HTMLCanvasElement[], fade: HTMLElement): Promise<void> {
  const [bgT, lanternT, mapleT, leafT, backT] = await Promise.all([
    loadTex(gardenBg()), loadTex('assets/fx/lantern.png'), loadTex('assets/fx/maple.png'), loadTex('assets/fx/leaf.png'), loadTex('assets/ui/cardback.png'),
  ]);
  await loadFont();
  const st = makeStage(host, [0.22, 0.4, 0.95]);
  const { scene, camera } = st;
  camera.position.set(0, 0.4, 11);
  const dot = softDot();

  // 背景（遠く）: 画面をおおう大きさにする
  const bgZ = -22;
  const hv = halfView(camera, camera.position.z - bgZ);
  // 絵の縦横の比を保ったまま、画面をおおう大きさにする
  const bgImg = bgT.image as HTMLImageElement;
  const ar = bgImg.width / bgImg.height;
  const bgW = Math.max(hv.w * 2 * 1.2, hv.h * 2 * 1.2 * ar);
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(bgW, bgW / ar), new THREE.MeshBasicMaterial({ map: bgT, toneMapped: false }));
  bg.position.set(0, 0, bgZ);
  scene.add(bg);

  // 近くの石灯籠ともみじの枝（奥行きで、カメラが動くとずれて見える）
  const near = (tex: THREE.Texture, size: number, d: number, fx: number, fy: number, rot = 0) => {
    const v = halfView(camera, d);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
    m.position.set(v.w * fx, v.h * fy, camera.position.z - d);
    m.rotation.z = rot;
    scene.add(m);
    return m;
  };
  const lantern = near(lanternT, 2.7, 9, -0.88, -0.86);
  // 横長の画面では、文字を右に書くので、もみじは左上に
  const maple = camera.aspect > 1 ? near(mapleT, 4.6, 6.5, -0.72, 0.85, 0.1) : near(mapleT, 4.2, 6.5, 0.82, 0.98, -0.25);
  (lantern.material as THREE.MeshBasicMaterial).color.setScalar(0.85);

  // 霧（やわらかい白いもや）
  const mists: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(18, 6), new THREE.MeshBasicMaterial({ map: dot, color: 0xfff1d6, transparent: true, opacity: 0.06, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.position.set(rand(-6, 6), rand(-5, -1), -14 + i * 4);
    scene.add(m);
    mists.push(m);
  }

  // 舞い散るもみじ
  const leafGeo = new THREE.PlaneGeometry(0.5, 0.5);
  const leafMat = new THREE.MeshBasicMaterial({ map: leafT, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
  const leaves = Array.from({ length: 46 }, () => {
    const m = new THREE.Mesh(leafGeo, leafMat);
    const s = rand(0.6, 1.4);
    m.scale.setScalar(s);
    m.position.set(rand(-7, 7), rand(-6, 9), rand(-12, 6));
    scene.add(m);
    return { m, vy: rand(0.5, 1.1), sw: rand(0.6, 1.6), ph: rand(0, 6), rx: rand(0.5, 2), ry: rand(0.5, 2) };
  });

  // 金色の光のつぶ
  const motes = new Particles(900, dot);
  motes.gravity = 0.05;
  motes.setScale(st.renderer.domElement.height * 0.6);
  scene.add(motes.points);
  const gold = new THREE.Color(1.0, 0.78, 0.35);

  // 習字（1文字ずつの板。右の列から書く）
  const textZ = -3.5;
  const textD = 6.5 - textZ;
  const tv = halfView(camera, textD + 1);
  // 夕日（画面のまん中より少し下）にかからないよう、上の方にまとめる
  // 横長の画面では、右側の明るい空に大きめに書く
  const wide = camera.aspect > 1;
  const cell = wide ? tv.h * 2 * 0.6 / 10.2 : Math.min(tv.h * 2 * 0.43 / 10.2, tv.w * 2 * 0.8 / 4);
  const topY = wide ? tv.h * 0.72 : tv.h * 0.8;
  const textX = wide ? tv.w * 0.5 : 0;
  const colGap = cell * 1.25;
  const offs = [0, 1.2, 0.45, 1.6];
  type Ch = { m: THREE.Mesh; at: number; x: number; y: number };
  const chars: Ch[] = [];
  let at = 1.9;
  POEM.forEach((line, ci) => {
    [...line].forEach((ch, k) => {
      const tex = canvasTex(160, 160, (g) => {
        g.font = `120px "${FONT}", "Yu Mincho", serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        // 明るい空の上でも、暗い池の上でも読めるように、白いにじみを下に敷く
        g.shadowColor = 'rgba(255,250,235,0.9)';
        g.shadowBlur = 14;
        g.fillStyle = '#080503';
        g.strokeStyle = '#080503';
        g.lineWidth = 3;
        g.lineJoin = 'round';
        g.fillText(ch, 80, 84);
        g.shadowBlur = 0;
        g.strokeText(ch, 80, 84);
        g.fillText(ch, 80, 84);
      });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(cell * 1.1, cell * 1.1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
      const x = textX + (1.5 - ci) * colGap;
      const y = topY - (offs[ci]! + k + 0.5) * cell;
      m.position.set(x, y, textZ);
      scene.add(m);
      chars.push({ m, at, x, y });
      at += 0.1;
    });
    at += 0.28;
  });
  const textEnd = at + 0.7;

  // 光の柱・光の輪・カード
  const pillar = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 22), new THREE.MeshBasicMaterial({
    map: canvasTex(64, 256, (g) => {
      const lg = g.createLinearGradient(0, 0, 64, 0);
      lg.addColorStop(0, 'rgba(255,220,140,0)');
      lg.addColorStop(0.5, 'rgba(255,248,225,1)');
      lg.addColorStop(1, 'rgba(255,220,140,0)');
      g.fillStyle = lg;
      g.fillRect(0, 0, 64, 256);
    }), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  pillar.position.set(0, 0, 1);
  scene.add(pillar);
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
    map: canvasTex(256, 256, (g) => {
      const r = g.createRadialGradient(128, 128, 60, 128, 128, 128);
      r.addColorStop(0, 'rgba(255,240,200,0)');
      r.addColorStop(0.75, 'rgba(255,235,180,1)');
      r.addColorStop(1, 'rgba(255,200,120,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, 256, 256);
    }), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  ring.position.set(0, 0.2, 2.2);
  scene.add(ring);
  const camEnd = new THREE.Vector3(0, -0.2, 7.4);
  const cardH = halfView(camera, camEnd.z - 2.4).h * 2 * 0.5;
  const cards = faces.map((f, i) => {
    const tex = new THREE.CanvasTexture(f);
    tex.colorSpace = THREE.SRGBColorSpace;
    const c = cardMesh(tex, backT, cardH);
    const n = faces.length;
    const tx = (i - (n - 1) / 2) * cardH * 0.78;
    c.g.position.set(tx, 2, -16);
    c.g.visible = false;
    scene.add(c.g);
    return { ...c, tx };
  });
  const cardAt = textEnd + 0.9;

  // 真っ暗（フリーズ）から、ゆっくり庭が見えてくる
  fade.style.transition = 'opacity 1.3s ease-out';
  requestAnimationFrame(() => { fade.style.opacity = '0'; });

  const look = new THREE.Vector3();
  let burst = false;
  const END = cardAt + 3.4;
  await run(st, END, (t, dt) => {
    // カメラ: ゆっくり前へ、少し横へ流れて、かすかにかたむく
    const k = easeInOut(t / (cardAt + 1.2));
    camera.position.set(lerp(0.5, 0, k) + Math.sin(t * 0.4) * 0.12, lerp(0.6, camEnd.y, k), lerp(11, camEnd.z, k));
    look.set(lerp(0.3, 0, k), lerp(0.5, 0, k), -6);
    camera.lookAt(look);
    camera.rotation.z = Math.sin(t * 0.3) * 0.012 + lerp(0.02, 0, k);
    for (const m of mists) m.position.x += dt * 0.25;
    for (const l of leaves) {
      l.m.position.y -= l.vy * dt;
      l.m.position.x += Math.sin(t * l.sw + l.ph) * dt * 0.6 + dt * 0.25;
      l.m.rotation.x += l.rx * dt;
      l.m.rotation.y += l.ry * dt;
      if (l.m.position.y < -7) l.m.position.y = 9;
    }
    if (Math.random() < 0.7) motes.add(new THREE.Vector3(rand(-6, 6), rand(-6, 0), rand(-10, 5)), new THREE.Vector3(rand(-0.1, 0.1), rand(0.3, 0.8), 0), gold, rand(2.5, 4), rand(0.06, 0.14), 0.1, rand(2, 5));
    // 文字: 少し大きく・手前から、墨がにじむように現れる。書き終えたら金の光になって上へ
    for (const c of chars) {
      const a = (t - c.at) / 0.45;
      const mat = c.m.material as THREE.MeshBasicMaterial;
      if (t < textEnd) {
        mat.opacity = easeOut(a);
        const s = lerp(1.35, 1, easeOut(a));
        c.m.scale.setScalar(s);
        c.m.position.z = textZ + lerp(0.8, 0, easeOut(a));
      } else {
        const b = (t - textEnd - (c.y * 0.02)) / 0.9;
        mat.opacity = 1 - easeOut(b);
        c.m.position.y = c.y + easeOut(b) * 1.2;
        if (b > 0 && b < 0.1 && Math.random() < 0.5) motes.add(c.m.position.clone(), new THREE.Vector3(rand(-0.3, 0.3), rand(0.4, 1), 0), gold, 1.5, 0.18, 0.5);
      }
    }
    // 光の柱が降りてきて、カードが奥から回りながら飛んでくる
    const pm = pillar.material as THREE.MeshBasicMaterial;
    const pa = (t - (cardAt - 0.7)) / 0.6;
    pm.opacity = t < cardAt + 1.4 ? easeOut(pa) * 0.28 : Math.max(0, 0.28 - (t - cardAt - 1.4) * 0.4);
    pillar.scale.x = 0.4 + easeOut(pa) * 0.6;
    cards.forEach((c, i) => {
      const ca = (t - cardAt - i * 0.12) / 1.35;
      if (ca < 0) return;
      c.g.visible = true;
      const e = easeOut(ca);
      c.g.position.set(lerp(0, c.tx, e), lerp(2.2, 0.2, e) + (ca > 1 ? Math.sin((t - cardAt) * 1.6) * 0.05 : 0), lerp(-16, 2.4, e));
      c.g.rotation.y = (1 - e) * Math.PI * 5;
      c.g.rotation.z = (1 - e) * 0.5;
      c.frontMat.uniforms.shine!.value = lerp(-0.6, 2.2, clamp01((t - cardAt - 1.5) / 0.9));
      c.frontMat.uniforms.glow!.value = Math.max(0, 0.3 - (t - cardAt - 1.3) * 0.6) * (ca > 0.9 ? 1 : 0);
    });
    // 止まった瞬間: 光の輪と、金の光のつぶがはじける
    if (!burst && t > cardAt + 1.3) {
      burst = true;
      for (let i = 0; i < 160; i++) {
        const v = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-0.4, 0.4)).normalize().multiplyScalar(rand(2, 6));
        motes.add(new THREE.Vector3(0, 0.2, 2.2), v, i % 3 ? gold : new THREE.Color(1, 1, 1), rand(0.8, 1.6), rand(0.08, 0.2), 1.6, rand(6, 14));
      }
    }
    const ra = (t - cardAt - 1.3) / 0.9;
    const rm = ring.material as THREE.MeshBasicMaterial;
    rm.opacity = ra > 0 && ra < 1 ? (1 - ra) * 0.6 : 0;
    ring.scale.setScalar(lerp(0.5, cardH * 3.2, easeOut(ra)));
    lantern.position.y += Math.sin(t) * 0.0004;
    maple.rotation.z = (camera.aspect > 1 ? 0.1 : -0.25) + Math.sin(t * 0.9) * 0.02;
    motes.update(dt);
  });
  // 白くとばして、ふつうの画面へ
  fade.style.transition = 'opacity 0.35s ease-in';
  fade.style.background = '#fff';
  fade.style.opacity = '1';
  await new Promise((r) => setTimeout(r, 380));
  st.dispose();
}

// ---------- ★4 以上が2枚以上: 花火 ----------
export async function playFireworks(host: HTMLElement, faces: HTMLCanvasElement[], fade: HTMLElement, shells: number): Promise<void> {
  const [townT, backT] = await Promise.all([loadTex(townBg()), loadTex('assets/ui/cardback.png')]);
  const st = makeStage(host, [1.1, 0.5, 0.85]);
  const { scene, camera } = st;
  camera.position.set(0, 0, 12);
  const dot = softDot();

  // 夜空（内側から見る大きな球）と星
  const sky = new THREE.Mesh(new THREE.SphereGeometry(90, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { flash: { value: 0 }, fc: { value: new THREE.Color(1, 0.8, 0.5) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform float flash; uniform vec3 fc; varying vec3 vP;
      void main(){ float h = clamp(vP.y * 1.4 + 0.2, 0.0, 1.0); vec3 c = mix(vec3(0.022,0.014,0.06), vec3(0.002,0.002,0.008), h); c += fc * flash * 0.05 * (1.0 - h * 0.5); gl_FragColor = vec4(c, 1.0); }`,
  }));
  scene.add(sky);
  const stars = new Particles(700, dot);
  stars.gravity = 0;
  stars.setScale(st.renderer.domElement.height * 0.5);
  for (let i = 0; i < 650; i++) {
    const v = new THREE.Vector3(rand(-1, 1), rand(-0.05, 1), rand(-1, -0.15)).normalize().multiplyScalar(80);
    stars.add(v, new THREE.Vector3(), new THREE.Color().setHSL(rand(0.55, 0.7), 0.4, rand(0.6, 0.95)), 999, rand(0.25, 0.7), 0, rand(1, 4), 100);
  }
  scene.add(stars.points);

  // 商店街の屋根と提灯（絵の下の方だけを使い、上のふちはぼかして空になじませる）
  const townZ = -16;
  const hv = halfView(camera, 12 - townZ);
  const img = townT.image as HTMLImageElement;
  const cropH = Math.round(img.height * (img.width > img.height ? 0.4 : 0.42));
  const townTex = canvasTex(img.width, cropH, (g) => {
    g.drawImage(img, 0, img.height - cropH, img.width, cropH, 0, 0, img.width, cropH);
    g.globalCompositeOperation = 'destination-in';
    const lg = g.createLinearGradient(0, 0, 0, cropH);
    lg.addColorStop(0, 'rgba(0,0,0,0)');
    lg.addColorStop(0.28, 'rgba(0,0,0,1)');
    g.fillStyle = lg;
    g.fillRect(0, 0, img.width, cropH);
  });
  const townW = Math.max(hv.w * 2 * 1.15, 18);
  const townH = townW * (cropH / img.width);
  const townMat = new THREE.MeshBasicMaterial({ map: townTex, transparent: true, depthWrite: false, toneMapped: false });
  const town = new THREE.Mesh(new THREE.PlaneGeometry(townW, townH), townMat);
  town.position.set(0, -hv.h + townH / 2 - 0.4, townZ);
  scene.add(town);

  const fx = new Particles(5000, dot);
  fx.gravity = -2.2;
  fx.setScale(st.renderer.domElement.height * 0.55);
  scene.add(fx.points);

  // 打ち上げ: 当たりの数だけ（2〜3発）
  const n = Math.max(2, Math.min(3, shells)) + 2;
  const palette = [[1, 0.78, 0.3], [1, 0.42, 0.78], [0.45, 0.85, 1], [0.6, 1, 0.6]].map(([r, g, b]) => new THREE.Color(r!, g!, b!));
  const topY = 15;
  const plan = Array.from({ length: n }, (_, i) => ({
    at: 0.45 + i * 0.5,
    x: (i % 2 ? -1 : 1) * (1.2 + i * Math.max(1.1, hv.w * 0.16)) + rand(-0.4, 0.4),
    y: topY + rand(-1, 1.5) - (i === n - 1 ? 0 : 1.5),
    c: palette[i % palette.length]!,
    c2: palette[(i + 2) % palette.length]!,
    up: 1.25,
    done: false,
    pos: new THREE.Vector3(),
  }));
  const last = plan[n - 1]!;
  last.x = 0;
  last.y = topY + 1.2;
  const zoomAt = last.at + last.up + 0.35;
  const cardAt = zoomAt + 0.85;
  const cardsZ = townZ;
  const camZoom = new THREE.Vector3(0, last.y - 0.2, cardsZ + 9);
  // ズームしたあとのカメラ（画角42度・カードまで約7.6）で、画面の高さの4分の1くらい
  const cardH = 2 * 7.6 * Math.tan(THREE.MathUtils.degToRad(21)) * 0.27;
  const cards = faces.map((f, i) => {
    const tex = new THREE.CanvasTexture(f);
    tex.colorSpace = THREE.SRGBColorSpace;
    const c = cardMesh(tex, backT, cardH);
    const cols = faces.length <= 3 ? faces.length : 2;
    const row = Math.floor(i / cols);
    const col = i % cols;
    const inRow = Math.min(cols, faces.length - row * cols);
    const tx = (col - (inRow - 1) / 2) * cardH * 0.8;
    const rows = Math.ceil(faces.length / cols);
    const ty = last.y - 0.2 + ((rows - 1) / 2 - row) * cardH * 1.08;
    c.g.position.set(0, last.y, cardsZ);
    c.g.visible = false;
    c.g.scale.setScalar(0.05);
    scene.add(c.g);
    return { ...c, tx, ty, spin: rand(3, 5) * (i % 2 ? 1 : -1) };
  });
  let flash = 0;
  let cardBurst = false;
  const look = new THREE.Vector3();
  const pitchLook = new THREE.Vector3();

  fade.style.transition = 'opacity 0.45s ease-out';
  requestAnimationFrame(() => { fade.style.opacity = '0'; });

  const explode = (p: THREE.Vector3, c: THREE.Color, c2: THREE.Color, big: number, flat = 1) => {
    const N = Math.round(620 * big);
    for (let i = 0; i < N; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1) * flat).normalize().multiplyScalar(rand(6.5, 8) * big * (camera.aspect > 1 ? 1.3 : 1));
      fx.add(p, v, (i % 4 ? c : c2).clone().multiplyScalar(1.6), rand(1.8, 2.6), rand(0.3, 0.46), 1.15);
    }
    // 中心のきらめきと、あとから光る小さな星
    for (let i = 0; i < 90 * big; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(1, 4.5) * big);
      fx.add(p, v, new THREE.Color(1, 0.97, 0.9), rand(1.8, 2.8), rand(0.1, 0.18), 1.6, rand(10, 22));
    }
    flash = 1;
    (sky.material as THREE.ShaderMaterial).uniforms.fc!.value.copy(c);
  };

  const END = cardAt + 2.6;
  await run(st, END, (t, dt) => {
    // カメラ: 屋根から上を見上げる → 最後の花火へズーム
    const up = easeInOut((t - 0.2) / 1.9);
    const zk = easeInOut((t - zoomAt) / 0.9);
    pitchLook.set(0, lerp(-1.5, last.y - 1, up), townZ);
    look.lerpVectors(pitchLook, new THREE.Vector3(0, last.y - 0.2, cardsZ), zk);
    camera.position.set(Math.sin(t * 0.5) * 0.15, lerp(lerp(0, 1.5, up), camZoom.y, zk), lerp(12, camZoom.z, zk));
    camera.fov = lerp(50, 42, zk);
    camera.updateProjectionMatrix();
    camera.lookAt(look);
    // 打ち上げ玉（光の尾を引いて上がる）→ 開く
    for (const s of plan) {
      const a = (t - s.at) / s.up;
      if (a < 0 || s.done) continue;
      const e = 1 - (1 - Math.min(1, a)) ** 2;
      s.pos.set(s.x + Math.sin(a * 9) * 0.06, lerp(-2.5, s.y, e), townZ);
      fx.add(s.pos, new THREE.Vector3(rand(-0.3, 0.3), rand(-1.2, -0.4), 0), new THREE.Color(1, 0.85, 0.55), rand(0.4, 0.7), 0.16, 2);
      if (a >= 1) {
        s.done = true;
        explode(s.pos.clone(), s.c, s.c2, s === last ? 1.3 : 0.85);
      }
    }
    flash = Math.max(0, flash - dt * 2.2);
    (sky.material as THREE.ShaderMaterial).uniforms.flash!.value = flash;
    townMat.color.setScalar(0.8 + flash * 0.35);
    // カードが花火の中心からはじけ出る
    if (!cardBurst && t > cardAt) {
      cardBurst = true;
      explode(new THREE.Vector3(0, last.y, cardsZ - 0.5), new THREE.Color(1, 0.85, 0.4), new THREE.Color(1, 1, 1), 0.5, 0.15);
    }
    cards.forEach((c, i) => {
      const a = (t - cardAt - i * 0.09) / 0.75;
      if (a < 0) return;
      c.g.visible = true;
      const e = easeOut(a);
      const over = a < 1 ? Math.sin(a * Math.PI) * 0.25 : 0;
      c.g.position.set(c.tx * (e + over), lerp(last.y, c.ty, e), cardsZ + 0.8 + e * 0.6);
      c.g.scale.setScalar(lerp(0.05, 1, e));
      c.g.rotation.y = (1 - e) * Math.PI * c.spin;
      c.g.rotation.z = (1 - e) * 0.6 * (i % 2 ? 1 : -1);
      if (a > 1) c.g.position.y += Math.sin((t - cardAt) * 2 + i) * 0.04;
      c.frontMat.uniforms.shine!.value = lerp(-0.6, 2.2, clamp01((t - cardAt - 0.9 - i * 0.1) / 0.8));
      c.frontMat.uniforms.glow!.value = Math.max(0, 0.3 - a * 0.3);
    });
    fx.update(dt);
    stars.update(dt);
  });
  fade.style.transition = 'opacity 0.3s ease-in';
  fade.style.background = '#fff';
  fade.style.opacity = '1';
  await new Promise((r) => setTimeout(r, 320));
  st.dispose();
}

// ---------- 新しい4つの演出で使う道具 ----------
/** 絵を、距離に合わせて画面をおおう大きさ（extra 倍の余白つき）で置く */
function coverPlane(st: Stage, tex: THREE.Texture, z: number, extra: number, mat?: THREE.Material) {
  const hv = halfView(st.camera, st.camera.position.z - z);
  const img = tex.image as HTMLImageElement;
  const ar = img.width / img.height;
  const w = Math.max(hv.w * 2 * extra, hv.h * 2 * extra * ar);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / ar), mat ?? new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  m.position.z = z;
  st.scene.add(m);
  return { m, w, h: w / ar, ar, hv };
}
/** 光る板（足し算で重ねる） */
function glowPlane(tex: THREE.Texture, color: THREE.ColorRepresentation, size: number) {
  return new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({
    map: tex, color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  }));
}
const ringTex = (rgb = '255,235,180') => canvasTex(256, 256, (g) => {
  const r = g.createRadialGradient(128, 128, 60, 128, 128, 128);
  r.addColorStop(0, `rgba(${rgb},0)`);
  r.addColorStop(0.78, `rgba(${rgb},1)`);
  r.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = r;
  g.fillRect(0, 0, 256, 256);
});
/** 十字のきらめき（星の光） */
const glintTex = () => canvasTex(256, 256, (g) => {
  g.translate(128, 128);
  for (const [w, l, a] of [[10, 128, 0], [10, 128, Math.PI / 2], [5, 70, Math.PI / 4], [5, 70, -Math.PI / 4]] as const) {
    g.save();
    g.rotate(a);
    const lg = g.createLinearGradient(-l, 0, l, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.5, 'rgba(255,255,255,1)');
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg;
    g.beginPath();
    g.ellipse(0, 0, l, w / 2, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  const r = g.createRadialGradient(0, 0, 0, 0, 0, 40);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(-40, -40, 80, 80);
});
/** 近くに置く切り抜きの絵（カメラが動くと、奥とずれて見える） */
function nearSprite(st: Stage, tex: THREE.Texture, size: number, d: number, fx: number, fy: number, rot = 0, flip = false) {
  const v = halfView(st.camera, d);
  const img = tex.image as HTMLImageElement;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size * img.height / img.width), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
  m.position.set(st.camera.position.x + v.w * fx, st.camera.position.y + v.h * fy, st.camera.position.z - d);
  m.rotation.z = rot;
  if (flip) m.scale.x = -1;
  st.scene.add(m);
  return m;
}
/** 太い文字の絵（縁どりつき） */
function textTex(text: string, w: number, h: number, px: number, fill: string, stroke: string, vertical = false) {
  return canvasTex(w, h, (g) => {
    g.font = `900 ${px}px "Hiragino Sans", "Yu Gothic", "Meiryo", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    const chars = vertical ? [...text] : [text];
    chars.forEach((ch, i) => {
      const x = w / 2;
      const y = vertical ? h * (i + 0.5) / chars.length : h / 2;
      g.lineWidth = px * 0.2;
      g.strokeStyle = stroke;
      g.strokeText(ch, x, y);
      g.fillStyle = fill;
      g.fillText(ch, x, y);
    });
  });
}

type Card3 = ReturnType<typeof cardMesh> & { tx: number; ty: number; spin: number };
const cardCols = (n: number, wide: boolean) => (n <= 3 ? n : wide ? Math.ceil(n / 2) : 2);
/** 距離 d で、カードの並びが画面に収まる高さ（k は1段のときの画面の高さに対する割合） */
function fitCardH(cam: THREE.PerspectiveCamera, d: number, n: number, k: number) {
  const v = halfView(cam, d);
  const cols = cardCols(n, cam.aspect > 1);
  const rows = Math.ceil(n / cols);
  return Math.min((v.h * 2 * k) / (rows > 1 ? rows * 0.82 : 1), (v.w * 2 * 0.9) / (cols * 0.8));
}
function makeCards(st: Stage, faces: HTMLCanvasElement[], backT: THREE.Texture, cardH: number, cx: number, cy: number): Card3[] {
  const n = faces.length;
  const cols = cardCols(n, st.camera.aspect > 1);
  const rows = Math.ceil(n / cols);
  return faces.map((f, i) => {
    const tex = new THREE.CanvasTexture(f);
    tex.colorSpace = THREE.SRGBColorSpace;
    const c = cardMesh(tex, backT, cardH);
    c.g.traverse((o) => { o.renderOrder = 5; });
    const row = Math.floor(i / cols);
    const inRow = Math.min(cols, n - row * cols);
    c.g.visible = false;
    st.scene.add(c.g);
    return { ...c, tx: cx + ((i % cols) - (inRow - 1) / 2) * cardH * 0.8, ty: cy + ((rows - 1) / 2 - row) * cardH * 1.08, spin: rand(3, 5) * (i % 2 ? 1 : -1) };
  });
}
/** カードを from から並びの場所へ飛ばす（回りながら大きくなる）→ 光の帯が横切る */
function flyCards(cards: Card3[], t: number, at: number, from: THREE.Vector3, z: number, dur: number) {
  cards.forEach((c, i) => {
    const a = (t - at - i * 0.09) / dur;
    if (a < 0) return;
    c.g.visible = true;
    const e = easeOut(a);
    const over = a < 1 ? Math.sin(a * Math.PI) * 0.18 : 0;
    c.g.position.set(lerp(from.x, c.tx, e) + (c.tx - from.x) * over, lerp(from.y, c.ty, e) + (a > 1 ? Math.sin((t - at) * 2 + i) * 0.04 : 0), lerp(from.z, z, e));
    c.g.scale.setScalar(lerp(0.05, 1, e));
    c.g.rotation.y = (1 - e) * Math.PI * c.spin;
    c.g.rotation.z = (1 - e) * 0.6 * (i % 2 ? 1 : -1);
    c.frontMat.uniforms.shine!.value = lerp(-0.6, 2.2, clamp01((t - at - dur - 0.1 - i * 0.1) / 0.8));
    c.frontMat.uniforms.glow!.value = Math.max(0, 0.35 - a * 0.3);
  });
}
/** カードが止まったら、光のにじみを弱めて、カードの絵をはっきり見せる */
function settle(st: Stage, t: number, at: number) {
  const q = clamp01((t - at) / 0.7);
  if (q <= 0) return;
  st.bloom.strength = lerp(st.bloom.strength, 0.22, q);
  st.bloom.threshold = lerp(st.bloom.threshold, 0.93, q);
}
/** 光のつぶを、点 p から全方向にはじく */
function burstAt(ps: Particles, p: THREE.Vector3, n: number, speed: [number, number], cols: THREE.Color[], size: [number, number], flatZ = 0.5) {
  for (let i = 0; i < n; i++) {
    const v = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1) * flatZ).normalize().multiplyScalar(rand(...speed));
    ps.add(p, v, cols[i % cols.length]!, rand(0.8, 1.7), rand(...size), 1.6, i % 3 ? 0 : rand(6, 14));
  }
}
/** 最後に白くとばして片づける */
async function finish(st: Stage, fade: HTMLElement) {
  fade.style.transition = 'opacity 0.32s ease-in';
  fade.style.background = '#fff';
  fade.style.opacity = '1';
  await new Promise((r) => setTimeout(r, 340));
  st.dispose();
}
const startFrom = (fade: HTMLElement, sec: number) => {
  fade.style.transition = `opacity ${sec}s ease-out`;
  requestAnimationFrame(() => { fade.style.opacity = '0'; });
};
/** 雪・星など、ずっとある光のつぶ */
function snowfall(st: Stage, dot: THREE.Texture, n: number) {
  const ps = new Particles(n + 400, dot);
  ps.gravity = 0;
  ps.setScale(st.renderer.domElement.height * 0.5);
  const one = (y: number) => {
    const b = rand(0.35, 0.75);
    ps.add(new THREE.Vector3(rand(-10, 10), y, rand(-10, 8)), new THREE.Vector3(rand(0.05, 0.3), -rand(0.45, 0.9), 0), new THREE.Color(0.82 * b, 0.88 * b, b), rand(16, 24), rand(0.06, 0.14), 0, 0);
  };
  for (let i = 0; i < n; i++) one(rand(-7, 8));
  st.scene.add(ps.points);
  return { ps, more: () => one(rand(7, 9)) };
}

// ---------- ★5: 灯り（雪の夜の商店街に、明かりがよみがえる） ----------
export async function playAkari(host: HTMLElement, faces: HTMLCanvasElement[], fade: HTMLElement): Promise<void> {
  const [bgT, backT] = await Promise.all([loadTex(sceneBg('akari')), loadTex('assets/ui/cardback.png'), loadAkariFont()]);
  const st = makeStage(host, [0.85, 0.55, 0.7]);
  const { scene, camera } = st;
  camera.position.set(0, 0, 10);
  const dot = softDot();
  // 背景: R より外（手前の店）から明かりがともる。R が 0 になると、通りの奥まで全部ともる
  // 通りは一点透視なので、奥行きの同じ所は「消失点を中心にした四角」になる。四角を外から内へ縮めて、手前の店から順にともす
  const uni = { map: { value: bgT }, R: { value: 9 }, vp: { value: new THREE.Vector2(0.5, 0.56) }, boost: { value: 1 }, edge: { value: 1 }, time: { value: 0 } };
  const bgMat = new THREE.ShaderMaterial({
    uniforms: uni,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform sampler2D map; uniform float R; uniform vec2 vp; uniform float boost; uniform float edge; uniform float time; varying vec2 vUv;
      float h(float x){ return fract(sin(x * 127.1) * 43758.5453); }
      void main(){
        vec3 c = texture2D(map, vUv).rgb;
        vec2 p = vUv - vp;
        float side = abs(p.x) > abs(p.y) ? sign(p.x) : 2.0 + sign(p.y);
        float d = max(abs(p.x), abs(p.y));
        // 店ごとに少しずつずらす（四角がそろって見えないように）
        float slice = floor(d * 26.0);
        float e = d + (h(slice * 3.1 + side * 17.0) - 0.5) * 0.035 - R;
        float on = smoothstep(-0.006, 0.012, e);
        // ついたばかりの所は、ちかちかする
        float fresh = smoothstep(0.07, 0.0, e) * edge;
        on *= mix(1.0, 0.3 + 0.7 * step(0.35, h(floor(time * 16.0) + slice * 7.0 + side)), fresh);
        float lum = dot(c, vec3(0.299, 0.587, 0.114));
        vec3 dark = vec3(0.045, 0.06, 0.12) + vec3(0.2, 0.25, 0.4) * pow(lum, 1.5);
        vec3 col = mix(dark, c * boost, on);
        // 明かりの先頭: 明るい所（電球・窓）だけが、ぱっと強く光る
        col += vec3(1.0, 0.7, 0.35) * exp(-e * e * 2500.0) * (0.15 + lum * 1.6) * edge;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const bg = coverPlane(st, bgT, -12, 1.12, bgMat);
  const R0 = Math.max(bg.hv.w / bg.w + Math.abs(uni.vp.value.x - 0.5), bg.hv.h / bg.h + Math.abs(uni.vp.value.y - 0.5)) + 0.03;
  uni.R.value = R0;
  const vpW = new THREE.Vector3((uni.vp.value.x - 0.5) * bg.w, (uni.vp.value.y - 0.5) * bg.h, -11.8);
  const snow = snowfall(st, dot, 900);
  const fx = new Particles(2500, dot);
  fx.gravity = 0.2;
  fx.setScale(st.renderer.domElement.height * 0.55);
  scene.add(fx.points);
  const warm = new THREE.Color(1, 0.74, 0.4);
  const gold = new THREE.Color(1, 0.85, 0.5);
  const white = new THREE.Color(1, 1, 1);
  // 通りの奥の光（全部ともった瞬間に、まぶしくふくらむ）
  const core = glowPlane(dot, 0xffd890, bg.h * 0.5);
  core.position.copy(vpW).setZ(-11.5);
  const glint = glowPlane(glintTex(), 0xfff2cc, bg.h * 0.55);
  glint.position.copy(core.position).setZ(-11.4);
  const ring = glowPlane(ringTex(), 0xffffff, 1);
  scene.add(core, glint, ring);

  const T0 = 1.4;
  const T1 = 4.7;
  const camEnd = 6.6;
  const cardZ = 0.6;
  const cardH = fitCardH(camera, camEnd - cardZ, faces.length, 0.5);
  const cards = makeCards(st, faces, backT, cardH, 0, -0.1);
  // 文字: 全部ともったあと、まん中に、あたたかい丸い字（白い字に、やわらかいオレンジのふち）で1文字ずつ
  const TXT = T1 + 0.4;
  const TZ = 3;
  const tv = halfView(camera, 9.1 - TZ);
  const cell = Math.min((tv.w * 2 * 0.8) / Math.max(...AKARI_TEXT.map((l) => l.length)), tv.h * 2 * 0.15);
  type Ch = { m: THREE.Mesh; at: number; x: number; y: number; gone: boolean };
  const chars: Ch[] = [];
  let at = TXT;
  AKARI_TEXT.forEach((line, li) => {
    const sz = li === 0 ? cell * 0.62 : cell;
    const y = li === 0 ? cell * 0.8 : -cell * 0.3;
    [...line].forEach((ch, k) => {
      const tex = canvasTex(256, 256, (g) => {
        g.font = `800 150px "${AKARI_FONT}", "Hiragino Maru Gothic ProN", "Yu Gothic", sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineJoin = 'round';
        g.shadowColor = 'rgba(255,120,30,0.75)';
        g.shadowBlur = 22;
        g.strokeStyle = '#f5862a';
        g.lineWidth = 30;
        g.strokeText(ch, 128, 136);
        g.shadowBlur = 0;
        g.strokeStyle = '#ffa24a';
        g.lineWidth = 14;
        g.strokeText(ch, 128, 136);
        g.fillStyle = '#ffffff';
        g.fillText(ch, 128, 136);
      });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(sz * 1.7, sz * 1.7), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
      const x = (k - (line.length - 1) / 2) * sz * 1.02;
      m.position.set(x, y, TZ);
      m.renderOrder = 4;
      scene.add(m);
      chars.push({ m, at, x, y, gone: false });
      at += 0.075;
    });
    at += 0.22;
  });
  const TOUT = at + 1.2;
  const warmBack = glowPlane(dot, 0xffa850, cell * 8);
  warmBack.scale.set(1.5, 0.55, 1);
  warmBack.position.set(0, cell * 0.25, TZ - 0.2);
  scene.add(warmBack);
  const RUSH = TOUT + 0.25;
  const cardAt = RUSH + 0.55;
  const fly = 1.15;
  let burst = false;
  let landed = false;
  startFrom(fade, 1.4);
  await run(st, cardAt + fly + 2.4, (t, dt) => {
    // カメラ: ゆっくり前へ → 文字のあと、通りの奥へ吸いこまれるように進む
    const rush = easeInOut((t - RUSH) / 1.2);
    camera.position.set(Math.sin(t * 0.35) * 0.08, Math.sin(t * 0.5) * 0.05, lerp(lerp(10, 9.1, easeInOut(t / RUSH)), camEnd, rush));
    camera.rotation.z = Math.sin(t * 0.3) * 0.01;
    // 明かりの波: 手前から奥へ同じ速さで進む（画面の上では、手前は速く、奥はゆっくり）
    const k = clamp01((t - T0) / (T1 - T0));
    uni.R.value = R0 * (1 - k) ** 1.6;
    uni.edge.value = k >= 1 ? Math.max(0, uni.edge.value - dt * 3) : 1;
    uni.time.value = t;
    if (k > 0 && k < 1) {
      for (let i = 0; i < 9; i++) {
        // 四角のふちの上の1点
        const u = rand(-1, 1);
        const sideX = Math.random() < 0.6;
        const sg = Math.random() < 0.5 ? -1 : 1;
        const r = uni.R.value;
        fx.add(new THREE.Vector3(vpW.x + (sideX ? sg * r : u * r) * bg.w, vpW.y + (sideX ? u * r : sg * r) * bg.h, -11.6), new THREE.Vector3(rand(-0.2, 0.2), rand(0.1, 0.5), rand(0, 0.4)), i % 3 ? warm : white, rand(0.6, 1.1), rand(0.35, 0.8), 0.5, rand(4, 10));
      }
    }
    // 全部ともった: 奥が光ってはじける
    if (!burst && k >= 1) {
      burst = true;
      burstAt(fx, core.position, 260, [2, 9], [gold, white, warm], [0.25, 0.6], 0.7);
    }
    const ba = (t - T1) / 1.3;
    (core.material as THREE.MeshBasicMaterial).opacity = k < 1 ? k ** 3 * 0.45 : Math.max(0.1, 0.8 - ba * 0.7);
    core.scale.setScalar(k < 1 ? 0.5 + k * 0.4 : 0.9 + easeOut(ba) * 0.9);
    (glint.material as THREE.MeshBasicMaterial).opacity = ba > 0 ? Math.max(0, 1 - ba) : 0;
    glint.rotation.z = t * 0.5;
    glint.scale.setScalar(0.6 + easeOut(ba) * 1.6);
    st.bloom.strength = 0.85 + (ba > 0 ? Math.max(0, 0.9 - ba * 0.9) : 0);
    uni.boost.value = 1 + (ba > 0 ? Math.max(0.08, 0.28 - ba * 0.25) : 0);
    // 文字のあいだは、光のにじみを弱めて、字をくっきり見せる
    const calm = clamp01((t - TXT + 0.4) / 0.5) * (1 - clamp01((t - TOUT) / 0.4));
    st.bloom.strength = lerp(st.bloom.strength, 0.3, calm);
    st.bloom.threshold = lerp(0.7, 0.99, calm);
    (core.material as THREE.MeshBasicMaterial).opacity *= 1 - calm * 0.85;
    uni.boost.value = lerp(uni.boost.value, 0.92, calm);
    for (const c of chars) {
      const mat = c.m.material as THREE.MeshBasicMaterial;
      const a = (t - c.at) / 0.42;
      if (t < TOUT) {
        if (a <= 0) continue;
        mat.opacity = clamp01(a * 2.5);
        const sc = a < 0.6 ? lerp(0.2, 1.18, easeOut(a / 0.6)) : a < 1 ? lerp(1.18, 1, easeInOut((a - 0.6) / 0.4)) : 1 + Math.sin((t - c.at) * 2.2) * 0.012;
        c.m.scale.setScalar(sc);
        c.m.position.y = c.y - (1 - easeOut(Math.min(1, a))) * 0.12 + Math.sin(t * 1.6 + c.x) * 0.015;
      } else {
        // 光のつぶになって、ふわっと上へ消える
        const b = clamp01((t - TOUT - Math.abs(c.x) * 0.06) / 0.5);
        mat.opacity = 1 - b;
        c.m.position.y = c.y + easeOut(b) * 0.45;
        if (!c.gone && b > 0) {
          c.gone = true;
          for (let i = 0; i < 14; i++) fx.add(c.m.position.clone().add(new THREE.Vector3(rand(-0.2, 0.2), rand(-0.2, 0.2), 0)), new THREE.Vector3(rand(-0.4, 0.4), rand(0.4, 1.4), rand(0, 0.5)), i % 2 ? warm : white, rand(0.6, 1.1), rand(0.1, 0.22), 0.8, rand(6, 12));
        }
      }
    }
    (warmBack.material as THREE.MeshBasicMaterial).opacity = clamp01((t - TXT) / 0.8) * 0.3 * (1 - clamp01((t - TOUT) / 0.5));
    // カードが奥から飛んでくる。止まった瞬間に光の輪
    flyCards(cards, t, cardAt, core.position, cardZ, fly);
    settle(st, t, cardAt + fly);
    if (!landed && t > cardAt + fly) {
      landed = true;
      burstAt(fx, new THREE.Vector3(0, -0.1, cardZ - 0.2), 180, [2, 6], [gold, white], [0.08, 0.2], 0.3);
    }
    const ra = (t - cardAt - fly) / 0.9;
    ring.position.set(0, -0.1, cardZ - 0.3);
    (ring.material as THREE.MeshBasicMaterial).opacity = ra > 0 && ra < 1 ? (1 - ra) * 0.7 : 0;
    ring.scale.setScalar(lerp(0.5, cardH * 3.4, easeOut(ra)));
    if (Math.random() < 0.6) snow.more();
    snow.ps.update(dt);
    fx.update(dt);
  });
  await finish(st, fade);
}

// ---------- ★5: 天の川（流星群 → その中を突きぬけて宇宙へ → ふり返ると地球） ----------
export async function playStars(host: HTMLElement, faces: HTMLCanvasElement[], fade: HTMLElement): Promise<void> {
  const [bgT, earthT, backT] = await Promise.all([loadTex(sceneBg('stars')), loadTex('assets/fx/earth.png'), loadTex('assets/ui/cardback.png')]);
  const st = makeStage(host, [1.0, 0.55, 0.68]);
  const { scene, camera } = st;
  camera.position.set(0, 0, 12);
  camera.far = 400;
  camera.updateProjectionMatrix();
  const dot = softDot();
  // 町から見上げる星空（突きぬけるときに消える）
  const bgZ = -26;
  const bg = coverPlane(st, bgT, bgZ, 1.45);
  const bgMat = bg.m.material as THREE.MeshBasicMaterial;
  bgMat.transparent = true;
  bgMat.depthWrite = false;
  const yLo = -(bg.h / 2 - bg.hv.h) * 0.97;
  const yHi = (bg.h / 2 - bg.hv.h) * 0.55;
  // 台本
  const PAN = 2.5;
  const DIVE0 = 2.7;
  const DIVE1 = 5.5;
  const TURN0 = 5.75;
  const TURN1 = 7.15;
  const cardAt = TURN1 + 0.55;
  const fly = 0.9;
  const P0 = new THREE.Vector3(0, yHi, 12);
  const P1 = new THREE.Vector3(0, yHi + 5, -66);
  const camAt = (t: number, out: THREE.Vector3) => {
    if (t < DIVE0) return out.set(0, lerp(yLo, yHi, easeInOut((t - 0.2) / PAN)), 12);
    const k = clamp01((t - DIVE0) / (DIVE1 - DIVE0));
    out.lerpVectors(P0, P1, k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2);
    // 流れ星をよけながら、ゆれて進む
    const w = Math.sin(Math.PI * k);
    out.x += Math.sin((t - DIVE0) * 3.4) * 1.3 * w;
    out.y += Math.sin((t - DIVE0) * 2.3) * 0.5 * w;
    return out;
  };
  const skyStars = new Particles(700, dot);
  skyStars.gravity = 0;
  skyStars.setScale(st.renderer.domElement.height * 0.5);
  for (let i = 0; i < 600; i++) {
    skyStars.add(new THREE.Vector3(rand(-bg.w / 2, bg.w / 2), rand(-bg.h / 2 + bg.h * 0.2, bg.h / 2), bgZ + 1), new THREE.Vector3(), new THREE.Color().setHSL(rand(0.55, 0.72), 0.5, rand(0.6, 0.95)), 9999, rand(0.12, 0.4), 0, rand(1, 4), 800);
  }
  scene.add(skyStars.points);
  // 宇宙の星（まわりじゅう）
  const space = new Particles(2200, dot);
  space.gravity = 0;
  space.setScale(st.renderer.domElement.height * 0.5);
  space.setAlpha(0);
  for (let i = 0; i < 2000; i++) {
    const v = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(90, 150)).add(P1);
    space.add(v, new THREE.Vector3(), new THREE.Color().setHSL(rand(0.55, 0.7), rand(0.2, 0.6), rand(0.7, 1)), 99999, rand(0.8, 2.6), 0, rand(0.5, 3), 8000);
  }
  scene.add(space.points);
  const fx = new Particles(6000, dot);
  fx.gravity = 0;
  fx.setScale(st.renderer.domElement.height * 0.55);
  scene.add(fx.points);
  const ice = new THREE.Color(0.75, 0.88, 1).multiplyScalar(1.4);
  const gold = new THREE.Color(1, 0.86, 0.5).multiplyScalar(1.5);
  const white = new THREE.Color(1, 1, 1).multiplyScalar(1.3);
  const violet = new THREE.Color(0.8, 0.6, 1).multiplyScalar(1.4);

  // 流星群: みんな同じ向き（右上 → 左下）に流れる
  type Met = { t0: number; dur: number; a: THREE.Vector3; b: THREE.Vector3; last: THREE.Vector3 | null };
  const shower: Met[] = [];
  const v20 = halfView(camera, 32);
  for (let i = 0; i < 12; i++) {
    const t0 = 0.6 + i * 0.19 + rand(-0.05, 0.05);
    const cy = lerp(yLo, yHi, easeInOut((t0 + 0.1) / PAN));
    const a = new THREE.Vector3(rand(-0.5, 1.15) * v20.w, cy + rand(0.15, 0.95) * v20.h, -20);
    const len = rand(0.45, 0.85);
    shower.push({ t0, dur: rand(0.45, 0.7), a, b: a.clone().add(new THREE.Vector3(-len * v20.w, -len * v20.h * 0.6, 0)), last: null });
  }
  // 突きぬけるとき: 前から来て、すぐ横をかすめていく流れ星
  type Pass = { t0: number; side: number; ox: number; oy: number; p: THREE.Vector3; v: THREE.Vector3; last: THREE.Vector3 | null; on: boolean };
  const passes: Pass[] = Array.from({ length: 14 }, (_, i) => ({
    t0: DIVE0 + 0.1 + i * 0.18 + rand(-0.04, 0.04), side: i % 2 ? 1 : -1, ox: rand(5, 11), oy: rand(-3, 4), p: new THREE.Vector3(), v: new THREE.Vector3(), last: null, on: false,
  }));
  const trail = (from: THREE.Vector3, to: THREE.Vector3, n: number, cols: THREE.Color[], life: number, size: [number, number]) => {
    for (let i = 0; i < n; i++) fx.add(from.clone().lerp(to, (i + Math.random()) / n), new THREE.Vector3(rand(-0.1, 0.1), rand(-0.1, 0.1), 0), cols[i % cols.length]!, life * rand(0.7, 1.2), rand(...size), 2, 0);
  };

  // 地球: ふり返った先（カメラのうしろ）。地球の左上で朝日が光る
  const DE = 40;
  const hvE = halfView(camera, DE);
  const rg = hvE.h * 0.64;
  const S = (rg * 2) / 0.85;
  const earth = new THREE.Mesh(new THREE.PlaneGeometry(S, S), new THREE.MeshBasicMaterial({ map: earthT, transparent: true, depthWrite: false, toneMapped: false }));
  earth.position.set(P1.x, P1.y - hvE.h * 0.18, P1.z + DE);
  earth.rotation.y = Math.PI;
  scene.add(earth);
  const atmoTex = canvasTex(512, 512, (g) => {
    const r = g.createRadialGradient(256, 256, 0, 256, 256, 256);
    r.addColorStop(0, 'rgba(120,190,255,0)');
    r.addColorStop(0.84, 'rgba(120,190,255,0)');
    r.addColorStop(0.9, 'rgba(150,210,255,0.9)');
    r.addColorStop(1, 'rgba(120,190,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 512, 512);
  });
  const atmo = glowPlane(atmoTex, 0xffffff, (rg * 2) / 0.9);
  (atmo.material as THREE.MeshBasicMaterial).side = THREE.DoubleSide;
  atmo.position.copy(earth.position).add(new THREE.Vector3(0, 0, -0.2));
  scene.add(atmo);
  earth.updateMatrixWorld();
  const sunW = earth.localToWorld(new THREE.Vector3((0.22 - 0.5) * S, (0.5 - 0.2) * S, 0.5));
  const sunGlint = glowPlane(glintTex(), 0xfff2d0, rg * 1.2);
  const sunHalo = glowPlane(dot, 0xffe0a0, rg * 0.9);
  for (const m of [sunGlint, sunHalo]) {
    (m.material as THREE.MeshBasicMaterial).side = THREE.DoubleSide;
    m.position.copy(sunW);
    m.rotation.y = Math.PI;
    scene.add(m);
  }
  // カード: ふり返ったカメラの前（向きを180度まわした入れ物に入れる）
  const holder = new THREE.Group();
  holder.position.copy(P1);
  holder.rotation.y = Math.PI;
  scene.add(holder);
  const cardZ = -7;
  const cardH = fitCardH(camera, 7, faces.length, 0.5);
  const cards = makeCards(st, faces, backT, cardH, 0, 0.35);
  for (const c of cards) holder.add(c.g);
  holder.updateMatrixWorld();
  const sunL = holder.worldToLocal(sunW.clone());
  const ring = glowPlane(ringTex('255,236,200'), 0xffffff, 1);
  ring.position.set(0, 0.35, cardZ + 0.3);
  holder.add(ring);

  const pos = new THREE.Vector3();
  const dir = new THREE.Vector3();
  let flare = false;
  startFrom(fade, 1.2);
  await run(st, cardAt + fly + 2.5, (t, dt) => {
    camAt(t, pos);
    camera.position.copy(pos);
    const th = Math.PI * easeInOut((t - TURN0) / (TURN1 - TURN0));
    dir.set(-Math.sin(th), 0, -Math.cos(th));
    camera.lookAt(pos.clone().add(dir));
    const k = clamp01((t - DIVE0) / (DIVE1 - DIVE0));
    camera.rotateZ(-Math.cos((t - DIVE0) * 3.4) * 0.32 * Math.sin(Math.PI * k) + Math.sin(t * 0.3) * 0.01);
    // 星空の絵 → 宇宙の星へ
    const sky = 1 - clamp01((t - DIVE0 - 0.95) / 0.5);
    bgMat.opacity = sky;
    bg.m.visible = sky > 0;
    skyStars.setAlpha(sky);
    space.setAlpha(clamp01((t - DIVE0 - 0.2) / 1.4));
    // 流星群
    for (const m of shower) {
      const a = (t - m.t0) / m.dur;
      if (a < 0 || a > 1) continue;
      const hp = m.a.clone().lerp(m.b, a);
      trail(m.last ?? hp, hp, 16, [ice, white], 0.45, [0.3, 0.55]);
      m.last = hp;
    }
    // かすめていく流れ星
    let near = 0;
    for (const q of passes) {
      if (t < q.t0) continue;
      if (!q.on) {
        q.on = true;
        // 外側の前から、カメラのすぐ横を通って、反対がわのうしろへ
        q.p.copy(pos).add(new THREE.Vector3(q.side * q.ox, q.oy, -40));
        q.v.set(-q.side * q.ox * 0.85, -q.oy * 0.7, 46);
      }
      if (q.p.z > pos.z + 8) continue;
      q.p.addScaledVector(q.v, dt);
      trail(q.last ?? q.p, q.p, 18, [gold, white, ice], 0.45, [0.3, 0.7]);
      fx.add(q.p, new THREE.Vector3(), white, 0.06, 0.7, 0, 0);
      q.last = q.p.clone();
      near = Math.max(near, 1 - Math.min(1, Math.abs(q.p.z - pos.z) / 6));
    }
    // 速さの粒（まわりを流れていく）
    if (t > DIVE0 && t < DIVE1) {
      for (let i = 0; i < 8; i++) fx.add(pos.clone().add(new THREE.Vector3(rand(-7, 7), rand(-5, 5), -rand(12, 30))), new THREE.Vector3(), white.clone().multiplyScalar(0.6), 0.6, rand(0.06, 0.14), 0, 0);
    }
    // 地球: ふり返りはじめるまでは出さない（はじめはカメラの前の方にあるので）。ゆっくり近づき、朝日がまたたく
    for (const m of [earth, atmo, sunGlint, sunHalo]) m.visible = t > TURN0;
    const ek = clamp01((t - TURN0) / 3);
    earth.scale.setScalar(1 + ek * 0.06);
    atmo.scale.setScalar(1 + ek * 0.06);
    (atmo.material as THREE.MeshBasicMaterial).opacity = 0.5;
    const sa = clamp01((t - TURN1 + 0.3) / 0.6);
    const fa = (t - cardAt) / 1.1;
    (sunHalo.material as THREE.MeshBasicMaterial).opacity = sa * 0.7 + (fa > 0 ? Math.max(0, 0.5 - fa * 0.5) : 0);
    (sunGlint.material as THREE.MeshBasicMaterial).opacity = sa * (0.8 + Math.sin(t * 5) * 0.2);
    sunGlint.rotation.z = t * 0.4;
    sunGlint.scale.setScalar(1 + (fa > 0 && fa < 1 ? Math.sin(fa * Math.PI) * 1.2 : 0));
    // 朝日がはじけて、カードが光の中から飛んでくる
    if (!flare && t > cardAt) {
      flare = true;
      burstAt(fx, sunW, 260, [3, 12], [gold, white, violet], [0.2, 0.5], 0.6);
    }
    st.bloom.strength = 1 + near * 0.6 + (fa > 0 ? Math.max(0, 0.9 - fa * 1.2) : 0);
    const ra = (t - cardAt - fly) / 0.9;
    (ring.material as THREE.MeshBasicMaterial).opacity = ra > 0 && ra < 1 ? (1 - ra) * 0.7 : 0;
    ring.scale.setScalar(lerp(0.5, cardH * 3.4, easeOut(ra)));
    flyCards(cards, t, cardAt, sunL, cardZ, fly);
    settle(st, t, cardAt + fly);
    skyStars.update(dt);
    space.update(dt);
    fx.update(dt);
  });
  await finish(st, fade);
}

// ---------- ★4 以上が2枚以上: 福引（ガラガラ → 金の玉 → 鐘 → くす玉） ----------
export async function playFukubiki(host: HTMLElement, faces: HTMLCanvasElement[], fade: HTMLElement): Promise<void> {
  const [bgT, bellT, backT] = await Promise.all([loadTex(sceneBg('fukubiki')), loadTex('assets/fx/bell.png'), loadTex('assets/ui/cardback.png')]);
  const st = makeStage(host, [0.55, 0.45, 0.86]);
  const { scene, camera } = st;
  camera.position.set(0, 4, 9);
  const dot = softDot();
  const bg = coverPlane(st, bgT, -16, 1.9);
  bg.m.position.y = 1.2;
  camera.position.set(2.6, 1.5, 7.8);
  scene.add(new THREE.HemisphereLight(0xfff4e2, 0x6b4a35, 1.7));
  const sun = new THREE.DirectionalLight(0xffffff, 2.6);
  sun.position.set(3, 6, 8);
  scene.add(sun);
  const ballLight = new THREE.PointLight(0xffd36b, 0, 7);
  scene.add(ballLight);
  const gold = new THREE.MeshStandardMaterial({ color: 0xf5c451, metalness: 0.7, roughness: 0.28, emissive: 0x4a3000 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.65 });

  // ガラガラ（八角形の抽選器）
  const R = 1.5;
  const DEP = 2.1;
  const oct = (r: number) => {
    const s = new THREE.Shape();
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 8 + (i * Math.PI) / 4;
      if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    s.closePath();
    return s;
  };
  const capTex = canvasTex(512, 512, (g) => {
    const lg = g.createLinearGradient(0, 0, 512, 512);
    lg.addColorStop(0, '#d9a25c');
    lg.addColorStop(1, '#b8793a');
    g.fillStyle = lg;
    g.fillRect(0, 0, 512, 512);
    g.strokeStyle = 'rgba(110,60,20,0.25)';
    for (let i = 0; i < 40; i++) {
      g.lineWidth = rand(1, 3);
      g.beginPath();
      const y = rand(0, 512);
      g.moveTo(0, y);
      g.bezierCurveTo(170, y + rand(-12, 12), 340, y + rand(-12, 12), 512, y + rand(-8, 8));
      g.stroke();
    }
    g.lineWidth = 22;
    g.strokeStyle = '#f2c14e';
    g.beginPath();
    g.arc(256, 256, 190, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#c81e28';
    g.beginPath();
    g.arc(256, 256, 165, 0, Math.PI * 2);
    g.fill();
    g.font = '900 210px "Hiragino Mincho ProN", "Yu Mincho", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#fff6dc';
    g.fillText('福', 256, 268);
  });
  capTex.repeat.set(1 / (2 * R), 1 / (2 * R));
  capTex.offset.set(0.5, 0.5);
  const drum = new THREE.Group();
  const AX = 0.5;
  drum.position.set(0, AX, 0);
  scene.add(drum);
  const body = new THREE.ExtrudeGeometry(oct(R), { depth: DEP, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.07, bevelSegments: 2, curveSegments: 1 });
  body.translate(0, 0, -DEP / 2);
  drum.add(new THREE.Mesh(body, [new THREE.MeshStandardMaterial({ map: capTex, roughness: 0.5 }), new THREE.MeshStandardMaterial({ color: 0xc0262d, roughness: 0.32, metalness: 0.15 })]));
  const frameShape = oct(R + 0.12);
  frameShape.holes.push(oct(R - 0.1));
  const frame = new THREE.ExtrudeGeometry(frameShape, { depth: 0.1, bevelEnabled: false });
  for (const z of [DEP / 2 + 0.03, -DEP / 2 - 0.13]) {
    const f = new THREE.Mesh(frame, gold);
    f.position.z = z;
    drum.add(f);
  }
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 8 + (i * Math.PI) / 4;
    const e = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, DEP + 0.1, 8), gold);
    e.rotation.x = Math.PI / 2;
    e.position.set(Math.cos(a) * (R + 0.05), Math.sin(a) * (R + 0.05), 0);
    drum.add(e);
  }
  // 玉の出口（下の面のまん中。止まると、ちょうど真下を向く）
  const apo = R * Math.cos(Math.PI / 8) + 0.08;
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.34, 24), new THREE.MeshBasicMaterial({ color: 0x1a0d08 }));
  hole.rotation.x = Math.PI / 2;
  hole.position.set(0, -apo - 0.005, 0);
  const holeRing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.05, 8, 24), gold);
  holeRing.rotation.x = Math.PI / 2;
  holeRing.position.copy(hole.position);
  drum.add(hole, holeRing);
  // 取っ手
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.2, 16), gold);
  hub.rotation.x = Math.PI / 2;
  hub.position.z = DEP / 2 + 0.42;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.15, 0.1), wood);
  arm.position.set(0, 0.55, DEP / 2 + 0.5);
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.55, 12), new THREE.MeshStandardMaterial({ color: 0x5a1a12, roughness: 0.4 }));
  knob.rotation.x = Math.PI / 2;
  knob.position.set(0, 1.08, DEP / 2 + 0.78);
  drum.add(hub, arm, knob);
  // 赤い布の長机 → 木の台 → 前とうしろの「A」の字の脚で、軸を支える。玉は前のお盆に転がり出る
  const top = -1.65;
  const TZ = DEP / 2 + 1.25;
  const table = new THREE.Mesh(new THREE.BoxGeometry(11, 3, 6), new THREE.MeshStandardMaterial({ color: 0xc0141e, roughness: 0.95 }));
  table.position.set(0, top - 0.3 - 1.5, 0.9);
  const base = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.3, DEP + 3.2), wood);
  base.position.set(0, top - 0.15, 0.7);
  const tray = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 1.3), new THREE.MeshStandardMaterial({ color: 0x8a1b1b, roughness: 0.9 }));
  tray.position.set(0, top + 0.04, TZ);
  scene.add(table, base, tray);
  for (const [w, d, x, z] of [[1.8, 0.08, 0, TZ - 0.65], [1.8, 0.08, 0, TZ + 0.65], [0.08, 1.38, -0.86, TZ], [0.08, 1.38, 0.86, TZ]] as const) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, 0.2, d), gold);
    wall.position.set(x, top + 0.1, z);
    scene.add(wall);
  }
  const legH = Math.hypot(0.95, AX - top);
  const legA = Math.atan2(0.95, AX - top);
  for (const z of [DEP / 2 + 0.24, -DEP / 2 - 0.24]) {
    for (const sd of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.16, legH, 0.14), wood);
      leg.position.set(sd * 0.475, (AX + top) / 2, z);
      leg.rotation.z = sd * legA;
      scene.add(leg);
    }
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.18, 16), gold);
    cap.rotation.x = Math.PI / 2;
    cap.position.set(0, AX, z);
    scene.add(cap);
  }
  const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, DEP + 0.7, 12), gold);
  axle.rotation.x = Math.PI / 2;
  axle.position.y = AX;
  scene.add(axle);
  // 金の玉
  const ballMat = new THREE.MeshStandardMaterial({ color: 0xffd04a, metalness: 0.55, roughness: 0.18, emissive: 0xffb020, emissiveIntensity: 0.2 });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.28, 32, 16), ballMat);
  ball.visible = false;
  scene.add(ball);
  const ballGlow = glowPlane(dot, 0xffcc55, 2.4);
  scene.add(ballGlow);
  // 鐘と「カランカラン！」
  const bell = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6 * (bellT.image as HTMLImageElement).height / (bellT.image as HTMLImageElement).width), new THREE.MeshBasicMaterial({ map: bellT, transparent: true, depthWrite: false, toneMapped: false }));
  bell.geometry.translate(0, -0.5, 0);
  bell.visible = false;
  scene.add(camera);
  camera.add(bell);
  const hv5 = halfView(camera, 5);
  const karan = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 1), new THREE.MeshBasicMaterial({ map: textTex('カランカラン！', 960, 200, 112, '#fff4c2', '#c4121e'), transparent: true, depthWrite: false, toneMapped: false }));
  karan.visible = false;
  karan.scale.setScalar(Math.min(1, (hv5.w * 1.3) / 4.8));
  // 鐘・文字・音の輪は、いつもいちばん手前に描く
  for (const m of [bell, karan]) {
    (m.material as THREE.MeshBasicMaterial).depthTest = false;
    m.renderOrder = 10;
  }
  const karanS = karan.scale.x;
  camera.add(karan);
  const waves = Array.from({ length: 5 }, () => {
    const w = glowPlane(ringTex('255,240,190'), 0xffffff, 1);
    (w.material as THREE.MeshBasicMaterial).depthTest = false;
    w.renderOrder = 9;
    camera.add(w);
    return w;
  });

  // くす玉（上につるしてある。左右に割れて、紙ふぶきと垂れ幕）
  const KY = 5.6;
  const kr = 1.25;
  const kusu = new THREE.Group();
  kusu.position.set(0, KY, 0);
  scene.add(kusu);
  const kTex = canvasTex(512, 256, (g) => {
    const lg = g.createLinearGradient(0, 0, 0, 256);
    lg.addColorStop(0, '#fff1a8');
    lg.addColorStop(0.5, '#f0b93a');
    lg.addColorStop(1, '#b8801a');
    g.fillStyle = lg;
    g.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? '#d81f2c' : '#ffffff';
      g.fillRect(i * 64 + 24, 0, 16, 256);
    }
  });
  const kMat = new THREE.MeshStandardMaterial({ map: kTex, metalness: 0.45, roughness: 0.35, side: THREE.DoubleSide, emissive: 0x2a1a00 });
  const halfBall = (start: number) => {
    const pivot = new THREE.Group();
    pivot.position.y = kr;
    const g = new THREE.SphereGeometry(kr, 32, 16, start, Math.PI);
    g.translate(0, -kr, 0);
    pivot.add(new THREE.Mesh(g, kMat));
    kusu.add(pivot);
    return pivot;
  };
  const kRight = halfBall(Math.PI / 2);
  const kLeft = halfBall(-Math.PI / 2);
  const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 6, 6), new THREE.MeshStandardMaterial({ color: 0xd81f2c }));
  rope.position.y = kr + 3;
  kusu.add(rope);
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 3.1), new THREE.MeshBasicMaterial({ map: canvasTex(160, 620, (g) => {
    g.fillStyle = '#fffaf0';
    g.fillRect(0, 0, 160, 620);
    g.strokeStyle = '#d81f2c';
    g.lineWidth = 12;
    g.strokeRect(10, 10, 140, 600);
    g.font = '900 108px "Hiragino Mincho ProN", "Yu Mincho", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#d81f2c';
    [...'大当り'].forEach((ch, i) => g.fillText(ch, 80, 120 + i * 140));
    g.beginPath();
    g.arc(80, 560, 22, 0, Math.PI * 2);
    g.fill();
  }), color: 0xdedede, side: THREE.DoubleSide, toneMapped: false }));
  banner.geometry.translate(0, -1.55, 0);
  banner.position.set(0, -0.2, 0.05);
  banner.scale.y = 0.001;
  banner.visible = false;
  kusu.add(banner);
  // 紙ふぶき（たくさんを1回で描く）
  const NC = 520;
  const conf = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.1, 0.16), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), NC);
  const cpal = [0xd81f2c, 0xf5c451, 0xffffff, 0xff8fc8, 0x5fb8ff, 0x6fe08a].map((c) => new THREE.Color(c));
  const cs = Array.from({ length: NC }, (_, i) => {
    conf.setColorAt(i, cpal[i % cpal.length]!);
    return { p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6)), w: new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-6, 6)), ph: rand(0, 6) };
  });
  conf.visible = false;
  conf.frustumCulled = false;
  scene.add(conf);
  const dummy = new THREE.Object3D();
  const fx = new Particles(3000, dot);
  fx.gravity = -1.5;
  fx.setScale(st.renderer.domElement.height * 0.55);
  scene.add(fx.points);
  const cGold = new THREE.Color(1, 0.82, 0.35).multiplyScalar(1.5);
  const cWhite = new THREE.Color(1, 1, 1).multiplyScalar(1.3);

  // 台本
  const SPIN0 = 0.35;
  const SPIN1 = 2.55;
  const DROP = SPIN1 + 0.12;
  const LAND = DROP + 0.5;
  const RING = LAND + 0.35;
  const UP0 = RING + 0.55;
  const OPEN = UP0 + 0.85;
  const cardAt = OPEN + 0.85;
  const fly = 0.8;
  const camEnd = new THREE.Vector3(0.3, KY - 1.1, 8);
  const lookEnd = new THREE.Vector3(0, KY - 1.05, 0);
  const cardZ = 2.6;
  const cardH = fitCardH(camera, camEnd.z - cardZ, faces.length, 0.62);
  const cards = makeCards(st, faces, backT, cardH, 0, KY - 1.35);
  const ballStart = new THREE.Vector3(0, drum.position.y - apo - 0.3, 0);
  const ballEnd = new THREE.Vector3(0, top + 0.08 + 0.28, TZ);
  const look = new THREE.Vector3();
  const lookA = new THREE.Vector3();
  let opened = false;
  let rang = false;
  let landed = false;
  startFrom(fade, 0.45);
  await run(st, cardAt + fly + 2.3, (t, dt) => {
    // ガラガラ: ゆっくり回り出して、速くなって、ゆっくり止まる（3回転）
    const sp = clamp01((t - SPIN0) / (SPIN1 - SPIN0));
    drum.rotation.z = -Math.PI * 2 * 3 * (sp < 0.5 ? 2 * sp * sp : 1 - (-2 * sp + 2) ** 2 / 2);
    const rattle = sp > 0 && sp < 1 ? Math.sin(sp * Math.PI) : 0;
    drum.position.y = AX + Math.sin(t * 40) * 0.015 * rattle;
    // 金の玉が出て、お盆にはねる
    const da = (t - DROP) / (LAND - DROP);
    if (da > 0) {
      ball.visible = true;
      if (da < 1) {
        ball.position.lerpVectors(ballStart, ballEnd, da);
        ball.position.y = lerp(ballStart.y, ballEnd.y, da * da) + Math.sin(da * Math.PI) * 0.25;
        ball.scale.setScalar(Math.min(1, da * 4));
      } else {
        const b = t - LAND;
        ball.position.copy(ballEnd);
        ball.position.y += Math.abs(Math.sin(b * 9)) * 0.35 * Math.exp(-b * 4);
      }
      ball.rotation.x += dt * 6;
    }
    if (!landed && da >= 1) {
      landed = true;
      burstAt(fx, ballEnd, 120, [1.5, 5], [cGold, cWhite], [0.08, 0.2], 1);
    }
    const glow = clamp01((t - LAND + 0.1) / 0.5);
    ballMat.emissiveIntensity = 0.2 + glow * 1.2;
    ballLight.position.copy(ball.position).add(new THREE.Vector3(0, 0.4, 0.4));
    ballLight.intensity = glow * 6;
    ballGlow.position.copy(ball.position).setZ(ball.position.z + 0.3);
    (ballGlow.material as THREE.MeshBasicMaterial).opacity = ball.visible ? glow * (0.4 + Math.sin(t * 12) * 0.1) : 0;
    if (ball.visible && Math.random() < glow * 0.8) fx.add(ball.position.clone().add(new THREE.Vector3(rand(-0.3, 0.3), rand(-0.1, 0.3), rand(-0.2, 0.3))), new THREE.Vector3(rand(-0.4, 0.4), rand(0.8, 1.8), 0), cGold, rand(0.5, 0.9), rand(0.08, 0.16), 1, rand(8, 14));
    // 鐘: 横から入ってきて、大きくゆれて鳴る
    const ra = (t - RING) / 1.3;
    bell.visible = ra > 0 && ra < 1.4;
    karan.visible = bell.visible;
    if (bell.visible) {
      const inK = easeOut(ra * 3);
      bell.position.set(lerp(hv5.w * 1.5, hv5.w * 0.55, inK), hv5.h * 0.45, -5.2);
      bell.rotation.z = Math.sin(ra * 26) * 0.55 * Math.exp(-ra * 1.2) + 0.25;
      const ka = clamp01((ra - 0.08) * 5);
      karan.position.set(-hv5.w * 0.25, hv5.h * 0.74, -5);
      karan.scale.setScalar(karanS * (ka < 1 ? lerp(1.8, 1, easeOut(ka)) * ka : 1 + Math.sin(ra * 26) * 0.04));
      karan.rotation.z = -0.08 + Math.sin(ra * 13) * 0.03;
      (karan.material as THREE.MeshBasicMaterial).opacity = ra < 1.1 ? 1 : Math.max(0, (1.4 - ra) / 0.3);
      (bell.material as THREE.MeshBasicMaterial).opacity = (karan.material as THREE.MeshBasicMaterial).opacity;
      (karan.material as THREE.MeshBasicMaterial).transparent = true;
      if (!rang) {
        rang = true;
        st.bloom.strength = 1.05;
      }
    }
    waves.forEach((w, i) => {
      const wa = (ra - i * 0.16) / 0.5;
      const m = w.material as THREE.MeshBasicMaterial;
      m.opacity = wa > 0 && wa < 1 ? (1 - wa) * 0.7 : 0;
      w.position.copy(bell.position).add(new THREE.Vector3(-0.1, -0.55, 0.05));
      w.scale.setScalar(lerp(0.3, 2.4, easeOut(wa)));
    });
    st.bloom.strength = Math.max(0.55, st.bloom.strength - dt * 1.5);
    // カメラ: 正面 → 玉に寄る → くす玉を見上げる
    const k1 = easeInOut((t - 0.1) / SPIN1);
    const k2 = easeInOut((t - DROP) / 0.8);
    const k3 = easeInOut((t - UP0) / 0.9);
    const shake = rattle * 0.03 + (t > LAND && t < LAND + 0.4 ? (LAND + 0.4 - t) * 0.12 : 0);
    lookA.set(0, lerp(-0.2, -1.0, k2), lerp(0, 1.6, k2));
    look.lerpVectors(lookA, lookEnd, k3);
    // 斜め上から見て、八角形の箱の厚みが分かるようにする
    camera.position.set(
      lerp(lerp(lerp(2.6, 2.0, k1), 1.1, k2), camEnd.x, k3) + rand(-shake, shake),
      lerp(lerp(lerp(1.5, 1.1, k1), 0.4, k2), camEnd.y, k3) + rand(-shake, shake),
      lerp(lerp(lerp(7.8, 7.0, k1), 6.2, k2), camEnd.z, k3),
    );
    camera.lookAt(look);
    // くす玉が割れる
    const ox = t - OPEN;
    const oa = ox > 0 ? 0.78 * (1 - Math.exp(-5 * ox) * Math.cos(11 * ox)) : 0;
    kRight.rotation.z = oa;
    kLeft.rotation.z = -oa;
    kusu.rotation.z = t < OPEN ? Math.sin(t * 2) * 0.03 : Math.sin(t * 7) * 0.04 * Math.exp(-(t - OPEN) * 2);
    if (!opened && t > OPEN) {
      opened = true;
      conf.visible = true;
      for (const c of cs) {
        c.p.set(rand(-0.4, 0.4), KY + rand(-0.6, 0.2), rand(-0.3, 0.3));
        c.v.set(rand(-3.5, 3.5), rand(-0.5, 3), rand(-1, 2.5));
      }
      burstAt(fx, new THREE.Vector3(0, KY - 0.3, 0.3), 200, [2, 7], [cGold, cWhite], [0.1, 0.25], 0.6);
      st.bloom.strength = 1.4;
    }
    const ua = (t - OPEN - 0.1) / 0.6;
    banner.visible = ua > 0;
    banner.scale.y = Math.max(0.001, easeOut(ua));
    if (opened) {
      for (let i = 0; i < NC; i++) {
        const c = cs[i]!;
        c.v.multiplyScalar(Math.exp(-1.6 * dt));
        c.v.y -= 2.6 * dt;
        c.p.addScaledVector(c.v, dt);
        c.p.x += Math.sin(t * 3 + c.ph) * dt * 0.4;
        c.r.x += c.w.x * dt;
        c.r.y += c.w.y * dt;
        c.r.z += c.w.z * dt;
        dummy.position.copy(c.p);
        dummy.rotation.copy(c.r);
        dummy.updateMatrix();
        conf.setMatrixAt(i, dummy.matrix);
      }
      conf.instanceMatrix.needsUpdate = true;
    }
    flyCards(cards, t, cardAt, new THREE.Vector3(0, KY - 0.4, 0.4), cardZ, fly);
    settle(st, t, cardAt + fly);
    fx.update(dt);
  });
  await finish(st, fade);
}

// ---------- ★4 以上が2枚以上: 桜吹雪（花びらがうずになって、はじける） ----------
export async function playSakura(host: HTMLElement, faces: HTMLCanvasElement[], fade: HTMLElement): Promise<void> {
  const [bgT, brT, backT] = await Promise.all([loadTex(sceneBg('sakura')), loadTex('assets/fx/branch.png'), loadTex('assets/ui/cardback.png')]);
  const st = makeStage(host, [0.5, 0.5, 0.84]);
  const { scene, camera } = st;
  camera.position.set(0, 0.2, 10);
  const dot = softDot();
  const bg = coverPlane(st, bgT, -18, 1.2);
  const bgMat = bg.m.material as THREE.MeshBasicMaterial;
  const wide = camera.aspect > 1;
  const br1 = nearSprite(st, brT, wide ? 6 : 4.4, 6, -0.78, 0.82, -0.15);
  const br2 = nearSprite(st, brT, wide ? 5 : 3.8, 5.2, 0.82, 0.9, 0.35, true);
  // 花びら
  const petalTex = canvasTex(64, 64, (g) => {
    g.translate(32, 33);
    const grd = g.createRadialGradient(0, 18, 2, 0, 0, 34);
    grd.addColorStop(0, '#fff4f8');
    grd.addColorStop(0.55, '#ff9cc4');
    grd.addColorStop(1, '#f06aa0');
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(0, 28);
    g.bezierCurveTo(-27, 8, -21, -25, -6, -27);
    g.lineTo(0, -19);
    g.lineTo(6, -27);
    g.bezierCurveTo(21, -25, 27, 8, 0, 28);
    g.fill();
  });
  const NP = 1100;
  const petals = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.26, 0.26), new THREE.MeshBasicMaterial({ map: petalTex, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }), NP);
  petals.frustumCulled = false;
  const C = new THREE.Vector3(0, 0.2, -1.5);
  const ps = Array.from({ length: NP }, (_, i) => {
    petals.setColorAt(i, new THREE.Color(1, rand(0.86, 1), rand(0.9, 1)));
    return {
      p: new THREE.Vector3(rand(-9, 9), rand(-6, 7), rand(-9, 6)), v: new THREE.Vector3(),
      r: new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6)), w: new THREE.Vector3(rand(-4, 4), rand(-4, 4), rand(-3, 3)),
      ph: rand(0, 6), rr: rand(0.65, 1.15), lift: rand(0.8, 2.2), s: rand(0.7, 1.4),
    };
  });
  scene.add(petals);
  const dummy = new THREE.Object3D();
  const fx = new Particles(3000, dot);
  fx.gravity = 0.1;
  fx.setScale(st.renderer.domElement.height * 0.55);
  scene.add(fx.points);
  const pink = new THREE.Color(1, 0.6, 0.8).multiplyScalar(1.4);
  const white = new THREE.Color(1, 1, 1).multiplyScalar(1.3);
  const core = glowPlane(dot, 0xffc2dc, 3);
  core.position.copy(C);
  const ring = glowPlane(ringTex('255,210,230'), 0xffffff, 1);
  scene.add(core, ring);

  const GUST = 1.5;
  const POP = 3.5;
  const cardAt = POP + 0.12;
  const fly = 0.85;
  const camZ = 9.6;
  const cardZ = 2.6;
  const cardH = fitCardH(camera, camZ - cardZ, faces.length, 0.62);
  const cards = makeCards(st, faces, backT, cardH, 0, 0.25);
  let popped = false;
  startFrom(fade, 0.5);
  await run(st, cardAt + fly + 2.3, (t, dt) => {
    const shake = t > POP && t < POP + 0.35 ? (POP + 0.35 - t) * 0.25 : 0;
    camera.position.set(Math.sin(t * 0.4) * 0.15 + rand(-shake, shake), 0.2 + Math.sin(t * 0.6) * 0.06 + rand(-shake, shake), lerp(10, camZ, easeInOut(t / POP)));
    camera.lookAt(0, 0.3, -6);
    br1.rotation.z = -0.15 + Math.sin(t * 1.1) * 0.03 + (t > GUST && t < POP ? Math.sin(t * 6) * 0.03 : 0);
    br2.rotation.z = 0.35 + Math.sin(t * 0.9 + 1) * 0.03 + (t > GUST && t < POP ? Math.sin(t * 7) * 0.03 : 0);
    // うず: だんだん細く・速く・明るく
    const g = clamp01((t - GUST) / (POP - GUST));
    const s = easeInOut(g * 2.2);
    const radius = lerp(3.2, 0.5, g ** 1.3);
    const omega = lerp(1.2, 11, g * g);
    // うずが強くなるほど、まわりを暗くして、花びらと光を目立たせる
    bgMat.color.setScalar(t < POP ? 1 - easeInOut(g) * 0.5 : Math.min(1, 0.5 + (t - POP) * 0.6));
    for (let i = 0; i < NP; i++) {
      const q = ps[i]!;
      if (t < POP) {
        // ふだん: 風に流れて、ひらひら落ちる
        const dx = q.p.x - C.x;
        const dz = q.p.z - C.z;
        let r = Math.hypot(dx, dz);
        let a = Math.atan2(dz, dx);
        const drift = new THREE.Vector3(0.9 + Math.sin(t * 0.8 + q.ph) * 0.4, -0.55 + Math.sin(t * 1.3 + q.ph) * 0.2, Math.sin(t + q.ph) * 0.15);
        if (s > 0) {
          a += omega * s * dt * (1.2 - Math.min(1, r / 6) * 0.5);
          r = lerp(r, radius * q.rr, 1 - Math.exp(-2.5 * s * dt));
          q.p.x = C.x + Math.cos(a) * r;
          q.p.z = C.z + Math.sin(a) * r;
          q.p.y += (q.lift * s * (0.6 + g * 1.4)) * dt;
          if (q.p.y > 4.2) q.p.y = -3.6;
        }
        q.p.addScaledVector(drift, dt * (1 - s));
        if (q.p.x > 9.5) q.p.x = -9.5;
        if (q.p.y < -6.5) q.p.y = 7;
      } else {
        // はじける: 外へ・手前へ
        if (!popped) {
          const d = new THREE.Vector3(q.p.x - C.x, rand(-0.3, 0.6), q.p.z - C.z).normalize();
          q.v.set(d.x * rand(3, 8), rand(-1, 3.5), d.z * rand(3, 8) + rand(2, 7));
        }
        q.v.multiplyScalar(Math.exp(-1.4 * dt));
        q.v.y -= 0.5 * dt;
        q.p.addScaledVector(q.v, dt);
        q.p.x += Math.sin(t * 1.4 + q.ph) * dt * 0.4;
      }
      q.r.x += q.w.x * dt * (1 + g * 2);
      q.r.y += q.w.y * dt * (1 + g * 2);
      q.r.z += q.w.z * dt;
      dummy.position.copy(q.p);
      dummy.rotation.copy(q.r);
      dummy.scale.setScalar(q.s);
      dummy.updateMatrix();
      petals.setMatrixAt(i, dummy.matrix);
    }
    petals.instanceMatrix.needsUpdate = true;
    // うずの中の光
    if (t > GUST && t < POP) {
      for (let i = 0; i < 6; i++) {
        const a = rand(0, Math.PI * 2);
        const r = radius * rand(0.3, 1);
        const y = rand(-3, 3.5);
        fx.add(new THREE.Vector3(C.x + Math.cos(a) * r, y, C.z + Math.sin(a) * r), new THREE.Vector3(-Math.sin(a) * omega * r * 0.3, rand(0.5, 1.5), Math.cos(a) * omega * r * 0.3), i % 2 ? pink : white, rand(0.4, 0.8), rand(0.12, 0.28), 1.2, rand(6, 12));
      }
    }
    const cm = core.material as THREE.MeshBasicMaterial;
    cm.opacity = t < POP ? g ** 2 * 0.7 : Math.max(0, 0.7 - (t - POP) * 1.4);
    core.scale.set(lerp(0.4, 0.9, g) + (t > POP ? (t - POP) * 3 : 0), lerp(1, 3.2, g) + (t > POP ? (t - POP) * 2 : 0), 1);
    if (!popped && t >= POP) {
      popped = true;
      burstAt(fx, C, 300, [3, 10], [pink, white], [0.1, 0.3], 0.8);
    }
    const pa = (t - POP) / 0.9;
    st.bloom.strength = 0.5 + (t < POP ? g * 0.5 : 0) + (pa > 0 ? Math.max(0, 0.6 - pa * 0.8) : 0);
    ring.position.copy(C).setZ(cardZ - 0.4);
    (ring.material as THREE.MeshBasicMaterial).opacity = pa > 0 && pa < 1 ? (1 - pa) * 0.7 : 0;
    ring.scale.setScalar(lerp(0.5, cardH * 3.6, easeOut(pa)));
    flyCards(cards, t, cardAt, C, cardZ, fly);
    settle(st, t, cardAt + fly);
    fx.update(dt);
  });
  await finish(st, fade);
}
