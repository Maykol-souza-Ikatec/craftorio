// #390 (#403 #404 #405), the developer's unit tests of the pure pieces: the New issue drawer's markup and inputs
// (backlog-new-issue.js), the Epics help line and the tab counts (backlog-epics.js), the Roadmap's Done count
// (packages/shared/roadmap-summary.js stats) and the Product Owner proposal panel's label (backlog-roadmap-proposal.js).
// Strings only, English catalog (the i18n default in node).
const test = require('node:test');
const assert = require('node:assert/strict');
const NewIssue = require('../views/backlog/backlog-new-issue');
const Epics = require('../views/backlog/backlog-epics');
const Proposal = require('../views/backlog/backlog-roadmap-proposal');
const { stats } = require('@craftorio/shared/roadmap-summary');

test('#403 inputsFor: the issue workflow inputs, the text trimmed, git_platform only with a repository', () => {
  assert.deepEqual(NewIssue.inputsFor({ text: '  Fix the crash  ', type: 'fix', breaking: true, platform: 'gh' }), { request: 'Fix the crash', issue_type: 'fix', breaking: true, git_platform: 'gh' });
  assert.deepEqual(NewIssue.inputsFor({ text: 'An idea' }), { request: 'An idea', issue_type: '', breaking: false });
});

test('#403 markup: a dialog titled "New issue", a labelled field, three type radios (Other checked) and one primary button', () => {
  const html = NewIssue.markup({ projectName: 'demo-app' });
  assert.match(html, /role="dialog"/);
  assert.match(html, /aria-labelledby="ni-title"/);
  assert.match(html, /<h2 id="ni-title"[^>]*>New issue<\/h2>/);
  assert.match(html, /<label for="ni-text">What needs to be done\?<\/label>/);
  assert.match(html, /in demo-app · local backlog/);
  const radios = html.match(/type="radio"[^>]*>/g);
  assert.equal(radios.length, 3);
  assert.deepEqual(radios.map((r) => r.match(/value="([^"]*)"/)[1]), ['feat', 'fix', '']);
  assert.match(radios[2], /checked/);
  assert.equal(html.match(/class="btn primary"/g).length, 1);
  assert.match(html, /class="btn primary"[^>]*data-testid="new-issue-create">Create issue</);
  assert.match(html, /data-testid="new-issue-create-another">Create and write another</);
  assert.match(html, /<details class="bl-ni-how"/);
  assert.doesNotMatch(html, /<details[^>]* open/);
});

test('#403 markup: a project with a repository says its platform backlog', () => {
  assert.match(NewIssue.markup({ projectName: 'shop', platformLabel: 'GitHub' }), /in shop · GitHub backlog/);
});

test('#404 epicHelp: a local backlog names no platform; a repository keeps its platform help', () => {
  const github = { epicHelp: 'GitHub: an issue labelled epic' };
  const local = Epics.epicHelp({ local: true, platform: github });
  assert.doesNotMatch(local, /GitHub|GitLab/);
  assert.ok(local.length > 0);
  assert.equal(Epics.epicHelp({ local: false, platform: github }), github.epicHelp);
  assert.equal(Epics.epicHelp({ local: false, platform: null }), local);
});

test('#404 tabLabel: the name with its count, the name alone before the backlog is read', () => {
  assert.equal(Epics.tabLabel('Epics', []), 'Epics · 0');
  assert.equal(Epics.tabLabel('Issues', [1, 2, 3, 4]), 'Issues · 4');
  assert.equal(Epics.tabLabel('Epics', undefined), 'Epics');
});

test('#405 stats: done counts the done items and the stages holding one', () => {
  const it = (status) => ({ id: status + Math.random(), workflow: 'issue.yaml', status });
  const s = stats({ stages: [{ id: 'a', items: [it('done'), it('done')] }, { id: 'b', items: [it('planned')] }, { id: 'c', items: [] }] });
  assert.deepEqual(s.done, { items: 2, stages: 1 });
  assert.deepEqual(stats({ stages: [] }).done, { items: 0, stages: 0 });
});

test('#405 proposal panel: closed by default; open, the field has a visible label (AccessLint form-label)', () => {
  assert.equal(Proposal.panelHtml(), '');
  assert.match(Proposal.buttonHtml(), /data-testid="roadmap-ask-po"[^>]*>Ask the Product Owner for a proposal</);
  Proposal.toggle();
  try {
    const html = Proposal.panelHtml();
    assert.match(html, /<label id="rm-proposal-label" for="rm-proposal"/);
    assert.match(html, /<textarea id="rm-proposal"/);
    assert.match(Proposal.buttonHtml(), /aria-expanded="true"/);
  } finally { Proposal.close(); }
  assert.equal(Proposal.isOpen(), false);
});
