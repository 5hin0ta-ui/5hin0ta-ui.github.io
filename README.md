# username.github.io

トップページ（Vite + EJS + YAML）と、既存の Playground を同じリポジトリから GitHub Pages へ配信する。

## 構成

```
.
├─ .github/workflows/deploy.yml   GitHub Actions で dist/ を Pages へ配信
├─ data/
│   ├─ site.yml                   サイト設定と、言語で出し分けない文言
│   └─ locales/
│       ├─ ja.yml                 日本語の文言
│       └─ en.yml                 英語の文言
├─ public/
│   └─ playground/                既存の Playground（編集禁止・無変換で dist/playground/ へコピー）
├─ src/
│   ├─ index.html                 トップページ（EJS テンプレート）
│   ├─ css/top.css                デザイントークン（Figma v4 design 由来）とスタイル
│   ├─ images/                    Works カードの画像（サイトのスクリーンショット 1440×849）、statue-0.png〜statue-2.png（背景の像のコマ送り用 3 枚）
│   ├─ js/
│   │   ├─ lang-toggle.js         言語の切り替え（本文を JA / EN の一方で表示。既定 JA）
│   │   ├─ theme-toggle.js        テーマの切り替え（Light 既定・Dark。太陽と月のスイッチ）
│   │   ├─ header-height.js       ヘッダーの高さを測って --header-height に入れる（ステートメントの高さ用）
│   │   ├─ ascii-statue.js        背景アニメーション本体（配布物のまま。変更しない）
│   │   └─ ascii-bg.js            背景アニメーションの初期化（一時停止ボタンを渡す）
│   └─ partials/
│       ├─ fonts.ejs              書体の読み込み
│       ├─ icon-sun.ejs / icon-moon.ejs  テーマスイッチのアイコン（インライン SVG、線色 currentColor）
│       ├─ icon-pause.ejs / icon-play.ejs  背景アニメーションの一時停止ボタンのアイコン（同上）
│       └─ playground-banner.ejs  Playground バナー（インライン SVG。今のページでは未使用）
├─ package.json
└─ vite.config.js
```

`public/playground/` は、このリポジトリに既にある Playground 一式をそのまま置く。

## コマンド

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバー（YAML を変えると自動で再起動、partials を変えると再読み込み） |
| `npm run build` | `dist/` に出力 |
| `npm run preview` | `dist/` をローカルで確認 |

Node.js 20.19 以上（Vite 8 の要件）。

## どこを触るか

| やりたいこと | 触る場所 |
|---|---|
| 文言を変える | `data/locales/*.yml`、`data/site.yml` |
| Skills・連絡先を変える | `data/site.yml` の `skills` / `contact` |
| 書体を差し替える | `src/partials/fonts.ejs` と `top.css` の `--font-family-latin` / `--font-family-ja` |
| 色・余白・文字サイズを変える | `top.css` 冒頭のトークン（元データは `../figma-study/handoff/tokens/`） |
| Works の画像を差し替える | `src/images/` に置き、`data/site.yml` の `playground.image` を書き換える |
| 言語を足す | `data/locales/<code>.yml` を置き、`site.yml` の `locales` と `lang_switch.options` に登録 |
| 既定の表示言語を変える | `site.yml` の `html.display_lang` を `ja` / `en` に変える（既定は ja） |

## ビルド時の変換について

- Vite 8 は CSS を Lightning CSS で変換する。対象ブラウザは Vite の既定（Safari 16.4 以上など）
- `@media (max-width: 768px)` は `@media (width <= 768px)` の範囲構文に書き換えられる
- バナー SVG 内の `light-dark()` は代替の書き方に変換されるが、`.playground_banner` が `--color-fg` を渡しているので表示には影響しない

## 公開の手順

1. `public/playground/` に既存の Playground を置いて push する
2. Actions の実行結果で、`Check Playground output` が通っていることを確認する
3. **そのあとで** Settings → Pages → Source を「GitHub Actions」に切り替える

順序を逆にすると、切り替えた時点で既存の Playground が一時的に 404 になる。
