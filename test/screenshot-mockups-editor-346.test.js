// #346: the Mockups screenshot seed's editor modes (scripts/screenshot/views/mockups.js): the editor window is
// captured instead of the main one (secondWindow), the project's folder holds the demo documents with a spec
// listing its screens (the document picker of frame Ch), and editor-linked links Orders dashboard to that spec
// at v1 while the screen has newer versions (the outdated link).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DEMO_REPO, parseArgs, VIEWS } = require('../scripts/screenshot');

const appDir = path.join(__dirname, '..');
const src = (m) => require(path.join(appDir, 'packages', 'engine', m));
const workspace = src('domains/workspace/workspace');
const projects = src('domains/project/projects');
const mockups = src('fronts/plan/domains/mockups');
const links = src('fronts/plan/domains/mockup-links');

async function seedMode(t, mode) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'seed-mockups-346-'));
  t.after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5 }));
  const ws = workspace.setupWorkspace(path.join(scratch, 'workspace'), { persist: false });
  const created = await projects.createProject(ws.projects, { name: 'demo-app', description: 'Sample project (simulated data)' });
  const project = projects.updateProject(ws.projects, created.id, { repo: DEMO_REPO });
  const args = parseArgs(['--view', 'mockups', '--mode', mode]);
  await VIEWS.mockups.seed({ appDir, args, project, projects, src, workspace, ws });
  return { ws, project };
}

// an app folder like appDir whose packages/engine/fronts/plan/domains lacks mockup-links.js (a base before #346,
// --ref main): every other entry links to the real one. Null when this machine cannot make symbolic links.
function appWithoutLinks(t) {
  const mirror = fs.mkdtempSync(path.join(os.tmpdir(), 'app-no-links-346-'));
  t.after(() => fs.rmSync(mirror, { recursive: true, force: true, maxRetries: 5 }));
  const chain = ['packages', 'engine', 'fronts', 'plan', 'domains'];
  try {
    let real = appDir;
    let fake = mirror;
    for (let depth = 0; depth <= chain.length; depth += 1) {
      for (const name of fs.readdirSync(real)) {
        if (name === chain[depth] || (depth === chain.length && name === 'mockup-links.js')) continue;
        const target = path.join(real, name);
        fs.symlinkSync(target, path.join(fake, name), fs.statSync(target).isDirectory() ? 'junction' : 'file');
      }
      if (depth === chain.length) break;
      real = path.join(real, chain[depth]);
      fake = path.join(fake, chain[depth]);
      fs.mkdirSync(fake);
    }
  } catch (e) {
    if (e.code === 'EPERM') return null;
    throw e;
  }
  return mirror;
}

test('#346 on a base without the links domain, --mode editor-linked seeds the editor as it was: no error, no link', async (t) => {
  const base = appWithoutLinks(t);
  if (!base) { t.skip('no symbolic links on this machine'); return; }
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'seed-mockups-346-base-'));
  t.after(() => fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5 }));
  const ws = workspace.setupWorkspace(path.join(scratch, 'workspace'), { persist: false });
  const created = await projects.createProject(ws.projects, { name: 'demo-app', description: 'Sample project (simulated data)' });
  const project = projects.updateProject(ws.projects, created.id, { repo: DEMO_REPO });
  const args = parseArgs(['--view', 'mockups', '--mode', 'editor-linked']);
  await VIEWS.mockups.seed({ appDir: base, args, project, projects, src, workspace, ws });
  const orders = mockups.listScreens(ws.root, project.id).find((s) => s.slug === 'orders-dashboard');
  assert.equal(orders?.slug, 'orders-dashboard');
  assert.equal(orders.link ?? null, null);
});

test('#346 only the editor modes capture the editor window', () => {
  const second = (mode) => VIEWS.mockups.secondWindow(parseArgs(['--view', 'mockups', ...(mode ? ['--mode', mode] : [])]));
  assert.equal(second('editor'), true);
  assert.equal(second('editor-linked'), true);
  assert.equal(second('gallery'), false);
  assert.equal(second(null), false);
});

test('#346 --mode editor: the picker lists the demo documents, write-doc\'s spec with its two screens; no link yet', async (t) => {
  const { ws, project } = await seedMode(t, 'editor');
  const folder = JSON.parse(fs.readFileSync(path.join(ws.projects, `${project.id}.json`), 'utf8')).folder;
  const spec = links.listDocuments(folder).find((d) => d.item.endsWith('write-doc') && d.doc === 'spec');
  assert.deepEqual(spec.screens.map((s) => s.name), ['Orders dashboard', 'Customer detail']);
  assert.equal(spec.accepted, false);
  const orders = mockups.listScreens(ws.root, project.id).find((s) => s.slug === 'orders-dashboard');
  assert.equal(orders.link, null);
});

test('#346 --mode editor-linked: Orders dashboard linked to the spec\'s screen at v1, not a change to review', async (t) => {
  const { ws, project } = await seedMode(t, 'editor-linked');
  const orders = mockups.listScreens(ws.root, project.id).find((s) => s.slug === 'orders-dashboard');
  assert.match(orders.link.item, /write-doc$/);
  assert.equal(orders.link.screen, 'Orders dashboard');
  assert.equal(orders.link.version, 1);
  assert.equal(orders.link.review, false);
});
