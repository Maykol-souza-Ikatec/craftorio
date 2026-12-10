// #408 acceptance, written before the code: Workflows > Builder (fronts/build/views/workflows/workflows.js's
// bar, fronts/build/views/workflows/builder.js). Save is the Builder's primary button and Run a secondary one;
// Run stays disabled until the workflow has a name and every desk has its task, the reason written next to it
// ("Missing: name and step 1 task"). The Builder's own labels (categories, who approves, the agent's source,
// the folder access, the effort levels) follow the UI language; the values saved stay the same.
// Driven on the whole page parsed into the mini DOM (agent-chat-page-harness.js), as a person would: typing
// in the name and the desk's task (an `input` event), adding a desk or a gate with the bar's buttons.
//
// Seams: #wb-save, #wb-run, #wb-name, #wb-add-desk, #wb-add-gate, the panel's #wb-brief, #wb-source,
// #wb-access, #wb-effort, #wb-reviewer and the bar's #wb-category (all there today); new: the reason next to
// Run, [data-testid="wb-run-reason"] inside #wb (empty or hidden when Run can run).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { textOf } = require('@craftorio/ui-kit/test/mini-dom');
const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');

const catalog = (lang) => JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', '..', '..', 'packages', 'shared', 'i18n', `${lang}.json`), 'utf8'));

async function builderPage(lang = 'en', api = {}) {
  const page = await loadPage({ api: { listWorkflows: async () => [], listAgents: async () => [], listSkills: async () => [], ...api } });
  if (lang !== 'en') page.sandbox.I18n.setLanguage(lang);
  await settle();
  page.run('showWorkflowsTab(\'builder\'); showView(\'workflows\')');
  await settle();
  assert.equal(page.run('state.workflowsTab'), 'builder');
  return page;
}

const type = async (page, sel, text) => {
  const el = page.$(sel);
  assert.ok(el, `${sel} is on the Builder`);
  page.dom.type(el, text);
  await settle();
};
const click = async (page, sel) => {
  const el = page.$(sel);
  assert.ok(el, `${sel} is on the Builder`);
  el.click();
  await settle();
};
const classesOf = (page, sel) => String(page.$(sel)?.className || '').split(/\s+/).filter(Boolean);
const runDisabled = (page) => page.$('#wb-run')?.disabled === true;
const hiddenUp = (el) => { for (let cur = el; cur && cur.nodeType === 1; cur = cur.parentElement) if (cur.hidden || cur.classList.contains('hidden')) return true; return false; };
// the reason next to Run, as a reader sees it ('' when hidden); null when the Builder has none
const reason = (page) => {
  const el = page.$('#wb [data-testid="wb-run-reason"]');
  if (!el) return null;
  return hiddenUp(el) ? '' : textOf(el);
};
const labels = (page, sel) => [...page.document.querySelectorAll(`${sel} button`)].map((b) => textOf(b));
const values = (page, sel, attr) => [...page.document.querySelectorAll(`${sel} [${attr}]`)].map((b) => b.getAttribute(attr));

test('#408 Save is the Builder\'s primary button, Run a secondary one', async () => {
  const page = await builderPage();
  assert.ok(page.$('#wb-save') && page.$('#wb-run'), 'Save and Run on the Builder\'s bar');
  assert.equal(classesOf(page, '#wb-save').includes('primary'), true, 'Save is primary');
  assert.equal(classesOf(page, '#wb-run').includes('primary'), false, 'Run is not primary');
});

test('#408 a new workflow with no name and an empty task: Run is disabled, the reason names the name and step 1\'s task', async () => {
  const page = await builderPage();
  assert.equal(runDisabled(page), true, 'Run is disabled');
  const why = reason(page);
  assert.notEqual(why, null, 'a [data-testid="wb-run-reason"] next to Run');
  assert.match(why, /Missing/);
  assert.match(why, /\bname\b/i);
  assert.match(why, /step 1\b/i);
});

test('#408 with the name and every desk\'s task filled, Run is enabled and no reason is shown', async () => {
  const page = await builderPage();
  await type(page, '#wb-name', 'my-flow');
  await type(page, '#wb-panel #wb-brief', 'Read the task and plan it.');
  await click(page, '#wb-add-desk');
  await type(page, '#wb-panel #wb-brief', 'Write the code.');
  assert.equal(page.run('window.builderContext()').includes('unsaved'), true, 'the edits reached the Builder');
  const why = reason(page);
  assert.notEqual(why, null, 'a [data-testid="wb-run-reason"] next to Run');
  assert.equal(why, '', 'the reason is empty or hidden');
  assert.equal(runDisabled(page), false, 'Run is enabled');
});

test('#408 with the name filled but step 2\'s task empty, the reason names step 2, not the name', async () => {
  const page = await builderPage();
  await type(page, '#wb-name', 'my-flow');
  await type(page, '#wb-panel #wb-brief', 'Read the task and plan it.');
  await click(page, '#wb-add-desk');
  assert.equal(runDisabled(page), true, 'Run is disabled');
  const why = reason(page);
  assert.notEqual(why, null, 'a [data-testid="wb-run-reason"] next to Run');
  assert.match(why, /step 2\b/i);
  assert.doesNotMatch(why, /step 1\b/i);
  assert.doesNotMatch(why, /\bname\b/i);
});

