// スロット台「マージラッシュ」の中身（初代パチスロ化物語・サミー5号機 準拠）。
// ・21コマ配列（左：BAR下チェリー／白7(レイナ7)下チェリー／赤7／合体×2、中右：合体×3均等配置）
// ・停止形：右下がりベル／上段平行ベル／中段強ベル／右下がりスイカ／上段平行スイカ／
//           中段リプレイ／右上がりリプレイ／ベル小V(チャンス目A)／スイカハズレ(チャンス目B)／
//           下段チェリー＋合体有無(弱・強チェリー)／中段チェリー(確定)
// ・通常時：通常／高確／超高確（スイカ等で高確移行）＋ 解呪連モード（ショート／ミドル／ロング）＋ 天井 999G（AT＋倍倍確定）
// ・CZ「商店街チャンス」15G：毎ゲームの成立役＆合体図柄の停止個数（1/2/3個）で完全ガチ抽選（3個揃いはAT確定）
// ・AT「マージラッシュ」：差枚数管理（1セット 150枚〜、上限なし）。レア役＆合体図柄から「倍倍チャンス」メインで増やす
// ・AT終了後：3Gの引き戻しゾーン「ラストオーダー」（夢ノ時間を終わらせるな）＋ 解呪連モード移行抽選

export type Sym = 'R7' | 'G7' | 'BAR' | 'RP' | 'BL' | 'CH' | 'SU' | 'CF' | 'MG';
export const SYMS: Sym[] = ['R7', 'G7', 'BAR', 'RP', 'BL', 'CH', 'SU', 'MG'];
export const SYM_NAME: Record<Sym, string> = {
  R7: '赤7', G7: 'レイナ7', BAR: 'BAR', RP: 'リプレイ', BL: 'ベル', CH: 'チェリー', SU: 'スイカ', CF: 'ブランク', MG: '合体図柄',
};

/**
 * リール配列（21コマ・初代パチスロ化物語の図柄構成＆停止形準拠）。
 * 中段に止まる番号 c のとき、visible(r, c) = [上段(c+1), 中段(c), 下段(c-1)]（リールは下へ回る）。
 * ・左：BAR下にチェリー（上段ベル・中段リプ・下段BAR ／ 中段BAR・下段チェリー ／ 上段BAR・中段チェリー ／ 上段スイカ）
 *       レイナ7(白7ポジ)付近も同じ構成。合体図柄×2、独自ブランク図柄なし
 * ・中／右：合体図柄を 2, 9, 16（7コマ等間隔）に3箇所配置し、強チェリー時は必ず中・右枠内に合体図柄が停止
 */
export const REELS: Sym[][] = [
  ['BL', 'MG', 'CH', 'BAR', 'RP', 'BL', 'SU', 'R7', 'RP', 'BL', 'MG', 'CH', 'G7', 'RP', 'BL', 'SU', 'MG', 'RP', 'BL', 'SU', 'RP'],
  ['RP', 'BL', 'MG', 'SU', 'RP', 'BL', 'R7', 'SU', 'RP', 'MG', 'BL', 'SU', 'BAR', 'RP', 'BL', 'G7', 'MG', 'RP', 'BL', 'SU', 'R7'],
  ['BL', 'RP', 'MG', 'SU', 'BL', 'RP', 'G7', 'BAR', 'BL', 'MG', 'RP', 'SU', 'R7', 'BL', 'RP', 'BAR', 'MG', 'BL', 'RP', 'SU', 'G7'],
];
export const N = 21;
export const MAX_SLIDE = 4;
const mod = (i: number) => ((i % N) + N) % N;
export const symAt = (r: number, i: number) => REELS[r]![mod(i)]!;
/** 中段 c のときに、枠内（上・中・下段）に見える絵柄 */
export const visible = (r: number, c: number) => [symAt(r, c + 1), symAt(r, c), symAt(r, c - 1)];

/** 小役フラグ（初代パチスロ化物語の役構成） */
export type Flag =
  | 'HZ' | 'RP'
  | 'BELL_L' | 'BELL_C' | 'BELL_R' | 'BELL' | 'SBELL'
  | 'WCH' | 'SCH' | 'SU' | 'CHANCE' | 'CHANCE_B' | 'KAKU';

export const FLAG_NAME: Record<Flag, string> = {
  HZ: 'ハズレ',
  RP: 'リプレイ',
  BELL_L: '押し順ベル（左）',
  BELL_C: '押し順ベル（中）',
  BELL_R: '押し順ベル（右）',
  BELL: '共通ベル',
  SBELL: '強ベル',
  WCH: '弱チェリー',
  SCH: '強チェリー',
  SU: 'スイカ',
  CHANCE: 'チャンス目A',
  CHANCE_B: 'チャンス目B',
  KAKU: '確定チェリー',
};
export const RARE: Flag[] = ['WCH', 'SCH', 'SU', 'CHANCE', 'CHANCE_B', 'SBELL', 'KAKU'];
const BELL_ORDER: Partial<Record<Flag, number>> = { BELL_L: 0, BELL_C: 1, BELL_R: 2 };

/** 初代化物語準拠の小役確率（分母 65536） */
function table(setting: number, at: boolean): [Flag, number][] {
  const s = setting - 1; // 0..5
  return [
    ['RP', at ? 26000 : 8978],
    ['BELL_L', 9800], ['BELL_C', 9800], ['BELL_R', 9800],
    ['BELL', 1638],
    ['SBELL', 45 + s],           // 強ベル: 1/1456 〜 1/1310
    ['WCH', 500 + s * 10],       // 弱チェリー: 1/131 〜 1/119（設定差あり）
    ['SCH', 328 + s * 6],        // 強チェリー: 1/200 〜 1/183
    ['SU', 750 + s * 20],        // スイカ: 1/87 〜 1/77（設定差あり）
    ['CHANCE', 340],             // チャンス目A: 1/192
    ['CHANCE_B', 340],           // チャンス目B: 1/192（A+B合算 1/96.4）
    ['KAKU', 5],                 // 確定チェリー（中段チェリー）
  ];
}

