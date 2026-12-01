// スロットの液晶（three.js）。背景・キャラ・粒子・光を、いつも動かしておく。演出はここの関数を呼ぶ。
// 液晶は 800×600（横4：縦3）。世界の大きさは、z=0 の面で 横8 × 縦6
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

const VW = 8;
const VH = 6;
const FOV = 40;
const CAM_Z = VH / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const easeOut = (x: number) => 1 - (1 - clamp01(x)) ** 3;
const easeInOut = (x: number) => { const t = clamp01(x); return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2; };
const backOut = (x: number) => { const t = clamp01(x); const c = 1.9; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export type Ambient = 'petal' | 'dust' | 'firefly' | 'flour' | 'festival' | 'gold' | 'storm' | 'mystic' | 'none';

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const dotTex = () => canvasTex(64, 64, (g) => {
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.3, 'rgba(255,255,255,0.75)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
});

// 筆文字（演出の大きな文字）。使う文字だけを Google Fonts から読む。読めなければ明朝
const BRUSH = 'Yuji Boku';
const BRUSH_CHARS = '好機合体狙激熱確定商店街大成功倍超連結前兆回想継続注文大入後日談突入残念また来てねマージ図柄をえ！？ラッシュタイムチャンス鬼極サービス引き戻し完走おめでとう0123456789+枚GLv第話続くつづく舞台移動';
let brushP: Promise<void> | null = null;
function loadBrushFont(): Promise<void> {
  if (!brushP) {
    brushP = (async () => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = `https://fonts.googleapis.com/css2?family=${BRUSH.replace(/ /g, '+')}&text=${encodeURIComponent([...new Set(BRUSH_CHARS)].join(''))}&display=block`;
      document.head.append(link);
      await new Promise((r) => { link.onload = r; link.onerror = r; setTimeout(r, 2500); });
      await Promise.race([document.fonts.load(`100px "${BRUSH}"`, '好機'), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
    })();
  }
  return brushP;
}

// ---------- 光のつぶ（加算） ----------
class Particles {
  readonly points: THREE.Points;
  private n = 0;
  private pos: Float32Array; private vel: Float32Array; private col: Float32Array; private base: Float32Array;
  private life: Float32Array; private age: Float32Array; private size: Float32Array; private drag: Float32Array; private tw: Float32Array; private grav: Float32Array;
  private geo = new THREE.BufferGeometry();
  constructor(private max: number, tex: THREE.Texture) {
    const f = (k: number) => new Float32Array(max * k);
    this.pos = f(3); this.vel = f(3); this.col = f(3); this.base = f(3);
    this.life = f(1); this.age = f(1); this.size = f(1); this.drag = f(1); this.tw = f(1); this.grav = f(1);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1));
    this.points = new THREE.Points(this.geo, new THREE.ShaderMaterial({
      uniforms: { map: { value: tex }, scale: { value: 400 } },
      vertexShader: 'uniform float scale; attribute float size; varying vec3 vC; void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform sampler2D map; varying vec3 vC; void main(){ vec4 t = texture2D(map, gl_PointCoord); gl_FragColor = vec4(vC * t.a, t.a); }',
      vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, c: THREE.Color, life: number, size: number, o: { drag?: number; tw?: number; grav?: number } = {}) {
    const i = this.n < this.max ? this.n++ : Math.floor(Math.random() * this.max);
    this.pos.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3); this.base.set([c.r, c.g, c.b], i * 3);
    this.life[i] = life; this.age[i] = 0; this.size[i] = size; this.drag[i] = o.drag ?? 0.8; this.tw[i] = o.tw ?? 0; this.grav[i] = o.grav ?? 0;
  }
  burst(x: number, y: number, z: number, c: THREE.Color, n: number, speed: number, o: { life?: number; size?: number; grav?: number; c2?: THREE.Color; flat?: number } = {}) {
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1) * (o.flat ?? 0.4)).normalize().multiplyScalar(speed * rand(0.6, 1));
      this.add(x, y, z, v.x, v.y, v.z, o.c2 && i % 3 === 0 ? o.c2 : c, (o.life ?? 1.2) * rand(0.7, 1.2), (o.size ?? 0.12) * rand(0.6, 1.4), { drag: 1.6, grav: o.grav ?? -1.5, tw: i % 4 === 0 ? rand(8, 20) : 0 });
    }
  }
  update(dt: number) {
    let w = 0;
    for (let i = 0; i < this.n; i++) {
      const a = (this.age[i]! += dt);
      if (a >= this.life[i]!) continue;
      if (w !== i) {
        for (let k = 0; k < 3; k++) { this.pos[w * 3 + k] = this.pos[i * 3 + k]!; this.vel[w * 3 + k] = this.vel[i * 3 + k]!; this.base[w * 3 + k] = this.base[i * 3 + k]!; }
        this.life[w] = this.life[i]!; this.age[w] = a; this.size[w] = this.size[i]!; this.drag[w] = this.drag[i]!; this.tw[w] = this.tw[i]!; this.grav[w] = this.grav[i]!;
      }
      const d = Math.exp(-this.drag[w]! * dt);
      this.vel[w * 3]! *= d; this.vel[w * 3 + 1] = this.vel[w * 3 + 1]! * d + this.grav[w]! * dt; this.vel[w * 3 + 2]! *= d;
      for (let k = 0; k < 3; k++) this.pos[w * 3 + k]! += this.vel[w * 3 + k]! * dt;
      const k = a / this.life[w]!;
      let f = k < 0.1 ? k / 0.1 : (1 - k) ** 1.4;
      if (this.tw[w]) f *= 0.35 + 0.65 * Math.abs(Math.sin(a * this.tw[w]!));
      for (let c = 0; c < 3; c++) this.col[w * 3 + c] = this.base[w * 3 + c]! * f;
      w++;
    }
    this.n = w;
    this.geo.setDrawRange(0, w);
    for (const k of ['position', 'color', 'size'] as const) this.geo.getAttribute(k).needsUpdate = true;
  }
}

