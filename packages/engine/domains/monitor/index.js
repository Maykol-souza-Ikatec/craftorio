// @ts-check
// The monitor module's public entry (#176): what other modules may use of packages/engine/domains/monitor/.
// A file outside the module requires this entry, never one of the module's files (scripts/layers.js, the
// deep-import rule). Each export is read from its file when it is first used, so requiring the entry loads no
// more than the old deep require did. Its types are the implementation's (typeof import), the module's contract.

module.exports = {
  /**
   * Reads a monitored source's new errors (its connector).
   * @returns {typeof import('./connectors').pollSource}
   */
  get pollSource() { return require('./connectors').pollSource; },
  /**
   * The error events of a webhook's payload ([] for anything else).
   * @returns {typeof import('./connectors').webhookEvents}
   */
  get webhookEvents() { return require('./connectors').webhookEvents; },
  /**
   * The fingerprint that groups an error with its repeats.
   * @returns {typeof import('./grouping').fingerprint}
   */
  get fingerprint() { return require('./grouping').fingerprint; },
  /**
   * The errors grouped by fingerprint.
   * @returns {typeof import('./grouping').groupErrors}
   */
  get groupErrors() { return require('./grouping').groupErrors; },
  /**
   * A group's occurrences per time slot, for its sparkline.
   * @returns {typeof import('./grouping').sparkOf}
   */
  get sparkOf() { return require('./grouping').sparkOf; },
  /**
   * The Monitor's saved state in the workspace.
   * @returns {typeof import('./monitor-store').readState}
   */
  get readState() { return require('./monitor-store').readState; },
  /**
   * Saves the Monitor's state in the workspace.
   * @returns {typeof import('./monitor-store').writeState}
   */
  get writeState() { return require('./monitor-store').writeState; },
};
