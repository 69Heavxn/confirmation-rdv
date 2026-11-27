// Construit docs/ (GitHub Pages) : la page d'installation, avec le code du
// favori dedans (les réglages y sont ajoutés dans le navigateur).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'docs');
fs.mkdirSync(out, { recursive: true });
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const version = `v${pkg.version} (${new Date().toISOString().slice(0, 10)})`;
const common = { bundle: true, minify: true, format: 'iife', target: ['chrome100'], charset: 'ascii', legalComments: 'none', write: false };

// 1. le favori, en ASCII pur
const fav = await build({ ...common, entryPoints: [path.join(root, 'src/favori.js')] });
const favJs = fav.outputFiles[0].text.trim()
  .replace(/[^\x00-\x7f]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
if (favJs.split('__CONFIG__').length !== 2) throw new Error('le favori doit contenir __CONFIG__ une seule fois');

// 2. la page
const app = await build({
  ...common,
  entryPoints: [path.join(root, 'src/app.js')],
  define: { __VERSION__: JSON.stringify(version), __FAVORI__: JSON.stringify(favJs) },
});
const appJs = app.outputFiles[0].text;
fs.writeFileSync(path.join(out, 'app.js'), appJs);
fs.writeFileSync(path.join(out, 'index.html'), fs.readFileSync(path.join(root, 'web/index.html'), 'utf8'));
fs.writeFileSync(path.join(out, '.nojekyll'), '');
console.log(`Confirmation de RDV ${version}`);
console.log(`  docs/app.js  ${(Buffer.byteLength(appJs) / 1024).toFixed(1)} KB (favori ${(favJs.length / 1024).toFixed(1)} KB)`);
