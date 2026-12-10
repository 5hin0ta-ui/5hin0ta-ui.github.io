import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { ViteEjsPlugin } from 'vite-plugin-ejs';
import { load } from 'js-yaml';

const projectRoot = fileURLToPath(new URL('.', import.meta.url));
const dataDir = fileURLToPath(new URL('./data/', import.meta.url));

const readYaml = (file) => load(readFileSync(`${dataDir}${file}`, 'utf8'));

/**
 * テンプレートに渡すデータ
 * - site:    data/site.yml
 * - locales: site.locales の順に [{ code, t }]。t は data/locales/<code>.yml
 */
function loadData() {
  const site = readYaml('site.yml');
  const locales = site.locales.map((code) => ({ code, t: readYaml(`locales/${code}.yml`) }));
  return { site, locales };
}

/**
 * 開発サーバーで YAML と partials の変更を反映する
 * - vite-plugin-ejs はデータを初回に確定させるので、YAML の変更はサーバーを再起動して読み直す
 * - partials は描画のたびに読み込まれるので、ページの再読み込みだけで足りる
 */
function watchContent() {
  return {
    name: 'watch-content',
    configureServer(server) {
      server.watcher.add(dataDir);
      const onChange = (file) => {
        if (file.startsWith(dataDir) && file.endsWith('.yml')) {
          server.restart();
        } else if (file.endsWith('.ejs')) {
          server.ws.send({ type: 'full-reload' });
        }
      };
      server.watcher.on('change', onChange);
      server.watcher.on('add', onChange);
    },
  };
}

export default defineConfig({
  root: `${projectRoot}src`,
  base: '/',
  // 既存の Playground は public/playground/ に置き、無変換で dist/playground/ へコピーする
  publicDir: `${projectRoot}public`,
  build: {
    outDir: `${projectRoot}dist`,
    emptyOutDir: true,
  },
  plugins: [ViteEjsPlugin(loadData()), watchContent()],
});
