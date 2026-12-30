// Puts the site together: the interface of the program (ui), the browser part (web/site) and SQLite.
//   node web/build.mjs <folder of the npm package @sqlite.org/sqlite-wasm>
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const web = dirname(fileURLToPath(import.meta.url));
const root = dirname(web);
const dist = join(web, 'dist');

/** One description of the tables for the program and the site. */
export function schema() {
  const of = (file) => /const SCHEMA: &str = "([^"]*)"/.exec(readFileSync(join(root, 'src-tauri/src', file), 'utf8'))[1].replace(/^PRAGMA.*$/gm, '');
  return of('lib.rs') + of('sync.rs');
}

export function build(sqlite) {
  rmSync(dist, { recursive: true, force: true });
  cpSync(join(root, 'ui'), dist, { recursive: true });
  for (const extra of ['widget.html', 'js/widget.js']) rmSync(join(dist, extra));
  cpSync(join(web, 'site'), dist, { recursive: true });
  writeFileSync(join(dist, 'schema.js'), `export const SCHEMA = ${JSON.stringify(schema())};\n`);
  mkdirSync(join(dist, 'vendor/sqlite'));
  const from = join(sqlite, 'dist');
  // The bundler of the package gives the only export a short name of its own.
  const code = readFileSync(join(from, readdirSync(from).find((f) => f.startsWith('sqlite3-bundler-friendly'))), 'utf8');
  writeFileSync(join(dist, 'vendor/sqlite/sqlite3.mjs'), code.replace(/export \{ (\w+) as \w+ \};\s*$/, 'export { $1 as default };\n'));
  cpSync(join(from, 'sqlite3.wasm'), join(dist, 'vendor/sqlite/sqlite3.wasm'));

  const page = join(dist, 'index.html');
  const put = (text, mark, add) => {
    if (text.split(mark).length !== 2) throw new Error(`index.html changed: ${mark}`);
    return text.replace(mark, () => add + mark);
  };
  const head = `  <link rel="stylesheet" href="web.css">
  <link rel="manifest" href="/manifest.webmanifest">
  <link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
  <meta name="theme-color" content="#111214">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-title" content="Shiori.Hub">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
`;
  const html = put(readFileSync(page, 'utf8'), '</head>', head);
  writeFileSync(page, put(html, '<script type="module" src="js/main.js">', '<script type="module" src="web.js"></script>\n  '));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  build(process.argv[2]);
  console.log('web/dist is ready');
}
