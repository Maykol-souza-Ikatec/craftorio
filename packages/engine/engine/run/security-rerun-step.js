// @ts-check
// `type: security_rerun` (#159): the Security workflow's final check (workflows/security.yaml), a step without an
// agent as those of machine-steps.js. It runs the finding's own tool again (`inputs.tool`) plus the step's
// `scanners` (default npm-audit and osv-scanner, to catch a vulnerability an upgrade brought) on the run's checkout,
// through the machine adapter (machine-actions.js securityRerun: the Security tab's runners, or the recorded
// outputs of mockSequences.security_rerun in a simulation), and fails while the run's finding is still reported
// (domains/security/security-workflow.js stillReported). No model call. A secret's value never reaches the output:
// gitleaks redacts its report.

'use strict';

const { stillReported } = require('../../domains/security/security-workflow');

const DEFAULT_SCANNERS = ['npm-audit', 'osv-scanner'];
const MAX_STILL = 20;

const methods = {
  // Output: { kind: 'security_rerun', status: pass | fail | error | skipped, still: [raw findings still reported],
  // tools: [tool ids run], failed: [{ tool, error }], others: count of the scanners' other findings, message,
  // message_key, message_params, round }. fail: the finding is still reported; error: its own tool could not run
  // (nothing proves it gone); skipped: no tool to run.
  async runSecurityRerunStep(step, st) {
    const output = { kind: 'security_rerun', round: st.visits, still: [], tools: [], failed: [], others: 0, ...(await this.securityRerun(step, st)) };
    this.emitEvent('log', { level: output.status === 'pass' ? 'info' : 'warn', kind: 'security_rerun', step_id: step.id, status: output.status, message: `${step.id}: ${output.message}` });
    return output;
  },

  async securityRerun(step, st) {
    const inputs = this.ctx.inputs || {};
    const own = String(inputs.tool || '').trim();
    const scanners = Array.isArray(step.scanners) && step.scanners.length ? step.scanners.map(String) : DEFAULT_SCANNERS;
    const tools = [...new Set([own, ...scanners].filter(Boolean))];
    const said = (key, params = {}) => ({ message_key: `engine.${key}`, message_params: params });
    if (!tools.length) return { status: 'skipped', message: 'No security tool to run again.', ...said('security_rerun_no_tool') };
    const folder = this.ctx.worktree_dir || String(inputs.repo_path || '');
    const repo = this.machine.simulated ? '' : await this.machine.git(['remote', 'get-url', 'origin'], folder).then((s) => String(s).trim(), () => '');
    const answers = await this.machine.securityRerun({ tools, folder, repo, stepId: step.id, visit: st.visits, signal: this.abort?.signal });
    const failed = tools.filter((id) => answers[id]?.error).map((id) => ({ tool: id, error: answers[id].error }));
    const raws = tools.flatMap((id) => answers[id]?.raws || []);
    const still = stillReported(inputs, raws);
    const others = raws.filter((r) => !still.includes(r)).length;
    const base = { tools, failed, others, still: still.slice(0, MAX_STILL).map(plain) };
    const extra = others ? ` The scanners report ${others} other finding(s): check none is new.` : '';
    if (still.length) return { ...base, status: 'fail', message: `The finding is still reported (${still.length} by ${tools.join(', ')}).${extra}`, ...said('security_rerun_still', { count: still.length }) };
    if (own && answers[own]?.error) return { ...base, status: 'error', message: `${own} could not run again, so nothing proves the finding gone: ${answers[own].error}`, ...said('security_rerun_error', { tool: own }) };
    return { ...base, status: 'pass', message: `${tools.join(', ')} no longer report the finding.${extra}`, ...said('security_rerun_pass') };
  },
};

// the fields of a raw finding the output keeps (no report, no long text)
function plain(r) {
  return { kind: r.kind, package: r.package || '', version: r.version || '', ids: (r.ids || []).slice(0, 5), rule: r.rule || '', file: r.file || '', line: r.line || 0, tool: r.tool || '' };
}

module.exports = {
  methods,
};
