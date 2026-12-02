// Packs the built app (dist/) into one HTML file that opens straight from disk: npm run build:single
import { readFileSync, writeFileSync } from 'node:fs';

const dist = new URL('../dist/', import.meta.url);
const read = f => readFileSync(new URL(f, dist), 'utf8');
let html = read('index.html');

// the script and stylesheet tags Vite wrote; replace each with its file's contents (functions, so "$" in code stays literal)
html = html.replace(/<script type="module" crossorigin src="\.\/(app\/[^"]+\.js)"><\/script>/g,
  (_, f) => `<script type="module">${read(f).replace(/<\/script/gi, '<\\/script')}</script>`);
html = html.replace(/<link rel="stylesheet" crossorigin href="\.\/(app\/[^"]+\.css)">/g,
  (_, f) => `<style>${read(f).replace(/<\/style/gi, '<\\/style')}</style>`);
html = html.replace('href="favicon.svg"', () => `href="data:image/svg+xml,${encodeURIComponent(read('favicon.svg'))}"`);
html = html.replace(/\s*<meta property="og:image"[^>]*>/, ''); // a share image needs a web address, not a file next to it

if (/src="\.\/app|href="\.\/app/.test(html)) throw new Error('a bundle file was left un-inlined');
writeFileSync(new URL('Lantern-Labyrinth.html', dist), html);
console.log(`dist/Lantern-Labyrinth.html  ${(html.length / 1024).toFixed(0)} kB`);