/** 停止形パターン（各リールで [段(0上/1中/2下), 図柄] または非一致条件を指定） */
export type WinKind = 'RP' | 'BL' | 'SBELL' | 'SU' | 'CHANCE' | 'CHANCE_B' | 'R7' | 'G7' | 'BAR';
type Pattern = { win: WinKind; cells: [0 | 1 | 2, Sym, boolean?][] }; // 3番目の true は「その図柄以外」
type Target = { pat: Pattern | null; alt?: Pattern; cherry: 'none' | 'lower' | 'center'; mg: boolean[]; mgStrict?: boolean };

const PAT_RP_MID: Pattern = { win: 'RP', cells: [[1, 'RP'], [1, 'RP'], [1, 'RP']] };             // 中段リプレイ
const PAT_RP_UP: Pattern = { win: 'RP', cells: [[2, 'RP'], [1, 'RP'], [0, 'RP']] };              // 右上がりリプレイ
const PAT_BL_DIAG: Pattern = { win: 'BL', cells: [[0, 'BL'], [1, 'BL'], [2, 'BL']] };            // 右下がりベル
const PAT_BL_TOP: Pattern = { win: 'BL', cells: [[0, 'BL'], [0, 'BL'], [0, 'BL']] };             // 上段平行ベル
const PAT_SBELL_MID: Pattern = { win: 'SBELL', cells: [[1, 'BL'], [1, 'BL'], [1, 'BL']] };       // 強ベル（中段平行ベル）
const PAT_SU_DIAG: Pattern = { win: 'SU', cells: [[0, 'SU'], [1, 'SU'], [2, 'SU']] };            // 右下がりスイカ
const PAT_SU_TOP: Pattern = { win: 'SU', cells: [[0, 'SU'], [0, 'SU'], [0, 'SU']] };             // 上段平行スイカ
const PAT_CHANCE_A: Pattern = { win: 'CHANCE', cells: [[0, 'BL'], [2, 'BL'], [0, 'BL']] };       // チャンス目A（ベル小V）
const PAT_CHANCE_B: Pattern = { win: 'CHANCE_B', cells: [[0, 'SU'], [1, 'SU'], [1, 'BL']] };     // チャンス目B（スイカテンパイハズレ）
const patSeven = (s: 'R7' | 'G7' | 'BAR'): Pattern => ({ win: s, cells: [[1, s], [1, s], [1, s]] });

function targetOf(flag: Flag, firstReel: number | null, special: Sym | null, mg: boolean[], variant: number): Target {
  if (special === 'R7' || special === 'G7' || special === 'BAR') {
    return { pat: patSeven(special), alt: PAT_RP_MID, cherry: 'none', mg };
  }
  switch (flag) {
    case 'RP':
      // 中段リプレイと右上がりリプレイを織り交ぜる
      return { pat: variant < 0.35 ? PAT_RP_UP : PAT_RP_MID, alt: PAT_RP_MID, cherry: 'none', mg };
    case 'BELL':
      return { pat: PAT_BL_DIAG, alt: PAT_BL_TOP, cherry: 'none', mg };
    case 'BELL_L': case 'BELL_C': case 'BELL_R':
      if (firstReel !== null && firstReel !== BELL_ORDER[flag]) return { pat: null, cherry: 'none', mg };
      // 押し順ベル：右下がりベル＋上段平行ベルを織り交ぜる
      return { pat: variant < 0.3 ? PAT_BL_TOP : PAT_BL_DIAG, alt: PAT_BL_DIAG, cherry: 'none', mg };
    case 'SBELL':
      // 強ベル：中段一直線ベル揃い！
      return { pat: PAT_SBELL_MID, alt: PAT_BL_DIAG, cherry: 'none', mg };
    case 'SU':
      // スイカ：右下がりスイカ（メイン）＋上段平行スイカ
      return { pat: variant < 0.25 ? PAT_SU_TOP : PAT_SU_DIAG, alt: PAT_SU_DIAG, cherry: 'none', mg };
    case 'CHANCE':
      return { pat: PAT_CHANCE_A, cherry: 'none', mg };
    case 'CHANCE_B':
      return { pat: PAT_CHANCE_B, alt: PAT_CHANCE_A, cherry: 'none', mg };
    // 化物語のチェリー制御：弱＝下段チェリー＋合体なし／強＝下段チェリー＋中右に合体停止／確定＝中段チェリー
    case 'WCH': return { pat: null, cherry: 'lower', mg: [false, false, false], mgStrict: true };
    case 'SCH': return { pat: null, cherry: 'lower', mg: [false, true, true], mgStrict: true };
    case 'KAKU': return { pat: null, cherry: 'center', mg };
    default: return { pat: null, cherry: 'none', mg };
  }
}

/** 3リールの停止位置（上・中・下段すべて）から化物語の成立ラインを判定 */
export function stopsWin(stops: number[]): WinKind | null {
  const v = [visible(0, stops[0]!), visible(1, stops[1]!), visible(2, stops[2]!)];
  const [l, c, r] = [v[0]!, v[1]!, v[2]!];
  // 7・BAR揃い（中段）
  if (l[1] === c[1] && c[1] === r[1] && (l[1] === 'R7' || l[1] === 'G7' || l[1] === 'BAR')) return l[1];
  // 強ベル（中段平行ベル）
  if (l[1] === 'BL' && c[1] === 'BL' && r[1] === 'BL') return 'SBELL';
  // ベル揃い（右下がり・上段平行）
  if ((l[0] === 'BL' && c[1] === 'BL' && r[2] === 'BL') || (l[0] === 'BL' && c[0] === 'BL' && r[0] === 'BL')) return 'BL';
  // スイカ揃い（右下がり・上段平行・中段）
  if (
    (l[0] === 'SU' && c[1] === 'SU' && r[2] === 'SU') ||
    (l[0] === 'SU' && c[0] === 'SU' && r[0] === 'SU') ||
    (l[1] === 'SU' && c[1] === 'SU' && r[1] === 'SU')
  ) return 'SU';
  // リプレイ揃い（中段平行・右上がり）
  if ((l[1] === 'RP' && c[1] === 'RP' && r[1] === 'RP') || (l[2] === 'RP' && c[1] === 'RP' && r[0] === 'RP')) return 'RP';
  // チャンス目A（ベル小V字：左上段・中下段・右上段）
  if (l[0] === 'BL' && c[2] === 'BL' && r[0] === 'BL') return 'CHANCE';
  // チャンス目B（スイカテンパイハズレ：左上段SU・中中段SU・右中段BL＆SU非揃い）
  if (l[0] === 'SU' && c[1] === 'SU' && r[1] === 'BL') return 'CHANCE_B';
  return null;
}

