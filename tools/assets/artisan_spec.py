"""21〜25章（職人通り）の置き物を、型紙のシート（r26-*）として r5_spec.json に足す。

使い方: python -P tools/assets/artisan_spec.py
  今の絵（iso/<名前>.png）と box-meta.json から、床の大きさ（W×D マス）と高さ（型紙の px）を決める。
  床が gy 方向に長い物（W < D）は、右の壁ぎわ向きの「-side」シートに入れる。
  中身の説明は ARTISAN_PROMPTS（下）。説明がまだ無い物は入れない。
"""
import json
import sys
from pathlib import Path

from PIL import Image

HERE = Path(__file__).parent
ROOT = HERE.parents[1]
ISO = ROOT / "apps" / "client" / "public" / "assets" / "story" / "iso"
sys.stdout.reconfigure(encoding="utf-8")

NOBLUE = "背景の純青と同じ青色は物に使わない（藍色は暗い紺にする）"
ARTISAN_PROMPTS = {
    # 染物屋
    "dye_work_0": "藍染めの大きな木の桶。縄で巻いた木の樽に紺の染め液が入り、ふちに染めた布がかかる",
    "dye_work_1": "木の台に乗った大きな藍がめ2つ。かめのふちに紺の布がかかる",
    "dye_work_2": "銅の浅い染め槽が乗った黒い木の作業台。下に引き戸の収納",
    "dye_display_0": "紺の柄の反物を斜めに立てかけた3段の木の棚",
    "dye_display_1": "水色の手ぬぐいを畳んで積んだ2段の木の棚",
    "dye_display_2": "木の物干し台に青緑の絞り染めの布を3枚つるした物",
    "dye_front_0": "木の枠に紺の波柄ののれんを下げた店先の飾り",
    "dye_front_1": "木の枠に青緑の葉柄ののれんを下げた店先の飾り",
    "dye_front_2": "木の枠にえんじ色の桜柄ののれんを下げた店先の飾り",
    # 金物屋
    "hardware_work_0": "古い木の作業台。万力・かなづち・やすり・工具箱が乗る",
    "hardware_work_1": "明るい木の作業台に黒い金床が乗り、横に木の桶",
    "hardware_work_2": "赤い漆塗りの引き出しだんすの上に万力と油さし",
    "hardware_display_0": "金色のやかんがずらりと並ぶ4段の木の棚",
    "hardware_display_1": "黒い鉄のフライパンが並ぶ4段の木の棚",
    "hardware_display_2": "金色の小物（指輪・鍵・金具）を並べた4段の木の棚",
    "hardware_front_0": "銅のやかんの絵の看板を下げたA字の木の立て看板",
    "hardware_front_1": "黒いフライパンの絵の看板を下げたA字の木の立て看板",
    "hardware_front_2": "金色の鍵の絵の看板を下げたA字の木の立て看板",
    "craft_hardware_stock": "金色のやかんと鍋を並べた、小さな屋根付きの木の棚",
    # 陶器屋
    "pottery_front_0": "染付の皿と鉢を飾った細い木の格子の棚",
    "pottery_front_1": "青磁の茶わんを並べた3段の木のひな壇",
    "pottery_front_2": "大きな陶器の花びんとつぼを乗せた低い木の台。台に藍の布",
    "craft_pottery_stock": "素焼きのつぼと茶わんを並べた2段の木の横長の棚",
    # 竹細工屋
    "bamboo_front_0": "竹の枠の和紙の行灯（あかりがともる）",
    "bamboo_front_1": "竹かごを並べた3段のA字の木の棚",
    "bamboo_front_2": "竹の枠のついたて（すだれの格子）",
    "craft_bamboo_stock": "青竹をたくさん立てて入れた竹編みの大きな箱",
    # 職人市
    "market_work_0": "紺の布の屋根の屋台。台に藍染めの布と竹かご",
    "market_work_1": "水色と白のしまの屋根の屋台。台に布と竹かご",
    "market_work_2": "紺の桜柄ののれんを下げた屋台。台に布と竹かご",
    "market_display_0": "えんじ色の布の屋根の屋台。台にやかんと陶器の鉢",
    "market_display_1": "からし色と白のしまの屋根の屋台。台にやかんと陶器",
    "market_display_2": "白い布の屋根と赤い飾りの屋台。台にやかんと茶わん",
    "market_front_0": "2本の木の柱の間に、えんじ色と白の三角の旗を連ねて下げた飾り。青や紺は一切使わない",
    "market_front_1": "2本の木の柱に赤いちょうちんを3つ下げた飾り",
    "market_front_2": "木のアーチに赤と白の花を飾った入口",
    "craft_dye_stock": "えんじ色・茶色・からし色の手ぬぐいを干したA字の木の干し台。青や紺は一切使わない",
    "craft_bench": "えんじ色の座布団を乗せた木の長いすのベンチ。青や紺は一切使わない",
    "craft_flowers": "黄色と白の菊を植えた石の横長の花壇",
}


