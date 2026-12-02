#!/usr/bin/env node
// Builds the fight into one self-contained page, with its styles, scripts, pictures and font
// inside it:
//   node horror/tools/build.js
// writes horror/dist/index.html (not in the repo: the pictures are made from the photos).
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const font = fs.readFileSync(path.join(ROOT, '..', 'assets', 'fonts', 'silkscreen.woff2')).toString('base64');

let html = read('index.html');
const css = read('css/style.css').replace("url('../../assets/fonts/silkscreen.woff2')", `url(data:font/woff2;base64,${font})`);
html = html.replace('<link rel="stylesheet" href="css/style.css" />', () => `<style>\n${css}</style>`);
html = html.replace(/<script src="(js\/[\w.]+)"><\/script>/g, (_, f) => `<script>\n${read(f).replace(/<\/script/g, '<\\/script')}\n</script>`);
fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true });
const out = path.join(ROOT, 'dist', 'index.html');
fs.writeFileSync(out, html);
console.log(`wrote horror/dist/index.html (${(fs.statSync(out).size / 1e3).toFixed(0)} KB)`);
