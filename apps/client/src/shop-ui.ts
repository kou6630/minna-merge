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
  /** ドラッグして入れた箱の番号（-1 ならいちばん左の空き箱） */
  private pickBox = -1;
  /** 入れている値段（描き直しても消えないように覚えておく） */
  private pickPrice = 50;
  private focusPrice = false;
  private dragging = false;
  private lastKey = '';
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
    this.frameScroll();
    conn?.onShop((s) => {
      this.state = s;
      if (s.msg) this.toast(s.msg);
      if (s.ok && this.tab === 'sell') { this.pick = -1; this.pickBox = -1; }
      this.render();
    });
  }

  private open() {
    if (!this.conn) return this.toast('ショップは、サーバーでみんなと遊ぶときに使えます');
    $('shopModal').hidden = false;
    this.lastKey = '';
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

  private renderKey(p: Player | undefined): string {
    return JSON.stringify([this.tab, this.pick, this.pickBox, p?.coins ?? 0, p?.storage ?? [], this.state]);
  }

  /** プレイヤーが変わったとき（コイン・倉庫）に描き直す。中身が変わっていなければボタンを作り直さない（クリックが空振りしないように） */
  refresh() {
    if ($('shopModal').hidden || this.dragging) return;
    if (document.activeElement instanceof HTMLInputElement && $('shopModal').contains(document.activeElement)) return;
    const key = this.renderKey(this.player());
    if (key === this.lastKey) return;
    this.render();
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
    this.lastKey = this.renderKey(p);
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
    this.renderSell(p, s);
  }

  /** 出品の木枠（5つの箱）と、倉庫の物。倉庫の物を空いている箱へドラッグすると、値段を決めて出品 */
  private renderSell(p: Player | undefined, s: ShopState | null) {
    $('shopMineCount').textContent = `${s?.mine.length ?? 0} / ${SHOP_MAX_LISTINGS}`;
    const boxes = $('shopBoxes');
    boxes.replaceChildren();
    const mine = s?.mine ?? [];
    const draftBox = this.pickBox >= mine.length && this.pickBox < SHOP_MAX_LISTINGS ? this.pickBox : mine.length;
    for (let i = 0; i < SHOP_MAX_LISTINGS; i++) {
      const o = mine[i];
      const box = document.createElement('div');
      box.className = 'shop-box' + (o ? '' : ' empty');
      if (o) {
        const im = document.createElement('img');
        im.className = 'it';
        im.src = this.img(o.kind);
        im.alt = itemName(o.kind);
        im.draggable = false;
        const name = document.createElement('b');
        name.textContent = itemName(o.kind);
        const price = document.createElement('span');
        price.className = 'shop-price';
        price.innerHTML = `<img src="assets/ui/coin.png" alt="コイン" />${o.price}`;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn btn-small btn-sub';
        b.textContent = 'とりけす';
        b.onclick = () => { b.disabled = true; this.conn?.shop('cancel', { id: o.id }); };
        box.append(im, name, price, b);
      } else if (this.pick >= 0 && i === draftBox) {
        // ドラッグして入れた物: 値段を決めて出品
        const k = p?.storage[this.pick];
        if (k === null || k === undefined) {
          this.pick = -1;
          this.pickBox = -1;
        } else {
          const im = document.createElement('img');
          im.className = 'it';
          im.src = this.img(k);
          im.alt = itemName(k);
          const name = document.createElement('b');
          name.textContent = itemName(k);
          const row = document.createElement('label');
          row.className = 'row';
          row.innerHTML = '<img src="assets/ui/coin.png" alt="コイン" />';
          const input = document.createElement('input');
          input.type = 'number';
          input.min = String(SHOP_PRICE_MIN);
          input.max = String(SHOP_PRICE_MAX);
          input.value = String(this.pickPrice);
          input.inputMode = 'numeric';
          input.oninput = () => { this.pickPrice = Number(input.value); };
          row.append(input);
          const ok = document.createElement('button');
          ok.type = 'button';
          ok.className = 'btn btn-small';
          ok.textContent = '出品';
          ok.onclick = () => this.put(Number(input.value));
          const no = document.createElement('button');
          no.type = 'button';
          no.className = 'btn btn-small btn-sub';
          no.textContent = 'やめる';
          no.onclick = () => { this.pick = -1; this.pickBox = -1; this.render(); };
          box.append(im, name, row, ok, no);
          box.className = 'shop-box';
          // 入れた直後だけ値段の欄にカーソルを置く（描き直すたびに選び直さない）
          if (this.focusPrice) { this.focusPrice = false; window.setTimeout(() => { input.focus(); input.select(); }, 0); }
        }
      }
      if (!box.childElementCount) box.textContent = 'ここへドラッグ';
      box.dataset.box = String(i);
      boxes.append(box);
    }
    // 倉庫の物（ドラッグできる）
    const store = $('shopStore');
    store.replaceChildren();
    let any = false;
    (p?.storage ?? []).forEach((k, i) => {
      if (k === null || isGeneratorKind(k) || isGiftKind(k)) return;
      any = true;
      const b = document.createElement('div');
      b.className = 'shop-slot' + (i === this.pick ? ' on' : '');
      b.title = itemName(k);
      const im = document.createElement('img');
      im.src = this.img(k);
      im.alt = itemName(k);
      im.draggable = false;
      b.append(im);
      b.onpointerdown = (e) => this.dragItem(e, i, k, b);
      store.append(b);
    });
    if (!any) store.textContent = '倉庫に出品できる物がありません';
  }

  /** 倉庫の物を、出品の木枠の空いている箱へドラッグ */
  private dragItem(e: PointerEvent, slot: number, kind: number, el: HTMLElement) {
    if (e.button !== 0) return;
    e.preventDefault();
    const full = (this.state?.mine.length ?? 0) >= SHOP_MAX_LISTINGS;
    const ghost = document.createElement('img');
    ghost.src = this.img(kind);
    ghost.className = 'slot-ghost';
    let moved = false;
    let hover: HTMLElement | null = null;
    const target = (x: number, y: number) => {
      ghost.style.display = 'none';
      const t = document.elementFromPoint(x, y)?.closest('.shop-box.empty') as HTMLElement | null;
      ghost.style.display = '';
      return t;
    };
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 5) return;
      if (!moved) { moved = true; this.dragging = true; document.body.appendChild(ghost); el.classList.add('dragging'); }
      ghost.style.left = `${ev.clientX}px`;
      ghost.style.top = `${ev.clientY}px`;
      const t = target(ev.clientX, ev.clientY);
      if (t !== hover) { hover?.classList.remove('drop-hover'); t?.classList.add('drop-hover'); hover = t; }
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      this.dragging = false;
      hover?.classList.remove('drop-hover');
      el.classList.remove('dragging');
      ghost.remove();
      if (ev.type !== 'pointerup') { this.refresh(); return; }
      // ドラッグせずにタップしたときも、空いている箱に入れる
      const t = moved ? target(ev.clientX, ev.clientY) : null;
      if (moved && !t) { this.refresh(); return; }
      if (full) { this.refresh(); return this.toast(`出品できるのは ${SHOP_MAX_LISTINGS} 個までです`); }
      this.pick = slot;
      this.pickBox = t ? Number(t.dataset.box) : (this.state?.mine.length ?? 0);
      this.focusPrice = true;
      this.render();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  /** 木枠をつかんで横にスライド */
  private frameScroll() {
    const f = $('shopFrame');
    let x0 = 0; let s0 = 0; let on = false;
    f.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button, input')) return;
      on = true; x0 = e.clientX; s0 = f.scrollLeft; f.classList.add('grabbing');
    });
    window.addEventListener('pointermove', (e) => { if (on) f.scrollLeft = s0 - (e.clientX - x0); });
    window.addEventListener('pointerup', () => { on = false; f.classList.remove('grabbing'); });
  }

  private put(price: number) {
    if (!Number.isInteger(price) || price < SHOP_PRICE_MIN || price > SHOP_PRICE_MAX) {
      return this.toast(`値段は ${SHOP_PRICE_MIN}〜${SHOP_PRICE_MAX} コインの数字で入れてください`);
    }
    if (this.pick < 0) return;
    this.conn?.shop('put', { slot: this.pick, price });
  }
}