# 高さ（型紙の px。1マスの横 = 130px）。絵から測ると、のれんの棒や煙で高くなりすぎるので、種類ごとに決める
HEIGHTS = {
    "dye_work_0": 130, "dye_work_1": 140, "dye_work_2": 140, "dye_display_0": 190, "dye_display_1": 170, "dye_display_2": 200,
    "dye_front_0": 210, "dye_front_1": 210, "dye_front_2": 210,
    "hardware_work_0": 140, "hardware_work_1": 150, "hardware_work_2": 150,
    "hardware_display_0": 220, "hardware_display_1": 220, "hardware_display_2": 220,
    "hardware_front_0": 210, "hardware_front_1": 210, "hardware_front_2": 210, "craft_hardware_stock": 170,
    "pottery_front_0": 200, "pottery_front_1": 150, "pottery_front_2": 150, "craft_pottery_stock": 130,
    "bamboo_front_0": 200, "bamboo_front_1": 190, "bamboo_front_2": 190, "craft_bamboo_stock": 150,
    "market_work_0": 240, "market_work_1": 240, "market_work_2": 240,
    "market_display_0": 240, "market_display_1": 240, "market_display_2": 240,
    "market_front_0": 240, "market_front_1": 240, "market_front_2": 240,
    "craft_dye_stock": 170, "craft_bench": 70, "craft_flowers": 50,
}


def dims(name: str, meta: dict) -> tuple[float, float, int]:
    m = meta[name]
    W, D = round(float(m["W"]) * 4) / 4 or 0.25, round(float(m["D"]) * 4) / 4 or 0.25
    im = Image.open(ISO / f"{name}.png")
    unit = im.width / (float(m["W"]) + float(m["D"]))  # 絵の中の1マスの横の長さ
    h = im.height * 130 / unit - (W + D) * 130 * 0.5
    # 薄すぎる棚は、奥行きを半マスにする
    W, D = max(0.5, W), max(0.5, D)
    return W, D, HEIGHTS.get(name, int(max(20, min(240, round(h / 10) * 10))))


def main():
    meta = json.loads((ISO / "box-meta.json").read_text("utf-8"))
    spec_path = HERE / "r5_spec.json"
    spec = json.loads(spec_path.read_text("utf-8"))
    for sec in ("sheets",):
        spec[sec] = {k: v for k, v in spec[sec].items() if not k.startswith("r26-")}
    normal, side = [], []
    for n, text in ARTISAN_PROMPTS.items():
        W, D, H = dims(n, meta)
        (side if W < D else normal).append([n, W, D, H, f"{text}。{NOBLUE}"])
    names = []
    for kind, its in (("a", normal), ("side", side)):
        for k in range(0, len(its), 4):
            sh = f"r26-{kind}{k // 4 + 1}"
            spec["sheets"][sh] = its[k:k + 4]
            names.append(sh)
    # 横長の屋台や看板は、型紙の絵（1536×1024）の4つの枠からはみ出さないよう、1マスを小さく描く
    units = spec.setdefault("units", {})
    for sh in names:
        # 型紙の箱の左の角は 384 - W × 1マス の所に来るので、そこが絵の左はしから出ないように
        widest = max(it[1] for it in spec["sheets"][sh])
        tallest = max(it[3] for it in spec["sheets"][sh])
        # 下の段の箱の下の角（512 + 256 + 高さ/2 + (W+D)/4 × 1マス）も、絵の下はしから出ないように
        deep = max((it[1] + it[2]) / 4 for it in spec["sheets"][sh])
        low = (1024 - 8 - 768 - tallest / 2 - 6) / deep
        units[sh] = int(min(130, 370 / widest, low))
    spec_path.write_text(json.dumps(spec, ensure_ascii=False, indent=1), "utf-8")
    print(" ".join(f"{n}:{units[n]}" for n in names))


if __name__ == "__main__":
    main()
