// @ts-check
// Shared wording of the suite step (suite-step.js, suite-flaky.js): `plural`, and the failures the
// engine or the test runner make up when no test of a file can be named (#146: never rerun alone,
// #527 redCheck: an unreadable round). '(the test runner)' names a dead group's first file and
// '(full flow in mock mode)' names scripts/run.js (scripts/test.js): neither is that file's test.

'use strict';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const SYNTHETIC_FAILURE = /^\((unrecognized failure|the whole suite|the test runner|full flow in mock mode)\)$/;

// Is this failure one the engine or the runner made up (no test of its file named)?
const isSyntheticFailure = (f) => SYNTHETIC_FAILURE.test(String(f?.test || ''));

module.exports = {
  isSyntheticFailure,
  plural,
};
