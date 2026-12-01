// @ts-check
// The light path of a Feature run (#148): a small issue without screens skips warm_up,
// developer_screenshots, build and evidence, and keeps the tests, the rule check, the secret scan, the
// review, the suite and verify_change. One pure rule for the `light_path` template filter (the `when:`
// of workflows/feature.yaml and the AI Development heroes) and the run's notices (run/setup.js).
// - lightPath(inputs, develop) -> { light, reason }: the `route` input decides (full | light | auto,
//   auto when absent); auto takes the light path for an issue of complexity 1 or 2 (the `complexity`
//   input, 0: unknown, the full path) whose change touches no UI folder: neither the issue's
//   `## Expected files` (inputs.task, expected-files.js) nor the files develop changed (its output and
//   every earlier output of the step) are under inputs.ui_folders (packages/shared/ui-files.js uiFiles).
//   A change that turns out to touch a UI folder goes back to the full path.

'use strict';

const { uiFiles } = require('@craftorio/shared/ui-files');
const { parseExpectedFiles } = require('./expected-files');

const SKIPPED = 'warm_up, developer_screenshots, build and evidence are skipped';

/**
 * The files develop changed so far: its last output and every earlier one (a step's { output, outputs }).
 * @param {any} develop
 * @returns {string[]}
 */
function developFiles(develop) {
  const outputs = [...(develop?.outputs || []), develop?.output];
  return [...new Set(outputs.flatMap((o) => (Array.isArray(o?.files_changed) ? o.files_changed.map(String) : [])))];
}

/**
 * Whether the run takes the light path, and why (said in the run's log).
 * @param {any} inputs the run's inputs (route, complexity, ui_folders, task)
 * @param {any} [develop] the develop step's state ({ output, outputs }), none before its first turn
 * @returns {{ light: boolean, reason: string }}
 */
function lightPath(inputs, develop) {
  const route = String(inputs?.route || 'auto');
  const complexity = Number(inputs?.complexity) || 0;
  if (route === 'full') return { light: false, reason: 'full path (route: full): every step runs' };
  if (route === 'light') return { light: true, reason: `light path (route: light${complexity ? `, complexity ${complexity}` : ''}): ${SKIPPED}` };
  if (!complexity) return { light: false, reason: 'full path: complexity unknown (the complexity input is 0)' };
  if (complexity > 2) return { light: false, reason: `full path: complexity ${complexity} (the light path is for 1-2)` };
  const ui = uiFiles([...parseExpectedFiles(inputs?.task), ...developFiles(develop)], inputs?.ui_folders);
  if (ui.length) return { light: false, reason: `full path: complexity ${complexity}, but the change touches a UI folder (${ui.slice(0, 3).join(', ')})` };
  return { light: true, reason: `light path: complexity ${complexity} (1-2), no UI folder in the change: ${SKIPPED}` };
}

module.exports = {
  lightPath,
};
