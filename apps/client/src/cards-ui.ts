// カード集めイベントの画面: デイリーミッション・パック・アルバム・星の交換所と、パックを開けたときの演出。
// カードの枠と名前のプレートは、レア度（★の数）ごとに同じ形（.ccard.s1〜s5）。一枚絵がまだのカードは仮の絵
import {
  CARD_EVENT, CARD_MISSIONS, CARD_PICK_COST, CARD_PITY, CARD_SET_LEVEL_NAME, CARD_TRADE, PACK_NAME, PACK_TYPES, PROMO_NAME,
  cardEventActive, cards, itemName, kindOf, jstDay,
} from '@minna/shared';
import type { Action, CardDef, CardReward, CardTrade, GameEvent, PackType, Player, PromoRank } from '@minna/shared';

const $ = (id: string) => document.getElementById(id)!;
type FxKind = import('./card-fx3d.ts').FxKind;
/** 3D の特別演出: ★5（黒い幕から）と、★4 以上が2枚以上（白い幕から） */
const FX5: FxKind[] = ['garden', 'akari', 'stars'];
const FX4: FxKind[] = ['fireworks', 'fukubiki', 'sakura'];
/** 一枚絵があるカードの数（assets/cards/番号.webp、今のイベントは全部の144枚）。ないカードは、お店のアイテムの絵を使う */
const CARD_ART_COUNT = 144;
const hasArt = (id: number) => id >= 0 && id < CARD_ART_COUNT;
/** 公開サイトは https://…/minna-merge/ のようにフォルダの中なので、絵の住所はページの場所から数える（頭に / を付けない） */
const ART_V = '20261202';
const cardArt = (id: number) => `assets/cards/${id}.webp?v=${ART_V}`;
const packArt = (t: PackType | PromoRank) => new URL(`assets/ui/pack-${t}.png?v=${ART_V}`, document.baseURI).href;
type Tab = 'mission' | 'pack' | 'album' | 'trade';
const GIFT_NAME = ['', '白', '青', '赤', '紫'];

/** ごほうびを文に */
export function rewardText(r: CardReward): string {
  const out: string[] = [];
  if (r.energy) out.push(`スタミナ${r.energy}`);
  if (r.gems) out.push(`ジェム${r.gems}`);
  if (r.coins) out.push(`コイン${r.coins}`);
  for (const [chain, tier, n] of r.items ?? []) out.push(`${itemName(kindOf(chain, tier))}×${n}`);
  const gifts = new Map<number, number>();
  for (const t of r.gifts ?? []) gifts.set(t, (gifts.get(t) ?? 0) + 1);
  for (const [t, n] of gifts) out.push(`${GIFT_NAME[t]}のプレゼント箱${n > 1 ? `×${n}` : ''}`);
  if (r.genFull) out.push('発生器をぜんぶ満タン');
  if (r.badge) out.push('記念のバッジ');
  return out.join('・');
}

export class CardUi {
  private tab: Tab = 'mission';
  private picking = false;
  /** 交換所でえらびかけのカード（確かめてから交換する） */
  private pickId: number | null = null;
  /** 前に描いたときの中身。変わっていなければ描き直さない（ほかの人が動くたびにボタンを作り直すと、押せなくなるので） */
  private lastKey = '';

  constructor(
    private conn: { send(a: Action): boolean; now(): number },
    private player: () => Player | undefined,
    private img: (kind: number) => string,
    private reina: (text: string, ms?: number) => void,
    private toast: (t: string) => void,
  ) {
    $('cardBtn').onclick = () => this.open();
    setInterval(() => this.refresh(), 30_000);
    $('cardClose').onclick = () => ($('cardModal').hidden = true);
    $('cardModal').onclick = (e) => { if (e.target === $('cardModal')) $('cardModal').hidden = true; };
    for (const t of ['mission', 'pack', 'album', 'trade'] as Tab[]) {
      $(`cardTab-${t}`).onclick = () => { this.tab = t; this.picking = false; this.pickId = null; this.render(); };
    }
    $('cardRevealOk').onclick = () => {
      $('cardReveal').hidden = true;
      void this.playNext();
      this.render();
    };
    this.refresh();
  }

  private open() {
    $('cardModal').hidden = false;
    this.render();
  }

  /** サーバーの時計（パソコンの時計がずれていても、日付・期間の判定をサーバーと合わせる） */
  private now() {
    return this.conn.now();
  }

  /** 操作がサーバーに断られたとき: ボタンを押せる状態に戻す */
  onReject(a: Action) {
    if (a.t !== 'cardOpen' && a.t !== 'cardTrade') return;
    this.lastKey = '';
    if (!$('cardModal').hidden) this.render();
  }

  /** イベントの残り（終わりの日の夜0時まで・日本時間）。long は画面の中に出す方 */
  private leftText(long: boolean) {
    const ms = Date.parse(`${CARD_EVENT.end}T00:00:00+09:00`) + 86400_000 - this.now();
    const d = Math.floor(ms / 86400_000);
    const h = Math.floor(ms / 3600_000);
    const m = Math.max(1, Math.ceil(ms / 60_000));
    if (!long) return d >= 1 ? `あと${d}日` : h >= 1 ? `あと${h}時間` : `あと${m}分`;
    const [, mon, day] = CARD_EVENT.end.split('-').map(Number);
    return `イベント終了まで ${d >= 1 ? `${d}日と${h % 24}時間` : h >= 1 ? `${h}時間${m % 60}分` : `${m}分`}（${mon}月${day}日の夜12時まで）`;
  }