/** 止まった3つのリールの見た目 → 払い出し・チェリー・合体図柄数 */
export function judge(stops: number[]): { payout: number; replay: boolean; line: WinKind | null; cherry: 'none' | 'lower' | 'upper' | 'center'; mg: number } {
  const w = stopsWin(stops);
  const lv = visible(0, stops[0]!);
  const cherry = lv[1] === 'CH' ? 'center' : lv[2] === 'CH' ? 'lower' : lv[0] === 'CH' ? 'upper' : 'none';
  let payout = 0;
  let replay = false;
  if (w === 'BL' || w === 'SBELL') payout = 9;
  else if (w === 'SU') payout = 5;
  else if (w) replay = true;
  if (cherry !== 'none') payout += 2;
  const mg = [0, 1, 2].filter((r) => visible(r, stops[r]!).includes('MG')).length;
  return { payout, replay, line: w, cherry, mg };
}

/**
 * リール制御: 押した位置 p から 0〜4コマのうち、どこで止めるか。
 * 当たった役は化物語と同じ停止形へ引き込み、当たっていない役は蹴飛ばす。
 */
export function control(r: number, p: number, stops: (number | null)[], t: Target): number {
  const cands = Array.from({ length: MAX_SLIDE + 1 }, (_, k) => mod(p + k));
  const others = stops.map((s, i) => (i === r ? null : s));
  const left = others.filter((s, i) => i !== r && s === null).length;
  let best = cands[0]!;
  let bestScore = -Infinity;
  for (const c of cands) {
    const v = visible(r, c);
    let score = -(((c - p) % N + N) % N) * 0.01;
    if (r === 0) {
      const top = v[0] === 'CH';
      const mid = v[1] === 'CH';
      const bot = v[2] === 'CH';
      if (t.cherry === 'none' && (top || mid || bot)) continue;
      if (t.cherry === 'lower') score += bot ? 14 : mid ? 1 : top ? -2 : -8;
      if (t.cherry === 'center') score += mid ? 14 : bot ? 4 : -8;
      // 通常ハズレ・ベル・リプレイ時に左BAR狙いなら「下段BAR（上段ベル・中段リプ・下段BAR）」を優先
      if (t.cherry === 'none' && v[2] === 'BAR' && t.pat?.win !== 'SBELL' && t.pat?.win !== 'SU' && t.pat?.win !== 'CHANCE_B') {
        score += 0.35;
      }
    }
    if (t.pat) {
      const [row, sym, neg] = t.pat.cells[r]!;
      const ok = neg ? !v.includes(sym) : v[row] === sym;
      if (ok) score += 6;
    }
    if (t.alt) {
      const [row, sym, neg] = t.alt.cells[r]!;
      const ok = neg ? !v.includes(sym) : v[row] === sym;
      if (ok) score += 3;
    }
    const mgVis = v.includes('MG');
    const mgW = t.mgStrict ? 8 : 2.5;
    if (t.mg[r]) score += mgVis ? mgW : 0;
    else if (mgVis) score -= mgW;

    if (left === 0) {
      const full = [0, 1, 2].map((i) => (i === r ? c : others[i]!));
      const w = stopsWin(full);
      const want = t.pat ? t.pat.win : null;
      const alt = t.alt ? t.alt.win : null;
      if (w && w !== want && w !== alt) continue; // 当たっていない役がそろう → 蹴飛ばし
      if (want && w === want) score += 24;
      else if (alt && w === alt) score += 12;
    } else if (!t.pat) {
      const placed = others.map((s, i) => (s === null ? null : visible(i, s)));
      if (placed[0] && r === 1) {
        if (placed[0][1] === 'RP' && v[1] === 'RP') score -= 4;
        if (placed[0][2] === 'RP' && v[1] === 'RP') score -= 4;
        if (placed[0][0] === 'BL' && (v[1] === 'BL' || v[0] === 'BL' || v[2] === 'BL')) score -= 4;
        if (placed[0][1] === 'BL' && v[1] === 'BL') score -= 4;
        if (placed[0][0] === 'SU' && (v[1] === 'SU' || v[0] === 'SU')) score -= 6;
      }
      if (placed[1] && r === 0) {
        if (placed[1][1] === 'RP' && (v[1] === 'RP' || v[2] === 'RP')) score -= 4;
        if (placed[1][1] === 'BL' && (v[0] === 'BL' || v[1] === 'BL')) score -= 4;
        if (placed[1][0] === 'BL' && v[0] === 'BL') score -= 4;
        if (placed[1][2] === 'BL' && v[0] === 'BL') score -= 4;
        if (placed[1][1] === 'SU' && v[0] === 'SU') score -= 6;
      }
      if (placed[2] && r === 1) {
        if (placed[2][1] === 'RP' && v[1] === 'RP') score -= 4;
        if (placed[2][0] === 'RP' && v[1] === 'RP') score -= 4;
        if (placed[2][2] === 'BL' && v[1] === 'BL') score -= 4;
        if (placed[2][0] === 'BL' && (v[0] === 'BL' || v[2] === 'BL')) score -= 4;
      }
    }
    if (score > bestScore) { bestScore = score; best = c; }
  }
  return best;
}

// ---------- 台の状態（初代パチスロ化物語準拠） ----------
/** 内部状態（通常／高確／超高確） */
export type Mode = 0 | 1 | 2;
export const MODE_NAME = ['通常', '高確', '超高確'];
/** 解呪連モード（なし／ショート／ミドル／ロング） */
export type RenMode = 0 | 1 | 2 | 3;
export const REN_NAME = ['通常', '連ショート', '連ミドル', '連ロング'];
/** 天井（初代化物語と同じ 999G） */
export const TENJO_GAMES = 999;
/** AT 1セットの初期差枚数（初代化物語と同じ 150枚） */
export const AT_SET = 150;
/** 上位 AT（超フリーズ時）の初期差枚数 */
export const AT_SUPER = 300;
/** CZ「商店街チャンス」（解呪ノ儀）のゲーム数 */
export const CZ_GAMES = 15;
/** AT終了後の引き戻し「ラストオーダー」（夢ノ時間を終わらせるな）のゲーム数 */
export const BACK_GAMES = 3;

