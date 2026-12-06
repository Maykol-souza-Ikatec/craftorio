// @ts-check
// Release-flow templates (#285): the pipeline files workflows/ci.yaml's `template` input applies, one per release
// flow Craftorio knows (the release workflow's variants, release-overview.js FLOW_OF), and the release flow switch
// of the Releases screen ("Change to release candidates"). Pure but for applyReleaseFlowTemplate, which writes
// into the repository folder it is given.
//   RELEASE_FLOWS                     milestone | per-merge | train | rc-stable
//   templateFiles(flow, { platform, base, manifest, changeset })  → { files: [{ path, text }], secrets }: the
//                                     platform's pipeline (.github/workflows/release.yml, or .gitlab-ci.yml on
//                                     GitLab), .changeset/config.json and .craftorio/project.yaml (release_flow:
//                                     <flow>, merged into the given manifest / changeset config text)
//   templateText(flow, platform)      the files and secrets as a prompt section ('' without a flow): ci.yaml's
//                                     change step writes them (the agent never runs code from the app folder)
//   applyReleaseFlowTemplate(repoDir, flow, { platform = 'github', base = 'main' })  → { files, secrets }: writes
//                                     them; an unknown flow throws before anything is written
//   releaseFlowSwitchRun(project, flow, { base = 'main' })  → the ctx.startWorkflowRun request of the switch
//   projectAfterFlowSwitch(project, flow)  → a copy of the project whose release entry has `variant: flow`
// Secrets: a file only refers to one (`${{ secrets.NAME }}` on GitHub, a masked `$NAME` CI/CD variable on
// GitLab); its name goes in `secrets` for the owner to add on the platform, never a value.

const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');
const { DEFAULT_PLATFORM, platformOrDefault } = require('@craftorio/shared/platforms');
const { FLOW_OF } = require('./release-overview');

const RELEASE_FLOWS = Object.freeze(Object.keys(FLOW_OF));
const NPM_SECRET = 'NPM_TOKEN';
const ref = (name) => '${{ secrets.' + name + ' }}';

/** @param {string} flow */
function checkFlow(flow) {
  if (!RELEASE_FLOWS.includes(flow)) throw new Error(`unknown release flow "${flow}" (one of ${RELEASE_FLOWS.join(', ')})`);
}

// The common head of every GitHub job: checkout with tags, Node with the npm registry, the install
const GH_SETUP = [
  '    runs-on: ubuntu-latest',
  '    permissions:',
  '      contents: write',
  '      id-token: write',
  '    steps:',
  '      - uses: actions/checkout@v4',
  '        with:',
  '          fetch-depth: 0',
  '      - uses: actions/setup-node@v4',
  '        with:',
  '          node-version: 22',
  '          registry-url: https://registry.npmjs.org',
  '      - run: npm ci',
];
const GH_ENV = [
  '        env:',
  '          GITHUB_TOKEN: ${{ github.token }}',
  `          NODE_AUTH_TOKEN: ${ref(NPM_SECRET)}`,
];

// The trigger and the publishing steps of each flow (who tags, when, what is published)
const GH_FLOWS = {
  // the owner tags vX.Y.Z when a milestone closes; the tag publishes that version
  milestone: {
    on: ['on:', '  push:', '    tags:', "      - 'v*.*.*'"],
    steps: [
      '      - name: Publish the tagged version',
      '        run: npm publish',
      ...GH_ENV,
    ],
  },
  // every merge to the base versions the pending changesets, tags and publishes them
  'per-merge': {
    on: (base) => ['on:', '  push:', `    branches: [${base}]`],
    steps: [
      '      - name: Version, tag and publish every merge',
      '        run: |',
      '          npx changeset version',
      '          git config user.name "github-actions[bot]"',
      '          git config user.email "github-actions[bot]@users.noreply.github.com"',
      '          git commit -am "chore(release): version packages" || echo "nothing to version"',
      '          npx changeset publish',
      '          git push --follow-tags',
      ...GH_ENV,
    ],
  },
  // a scheduled train (Monday 06:00 UTC) ships what merged since the last one; the owner may start it by hand
  train: {
    on: ['on:', '  schedule:', "    - cron: '0 6 * * 1'", '  workflow_dispatch:'],
    steps: [
      '      - name: Ship the train',
      '        run: |',
      '          npx changeset version',
      '          git config user.name "github-actions[bot]"',
      '          git config user.email "github-actions[bot]@users.noreply.github.com"',
      '          git commit -am "chore(release): release train" || { echo "nothing to ship"; exit 0; }',
      '          npx changeset publish',
      '          git push --follow-tags',
      ...GH_ENV,
    ],
  },
  // every merge to the base publishes a release candidate vX.Y.Z-rc.N (npm tag next); the owner promotes a stable
  // by starting the workflow by hand (promote: true)
  'rc-stable': {
    on: (base) => [
      'on:', '  push:', `    branches: [${base}]`, '  workflow_dispatch:', '    inputs:', '      promote:',
      "        description: 'Promote the latest release candidate to stable'", '        type: boolean', '        default: false',
    ],
    steps: [
      '      - name: Publish a release candidate (vX.Y.Z-rc.N)',
      '        if: ${{ !inputs.promote }}',
      '        run: |',
      '          git config user.name "github-actions[bot]"',
      '          git config user.email "github-actions[bot]@users.noreply.github.com"',
      '          [ -f .changeset/pre.json ] || npx changeset pre enter rc',
      '          npx changeset version',
      '          git add -A && git commit -m "chore(release): release candidate" || { echo "nothing to release"; exit 0; }',
      '          npx changeset publish --tag next',
      '          git push --follow-tags',
      ...GH_ENV,
      '      - name: Promote the release candidate to stable',
      '        if: ${{ inputs.promote }}',
      '        run: |',
      '          git config user.name "github-actions[bot]"',
      '          git config user.email "github-actions[bot]@users.noreply.github.com"',
      '          npx changeset pre exit',
      '          npx changeset version',
      '          git add -A && git commit -m "chore(release): stable release"',
      '          npx changeset publish',
      '          git push --follow-tags',
      ...GH_ENV,
    ],
  },
};

