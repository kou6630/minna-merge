// 生成した素材（public/assets）を読み込む。無いものは仮の絵を作って埋める。
import { Assets, Container, Graphics, Rectangle, Text, Texture } from 'pixi.js';
import type { Application } from 'pixi.js';
import { allKinds, chainOfKind, tierOfKind } from '@minna/shared';
import type { TexBank } from './board.ts';

export type Manifest = {
  items: Record<string, string>;
  customers: { key: string; src: string }[];
  owners: { key: string; src: string }[];
  icons: Record<string, string>;
  bg: Record<string, string>;
};

const EMPTY: Manifest = { items: {}, customers: [], owners: [], icons: {}, bg: {} };

/** アイテムやアイコンの絵を作り直したら上げる（ブラウザに前の絵が残っていても、新しい絵を読む） */
const ASSET_V = '20261201';

export async function loadManifest(): Promise<Manifest> {
  try {
    const r = await fetch('assets/manifest.json', { cache: 'no-cache' });
    if (!r.ok) return EMPTY;
    const m = (await r.json()) as Manifest;
    // 絵の住所に版を付ける
    const v = (o: Record<string, string> | undefined) => {
      if (o) for (const k of Object.keys(o)) if (o[k] && !o[k]!.includes('?')) o[k] = `${o[k]}?v=${ASSET_V}`;
    };
    for (const part of Object.values(m as unknown as Record<string, unknown>)) {
      if (part && typeof part === 'object' && !Array.isArray(part)) v(part as Record<string, string>);
    }
    return m;
  } catch {
    return EMPTY;
  }
}

const CHAIN_COLORS = [0xe8b765, 0xf59ac0, 0x7cc66b, 0xf7d046, 0x6fb3e0, 0xc9a0e8, 0xa0a8b0];

function placeholder(app: Application, kind: number): Texture {
  const c = new Container();
  const idx = Math.floor(kind / 100);
  const color = CHAIN_COLORS[idx % CHAIN_COLORS.length] ?? 0xcccccc;
  c.addChild(new Graphics().roundRect(0, 0, 96, 96, 24).fill(color).stroke({ width: 6, color: 0x4a2f1d }));
  const label = new Text({
    text: `${chainOfKind(kind).name}\n${tierOfKind(kind)}`,
    style: { fontSize: 22, fontWeight: '800', fill: 0x4a2f1d, align: 'center' },
  });
  label.anchor.set(0.5);
  label.position.set(48, 48);
  c.addChild(label);
  const t = app.renderer.generateTexture(c);
  c.destroy({ children: true });
  return t;
}

function plain(app: Application, color: number): Texture {
  const g = new Graphics().rect(0, 0, 64, 64).fill(color);
  const t = app.renderer.generateTexture(g);
  g.destroy();
  return t;
}

export async function loadTextures(app: Application, m: Manifest): Promise<TexBank> {
  const items = new Map<number, Texture>();
  await Promise.all(
    allKinds().map(async (kind) => {
      const src = m.items[kind];
      if (!src) return;
      try {
        items.set(kind, await Assets.load<Texture>(src));
      } catch {
        /* 仮の絵にする */
      }
    }),
  );
  const load = async (src: string | undefined, fallback: number) => {
    if (src) {
      try {
        return await Assets.load<Texture>(src);
      } catch {
        /* noop */
      }
    }
    return plain(app, fallback);
  };
  const owners = new Map<string, Texture>();
  await Promise.all(
    m.owners.map(async (o) => {
      try {
        owners.set(o.key, await Assets.load<Texture>(o.src));
      } catch {
        /* 絵なしで表示 */
      }
    }),
  );
  const ground = await load(m.bg.ground, 0xe9dcc4);
  const shutter = await load(m.bg.shutter, 0x8a8278);
  // マスのダンボール（閉じた箱・半開きの箱）
  const boxClosed = await load('assets/ui/box_closed.png', 0xc8954f);
  const boxOpen = await load('assets/ui/box_open.png', 0xc8954f);
  // 半開きの箱の手前の面（中のアイテムの前に重ねる。絵の下 48%）
  const maxStar = await load('assets/ui/maxstar.png', 0xff5fa8);
  const gift50 = await load('assets/ui/gift50.png', 0xe8407a);
  // シャボン玉（はじけるのは 6 コマ、横に並んだ1枚の絵）
  const loadFx = async (src: string) => {
    try {
      return await Assets.load<Texture>(src);
    } catch {
      return null;
    }
  };
  const bubble = await loadFx('assets/fx/bubble.png');
  const popSheet = await loadFx('assets/fx/bubble-pop.png');
  const bubblePop = popSheet
    ? Array.from({ length: 6 }, (_, i) => new Texture({ source: popSheet.source, frame: new Rectangle(i * popSheet.height, 0, popSheet.height, popSheet.height) }))
    : [];
  const boxFront = new Texture({ source: boxOpen.source, frame: new Rectangle(boxOpen.frame.x, boxOpen.frame.y + Math.round(boxOpen.height * 0.52), boxOpen.width, boxOpen.height - Math.round(boxOpen.height * 0.52)) });
  return {
    item(kind) {
      let t = items.get(kind);
      if (!t) {
        t = placeholder(app, kind);
        items.set(kind, t);
      }
      return t;
    },
    ground,
    shutter,
    boxClosed,
    boxOpen,
    boxFront,
    maxStar,
    gift50,
    bubble,
    bubblePop,
    owner(key) {
      return owners.get(key) ?? null;
    },
  };
}
