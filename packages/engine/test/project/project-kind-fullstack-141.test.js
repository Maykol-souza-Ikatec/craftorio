// #141 A workspaces monorepo or an Electron app with a server side is detected as full-stack, not frontend.
// Seam: projectFacts(folder) (packages/engine/domains/project/project-run-defaults.js): its `server`,
// `webFramework` and `kind`.
// - workspaces: the workspaces' package.json are read for server and webFramework as if they were the root's;
// - desktop shells (electron, @tauri-apps/api, nw) with UI folders are full-stack (the main process is the server);
// - a root or workspace whose `main` / `bin` entry starts a Node `http` server is a server (static read, no execution);
// - unchanged: a plain Vite React app, or a monorepo of front ends only, is still frontend.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { projectFacts } = require('../../domains/project/project-run-defaults');

function repo(t, files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'craftorio-kind-141-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [rel, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), typeof text === 'string' ? text : JSON.stringify(text, null, 2));
  }
  return dir;
}

const facts = (dir) => {
  const f = projectFacts(dir);
  return { kind: f.kind, server: f.server, webFramework: f.webFramework };
};

test('#141 a workspaces monorepo whose engine workspace depends on express is full-stack', (t) => {
  const dir = repo(t, {
    'package.json': { name: 'mono', private: true, workspaces: ['packages/*', 'apps/web'] },
    'packages/engine/package.json': { name: '@mono/engine', dependencies: { express: '^4.19.0' } },
    'packages/engine/index.js': 'module.exports = {};\n',
    'apps/web/package.json': { name: '@mono/web', dependencies: { react: '^18.0.0', 'react-dom': '^18.0.0' } },
    'apps/web/index.html': '<!doctype html><div id="root"></div>\n',
    'apps/web/src/App.jsx': 'export default () => null;\n',
  });
  assert.deepEqual(facts(dir), { kind: 'full-stack', server: true, webFramework: true });
});

test('#141 a workspace\'s web framework counts as the project\'s (webFramework from the workspaces)', (t) => {
  const dir = repo(t, {
    'package.json': { name: 'mono', private: true, workspaces: ['apps/*'] },
    'apps/web/package.json': { name: '@mono/web', dependencies: { vue: '^3.4.0' } },
    'apps/web/src/main.js': 'export {};\n',
  });
  const f = facts(dir);
  assert.equal(f.webFramework, true);
  assert.equal(f.server, false);
  assert.equal(f.kind, 'frontend');
});

test('#141 the object form of workspaces ({ packages: [...] }) is read too', (t) => {
  const dir = repo(t, {
    'package.json': { name: 'mono', private: true, workspaces: { packages: ['services/*'] } },
    'services/api-gateway/package.json': { name: 'gw', dependencies: { fastify: '^4.0.0' } },
    'services/api-gateway/index.js': 'module.exports = {};\n',
    'apps/web/index.html': '<!doctype html>\n',
  });
  assert.equal(facts(dir).server, true);
  assert.equal(facts(dir).kind, 'full-stack');
});

for (const shell of ['electron', '@tauri-apps/api', 'nw']) {
  test(`#141 a desktop app (${shell}) with a renderer folder is full-stack`, (t) => {
    const dir = repo(t, {
      'package.json': { name: 'desk', main: 'main.js', devDependencies: { [shell]: '^1.0.0' } },
      'main.js': 'module.exports = {};\n',
      'src/renderer/index.html': '<!doctype html><body></body>\n',
      'src/renderer/app.js': 'export {};\n',
    });
    const f = facts(dir);
    assert.equal(f.server, true, `server for ${shell}`);
    assert.equal(f.kind, 'full-stack', `kind for ${shell}`);
  });
}

test('#141 a desktop shell declared in a workspace (not the root) is read too', (t) => {
  const dir = repo(t, {
    'package.json': { name: 'mono', private: true, workspaces: ['apps/*'] },
    'apps/desktop/package.json': { name: '@mono/desktop', main: 'host/main.js', devDependencies: { electron: '^45.0.0' } },
    'apps/desktop/host/main.js': 'module.exports = {};\n',
    'apps/desktop/renderer/index.html': '<!doctype html>\n',
  });
  assert.equal(facts(dir).kind, 'full-stack');
});

test('#141 a root `main` that starts http.createServer is a server, read without running it', (t) => {
  const marker = path.join(os.tmpdir(), `craftorio-141-executed-${process.pid}-${Date.now()}`);
  t.after(() => fs.rmSync(marker, { force: true }));
  const dir = repo(t, {
    'package.json': { name: 'site', main: 'server.js' },
    'server.js': [
      "const http = require('http');",
      `require('fs').writeFileSync(${JSON.stringify(marker)}, 'ran');`,
      "http.createServer((req, res) => res.end('ok')).listen(0);",
      '',
    ].join('\n'),
    'public/index.html': '<!doctype html>\n',
  });
  const f = facts(dir);
  assert.equal(f.server, true);
  assert.equal(f.kind, 'full-stack');
  assert.equal(fs.existsSync(marker), false, 'the entry file was executed');
});

test('#141 a workspace whose `bin` starts a node:http server is a server', (t) => {
  const dir = repo(t, {
    'package.json': { name: 'mono', private: true, workspaces: ['packages/*', 'apps/*'] },
    'packages/engine/package.json': { name: '@mono/engine', bin: { 'mono-engine': 'bin/mono-engine.js' } },
    'packages/engine/bin/mono-engine.js': "import { createServer } from 'node:http';\ncreateServer(() => {}).listen(7300);\n",
    'apps/web/index.html': '<!doctype html>\n',
  });
  const f = facts(dir);
  assert.equal(f.server, true);
  assert.equal(f.kind, 'full-stack');
});

