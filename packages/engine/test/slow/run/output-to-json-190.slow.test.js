// #190 (acceptance tests): a mock ui-kit-map run ends with its `components` output filled (an
// array of component objects) and no output warning; an `array` output whose template renders an
// object as text ("[object Object]") is logged as "Output <name> rendered an object as text: add
// `| to_json`", not as a JSON parse error.
require('../../../domains/run').useRunComposition(); // #499: these tests start runs, so they hand the run its composition
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WorkflowRun } = require('../../../engine/workflow');

process.env.CRAFTORIO_MOCK_DELAY_SCALE = '0.02';
const { root, tempWorkflow } = require('../../engine-helpers');

async function mockRun(file, inputs) {
  const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'runs-190-'));
  try {
    const run = new WorkflowRun({ file, inputs, mock: true, runsDir });
    const events = [];
    run.on('event', (ev) => events.push(ev));
    await run.start();
    return { events, finished: events.find((e) => e.type === 'workflow.finished') };
  } finally {
    fs.rmSync(runsDir, { recursive: true, force: true });
  }
}

const outputWarnings = (events) => events
  .filter((e) => e.type === 'log' && e.level === 'warn' && /^Output /.test(String(e.message)))
  .map((e) => String(e.message));

test('#190 a mock ui-kit-map run ends with its components output filled and no output warning', { timeout: 60000 }, async (t) => {
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-project-190-'));
  t.after(() => fs.rmSync(project, { recursive: true, force: true }));
  const mockupDir = path.join(project, 'mockup');
  fs.mkdirSync(path.join(mockupDir, 'kit'), { recursive: true });
  const { events, finished } = await mockRun(path.join(root, 'workflows', 'ui-kit-map.yaml'), {
    project_path: project, project_id: 'p190', mockup_dir: mockupDir,
  });
  assert.equal(finished.status, 'success', finished.error);
  assert.deepEqual(outputWarnings(events), []);
  const components = finished.outputs.components;
  assert.equal(Array.isArray(components), true);
  assert.ok(components.length >= 1, 'components has at least one entry');
  assert.equal(components.every((c) => c !== null && typeof c === 'object' && !Array.isArray(c)), true);
  assert.equal(typeof components[0].name, 'string');
});

test('#190 an array output that renders an object as text is logged with its name and the to_json hint, not as a JSON parse error', { timeout: 60000 }, async (t) => {
  // The value is not a single `{{ steps.… }}` expression, so the load check lets it through and the
  // run's output step meets "[object Object]".
  const { file } = tempWorkflow(t, [
    'apiVersion: craftorio/v1',
    'kind: Workflow',
    'metadata: { name: output-object-text }',
    'providers:',
    '  claude: { type: claude-code, command: claude, args: ["-p"] }',
    'agents:',
    '  mapper: { provider: claude, model: m }',
    'steps:',
    '  - id: list',
    '    agent: mapper',
    '    prompt: List the items.',
    '    output_schema:',
    '      type: object',
    '      required: [items]',
    '      properties:',
    '        items:',
    '          type: array',
    '          items: { type: object, properties: { name: { type: string } } }',
    'outputs:',
    '  items:',
    '    type: array',
    '    value: "{% if true %}{{ steps.list.output.items }}{% endif %}"',
    '',
  ].join('\n'));
  const { events, finished } = await mockRun(file, {});
  assert.equal(finished.status, 'success', finished.error);
  assert.equal(finished.outputs.items, null);
  const warnings = outputWarnings(events);
  assert.equal(warnings.length, 1, warnings.join('\n'));
  assert.match(warnings[0], /^Output items rendered an object as text: add `\| to_json`/);
  assert.doesNotMatch(warnings[0], /not valid JSON|Unexpected token/);
});
