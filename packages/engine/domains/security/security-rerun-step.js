// @ts-check
// `type: security_rerun` (#159): the Security workflow's final check (workflows/security.yaml), a step without an
// agent as those of engine/run/machine-steps.js, registered with the run (engine/run/step-registry.js, #177). It runs the tool that proves the finding on the run's checkout
// (security-workflow.js proofToolOf: `inputs.tool`, but gitleaks for a secret the platform reported and none for a
// platform's code finding) plus the step's `scanners` (default npm-audit and osv-scanner), through the machine
// adapter (security-machine.js securityRerun: the Security tab's runners, gitleaks on the checkout's files, not the
// history; or the recorded outputs of mockSequences.security_rerun in a simulation), and fails while the run's
// finding is still reported (stillReported) or while the scanners report a vulnerability that the step named in
// `baseline` (confirm_finding, before the fix) did not see: what an upgrade brought. No model call. A secret's
// value never reaches the output: gitleaks redacts its report.

'use strict';

const {
  newOf,
  proofToolOf,
  seenOf,
  stillReported,
} = require('./security-workflow');

const DEFAULT_SCANNERS = ['npm-audit', 'osv-scanner'];
const MAX_LISTED = 20;

const methods = {
  // Output: { kind: 'security_rerun', status: pass | fail | error | unproven | skipped, still: [raw findings still
  // reported], new: [raw findings the change brought], seen: { <tool>: [keys] } (what each tool reported, for a later
  // step's baseline), tools: [tool ids run], failed: [{ tool, error }], others: count of the scanners' other findings,
  // message, message_key, message_params, round }. fail: the finding is still reported or a new one appeared; error:
  // nothing could run to prove it gone; unproven: only the platform's next scan proves it (a code finding of the
  // platform's alerts); skipped: no tool to run.
  async runSecurityRerunStep(step, st) {
    const output = { kind: 'security_rerun', round: st.visits, still: [], new: [], seen: {}, tools: [], failed: [], others: 0, ...(await this.securityRerun(step, st)) };
    this.emitEvent('log', { level: output.status === 'pass' ? 'info' : 'warn', kind: 'security_rerun', step_id: step.id, status: output.status, message: `${step.id}: ${output.message}` });
    return output;
  },

  async securityRerun(step, st) {
    const inputs = this.ctx.inputs || {};
    const own = proofToolOf(inputs);
    const unprovable = !own && !!String(inputs.tool || '').trim() && String(inputs.kind || '') === 'code';
    const scanners = Array.isArray(step.scanners) && step.scanners.length ? step.scanners.map(String) : DEFAULT_SCANNERS;
    const tools = [...new Set([own, ...scanners].filter(Boolean))];
    if (!tools.length) return { status: 'skipped', message: 'No security tool to run again.', ...said('security_rerun_no_tool') };
    const folder = this.ctx.worktree_dir || String(inputs.repo_path || '');
    const repo = this.machine.simulated ? '' : await this.machine.git(['remote', 'get-url', 'origin'], folder).then((s) => String(s).trim(), () => '');
    const target = String(inputs.kind || '') === 'secret' ? String(inputs.file || '') : '';
    const answers = await this.machine.securityRerun({ tools, folder, repo, target, stepId: step.id, visit: st.visits, signal: this.abort?.signal });
    const failed = tools.filter((id) => answers[id]?.error).map((id) => ({ tool: id, error: answers[id].error }));
    const answered = tools.filter((id) => answers[id] && !answers[id].error);
    const raws = tools.flatMap((id) => answers[id]?.raws || []);
    const still = stillReported(inputs, raws);
    // what each tool that really ran reported (a tool without a recording in a simulation: nothing to compare)
    const seen = Object.fromEntries(answered.filter((id) => !answers[id].unrecorded).map((id) => [id, seenOf(answers[id].raws)]));
    const before = step.baseline ? this.ctx.steps?.[step.baseline]?.output?.seen : null;
    const compared = before ? Object.keys(seen).filter((id) => Array.isArray(before[id])) : [];
    const brought = compared.length ? newOf(compared.flatMap((id) => answers[id].raws).filter((r) => !still.includes(r)), compared.flatMap((id) => before[id])) : [];
    const others = raws.filter((r) => !still.includes(r) && !brought.includes(r)).length;
    const base = { tools, failed, others, seen, still: still.slice(0, MAX_LISTED).map(plain), new: brought.slice(0, MAX_LISTED).map(plain) };
    return { ...base, ...verdictOf({ inputs, tools, own, unprovable, answers, answered, failed, still, brought, others, compared }) };
  },
};

const said = (key, params = {}) => ({ message_key: `engine.${key}`, message_params: params });

// the final check's status and message from what the tools reported
function verdictOf({ inputs, tools, own, unprovable, answers, answered, failed, still, brought, others, compared }) {
  const named = brought.slice(0, MAX_LISTED).map((r) => `${r.package}@${r.version} (${(r.ids || []).slice(0, 3).join(', ')})`).join('; ');
  if (still.length) return { status: 'fail', message: `The finding is still reported (${still.length} by ${tools.join(', ')}).${named ? ` The change also brought: ${named}.` : ''}`, ...said('security_rerun_still', { count: still.length }) };
  if (brought.length) return { status: 'fail', message: `The finding is gone, but the change brought ${brought.length} new vulnerability(ies): ${named}. Fix them in the same change.`, ...said('security_rerun_new', { count: brought.length }) };
  if (own && answers[own]?.error) return { status: 'error', message: `${own} could not run again, so nothing proves the finding gone: ${answers[own].error}`, ...said('security_rerun_error', { tool: own }) };
  if (!own && !unprovable && !answered.length) return { status: 'error', message: `No scanner could run, so nothing proves the finding gone: ${failed.map((f) => `${f.tool}: ${f.error}`).join('; ')}`, ...said('security_rerun_error', { tool: tools.join(', ') }) };
  if (unprovable) return { status: 'unproven', message: `${inputs.tool} reads the platform's alerts of the default branch, not this checkout: only the platform's scan of the pushed change proves the finding gone.`, ...said('security_rerun_unproven', { tool: String(inputs.tool) }) };
  const extra = others ? ` The scanners report ${others} other finding(s), all already there before the fix.` : '';
  return { status: 'pass', message: `${tools.join(', ')} no longer report the finding.${compared.length ? extra : ''}`, ...said('security_rerun_pass') };
}

// the fields of a raw finding the output keeps (no report, no long text)
function plain(r) {
  return { kind: r.kind, package: r.package || '', version: r.version || '', ids: (r.ids || []).slice(0, 5), rule: r.rule || '', file: r.file || '', line: r.line || 0, tool: r.tool || '' };
}

module.exports = {
  methods,
};