test('#141 a `bin` given as a string that starts an http server is a server', (t) => {
  const dir = repo(t, {
    'package.json': { name: 'tool', bin: 'cli.js' },
    'cli.js': "#!/usr/bin/env node\nconst http = require('node:http');\nhttp.createServer(() => {}).listen(8080);\n",
    'web/index.html': '<!doctype html>\n',
  });
  assert.equal(facts(dir).server, true);
  assert.equal(facts(dir).kind, 'full-stack');
});

for (const mod of ['https', 'node:https']) {
  test(`#141 a \`main\` that starts an ${mod} server is a server`, (t) => {
    const dir = repo(t, {
      'package.json': { name: 'site', main: 'server.js' },
      'server.js': `const https = require('${mod}');\nhttps.createServer({}, () => {}).listen(8443);\n`,
      'public/index.html': '<!doctype html>\n',
    });
    assert.equal(facts(dir).server, true);
  });
}

test('#141 a `main` that only starts a net (TCP) server, no http module, is not a server', (t) => {
  const dir = repo(t, {
    'package.json': { name: 'widget', main: 'index.js', dependencies: { react: '^18.0.0' } },
    'index.js': "const net = require('net');\nnet.createServer(() => {}).listen(9000);\n",
    'src/App.jsx': 'export default () => null;\n',
  });
  const f = facts(dir);
  assert.equal(f.server, false);
  assert.equal(f.kind, 'frontend');
});

test('#141 an Electron app with no UI folder stays backend', (t) => {
  const dir = repo(t, {
    'package.json': { name: 'tray', main: 'main.js', devDependencies: { electron: '^45.0.0' } },
    'main.js': "const { app } = require('electron');\n",
  });
  const f = facts(dir);
  assert.equal(f.server, true);
  assert.equal(f.kind, 'backend');
});

test('#141 a `main` entry with no http server does not make a server (guard)', (t) => {
  const dir = repo(t, {
    'package.json': { name: 'widget', main: 'index.js', dependencies: { react: '^18.0.0' } },
    'index.js': "export { default } from './src/Widget.jsx';\n",
    'src/Widget.jsx': 'export default () => null;\n',
  });
  const f = facts(dir);
  assert.equal(f.server, false);
  assert.equal(f.kind, 'frontend');
});

test('#141 this repository\'s shape (workspaces, electron at the root, engine bin, renderer and web UI) is full-stack', (t) => {
  const dir = repo(t, {
    'package.json': { name: 'craftorio', private: true, main: 'apps/desktop/host/main.js', workspaces: ['packages/*', 'fronts/*', 'apps/*'], devDependencies: { electron: '^45.2.3' } },
    'apps/desktop/package.json': { name: '@craftorio/desktop', main: 'host/main.js' },
    'apps/desktop/host/main.js': "const { app } = require('electron');\nrequire('@craftorio/engine');\n",
    'apps/desktop/renderer/index.html': '<!doctype html>\n',
    'apps/web/package.json': { name: '@craftorio/web' },
    'apps/web/index.html': '<!doctype html>\n',
    'packages/engine/package.json': { name: '@craftorio/engine', bin: { 'craftorio-engine': 'bin/craftorio-engine.js' }, dependencies: { ws: '^8.22.2', 'js-yaml': '^4.1.0' } },
    'packages/engine/bin/craftorio-engine.js': "require('../server/start');\n",
    'packages/engine/server/start.js': "module.exports = require('node:http').createServer(() => {});\n",
    'packages/shared/package.json': { name: '@craftorio/shared' },
    'packages/shared/index.js': 'module.exports = {};\n',
    'fronts/classic/package.json': { name: '@craftorio/front-classic' },
    'fronts/classic/index.html': '<!doctype html>\n',
  });
  assert.equal(facts(dir).kind, 'full-stack');
});

test('#141 this repository itself is detected as full-stack', () => {
  const root = path.resolve(__dirname, '../../../..');
  assert.equal(fs.existsSync(path.join(root, 'packages/engine/package.json')), true, `not the repository root: ${root}`);
  assert.equal(projectFacts(root).kind, 'full-stack');
});

test('#141 a plain Vite React app with no server is still frontend (unchanged)', (t) => {
  const dir = repo(t, {
    'package.json': { name: 'vite-app', private: true, type: 'module', scripts: { dev: 'vite', build: 'vite build' }, dependencies: { react: '^18.3.0', 'react-dom': '^18.3.0' }, devDependencies: { vite: '^5.0.0', '@vitejs/plugin-react': '^4.0.0' } },
    'vite.config.js': "import react from '@vitejs/plugin-react';\nexport default { plugins: [react()] };\n",
    'index.html': '<!doctype html><div id="root"></div><script type="module" src="/src/main.jsx"></script>\n',
    'src/main.jsx': "import App from './App.jsx';\n",
    'src/App.jsx': 'export default () => null;\n',
  });
  const f = facts(dir);
  assert.equal(f.server, false);
  assert.equal(f.kind, 'frontend');
});

test('#141 a workspaces monorepo of front ends only is still frontend (unchanged)', (t) => {
  const dir = repo(t, {
    'package.json': { name: 'mono', private: true, workspaces: ['apps/*', 'packages/*'] },
    'apps/site/package.json': { name: 'site', dependencies: { react: '^18.0.0' }, devDependencies: { vite: '^5.0.0' } },
    'apps/site/index.html': '<!doctype html>\n',
    'packages/ui/package.json': { name: 'ui', main: 'index.js', dependencies: { react: '^18.0.0' } },
    'packages/ui/index.js': "export { default as Button } from './Button.jsx';\n",
    'packages/ui/Button.jsx': 'export default () => null;\n',
  });
  const f = facts(dir);
  assert.equal(f.server, false);
  assert.equal(f.kind, 'frontend');
});
