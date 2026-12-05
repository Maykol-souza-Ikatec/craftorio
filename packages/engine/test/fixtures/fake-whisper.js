#!/usr/bin/env node
// Stands in for `whisper-cli` in speech.test.js: writes a transcript to '<base>.txt' (the file
// packages/engine/domains/chat/speech.js reads after running the CLI), matching the '-of <base>' argument it was started
// with. Never transcribes anything for real.
// FAKE_WHISPER_TEXT: the transcript to write (default 'hello world').
// FAKE_WHISPER_LOG: when set, the full argv is written there as JSON (so a test can check the
// flags packages/engine/domains/chat/speech.js built, e.g. '-l').
// FAKE_WHISPER_FAIL: when set, exits with an error instead of transcribing anything.
// FAKE_WHISPER_DELAY_MS: when set, waits that long before writing the transcript (or failing), to
// simulate a slow model (#131: the field's transcribing state while this runs).
const fs = require('fs');

const argv = process.argv.slice(2);
if (process.env.FAKE_WHISPER_LOG) fs.writeFileSync(process.env.FAKE_WHISPER_LOG, JSON.stringify(argv));

function respond() {
  if (process.env.FAKE_WHISPER_FAIL) { process.stderr.write('synthetic failure\n'); process.exit(1); }
  // #275: no '-of <base>' (a bare `node --test` on the tree runs this file with no arguments): write
  // nothing, never `undefined.txt` in the current folder.
  const at = argv.indexOf('-of');
  const of = at >= 0 ? argv[at + 1] : '';
  if (!of) return;
  fs.writeFileSync(`${of}.txt`, process.env.FAKE_WHISPER_TEXT ?? 'hello world');
}

const delay = Number(process.env.FAKE_WHISPER_DELAY_MS || 0);
if (delay > 0) setTimeout(respond, delay); else respond();
