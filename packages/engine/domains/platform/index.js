// @ts-check
// The platform module's public entry (#178): what other modules may use of the machine and its CLIs
// (packages/engine/domains/machine/ and packages/engine/domains/cli/, the tests' platform module). Each
// export is read from its file when it is first used; its types are the implementation's (typeof import),
// the module's contract, hashed by `npm run contract` and checked by test/platform/contract.test.js.

module.exports = {
  /**
   * The config folders of the CLIs (Claude Code, Codex, Grok) under a home folder.
   * @returns {typeof import('../cli/cli-config-dirs').cliConfigDirs}
   */
  get cliConfigDirs() { return require('../cli/cli-config-dirs').cliConfigDirs; },
  /**
   * The command that installs a tool on this platform, or null.
   * @returns {typeof import('../machine/install-commands').installCommand}
   */
  get installCommand() { return require('../machine/install-commands').installCommand; },
  /**
   * How to install a tool on this platform, in words.
   * @returns {typeof import('../machine/install-commands').installHint}
   */
  get installHint() { return require('../machine/install-commands').installHint; },
  /**
   * Whether a path is inside a folder.
   * @returns {typeof import('../machine/platform-paths').insideFolder}
   */
  get insideFolder() { return require('../machine/platform-paths').insideFolder; },
  /**
   * The path of a native binary the app bundles.
   * @returns {typeof import('../machine/native-bin').nativeBinaryPath}
   */
  get nativeBinaryPath() { return require('../machine/native-bin').nativeBinaryPath; },
  /**
   * A path as a key to compare paths with (case and separators of the platform).
   * @returns {typeof import('../machine/platform-paths').pathKey}
   */
  get pathKey() { return require('../machine/platform-paths').pathKey; },
  /**
   * Probes the machine's Python.
   * @returns {typeof import('../machine/python-probe').probePython}
   */
  get probePython() { return require('../machine/python-probe').probePython; },
  /**
   * A value quoted for PowerShell.
   * @returns {typeof import('../machine/shell').psQuote}
   */
  get psQuote() { return require('../machine/shell').psQuote; },
  /**
   * Whether two paths are the same file on this platform.
   * @returns {typeof import('../machine/platform-paths').samePath}
   */
  get samePath() { return require('../machine/platform-paths').samePath; },
  /**
   * A value quoted for a POSIX shell.
   * @returns {typeof import('../machine/shell').shQuote}
   */
  get shQuote() { return require('../machine/shell').shQuote; },
  /**
   * Checks a platform token (GitHub, GitLab).
   * @returns {typeof import('../cli/token-check').tokenCheck}
   */
  get tokenCheck() { return require('../cli/token-check').tokenCheck; },
};
