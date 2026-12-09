// @ts-check
// The security module's public entry (#176): what other modules may use of packages/engine/domains/security/.
// A file outside the module requires this entry, never one of the module's files (scripts/layers.js, the
// deep-import rule). Each export is read from its file when it is first used, so requiring the entry loads no
// more than the old deep require did. Its types are the implementation's (typeof import), the module's contract.
// The engine (packages/engine/engine/) may not require a domain module, so its deep requires stay (the low-level
// files of ENGINE_ROOT_UTILITIES, the EXCEPTIONS of scripts/layers.js), counted by the deep-import ratchet.

module.exports = {
  /**
   * The install scripts the owner approved.
   * @returns {typeof import('./allow-scripts').approvedScriptSpecs}
   */
  get approvedScriptSpecs() { return require('./allow-scripts').approvedScriptSpecs; },
  /**
   * The security review's notes for its gate.
   * @returns {typeof import('./review-gate').notes}
   */
  get notes() { return require('./review-gate').notes; },
  /**
   * Marks findings accepted, with the owner's reason.
   * @returns {typeof import('./security-findings').acceptRisk}
   */
  get acceptRisk() { return require('./security-findings').acceptRisk; },
  /**
   * Records a tool's failed run in the findings state.
   * @returns {typeof import('./security-findings').applyFailure}
   */
  get applyFailure() { return require('./security-findings').applyFailure; },
  /**
   * Applies the security review's verdicts to the findings.
   * @returns {typeof import('./security-findings').applyReview}
   */
  get applyReview() { return require('./security-findings').applyReview; },
  /**
   * Applies a tool's run to the findings state.
   * @returns {typeof import('./security-findings').applyRun}
   */
  get applyRun() { return require('./security-findings').applyRun; },
  /**
   * The findings kept local (never filed).
   * @returns {typeof import('./security-findings').keptLocal}
   */
  get keptLocal() { return require('./security-findings').keptLocal; },
  /**
   * Notes the findings a run fixed.
   * @returns {typeof import('./security-findings').noteDone}
   */
  get noteDone() { return require('./security-findings').noteDone; },
  /**
   * A project's security findings state.
   * @returns {typeof import('./security-findings').readState}
   */
  get readState() { return require('./security-findings').readState; },
  /**
   * Reopens findings.
   * @returns {typeof import('./security-findings').reopen}
   */
  get reopen() { return require('./security-findings').reopen; },
  /**
   * Marks findings filed as an issue.
   * @returns {typeof import('./security-findings').setFiled}
   */
  get setFiled() { return require('./security-findings').setFiled; },
  /**
   * The Security tab's view of the findings state.
   * @returns {typeof import('./security-findings').view}
   */
  get view() { return require('./security-findings').view; },
  /**
   * Saves a project's security findings state.
   * @returns {typeof import('./security-findings').writeState}
   */
  get writeState() { return require('./security-findings').writeState; },
  /**
   * The advisory a finding names.
   * @returns {typeof import('./security-issue').advisoryOf}
   */
  get advisoryOf() { return require('./security-issue').advisoryOf; },
  /**
   * The label of a finding on its issue.
   * @returns {typeof import('./security-issue').findingLabel}
   */
  get findingLabel() { return require('./security-issue').findingLabel; },
  /**
   * The issue a finding is filed as.
   * @returns {typeof import('./security-issue').issueOf}
   */
  get issueOf() { return require('./security-issue').issueOf; },
  /**
   * The title of a finding's issue.
   * @returns {typeof import('./security-issue').issueTitle}
   */
  get issueTitle() { return require('./security-issue').issueTitle; },
  /**
   * The label of the Security issues.
   * @returns {typeof import('./security-issue').LABEL}
   */
  get LABEL() { return require('./security-issue').LABEL; },
  /**
   * The order of the finding kinds in a package.
   * @returns {typeof import('./security-packages').KIND_ORDER}
   */
  get KIND_ORDER() { return require('./security-packages').KIND_ORDER; },
  /**
   * The packages the open findings suggest.
   * @returns {typeof import('./security-packages').suggestPackages}
   */
  get suggestPackages() { return require('./security-packages').suggestPackages; },
  /**
   * The CLI a security tool runs.
   * @returns {typeof import('./security-run').cliOf}
   */
  get cliOf() { return require('./security-run').cliOf; },
  /**
   * Finds a security tool's CLI on the machine.
   * @returns {typeof import('./security-run').findCli}
   */
  get findCli() { return require('./security-run').findCli; },
  /**
   * Runs a security tool on a checkout.
   * @returns {typeof import('./security-run').runTool}
   */
  get runTool() { return require('./security-run').runTool; },
  /**
   * The security tools a project needs.
   * @returns {typeof import('./security-tools').detect}
   */
  get detect() { return require('./security-tools').detect; },
  /**
   * The npm lock files.
   * @returns {typeof import('./security-tools').NPM_LOCKS}
   */
  get NPM_LOCKS() { return require('./security-tools').NPM_LOCKS; },
  /**
   * The lock files OSV-Scanner reads.
   * @returns {typeof import('./security-tools').OSV_LOCKS}
   */
  get OSV_LOCKS() { return require('./security-tools').OSV_LOCKS; },
  /**
   * The Security tab's row of a tool.
   * @returns {typeof import('./security-tools').rowOf}
   */
  get rowOf() { return require('./security-tools').rowOf; },
  /**
   * The security tools.
   * @returns {typeof import('./security-tools').TOOLS}
   */
  get TOOLS() { return require('./security-tools').TOOLS; },
  /**
   * The tools that apply to a project.
   * @returns {typeof import('./security-tools').toolsFor}
   */
  get toolsFor() { return require('./security-tools').toolsFor; },
  /**
   * The accepted risk of a Security run.
   * @returns {typeof import('./security-workflow').acceptedRiskOf}
   */
  get acceptedRiskOf() { return require('./security-workflow').acceptedRiskOf; },
  /**
   * The advisory ids of a Security run.
   * @returns {typeof import('./security-workflow').advisoryIdsOf}
   */
  get advisoryIdsOf() { return require('./security-workflow').advisoryIdsOf; },
  /**
   * The findings a Security run found already fixed.
   * @returns {typeof import('./security-workflow').alreadyFixedOf}
   */
  get alreadyFixedOf() { return require('./security-workflow').alreadyFixedOf; },
  /**
   * A Security run's list input.
   * @returns {typeof import('./security-workflow').listOf}
   */
  get listOf() { return require('./security-workflow').listOf; },
  /**
   * Why a package cannot be filed, or null.
   * @returns {typeof import('./security-workflow').packageProblem}
   */
  get packageProblem() { return require('./security-workflow').packageProblem; },
  /**
   * The inputs of a Security run.
   * @returns {typeof import('./security-workflow').runInputsOf}
   */
  get runInputsOf() { return require('./security-workflow').runInputsOf; },
  /**
   * The Security workflow's file name.
   * @returns {typeof import('./security-workflow').SECURITY_WORKFLOW}
   */
  get SECURITY_WORKFLOW() { return require('./security-workflow').SECURITY_WORKFLOW; },
};
