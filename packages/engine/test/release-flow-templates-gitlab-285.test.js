// #285 (review): the GitLab release-flow templates commit and push their version bump with a project access token
// the owner adds (GITLAB_TOKEN, listed, never written), and rc-stable has a promotion job that ships the stable.
const test = require('node:test');
const assert = require('node:assert/strict');
const { templateFiles } = require('../domains/releases/release-flow-templates');

const gitlabCi = (flow) => templateFiles(flow, { platform: 'gl' });
const pipelineOf = (out) => out.files.find((f) => f.path === '.gitlab-ci.yml').text;

test('#285 a GitLab flow that versions commits and pushes the bump, with GITLAB_TOKEN listed as a secret', () => {
  for (const flow of ['per-merge', 'train', 'rc-stable']) {
    const out = gitlabCi(flow);
    const text = pipelineOf(out);
    assert.match(text, /git commit -m "chore\(release\)[^"]*\[skip ci\]"/, `${flow}: commits the bump without a new pipeline`);
    assert.match(text, /git push "https:\/\/oauth2:\$\{GITLAB_TOKEN\}@/, `${flow}: pushes with the token variable`);
    assert.deepEqual(out.secrets, ['NPM_TOKEN', 'GITLAB_TOKEN'], `${flow}: secrets`);
  }
});

test('#285 the GitLab milestone flow pushes nothing and needs only the npm token', () => {
  const out = gitlabCi('milestone');
  assert.doesNotMatch(pipelineOf(out), /git push/);
  assert.deepEqual(out.secrets, ['NPM_TOKEN']);
});

test('#285 the GitLab rc-stable flow publishes candidates on merge and promotes a stable when started with PROMOTE=true', () => {
  const text = pipelineOf(gitlabCi('rc-stable'));
  assert.match(text, /^release:\n/m);
  assert.match(text, /^promote:\n/m);
  const promote = text.slice(text.indexOf('promote:'));
  assert.match(promote, /\$PROMOTE == "true"/);
  assert.match(promote, /npx changeset pre exit/);
  assert.match(promote, /npx changeset publish\n/);
});

test('#285 the GitHub templates keep a single secret', () => {
  for (const flow of ['milestone', 'per-merge', 'train', 'rc-stable']) assert.deepEqual(templateFiles(flow).secrets, ['NPM_TOKEN']);
});