  /** プレイヤーが変わったとき・30秒ごと。イベント中だけボタンを出す */
  refresh() {
    this.settleNote();
    const on = cardEventActive(this.now());
    $('cardBtn').hidden = !on;
    if (on) {
      $('cardLeft').textContent = this.leftText(false);
      $('cardPeriod').textContent = this.leftText(true);
    }
    if (!on) {
      $('cardModal').hidden = true;
      return;
    }
    const c = this.state();
    const packs = c ? c.packs.wood + c.packs.silver + c.packs.gold : 0;
    $('cardBadge').hidden = !packs;
    $('cardBadge').textContent = String(packs);
    if ($('cardModal').hidden) return;
    // 中身が変わっていなければ、ボタンを作り直さない（押している途中・カーソルを合わせている途中に消えないように）
    if (this.renderKey() !== this.lastKey) this.render();
  }

  private renderKey() {
    const c = this.state();
    return JSON.stringify([this.tab, this.picking, this.pickId, jstDay(this.now()), c, this.player()?.badges ?? []]);
  }

  /** イベントが終わって星・パックをコインに変えたお知らせ（そのブラウザで1回。終わったあとに入り直した人にも出す） */
  private settleNote() {
    const c = this.player()?.cards;
    if (!c?.settled || !c.settledCoins) return;
    const key = `minna-merge:cardSettle:${c.ev}`;
    try {
      if (localStorage.getItem(key)) return;
      localStorage.setItem(key, '1');
    } catch {
      return;
    }
    const what = [c.settledStars ? `残った星${c.settledStars}つ` : '', c.settledPacks ? `開けていないパック${c.settledPacks}つ` : ''].filter(Boolean).join('と');
    this.say(`カード集めのイベントは終わったよ。${what}を、コイン${c.settledCoins}に変えておいたね`, 10000);
  }

  /** レイナのお知らせを順番に出す（パックを開ける演出の間は待って、あとで出す。続けて来ても上書きしない） */
  private notes: { text: string; ms: number }[] = [];
  private noteBusy = false;
  private say(text: string, ms: number) {
    this.notes.push({ text, ms });
    this.flushNotes();
  }
  private flushNotes() {
    if (this.noteBusy || this.rvBusy || !$('cardReveal').hidden) return;
    const n = this.notes.shift();
    if (!n) return;
    this.noteBusy = true;
    this.reina(n.text, n.ms);
    const el = document.querySelector('.reina-note');
    const t0 = Date.now();
    const iv = window.setInterval(() => {
      if (Date.now() - t0 < n.ms && el?.isConnected) return;
      window.clearInterval(iv);
      this.noteBusy = false;
      this.flushNotes();
    }, 300);
  }

  /** 画面に出すための記録（日が変わっていたら、ミッションは空として見せる。元の記録は変えない） */
  private state() {
    const p = this.player();
    if (!p?.cards || p.cards.ev !== CARD_EVENT.id) return null;
    const c = p.cards;
    return c.day === jstDay(this.now()) ? c : { ...c, prog: {}, done: [] };
  }

  onEvents(events: GameEvent[], me: string) {
    for (const e of events) {
      if (!('player' in e) || e.player !== me) continue;
      if (e.t === 'cardMission') {
        const m = CARD_MISSIONS[e.mission];
        if (m) this.toast(`ミッション達成！「${m.text}」 ${PACK_NAME[m.pack]}をもらいました`);
      }
      if (e.t === 'cardPack') {
        if (this.pickId !== null && e.pack === undefined) this.pickId = null;
        this.reveal(e.cards, e.fresh, e.stars, e.pack, e.promo);
      }
      if (e.t === 'cardTraded') this.toast(`${PACK_NAME[e.pack]}と交換しました。「パック」から開けられます`);
      if (e.t === 'cardSet') {
        const s = CARD_EVENT.sets[e.set];
        if (s) this.say(`「${s.name}」のセットがそろったよ！ ごほうびに、${rewardText(s.reward)}！`, 9000);
      }
      if (e.t === 'cardAlbum') this.say(`すごい！ アルバムが全部そろったね！ ごほうびに、${rewardText(CARD_EVENT.album)}！ 記念のバッジは、アルバムのいちばん上で見られるよ`, 12000);
    }
  }

  /**
   * カード1枚: 枠（★の数で色が変わる）と絵と、絵の下の方に星。文字は入れず、名前はカーソルを合わせると出る。
   * 持っていないカードは影だけ
   */
  private cardEl(d: CardDef, have: number): HTMLElement {
    const el = document.createElement('div');
    el.className = `ccard s${d.star}` + (have ? '' : ' none');
    el.dataset.name = have ? d.name : '？？？';
    el.setAttribute('aria-label', `${el.dataset.name} ★${d.star}`);
    const art = document.createElement('div');
    art.className = 'ccard-art';
    const src = hasArt(d.id) ? cardArt(d.id) : d.kind !== undefined ? this.img(d.kind) : '';
    if (src) {
      const im = document.createElement('img');
      im.loading = 'lazy';
      im.decoding = 'async';
      im.src = src;
      im.alt = '';
      im.draggable = false;
      art.append(im);
      if (hasArt(d.id)) art.classList.add('full');
    } else {
      art.textContent = '🎴';
      art.classList.add('todo');
    }
    const stars = document.createElement('div');
    stars.className = 'ccard-stars';
    stars.textContent = '★'.repeat(d.star);
    art.append(stars);
    el.append(art);
    if (have > 1) {
      const n = document.createElement('span');
      n.className = 'ccard-n';
      n.textContent = `×${have}`;
      el.append(n);
    }
    return el;
  }

  private render() {
    this.lastKey = this.renderKey();
    const c = this.state();
    for (const t of ['mission', 'pack', 'album', 'trade'] as Tab[]) {
      $(`cardTab-${t}`).classList.toggle('on', this.tab === t);
    }
    $('cardTitle').textContent = `カード集め「${CARD_EVENT.name}」`;
    $('cardStars').textContent = String(c?.stars ?? 0);
    const body = $('cardBody');
    body.replaceChildren();
    if (!c) {
      body.textContent = '読み込み中…（ゲームを少し動かすと始まります）';
      return;
    }
    if (this.tab === 'mission') this.renderMissions(body, c);
    if (this.tab === 'pack') this.renderPacks(body, c);
    if (this.tab === 'album') this.renderAlbum(body, c);
    if (this.tab === 'trade') this.renderTrade(body, c);
  }

