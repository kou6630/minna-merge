// カードパックの特別演出（3D）。必要になったときだけ読み込む（ふだんの読み込みを重くしないように）。
// ・和の庭（★5 確定）: 画面がフリーズしたように真っ暗 → 夕暮れの日本庭園 → 習字の縦書き → カードが登場
// ・花火（★4 以上が2枚以上）: カメラが上を向く → 花火が打ち上がる → ズーム → カードがはじけて登場
// どちらも three.js で、光のにじみ（ブルーム）をかける。タップで早送り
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
/** 演出の前に読み込んでおく（パックをタップする前に呼ぶ） */
export function prepare(kind: 'garden' | 'fireworks') {
  if (kind === 'garden') {
    void loadFont();
    for (const p of [gardenBg(), 'assets/fx/lantern.png', 'assets/fx/maple.png', 'assets/fx/leaf.png', 'assets/ui/cardback.png']) void loadTex(p);
  } else {
    for (const p of [townBg(), 'assets/ui/cardback.png']) void loadTex(p);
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
      uniforms: { map: { value: tex }, scale: { value: 300 } },
      vertexShader: `uniform float scale; attribute float size; varying vec3 vC; void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D map; varying vec3 vC; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC * t.a, t.a); }`,
      vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
  }
  setScale(px: number) { (this.points.material as THREE.ShaderMaterial).uniforms.scale!.value = px; }
  add(p: THREE.Vector3, v: THREE.Vector3, c: THREE.Color, life: number, size: number, drag = 0.6, twinkle = 0) {
    let i = this.n < this.max ? this.n++ : Math.floor(Math.random() * this.max);
    if (i < 0) i = 0;
    this.pos.set([p.x, p.y, p.z], i * 3);
    this.vel.set([v.x, v.y, v.z], i * 3);
    this.base.set([c.r, c.g, c.b], i * 3);
    this.life[i] = life;
    this.age[i] = 0;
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
    stars.add(v, new THREE.Vector3(), new THREE.Color().setHSL(rand(0.55, 0.7), 0.4, rand(0.6, 0.95)), 999, rand(0.25, 0.7), 0, rand(1, 4));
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
    stars.update(0);
  });
  fade.style.transition = 'opacity 0.3s ease-in';
  fade.style.background = '#fff';
  fade.style.opacity = '1';
  await new Promise((r) => setTimeout(r, 320));
  st.dispose();
}
