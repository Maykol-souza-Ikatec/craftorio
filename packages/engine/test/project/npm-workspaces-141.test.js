// #141 internals: the shared npm workspaces expansion (domains/project/npm-workspaces.js) and how projectFacts
// resolves a `main` / `bin` entry (extensionless, a folder, outside the package, too large).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { workspaceFolders } = require('../../domains/project/npm-workspaces');
const { projectFacts } = require('../../domains/project/project-run-defaults');

function repo(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'craftorio-ws-141-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), typeof text === 'string' ? text : JSON.stringify(text, null, 2));
  }
  return dir;
}

const SERVER = "require('node:http').createServer(() => {}).listen(0);\n";

test('#141 workspaceFolders: null without a workspaces list', () => {
  assert.equal(workspaceFolders('/nowhere', {}), null);
  assert.equal(workspaceFolders('/nowhere', null), null);
  assert.equal(workspaceFolders('/nowhere', { workspaces: { nohoist: [] } }), null);
});

test('#141 workspaceFolders: `<dir>/*` lists subfolders (dot folders and node_modules aside), a folder is kept, ./ dropped', (t) => {
  const dir = repo(t, {
    'packages/a/package.json': { name: 'a' },
    'packages/.hidden/package.json': { name: 'h' },
    'packages/node_modules/x/package.json': { name: 'x' },
    'packages/file.txt': 'x',
    'tools/package.json': { name: 't' },
  });
  assert.deepEqual(workspaceFolders(dir, { workspaces: ['./packages/*', 'tools/', 'tools'] }), { dirs: ['packages/a', 'tools'], unsupported: false });
  assert.deepEqual(workspaceFolders(dir, { workspaces: { packages: ['packages/*'] } }), { dirs: ['packages/a'], unsupported: false });
});

test('#141 workspaceFolders: a glob it does not expand, or `..`, sets unsupported and keeps the others', (t) => {
  const dir = repo(t, { 'packages/a/package.json': { name: 'a' } });
  for (const bad of ['*', 'libs/**', '{a,b}', '!x', '../outside']) {
    assert.deepEqual(workspaceFolders(dir, { workspaces: ['packages/*', bad] }), { dirs: ['packages/a'], unsupported: true }, bad);
  }
});

test('#141 an extensionless `main` and a folder `main` are resolved as Node does', (t) => {
  const bare = repo(t, { 'package.json': { name: 's', main: 'server' }, 'server.js': SERVER, 'web/index.html': '<!doctype html>\n' });
  assert.equal(projectFacts(bare).server, true);
  const folder = repo(t, { 'package.json': { name: 's', main: 'lib' }, 'lib/index.js': SERVER, 'web/index.html': '<!doctype html>\n' });
  assert.equal(projectFacts(folder).server, true);
});

test('#141 an entry outside the package folder or larger than the cap is not read', (t) => {
  const outer = repo(t, { 'srv.js': SERVER });
  const inner = path.join(outer, 'project');
  fs.mkdirSync(path.join(inner, 'web'), { recursive: true });
  fs.writeFileSync(path.join(inner, 'web/index.html'), '<!doctype html>\n');
  fs.writeFileSync(path.join(inner, 'package.json'), JSON.stringify({ name: 'p', main: '../srv.js' }));
  assert.equal(projectFacts(inner).server, false);
  const big = repo(t, { 'package.json': { name: 'b', main: 'big.js' }, 'big.js': SERVER + '//'.padEnd(600 * 1024, 'x'), 'web/index.html': '<!doctype html>\n' });
  assert.equal(projectFacts(big).server, false);
});