  private renderMissions(body: HTMLElement, c: NonNullable<ReturnType<CardUi['state']>>) {
    const note = document.createElement('p');
    note.className = 'shop-note';
    note.textContent = `デイリーミッション（夜0時に新しくなります）。今日 ${c.done.length} / ${CARD_MISSIONS.length}`;
    body.append(note);
    CARD_MISSIONS.forEach((m, i) => {
      const have = Math.min(m.n, c.prog[m.key] ?? 0);
      const row = document.createElement('div');
      row.className = 'cmission' + (c.done.includes(i) ? ' done' : '');
      row.innerHTML = `<span class="cpack-ic ${m.pack}"></span><b></b><span class="cbar"><i style="width:${(have / m.n) * 100}%"></i></span><small>${c.done.includes(i) ? '✓' : `${have} / ${m.n}`}</small>`;
      row.querySelector('b')!.textContent = m.text;
      body.append(row);
    });
  }

  private renderPacks(body: HTMLElement, c: NonNullable<ReturnType<CardUi['state']>>) {
    const wrap = document.createElement('div');
    wrap.className = 'cpacks';
    for (const t of PACK_TYPES) {
      const box = document.createElement('div');
      box.className = `cpack ${t}`;
      const n = c.packs[t];
      box.innerHTML = `<span class="cpack-ic ${t} big"></span><b>${PACK_NAME[t]}</b><small>${t === 'wood' ? '4' : t === 'silver' ? '5' : '6'}枚入り</small><span class="cpack-n">×${n}</span>`;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-small';
      b.textContent = '開ける';
      b.disabled = !n;
      b.onclick = () => {
        b.disabled = true;
        if (!this.conn.send({ t: 'cardOpen', pack: t })) b.disabled = false;
      };
      box.append(b);
      wrap.append(box);
    }
    body.append(wrap);
    const note = document.createElement('p');
    note.className = 'shop-note';
    note.textContent = `金のパックは、★5が出ないまま${CARD_PITY}回目を開けると、まだ持っていない★5が必ず出ます（あと ${CARD_PITY - c.pity} 回）`;
    body.append(note);
  }

  private renderAlbum(body: HTMLElement, c: NonNullable<ReturnType<CardUi['state']>>) {
    const all = cards();
    const got = all.filter((d) => c.owned[d.id]).length;
    const head = document.createElement('p');
    head.className = 'shop-note';
    head.textContent = `集めたカード ${got} / ${all.length}。全部そろうと: ${rewardText(CARD_EVENT.album)}`;
    if (CARD_EVENT.album.badge && (this.player()?.badges ?? []).includes(CARD_EVENT.album.badge)) {
      const badge = document.createElement('div');
      badge.className = 'cbadge';
      badge.innerHTML = '<span class="cbadge-medal">🏅</span><b></b><small>アルバムを全部そろえた記念のバッジ</small>';
      badge.querySelector('b')!.textContent = `「${CARD_EVENT.name}」コンプリート`;
      body.append(badge);
    }
    body.append(head);
    CARD_EVENT.sets.forEach((s, si) => {
      const list = all.filter((d) => d.set === si);
      const n = list.filter((d) => c.owned[d.id]).length;
      const sec = document.createElement('section');
      sec.className = 'cset' + (c.sets.includes(si) ? ' done' : '');
      const h = document.createElement('div');
      h.className = 'cset-head';
      h.innerHTML = `<b></b><span class="clevel ${s.level}">${CARD_SET_LEVEL_NAME[s.level]}</span><span>${n} / ${list.length}${c.sets.includes(si) ? ' ✓' : ''}</span><small></small>`;
      h.querySelector('b')!.textContent = s.name;
      h.querySelector('small')!.textContent = `そろうと: ${rewardText(s.reward)}`;
      const grid = document.createElement('div');
      grid.className = 'cgrid';
      for (const d of list) grid.append(this.cardEl(d, c.owned[d.id] ?? 0));
      sec.append(h, grid);
      body.append(sec);
    });
  }