// GitLab: the job token cannot push, so a flow that commits its version bump pushes with a project access token
// (write_repository) the owner adds as a masked CI/CD variable; `[skip ci]` keeps the bump from starting a pipeline
const GL_PUSH_SECRET = 'GITLAB_TOKEN';
const GL_COMMIT = (message, onNothing) => [
  '    - git config user.name "gitlab-ci"',
  '    - git config user.email "gitlab-ci@noreply.gitlab.com"',
  // single-quoted: the commit message's `: ` would make an unquoted scalar a YAML map
  `    - 'git add -A && git commit -m "${message} [skip ci]" || { ${onNothing}; }'`,
];
const GL_PUSH = '    - git push "https://oauth2:${' + GL_PUSH_SECRET + '}@${CI_SERVER_HOST}/${CI_PROJECT_PATH}.git" HEAD:${CI_COMMIT_REF_NAME} --follow-tags';
const GL_FLOWS = {
  milestone: { jobs: [{ name: 'release', rules: ['    - if: $CI_COMMIT_TAG =~ /^v\\d+\\.\\d+\\.\\d+$/'], script: ['    - npm publish'] }] },
  'per-merge': {
    push: true,
    jobs: [{
      name: 'release',
      rules: ['    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH'],
      script: ['    - npx changeset version', ...GL_COMMIT('chore(release): version packages', 'echo "nothing to version"; exit 0'), '    - npx changeset publish', GL_PUSH],
    }],
  },
  train: {
    push: true,
    jobs: [{
      name: 'release',
      rules: ['    - if: $CI_PIPELINE_SOURCE == "schedule"', '    - if: $CI_PIPELINE_SOURCE == "web"'],
      script: ['    - npx changeset version', ...GL_COMMIT('chore(release): release train', 'echo "nothing to ship"; exit 0'), '    - npx changeset publish', GL_PUSH],
    }],
  },
  // a merge to the default branch publishes a candidate; a pipeline started by hand with PROMOTE=true ships the stable
  'rc-stable': {
    push: true,
    jobs: [
      {
        name: 'release',
        rules: ['    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH && $PROMOTE != "true"'],
        script: [
          '    - "[ -f .changeset/pre.json ] || npx changeset pre enter rc"', '    - npx changeset version',
          ...GL_COMMIT('chore(release): release candidate', 'echo "nothing to release"; exit 0'), '    - npx changeset publish --tag next', GL_PUSH,
        ],
      },
      {
        name: 'promote',
        rules: ['    - if: $CI_COMMIT_BRANCH == $CI_DEFAULT_BRANCH && $CI_PIPELINE_SOURCE == "web" && $PROMOTE == "true"'],
        script: [
          '    - npx changeset pre exit', '    - npx changeset version',
          ...GL_COMMIT('chore(release): stable release', 'echo "nothing to promote"; exit 1'), '    - npx changeset publish', GL_PUSH,
        ],
      },
    ],
  },
};

// the platform's pipeline file comes from its adapter (#351): GitLab CI's one file, else GitHub Actions
const GITLAB_CI = '.gitlab-ci.yml';
const pipelinePath = (platform) => platformOrDefault(platform).releasePipeline;
const isGitlab = (platform) => pipelinePath(platform) === GITLAB_CI;
/** The secrets a flow's pipeline needs on the platform. */
const secretsOf = (flow, platform) => (isGitlab(platform) && GL_FLOWS[flow].push ? [NPM_SECRET, GL_PUSH_SECRET] : [NPM_SECRET]);

