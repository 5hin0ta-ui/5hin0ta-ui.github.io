/**
 * テーマの切り替え（Light 既定 ⇔ Dark）
 * スイッチ（role="switch"）の aria-checked と <html> の data-theme を切り替える。
 * aria-checked="true" が Dark。色の切り替えは top.css のトークンが行う。
 * 選択は localStorage に残し、次回は head のインラインスクリプトが描画前に適用する。
 * OS の設定（prefers-color-scheme）には従わない（spec.md §3-8 の決定）。
 */
const STORAGE_KEY = 'theme';
const root = document.documentElement;
const button = document.querySelector('.theme_switch');

function apply(isDark, save) {
  if (isDark) {
    root.dataset.theme = 'dark';
  } else {
    // Light も属性で明示する（ascii-statue は属性が無いと OS の設定を見るため）
    root.dataset.theme = 'light';
  }
  button.setAttribute('aria-checked', String(isDark));
  if (save) {
    try {
      localStorage.setItem(STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // プライベートモードなどで保存できない場合は、そのセッションだけの切り替えにする
    }
  }
}

if (button) {
  button.addEventListener('click', () => apply(root.dataset.theme !== 'dark', true));
  // 読み込み時の状態をスイッチに反映する
  apply(root.dataset.theme === 'dark', false);
}