  private renderTrade(body: HTMLElement, c: NonNullable<ReturnType<CardUi['state']>>) {
    const today = jstDay(this.now());
    const note = document.createElement('p');
    note.className = 'shop-note';
    note.textContent = 'ダブったカードは星になります（★1→1、★2→2、★3→4、★4→8、★5→16）。イベントが終わると、残った星と開けていないパックはコインに変わります';
    body.append(note);
    const pickUsed = c.tradePick === today;
    const rows: { what: CardTrade; text: string; cost: string; used?: boolean; ok: boolean }[] = [
      { what: 'silver', text: '銀のパック', cost: `★ ${CARD_TRADE.silver}`, ok: c.stars >= CARD_TRADE.silver },
      { what: 'gold', text: '金のパック（1日1回）', cost: `★ ${CARD_TRADE.gold}`, used: c.tradeGold === today, ok: c.stars >= CARD_TRADE.gold },
      { what: 'pick', text: 'まだ持っていないカードを1枚えらぶ（1日1回）', cost: `★ ${CARD_PICK_COST[0]}〜${CARD_PICK_COST[4]}`, used: pickUsed, ok: c.stars >= Math.min(...CARD_PICK_COST) },
    ];
    for (const r of rows) {
      const row = document.createElement('div');
      row.className = 'ctrade';
      row.innerHTML = `<b></b><span class="cstar"></span>`;
      row.querySelector('b')!.textContent = r.text;
      row.querySelector('.cstar')!.textContent = r.cost;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-small';
      b.textContent = r.used ? '今日は交換ずみ' : r.what === 'pick' && this.picking ? 'えらんでいます' : '交換';
      b.disabled = !!r.used || !r.ok || (r.what === 'pick' && this.picking);
      b.onclick = () => {
        if (r.what === 'pick') {
          this.picking = true;
          this.pickId = null;
          return this.render();
        }
        // 「交換しました」は、サーバーが受けつけてから（cardTraded のお知らせで）出す
        b.disabled = true;
        if (!this.conn.send({ t: 'cardTrade', what: r.what })) b.disabled = false;
      };
      row.append(b);
      body.append(row);
    }
    if (!this.picking || pickUsed) return;
    const pick = document.createElement('p');
    pick.className = 'shop-note';
    pick.textContent = `ほしいカードをタップして、下の「交換する」で決めてください（★1・★2 は星${CARD_PICK_COST[0]}、★3 は${CARD_PICK_COST[2]}、★4 は${CARD_PICK_COST[3]}、★5 は${CARD_PICK_COST[4]}）`;
    const grid = document.createElement('div');
    grid.className = 'cgrid';
    for (const d of cards()) {
      if (c.owned[d.id]) continue;
      const cost = CARD_PICK_COST[d.star - 1]!;
      const el = this.cardEl(d, 1);
      el.classList.add('pickable');
      if (c.stars < cost) el.classList.add('short');
      if (this.pickId === d.id) el.classList.add('sel');
      el.onclick = () => {
        if (c.stars < cost) return this.toast(`★${d.star}のカードは、星が${cost}いります（あと${cost - c.stars}）`);
        this.pickId = d.id;
        this.render();
      };
      grid.append(el);
    }
    if (!grid.childElementCount) grid.textContent = 'えらべるカードはもうありません';
    body.append(pick, grid);
    // えらんだカードを確かめてから交換する（うっかり触っただけでは星を使わない）
    const sel = this.pickId === null ? undefined : cards()[this.pickId];
    const bar = document.createElement('div');
    bar.className = 'cpick-bar';
    const txt = document.createElement('b');
    const ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'btn btn-small';
    ok.textContent = '交換する';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'btn btn-small btn-sub';
    cancel.textContent = 'やめる';
    cancel.onclick = () => { this.picking = false; this.pickId = null; this.render(); };
    if (sel && !c.owned[sel.id]) {
      const cost = CARD_PICK_COST[sel.star - 1]!;
      txt.textContent = `「${sel.name}」（★${sel.star}）を、星${cost}で交換しますか？`;
      ok.onclick = () => {
        ok.disabled = true;
        if (this.conn.send({ t: 'cardTrade', what: 'pick', card: sel.id })) this.picking = false;
        else ok.disabled = false;
      };
    } else {
      txt.textContent = 'カードをえらんでください';
      ok.disabled = true;
    }
    bar.append(txt, ok, cancel);
    body.append(bar);
  }

  /** パックを開けた演出。続けて届いたら、OK のあとに順に見せる */
  private reveal(ids: number[], fresh: boolean[], stars: number, pack?: PackType, promo?: PromoRank) {
    this.rvQueue.push({ ids, fresh, stars, pack, promo });
    if (!this.rvBusy) void this.playNext();
  }

  private rvQueue: { ids: number[]; fresh: boolean[]; stars: number; pack?: PackType; promo?: PromoRank }[] = [];
  private rvBusy = false;
  /** タップで早送り */
  private rvFast = false;
  private rvWake: (() => void) | null = null;
  private rvTap: (() => void) | null = null;

  private wait(ms: number) {
    return new Promise<void>((r) => {
      const t = setTimeout(() => { this.rvWake = null; r(); }, this.rvFast ? Math.min(ms, 60) : ms);
      this.rvWake = () => { clearTimeout(t); this.rvWake = null; r(); };
    });
  }

