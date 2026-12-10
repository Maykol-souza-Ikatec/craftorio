// The kit's icons from Lucide (#503): ICONS names, for each icon of packages/ui-kit/icons.js, the Lucide icon
// it is copied from (only the icons the screens use). The script reads each one's SVG file from
// lucide-static's icons/ folder, rescales it from Lucide's 24 × 24 grid to the kit's 16 × 16 one (toKitIcon:
// no <svg> wrapper, no licence comment, no class; icons.js wraps it at a 1.5 px stroke in the current
// colour) and rewrites the block of icons.js between its `lucide:begin` and `lucide:end` lines, each icon
// with the Lucide file it comes from (`<lucide name>.svg`: the platform marks' bare names would read as a
// platform branch, #351; the brand icons are kit-named `mark-<platform>`). Lucide is ISC licensed (the notice is kept in icons.js's header); no bundler and no
// runtime dependency: lucide-static is only read here, from a folder you point at.
// Checked by test/lucide-icons-503.test.js and packages/ui-kit/test/design-kit/icons-lucide-503.test.js.
//
//   npm pack lucide-static@<version>, unpack it, then:
//   node scripts/lucide-icons.js --from <unpacked>/package/icons   rewrite icons.js's Lucide block
//   (default folder: node_modules/lucide-static/icons)

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const ICONS_FILE = path.join(ROOT, 'packages', 'ui-kit', 'icons.js');
const GRID = 16;

// kit name -> Lucide name
const ICONS = {
  alert: 'triangle-alert',
  'app-window': 'app-window',
  'arrow-down': 'arrow-down',
  'arrow-left': 'arrow-left',
  'arrow-left-right': 'arrow-left-right',
  'arrow-right': 'arrow-right',
  'arrow-right-to-line': 'arrow-right-to-line',
  'arrow-up': 'arrow-up',
  ban: 'ban',
  bell: 'bell',
  bot: 'bot',
  branch: 'git-branch',
  bug: 'bug',
  building: 'building-2',
  calendar: 'calendar',
  chat: 'message-square',
  check: 'check',
  'chevron-down': 'chevron-down',
  'chevron-left': 'chevron-left',
  'chevron-right': 'chevron-right',
  'chevron-up': 'chevron-up',
  'circle-alert': 'circle-alert',
  'circle-check': 'circle-check',
  'circle-play': 'circle-play',
  clock: 'clock',
  close: 'x',
  code: 'code',
  coffee: 'coffee',
  cog: 'cog',
  compare: 'columns-2',
  copy: 'copy',
  crosshair: 'crosshair',
  desktop: 'monitor',
  document: 'file-text',
  download: 'download',
  eraser: 'eraser',
  expand: 'maximize-2',
  eye: 'eye',
  'file-stack': 'file-stack',
  files: 'files',
  fit: 'scan',
  flow: 'workflow',
  focus: 'focus',
  folder: 'folder',
  gauge: 'gauge',
  'git-merge': 'git-merge',
  help: 'circle-help',
  history: 'history',
  house: 'house',
  inbox: 'inbox',
  info: 'info',
  issues: 'circle-dot',
  kanban: 'kanban',
  key: 'key-round',
  kit: 'blocks',
  layers: 'layers',
  link: 'link',
  list: 'list',
  'list-checks': 'list-checks',
  lock: 'lock',
  map: 'map',
  'mark-github': 'github',
  'mark-gitlab': 'gitlab',
  mic: 'mic',
  minus: 'minus',
  'monitor-check': 'monitor-check',
  moon: 'moon',
  more: 'ellipsis',
  open: 'external-link',
  package: 'package',
  paperclip: 'paperclip',
  pause: 'pause',
  pencil: 'pencil',
  phone: 'smartphone',
  play: 'play',
  plus: 'plus',
  pointer: 'mouse-pointer-2',
  power: 'power',
  'pull-request': 'git-pull-request',
  refresh: 'refresh-cw',
  route: 'route',
  scissors: 'scissors',
  search: 'search',
  server: 'server',
  settings: 'settings',
  share: 'share-2',
  sliders: 'sliders-horizontal',
  stop: 'square',
  sun: 'sun',
  tablet: 'tablet',
  tag: 'tag',
  terminal: 'terminal',
  trash: 'trash-2',
  trees: 'trees',
  undo: 'undo-2',
  unlink: 'unlink',
  user: 'user',
  users: 'users',
  wrench: 'wrench',
  zap: 'zap',
  zoom: 'search',
  'zoom-in': 'zoom-in',
  'zoom-out': 'zoom-out',
};