export type State = 'normal' | 'cz' | 'at' | 'bai' | 'back';
export type BaiKind = 'bai' | 'oni' | 'goku';
export const BAI_NAME: Record<BaiKind, string> = { bai: 'マージ倍チャンス', oni: '超マージ倍', goku: '極マージ倍' };

/** 化物語「倍倍チャンス」と同じ保留パネル（横に6個並んで左へ流れていく） */
export type BaiPanel =
  | { k: 'mult'; v: number; label: string }
  | { k: 'base'; v: number; label: string }
  | { k: 'char'; who: 'reina' | 'gorou' | 'misaki'; label: string }
  | { k: 'super'; label: string }
  | { k: 'ex'; label: string }
  | { k: 'danger'; label: string };

export type BaiState = {
  kind: BaiKind;
  base: number;
  mult: number;
  games: number;
  queue: BaiPanel[];
};

export type Lock = 'none' | 'short' | 'long' | 'freeze' | 'super';
export type Notice =
  | { t: 'czWin'; by: 'rare' | 'ren' }
  | { t: 'czStart' }
  | { t: 'czAura'; level: number }
  | { t: 'czEnd'; ok: boolean; ex: boolean }
  | { t: 'atWin'; by: 'rare' | 'tenjo' | 'kaku' }
  | { t: 'atStart'; coins: number; upper: boolean }
  | { t: 'add'; coins: number; by: Flag | 'bai' }
  | { t: 'baiStart'; kind: BaiKind }
  | { t: 'baiGame'; panel: BaiPanel; got: boolean; survived?: boolean; base: number; mult: number; text: string; service: boolean }
  | { t: 'baiEnd'; base: number; mult: number; total: number }
  | { t: 'atEnd'; got: number }
  | { t: 'backStart' }
  | { t: 'backEnd'; ok: boolean }
  | { t: 'complete' };

export type AimMgColor = 'blue' | 'green' | 'red' | 'rainbow';
export type StartInfo = {
  flag: Flag;
  nav: number | null;
  special: Sym | null;
  zencho: { to: 'cz' | 'at'; left: number } | null;
  free: boolean;
  lock: Lock;
  /** 合体図柄（怪異ポジ）を停止させるリール */
  mg: boolean[];
  /** 「合体を狙え！」カットイン色 */
  aimMg: AimMgColor | null;
};
export type EndInfo = { payout: number; replay: boolean; notices: Notice[]; line: WinKind | null; cherry: 'none' | 'lower' | 'upper' | 'center'; mg: number };

export class SlotMachine {
  state: State = 'normal';
  /** 内部状態: 0 通常 / 1 高確 / 2 超高確（通常時・AT中共通） */
  mode: Mode = 0;
  /** 解呪連モード: 0 なし / 1 ショート / 2 ミドル / 3 ロング */
  ren: RenMode = 0;
  /** AT終了後からの通常ゲーム数（999G天井） */
  games = 0;
  totalGames = 0;
  /** AT 残り差枚数 */
  atLeft = 0;
  atGot = 0;
  upper = false;
  /** マージ倍チャンス */
  bai: BaiState | null = null;
  baiStock = 0;
  /** CZ「商店街チャンス」残りG・内部成功フラグ・オーラ色(0青/1緑/2赤/3虹) */
  czLeft = 0;
  czOk = false;
  czAura = 0;
  /** AT後引き戻し（3G） */
  backLeft = 0;
  backOk = false;
  diff = 0;
  /** 前兆（CZまたはAT突入までの残りG） */
  zencho: { to: 'cz' | 'at'; left: number } | null = null;
  pendingAt = 0;
  pendingUpper = false;
  nextSpecial: Sym | null = null;
  counts = { at: 0, cz: 0, czOk: 0 };
  private cur: { flag: Flag; first: number | null; stops: (number | null)[]; special: Sym | null; free: boolean; mg: boolean[]; mgTarget: number; variant: number } | null = null;
  replay = false;
  setting: number;
  private rng: () => number;

  constructor(setting: number, rng: () => number = Math.random) {
    this.setting = setting;
    this.rng = rng;
  }

  get inAt() { return this.state === 'at' || this.state === 'bai'; }

  private draw(): Flag {
    let r = Math.floor(this.rng() * 65536);
    for (const [f, n] of table(this.setting, this.inAt)) {
      r -= n;
      if (r < 0) return f;
    }
    return 'HZ';
  }

  private win(p: number) { return this.rng() < p; }
  private sBonus() { return (this.setting - 1) / 5; } // 0..1
  private pick<T>(list: [T, number][]): T {
    let r = this.rng() * list.reduce((a, [, w]) => a + w, 0);
    for (const [v, w] of list) { r -= w; if (r < 0) return v; }
    return list[list.length - 1]![0];
  }

  /** 合体図柄（怪異ポジ）を何個停止させるか（CZ中・AT中はこれがそのまま本物の抽選に直結する！） */
  private mgCount(flag: Flag): number {
    if (flag === 'KAKU') return 3;
    if (flag === 'WCH') return 0;
    if (flag === 'SCH') return 2;
    if (this.state === 'cz') {
      // 解呪ノ儀: 毎ゲーム合体図柄の停止個数を抽選（1個/2個/3個がそのままAT抽選に直結！）
      if (flag === 'HZ') return this.pick([[0, 68], [1, 18], [2, 11], [3, 3]]);
      if (RARE.includes(flag)) return this.pick([[0, 35], [1, 35], [2, 24], [3, 6]]);
      return this.pick([[0, 92], [1, 6], [2, 2]]);
    }
    if (this.state === 'at') {
      // AT中: ハズレやレア役の一部で合体図柄停止 → 倍倍チャンスの抽選契機！
      if (flag === 'HZ') return this.pick([[0, 88], [1, 8], [2, 3.5], [3, 0.5]]);
      if (RARE.includes(flag)) return this.pick([[0, 45], [1, 35], [2, 18], [3, 2]]);
      return 0;
    }
    if (this.state === 'bai') return flag === 'HZ' ? this.pick([[0, 84], [1, 11], [2, 4], [3, 1]]) : 0;
    if (this.zencho) return this.pick([[0, 30], [1, 30], [2, 26], [3, this.zencho.to === 'at' ? 14 : 6]]);
    if (RARE.includes(flag)) return this.pick([[0, 45], [1, 35], [2, 17], [3, 3]]);
    return this.pick([[0, 90], [1, 8], [2, 2]]);
  }