  private async playNext() {
    const job = this.rvQueue.shift();
    if (!job) {
      this.rvBusy = false;
      this.flushNotes();
      return;
    }
    this.rvBusy = true;
    this.rvFast = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const { ids, fresh, stars, pack, promo } = job;
    const all = cards();
    const got = ids.map((id, i) => ({ d: all[id], f: !!fresh[i] })).filter((x): x is { d: CardDef; f: boolean } => !!x.d);
    const defs = got.map((x) => x.d);
    const best = Math.max(1, ...defs.map((d) => d.star));
    // 演出の種類: ふつう(3) / ★4 確定(4) / ★4 以上が2枚以上(m) / ★5 確定(5)
    const hi = defs.filter((d) => d.star >= 4).length;
    const tier = best >= 5 ? '5' : hi >= 2 ? 'm' : best >= 4 ? '4' : '3';
    // ★5 が NEW なら「和の庭」、★4 以上が2枚以上で1枚でも NEW なら「花火」の3D演出（読み込みは先に始めておく）
    // 持っているカードばかりのときは、3D を出さない（出てダブりだと、がっかりするので）
    const newAt = (st: number) => got.some((x) => x.f && x.d.star >= st);
    // どれが出るかは、それぞれ3つの中からランダム（開発中は window.__fx で決められる）
    const group = !pack || this.rvFast ? null : tier === '5' && got.some((x) => x.f && x.d.star >= 5) ? FX5 : hi >= 2 && newAt(4) ? FX4 : null;
    const forced = import.meta.env.DEV ? (window as unknown as { __fx?: FxKind }).__fx : undefined;
    const special: FxKind | null = group ? (forced && group.includes(forced) ? forced : group[Math.floor(Math.random() * group.length)]!) : null;
    const is5 = group === FX5;
    const fxMod = special ? import('./card-fx3d.ts').then((m) => { m.prepare(special); return m; }) : null;
    const faceIdx = special ? defs.map((d, i) => (is5 ? d.star >= 5 : d.star >= 4) ? i : -1).filter((i) => i >= 0).slice(0, is5 ? 3 : 6) : [];
    const facesP = Promise.all(faceIdx.map((i) => cardCanvas(defs[i]!)));
    const revealed = new Set<number>();
    const stage = $('cardReveal');
    const packEl = $('pkPack');
    const row = $('cardRevealCards');
    const sparks = $('pkSparks');
    stage.className = 'pk-stage';
    stage.dataset.best = tier;
    stage.style.setProperty('--sa', '1');
    sparks.replaceChildren();
    $('pkWaves').replaceChildren();
    $('cardRevealTitle').textContent = promo ? `${PROMO_NAME[promo]}に昇格！` : pack ? `${PACK_NAME[pack]}を開けた！` : 'カードをもらった！';
    $('cardRevealStars').textContent = stars ? `ダブりのカードが星 ${stars} になりました` : '';
    $('pkHint').textContent = 'パックをタップして開けよう';

    // カードの並び: 狭い画面では 3列まで
    const n = defs.length;
    const cols = n <= 3 ? n : window.innerWidth < 640 ? Math.ceil(n / 2) : n;
    const rows = Math.ceil(n / cols);
    const cw = Math.floor(Math.min(130, (window.innerWidth - 32 - (cols - 1) * 12) / cols, (window.innerHeight * 0.56 - (rows - 1) * 14) / rows / 1.4));
    row.style.setProperty('--cols', String(cols));
    row.style.setProperty('--cw', `${cw}px`);
    row.replaceChildren();
    const els = defs.map((d, i) => {
      const el = document.createElement('div');
      el.className = `pk-card s${d.star}`;
      const inner = document.createElement('div');
      inner.className = 'pk-in';
      const back = document.createElement('div');
      back.className = 'pk-back';
      const face = document.createElement('div');
      face.className = 'pk-face';
      const c = this.cardEl(d, 1);
      if (got[i]!.f) {
        const tag = document.createElement('span');
        tag.className = 'ccard-new';
        tag.textContent = 'NEW';
        c.append(tag);
      }
      face.append(c);
      inner.append(back, face);
      if (d.star >= 4) {
        const aura = document.createElement('div');
        aura.className = 'pk-aura';
        el.append(aura);
      }
      el.append(inner);
      row.append(el);
      return el;
    });

    stage.hidden = false;
    // タップ: パックを開ける → そのあとは早送り
    let tapped: () => void = () => {};
    const tapPromise = new Promise<void>((r) => (tapped = r));
    this.rvTap = () => { tapped(); };
    stage.onclick = (e) => {
      if ((e.target as HTMLElement).closest('#cardRevealOk')) return;
      if (this.rvTap) { const f = this.rvTap; this.rvTap = null; f(); return; }
      this.rvFast = true;
      this.rvWake?.();
    };
    void stage.offsetWidth;
    stage.classList.add('on');

    // 開け口（パックの破れ目）の画面上の位置
    let mouth = { x: window.innerWidth / 2, y: window.innerHeight * 0.44 };
    packEl.style.filter = '';
    if (pack) {
      packEl.style.setProperty('--img', `url("${packArt(pack)}")`);
      if (promo) for (const t of ['silver', 'gold', 'rainbow'] as const) new Image().src = packArt(t);
      const { top, bottom } = tearClips(0.11);
      packEl.style.setProperty('--clipT', top);
      packEl.style.setProperty('--clipB', bottom);
      packEl.hidden = false;
      await this.wait(750);
      stage.classList.add('ready');
      if (!this.rvFast) await tapPromise;
      this.rvTap = null;
      stage.classList.remove('ready');
      if (promo) await this.promote(stage, packEl, promo);
      // ためて、ゆれて（当たりの多さ・強さで演出を分ける）
      await this.charge(stage, tier, hi);
      const r = packEl.getBoundingClientRect();
      mouth = { x: r.left + r.width / 2, y: r.top + r.height * 0.11 };
      let veil: HTMLElement | null = null;
      if (special && fxMod) {
        veil = await this.playSpecial(special, is5, stage, packEl, fxMod, facesP, hi, sparks, mouth.y);
        if (veil) for (const i of faceIdx) revealed.add(i);
      }
      if (!veil) {
        // ビリッ: 上が飛んで、中から光
        stage.classList.add('torn');
        this.burst(sparks, mouth.y - window.innerHeight * 0.44, tier === 'm' ? 4.5 : best);
        if (tier === '5') this.confetti($('pkWaves'));
        if (tier === 'm') this.wave($('pkWaves'));
        await this.wait(tier === '5' ? 1150 : tier === 'm' ? 750 : 600);
      } else {
        // 3D 演出のあと: パックはもうない。白い幕を開けながら、カードが真ん中から並ぶ
        mouth = { x: window.innerWidth / 2, y: window.innerHeight * 0.42 };
        stage.classList.add('torn', 'out');
        const v = veil;
        setTimeout(() => { v.style.transition = 'opacity 0.6s ease-out'; v.style.opacity = '0'; setTimeout(() => v.remove(), 700); }, 60);
      }
    } else {
      packEl.hidden = true;
      this.rvTap = null;
      await this.wait(200);
    }

    // カードが開け口から飛び出して、決まった場所へ
    const flights = els.map((el, i) => {
      const r = el.getBoundingClientRect();
      const dx = mouth.x - (r.left + r.width / 2);
      const dy = mouth.y - (r.top + r.height / 2);
      const k = pack ? 0.55 : 0.3;
      return el.animate(
        [
          { opacity: 0, transform: `translate(${dx}px, ${dy + (pack ? 60 : 0)}px) scale(${k})` },
          { opacity: 1, transform: `translate(${dx * 0.85}px, ${dy - 70}px) scale(${k + 0.1}) rotate(${(i - (n - 1) / 2) * 6}deg)`, offset: 0.4 },
          { opacity: 1, transform: 'none' },
        ],
        { duration: this.rvFast ? 150 : 720, delay: this.rvFast ? 0 : i * 110, easing: 'cubic-bezier(.2,.8,.25,1)', fill: 'forwards' },
      );
    });
    if (pack) setTimeout(() => stage.classList.add('out'), this.rvFast ? 0 : 250);
    // 時間ではなく、飛ぶ動きが終わるのを待つ（画面が重いときもずれない）
    await Promise.race([Promise.all(flights.map((f) => f.finished)), new Promise((r) => setTimeout(r, 4000))]);
    $('pkHint').textContent = '';

    // 1枚ずつめくる。★4 以上の前は少しためる
    for (let i = 0; i < els.length; i++) {
      const d = defs[i]!;
      if (revealed.has(i)) {
        this.flip(els[i]!, 1);
        await this.wait(200);
        continue;
      }
      if (d.star >= 4) await this.wait(d.star >= 5 ? 700 : 380);
      this.flip(els[i]!, d.star);
      await this.wait(d.star >= 5 ? 900 : d.star >= 4 ? 520 : 260);
    }
    await this.wait(350);
    stage.classList.add('done');
  }

