// @ts-check
// A console whose pipe is gone never crashes the main process (#355). When the terminal that started
// the app is closed, or the file/pipe its output was redirected to goes away, a write to
// process.stdout / process.stderr fails with EPIPE: Node reports it as an 'error' event on the stream
// (an uncaught exception without a listener) and Electron's main-process console may throw it right
// from console.log / console.error. Either way Electron shows "A JavaScript error occurred in the main
// process" and the app, the engine included in local mode, freezes until the dialog is closed.
// No Electron here: apps/desktop/host/main.js calls ignoreBrokenPipe() at startup, before anything logs.
// - ignoreBrokenPipe({ streams, con }): drops EPIPE on each stream (default stdout and stderr) and on
//   con's log/info/warn/error/debug (default the global console); every other error still surfaces.

const LEVELS = ['log', 'info', 'warn', 'error', 'debug'];

/** @param {unknown} e */
const brokenPipe = (e) => /** @type {{ code?: unknown } | null | undefined} */ (e)?.code === 'EPIPE';

/**
 * Drops EPIPE on the streams and the console's methods; every other error still surfaces.
 * @param {{ streams?: NodeJS.EventEmitter[], con?: Record<string, any> }} [options]
 */
function ignoreBrokenPipe({ streams = [process.stdout, process.stderr], con = console } = {}) {
  for (const stream of streams) {
    stream.on('error', (e) => {
      if (!brokenPipe(e)) throw e;
    });
  }
  for (const level of LEVELS) {
    if (typeof con[level] !== 'function') continue;
    const original = con[level].bind(con);
    con[level] = (...args) => {
      try {
        original(...args);
      } catch (e) {
        if (!brokenPipe(e)) throw e;
      }
    };
  }
}

module.exports = { ignoreBrokenPipe };
