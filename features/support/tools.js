// The Setup's and Settings › Agents & CLIs' tools by the name their card reads (#222: one table for
// setup.steps.js, settings-clis.steps.js and exploratory.steps.js). A tool new to the Setup is added here.
//   CLIS       the CLIs with a card on the AIs and Version control steps (setup-cli-<id>)
//   TOOLS      the CLIs plus Gitleaks (#49: an optional tool with a row of its own)
//   cliId      the id of a tool's name (setup-cli-<id>, setup-install-<id>); an unknown name throws

'use strict';

const CLIS = [
  ['Claude Code', 'claude'],
  ['Codex CLI', 'codex'],
  ['Grok Build', 'grok'],
  ['GitHub CLI', 'gh'],
  ['GitLab CLI', 'glab'],
  ['Git', 'git'],
];
const TOOLS = [...CLIS, ['Gitleaks', 'gitleaks']];

function cliId(name) {
  const found = TOOLS.find(([n]) => n === name);
  if (!found) throw new Error(`unknown CLI "${name}" (one of ${TOOLS.map(([n]) => n).join(', ')})`);
  return found[1];
}

module.exports = {
  CLIS,
  TOOLS,
  cliId,
};