  /** 1枚めくる（くるっと回って、少し大きくなって戻る） */
  private flip(el: HTMLElement, star: number) {
    const inner = el.querySelector<HTMLElement>('.pk-in')!;
    const fast = this.rvFast;
    inner.animate(
      [
        { transform: 'rotateY(0deg) scale(1)' },
        { transform: 'rotateY(100deg) scale(1.12)', offset: 0.45 },
        { transform: 'rotateY(190deg) scale(1.08)', offset: 0.8 },
        { transform: 'rotateY(180deg) scale(1)' },
      ],
      { duration: fast ? 200 : star >= 4 ? 650 : 480, easing: 'ease-out', fill: 'forwards' },
    );
    setTimeout(() => {
      el.classList.add('shown');
      // ★4 以上は、めくれた所からぱっと光る（★5 は画面いっぱい）
      if (star >= 4) {
        const r = el.getBoundingClientRect();
        const hit = document.createElement('div');
        hit.className = 'pk-hit';
        hit.style.cssText = `--hx:${r.left + r.width / 2}px;--hy:${r.top + r.height / 2}px;--hc:${star >= 5 ? '#e7c6ff' : '#ffd34d99'}`;
        if (star >= 5) hit.style.animationDuration = '0.9s';
        $('cardReveal').append(hit);
        setTimeout(() => hit.remove(), 1000);
      }
      if (star >= 4) {
        const ring = document.createElement('div');
        ring.className = 'pk-ring';
        el.append(ring);
        setTimeout(() => ring.remove(), 900);
      }
    }, fast ? 100 : 260);
  }

  /**
   * 3D の特別演出。終わると、画面をおおう幕（白）を返す。3D が使えないときは null（ふつうの演出にもどる）
   * ★5（和の庭・灯り・天の川）: 破れる瞬間に、スロットのフリーズのように画面がいきなり真っ暗になって、音もなく止まる → 3D
   * ★4 以上が2枚以上（花火・福引・桜吹雪）: 破れて光があふれ → 白くなって → 3D
   */
  private async playSpecial(
    kind: FxKind, is5: boolean, stage: HTMLElement, packEl: HTMLElement,
    fxMod: Promise<typeof import('./card-fx3d.ts')>, facesP: Promise<HTMLCanvasElement[]>, hi: number, sparks: HTMLElement, mouthY: number,
  ): Promise<HTMLElement | null> {
    const veil = document.createElement('div');
    veil.className = 'pk-veil';
    try {
      if (is5) {
        veil.style.background = '#000';
        veil.style.opacity = '1';
        stage.append(veil);
        packEl.hidden = true;
        await new Promise((r) => setTimeout(r, 900));
      } else {
        stage.classList.add('torn');
        this.burst(sparks, mouthY - window.innerHeight * 0.44, 4.5);
        await new Promise((r) => setTimeout(r, 420));
        veil.style.background = '#fff';
        veil.style.opacity = '0';
        stage.append(veil);
        void veil.offsetWidth;
        veil.style.transition = 'opacity 0.25s ease-in';
        veil.style.opacity = '1';
        await new Promise((r) => setTimeout(r, 280));
        packEl.hidden = true;
      }
      const [m, faces] = await Promise.all([fxMod, facesP]);
      await m.play(kind, stage, faces, veil, hi);
      return veil;
    } catch (e) {
      console.warn('3D の演出を出せませんでした', e);
      veil.remove();
      packEl.hidden = false;
      return null;
    }
  }