// ---------- ひらひら舞う板（花びら・紙ふぶき・雨）----------
class Flakes {
  readonly mesh: THREE.InstancedMesh;
  private items: { p: THREE.Vector3; v: THREE.Vector3; r: THREE.Euler; w: THREE.Vector3; life: number; age: number; s: number; sway: number }[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  constructor(max: number, tex: THREE.Texture, private blend: THREE.Blending = THREE.NormalBlending) {
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: blend, toneMapped: false }), max);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
  }
  add(p: THREE.Vector3, v: THREE.Vector3, size: number, color: THREE.Color, life: number, sway = 1) {
    if (this.items.length >= this.mesh.instanceMatrix.count) return;
    this.items.push({ p, v, r: new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6)), w: new THREE.Vector3(rand(-4, 4), rand(-4, 4), rand(-4, 4)), life, age: 0, s: size, sway });
    this.mesh.setColorAt(this.items.length - 1, color);
  }
  get count() { return this.items.length; }
  update(dt: number, t: number) {
    this.items = this.items.filter((it) => (it.age += dt) < it.life);
    this.items.forEach((it, i) => {
      it.p.addScaledVector(it.v, dt);
      it.p.x += Math.sin(t * 2 + i) * dt * 0.4 * it.sway;
      it.r.x += it.w.x * dt; it.r.y += it.w.y * dt; it.r.z += it.w.z * dt;
      const k = it.age / it.life;
      const s = it.s * (k > 0.85 ? (1 - k) / 0.15 : 1);
      this.q.setFromEuler(it.r);
      this.m.compose(it.p, this.q, new THREE.Vector3(s, s * (this.blend === THREE.AdditiveBlending ? 1 : 0.7), s));
      this.mesh.setMatrixAt(i, this.m);
    });
    // 色は add の順に入れたので、消えた分だけずれる。見た目の差は小さいので、そのままにする
    this.mesh.count = this.items.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

// ---------- キャラ（揺れ・呼吸・白く光る・オーラ） ----------
const charVS = `uniform float time; uniform float sway; uniform float breath; uniform float phase; varying vec2 vUv;
  void main(){ vUv = uv; vec3 p = position; float h = uv.y;
    p.x += sin(time * 1.6 + phase) * sway * h * h;
    p.y *= 1.0 + sin(time * 2.2 + phase) * breath * h;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`;
const charFS = `uniform sampler2D map; uniform float flash; uniform float opacity; uniform vec3 tint; uniform float aura; varying vec2 vUv;
  void main(){ vec4 t = texture2D(map, vUv);
    vec3 c = mix(t.rgb, vec3(1.0), flash);
    if (aura > 0.0) { gl_FragColor = vec4(tint, t.a * aura * opacity); return; }
    gl_FragColor = vec4(c, t.a * opacity); }`;
class Chara {
  readonly g = new THREE.Group();
  readonly mat: THREE.ShaderMaterial;
  readonly auraMat: THREE.ShaderMaterial;
  baseX = 0; baseY = 0; baseZ = 0; size = 1;
  constructor(tex: THREE.Texture, h: number) {
    const img = tex.image as HTMLImageElement;
    const ar = img.width / img.height;
    const geo = new THREE.PlaneGeometry(h * ar, h, 12, 24);
    geo.translate(0, h / 2, 0);
    const u = () => ({ map: { value: tex }, time: { value: 0 }, sway: { value: 0.06 }, breath: { value: 0.012 }, phase: { value: rand(0, 6) }, flash: { value: 0 }, opacity: { value: 1 }, tint: { value: new THREE.Color(1, 0.8, 0.3) }, aura: { value: 0 } });
    this.mat = new THREE.ShaderMaterial({ uniforms: u(), vertexShader: charVS, fragmentShader: charFS, transparent: true, depthWrite: false });
    this.auraMat = new THREE.ShaderMaterial({ uniforms: u(), vertexShader: charVS, fragmentShader: charFS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.auraMat.uniforms.phase!.value = this.mat.uniforms.phase!.value;
    const aura = new THREE.Mesh(geo, this.auraMat);
    aura.scale.set(1.06, 1.04, 1);
    aura.position.z = -0.01;
    const body = new THREE.Mesh(geo, this.mat);
    this.g.add(aura, body);
    this.g.renderOrder = 2;
  }
  set(k: string, v: number) { this.mat.uniforms[k]!.value = v; this.auraMat.uniforms[k]!.value = v; }
}

// ---------- 通常時の 3D 商店街（本物の通常時の「夜の街を進む映像」のマージ版） ----------
export type StreetMode = 'day' | 'eve' | 'night';
class Street {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(52, VW / VH, 0.1, 160);
  private blocks: THREE.Group[] = [];
  private bulbs: THREE.MeshBasicMaterial;
  private sky: THREE.ShaderMaterial;
  private hemi: THREE.HemisphereLight;
  private sun: THREE.DirectionalLight;
  private fog: THREE.Fog;
  private z = 0;
  private t = 0;
  private facadeMats: THREE.MeshStandardMaterial[] = [];
  private mode: StreetMode = 'eve';
  private readonly SEG = 6;
  private readonly COUNT = 16;

  constructor(facades: string[]) {
    const S = this.scene;
    this.fog = new THREE.Fog(0x1a1030, 18, 70);
    S.fog = this.fog;
    // 空（上ほど暗いグラデーション）
    this.sky = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color() }, bot: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 bot; varying vec3 vP; void main(){ gl_FragColor = vec4(mix(bot, top, clamp(vP.y * 2.2 + 0.1, 0.0, 1.0)), 1.0); }',
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(120, 24, 12), this.sky);
    S.add(sky);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x222233, 0.8);
    this.sun = new THREE.DirectionalLight(0xffffff, 1);
    this.sun.position.set(-20, 30, 10);
    S.add(this.hemi, this.sun);
    // 道路（アスファルト・白線）と歩道
    const road = canvasTex(128, 512, (g) => {
      g.fillStyle = '#3a3a44';
      g.fillRect(0, 0, 128, 512);
      for (let i = 0; i < 1500; i++) { g.fillStyle = `rgba(${200 + Math.random() * 55},${200 + Math.random() * 55},255,${Math.random() * 0.08})`; g.fillRect(Math.random() * 128, Math.random() * 512, 1, 1); }
      g.fillStyle = '#d8d0b8';
      for (let y = 0; y < 512; y += 128) g.fillRect(61, y, 6, 64);
    });
    road.wrapS = road.wrapT = THREE.RepeatWrapping;
    road.repeat.set(1, 40);
    const roadM = new THREE.Mesh(new THREE.PlaneGeometry(7, 400), new THREE.MeshStandardMaterial({ map: road, roughness: 0.85 }));
    roadM.rotation.x = -Math.PI / 2;
    roadM.position.set(0, 0, -150);
    S.add(roadM);
    const walk = canvasTex(64, 64, (g) => { g.fillStyle = '#8a7a6a'; g.fillRect(0, 0, 64, 64); g.strokeStyle = '#6a5a4a'; g.lineWidth = 2; g.strokeRect(0, 0, 32, 32); g.strokeRect(32, 32, 32, 32); });
    walk.wrapS = walk.wrapT = THREE.RepeatWrapping;
    walk.repeat.set(2, 200);
    for (const x of [-4.6, 4.6]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 400), new THREE.MeshStandardMaterial({ map: walk, roughness: 0.9 }));
      w.rotation.x = -Math.PI / 2;
      w.position.set(x, 0.02, -150);
      S.add(w);
    }
    // お店の正面（Codex の絵）。読みこむまでは色だけ
    const loader = new THREE.TextureLoader();
    for (const url of facades) {
      const m = new THREE.MeshStandardMaterial({ color: 0x886655, roughness: 0.7, emissive: 0xffffff, emissiveIntensity: 0 });
      loader.load(url, (t) => { t.colorSpace = THREE.SRGBColorSpace; m.map = t; m.emissiveMap = t; m.color.set(0xffffff); m.needsUpdate = true; this.applyMode(); });
      this.facadeMats.push(m);
    }
    const wall = new THREE.MeshStandardMaterial({ color: 0x5a4a44, roughness: 0.9 });
    const roof = new THREE.MeshStandardMaterial({ color: 0x2a2a38, roughness: 0.6 });
    this.bulbs = new THREE.MeshBasicMaterial({ color: 0xffb060, toneMapped: false });
    const red = new THREE.MeshBasicMaterial({ color: 0xff4a3a, toneMapped: false });
    const pole = new THREE.MeshStandardMaterial({ color: 0x777777, roughness: 0.6 });
    for (let i = 0; i < this.COUNT; i++) {
      const g = new THREE.Group();
      for (const side of [-1, 1]) {
        const mat = this.facadeMats[(i * 2 + (side > 0 ? 1 : 0)) % Math.max(1, this.facadeMats.length)] ?? wall;
        // 道に向いた面だけに、お店の絵
        const mats = side < 0 ? [mat, wall, roof, wall, wall, wall] : [wall, mat, roof, wall, wall, wall];
        const h = 5.2 + ((i * 7) % 3) * 0.6;
        const b = new THREE.Mesh(new THREE.BoxGeometry(5, h, this.SEG - 0.3), mats);
        b.position.set(side * 8.2, h / 2, 0);
        g.add(b);
        // 屋根のひさし
        const eave = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.25, this.SEG - 0.1), roof);
        eave.position.set(side * 8.0, h + 0.1, 0);
        g.add(eave);
      }
      // 提灯のひも（道をまたぐ）と、ちょうちん
      if (i % 2 === 0) {
        for (let k = 0; k < 7; k++) {
          const x = -4.8 + k * 1.6;
          const y = 4.4 - Math.sin((k / 6) * Math.PI) * 0.5;
          const lan = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), k % 2 ? red : this.bulbs);
          lan.scale.y = 1.3;
          lan.position.set(x, y, 0);
          g.add(lan);
        }
      }
      // 電柱と街灯
      if (i % 3 === 0) {
        for (const side of [-1, 1]) {
          const p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 7, 8), pole);
          p.position.set(side * 3.9, 3.5, 1);
          g.add(p);
          const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), this.bulbs);
          lamp.position.set(side * 3.3, 5.6, 1);
          g.add(lamp);
        }
      }
      g.position.z = -i * this.SEG;
      S.add(g);
      this.blocks.push(g);
    }
    // 電線（電柱をつなぐ細い線）
    const wires = new THREE.LineBasicMaterial({ color: 0x111111 });
    for (const side of [-1, 1]) for (const yy of [6.4, 6.8]) {
      const pts = [new THREE.Vector3(side * 3.9, yy, 10), new THREE.Vector3(side * 3.9, yy, -this.COUNT * this.SEG)];
      S.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wires));
    }
    this.camera.position.set(0, 1.7, 4);
  }

  setMode(m: StreetMode) {
    this.mode = m;
    this.applyMode();
  }
  private applyMode() {
    const m = this.mode;
    const skyT = { day: '#5aa8ff', eve: '#3a2a6a', night: '#05051a' }[m];
    const skyB = { day: '#cfe8ff', eve: '#ff9a5a', night: '#1a1035' }[m];
    this.sky.uniforms.top!.value.set(skyT);
    this.sky.uniforms.bot!.value.set(skyB);
    this.fog.color.set({ day: '#bcd8f0', eve: '#7a4a6a', night: '#0a0820' }[m]);
    this.fog.near = m === 'night' ? 10 : 20;
    this.fog.far = m === 'night' ? 55 : 80;
    this.hemi.intensity = { day: 1.3, eve: 0.7, night: 0.25 }[m];
    this.sun.intensity = { day: 1.6, eve: 0.6, night: 0.05 }[m];
    this.sun.color.set(m === 'eve' ? '#ffb070' : '#ffffff');
    // 夜ほど、お店の明かり（絵の明るい所）が光る
    for (const f of this.facadeMats) f.emissiveIntensity = { day: 0.15, eve: 0.45, night: 0.85 }[m];
    this.bulbs.color.set(m === 'day' ? '#a08060' : '#ffb060');
  }

  update(dt: number) {
    this.t += dt;
    // ゆっくり前へ進む。通りすぎた区画は、いちばん奥へまわす
    this.z -= dt * 1.4;
    const cam = this.camera;
    cam.position.set(Math.sin(this.t * 0.25) * 0.35, 1.7 + Math.sin(this.t * 1.9) * 0.025, this.z);
    cam.lookAt(Math.sin(this.t * 0.2) * 0.6, 2.1, this.z - 12);
    for (const b of this.blocks) if (b.position.z > this.z + this.SEG * 2) b.position.z -= this.COUNT * this.SEG;
  }
}