  /** 「合体を狙え！」カットインを出すか＆色（ハズレ成立時なので小役の払い出しに影響しない） */
  private aimMgOf(flag: Flag, n: number, special: Sym | null, nav: number | null, lock: Lock): AimMgColor | null {
    if (flag !== 'HZ' || special !== null || nav !== null || lock !== 'none') return null;
    if (n <= 0) return null;
    if (this.state === 'cz') {
      if (n === 3) return this.win(0.45) ? 'rainbow' : 'red';
      if (n === 2) return this.win(0.55) ? 'red' : 'green';
      return this.win(0.35) ? 'blue' : null;
    }
    if (this.state === 'at' || this.state === 'bai') {
      if (n === 3) return this.win(0.4) ? 'rainbow' : 'red';
      if (n === 2) return this.win(0.75) ? 'red' : 'green';
      return this.win(0.3) ? 'blue' : null;
    }
    if (this.zencho) {
      if (n === 3) return this.win(0.85) ? (this.zencho.to === 'at' && this.win(0.35) ? 'rainbow' : 'red') : null;
      if (n === 2) return this.win(0.65) ? (this.win(0.35) ? 'red' : 'green') : null;
      return null;
    }
    if (n >= 2 && this.win(0.7)) return this.win(0.25) ? 'red' : 'green';
    return null;
  }

  /** リールロック: ショート＝レア役、ロング＝強いレア役、フリーズ＝確定チェリー */
  private lockOf(flag: Flag): Lock {
    if (flag === 'KAKU') return this.win(0.25) ? 'super' : 'freeze';
    if (flag === 'SBELL') return this.pick([['none', 30], ['short', 30], ['long', 40]]);
    if (flag === 'SCH') return this.pick([['none', 45], ['short', 25], ['long', 30]]);
    if (flag === 'CHANCE' || flag === 'CHANCE_B') return this.pick([['none', 45], ['short', 30], ['long', 25]]);
    if (flag === 'WCH' || flag === 'SU') return this.pick([['none', 86], ['short', 14]]);
    if (this.zencho?.to === 'at' && this.zencho.left <= 1) return this.pick([['none', 70], ['long', 30]]);
    return 'none';
  }

  /** レバー: 内部抽選 */
  start(): StartInfo {
    const free = this.replay;
    this.replay = false;
    const flag = this.draw();
    const special = this.nextSpecial && flag === 'RP' ? this.nextSpecial : null;
    if (special) this.nextSpecial = null;
    const n = this.mgCount(flag);
    let mg: boolean[];
    if (flag === 'WCH') mg = [false, false, false];
    else if (flag === 'SCH') mg = [false, true, true];
    else {
      const reels = [0, 1, 2].sort(() => this.rng() - 0.5).slice(0, n);
      mg = [0, 1, 2].map((r) => reels.includes(r));
    }
    const variant = this.rng();
    this.cur = { flag, first: null, stops: [null, null, null], special, free, mg, mgTarget: n, variant };
    let nav: number | null = null;
    if (this.inAt && flag in BELL_ORDER) nav = BELL_ORDER[flag]!;
    const lock = this.lockOf(flag);
    const aimMg = this.aimMgOf(flag, n, special, nav, lock);
    return { flag, nav, special, zencho: this.zencho ? { ...this.zencho } : null, free, lock, mg, aimMg };
  }

  /** 第 r リールを、押した位置 p で止める */
  stop(r: number, p: number): number {
    const cur = this.cur!;
    if (cur.first === null) cur.first = r;
    const c = control(r, p, cur.stops, targetOf(cur.flag, cur.first, cur.special, cur.mg, cur.variant));
    cur.stops[r] = c;
    return c;
  }

  /** 3リール停止後：払い出しと初代化物語準拠の状態遷移・抽選 */
  end(): EndInfo {
    const cur = this.cur!;
    const j = judge(cur.stops as number[]);
    const notices: Notice[] = [];
    const flag = cur.flag;
    this.totalGames++;
    if (flag === 'RP' && !j.replay) j.replay = true;
    this.replay = j.replay;
    const net = j.payout - (cur.free ? 0 : 3);
    // 抽選に使う合体図柄個数（内部の怪異フラグ個数。通常小役時にたまたま枠内に映った分は誤爆させない）
    const mgHits = cur.mgTarget;

    if (this.state === 'normal') this.normal(flag, notices);
    else if (this.state === 'cz') this.cz(flag, mgHits, notices);
    else if (this.state === 'back') this.back(flag, mgHits, notices);
    else this.at(flag, mgHits, net, notices);

    this.cur = null;
    return { payout: j.payout, replay: j.replay, notices, line: j.line, cherry: j.cherry, mg: j.mg };
  }

  /** 内部状態（通常→高確→超高確）の昇格・転落（スイカがメイン契機！） */
  private updateHiMode(flag: Flag) {
    const sb = this.sBonus();
    if (flag === 'SU') {
      // スイカは高確・超高確移行の王道契機！
      if (this.mode === 0 && this.win(0.35 + sb * 0.1)) this.mode = 1;
      else if (this.mode === 1 && this.win(0.28 + sb * 0.08)) this.mode = 2;
      return;
    }
    if (flag === 'WCH' && this.mode < 2 && this.win(0.18 + sb * 0.06)) { this.mode = (this.mode + 1) as Mode; return; }
    if (flag === 'BELL' && this.mode === 0 && this.win(0.08 + sb * 0.04)) { this.mode = 1; return; }
    if ((flag === 'SBELL' || flag === 'SCH') && this.mode < 2 && this.win(0.5)) { this.mode = (this.mode + 1) as Mode; return; }
    // ハズレ・押し順ベルで少しずつ転落
    if (this.mode > 0 && (flag === 'HZ' || flag === 'BELL_L' || flag === 'BELL_C' || flag === 'BELL_R')) {
      if (this.win(this.mode === 2 ? 0.055 : 0.035)) this.mode = (this.mode - 1) as Mode;
    }
  }