  /**
   * 木のパックの昇格演出。ゆれた直後にふっと止まって暗くなる → 光が吸いこまれる → 白くはじけてパックが変わる。
   * 銀 → 金 → 虹と1段ずつ。段が上がるほど、ためが長く、光も強い。虹は「★5 2枚確定！」
   */
  private async promote(stage: HTMLElement, packEl: HTMLElement, promo: PromoRank) {
    const order: PromoRank[] = ['silver', 'gold', 'rainbow'];
    const steps = order.slice(0, order.indexOf(promo) + 1);
    const COL: Record<PromoRank, [string, string, string]> = {
      silver: ['#9cc8ff', '#f2f8ff', '#8fa8c6'],
      gold: ['#ffc53d', '#fff3b0', '#e8960f'],
      rainbow: ['#ff8fe0', '#ffffff', '#c58cff'],
    };
    const mk = (cls: string, box: HTMLElement) => { const el = document.createElement('div'); el.className = cls; box.append(el); return el; };
    const back = mk('pr-back', stage);
    const front = mk('pr-front', stage);
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // ゆれて…ふっと止まる（何かが起きる）
    stage.classList.add('shake');
    await this.wait(380);
    stage.classList.remove('shake');
    stage.classList.add('promo');
    await this.wait(520);
    let banner: HTMLElement | null = null;
    let rays: HTMLElement | null = null;
    for (let k = 0; k < steps.length; k++) {
      const to = steps[k]!;
      const [c, c1, c2] = COL[to];
      const last = k === steps.length - 1;
      stage.style.setProperty('--prc', c);
      // ため: パックが強くゆれ、まわりから光のつぶが吸いこまれ、うしろの光の玉がふくらむ
      const charge = [1000, 1200, 1500][k]!;
      stage.style.setProperty('--sa', String(0.9 + k * 0.6));
      stage.classList.add('shake');
      if (banner) {
        const b = banner;
        void b.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(0.8)' }], { duration: 220, fill: 'forwards' }).finished.then(() => b.remove());
        banner = null;
      }
      const orb = mk('pr-orb', back);
      orb.animate([{ opacity: 0, transform: 'scale(0.2)' }, { opacity: 0.95, transform: 'scale(1.15)' }], { duration: charge, easing: 'ease-in', fill: 'forwards' });
      for (let i = 0, n = 22 + k * 10; i < n; i++) {
        const d = mk('pr-dot', front);
        const a = Math.random() * Math.PI * 2;
        const r = Math.max(vw, vh) * (0.35 + Math.random() * 0.3);
        const sz = 0.6 + Math.random() * 1.2;
        void d.animate(
          [
            { opacity: 0, transform: `translate(${Math.cos(a) * r}px, ${Math.sin(a) * r}px) scale(${sz})` },
            { opacity: 1, offset: 0.3 },
            { opacity: 0.9, transform: `translate(0, 0) scale(${sz * 0.4})` },
          ],
          { duration: 520 + Math.random() * 380, delay: Math.random() * (charge - 650), easing: 'cubic-bezier(.55,0,.9,.4)', fill: 'both' },
        ).finished.then(() => d.remove());
      }
      await this.wait(charge);
      // はじける: 白い光・衝撃の輪・光の筋・画面ゆれ。その瞬間にパックが変わる
      stage.classList.remove('shake');
      void orb.animate([{ opacity: 0.95 }, { opacity: 0, transform: 'scale(1.8)' }], { duration: 300, fill: 'forwards' }).finished.then(() => orb.remove());
      const flash = mk('pr-flash', front);
      void flash.animate([{ opacity: 1 }, { opacity: 1, offset: 0.15 }, { opacity: 0 }], { duration: last ? 1000 : 650, easing: 'ease-out', fill: 'forwards' }).finished.then(() => flash.remove());
      packEl.style.setProperty('--img', `url("${packArt(to)}")`);
      packEl.style.filter = `drop-shadow(0 0 ${10 + k * 6}px ${c}) drop-shadow(0 0 ${28 + k * 14}px ${c})`;
      packEl.animate([{ scale: '1.5' }, { scale: '0.9', offset: 0.35 }, { scale: '1.06', offset: 0.65 }, { scale: '1' }], { duration: 650, easing: 'ease-out' });
      const amp = 10 + k * 6;
      stage.animate(
        [{ translate: '0 0' }, { translate: `${-amp}px ${amp * 0.6}px` }, { translate: `${amp * 0.8}px ${-amp * 0.7}px` }, { translate: `${-amp * 0.5}px ${amp * 0.4}px` }, { translate: `${amp * 0.3}px 0` }, { translate: '0 0' }],
        { duration: 420, easing: 'ease-out' },
      );
      for (let i = 0; i < (last ? 3 : 2); i++) {
        const ring = mk('pr-ring', front);
        void ring.animate([{ opacity: 1, transform: 'scale(0.3)' }, { opacity: 0, transform: `scale(${3 + i})` }], { duration: 700 + i * 220, delay: i * 120, easing: 'cubic-bezier(.1,.7,.3,1)', fill: 'both' }).finished.then(() => ring.remove());
      }
      rays?.remove();
      rays = mk(`pr-rays${to === 'rainbow' ? ' rb' : ''}`, back);
      rays.style.setProperty('--prc', c);
      rays.animate([{ opacity: 0, scale: '0.5' }, { opacity: 1, scale: '1' }], { duration: 450, easing: 'ease-out', fill: 'forwards' });
      stage.style.setProperty('--glow2', c);
      this.burst($('pkSparks'), 0, 5);
      if (to === 'rainbow') this.confetti($('pkWaves'));
      // 文字: 大きく飛びこんで、ぴたっと止まる
      banner = mk(`pr-banner${to === 'rainbow' ? ' rb' : ''}`, front);
      banner.style.cssText = `--c:${c};--c1:${c1};--c2:${c2}`;
      banner.innerHTML = `<small>ランクアップ！</small><b>${PROMO_NAME[to]}</b>${to === 'rainbow' ? '<em>★5 2枚確定！</em>' : ''}`;
      banner.animate(
        [{ opacity: 0, transform: 'scale(2.6)', filter: 'blur(10px)' }, { opacity: 1, transform: 'scale(0.92)', filter: 'blur(0)', offset: 0.55 }, { transform: 'scale(1)' }],
        { duration: 520, easing: 'cubic-bezier(.2,.9,.3,1)' },
      );
      banner.querySelector('em')?.animate(
        [{ opacity: 0, transform: 'scale(0.4)' }, { opacity: 1, transform: 'scale(1.25)', offset: 0.6 }, { opacity: 1, transform: 'scale(1)' }],
        { duration: 480, delay: 650, easing: 'ease-out', fill: 'both' },
      );
      await this.wait(last ? (to === 'rainbow' ? 2000 : 1300) : 950);
    }
    // もとの流れ（ため → 開ける）へ
    stage.classList.remove('promo');
    stage.style.removeProperty('--glow2');
    for (const el of [back, front]) void el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 350, fill: 'forwards' }).finished.then(() => el.remove());
    await this.wait(300);
  }

  /** パックを破る前の「ため」。当たりの予告になる */
  private async charge(stage: HTMLElement, tier: string, hi: number) {
    const waves = $('pkWaves');
    stage.classList.add('shake');
    if (tier === '3') {
      await this.wait(450);
    } else if (tier === '4') {
      // ★4: 破れ目から金の光がもれる
      stage.classList.add('leak');
      await this.wait(850);
    } else if (tier === 'm') {
      // ★4 以上が2枚以上: 当たりの数だけ、ドクンと光の輪が出て、だんだん強くゆれる
      stage.classList.add('leak');
      for (let i = 0; i < Math.min(hi, 3); i++) {
        stage.style.setProperty('--sa', String(1 + i * 0.6));
        this.wave(waves);
        await this.wait(500);
      }
      await this.wait(150);
    } else {
      // ★5: まわりが暗くなり、にじ色の光がもれて、光の輪が何度も出ながら大きくゆれる
      stage.classList.add('leak', 'charge5');
      for (let i = 0; i < 4; i++) {
        stage.style.setProperty('--sa', String(1 + i * 0.75));
        if (i) this.wave(waves);
        await this.wait(430);
      }
    }
    stage.classList.remove('shake', 'leak', 'charge5');
  }

  private wave(box: HTMLElement) {
    const w = document.createElement('i');
    w.className = 'wv';
    box.append(w);
    setTimeout(() => w.remove(), 900);
  }

  /** ★5: 上から紙ふぶき */
  private confetti(box: HTMLElement) {
    const colors = ['#ff8fd0', '#ffe066', '#7cf0b8', '#7cbcff', '#c9a2ff', '#ffffff'];
    for (let i = 0; i < 40; i++) {
      const c = document.createElement('i');
      c.className = 'cf';
      c.style.cssText = `--x:${Math.random() * 100}%;--c:${colors[i % colors.length]};--dx:${(Math.random() - 0.5) * 160}px;--r:${(Math.random() - 0.5) * 1080}deg;--d:${2.2 + Math.random() * 1.6}s;--w:${0.35 + Math.random() * 0.9}s`;
      box.append(c);
    }
  }

  /** 破れた瞬間に飛び散る光のつぶ（数をしぼって軽く） */
  private burst(box: HTMLElement, y0: number, best: number) {
    const n = best >= 5 ? 30 : best > 4 ? 26 : best >= 4 ? 20 : 14;
    for (let i = 0; i < n; i++) {
      const s = document.createElement('i');
      if (i % 3 === 0) s.className = 'st';
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3;
      const dist = 90 + Math.random() * 180;
      s.style.cssText = `top:${y0}px;--dx:${Math.cos(a) * dist}px;--dy:${Math.sin(a) * dist + 40}px;--r:${Math.random() * 360}deg;--s:${0.7 + Math.random() * 0.9};--d:${0.7 + Math.random() * 0.6}s;--w:${Math.random() * 0.15}s`;
      box.append(s);
    }
  }
}

