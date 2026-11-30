// #190 (acceptance tests): an `array`/`object` workflow output whose `value` is a single
// `{{ steps.… }}` expression without `| to_json` renders an object as text ("[object Object]").
// The workflow check (loadWorkflow, run by workflows:accept and the Workflows screen) reports it
// when the workflow loads, either as a load error or as one of the workflow's warnings, naming the
// output and `to_json`; every bundled workflow passes it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const yaml = require('js-yaml');
const { loadWorkflow } = require('../../engine/workflow');

const root = path.join(__dirname, '..', '..', '..', '..');

function fixture(t, outputs) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'output-to-json-190-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'wf.yaml');
  fs.writeFileSync(file, yaml.dump({
    apiVersion: 'craftorio/v1',
    kind: 'Workflow',
    metadata: { name: 'output-to-json' },
    providers: { claude: { type: 'claude-code', command: 'claude', args: ['-p'] } },
    agents: { mapper: { provider: 'claude', model: 'm' } },
    steps: [{
      id: 'list',
      agent: 'mapper',
      prompt: 'List the items.',
      output_schema: {
        type: 'object',
        required: ['items', 'title'],
        properties: {
          items: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' } } } },
          title: { type: 'string' },
        },
      },
    }],
    outputs,
  }));
  return file;
}

// The check's report for a workflow file: the load error's message, or its warnings joined
// (a string, never the workflow object, so a failing assertion stays small).
function report(file) {
  try {
    const wf = loadWorkflow(file);
    return (wf.warnings || []).join('\n');
  } catch (e) {
    return String(e.message);
  }
}

test('#190 an array output that is a single steps expression without to_json is reported at load, naming the output and to_json', (t) => {
  const file = fixture(t, { components: { type: 'array', value: '{{ steps.list.output.items }}' } });
  const text = report(file);
  assert.match(text, /components/);
  assert.match(text, /to_json/);
});

test('#190 an object output that is a single steps expression without to_json is reported at load', (t) => {
  const file = fixture(t, { first: { type: 'object', value: '{{ steps.list.output.items[0] }}' } });
  const text = report(file);
  assert.match(text, /first/);
  assert.match(text, /to_json/);
});

test('#190 an array output piped through to_json loads without a to_json report', (t) => {
  const file = fixture(t, { components: { type: 'array', value: '{{ steps.list.output.items | to_json }}' } });
  const wf = loadWorkflow(file);
  assert.equal((wf.warnings || []).some((w) => /to_json/.test(w)), false);
});

test('#190 a string output that is a single steps expression is not reported', (t) => {
  const file = fixture(t, { title: { type: 'string', value: '{{ steps.list.output.title }}' } });
  const wf = loadWorkflow(file);
  assert.equal((wf.warnings || []).some((w) => /to_json/.test(w)), false);
});

test('#190 an array output with another filter and no to_json is not flagged at load (the run reports it)', (t) => {
  const file = fixture(t, { components: { type: 'array', value: '{{ steps.list.output.items | default([]) }}' } });
  const wf = loadWorkflow(file);
  assert.equal((wf.warnings || []).some((w) => /to_json/.test(w)), false);
});

test('#190 every bundled workflow passes the to_json output check (ui-kit-map included)', () => {
  const dir = path.join(root, 'workflows');
  const files = fs.readdirSync(dir).filter((f) => /\.ya?ml$/.test(f));
  assert.ok(files.includes('ui-kit-map.yaml'));
  const flagged = files.filter((f) => /to_json/.test(report(path.join(dir, f))));
  assert.deepEqual(flagged, []);
});

test('#190 ui-kit-map pipes its components output through to_json', () => {
  const doc = yaml.load(fs.readFileSync(path.join(root, 'workflows', 'ui-kit-map.yaml'), 'utf8'));
  assert.equal(doc.outputs.components.type, 'array');
  assert.match(doc.outputs.components.value, /^\{\{\s*steps\.components\.output\.components\s*\|\s*to_json\s*\}\}$/);
});