  /** 解呪連モード（ショート/ミドル/ロング）移行抽選 */
  private tryEnterRen(boost = 1) {
    if (this.ren > 0) return;
    const sb = this.sBonus();
    if (this.win((0.2 + sb * 0.08) * boost)) {
      this.ren = this.pick([[1, 68], [2, 24], [3, 8]]);
    }
  }

  // ---------- 通常時（高確・超高確・解呪連・レア役CZ抽選・999G天井） ----------
  private normal(flag: Flag, notices: Notice[]) {
    this.games++;

    // 前兆中: 残りが0になったら告知して突入
    if (this.zencho) {
      if (--this.zencho.left <= 0) {
        const to = this.zencho.to;
        this.zencho = null;
        if (to === 'cz') this.enterCz(notices);
        else this.enterAt(notices, this.pendingUpper ? AT_SUPER : AT_SET + this.pendingAt, this.pendingUpper);
      }
      return;
    }

    const sb = this.sBonus();

    // 1. 確定チェリー（中段チェリー）: AT＋倍倍ストック確定！
    if (flag === 'KAKU') {
      this.pendingUpper = this.win(0.25);
      this.pendingAt = 0;
      this.baiStock += this.pendingUpper ? 3 : 1;
      notices.push({ t: 'atWin', by: 'kaku' });
      this.zencho = { to: 'at', left: 1 };
      return;
    }

    // 2. 天井 999G 到達: AT「マージラッシュ」＋「倍倍チャンス」確定！
    if (this.games >= TENJO_GAMES) {
      this.pendingAt = 0;
      this.pendingUpper = false;
      this.baiStock = Math.max(1, this.baiStock + 1);
      notices.push({ t: 'atWin', by: 'tenjo' });
      this.zencho = { to: 'at', left: 3 };
      return;
    }

    // 3. AT直撃（強レア役からの薄い直撃・高設定優遇）
    const atDirect: Partial<Record<Flag, number>> = {
      SBELL: 0.08 + sb * 0.04,
      SCH: 0.015 + sb * 0.02,
      CHANCE: 0.008 + sb * 0.012,
      CHANCE_B: 0.01 + sb * 0.014,
      SU: 0.002 + sb * 0.003,
      WCH: 0.002 + sb * 0.003,
    };
    if (this.win(atDirect[flag] ?? 0)) {
      this.pendingAt = 0;
      this.pendingUpper = false;
      notices.push({ t: 'atWin', by: 'rare' });
      this.zencho = { to: 'at', left: 3 + Math.floor(this.rng() * 5) };
      return;
    }

    // 4. レア役からのCZ「商店街チャンス」（解呪ノ儀）抽選（内部状態：通常/高確/超高確で激変！）
    const hiMult = this.mode === 2 ? 2.2 : this.mode === 1 ? 1.5 : 1.0;
    const czBase: Partial<Record<Flag, number>> = {
      WCH: 0.025 + sb * 0.025,
      SU: 0.055 + sb * 0.04,
      CHANCE: 0.14 + sb * 0.05,
      CHANCE_B: 0.16 + sb * 0.05,
      SCH: 0.20 + sb * 0.06,
      SBELL: 0.35 + sb * 0.1,
    };
    const czP = Math.min(0.92, (czBase[flag] ?? 0) * hiMult);
    if (czP > 0 && this.win(czP)) {
      if (flag === 'SCH' || flag === 'SBELL' || flag === 'CHANCE_B') this.tryEnterRen(1.2);
      else this.tryEnterRen(0.8);
      notices.push({ t: 'czWin', by: 'rare' });
      this.zencho = { to: 'cz', left: 3 + Math.floor(this.rng() * 6) };
      return;
    }

    // 5. 解呪連モード滞在中の毎ゲーム高確率CZ抽選＆転落抽選
    if (this.ren > 0) {
      if (this.win(0.068)) {
        notices.push({ t: 'czWin', by: 'ren' });
        this.zencho = { to: 'cz', left: 2 + Math.floor(this.rng() * 5) };
        return;
      }
      // 転落率（ショート≒平均2連、ミドル≒平均4連、ロング≒平均9連）
      const dropP = this.ren === 3 ? 0.008 : this.ren === 2 ? 0.022 : 0.048;
      if (this.win(dropP)) this.ren = 0;
    }

    // 6. 内部状態（通常／高確／超高確）の移行更新（スイカが高確移行の主役！）
    this.updateHiMode(flag);
  }

  // ---------- CZ「商店街チャンス」（解呪ノ儀：15G・合体図柄＆小役連動ガチ抽選！） ----------
  private enterCz(notices: Notice[]) {
    this.state = 'cz';
    this.czLeft = CZ_GAMES;
    this.counts.cz++;
    this.czAura = 0;
    this.czOk = false; // 突入時は0からスタート！15G間の合体図柄＆成立役でガチ抽選
    notices.push({ t: 'czStart' });
  }

