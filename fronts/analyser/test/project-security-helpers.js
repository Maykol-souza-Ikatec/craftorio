// A test helper (not a test) of the Security tab's tests (#154): a fake service answering what security:tools
// and security:findings answer, built with the engine's own code (security-tools.js rowOf, security-findings.js
// view, on the recorded outputs of security-demo.js), so the tab is checked against the engine's real shapes.
// - demoState(): the store after every tool ran once on the recorded outputs (7 findings);
// - service({ state, missing }): { api, calls }: `state` is the project's store (null: no run yet), `missing` a
//   CLI that is not installed; `calls` records each write ([name, argument]).
// Exports functions only (never registers a test).
const { demoOutputs } = require('@craftorio/engine/domains/security/security-demo');
const store = require('@craftorio/engine/domains/security/security-findings');
const parsers = require('@craftorio/engine/domains/security/security-parsers');
const tools = require('@craftorio/engine/domains/security/security-tools');

const NOW = new Date('2026-11-29T10:00:00Z');
const RAN = '2026-11-29T09:12:00.000Z';
// what detect() says of a project with a lock file, a git repository on GitHub and a Dockerfile
const DETECTED = { exists: true, npmLock: 'package-lock.json', packageManager: 'npm', lockfiles: ['package-lock.json'], git: true, platform: 'github', host: 'github.com', repo: 'o/one', dockerfile: 'Dockerfile', workflows: false, electron: false, code: 'index.js', web: false };

function demoState() {
  const demo = demoOutputs();
  const raws = {
    'npm-audit': parsers.parseNpmAudit(demo.npmAudit, demo.npmLock),
    'osv-scanner': parsers.parseOsv(demo.osv),
    gitleaks: parsers.parseGitleaks(demo.gitleaks),
    'platform-alerts': [...parsers.parseDependabot(demo.alerts.dependabot), ...parsers.parseCodeScanning(demo.alerts.codeScanning), ...parsers.parseSecretScanning(demo.alerts.secretScanning)],
  };
  const state = store.emptyState();
  for (const [toolId, list] of Object.entries(raws)) store.applyRun(state, { toolId, raws: list, runStamp: 'run-1', now: new Date(RAN), meta: { durationMs: 3000 } });
  return state;
}

function service({ state = null, missing = null } = {}) {
  const calls = [];
  let current = state;
  const view = () => ({ ...store.view(current || store.emptyState(), { now: NOW }), lastRun: current ? RAN : null, ran: !!current });
  const rows = () => tools.toolsFor(DETECTED).map((tool) => {
    if (tool.soon || !tool.applies) return tools.rowOf(tool);
    if (tool.cli === missing) return tools.rowOf(tool, { installed: false, install: { command: 'brew install osv-scanner' } });
    return tools.rowOf(tool, { saved: current?.tools[tool.id] || null });
  });
  const api = {
    securityTools: async () => ({ running: false, lastRun: current ? RAN : null, tools: rows() }),
    securityFindings: async () => view(),
    runSecurityTools: async (opts) => { calls.push(['run', opts]); current = demoState(); return { ran: [], counts: view().counts }; },
    createSecurityIssue: async (opts) => {
      calls.push(['createIssue', opts]);
      const group = view().findings.find((f) => f.id === opts.findingId).group;
      const ids = view().findings.filter((f) => f.group === group).map((f) => f.id);
      store.setFiled(current, ids, { issue: 500 + calls.filter(([c]) => c === 'createIssue').length, issueUrl: null });
      return { filed: { issue: current.findings[opts.findingId].filed.issue, stage: opts.prioritize ? 2 : null }, ids };
    },
    acceptSecurityRisk: async (opts) => {
      calls.push(['acceptRisk', opts]);
      store.acceptRisk(current, opts.findingId, { reason: opts.reason, until: new Date(NOW.getTime() + opts.days * 864e5), now: NOW });
      return view();
    },
    reopenSecurityFinding: async (opts) => { calls.push(['reopen', opts]); store.reopen(current, opts.findingId); return view(); },
  };
  return { api, calls };
}

module.exports = { demoState, service };
