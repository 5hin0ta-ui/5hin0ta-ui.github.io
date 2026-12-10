/**
 * 背景アニメーション（ascii-statue）の初期化
 * 本体 ascii-statue.js は配布されたまま変更しない。使い方は本体の先頭コメントを参照。
 * テーマは <html data-theme="light|dark"> を本体が監視して追従する（theme-toggle.js が書き換える）。
 * 画像は Vite のアセット import で読み込む（ハッシュ付き URL になり、base パスにも追従する）。
 */
import { initAsciiStatue } from './ascii-statue.js';
// コマ送り用の 3 枚（0 が基本の姿勢、1・2 は親指が動いたコマ。変わるセルだけが入れ替わる）
import f0 from '../images/statue-0.png';
import f1 from '../images/statue-1.png';
import f2 from '../images/statue-2.png';

const root = document.querySelector('.ascii');
if (root) {
  initAsciiStatue(root, {
    src: [f0, f1, f2],
    toggle: document.querySelector('.ascii_toggle'),
    // スクロールインジケーターは本体の既定値（左端にぴったり・太さ 1 セル＝8px）のまま
  });

  // ステートメントの下端が画面の中ほどより上に来たら .ascii--dim を付ける
  // 薄くするのは動きを減らす設定のときだけ（top.css の prefers-reduced-motion で切り替え。設定が途中で変わっても追従する）
  // rootMargin の上 -50% で判定の範囲を画面の下半分にし、そこからステートメントが上へ抜けたら付ける
  const statement = document.querySelector('.section_statement');
  if (statement && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver(([entry]) => {
      const passed = !entry.isIntersecting && entry.boundingClientRect.top < 0;
      root.classList.toggle('ascii--dim', passed);
    }, { rootMargin: '-50% 0px 0px 0px' });
    observer.observe(statement);
  }
}
