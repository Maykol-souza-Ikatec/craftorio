// @ts-check
// The providers module's public entry (#178): what other modules may use of the agent CLIs' turns
// (packages/engine/engine/providers.js, the tests' providers module). Each export is read from its file when
// it is first used; its types are the implementation's (typeof import), the module's contract, hashed by
// `npm run contract` and checked by test/providers/contract.test.js.

module.exports = {
  /**
   * The environment variable that selects a CLI's account.
   * @returns {typeof import('../../engine/providers').accountEnv}
   */
  get accountEnv() { return require('../../engine/providers').accountEnv; },
  /**
   * Whether a file name is an image type a turn may carry.
   * @returns {typeof import('../../engine/providers').isImagePath}
   */
  get isImagePath() { return require('../../engine/providers').isImagePath; },
  /**
   * A tool call refused by the agent's allowlist.
   * @returns {typeof import('../../engine/providers').isPermissionDenial}
   */
  get isPermissionDenial() { return require('../../engine/providers').isPermissionDenial; },
  /**
   * A CLI's usage limit message.
   * @returns {typeof import('../../engine/providers').isQuotaError}
   */
  get isQuotaError() { return require('../../engine/providers').isQuotaError; },
  /**
   * Whether a failed turn is worth retrying.
   * @returns {typeof import('../../engine/providers').isRetryable}
   */
  get isRetryable() { return require('../../engine/providers').isRetryable; },
  /**
   * A command cut by the tool's own timeout.
   * @returns {typeof import('../../engine/providers').isToolTimeout}
   */
  get isToolTimeout() { return require('../../engine/providers').isToolTimeout; },
  /**
   * When a CLI's usage limit resets (epoch ms), or null.
   * @returns {typeof import('../../engine/providers').quotaResetAt}
   */
  get quotaResetAt() { return require('../../engine/providers').quotaResetAt; },
  /**
   * The program to spawn for a command, or null when it is not installed.
   * @returns {typeof import('../../engine/providers').resolveCommand}
   */
  get resolveCommand() { return require('../../engine/providers').resolveCommand; },
  /**
   * Runs one agent turn with its CLI.
   * @returns {typeof import('../../engine/providers').runTurn}
   */
  get runTurn() { return require('../../engine/providers').runTurn; },
  /**
   * The image format of a file's first bytes, or null.
   * @returns {typeof import('../../engine/providers').sniffImage}
   */
  get sniffImage() { return require('../../engine/providers').sniffImage; },
  /**
   * The parsed turn a CLI run resolves with.
   * @returns {typeof import('../../engine/providers').turnResult}
   */
  get turnResult() { return require('../../engine/providers').turnResult; },
};
