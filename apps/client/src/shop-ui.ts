// みんなのショップ: ほかの人の出品を買う（20分ごとに10個入れかわる）・自分の倉庫の物を出品する（5個まで、1〜300コイン）
import {
  SHOP_MAX_LISTINGS, SHOP_PRICE_MAX, SHOP_PRICE_MIN, isGeneratorKind, isGiftKind, itemName,
} from '@minna/shared';
import type { Player, S2C, ShopOffer } from '@minna/shared';

type ShopState = Extract<S2C, { t: 'shop' }>;

/** ショップを使えるつなぎ方（サーバー。ひとりで練習では使えない） */
export type ShopConn = {
  shop(op: 'view' | 'put' | 'cancel' | 'buy', o?: { slot?: number; price?: number; id?: number }): void;
  onShop(l: (s: ShopState) => void): void;
};

const $ = (id: string) => document.getElementById(id)!;

export class ShopUi {
  private state: ShopState | null = null;
  private tab: 'buy' | 'sell' = 'buy';
  private pick = -1;
  private timer = 0;

  constructor(
    private conn: ShopConn | null,
    private player: () => Player | undefined,
    private img: (kind: number) => string,
    private toast: (t: string) => void,
  ) {
    $('shopBtn').hidden = false;
    $('shopBtn').onclick = () => this.open();
    $('shopClose').onclick = () => this.close();
    $('shopModal').onclick = (e) => { if (e.target === $('shopModal')) this.close(); };
    $('shopTabBuy').onclick = () => { this.tab = 'buy'; this.render(); };
    $('shopTabSell').onclick = () => { this.tab = 'sell'; this.render(); };
    $('shopPut').onclick = () => this.put();
    conn?.onShop((s) => {
      this.state = s;
      if (s.msg) this.toast(s.msg);
      if (s.ok && this.tab === 'sell') this.pick = -1;
      this.render();
    });
  }

  private open() {
    if (!this.conn) return this.toast('ショップは、サーバーでみんなと遊ぶときに使えます');
    $('shopModal').hidden = false;
    this.conn.shop('view');
    this.render();
    clearInterval(this.timer);
    // 入れかわりまでの時計。時間になったら並びを取り直す
    this.timer = window.setInterval(() => {
      if ($('shopModal').hidden) return clearInterval(this.timer);
      if (this.state && Date.now() >= this.state.refreshAt) this.conn!.shop('view');
      this.renderClock();
    }, 1000);
  }

  private close() {
    $('shopModal').hidden = true;
    clearInterval(this.timer);
  }

  /** プレイヤーが変わったとき（コイン・倉庫）に描き直す */
  refresh() {
    if (!$('shopModal').hidden) this.render();
  }

  private renderClock() {
    const s = this.state;
    if (!s) return;
    const left = Math.max(0, s.refreshAt - Date.now());
    $('shopClock').textContent = `次の入れかえまで ${Math.floor(left / 60000)}:${String(Math.floor((left % 60000) / 1000)).padStart(2, '0')}`;
  }

  private card(o: ShopOffer, btn: HTMLButtonElement) {
    const el = document.createElement('div');
    el.className = 'shop-card';
    const im = document.createElement('img');
    im.src = this.img(o.kind);
    im.alt = itemName(o.kind);
    im.draggable = false;
    const name = document.createElement('b');
    name.textContent = itemName(o.kind);
    const price = document.createElement('span');
    price.className = 'shop-price';
    price.innerHTML = `<img src="assets/ui/coin.png" alt="コイン" />${o.price}`;
    const who = document.createElement('small');
    who.textContent = o.sellerName;
    el.append(im, name, price, who, btn);
    return el;
  }

  private render() {
    const p = this.player();
    const s = this.state;
    $('shopTabBuy').classList.toggle('on', this.tab === 'buy');
    $('shopTabSell').classList.toggle('on', this.tab === 'sell');
    $('shopBuyPane').hidden = this.tab !== 'buy';
    $('shopSellPane').hidden = this.tab !== 'sell';
    $('shopCoins').textContent = String(p?.coins ?? 0);
    this.renderClock();
    // 買う
    const grid = $('shopOffers');
    grid.replaceChildren();
    if (!s) grid.textContent = '読み込み中…';
    else if (!s.offers.length) grid.textContent = '今は、ほかの人の出品がありません';
    for (const o of s?.offers ?? []) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-small';
      b.textContent = '買う';
      b.disabled = (p?.coins ?? 0) < o.price;
      b.onclick = () => { b.disabled = true; this.conn?.shop('buy', { id: o.id }); };
      grid.append(this.card(o, b));
    }
    // 出品中
    const mine = $('shopMine');
    mine.replaceChildren();
    $('shopMineCount').textContent = `${s?.mine.length ?? 0} / ${SHOP_MAX_LISTINGS}`;
    for (const o of s?.mine ?? []) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-small btn-sub';
      b.textContent = 'とりけす';
      b.onclick = () => { b.disabled = true; this.conn?.shop('cancel', { id: o.id }); };
      mine.append(this.card(o, b));
    }
    if (!s?.mine.length) mine.textContent = 'まだ出品していません';
    // 倉庫から選ぶ
    const store = $('shopStore');
    store.replaceChildren();
    let any = false;
    (p?.storage ?? []).forEach((k, i) => {
      if (k === null || isGeneratorKind(k) || isGiftKind(k)) return;
      any = true;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'shop-slot' + (i === this.pick ? ' on' : '');
      b.title = itemName(k);
      const im = document.createElement('img');
      im.src = this.img(k);
      im.alt = itemName(k);
      im.draggable = false;
      b.append(im);
      b.onclick = () => { this.pick = i; this.render(); };
      store.append(b);
    });
    if (!any) store.textContent = '倉庫に出品できる物がありません（盤面の物は、先に倉庫へ入れてください）';
    const k = this.pick >= 0 ? p?.storage[this.pick] : null;
    $('shopPick').textContent = k !== null && k !== undefined ? itemName(k) : '倉庫の物を選んでください';
    const full = (s?.mine.length ?? 0) >= SHOP_MAX_LISTINGS;
    ($('shopPut') as HTMLButtonElement).disabled = k === null || k === undefined || full;
  }

  private put() {
    const price = Number(($('shopPrice') as HTMLInputElement).value);
    if (!Number.isInteger(price) || price < SHOP_PRICE_MIN || price > SHOP_PRICE_MAX) {
      return this.toast(`値段は ${SHOP_PRICE_MIN}〜${SHOP_PRICE_MAX} コインの数字で入れてください`);
    }
    if (this.pick < 0) return;
    this.conn?.shop('put', { slot: this.pick, price });
  }
}