  private cz(flag: Flag, mgHits: number, notices: Notice[]) {
    this.games++; // CZ中も天井カウント進行（実機同様、999G到達でCZ成功扱い）
    const sb = this.sBonus();
    let hit = false;

    // 1. 合体図柄（怪異ポジ）の停止個数と完全連動したガチ抽選！
    if (mgHits >= 3) hit = true; // 合体3個揃い＝AT確定！！
    else if (mgHits === 2 && this.win(0.20 + sb * 0.03)) hit = true;
    else if (mgHits === 1 && this.win(0.065 + sb * 0.015)) hit = true;

    // 2. 小役からのガチ抽選
    const roleP: Partial<Record<Flag, number>> = {
      KAKU: 1,
      SBELL: 0.60,
      SCH: 0.40,
      CHANCE: 0.30,
      CHANCE_B: 0.35,
      SU: 0.14,
      WCH: 0.10,
      RP: 0.006,
      BELL: 0.012,
      BELL_L: 0.005,
      BELL_C: 0.005,
      BELL_R: 0.005,
      HZ: 0.005,
    };
    if (!hit && this.win(roleP[flag] ?? 0)) hit = true;
    if (this.games >= TENJO_GAMES) { hit = true; this.baiStock = Math.max(1, this.baiStock + 1); }

    if (hit) {
      this.czOk = true;
      if (flag === 'KAKU') this.baiStock++;
    }

    // オーラ枠の発光色ステップアップ（青→緑→赤→虹：文字なし、枠の光だけで期待度を伝える）
    const targetAura = this.czOk
      ? (mgHits >= 3 || flag === 'KAKU' ? 3 : this.czAura < 2 ? 2 : this.win(0.28) ? 3 : 2)
      : (mgHits >= 2 || RARE.includes(flag) ? Math.min(2, this.czAura + 1) : this.czAura);
    if (targetAura > this.czAura && (hit || mgHits >= 2 || RARE.includes(flag) || this.win(0.22))) {
      this.czAura = Math.min(3, this.czAura + 1);
      notices.push({ t: 'czAura', level: this.czAura });
    }

    if (--this.czLeft > 0) return;

    // 15G消化で決着！（極稀に復活EXあり）
    const ex = !this.czOk && this.win(0.005 + sb * 0.004);
    notices.push({ t: 'czEnd', ok: this.czOk, ex });
    if (this.czOk || ex) {
      this.counts.czOk++;
      if (ex) this.baiStock += 2;
      this.enterAt(notices, AT_SET + this.pendingAt, false);
    } else {
      // CZ失敗しても解呪連モードにいればまたすぐCZが来る！
      this.state = 'normal';
    }
  }

  // ---------- AT「マージラッシュ」（倖時間：150枚〜、倍倍チャンスメイン、上限なし） ----------
  private enterAt(notices: Notice[], coins: number, upper: boolean) {
    this.state = 'at';
    this.atLeft = coins;
    this.atGot = 0;
    this.upper = upper;
    this.pendingAt = 0;
    this.pendingUpper = false;
    this.games = 0;
    this.mode = 0;
    this.counts.at++;
    notices.push({ t: 'atStart', coins, upper });
  }

  private add(n: number, by: Flag | 'bai', notices: Notice[]) {
    if (n <= 0) return;
    this.atLeft += n;
    notices.push({ t: 'add', coins: n, by });
    if (n >= 120 && this.state === 'at') this.nextSpecial = n >= 250 ? 'G7' : 'R7';
  }

  private rollBaiPanel(kind: BaiKind, allowDanger: boolean): BaiPanel {
    const hi = kind === 'goku' ? 2 : kind === 'oni' ? 1 : 0;
    const list: [BaiPanel, number][] = [
      [{ k: 'mult', v: 2, label: '×2' }, hi ? 22 : 30],
      [{ k: 'mult', v: 3, label: '×3' }, hi ? 14 : 10],
      [{ k: 'mult', v: 5, label: '×5' }, hi ? 7 : 3],
      [{ k: 'base', v: 2, label: '+2枚' }, 20],
      [{ k: 'base', v: 3, label: '+3枚' }, hi ? 10 : 8],
      [{ k: 'base', v: 5, label: '+5枚' }, hi ? 6 : 3],
      [{ k: 'char', who: 'reina', label: 'レイナ' }, hi ? 7 : 4],
      [{ k: 'char', who: 'gorou', label: 'ゴロウ' }, hi ? 5 : 3],
      [{ k: 'char', who: 'misaki', label: 'ミサキ' }, hi ? 4 : 2],
    ];
    if (kind === 'bai') list.push([{ k: 'super', label: '超倍' }, 2]);
    list.push([{ k: 'ex', label: 'EX' }, hi ? 3 : 1]);
    if (allowDanger) list.push([{ k: 'danger', label: '終了?' }, kind === 'goku' ? 24 : kind === 'oni' ? 32 : 44]);
    return this.pick(list);
  }

  private startBai(kind: BaiKind, notices: Notice[]) {
    this.state = 'bai';
    const base = kind === 'goku' ? 8 : kind === 'oni' ? 6 : 5;
    const mult = kind === 'goku' ? 3 : kind === 'oni' ? 2 : 1;
    // 最初の2マスは終了ピンチなし（保証）。3マス目以降からピンチが混ざる
    const queue = Array.from({ length: 6 }, (_, i) => this.rollBaiPanel(kind, i >= 2));
    this.bai = { kind, base, mult, games: 0, queue };
    notices.push({ t: 'baiStart', kind });
  }