// the attributes holding lengths or coordinates, scaled with the grid
const SCALED = new Set(['cx', 'cy', 'height', 'r', 'rx', 'ry', 'width', 'x', 'x1', 'x2', 'y', 'y1', 'y2']);
const NUMBER = /^[-+]?(?:\d*\.\d+|\d+\.?\d*)(?:[eE][-+]?\d+)?/;
const fmt = (n) => String(Math.round(n * 1000) / 1000);

// a path's d scaled by k: every coordinate and length; an arc's rotation and its two flags stay
function scalePath(d, k) {
  const segments = [];
  let arc = false;
  let arg = 0;
  let i = 0;
  while (i < d.length) {
    const c = d[i];
    if (/[\s,]/.test(c)) { i++; continue; }
    if (/[a-zA-Z]/.test(c)) { segments.push([c, []]); arc = c === 'a' || c === 'A'; arg = 0; i++; continue; }
    const slot = arg % 7;
    if (arc && (slot === 3 || slot === 4)) { segments[segments.length - 1][1].push(c); arg++; i++; continue; }
    const m = NUMBER.exec(d.slice(i));
    if (!m) throw new Error(`path data: unexpected "${c}" in "${d}"`);
    const n = Number(m[0]);
    segments[segments.length - 1][1].push(fmt(arc && slot === 2 ? n : n * k));
    arg++;
    i += m[0].length;
  }
  return segments.map(([cmd, nums]) => cmd + nums.join(' ').replace(/ -/g, '-')).join('');
}

function scaleAttr(name, value, k) {
  if (name === 'd') return scalePath(value, k);
  if (name === 'points') return value.trim().split(/[\s,]+/).map((n) => fmt(Number(n) * k)).join(' ');
  return SCALED.has(name) ? fmt(Number(value) * k) : value;
}

// A Lucide SVG file -> the inner markup icons.js keeps, on the kit's 16 × 16 grid.
function toKitIcon(text) {
  const src = String(text).replace(/<!--[\s\S]*?-->/g, '');
  const open = /<svg\b([^>]*)>/.exec(src);
  if (!open) throw new Error('not an SVG file');
  const box = (/\sviewBox="([^"]*)"/.exec(open[1]) || [])[1] || '0 0 24 24';
  const k = GRID / Number(box.trim().split(/[\s,]+/)[2]);
  const inner = src.slice(open.index + open[0].length, src.lastIndexOf('</svg>'));
  return [...inner.matchAll(/<(\w+)\b([^>]*?)\s*\/?>/g)].map(([, tag, attrs]) => {
    const kept = [...attrs.matchAll(/([\w-]+)="([^"]*)"/g)]
      .filter(([, name]) => name !== 'class')
      .map(([, name, value]) => ` ${name}="${scaleAttr(name, value, k)}"`);
    return `<${tag}${kept.join('')}/>`;
  }).join('');
}

const versionOf = (text) => (/lucide-static v([\d.]+)/.exec(text) || [])[1] || 'unknown';
const key = (name) => (/^[a-z]+$/.test(name) ? name : `'${name}'`);

// icons.js's Lucide block, from the files in `dir`
function block(dir) {
  let version = 'unknown';
  const lines = Object.keys(ICONS).sort().map((name) => {
    const file = path.join(dir, `${ICONS[name]}.svg`);
    if (!fs.existsSync(file)) throw new Error(`${ICONS[name]}.svg is not in ${dir} (kit icon "${name}")`);
    const text = fs.readFileSync(file, 'utf8');
    version = versionOf(text);
    return `    ${key(name)}: ['${ICONS[name]}.svg', '${toKitIcon(text)}'],`;
  });
  return [`  // lucide:begin (lucide-static v${version}, written by scripts/lucide-icons.js: do not edit by hand)`, '  const LUCIDE = {', ...lines, '  };', '  // lucide:end'];
}

function main(argv = process.argv.slice(2)) {
  const at = argv.indexOf('--from');
  const dir = at >= 0 ? path.resolve(argv[at + 1]) : path.join(ROOT, 'node_modules', 'lucide-static', 'icons');
  const src = fs.readFileSync(ICONS_FILE, 'utf8');
  const lines = src.split('\n');
  const begin = lines.findIndex((l) => l.includes('// lucide:begin'));
  const end = lines.findIndex((l) => l.includes('// lucide:end'));
  if (begin < 0 || end < begin) throw new Error('icons.js has no lucide:begin / lucide:end block');
  lines.splice(begin, end - begin + 1, ...block(dir));
  fs.writeFileSync(ICONS_FILE, lines.join('\n'));
  console.log(`icons.js: ${Object.keys(ICONS).length} Lucide icons from ${dir}`);
}

if (require.main === module) main();

module.exports = {
  ICONS,
  main,
  scalePath,
  toKitIcon,
};