/** The platform's pipeline file of a flow. */
function pipelineFile(flow, platform, base) {
  if (isGitlab(platform)) {
    const f = GL_FLOWS[flow];
    const secrets = secretsOf(flow, platform).join(' and ');
    const jobs = f.jobs.flatMap((job) => [
      `${job.name}:`,
      '  image: node:22',
      '  rules:', ...job.rules,
      '  script:',
      '    - npm ci',
      '    - echo "//registry.npmjs.org/:_authToken=${' + NPM_SECRET + '}" > .npmrc',
      ...job.script,
      '',
    ]);
    const text = [`# Release flow: ${flow} (Craftorio #285). Add ${secrets} as masked CI/CD variables; never commit their values.`, ...jobs].join('\n');
    return { path: pipelinePath(platform), text };
  }
  const f = GH_FLOWS[flow];
  const on = typeof f.on === 'function' ? f.on(base) : f.on;
  const text = [`# Release flow: ${flow} (Craftorio #285)`, 'name: Release', '', ...on, '', 'jobs:', '  release:', ...GH_SETUP, ...f.steps, ''].join('\n');
  return { path: pipelinePath(platform), text };
}

/** Merges `release_flow: <flow>` into a manifest's text (its other keys kept). */
function manifestText(flow, current) {
  let doc = {};
  try { doc = current ? yaml.load(current) : {}; } catch { doc = {}; }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) doc = {};
  return yaml.dump({ ...doc, release_flow: flow }, { lineWidth: 120 });
}

/** The changesets config, an existing one's keys kept. */
function changesetText(base, current) {
  let doc = {};
  try { doc = current ? JSON.parse(current) : {}; } catch { doc = {}; }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) doc = {};
  const defaults = {
    $schema: 'https://unpkg.com/@changesets/config@3.0.0/schema.json',
    changelog: '@changesets/cli/changelog',
    commit: false,
    access: 'public',
    baseBranch: base,
    updateInternalDependencies: 'patch',
    ignore: [],
  };
  return `${JSON.stringify({ ...defaults, ...doc }, null, 2)}\n`;
}

/**
 * The files of a flow's template and the secrets its pipeline needs.
 * @param {string} flow
 * @param {{ platform?: string, base?: string, manifest?: string, changeset?: string }} [opts]
 */
function templateFiles(flow, { platform = DEFAULT_PLATFORM, base = 'main', manifest = '', changeset = '' } = {}) {
  checkFlow(flow);
  return {
    files: [
      pipelineFile(flow, platform, base),
      { path: '.changeset/config.json', text: changesetText(base, changeset) },
      { path: '.craftorio/project.yaml', text: manifestText(flow, manifest) },
    ],
    secrets: secretsOf(flow, platform),
  };
}

/** The template as a prompt section: '' without a flow. */
function templateText(flow, platform = DEFAULT_PLATFORM) {
  if (!flow) return '';
  const { files, secrets } = templateFiles(String(flow), { platform: String(platform || DEFAULT_PLATFORM) });
  const parts = files.map((f) => `${f.path}${f.path.endsWith('project.yaml') || f.path.endsWith('config.json') ? ' (merge into the existing file, keep its other keys)' : ''}:\n\`\`\`\n${f.text}\`\`\``);
  return [`The "${flow}" release-flow template (adapt it to the project's package manager and existing pipeline):`, ...parts,
    `Secrets the pipeline needs (list them in \`secrets\`, never write a value): ${secrets.join(', ')}`].join('\n');
}

const readOr = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return ''; } };

/**
 * Writes a flow's template into a repository folder.
 * @param {string} repoDir
 * @param {string} flow
 * @param {{ platform?: string, base?: string }} [opts]
 */
function applyReleaseFlowTemplate(repoDir, flow, { platform = DEFAULT_PLATFORM, base = 'main' } = {}) {
  checkFlow(flow);
  const manifest = readOr(path.join(repoDir, '.craftorio', 'project.yaml'));
  const changeset = readOr(path.join(repoDir, '.changeset', 'config.json'));
  const { files, secrets } = templateFiles(flow, { platform, base, manifest, changeset });
  for (const f of files) {
    const target = path.join(repoDir, ...f.path.split('/'));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, f.text);
  }
  return { files: files.map((f) => f.path), secrets };
}

/**
 * The run the release flow switch starts (ci.yaml with the flow's template).
 * @param {{ id?: string, folder?: string }} project
 * @param {string} flow
 */
function releaseFlowSwitchRun(project, flow, { base = 'main' } = {}) {
  checkFlow(flow);
  return {
    file: 'ci.yaml',
    projectId: project?.id,
    inputs: {
      task: `Switch the release flow to ${flow}: apply the ${flow} release-flow template to the pipeline and the release process`,
      template: flow,
      repo_path: project?.folder,
      base_branch: base,
    },
  };
}

/**
 * A copy of the project whose `release` workflow entry runs the flow (flowOf reads it).
 * @param {{ workflows?: Array<Record<string, any>> }} project
 * @param {string} flow
 */
function projectAfterFlowSwitch(project, flow) {
  checkFlow(flow);
  const list = Array.isArray(project?.workflows) ? project.workflows : [];
  const has = list.some((w) => w?.name === 'release');
  const workflows = has
    ? list.map((w) => (w?.name === 'release' ? { ...w, variant: flow } : w))
    : [...list, { name: 'release', variant: flow }];
  return { ...project, workflows };
}

module.exports = {
  applyReleaseFlowTemplate,
  projectAfterFlowSwitch,
  RELEASE_FLOWS,
  releaseFlowSwitchRun,
  templateFiles,
  templateText,
};
