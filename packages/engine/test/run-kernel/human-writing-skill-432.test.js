// #432 acceptance tests (written before the code): one shared writing rule set for every text an agent writes for a
// person, `skills/human-writing`, with the banned patterns in English and pt-BR (each with a rewritten example) and
// #385's document rules folded in (no second copy in write-doc.yaml). The skills that write for people point to it,
// clarity-score carries the slop check for reviewers, every agent whose output a person reads reaches it (directly or
// through a skill's `uses:`), and the docs describe it.
// Read from the bundled skills, workflow YAML and docs, through the engine's workflow loader.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { loadWorkflow } = require('../../engine/workflow');

const ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const SKILLS = path.join(ROOT, 'skills');
const SKILL_FILE = path.join(SKILLS, 'human-writing', 'SKILL.md');

const skillText = () => {
  assert.ok(fs.existsSync(SKILL_FILE), 'skills/human-writing/SKILL.md exists');
  return fs.readFileSync(SKILL_FILE, 'utf8').replace(/\r\n/g, '\n');
};
const readSkill = (name) => {
  const file = path.join(SKILLS, name, 'SKILL.md');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : '';
};
const isSkill = (name) => fs.existsSync(path.join(SKILLS, name, 'SKILL.md'));

// A skill's `uses:` list from its frontmatter.
const usesOf = (name) => {
  const front = /^---\n([\s\S]*?)\n---/.exec(readSkill(name));
  const line = front && /^uses:\s*\[([^\]]*)\]/m.exec(front[1]);
  return line ? line[1].split(',').map((s) => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean) : [];
};

// An agent's skill names; a templated entry gives every bundled skill it can name (the platform taken as `gh`).
const agentSkills = (file, agent) => {
  const a = loadWorkflow(path.join(ROOT, ...file.split('/'))).agents?.[agent];
  assert.ok(a, `${file} has a ${agent} agent`);
  const out = [];
  for (const s of a.skills || []) {
    const raw = typeof s === 'string' ? s : s.name || s.id || '';
    if (!/[{%]/.test(raw)) { out.push(raw); continue; }
    const filled = raw.replace(/\{\{[^}]*git_platform[^}]*\}\}/g, 'gh');
    for (const tok of filled.match(/[a-z][a-z0-9-]*[a-z0-9]/g) || []) if (isSkill(tok)) out.push(tok);
  }
  return out;
};

// Every skill an agent reaches, following `uses:`.
const reach = (names) => {
  const seen = new Set();
  const stack = [...names];
  while (stack.length) {
    const n = stack.pop();
    if (seen.has(n)) continue;
    seen.add(n);
    stack.push(...usesOf(n));
  }
  return seen;
};

test('#432 the human-writing skill has its frontmatter (name, description, summary)', () => {
  const front = /^---\n([\s\S]*?)\n---/.exec(skillText());
  assert.ok(front, 'frontmatter');
  assert.match(front[1], /^name: human-writing$/m);
  assert.match(front[1], /^description: \S/m);
  assert.match(front[1], /^summary: \S/m);
});

test('#432 the skill states the writing rules (point first, lists, bold leads, no emoji, the reader\'s language)', () => {
  const text = skillText();
  assert.match(text, /(point|answer) first/i, 'the point first');
  assert.match(text, /one idea/i, 'one idea per paragraph');
  assert.match(text, /\blists?\b/i, 'lists for 3+ items');
  assert.match(text, /\bbold\b/i, 'bold leads');
  assert.match(text, /emoji/i, 'no emoji');
  assert.match(text, /hedg/i, 'no hedging');
  assert.match(text, /#420|content language/i, 'the repository\'s content language');
});

test('#432 the skill says the rules cut padding, never facts (numbers, paths, decisions, risks stay)', () => {
  const text = skillText();
  assert.match(text, /numbers?/i);
  assert.match(text, /paths?/i);
  assert.match(text, /decisions?/i);
  assert.match(text, /risks?/i);
});

test('#432 the skill lists the English banned patterns with a rewritten example', () => {
  const text = skillText();
  for (const p of ['Great question', 'I hope this helps', 'delve', 'robust', 'seamless']) {
    assert.ok(text.toLowerCase().includes(p.toLowerCase()), `banned pattern "${p}"`);
  }
  assert.match(text, /rewrit/i, 'each pattern has a rewritten example');
});

test('#432 the skill has a pt-BR banned-pattern section with the issue\'s examples', () => {
  const text = skillText();
  assert.match(text, /pt-BR/);
  for (const p of ['Ótima pergunta', 'Vale ressaltar que', 'É importante destacar', 'Espero ter ajudado', 'Certamente']) {
    assert.ok(text.includes(p), `pt-BR banned pattern "${p}"`);
  }
});

test('#432 #385\'s document rules live in the shared skill, not as a second copy in write-doc.yaml', () => {
  const wf = fs.readFileSync(path.join(ROOT, 'workflows', 'write-doc.yaml'), 'utf8');
  assert.doesNotMatch(wf, /Paragraphs of at most 3 short lines/, 'write-doc.yaml no longer holds its own copy of the rules');
});

for (const name of [
  'adr-writing', 'backlog-product-owner', 'clarity-score', 'code-review', 'commit-message', 'design-doc-writing',
  'issue-triage', 'issue-writing', 'pr-description', 'rfc-writing',
]) {
  test(`#432 skills/${name} points to the shared human-writing skill`, () => {
    const text = readSkill(name);
    assert.ok(text, `skills/${name}/SKILL.md exists`);
    assert.ok(text.includes('human-writing') || usesOf(name).includes('human-writing'), `skills/${name} references human-writing`);
  });
}

test('#432 clarity-score carries a slop check (the patterns and a score) reviewers can use', () => {
  const text = readSkill('clarity-score');
  assert.match(text, /slop/i);
  assert.match(text, /score/i);
});

for (const [file, agents] of [
  ['workflows/feature.yaml', ['ci_pusher', 'reviewer']],
  ['workflows/issue.yaml', ['issue_writer', 'issue_filer']],
  ['workflows/pr-review.yaml', ['reviewer']],
  ['workflows/retrospective.yaml', ['retro']],
  ['workflows/write-doc.yaml', ['writer', 'reviewer']],
]) {
  test(`#432 every agent of ${file} whose output a person reads loads human-writing`, () => {
    for (const agent of agents) {
      const skills = reach(agentSkills(file, agent));
      assert.ok(skills.has('human-writing'), `${file} ${agent}: ${[...skills].sort().join(', ')}`);
    }
  });
}

test('#432 the docs describe the writing rules (human-writing)', () => {
  const hits = [];
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(md|html)$/.test(e.name) && fs.readFileSync(p, 'utf8').includes('human-writing')) hits.push(p);
    }
  };
  for (const d of ['features', 'features-pt-BR', 'site']) walk(path.join(ROOT, 'docs', d));
  assert.ok(hits.length > 0, 'a page under docs/features, docs/features-pt-BR or docs/site mentions human-writing');
});