  private at(flag: Flag, mgHits: number, net: number, notices: Notice[]) {
    this.atGot += net;
    this.diff += net;
    const sb = this.sBonus();
    this.atLeft -= this.upper && net < 0 ? Math.ceil(net / 2) : net;

    if (this.state === 'bai' && this.bai) {
      const b = this.bai;
      b.games++;
      const panel = b.queue.shift()!;
      b.queue.push(this.rollBaiPanel(b.kind, b.games >= 1));
      const isRare = RARE.includes(flag) || mgHits >= 2;
      const isBell = flag === 'BELL' || flag === 'SBELL' || flag === 'BELL_L' || flag === 'BELL_C' || flag === 'BELL_R';
      const isRp = flag === 'RP';
      if (panel.k === 'danger') {
        const stayP = b.kind === 'goku' ? 0.42 : b.kind === 'oni' ? 0.28 : 0.16;
        const survive = isRare || ((isBell || isRp) && this.win(stayP));
        if (survive) {
          notices.push({ t: 'baiGame', panel, got: false, survived: true, base: b.base, mult: b.mult, text: 'ピンチ回避！ 継続！', service: false });
        } else {
          const total = Math.min(1000, b.base * b.mult);
          this.atLeft += total;
          notices.push({ t: 'baiGame', panel, got: false, survived: false, base: b.base, mult: b.mult, text: '倍チャンス終了', service: false });
          notices.push({ t: 'baiEnd', base: b.base, mult: b.mult, total });
          this.bai = null;
          this.state = 'at';
        }
      } else {
        // 通常パネル: トータル獲得率約35〜40%（レア役・合体2個以上は100%獲得！合体3個揃いは超倍昇格！）
        const hitP = isRare ? 1 : (isBell || isRp) ? (0.34 + (b.kind === 'goku' ? 0.1 : b.kind === 'oni' ? 0.05 : 0) + sb * 0.02) : 0.04;
        const got = this.win(hitP);
        let text = '';
        let service = false;
        if (got) {
          if (mgHits >= 3 && b.kind === 'bai') {
            b.kind = 'oni'; b.mult += 3; text = '合体揃い！ 超マージ倍昇格！！';
          } else if (panel.k === 'mult') { b.mult += panel.v; text = `倍率 +${panel.v}倍！`; }
          else if (panel.k === 'base') { b.base += panel.v; text = `配当 +${panel.v}枚！`; }
          else if (panel.k === 'char') {
            if (panel.who === 'reina') { b.base += 2; b.mult += 2; text = 'レイナ効果！ 配当+2・倍率+2！'; }
            else if (panel.who === 'gorou') { b.base = Math.min(25, b.base + 5); text = 'ゴロウ効果！ 配当+5枚！'; }
            else {
              b.mult += 2;
              b.queue = b.queue.map((p) => (p.k === 'danger' ? { k: 'mult', v: 2, label: '×2' } : p));
              text = 'ミサキ効果！ ピンチ変換＆倍率+2！';
            }
          } else if (panel.k === 'super') {
            b.kind = 'oni'; b.mult += 2; text = '超マージ倍 昇格！！';
          } else if (panel.k === 'ex') {
            service = true; b.mult += 5; text = 'エクストラサービス！！ 倍率+5！';
          }
        }
        notices.push({ t: 'baiGame', panel, got, base: b.base, mult: b.mult, text, service });
      }
    } else {
      // AT「マージラッシュ」通常時：初代化物語と同じく「倍倍チャンス抽選」がメイン！
      const hiMult = this.mode === 2 ? 1.7 : this.mode === 1 ? 1.25 : 1.0;

      // 1. 倍倍チャンスストック消化（天井・確定チェリー等）
      if (this.baiStock > 0) {
        this.baiStock--;
        this.startBai(this.upper ? 'goku' : 'oni', notices);
      } else {
        // 2. レア役・合体図柄からの倍倍チャンス抽選（化物語のメイン出玉トリガー！）
        let baiWin = false;
        let baiKind: BaiKind = 'bai';
        if (flag === 'KAKU') {
          this.add(150, flag, notices);
          baiWin = true;
          baiKind = 'oni';
        } else if (mgHits >= 3) {
          baiWin = true;
          baiKind = this.win(0.2) ? 'oni' : 'bai';
        } else {
          const baiBase: Partial<Record<Flag, number>> = {
            WCH: 0.065 + sb * 0.015,
            SU: 0.085 + sb * 0.02,
            CHANCE: 0.24 + sb * 0.025,
            CHANCE_B: 0.28 + sb * 0.025,
            SCH: 0.32 + sb * 0.03,
            SBELL: 0.58 + sb * 0.05,
          };
          const p = Math.min(0.90, (baiBase[flag] ?? 0) * hiMult);
          if (p > 0 && this.win(p)) {
            baiWin = true;
            if ((flag === 'SBELL' || flag === 'SCH') && this.win(0.12)) baiKind = 'oni';
          } else if (mgHits === 2 && this.win(0.14 * hiMult)) {
            baiWin = true;
          }
        }

        if (baiWin) {
          this.startBai(baiKind, notices);
        } else {
          // 直乗せは控えめ（強レア役で倍倍非当選時の一部だけ、化物語らしい渋めの直乗せ）
          if (flag === 'SBELL' && this.win(0.4)) this.add(this.pick([[30, 6], [50, 3], [100, 1]]), flag, notices);
          else if (flag === 'SCH' && this.win(0.16)) this.add(this.pick([[30, 8], [50, 2]]), flag, notices);
        }
      }

      // AT中の内部状態更新（スイカ・弱チェリーでAT高確へ！）
      this.updateHiMode(flag);
    }

    // 差枚数が0以下になったらAT終了（5号機化物語なので2400枚リミットなし！）
    if (this.state === 'at' && this.atLeft <= 0) this.finishAt(notices);
  }

  private finishAt(notices: Notice[]) {
    notices.push({ t: 'atEnd', got: this.atGot });
    this.bai = null;
    this.nextSpecial = null;
    this.upper = false;
    // AT終了後の引き戻しゾーン「ラストオーダー」（夢ノ時間を終わらせるな：3G間）
    this.state = 'back';
    this.backLeft = BACK_GAMES;
    this.backOk = this.win(0.08 + this.sBonus() * 0.03);
    notices.push({ t: 'backStart' });
  }

  private back(flag: Flag, mgHits: number, notices: Notice[]) {
    // 引き戻し3G間はレア役・合体図柄でガチ引き戻し抽選！
    if (flag === 'KAKU' || mgHits >= 3) this.backOk = true;
    else if (RARE.includes(flag) && this.win(0.45)) this.backOk = true;
    else if (mgHits >= 2 && this.win(0.35)) this.backOk = true;
    if (--this.backLeft > 0) return;
    notices.push({ t: 'backEnd', ok: this.backOk });
    if (this.backOk) {
      this.enterAt(notices, AT_SET, false);
    } else {
      // 引き戻し失敗でも解呪連モード移行抽選（化物語のAT後お楽しみ！）
      this.state = 'normal';
      this.games = 0;
      this.mode = this.win(0.35) ? 1 : 0;
      this.tryEnterRen(1.1);
    }
  }
}

/** AT 終了画面のキャラ（高設定ほどいい絵が出やすい） */
export function endScreen(setting: number): 'reina' | 'momo' | 'gorou' | 'haruto' | 'allstars' {
  const s = setting - 1;
  const list: ['reina' | 'momo' | 'gorou' | 'haruto' | 'allstars', number][] = [
    ['reina', 55 - s * 4], ['momo', 25], ['gorou', 12 + s * 2], ['haruto', 6 + s * 2], ['allstars', s >= 4 ? 5 : s >= 3 ? 2 : 0],
  ];
  let r = Math.random() * list.reduce((a, [, w]) => a + w, 0);
  for (const [v, w] of list) { r -= w; if (r < 0) return v; }
  return 'reina';
}
