"""画像生成した職人通りのアトラスを切り出し、盤面の 2:1 投影に合わせる。"""
import json

import numpy as np
from PIL import Image
from scipy import ndimage

import build_shops as walls
from check_angles import bottom_slopes

ISO, RAW = walls.OUT, walls.RAW
SHOPS = ['dye', 'hardware', 'pottery', 'bamboo']
OWNERS = ['ai', 'ren', 'sue', 'take']


def sprites(key, cols, rows):
    src = Image.open(RAW / f'craft-{key}.png').convert('RGBA')
    rgba = np.array(src)
    labels, _ = ndimage.label(rgba[:, :, 3] > 10)
    groups = [[] for _ in range(cols * rows)]
    # 足や煙が枠をまたいでも欠けないよう、連結領域単位で振り分ける。
    for label, bounds in enumerate(ndimage.find_objects(labels), 1):
        if bounds is None:
            continue
        yy, xx = bounds
        if (xx.stop - xx.start) * (yy.stop - yy.start) < 12:
            continue
        col = int((xx.start + xx.stop) * .5 / src.width * cols)
        row = int((yy.start + yy.stop) * .5 / src.height * rows)
        groups[row * cols + col].append(label)
    for group in groups:
        alpha = np.where(np.isin(labels, group), rgba[:, :, 3], 0).astype('uint8')
        im = src.copy()
        im.putalpha(Image.fromarray(alpha))
        yield im.crop(im.getbbox())


def furniture(im, name, span, meta):
    mask = np.asarray(im)[:, :, 3] > 128
    yy, xx = np.where(mask)
    foot = float(np.median(xx[yy >= yy.max() - 2]))
    left, right = bottom_slopes(mask)
    # 箱・台・棚の足を床の2軸に合わせる。縦の柱は垂直のまま動かす。
    if left and right and 7 < left < 50 and -50 < right < -7:
        xs = np.arange(im.width) - foot
        shifts = np.rint(xs * np.where(xs < 0, .5 - np.tan(np.radians(left)), -.5 - np.tan(np.radians(right)))).astype(int)
        shifts -= shifts.min()
        src = np.asarray(im)
        out = np.zeros((im.height + shifts.max(), im.width, 4), dtype='uint8')
        for x, dy in enumerate(shifts):
            out[dy:dy + im.height, x] = src[:, x]
        im = Image.fromarray(out)
    im = im.crop(im.getbbox())
    im.thumbnail((460, 490), Image.Resampling.LANCZOS)
    yy, xx = np.where(np.array(im)[:, :, 3] > 128)
    ax = float(np.median(xx[yy >= yy.max() - 2]) / im.width)
    # 接地する手前の角から左右の足までの距離で占有マスを割り振る。
    meta[name] = dict(ax=round(ax, 4), ay=round(float(yy.max() / im.height), 4),
                      s=round(64 * span / im.width, 5), W=round(span * (1 - ax), 3),
                      D=round(span * ax, 3), fixed=1)
    im.save(ISO / f'{name}.png', optimize=True)


def surfaces(key, wall, floor, side, meta):
    size = 192
    tex = floor.resize((size, size)).convert('RGBA')
    tile = tex.transform((size, size // 2), Image.Transform.AFFINE, (1, -2, size/2, 1, 2, -size/2), Image.Resampling.BICUBIC)
    tile.save(ISO / f'{key}_floor_clean.png', optimize=True)
    for part, length in [('gx', 8), ('gy', 6), ('low', 8)]:
        door = (part == 'gx' and side == 'R') or (part == 'low' and side == 'L')
        short = part == 'low' or (part == 'gx' and side == 'R') or (part == 'gy' and key in ['dye', 'hardware'])
        h = walls.HL if short else walls.HT
        face = wall.crop((0, wall.height * 2 // 3, wall.width, wall.height)) if short else wall
        strips = [(0, 3), (5, 3)] if door else [(0, length)]
        for start, count in strips:
            direction = 'gy' if part == 'gy' else 'gx'
            canvas, origin = walls.render_wall(walls.strip(face, count, h), direction, count, h, 1 if part == 'low' else -1, (True, True), .82 if part == 'gy' else .97)
            walls.slices(canvas, origin, direction, start, count, f'sw_{key}_{part}_clean', meta)


def main():
    meta_file = ISO / 'box-meta.json'
    meta = json.loads(meta_file.read_text('utf-8'))
    atlas = Image.open(RAW / 'craft-textures.png')
    for i, key in enumerate(SHOPS + ['market']):
        for j, im in enumerate(sprites(key, 3, 3)):
            slot = ['work', 'display', 'front'][j // 3]
            span = (4.4 if key == 'market' else [3.2, 2.9, 2.35][j // 3])
            furniture(im, f'{key}_{slot}_{j % 3}', span, meta)
        if key != 'market':
            x0, x1 = atlas.width * i // 4 + 4, atlas.width * (i+1) // 4 - 4
            surfaces(key, atlas.crop((x0, 4, x1, atlas.height//2-4)),
                     atlas.crop((x0, atlas.height//2+4, x1, atlas.height-4)), 'LRLR'[i], meta)
    for i, im in enumerate(sprites('people', 4, 2)):
        im.thumbnail((480, 560) if i < 4 else (152, 192), Image.Resampling.LANCZOS)
        file = ISO.parent / f'{OWNERS[i]}_smile.png' if i < 4 else ISO / f'mini_{OWNERS[i-4]}.png'
        im.save(file, optimize=True)
    dressing = [('maple', 3.2), ('greens', 2.6), ('flowers', 2.4), ('dye_stock', 3.0),
                ('hardware_stock', 2.9), ('pottery_stock', 2.8), ('bamboo_stock', 2.2),
                ('bench', 2.5), ('lantern', 1.2)]
    for (name, span), im in zip(dressing, sprites('dressing', 3, 3), strict=True):
        furniture(im, f'craft_{name}', span, meta)
    meta_file.write_text(json.dumps(meta, ensure_ascii=False, indent=1), 'utf-8')


if __name__ == '__main__':
    main()
