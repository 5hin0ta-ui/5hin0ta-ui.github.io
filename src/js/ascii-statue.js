/**
 * ascii-statue.js
 * 画像（黒背景の人物など）を、方眼グリッド上のブロック／点字で描き直す固定背景。
 *
 *  - 読み込み時に散らばったセルが組み上がる
 *  - スポットライトのような照明がゆっくり巡る
 *  - 3.5〜8秒おきにノイズ（走査線／明滅）が走る
 *  - 下へスクロールすると像が崩れて破片になり、読み進めるほど破片が端の線に集まる（スクロールインジケーター）
 *  - 何もない所（ほぼ黒）にはドットを打たない／ホバー反応なし／セルは既定で8px
 *  - 複数コマの画像を渡すと、変わる部分だけがコマ送りで動く（例：ゲームパッドの親指）
 *  - ライト／ダーク対応（<html data-theme="light|dark"> と prefers-color-scheme に追従）
 *  - 一時停止ボタン対応（WCAG 2.2.2 一時停止、停止、非表示）。状態は localStorage に保存
 *
 * 依存なし。ES Module。
 *
 * 使い方：
 *   import { initAsciiStatue } from './ascii-statue.js';
 *   import statueUrl from './statue.png';
 *   const bg = initAsciiStatue(document.querySelector('.ascii'), { src: statueUrl });
 */

const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
const SUBS = { block: [2, 2], braille: [2, 4] };

const DEFAULTS = {
  src: '',                 // 画像のURL（必須）。コマ送りにするときは URL の配列（同じ大きさ・同じ構図）
  // コマ送りの順番と長さ [コマ番号, 表示時間ms]。最後まで行くと先頭に戻る。コマが1枚なら使わない
  sequence: [[0, 1400], [1, 150], [0, 130], [1, 150], [0, 900], [2, 320], [0, 600], [1, 150], [0, 1600]],
  dissolve: 120,           // コマが替わるとき、変わるセルを入れ替え終えるまでの時間(ms)。点がばらばらに切り替わる
  cell: 8,                 // セルの大きさ(px)。方眼の1マスと同じ
  mode: 'block',           // 'block'（四分割ブロック）| 'braille'（点字）
  align: [1, 1],           // 画像を置く位置。[横, 縦] 0〜1。[1, 1]=右下、[.5, 1]=下中央
  assemble: true,          // 読み込み時に組み上げる
  lighting: true,          // 照明の移動
  shimmer: true,           // 表面のきらめき
  noise: true,             // 時間差のノイズ（走査線／明滅）
  noiseInterval: [3500, 8000], // ノイズの間隔(ms)の範囲
  scrollScatter: true,     // スクロールで崩れて、破片がスクロールインジケーターの線になる
  scrollDistance: () => innerHeight * 0.9, // この距離スクロールすると像が崩れ切る(px)。その先がインジケーター
  indicator: { side: 'left', inset: 0, width: 1, debris: 2, track: true, zIndex: 20 },
  // side：線を置く側 'right' | 'left'／inset：端からのセル数（0＝端にぴったり）／width：線の太さ（セル数）／debris：線に入らず漂う破片の数（線のマス数に対する倍率）／track：線の通り道を薄く表示
  // zIndex：線を描く前面レイヤーの重なり順。本文に背景色があっても線が隠れないよう、線だけは本文より手前に描く
  click: true,             // 何もない所のクリックで崩れて戻る
  clickIgnore: 'a, button, input, select, textarea, label, summary, [data-ascii-ignore]',
  theme: 'auto',           // 'auto'（data-theme → prefers-color-scheme の順に判定）| 'dark' | 'light'
  themeAttr: 'data-theme', // 'auto' のとき <html> のこの属性を見る
  themes: {
    // ダーク：黒地に光で描く。明るい所ほど点が多く、白に近い
    dark:  { colors: ['#6c6f75', '#a9acb1', '#eef0f2'], flash: '#ffffff' },
    // ライト：紙に墨で刷る。暗い所ほど点が多く、黒に近い
    light: { colors: ['#a3a6ab', '#5b5e64', '#1a1b1e'], flash: '#0b0c0e' },
  },
  toggle: null,            // 一時停止ボタン（<button>）。aria-pressed を自動で切り替える
  rememberPause: true,     // 一時停止の状態を localStorage に保存する
  storageKey: 'ascii-statue-paused',
  blackLevel: 0.1,         // この明るさ未満は「何もない」
  maxDpr: 2,
};

