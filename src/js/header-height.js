/**
 * ヘッダーの高さを CSS 変数 --header-height に入れる
 * PC のステートメントを「画面の高さ − ヘッダーの高さ」にするために使う（spec.md §2-2）。
 * ヘッダーは文字の折り返しで高さが変わるので、ResizeObserver で測り直す。
 * JS が動かないときは top.css の既定値（105px = Figma の PC ヘッダー）が使われる。
 */
const header = document.querySelector('.header');

if (header && 'ResizeObserver' in window) {
  const observer = new ResizeObserver(([entry]) => {
    // 下線（border）を含めた高さ
    const height = entry.borderBoxSize?.[0]?.blockSize ?? header.offsetHeight;
    document.documentElement.style.setProperty('--header-height', `${height}px`);
  });
  observer.observe(header);
}