type Tween = { t0: number; dur: number; fn: (k: number) => void; done?: () => void };

export class Lcd3D {
  private renderer: THREE.WebGLRenderer;
  private street: Street;
  private streetPass: RenderPass;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, VW / VH, 0.1, 200);
  private composer: EffectComposer;
  private loader = new THREE.TextureLoader();
  private tex = new Map<string, Promise<THREE.Texture>>();
  private bg: THREE.Mesh[] = [];
  private bgFront = 0;
  private chars: Chara[] = [];
  private sparks: Particles;
  private flakes: Flakes;
  private petals: Flakes;
  private tweens: Tween[] = [];
  private t = 0;
  private ambient: Ambient = 'none';
  private shakeAmp = 0;
  private zoom = 1;
  private flashMesh: THREE.Mesh;
  private speed: THREE.Mesh;
  private rays: THREE.Mesh;
  private dot = dotTex();
  private camTarget = new THREE.Vector3();
  private extraTimer = 0;

  /** 台の WebGL を借りて、液晶の絵を1枚の画像（テクスチャ）に描く。台の画面にその画像を貼る */
  constructor(renderer: THREE.WebGLRenderer, facades: string[]) {
    this.renderer = renderer;
    this.camera.position.set(0, 0, CAM_Z);
    const rt = new THREE.WebGLRenderTarget(704, 528, { type: THREE.HalfFloatType });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.renderToScreen = false;
    this.composer.setPixelRatio(1);
    this.composer.setSize(704, 528);
    this.street = new Street(facades);
    this.streetPass = new RenderPass(this.street.scene, this.street.camera);
    this.streetPass.enabled = false;
    this.composer.addPass(this.streetPass);
    const main = new RenderPass(this.scene, this.camera);
    this.mainPass = main;
    this.composer.addPass(main);
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(352, 264), 0.5, 0.5, 0.82));
    // 背景2枚（切りかえのときに重ねる）
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
      m.position.z = -6;
      m.renderOrder = 0;
      this.scene.add(m);
      this.bg.push(m);
    }
    this.sparks = new Particles(3000, this.dot);
    this.scene.add(this.sparks.points);
    this.flakes = new Flakes(260, canvasTex(32, 48, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 32, 48); }));
    this.scene.add(this.flakes.mesh);
    this.petals = new Flakes(120, canvasTex(64, 64, (g) => {
      g.fillStyle = '#fff';
      g.beginPath(); g.ellipse(32, 32, 26, 14, 0.5, 0, Math.PI * 2); g.fill();
    }));
    this.scene.add(this.petals.mesh);
    // 集中線・光の筋・画面の光
    const quad = (fs: string, z: number, order: number, extra: Record<string, THREE.IUniform> = {}) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(VW * 1.6, VH * 1.6), new THREE.ShaderMaterial({
        uniforms: { time: { value: 0 }, amt: { value: 0 }, color: { value: new THREE.Color(1, 1, 1) }, mode: { value: 0 }, ...extra },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
        fragmentShader: fs, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      m.position.z = z;
      m.renderOrder = order;
      m.visible = false;
      this.scene.add(m);
      return m;
    };
    this.rays = quad(`uniform float time; uniform float amt; uniform vec3 color; uniform float mode; varying vec2 vUv;
      vec3 hue(float h){ return clamp(abs(mod(h*6.0+vec3(0.,4.,2.),6.)-3.)-1.,0.,1.); }
      void main(){ vec2 d = vUv - 0.5; d.x *= 1.333; float a = atan(d.y, d.x); float r = length(d);
        float s = smoothstep(0.35, 0.5, abs(fract(a / 6.2832 * 18.0 + time * 0.06) - 0.5) * 2.0);
        vec3 c = mode > 0.5 ? hue(fract(a / 6.2832 + time * 0.1)) : color;
        gl_FragColor = vec4(c * s * amt * smoothstep(0.75, 0.05, r) * 0.6, 1.0); }`, -3, 1);
    this.speed = quad(`uniform float time; uniform float amt; uniform vec3 color; uniform float mode; varying vec2 vUv;
      float h1(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
      void main(){ float line = 0.0;
        if (mode < 0.5) { vec2 d = vUv - 0.5; d.x *= 1.333; float a = atan(d.y, d.x); float r = length(d);
          float id = floor((a + 3.1416) / 6.2832 * 140.0); float rn = h1(id);
          line = step(0.45, rn) * smoothstep(0.12, 0.55, r) * step(fract(r * 1.6 - time * (2.0 + rn * 3.0) + rn), 0.55);
        } else { float id = floor(vUv.y * 110.0); float rn = h1(id);
          line = step(0.5, rn) * step(fract(vUv.x * 0.9 + time * (2.5 + rn * 4.0) + rn), 0.25 + rn * 0.3); }
        gl_FragColor = vec4(color * line * amt, 1.0); }`, 2.5, 6);
    this.flashMesh = new THREE.Mesh(new THREE.PlaneGeometry(VW * 2, VH * 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
    this.flashMesh.position.z = 4;
    this.flashMesh.renderOrder = 9;
    this.scene.add(this.flashMesh);
    // 画面のふちを少し暗く（映画っぽく）
    const vig = new THREE.Mesh(new THREE.PlaneGeometry(VW * 1.02, VH * 1.02), new THREE.MeshBasicMaterial({
      map: canvasTex(256, 192, (g) => {
        const r = g.createRadialGradient(128, 96, 40, 128, 96, 170);
        r.addColorStop(0, 'rgba(0,0,0,0)');
        r.addColorStop(1, 'rgba(0,0,0,0.55)');
        g.fillStyle = r;
        g.fillRect(0, 0, 256, 192);
      }), transparent: true, depthWrite: false,
    }));
    vig.position.z = 0.01;
    vig.renderOrder = 8;
    this.scene.add(vig);
  }
  private mainPass!: RenderPass;

  /** 液晶の絵（毎フレーム、台が呼ぶ） */
  get texture() { return this.composer.readBuffer.texture; }

  /** 通常時: 3D の商店街（昼・夕方・夜）。null で消す（画像の背景にもどる） */
  setStreet(mode: StreetMode | null) {
    this.street.setMode(mode ?? 'eve');
    const on = mode !== null;
    this.streetPass.enabled = on;
    this.mainPass.clear = !on;
    for (const b of this.bg) b.visible = !on;
  }

  load(url: string): Promise<THREE.Texture> {
    let p = this.tex.get(url);
    if (!p) {
      p = this.loader.loadAsync(url).then((t) => { t.colorSpace = THREE.SRGBColorSpace; return t; });
      this.tex.set(url, p);
    }
    return p;
  }
  preload(urls: string[]) { for (const u of urls) void this.load(u); }

  private tween(dur: number, fn: (k: number) => void): Promise<void> {
    return new Promise((res) => this.tweens.push({ t0: this.t, dur, fn, done: res }));
  }
  wait(ms: number) { return this.tween(ms / 1000, () => {}); }

  // ---------- 場面 ----------
  /** 背景を切りかえる（ゆっくり重ねる）。キャラも入れかえる */
  async setStage(bgUrl: string, chars: { url: string; x: number; h?: number; z?: number }[], ambient: Ambient) {
    const [bt, ...cts] = await Promise.all([this.load(bgUrl), ...chars.map((c) => this.load(c.url))]);
    const next = this.bg[1 - this.bgFront]!;
    const prev = this.bg[this.bgFront]!;
    const img = bt.image as HTMLImageElement;
    const ar = img.width / img.height;
    // z=-6 で画面をおおう大きさ（少し大きめ。カメラが動いても切れないように）
    const k = (CAM_Z + 6) / CAM_Z * 1.18;
    const w = Math.max(VW * k, VH * k * ar);
    next.scale.set(w, w / ar, 1);
    (next.material as THREE.MeshBasicMaterial).map = bt;
    (next.material as THREE.MeshBasicMaterial).needsUpdate = true;
    next.renderOrder = 0.5;
    prev.renderOrder = 0;
    this.bgFront = 1 - this.bgFront;
    void this.tween(0.7, (q) => {
      (next.material as THREE.MeshBasicMaterial).opacity = q;
      if (q >= 1) (prev.material as THREE.MeshBasicMaterial).opacity = 0;
    });
    // キャラ: 古い方は下へ消え、新しい方は下からはね上がる
    const old = this.chars;
    this.chars = [];
    for (const c of old) {
      const y0 = c.g.position.y;
      void this.tween(0.35, (q) => { c.g.position.y = y0 - easeInOut(q) * 2; c.set('opacity', 1 - q); }).then(() => this.scene.remove(c.g));
    }
    chars.forEach((c, i) => {
      const ch = new Chara(cts[i]!, c.h ?? 4.6);
      ch.baseX = c.x;
      ch.size = c.h ?? 4.6;
      ch.baseY = -VH / 2 - 0.1;
      ch.baseZ = c.z ?? 0.4 + i * 0.1;
      ch.g.position.set(ch.baseX, ch.baseY - 3, ch.baseZ);
      this.scene.add(ch.g);
      this.chars.push(ch);
      void this.tween(0.55, (q) => { ch.g.position.y = ch.baseY - 3 * (1 - backOut(q)); });
    });
    this.ambient = ambient;
  }

  /** メインのキャラだけを、別のポーズにすばやく入れかえる（ぱっと光って） */
  async swapChar(url: string, i = 0) {
    const c = this.chars[i];
    if (!c) return;
    const t = await this.load(url);
    const n = new Chara(t, c.size);
    n.baseX = c.baseX; n.baseY = c.baseY; n.baseZ = c.baseZ; n.size = c.size;
    n.g.position.set(c.baseX, c.baseY, c.baseZ);
    this.scene.remove(c.g);
    this.scene.add(n.g);
    this.chars[i] = n;
    n.set('flash', 1);
    void this.tween(0.35, (q) => n.set('flash', 1 - q));
    void this.jump(i, 0.6);
  }

  /** キャラがはねる（つぶれてから伸びる） */
  jump(i = 0, h = 1) {
    const c = this.chars[i];
    if (!c) return Promise.resolve();
    return this.tween(0.55, (q) => {
      const y = Math.sin(Math.PI * q) * h;
      const sq = q < 0.15 ? 1 - q / 0.15 * 0.18 : q > 0.85 ? 0.82 + (q - 0.85) / 0.15 * 0.18 : 1.06;
      c.g.position.y = c.baseY + y;
      c.g.scale.set(2 - sq, sq, 1);
    });
  }
  /** キャラが震える（驚き・ため） */
  tremble(i = 0, ms = 600) {
    const c = this.chars[i];
    if (!c) return Promise.resolve();
    return this.tween(ms / 1000, (q) => { c.g.position.x = c.baseX + (q < 1 ? rand(-0.05, 0.05) : 0); });
  }
  aura(color: THREE.ColorRepresentation, on: boolean, i = 0) {
    const c = this.chars[i];
    if (!c) return;
    c.auraMat.uniforms.tint!.value = new THREE.Color(color);
    const a0 = c.auraMat.uniforms.aura!.value as number;
    void this.tween(0.3, (q) => { c.auraMat.uniforms.aura!.value = lerp(a0, on ? 0.9 : 0, q); });
  }

  // ---------- 効果 ----------
  flash(color: THREE.ColorRepresentation = 0xffffff, ms = 350, peak = 0.9) {
    const m = this.flashMesh.material as THREE.MeshBasicMaterial;
    m.color = new THREE.Color(color);
    return this.tween(ms / 1000, (q) => { m.opacity = (q < 0.15 ? q / 0.15 : 1 - (q - 0.15) / 0.85) * peak; });
  }
  shake(amp = 0.15, ms = 400) {
    this.shakeAmp = Math.max(this.shakeAmp, amp);
    return this.tween(ms / 1000, (q) => { if (q >= 1) this.shakeAmp = 0; else this.shakeAmp = amp * (1 - q); });
  }
  punch(z = 1.15, ms = 500) {
    return this.tween(ms / 1000, (q) => { this.zoom = q < 0.2 ? lerp(1, z, q / 0.2) : lerp(z, 1, easeInOut((q - 0.2) / 0.8)); });
  }
  speedLines(color: THREE.ColorRepresentation, ms: number, horizontal = false, peak = 0.9) {
    const m = this.speed.material as THREE.ShaderMaterial;
    m.uniforms.color!.value = new THREE.Color(color);
    m.uniforms.mode!.value = horizontal ? 1 : 0;
    this.speed.visible = true;
    return this.tween(ms / 1000, (q) => {
      m.uniforms.amt!.value = (q < 0.1 ? q / 0.1 : q > 0.8 ? (1 - q) / 0.2 : 1) * peak;
      if (q >= 1) this.speed.visible = false;
    });
  }
  /** 光の筋（後ろで回る）。rainbow でにじ色 */
  raysOn(color: THREE.ColorRepresentation | 'rainbow', ms = 0, peak = 1) {
    const m = this.rays.material as THREE.ShaderMaterial;
    m.uniforms.mode!.value = color === 'rainbow' ? 1 : 0;
    if (color !== 'rainbow') m.uniforms.color!.value = new THREE.Color(color);
    this.rays.visible = true;
    const a0 = m.uniforms.amt!.value as number;
    void this.tween(0.4, (q) => { m.uniforms.amt!.value = lerp(a0, peak, q); });
    if (ms) setTimeout(() => this.raysOff(), ms);
  }
  raysOff() {
    const m = this.rays.material as THREE.ShaderMaterial;
    const a0 = m.uniforms.amt!.value as number;
    void this.tween(0.5, (q) => { m.uniforms.amt!.value = lerp(a0, 0, q); if (q >= 1) this.rays.visible = false; });
  }
  burst(x: number, y: number, color: THREE.ColorRepresentation, n = 120, speed = 5, o: { c2?: THREE.ColorRepresentation; grav?: number; life?: number; size?: number } = {}) {
    this.sparks.burst(x, y, 1.5, new THREE.Color(color).multiplyScalar(1.6), n, speed, { ...o, c2: o.c2 !== undefined ? new THREE.Color(o.c2).multiplyScalar(1.6) : undefined });
  }
  /** 衝撃の輪 */
  shock(x: number, y: number, color: THREE.ColorRepresentation, size = 6) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: canvasTex(256, 256, (g) => {
        const r = g.createRadialGradient(128, 128, 80, 128, 128, 128);
        r.addColorStop(0, 'rgba(255,255,255,0)');
        r.addColorStop(0.7, 'rgba(255,255,255,1)');
        r.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = r;
        g.fillRect(0, 0, 256, 256);
      }), color: new THREE.Color(color), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    }));
    m.position.set(x, y, 2);
    m.renderOrder = 7;
    this.scene.add(m);
    return this.tween(0.6, (q) => { m.scale.setScalar(0.3 + easeOut(q) * size); (m.material as THREE.MeshBasicMaterial).opacity = 1 - q; }).then(() => this.scene.remove(m));
  }
  confetti(n = 160) {
    const cols = ['#ff8fd0', '#ffe066', '#7cf0b8', '#7cbcff', '#c9a2ff', '#ffffff', '#ff6b6b'];
    for (let i = 0; i < n; i++) {
      this.flakes.add(new THREE.Vector3(rand(-VW / 2, VW / 2) * 1.1, VH / 2 + rand(0.2, 2.5), rand(-1, 2)), new THREE.Vector3(rand(-0.3, 0.3), rand(-2.2, -1.2), 0), rand(0.09, 0.15), new THREE.Color(cols[i % cols.length]!), rand(3, 5), 1.5);
    }
  }
  /** 花火（上の方で開く） */
  firework(x = rand(-3, 3), y = rand(0.8, 2.4), color?: THREE.ColorRepresentation) {
    const cs = ['#ffd24a', '#ff6fcf', '#6fd3ff', '#8dff9a', '#ffffff'];
    const c = color ?? cs[Math.floor(Math.random() * cs.length)]!;
    this.sparks.burst(x, y, -3, new THREE.Color(c).multiplyScalar(1.8), 180, 3.6, { life: 1.6, size: 0.14, grav: -0.9, c2: new THREE.Color('#ffffff').multiplyScalar(1.5), flat: 1 });
  }
  /**
   * 筆文字の大きな文字（「好機」「合体」など）。叩きつけて、揺れて、消える。
   * color: gold / red / white / rainbow / purple
   */
  async kanji(text: string, o: { color?: string; size?: number; y?: number; ms?: number } = {}) {
    await loadBrushFont();
    const size = o.size ?? 2.2;
    const col = o.color ?? 'gold';
    const px = 220;
    const lines = text.split('\n');
    const tex = canvasTex(Math.ceil(px * Math.max(...lines.map((l) => l.length)) * 1.05 + 60), Math.ceil(px * 1.15 * lines.length + 40), (g) => {
      const W = g.canvas.width;
      g.font = `${px}px "${BRUSH}", serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      lines.forEach((l, i) => {
        const y = 20 + px * 0.58 + i * px * 1.12;
        g.lineJoin = 'round';
        g.strokeStyle = '#000';
        g.lineWidth = 26;
        g.strokeText(l, W / 2, y);
        const lg = g.createLinearGradient(0, y - px / 2, 0, y + px / 2);
        const cs = col === 'red' ? ['#fff0f0', '#ff3b3b', '#8a0010'] : col === 'white' ? ['#ffffff', '#e8e8f0', '#9a9ab0'] : col === 'purple' ? ['#ffe8ff', '#c56bff', '#4a0a7a'] : col === 'rainbow' ? ['#ff8fd0', '#ffe066', '#7cf0b8', '#7cbcff'] : ['#fffbe0', '#ffd24a', '#a6640a'];
        cs.forEach((c, k) => lg.addColorStop(k / (cs.length - 1), c));
        g.fillStyle = lg;
        g.shadowColor = col === 'red' ? '#ff2040' : col === 'purple' ? '#c56bff' : '#ffd24a';
        g.shadowBlur = 30;
        g.fillText(l, W / 2, y);
      });
    });
    const img = tex.image as HTMLCanvasElement;
    const ar = img.width / img.height;
    const h = size * lines.length;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(h * ar, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
    m.position.set(0, o.y ?? 0.3, 2.4);
    m.renderOrder = 8;
    this.scene.add(m);
    void this.shake(0.18, 350);
    this.burst(0, o.y ?? 0.3, col === 'red' ? '#ff3b3b' : '#ffd24a', 90, 5);
    await this.tween(0.32, (q) => { m.scale.setScalar(lerp(2.6, 1, backOut(q))); (m.material as THREE.MeshBasicMaterial).opacity = Math.min(1, q * 3); });
    await this.wait(o.ms ?? 900);
    await this.tween(0.25, (q) => { (m.material as THREE.MeshBasicMaterial).opacity = 1 - q; m.scale.setScalar(1 + q * 0.3); });
    this.scene.remove(m);
  }

  /** 顔のアップのカットイン: キャラの上半分を大きく、斜めの帯と横の集中線。右からすべりこむ */
  async faceCut(url: string, color: string, ms = 1300) {
    const t0 = await this.load(url);
    const t = t0.clone();
    t.needsUpdate = true;
    t.repeat.set(1, 0.55);
    t.offset.set(0, 0.45);
    const img = t0.image as HTMLImageElement;
    const ar = img.width / (img.height * 0.55);
    const band = new THREE.Mesh(new THREE.PlaneGeometry(VW * 1.6, VH * 0.9), new THREE.MeshBasicMaterial({
      map: canvasTex(256, 128, (g) => {
        const lg = g.createLinearGradient(0, 0, 256, 0);
        const cs = color === 'rainbow' ? ['#ff8fd0', '#ffe066', '#7cf0b8', '#7cbcff'] : [color, '#000000', color];
        cs.forEach((c, i) => lg.addColorStop(i / (cs.length - 1), c));
        g.fillStyle = lg;
        g.fillRect(0, 0, 256, 128);
      }), transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false,
    }));
    band.rotation.z = -0.18;
    band.position.z = 2.2;
    band.renderOrder = 6.4;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(6.2 * ar, 6.2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
    face.renderOrder = 6.6;
    this.scene.add(band, face);
    void this.speedLines('#ffffff', ms + 300, true, 0.9);
    void this.flash(color === 'rainbow' ? '#ffffff' : color, 220, 0.6);
    void this.shake(0.12, 300);
    await this.tween((ms + 300) / 1000, (q) => {
      const k = q * (ms + 300) / 1000;
      band.scale.set(Math.min(1, k * 5), 1, 1);
      face.position.set(k < 0.2 ? lerp(9, 0.8, easeOut(k / 0.2)) : k < ms / 1000 ? lerp(0.8, 0.4, (k - 0.2) / (ms / 1000)) : lerp(0.4, -10, ((k - ms / 1000) / 0.3) ** 2), -0.2, 2.6);
    });
    this.scene.remove(band, face);
  }

  /** ミニキャラ予告: ちいさな仲間が、ぴょこぴょこ跳ねながら液晶の下を横切る */
  async miniParade(urls: string[], gold = false) {
    const texs = await Promise.all(urls.map((u) => this.load(u)));
    const list = texs.map((t, i) => {
      const img = t.image as HTMLImageElement;
      const ar = img.width / img.height;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.5 * ar, 1.5), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
      m.renderOrder = 6;
      this.scene.add(m);
      return { m, d: i * 0.16, ph: rand(0, 6) };
    });
    await this.tween(2.2, (q) => {
      for (const it of list) {
        const k = clamp01((q * 2.2 - it.d) / 1.6);
        it.m.position.set(lerp(-6, 6, k), -2.2 + Math.abs(Math.sin(k * 18 + it.ph)) * 0.35, 2.2);
        it.m.rotation.z = Math.sin(k * 18 + it.ph) * 0.12;
        if (gold && Math.random() < 0.3) this.sparks.add(it.m.position.x, it.m.position.y + 0.5, 2.2, 0, 0.5, 0, new THREE.Color('#ffd24a').multiplyScalar(1.6), 0.6, 0.12);
      }
    });
    for (const it of list) this.scene.remove(it.m);
  }

  /** 群予告: アイテムが奥から手前へ、回りながら飛んでくる */
  async itemRush(urls: string[], n = 26) {
    const texs = await Promise.all(urls.map((u) => this.load(u)));
    const g = new THREE.Group();
    g.renderOrder = 3;
    this.scene.add(g);
    const list = Array.from({ length: n }, (_, i) => {
      const t = texs[i % texs.length]!;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
      m.scale.setScalar(rand(0.7, 1.3));
      g.add(m);
      return { m, x: rand(-4.5, 4.5), y: rand(-3, 3), d: rand(0, 0.7), sp: rand(5, 8) };
    });
    await this.tween(1.9, (q) => {
      for (const it of list) {
        const k = clamp01((q * 1.9 - it.d) / 1.1);
        it.m.visible = k > 0 && k < 1;
        it.m.position.set(it.x * (0.4 + k), it.y * (0.4 + k), lerp(-18, 7, k));
        it.m.rotation.set(k * 3, k * it.sp, k * 2);
      }
    });
    this.scene.remove(g);
  }
  /** 大きな絵柄（7など）が奥から回りながら飛び出す */
  async bigSymbol(url: string, color: THREE.ColorRepresentation | 'rainbow' = '#ffd24a', hold = 900) {
    const t = await this.load(url);
    const img = t.image as HTMLImageElement;
    const ar = img.width / img.height;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(3 * ar, 3), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    m.renderOrder = 6;
    this.scene.add(m);
    this.raysOn(color, hold + 1200, 1.2);
    await this.tween(0.9, (q) => { const e = easeOut(q); m.position.set(0, 0.2, lerp(-25, 1.5, e)); m.rotation.y = (1 - e) * Math.PI * 6; });
    this.flash('#ffffff', 300, 0.7);
    this.shock(0, 0.2, color === 'rainbow' ? '#ffffff' : color, 9);
    this.burst(0, 0.2, color === 'rainbow' ? '#ff8fd0' : color, 220, 7, { c2: '#ffffff' });
    void this.shake(0.2, 400);
    await this.tween(hold / 1000, (q) => { m.scale.setScalar(1 + Math.sin(q * Math.PI * 4) * 0.03); });
    await this.tween(0.3, (q) => { (m.material as THREE.MeshBasicMaterial).opacity = 1 - q; m.scale.setScalar(1 + q * 0.5); });
    this.scene.remove(m);
  }
  /** 上乗せ: 2つのアイテムが左右からぶつかって、大きなアイテムに合体 */
  async merge(urlA: string, urlC: string, color: THREE.ColorRepresentation = '#ffd24a') {
    const [ta, tc] = await Promise.all([this.load(urlA), this.load(urlC)]);
    const mk = (t: THREE.Texture, s: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
      m.renderOrder = 6;
      this.scene.add(m);
      return m;
    };
    const a = mk(ta, 1.6);
    const b = mk(ta, 1.6);
    void this.speedLines('#ffffff', 600, false, 0.5);
    await this.tween(0.45, (q) => {
      const e = q * q;
      a.position.set(lerp(-5, -0.3, e), 0.3 + Math.sin(q * Math.PI) * 0.8, 1.5);
      b.position.set(lerp(5, 0.3, e), 0.3 + Math.sin(q * Math.PI) * 0.8, 1.5);
      a.rotation.z = q * 4; b.rotation.z = -q * 4;
    });
    this.scene.remove(a, b);
    this.flash('#fff6c8', 260, 0.8);
    void this.shock(0, 0.3, color, 7);
    this.burst(0, 0.3, color, 160, 6, { c2: '#ffffff' });
    void this.shake(0.12, 300);
    const c = mk(tc, 2.4);
    c.position.set(0, 0.3, 1.6);
    await this.tween(0.5, (q) => { c.scale.setScalar(backOut(q)); c.rotation.y = (1 - q) * Math.PI * 2; });
    await this.wait(500);
    await this.tween(0.3, (q) => { (c.material as THREE.MeshBasicMaterial).opacity = 1 - q; c.position.y = 0.3 + q * 1.2; });
    this.scene.remove(c);
  }
  /** カットイン: 横の集中線、斜めの帯、キャラが左から飛びこむ */
  async cutin(url: string, color: string) {
    const t = await this.load(url);
    const img = t.image as HTMLImageElement;
    const ar = img.width / img.height;
    const band = new THREE.Mesh(new THREE.PlaneGeometry(VW * 1.4, 2.6), new THREE.MeshBasicMaterial({
      map: canvasTex(512, 128, (g) => {
        const lg = g.createLinearGradient(0, 0, 512, 0);
        const cs = color === 'rainbow' ? ['#ff8fd0', '#ffe066', '#7cf0b8', '#7cbcff', '#c9a2ff'] : [color, '#ffffff', color];
        cs.forEach((c, i) => lg.addColorStop(i / (cs.length - 1), c));
        g.fillStyle = lg;
        g.fillRect(0, 10, 512, 108);
        g.fillStyle = '#fff';
        g.fillRect(0, 0, 512, 10);
        g.fillRect(0, 118, 512, 10);
      }), transparent: true, depthWrite: false, toneMapped: false,
    }));
    band.rotation.z = 0.12;
    band.position.set(0, -0.2, 2.6);
    band.renderOrder = 6.5;
    const ch = new THREE.Mesh(new THREE.PlaneGeometry(4.2 * ar, 4.2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
    ch.renderOrder = 7;
    this.scene.add(band, ch);
    void this.speedLines('#ffffff', 1500, true, 0.8);
    this.flash(color === 'rainbow' ? '#ffffff' : color, 250, 0.5);
    await this.tween(1.5, (q) => {
      band.scale.set(q < 0.12 ? q / 0.12 : 1, q > 0.85 ? 1 - (q - 0.85) / 0.15 : 1, 1);
      const x = q < 0.2 ? lerp(-9, -1.6, easeOut(q / 0.2)) : q < 0.8 ? lerp(-1.6, -1.2, (q - 0.2) / 0.6) : lerp(-1.2, 9, ((q - 0.8) / 0.2) ** 2);
      ch.position.set(x, -0.6, 2.8);
      ch.scale.set(q < 0.2 ? 1.25 - easeOut(q / 0.2) * 0.25 : 1, 1, 1);
    });
    this.scene.remove(band, ch);
  }
  /** 画面がいきなり暗くなる（暗転） */
  dark(ms = 600) {
    const m = this.flashMesh.material as THREE.MeshBasicMaterial;
    m.color = new THREE.Color('#000000');
    return this.tween(ms / 1000, (q) => { m.opacity = q < 0.1 ? 1 : 1 - (q - 0.1) / 0.9; });
  }

  // ---------- 毎フレーム ----------
  update(dt: number) {
    this.t += dt;
    const t = this.t;
    // 進行中の動き
    const now = this.tweens;
    this.tweens = [];
    for (const tw of now) {
      const k = tw.dur > 0 ? (t - tw.t0) / tw.dur : 1;
      tw.fn(Math.min(1, k));
      if (k >= 1) tw.done?.();
      else this.tweens.push(tw);
    }
    // カメラ: ゆっくり漂う＋揺れ＋ズーム
    const sx = this.shakeAmp ? rand(-1, 1) * this.shakeAmp : 0;
    const sy = this.shakeAmp ? rand(-1, 1) * this.shakeAmp : 0;
    this.camera.position.set(Math.sin(t * 0.21) * 0.18 + sx, Math.sin(t * 0.17) * 0.12 + sy, CAM_Z / this.zoom);
    this.camTarget.set(Math.sin(t * 0.21) * 0.06, Math.sin(t * 0.17) * 0.04, 0);
    this.camera.lookAt(this.camTarget);
    for (const c of this.chars) c.set('time', t);
    (this.rays.material as THREE.ShaderMaterial).uniforms.time!.value = t;
    (this.speed.material as THREE.ShaderMaterial).uniforms.time!.value = t;
    this.ambientTick(dt);
    this.sparks.update(dt);
    this.flakes.update(dt, t);
    this.petals.update(dt, t);
    if (this.streetPass.enabled) this.street.update(dt);
    this.composer.render();
  }

  private ambientTick(dt: number) {
    const a = this.ambient;
    const r = Math.random();
    const X = () => rand(-VW / 2, VW / 2) * 1.2;
    if (a === 'petal' && r < dt * 8) this.petals.add(new THREE.Vector3(X(), VH / 2 + 0.5, rand(-3, 2)), new THREE.Vector3(rand(0.2, 0.6), rand(-0.9, -0.5), 0), rand(0.12, 0.2), new THREE.Color('#ffc4dd'), 9);
    if (a === 'dust' && r < dt * 14) this.sparks.add(X(), rand(-3, 2), rand(-4, 1), rand(-0.05, 0.05), rand(0.05, 0.2), 0, new THREE.Color('#ffd9a0'), rand(3, 6), rand(0.05, 0.1), { drag: 0, tw: rand(1, 3) });
    if (a === 'firefly' && r < dt * 10) this.sparks.add(X(), rand(-3, 1), rand(-4, 1), rand(-0.2, 0.2), rand(0.05, 0.25), 0, new THREE.Color('#d8ff8a').multiplyScalar(1.4), rand(3, 6), rand(0.08, 0.14), { drag: 0, tw: rand(2, 5) });
    if (a === 'flour' && r < dt * 18) this.sparks.add(X(), rand(-3, 3), rand(-3, 1), rand(-0.1, 0.1), rand(-0.1, 0.1), 0, new THREE.Color('#ffffff'), rand(2, 4), rand(0.04, 0.08), { drag: 0, tw: rand(3, 8) });
    if (a === 'gold' && r < dt * 40) this.sparks.add(X(), -VH / 2, rand(-3, 2), rand(-0.2, 0.2), rand(1, 2.5), 0, new THREE.Color('#ffd24a').multiplyScalar(1.6), rand(2, 3), rand(0.08, 0.16), { drag: 0, tw: rand(4, 10) });
    if (a === 'mystic' && r < dt * 12) this.sparks.add(X(), rand(-3, 2), rand(-4, 1), 0, rand(0.1, 0.4), 0, new THREE.Color('#b8a0ff').multiplyScalar(1.3), rand(3, 5), rand(0.06, 0.12), { drag: 0, tw: rand(2, 4) });
    if (a === 'storm' && r < dt * 60) this.flakes.add(new THREE.Vector3(X(), VH / 2 + 0.5, rand(-2, 2)), new THREE.Vector3(-0.6, -9, 0), 0.04, new THREE.Color('#a9c4ff'), 1, 0);
    this.extraTimer -= dt;
    if (this.extraTimer <= 0) {
      if (a === 'festival') { this.firework(rand(-3.5, 3.5), rand(1, 2.6)); this.extraTimer = rand(0.7, 1.6); }
      else if (a === 'storm') { if (Math.random() < 0.4) void this.flash('#c9b6ff', 220, 0.55); this.extraTimer = rand(1.5, 3.5); }
      else this.extraTimer = 1;
    }
  }
}
