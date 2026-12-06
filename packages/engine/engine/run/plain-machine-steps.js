// @ts-check
// The machine steps whose output is all there is (no worktree processes, no supervisor): type → WorkflowRun
// method (engine/workflow.js runs them). Moved out of workflow.js (#166, the #334 size limit).
// - check (#404): the project's rule checks (its command sweeps what it leaves running);
// - commit_check (#279): the run's commit messages against Conventional Commits (run/commit-check-step.js);
// - dependency_check (#166): the dependencies the diff adds or changes (run/dependency-check-step.js);
// - docs_check (#757): the docs the issues expect that the diff does not touch;
// - format_check (#282): the Style workflow's proof that the diff is formatting only (run/format-check-step.js);
// - measure (#281): the Perf workflow's baseline and after measures, median and spread of N runs (run/measure-step.js);
// - project_map (#372): the project map's facts, validation and save;
// - push_base (#861): a Local run's push_main, the engine pushes the local base (never fails the run);
// - push_docs (#290): sdlc-record pushes a separate documents repository when the project allows it (never fails the run);
// - record_docs (#702): a Code & Build run in its work item's docs;
// - record_release (#304): sdlc-release marks the initiative released with the version of its last issue;
// - refactor_proposals (#378): the Refactor proposals workflow's facts, proposals, ranking and filing;
// - release_notes (#224): the product's changelog section from what the version step read;
// - release_version (#325): the output says what was written, only a product's release (#46) fails the run;
// - secret_scan (#49): gitleaks on the run's commits;
// - security_rerun (#159): the Security workflow's final check, the finding's tool and the dependency scanners again;
// - test_ids (#246): the missing test ids;
// - visual_baselines (#696): the missing baselines of the issues' @visual scenarios.

'use strict';

const PLAIN_MACHINE_STEPS = {
  check: 'runCheckStep',
  commit_check: 'runCommitCheckStep',
  dependency_check: 'runDependencyCheckStep',
  docs_check: 'runDocsCheckStep',
  format_check: 'runFormatCheckStep',
  measure: 'runMeasureStep',
  project_map: 'runProjectMapStep',
  push_base: 'runPushBaseStep',
  push_docs: 'runPushDocsStep',
  record_docs: 'runRecordDocsStep',
  record_release: 'runRecordReleaseStep',
  refactor_proposals: 'runRefactorProposalsStep',
  release_notes: 'runReleaseNotesStep',
  release_version: 'runReleaseVersionStep',
  secret_scan: 'runSecretScanStep',
  security_rerun: 'runSecurityRerunStep',
  test_ids: 'runTestIdsStep',
  visual_baselines: 'runVisualBaselinesStep',
};

module.exports = {
  PLAIN_MACHINE_STEPS,
};