test('#408 an approval gate needs no task: name and both desks\' tasks filled around a gate, Run is enabled', async () => {
  const page = await builderPage();
  await type(page, '#wb-name', 'my-flow');
  await type(page, '#wb-panel #wb-brief', 'Read the task and plan it.');
  await click(page, '#wb-add-gate');
  await click(page, '#wb-add-desk');
  assert.equal(runDisabled(page), true, 'the new desk has no task yet');
  await type(page, '#wb-panel #wb-brief', 'Write the code.');
  assert.equal(reason(page), '', 'no reason once every desk has its task');
  assert.equal(runDisabled(page), false, 'Run is enabled');
});

// a workflow the Builder cannot redraw ('fixed') or one bundled with the app ('readonly') is not checked:
// its steps come from its YAML, so Run stays as it was before #408
for (const mode of ['fixed', 'readonly']) {
  test(`#408 a workflow opened in '${mode}' mode keeps Run enabled, with no reason`, async () => {
    const page = await builderPage();
    const spec = { name: '', description: '', category: 'build', steps: [{ id: 'plan', kind: 'agent', brief: '', context: true, access: 'read', agent: { source: 'custom', agentId: null, name: 'planner', appearance: null, provider: 'claude', model: 'claude-opus-5-5', effort: 'default', system_prompt: '', skills: [] } }] };
    await page.run(`window.openSpecInBuilder({ spec: ${JSON.stringify(spec)}, mode: '${mode}' })`);
    await settle();
    assert.equal(page.run('window.builderContext()').includes(`mode ${mode}`), true, `the Builder is in ${mode} mode`);
    assert.equal(runDisabled(page), false, 'Run is enabled');
    assert.equal(reason(page), '', 'no reason shown');
  });
}

test('#408 in pt-BR the Builder\'s labels and effort levels are translated, their values unchanged', async () => {
  const page = await builderPage('pt-BR');
  const categories = [...page.document.querySelectorAll('#wb-category option')];
  assert.deepEqual(categories.map((o) => o.getAttribute('value')), ['plan', 'build', 'monitor']);
  const categoryLabels = categories.map((o) => textOf(o));
  for (const en of ['Plan & Design', 'Code & Build', 'Monitor & Improve']) assert.equal(categoryLabels.includes(en), false, `category "${en}" translated`);

  const sources = labels(page, '#wb-panel #wb-source');
  assert.equal(sources.includes('Importar agente'), true, `agent sources: ${sources.join(' / ')}`);
  for (const en of ['Custom', 'Import an agent', 'Random agent']) assert.equal(sources.includes(en), false, `source "${en}" translated`);
  assert.deepEqual(values(page, '#wb-panel #wb-source', 'data-src'), ['custom', 'agent', 'random']);

  const access = labels(page, '#wb-panel #wb-access');
  assert.deepEqual(access, ['Somente leitura', 'Pode editar arquivos e rodar comandos']);
  assert.deepEqual(values(page, '#wb-panel #wb-access', 'data-access'), ['read', 'edit']);

  assert.deepEqual(labels(page, '#wb-panel #wb-effort'), ['Padrão', 'Baixo', 'Médio', 'Alto', 'Muito alto']);
  assert.deepEqual(values(page, '#wb-panel #wb-effort', 'data-effort'), ['default', 'low', 'medium', 'high', 'xhigh']);

  await click(page, '#wb-add-gate');
  const reviewers = labels(page, '#wb-panel #wb-reviewer');
  assert.equal(reviewers.length, 2, 'who approves: two choices');
  for (const en of ['A person', 'An AI agent']) assert.equal(reviewers.includes(en), false, `reviewer "${en}" translated`);
  assert.deepEqual(values(page, '#wb-panel #wb-reviewer', 'data-reviewer'), ['human', 'ai']);

  const shown = textOf(page.$('#wb'));
  for (const en of ['Read-only', 'Import an agent', 'A person', 'An AI agent', 'Plan & Design', 'Can edit files and run commands']) {
    assert.equal(shown.includes(en), false, `"${en}" is not on the pt-BR Builder`);
  }
});

test('#408 en.json and pt-BR.json hold the Builder\'s access and source labels under builder.*', () => {
  const en = catalog('en');
  const pt = catalog('pt-BR');
  const pairs = [['Read-only', 'Somente leitura'], ['Can edit files and run commands', 'Pode editar arquivos e rodar comandos'], ['Import an agent', 'Importar agente']];
  for (const [enText, ptText] of pairs) {
    const keys = Object.keys(en).filter((k) => k.startsWith('builder.') && en[k] === enText && pt[k] === ptText);
    assert.notDeepEqual(keys, [], `a builder.* key: en "${enText}" / pt-BR "${ptText}"`);
  }
});

// guards today's behaviour: the labels change, the values the Builder saves do not
test('#408 in pt-BR the Builder saves the raw effort, access and category values', async () => {
  const saved = [];
  const page = await builderPage('pt-BR', {
    saveBuilderWorkflow: async (file, spec) => { saved.push(JSON.parse(JSON.stringify(spec))); return { file: 'my-flow.yaml' }; },
  });
  await type(page, '#wb-name', 'my-flow');
  await type(page, '#wb-panel #wb-brief', 'Read the task and plan it.');
  await click(page, '#wb-panel #wb-effort [data-effort="xhigh"]');
  await click(page, '#wb-panel #wb-access [data-access="edit"]');
  await click(page, '#wb-save');
  assert.equal(saved.length, 1, 'Save sent the workflow');
  const [spec] = saved;
  assert.equal(spec.category, 'build');
  assert.equal(spec.steps[0].access, 'edit');
  assert.equal(spec.steps[0].agent.effort, 'xhigh');
  assert.equal(spec.steps[0].agent.source, 'custom');
});
