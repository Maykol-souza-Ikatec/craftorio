// @ts-check
// #191 the project's fonts copied into its mockup kit, so the sandboxed gallery and screens (served on
// mockup:// with no network) render them: kit/fonts.css (@font-face rules pointing at fonts/<file>) and
// kit/fonts/<file>. Two sources, both read-only on the project:
// - localFaces(folder, files): the @font-face rules of the project's stylesheets ({ file, text }, the
//   machine step's list) whose url() is a file inside the project (copied; a remote or data: url, a file
//   outside the folder or over MAX_FONT_BYTES is left out);
// - googleFontLinks(folder): the Google Fonts stylesheets the project's pages and stylesheets load
//   (`https://fonts.googleapis.com/css…` in an href or an @import); downloadGoogleFonts(urls, fetch) asks
//   Google for each (woff2), keeps the latin and latin-ext faces and downloads their files from
//   fonts.gstatic.com only. Real kits only: the caller never passes a fetch in simulation.
// collectFonts({ folder, files, fetch }) → { css, files: [{ name, data }] } (at most MAX_FONT_FILES files and
// MAX_TOTAL_BYTES in all; names are the content's sha1, so a font shared by two rules is stored once).
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const MAX_FONT_FILES = 60;
const MAX_FONT_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_BYTES = 12 * 1024 * 1024;
const FONT_EXT = /\.(woff2?|ttf|otf)$/i;
const PAGE_FILE = /\.(html?|css|scss|less|jsx|tsx|vue|svelte|astro)$/i;
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'out', 'coverage', 'vendor', '.next']);
const MAX_PAGES = 400;
const MAX_PAGE_BYTES = 512 * 1024;
const GOOGLE_CSS = /https:\/\/fonts\.googleapis\.com\/css2?\?[^"'\s)<>]+/g;
const GSTATIC = /^https:\/\/fonts\.gstatic\.com\//;
// a current browser's user agent: Google answers woff2 to it
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

const fontFaces = (css) => [...String(css ?? '').matchAll(/@font-face\s*\{[^}]*\}/g)].map((m) => m[0]);
const urlsOf = (rule) => [...rule.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)].map((m) => m[2].trim());
const nameOf = (data, ext) => `${crypto.createHash('sha1').update(data).digest('hex').slice(0, 16)}${ext.toLowerCase()}`;
const inside = (folder, file) => {
  const rel = path.relative(folder, file);
  return rel && !rel.startsWith('..') && !path.isAbsolute(rel);
};

// a store of the copied files: add(data, ext) → 'fonts/<name>' or null when a limit is reached
function fontStore() {
  const files = new Map();
  let total = 0;
  return {
    files,
    add(data, ext) {
      const name = nameOf(data, ext);
      if (files.has(name)) return `fonts/${name}`;
      if (files.size >= MAX_FONT_FILES || data.length > MAX_FONT_BYTES || total + data.length > MAX_TOTAL_BYTES) return null;
      files.set(name, data);
      total += data.length;
      return `fonts/${name}`;
    },
  };
}

// the @font-face rules of the project's stylesheets with their local files copied into the store
function localFaces(folder, files, store) {
  const rules = [];
  for (const { file, text } of Array.isArray(files) ? files : []) {
    for (const rule of fontFaces(text)) {
      let ok = false;
      const out = rule.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (whole, q, url) => {
        const u = url.trim().split(/[?#]/)[0];
        if (/^(?:[a-z]+:|\/\/)/i.test(u) || !FONT_EXT.test(u)) return whole;
        const abs = u.startsWith('/') ? path.join(folder, u) : path.resolve(folder, path.dirname(file), u);
        if (!inside(folder, abs)) return whole;
        let data;
        try { data = fs.readFileSync(abs); } catch { return whole; }
        const stored = store.add(data, path.extname(u));
        if (!stored) return whole;
        ok = true;
        return `url("${stored}")`;
      });
      if (ok) rules.push(out.replace(/url\(\s*(['"]?)(?:[a-z]+:|\/\/)[^)]*\)\s*format\([^)]*\)\s*,?/gi, '').replace(/,\s*;/g, ';'));
    }
  }
  return rules;
}

// the Google Fonts stylesheets the project loads (its pages and stylesheets), unique, in order found
function googleFontLinks(folder) {
  const found = new Set();
  let seen = 0;
  const walk = (dir) => {
    if (seen >= MAX_PAGES) return;
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (seen >= MAX_PAGES) return;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name) && !e.name.startsWith('.')) walk(full); continue; }
      if (!PAGE_FILE.test(e.name)) continue;
      seen += 1;
      try {
        if (fs.statSync(full).size > MAX_PAGE_BYTES) continue;
        for (const m of fs.readFileSync(full, 'utf8').matchAll(GOOGLE_CSS)) found.add(m[0].replace(/&amp;/g, '&'));
      } catch { /* unreadable: skipped */ }
    }
  };
  if (folder) walk(folder);
  return [...found];
}

// Google's stylesheets downloaded with their latin faces' files (fonts.gstatic.com only)
async function downloadGoogleFonts(urls, fetchFn, store) {
  const rules = [];
  for (const url of urls) {
    let css = '';
    try {
      const res = await fetchFn(url, { headers: { 'user-agent': UA } });
      if (!res.ok) continue;
      css = await res.text();
    } catch { continue; }
    // each face follows a /* subset */ comment: keep latin and latin-ext
    for (const m of css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*(@font-face\s*\{[^}]*\})/g)) {
      if (!/^latin(?:-ext)?$/.test(m[1])) continue;
      const rule = m[2];
      const src = urlsOf(rule).find((u) => GSTATIC.test(u));
      if (!src) continue;
      let data;
      try {
        const res = await fetchFn(src);
        if (!res.ok) continue;
        data = Buffer.from(await res.arrayBuffer());
      } catch { continue; }
      const stored = store.add(data, path.extname(new URL(src).pathname) || '.woff2');
      if (!stored) continue;
      rules.push(rule.replace(/url\(\s*(['"]?)[^'")]+\1\s*\)/, `url("${stored}")`));
    }
  }
  return rules;
}

/** @param {{ folder?: string | null, files?: { file: string, text: string }[], fetch?: ((url: string, init?: any) => Promise<any>) | null }} [opts] */
async function collectFonts({ folder = null, files = [], fetch: fetchFn = null } = {}) {
  const store = fontStore();
  const rules = folder ? localFaces(folder, files, store) : [];
  if (folder && typeof fetchFn === 'function') rules.push(...await downloadGoogleFonts(googleFontLinks(folder), fetchFn, store));
  const css = rules.length ? `/* the project's fonts, copied into the kit (#191) */\n${rules.join('\n')}\n` : '';
  return { css, files: [...store.files].map(([name, data]) => ({ name, data })) };
}

module.exports = {
  collectFonts,
  downloadGoogleFonts,
  googleFontLinks,
  localFaces,
  MAX_FONT_FILES,
};
