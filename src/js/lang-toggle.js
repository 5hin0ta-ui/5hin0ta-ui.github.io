/**
 * 言語の切り替え（JA / EN の 2 択。既定は JA）
 * <html> の data-lang を書き換えるだけ。本文の出し分けは CSS が行う。
 * <html lang> は ja のまま（英語の本文要素には lang="en" が付いている）。
 * 選択は localStorage に残し、次回は head のインラインスクリプトが先に適用する。
 */
const STORAGE_KEY = 'lang';
const DEFAULT_LANG = 'ja';
const root = document.documentElement;
const buttons = Array.from(document.querySelectorAll('[data-lang-option]'));
const codes = buttons.map((button) => button.dataset.langOption);

function apply(code, save) {
  // 知らない値（以前の版の 'both' など）は既定に戻す
  const next = codes.includes(code) ? code : DEFAULT_LANG;
  root.dataset.lang = next;
  buttons.forEach((button) => {
    button.setAttribute('aria-pressed', String(button.dataset.langOption === next));
  });
  if (save) {
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // プライベートモードなどで保存できない場合は、そのセッションだけの切り替えにする
    }
  }
}

buttons.forEach((button) => {
  button.addEventListener('click', () => apply(button.dataset.langOption, true));
});

// 読み込み時の状態をボタンに反映する
apply(root.dataset.lang, false);