/** カード1枚を絵にする（3D の演出で板に貼る）。画面のカード（.ccard）と同じ見た目 */
async function cardCanvas(d: CardDef): Promise<HTMLCanvasElement> {
  const W = 360;
  const H = 504;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const frame: Record<number, [string[], string]> = {
    1: [['#d9a066', '#a86b35'], '#6e4321'], 2: [['#8fc0f0', '#3d6fae'], '#9aa7b6'], 3: [['#a7dc74', '#4f9a35'], '#b9c4b0'],
    4: [['#ffe680', '#d49a14'], '#9a6a00'], 5: [['#ff9ad5', '#ffd36e', '#8ef0c0', '#8ec5ff', '#c99bff'], '#ffffff'],
  };
  const [cols, border] = frame[d.star] ?? frame[1]!;
  const lg = d.star === 5 ? g.createLinearGradient(0, 0, W, H) : g.createLinearGradient(0, 0, 0, H);
  cols.forEach((col, i) => lg.addColorStop(i / (cols.length - 1), col));
  g.fillStyle = border;
  g.beginPath();
  g.roundRect(0, 0, W, H, 26);
  g.fill();
  g.fillStyle = lg;
  g.beginPath();
  g.roundRect(8, 8, W - 16, H - 16, 20);
  g.fill();
  const ax = 20, ay = 20, aw = W - 40, ah = H - 40;
  g.save();
  g.beginPath();
  g.roundRect(ax, ay, aw, ah, 14);
  g.clip();
  g.fillStyle = '#fff6e6';
  g.fillRect(ax, ay, aw, ah);
  const src = hasArt(d.id) ? cardArt(d.id) : '';
  if (src) {
    const im = new Image();
    im.src = src;
    await im.decode().catch(() => {});
    if (im.naturalWidth) g.drawImage(im, ax, ay, aw, ah);
  }
  const sg = g.createLinearGradient(0, ay + ah * 0.72, 0, ay + ah);
  sg.addColorStop(0, 'rgba(40,22,8,0)');
  sg.addColorStop(1, 'rgba(40,22,8,0.6)');
  g.fillStyle = sg;
  g.fillRect(ax, ay + ah * 0.72, aw, ah * 0.28);
  g.restore();
  g.font = '900 44px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.shadowColor = 'rgba(120,70,0,0.9)';
  g.shadowBlur = 6;
  g.fillStyle = '#ffd21f';
  g.fillText('★'.repeat(d.star), W / 2, H - 34);
  return c;
}

/** パックの破れ目: 上の切れ端と本体を、同じギザギザで切り分ける */
function tearClips(t: number) {
  const pts: string[] = [];
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * 100;
    const y = t * 100 + (i % 2 ? 1.3 : -1.1) + Math.sin(i * 1.7) * 0.6;
    pts.push(`${x.toFixed(1)}% ${y.toFixed(2)}%`);
  }
  const top = `polygon(0% 0%, 100% 0%, ${[...pts].reverse().join(', ')})`;
  const bottom = `polygon(${pts.join(', ')}, 100% 100%, 0% 100%)`;
  return { top, bottom };
}

/** おためし用（ひとりで練習の ?cardtest）: 今日からカード集めイベントをやっていることにする */
export function cardTestMode(now: number) {
  const d = jstDay(now);
  CARD_EVENT.start = d;
  CARD_EVENT.end = jstDay(now + 30 * 86400_000);
}