export function initAsciiStatue(root, options = {}) {
  const o = { ...DEFAULTS, ...options };
  if (!root) throw new Error('initAsciiStatue: root element is required');
  if (!o.src) throw new Error('initAsciiStatue: options.src is required');

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const motion = !reduce;
  const cv = root.querySelector('canvas') || root.appendChild(Object.assign(document.createElement('canvas'), { className: 'ascii_canvas' }));
  const ctx = cv.getContext('2d');
  const layer = document.createElement('canvas'), lx = layer.getContext('2d');
  // 線（インジケーター）だけを描く前面レイヤー。クリックを邪魔せず、読み上げからも隠す
  const front = o.scrollScatter && motion ? document.body.appendChild(Object.assign(document.createElement('canvas'), { className: 'ascii_line' })) : null;
  const fx_ = front ? front.getContext('2d') : null;
  if (front) { front.setAttribute('aria-hidden', 'true'); Object.assign(front.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: String(o.indicator.zIndex) }); }
  const samp = document.createElement('canvas'), sx = samp.getContext('2d', { willReadFrequently: true });

  const cs = o.cell, mode = SUBS[o.mode] ? o.mode : 'block';
  const [SUBX, SUBY] = SUBS[mode], FULL = mode === 'block' ? 15 : 255;
  const lighting = o.lighting && motion, shimmer = o.shimmer && motion, noise = o.noise && motion;
  root.style.setProperty('--ascii-cell', cs + 'px');

  let W = 0, H = 0, cols = 0, rows = 0, dpr = 1, img = null, imgs = [], animCells = [], fi = 0, si = 0, nextStep = 0, swaps = [], raf = 0, alive = true, visible = !document.hidden;
  const html = document.documentElement, mqLight = matchMedia('(prefers-color-scheme: light)');
  const resolveTheme = () => {
    if (o.theme === 'dark' || o.theme === 'light') return o.theme;
    const a = html.getAttribute(o.themeAttr);
    return a === 'light' || a === 'dark' ? a : (mqLight.matches ? 'light' : 'dark');
  };
  let theme = resolveTheme();
  const T = () => o.themes[theme];
  const store = { get() { try { return localStorage.getItem(o.storageKey) === '1'; } catch { return false; } },
                  set(v) { try { localStorage.setItem(o.storageKey, v ? '1' : '0'); } catch { /* 保存できない環境では無視 */ } } };
  let paused = motion && o.rememberPause ? store.get() : false;
  let cells = [], grid = null, active = new Set(), t0 = 0, last = 0;
  let nextGlitch = 0, restores = [], sweep = null, lastLight = 0, BB = [0, 0, 1, 1];
  let scrollP = 0, lastScrollP = -1, dirty = true;
  const timers = new Set();
  const rnd = (a, b) => a + Math.random() * (b - a);
  const later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); if (alive) fn(); }, ms); timers.add(id); };

  /* ---- 画素の判定：黒は空白、明るさを点の密度に、色はグレー3段 ---- */
  // 点の密度 v：ダークは明るいほど多く、ライトは暗いほど多い（減算＝墨の量）
  function classify(r, g, b, a) {
    const L = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    if (a < 128 || L < o.blackLevel) return [0, 0];
    const n = (L - o.blackLevel) / (1 - o.blackLevel);
    const v = theme === 'light' ? 0.22 + 0.78 * (1 - n) : 0.3 + 0.7 * n;
    return [v, v < 0.53 ? 1 : v < 0.8 ? 2 : 3];
  }
  const colorOf = k => T().colors[Math.max(0, Math.min(2, k - 1))];

  // 切り取らず、画面に収まる大きさで align の位置に寄せる
  function placeRect(iw, ih) {
    const s = Math.min(W / iw, H / ih), w = iw * s, h = ih * s;
    return [(W - w) * o.align[0], (H - h) * o.align[1], w, h];
  }

  function pattern(cell, jitter, mul = 1) {
    const { c, r, v } = cell; let bits = 0;
    for (let y = 0; y < SUBY; y++) for (let x = 0; x < SUBX; x++) {
      const th = (BAYER[(r * SUBY + y) % 4][(c * SUBX + x) % 4] + 0.5) / 16;
      if (v[y * SUBX + x] * mul + jitter > th) bits |= 1 << (y * SUBX + x);
    }
    return bits;
  }

  function drawCell(g, cell, x, y, pat, col) {
    g.fillStyle = col || (cell.flash ? T().flash : cell.col); const p = pat ?? cell.pat;
    if (mode === 'braille') {
      const s = cs * 0.26;
      for (let q = 0; q < 8; q++) if (p & (1 << q)) g.fillRect(x + cs * (q % 2 ? 0.74 : 0.26) - s / 2, y + cs * (0.14 + 0.24 * (q >> 1)) - s / 2, s, s);
    } else {
      const h = cs / 2;
      for (let q = 0; q < 4; q++) if (p & (1 << q)) g.fillRect(x + (q % 2) * h, y + (q >> 1) * h, h, h);
    }
  }
  const home = cell => [cell.c * cs, cell.r * cs];
  function redraw(cell) { if (active.has(cell)) return; const [x, y] = home(cell); lx.clearRect(x, y, cs, cs); if (cell.pat) drawCell(lx, cell, x, y); }
  function lift(cell) { if (!active.has(cell)) { active.add(cell); const [x, y] = home(cell); lx.clearRect(x, y, cs, cs); } }

  /* ---- 組み立て ---- */
  function layout(assemble) {
    W = innerWidth; H = innerHeight; dpr = Math.min(o.maxDpr, devicePixelRatio || 1);
    for (const c of [cv, layer, front]) if (c) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); lx.setTransform(dpr, 0, 0, dpr, 0, 0); if (fx_) fx_.setTransform(dpr, 0, 0, dpr, 0, 0);
    cols = Math.ceil(W / cs); rows = Math.ceil(H / cs);
    samp.width = cols * SUBX; samp.height = rows * SUBY;
    const [dx, dy, dw, dh] = placeRect(img.naturalWidth, img.naturalHeight), kx = samp.width / (cols * cs), ky = samp.height / (rows * cs);
    sx.imageSmoothingQuality = 'high';
    // すべてのコマを同じ位置・同じ大きさで読む
    const pxs = imgs.map(im => { sx.clearRect(0, 0, samp.width, samp.height); sx.drawImage(im, dx * kx, dy * ky, dw * kx, dh * ky); return sx.getImageData(0, 0, samp.width, samp.height).data; });
    const SW = samp.width, n = SUBX * SUBY;
    cells = []; grid = new Int32Array(cols * rows).fill(-1); active = new Set(); restores = []; sweep = null; animCells = []; swaps = [];
    const fx = (dx + dw * 0.5), fy = (dy + dh * 0.35);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      // コマごとの濃さ。どのコマにも何もなければセルを作らない
      let anyV = 0; const fr = pxs.map(px => {
        const v = new Float32Array(n); let kind = 0, m = 0;
        for (let y = 0; y < SUBY; y++) for (let x = 0; x < SUBX; x++) {
          const i = ((r * SUBY + y) * SW + c * SUBX + x) * 4, [val, k] = classify(px[i], px[i + 1], px[i + 2], px[i + 3]);
          v[y * SUBX + x] = val; m += val; if (k > kind) kind = k; if (val > anyV) anyV = val;
        }
        return { v, m: m / n, kind };
      });
      if (anyV < 0.04) continue;
      const f0 = fr[fi] || fr[0], { v, kind } = f0, m = f0.m * n;
      const cell = { c, r, v, m: m / n, kind, fr, dx: 0, dy: 0, vx: 0, vy: 0, tx: 0, ty: 0, delay: 0, fade: 0, morph: 0,
        seed: Math.random() * 6.28, sx: 0, sy: 0 };
      // コマによって変わるセルだけを覚えておく
      if (fr.length > 1 && fr.some(f => f.v.some((x, q) => Math.abs(x - fr[0].v[q]) > 0.05))) animCells.push(cell);
      { const sa = -Math.PI / 2 + (Math.random() - 0.5) * 2.6, sd = 120 + Math.random() * 520; cell.sx = Math.cos(sa) * sd; cell.sy = Math.sin(sa) * sd - 80; }
      cell.col = colorOf(kind); cell.pat = pattern(cell, 0);
      if (!cell.pat && !fr.some(f => f.m > 0.02)) continue;
      if (assemble && motion) {
        const a = Math.random() * 6.28, d = 300 + Math.random() * 900;
        cell.dx = Math.cos(a) * d; cell.dy = Math.sin(a) * d - 200;
        cell.delay = Math.hypot(c * cs - fx, r * cs - fy) / Math.hypot(W, H) * 2.2 + Math.random() * 0.35;
      }
      grid[r * cols + c] = cells.length; cells.push(cell);
      if (cell.dx || cell.dy) active.add(cell);
    }
    // 像の範囲、照明用の明るさの勾配、スクロールで崩れる順番
    let c0 = cols, c1 = 0, r0 = rows, r1 = 0;
    for (const cell of cells) { c0 = Math.min(c0, cell.c); c1 = Math.max(c1, cell.c); r0 = Math.min(r0, cell.r); r1 = Math.max(r1, cell.r); }
    BB = [c0 * cs, r0 * cs, (c1 + 1) * cs, (r1 + 1) * cs];
    const mAt = (c, r) => { const i = c >= 0 && c < cols && r >= 0 && r < rows ? grid[r * cols + c] : -1; return i < 0 ? 0 : cells[i].m; };
    for (const cell of cells) {
      const { c, r } = cell;
      cell.gx = (mAt(c + 2, r) + mAt(c + 2, r - 1) + mAt(c + 2, r + 1) - mAt(c - 2, r) - mAt(c - 2, r - 1) - mAt(c - 2, r + 1)) / 3;
      cell.gy = (mAt(c, r + 2) + mAt(c - 1, r + 2) + mAt(c + 1, r + 2) - mAt(c, r - 2) - mAt(c - 1, r - 2) - mAt(c + 1, r - 2)) / 3;
      cell.thr = (r1 - r) / Math.max(1, r1 - r0) * 0.45 + Math.random() * 0.15; // 下の行から先に崩れる
    }
    buildIndicator();
    lx.clearRect(0, 0, W, H);
    for (const cell of cells) if (!active.has(cell)) drawCell(lx, cell, cell.c * cs, cell.r * cs);
    t0 = last = performance.now(); lastLight = 0; lastScrollP = -1; dirty = true;
    if (lighting) relight(t0, true);
  }

  /* ---- 照明の移動 ---- */
  function lightAt(cell, now) {
    const [x0, y0, x1, y1] = BB, bw = x1 - x0, bh = y1 - y0, t = now / 1000;
    const Lx = x0 + bw * (0.5 + 0.42 * Math.sin(t * 0.21)), Ly = y0 + bh * (0.38 + 0.3 * Math.sin(t * 0.13 + 1.1));
    const x = cell.c * cs, y = cell.r * cs, ddx = (x - Lx) / (bw * 0.55), ddy = (y - Ly) / (bh * 0.55);
    const spot = Math.exp(-(ddx * ddx + ddy * ddy));
    const a = Math.atan2(Ly - y, Lx - x), facing = cell.gx * Math.cos(a) + cell.gy * Math.sin(a);
    const lit = Math.max(0.12, Math.min(1.3, 0.28 + 0.9 * spot + Math.max(-0.15, Math.min(0.18, facing * 0.7))));
    return theme === 'light' ? 1.45 - lit * 0.75 : lit;   // ライトは光が当たるほど墨が減る
  }
  const litColor = (cell, mul) => { const lm = cell.m * mul; return colorOf(lm < 0.38 ? 1 : lm < 0.68 ? 2 : 3); };
  const basePattern = (cell, now) => lighting ? pattern(cell, 0, lightAt(cell, now)) : pattern(cell, 0);
  function relight(now, force) {
    if (!force && now - lastLight < 70) return; lastLight = now;
    for (const cell of cells) {
      if (cell.flash) continue;
      const mul = lightAt(cell, now), j = shimmer ? Math.sin(now / 900 + cell.seed) * 0.05 : 0;
      const p = pattern(cell, j, mul), col = litColor(cell, mul);
      if (p !== cell.pat || col !== cell.col) { cell.pat = p; cell.col = col; redraw(cell); dirty = true; }
    }
  }
  function shimmerStep(now) {
    for (let j = 0; j < 50; j++) {
      const cell = cells[(Math.random() * cells.length) | 0];
      if (!cell || active.has(cell) || cell.flash) continue;
      const p = pattern(cell, Math.sin(now / 900 + cell.seed) * 0.1);
      if (p && p !== cell.pat) { cell.pat = p; redraw(cell); dirty = true; }
    }
  }

  /* ---- スクロールで崩れる ---- */
  /* ---- スクロールインジケーター ----
     像のセルから「破片」を選び、端（既定は左）の縦線のマスを1つずつ割り当てる。
     線のマスは上から順に、ページの進み具合（p2）が来たら破片が飛び込んで埋まる。 */
  let slots = [], shards = [], p1 = 0, p2 = 0;
  function buildIndicator() {
    slots = []; shards = [];
    if (!cells.length) return;
    const I = o.indicator, lastFull = Math.floor(W / cs) - 1;   // 画面内に丸ごと収まる一番右のセル
    const col = I.side === 'left' ? I.inset + Math.max(0, I.width - 1) : lastFull - I.inset;
    for (let r = 0; r < rows; r++) slots.push([col, r]);   // 上端から下端まで（最後の行は画面の下端ではみ出す分が切れる）
    const pool = cells.slice().sort(() => Math.random() - 0.5);
    const nLine = slots.length, nDebris = Math.round(nLine * I.debris);
    const line = pool.slice(0, nLine).sort((a, b) => a.r - b.r || a.c - b.c);   // 像の上の破片ほど線の上へ
    line.forEach((cell, j) => { cell.shard = 1; cell.slot = j; cell.lt = (j + 0.5) / nLine; cell.lx = (slots[j][0] - cell.c) * cs; cell.ly = (slots[j][1] - cell.r) * cs; });
    pool.slice(nLine, nLine + nDebris).forEach(cell => { cell.shard = 2; });   // 線には入らず漂い、読み進めると消える
    shards = pool.slice(0, nLine + nDebris);
  }
  function progress() {
    const d1 = Math.max(1, o.scrollDistance()), max = Math.max(d1 + 1, document.documentElement.scrollHeight - innerHeight);
    p1 = Math.max(0, Math.min(1, scrollY / d1));
    p2 = Math.max(0, Math.min(1, (scrollY - d1) / (max - d1)));
    return p1 + p2;
  }
  const smooth = e => { e = Math.max(0, Math.min(1, e)); return e * e * (3 - 2 * e); };
  function applyScroll(now = performance.now()) {
    const changed = scrollP !== lastScrollP; lastScrollP = scrollP;
    if (changed) {
      dirty = true;
      for (const cell of cells) {
        if (cell.shard) continue;
        const k = smooth((p1 - cell.thr) / 0.32);
        cell.tx = cell.sx * k; cell.ty = cell.sy * k; cell.fade = k;   // 破片以外は散りながら消える
        if (k > 0) lift(cell);
      }
    }
    // 破片は毎フレーム：漂う位置か、線のマスへ
    const drift = motion && !paused, t = now / 1000;
    for (const cell of shards) {
      const k = smooth((p1 - cell.thr) / 0.32);
      if (k <= 0 && !active.has(cell)) continue;
      if (cell.shard === 1 && p1 >= 1 && p2 >= cell.lt) { cell.tx = cell.lx; cell.ty = cell.ly; cell.toLine = true; cell.fade = 0; }
      else {
        const fx = drift ? Math.sin(t * 0.55 + cell.seed) * 18 * k : 0, fy = drift ? Math.cos(t * 0.4 + cell.seed * 1.7) * 12 * k : 0;
        cell.tx = cell.sx * k + fx; cell.ty = cell.sy * k + fy; cell.toLine = false;
        cell.fade = cell.shard === 2 ? Math.min(1, p2 * 1.2) : 0;   // 漂うだけの破片は、読み進めるほど薄れる
      }
      if (k > 0 || cell.toLine) { lift(cell); if (drift) dirty = true; }
    }
  }
  let scrollRaf = 0;
  const onScroll = () => {
    if (!o.scrollScatter || !motion) return;
    scrollP = progress();
    // 一時停止中は、スクロール位置に合わせた状態へアニメーションなしで切り替える
    if (paused && img && !scrollRaf) scrollRaf = requestAnimationFrame(() => { scrollRaf = 0; settleAll(); });
  };

  /* ---- 時間差のノイズ ---- */
  const noisy = cell => (cell.pat ^ ((Math.random() * 256) | 0)) & FULL;
  function rowCells(r) { const out = []; for (let c = 0; c < cols; c++) { const i = grid[r * cols + c]; if (i >= 0) out.push(cells[i]); } return out; }
  function startSweep(now) { const r0 = BB[1] / cs, r1 = BB[3] / cs; sweep = { r: r0 - 2, end: r1 + 2, speed: rnd(50, 90), last: now }; }
  function stepSweep(now) {
    const prev = Math.floor(sweep.r); sweep.r += sweep.speed * (now - sweep.last) / 1000; sweep.last = now;
    for (let r = prev; r <= Math.floor(sweep.r); r++) for (const cell of rowCells(r)) {
      if (active.has(cell)) continue;
      cell.pat = noisy(cell); cell.flash = true; redraw(cell); restores.push([cell, now + rnd(60, 180)]);
    }
    if (sweep.r > sweep.end) sweep = null;
  }
  function flicker(now) {
    if (!cells.length) return;
    const base = cells[(Math.random() * cells.length) | 0], w = Math.floor(rnd(6, 26)), h = Math.floor(rnd(2, 9));
    for (let r = base.r; r < base.r + h && r < rows; r++) for (let c = base.c; c < base.c + w && c < cols; c++) {
      const i = grid[r * cols + c]; if (i < 0) continue; const cell = cells[i]; if (active.has(cell)) continue;
      cell.pat = (~cell.pat) & FULL; redraw(cell); restores.push([cell, now + rnd(90, 160)]);
    }
    dirty = true;
  }
  function glitch(now) {
    if (!cells.length) return; dirty = true;
    if (Math.random() < 0.5) startSweep(now);
    else { flicker(now); later(() => flicker(performance.now()), rnd(80, 160)); later(() => flicker(performance.now()), rnd(220, 380)); }
  }

  /* ---- クリックで崩れる ---- */
  function push(x, y, R, power) {
    const c0 = Math.max(0, Math.floor((x - R) / cs)), c1 = Math.min(cols - 1, Math.ceil((x + R) / cs));
    const r0 = Math.max(0, Math.floor((y - R) / cs)), r1 = Math.min(rows - 1, Math.ceil((y + R) / cs));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const i = grid[r * cols + c]; if (i < 0) continue;
      const cell = cells[i], hx = c * cs + cs / 2 + cell.dx - x, hy = r * cs + cs / 2 + cell.dy - y, d = Math.hypot(hx, hy);
      if (d < R && d > 0) { const f = (1 - d / R) * power; lift(cell); cell.vx += hx / d * f; cell.vy += hy / d * f; dirty = true; }
    }
  }
  const onPointerDown = e => { if (!o.click || !motion || paused || !img || (e.target.closest && e.target.closest(o.clickIgnore))) return; push(e.clientX, e.clientY, cs * 38, 900); };

  /* ---- コマ送り：変わるセルだけを、少しずつずらして入れ替える ---- */
  function setFrame(f, now) {
    if (f === fi) return; fi = f;
    for (const cell of animCells) swaps.push([cell, now + Math.random() * o.dissolve]);
  }
  function stepFrames(now) {
    if (!nextStep) nextStep = now + o.sequence[0][1];
    if (now >= nextStep) {
      si = (si + 1) % o.sequence.length;
      const [f, ms] = o.sequence[si]; setFrame(Math.min(f, imgs.length - 1), now); nextStep = now + ms;
    }
    if (swaps.length) swaps = swaps.filter(([cell, at]) => {
      if (now < at) return true;
      const f = cell.fr[fi]; cell.v = f.v; cell.m = f.m; cell.kind = f.kind;
      if (!cell.flash) { cell.pat = basePattern(cell, now); cell.col = lighting ? litColor(cell, lightAt(cell, now)) : colorOf(cell.kind); redraw(cell); }
      dirty = true; return false;
    });
  }

  /* ---- 毎フレーム ---- */
  function frame(now) {
    const dt = Math.min(0.04, (now - last) / 1000 || 0.016), t = (now - t0) / 1000; last = now;
    applyScroll(now);
    let moving = 0;
    for (const cell of active) {
      if (t < cell.delay) continue;
      const ex = cell.dx - cell.tx, ey = cell.dy - cell.ty;
      cell.vx += (-ex * 60 - cell.vx * 11) * dt; cell.vy += (-ey * 60 - cell.vy * 11) * dt;
      cell.dx += cell.vx * dt; cell.dy += cell.vy * dt;
      if (Math.abs(ex) + Math.abs(ey) > 0.3 || Math.abs(cell.vx) + Math.abs(cell.vy) > 3) moving++;
      if (!cell.tx && !cell.ty && Math.abs(cell.dx) + Math.abs(cell.dy) < 0.3 && Math.abs(cell.vx) + Math.abs(cell.vy) < 3) {
        cell.dx = cell.dy = cell.vx = cell.vy = 0; cell.fade = 0; active.delete(cell);
        drawCell(lx, cell, cell.c * cs, cell.r * cs);
      }
    }
    if (imgs.length > 1 && motion && cells.length) stepFrames(now);
    if (noise && cells.length) {
      if (!nextGlitch) nextGlitch = now + 2500;
      if (now > nextGlitch) { glitch(now); nextGlitch = now + rnd(o.noiseInterval[0], o.noiseInterval[1]); }
      if (sweep) { stepSweep(now); dirty = true; }
    }
    if (restores.length) restores = restores.filter(([cell, at]) => {
      if (now < at) return true;
      cell.flash = false; cell.pat = basePattern(cell, now); redraw(cell); dirty = true; return false;
    });
    if (lighting) relight(now, false); else if (shimmer && cells.length) shimmerStep(now);

    if (!dirty && !moving) return; // 何も動いていなければ描き直さない
    dirty = false;
    render();
  }
  function loop(now) { if (!alive) return; if (!paused && visible && img) frame(now); raf = requestAnimationFrame(loop); }

  /* ---- 一時停止：動いているものをその場で完成形にそろえ、1枚描いて止める ---- */
  function settleAll() {
    if (!img) return;
    sweep = null; restores = [];
    for (const [cell] of swaps) { const f = cell.fr[fi]; cell.v = f.v; cell.m = f.m; cell.kind = f.kind; } swaps = [];
    applyScroll();
    for (const cell of cells) {
      cell.flash = false; cell.delay = 0; cell.vx = cell.vy = 0;
      cell.pat = basePattern(cell, performance.now());
      if (lighting) cell.col = litColor(cell, lightAt(cell, performance.now()));
      cell.dx = cell.tx; cell.dy = cell.ty;
      if (!cell.tx && !cell.ty && !cell.toLine) { active.delete(cell); cell.fade = 0; }
    }
    lx.clearRect(0, 0, W, H);
    for (const cell of cells) if (!active.has(cell) && cell.pat) drawCell(lx, cell, cell.c * cs, cell.r * cs);
    render();
  }
  function render() {
    ctx.clearRect(0, 0, W, H);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(layer, 0, 0); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const [, , c2] = T().colors, lw = cs * Math.max(1, o.indicator.width), lx0 = o.indicator.side === 'left' ? -(lw - cs) : 0;
    if (fx_) {
      fx_.clearRect(0, 0, W, H);
      // 線の通り道（まだ埋まっていないマス）を薄く
      if (o.indicator.track && p1 > 0.6 && slots.length) {
        fx_.globalAlpha = Math.min(1, (p1 - 0.6) / 0.4) * 0.45; fx_.fillStyle = T().colors[0];
        for (const [c, r] of slots) fx_.fillRect(c * cs + cs / 2 - 1 - (o.indicator.side === 'left' ? 0 : (lw - cs) / 2) + lx0 / 2, r * cs + cs / 2 - 1, 2, 2);
        fx_.globalAlpha = 1;
      }
    }
    for (const cell of active) {
      const a = 1 - cell.fade; if (a <= 0.02) continue;
      ctx.globalAlpha = a;
      const x = cell.c * cs + cell.dx, y = cell.r * cs + cell.dy;
      // 線のマスに着いた破片は、細い線分として描く（つながって1本の線になる）
      if (cell.toLine && Math.abs(cell.dx - cell.tx) + Math.abs(cell.dy - cell.ty) < cs) { const g = fx_ || ctx; g.globalAlpha = 1; g.fillStyle = c2; g.fillRect(x + lx0 - (o.indicator.side === 'left' ? 0 : lw - cs), y, lw, cs); }
      else drawCell(ctx, cell, x, y);
    }
    ctx.globalAlpha = 1;
  }
  function setPaused(v) {
    paused = !!v && motion;
    if (o.rememberPause) store.set(paused);
    if (o.toggle) o.toggle.setAttribute('aria-pressed', String(paused));
    if (paused) settleAll(); else { last = performance.now(); dirty = true; }
  }
  const onToggle = () => setPaused(!paused);
  if (o.toggle) {
    if (!motion) o.toggle.hidden = true;   // 動きを減らす設定では何も動かないので、ボタン自体を出さない
    o.toggle.setAttribute('aria-pressed', String(paused));
    o.toggle.addEventListener('click', onToggle);
  }

  /* ---- テーマの切り替え ---- */
  function applyTheme() {
    const t = resolveTheme(); if (t === theme) return; theme = t;
    if (!img) return;
    layout(false); onScroll(); if (paused) settleAll(); else frame(performance.now());
  }
  const themeObserver = new MutationObserver(applyTheme);
  if (o.theme === 'auto') { themeObserver.observe(html, { attributes: true, attributeFilter: [o.themeAttr] }); mqLight.addEventListener('change', applyTheme); }

  /* ---- イベント ---- */
  let rt = 0, lastW = 0, lastH = 0;
  const onResize = () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      // スマホのアドレスバーの出入り程度（高さだけ少し変わる）では作り直さない
      if (!img || (innerWidth === lastW && Math.abs(innerHeight - lastH) < 120)) return;
      lastW = innerWidth; lastH = innerHeight; layout(false); onScroll(); if (paused) settleAll(); else frame(performance.now());
    }, 120);
  };
  const onVisibility = () => { visible = !document.hidden; last = performance.now(); };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onResize);
  addEventListener('pointerdown', onPointerDown);
  document.addEventListener('visibilitychange', onVisibility);

  const srcs = Array.isArray(o.src) ? o.src : [o.src];
  const loads = srcs.map(src => { const im = new Image(); im.decoding = 'async'; im.src = src; return im.decode().then(() => im); });
  const ready = Promise.all(loads).then(list => {
    if (!alive) return;
    imgs = list; img = list[0]; fi = 0; si = 0; lastW = innerWidth; lastH = innerHeight;
    layout(o.assemble && !paused); onScroll(); if (paused) settleAll(); else frame(performance.now());
    raf = requestAnimationFrame(loop);
  });

  return {
    ready,
    /** 組み上げをもう一度再生する */
    replay() { if (img && !paused) layout(true); },
    /** ノイズを今すぐ1回走らせる */
    glitch() { if (img && motion && !paused) glitch(performance.now()); },
    /** 一時停止（ボタンを使わず外から止めたいとき） */
    pause() { setPaused(true); },
    resume() { setPaused(false); },
    get paused() { return paused; },
    /** 'dark' | 'light' | 'auto' を指定してテーマを変える */
    setTheme(t) { o.theme = t; applyTheme(); },
    destroy() {
      alive = false; cancelAnimationFrame(raf); clearTimeout(rt); timers.forEach(clearTimeout); timers.clear();
      removeEventListener('scroll', onScroll); removeEventListener('resize', onResize);
      removeEventListener('pointerdown', onPointerDown); document.removeEventListener('visibilitychange', onVisibility);
      themeObserver.disconnect(); mqLight.removeEventListener('change', applyTheme);
      if (o.toggle) o.toggle.removeEventListener('click', onToggle);
      if (front) front.remove();
      cancelAnimationFrame(scrollRaf);
      ctx.clearRect(0, 0, cv.width, cv.height);
    },
  };
}
