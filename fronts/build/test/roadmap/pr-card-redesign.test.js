// The PR card after its redesign (2026-11-28, the owner's Claude Design proposal B): the Result line as a band in the
// state's colour (PrCard.verdict), the other lines as tiles, "Open on GitHub / GitLab" in the buttons' row, Close
// apart at its end, "Merging…" on the button while the merge runs in the card itself; the same card on the Roadmap,
// the run and the PRs screen. packages/shared/pr-card.js directly, and the Roadmap's card through backlog-roadmap.js
// (test/roadmap-status-helpers.js, as renderer-roadmap-pr-merge-810.test.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const I18n = require('@craftorio/shared/i18n');
const PrCard = require('@craftorio/shared/pr-card');
const H = require('../roadmap-status-helpers');

test.afterEach(() => I18n.setLanguage('en'));

const GH = 'https://github.com/o/r/pull/7';
const GL = 'https://gitlab.com/o/r/-/merge_requests/9';
const pr = (extra = {}) => ({
  number: 7, url: GH, state: 'open', ci: { status: 'passed', failed: [] }, review: { status: 'none', by: [] },
  conflicts: { status: 'none' }, comments: { unanswered: 0 }, result: { ready: true, blockers: [] }, ...extra,
});
const tone = (p, o) => PrCard.verdict(p, o).tone;

test('verdict: ready is green, a failed CI or a conflict red, asked changes and missing approvals amber, a running CI blue', () => {
  const notReady = { result: { ready: false, blockers: ['x'] } };
  assert.deepEqual([
    tone(pr()),
    tone(pr({ ...notReady, ci: { status: 'failed', failed: ['lint'] } })),
    tone(pr({ ...notReady, conflicts: { status: 'base' } })),
    tone(pr({ ...notReady, review: { status: 'changes_requested', by: ['ana'] } })),
    tone(pr({ ...notReady, review: { status: 'required', by: [] } })),
    tone(pr({ ...notReady, ci: { status: 'running' } })),
  ], ['ok', 'bad', 'bad', 'warn', 'warn', 'wait']);
});

test('verdict: merged and closed end the card, a fork waits for the maintainers, a fix in progress says its round', () => {
  const fixing = PrCard.verdict(pr({ result: { ready: false, blockers: ['x'] }, ci: { status: 'failed' } }), { fixes: [{ round: 2, status: 'requested' }] });
  assert.deepEqual(
    [PrCard.verdict(pr(), { state: 'merged' }).ended, PrCard.verdict(pr(), { state: 'closed' }).ended, tone(pr(), { fork: true }), fixing.tone, /2/.test(fixing.sub)],
    [true, true, 'idle', 'wait', true],
  );
});

test('bodyHtml: the band first (the Result line\'s test id, what blocks the merge in it), then a tile per other line', () => {
  const p = pr({ result: { ready: false, blockers: ['CI failed (lint)'] }, ci: { status: 'failed', failed: ['lint'] } });
  const html = PrCard.bodyHtml(PrCard.lines(p), PrCard.verdict(p), { testid: (k) => `pr-monitor-${k}`, blocked: 'CI failed', url: GH });
  const order = [...html.matchAll(/data-line="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(order, ['result', 'ci', 'review', 'conflicts', 'comments']);
  assert.match(html, /class="pr-verdict tone-bad"[^>]*data-testid="pr-monitor-result"/);
  assert.match(html, /data-testid="pr-merge-blocked">CI failed</);
  assert.match(html, /class="pr-tile tone-bad" data-testid="pr-monitor-ci"/);
});

test('bodyHtml: a merged PR is the band alone, with the link to open it', () => {
  const html = PrCard.bodyHtml(PrCard.lines(pr()), PrCard.verdict(pr(), { state: 'merged' }), { url: GH });
  assert.deepEqual([html.includes('pr-tile'), /data-testid="pr-open-link"[^>]*href="https:\/\/github\.com/.test(html)], [false, true]);
});

test('the row: Merge, then Open on GitHub, Close last and apart; on GitLab "Open on GitLab" and "Close MR"', () => {
  const list = PrCard.buttons({ merge: true, close: true, blockers: [], ignores: [] }, {});
  const gh = PrCard.rowHtml(list, GH, (b) => ` data-pr-action="${b.id}"`);
  const ids = [...gh.matchAll(/data-testid="([\w-]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, ['pr-merge', 'pr-open-link', 'pr-close']);
  assert.match(gh, />Open on GitHub</);
  assert.match(gh, /pr-actions-gap/);
  const gl = PrCard.rowHtml(list, GL, () => '');
  assert.deepEqual([/>Open on GitLab</.test(gl), />Close MR</.test(gl)], [true, true]);
});

test('pt-BR: the band, the link and the buttons read in Portuguese', () => {
  I18n.setLanguage('pt-BR');
  const list = PrCard.buttons({ merge: true, close: true, blockers: [], ignores: [] }, {});
  const row = PrCard.rowHtml(list, GH, () => '');
  const band = PrCard.bodyHtml(PrCard.lines(pr()), PrCard.verdict(pr()), { url: GH });
  assert.deepEqual([/>Fazer merge</.test(row), />Abrir no GitHub</.test(row), />Fechar PR</.test(row), /Pronto para o merge/.test(band)], [true, true, true, true]);
});

test('setMerging: the merge button says "Merging…" and the row waits, then all comes back', () => {
  const el = (action) => {
    const cls = new Set();
    return { dataset: action ? { prAction: action } : {}, disabled: false, innerHTML: 'Merge', textContent: 'Merge', classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), has: (c) => cls.has(c) }, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; } };
  };
  const close = el('close');
  const merge = el('merge');
  merge.closest = () => ({ querySelectorAll: () => [merge, close] });
  const done = PrCard.setMerging(merge);
  assert.deepEqual([merge.textContent, merge.disabled, close.disabled, merge.attrs['aria-busy']], ['Merging…', true, true, 'true']);
  done();
  assert.deepEqual([merge.innerHTML, merge.disabled, close.disabled, merge.attrs['aria-busy']], ['Merge', false, false, undefined]);
});

test('Roadmap: the card\'s Merge sits in the card, inside nothing that opens the run', () => {
  const { R } = H.loadRoadmap({ runTitle: () => 'w' });
  const p = pr({ checkedAt: H.iso(H.NOW), mergeOptions: { merge: true, close: true, blockers: [], ignores: [] } });
  const item = H.item('a', 'waiting_merge', 1, 'Login', { runId: 'run-1', runs: ['run-1'], origin: H.iso(H.NOW), error: null, pr: p, run: H.run({ status: 'running', startedAt: H.iso(H.NOW) }) });
  const html = R.html(H.roadmapOf([{ id: 's', name: '', note: '', items: [item] }]), () => {}, { showAll: true, since: 'total' });
  const at = html.indexOf('data-testid="pr-merge"');
  assert.equal(at > 0, true, 'the card has Merge');
  const open = [];
  for (const m of html.slice(0, at).matchAll(/<(\/?)([a-z0-9-]+)([^>]*)>/gi)) {
    if (/^(br|img|input|path|meta|hr)$/i.test(m[2]) || m[3].endsWith('/')) continue;
    if (m[1]) open.pop(); else open.push(m[3]);
  }
  assert.deepEqual(open.filter((a) => /data-rm-chip|data-rm-open|data-rm-release-run/.test(a)), []);
  assert.match(html, /data-testid="pr-open-link"/);
});
