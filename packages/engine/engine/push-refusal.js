// @ts-check
// #370 why git refused a `git push`: the one rule that tells origin moving apart from origin declining it, shared
// by the local base's push (domains/local/local-push.js pushBase: Update and push, a run's push_main) and the
// documents push (docs-push.js pushDocs).
// - classifyPushRefusal(message) → { moved, refused, line, remote }:
//   moved: origin/<base> has commits the local <base> has not (a non-fast-forward: `! [rejected] main -> main
//   (fetch first)`, `(non-fast-forward)`, `(stale info)`, or git's "Updates were rejected because the remote contains
//   work…" hint), which a rebase onto origin/<base> fixes;
//   refused: origin itself declined it (`! [remote rejected] … (protected branch hook declined)`, or a `[rejected]`
//   for another reason), which no rebase fixes; false for both when git never reached that point (no network, no
//   credentials, no remote);
//   line: git's `[remote rejected]` / `[rejected]` line without its leading `!` ('' when there is none);
//   remote: the remote's own `remote:` lines, prefix removed (a hook's or a forge's words).
'use strict';

const MOVED = /\[rejected\][^\n]*\((?:fetch first|non-fast-forward|stale info)\)|Updates were rejected because the (?:remote contains work|tip of your current branch is behind)/i;
const REFUSED = /\[remote rejected\]|\[rejected\]/i;

/** @param {unknown} message @returns {{ moved: boolean, refused: boolean, line: string, remote: string[] }} */
function classifyPushRefusal(message) {
  const said = String(message || '');
  const lines = said.split('\n').map((l) => l.trim());
  const moved = MOVED.test(said);
  const bang = lines.find((l) => REFUSED.test(l)) || '';
  const remote = lines.filter((l) => /^remote:/i.test(l)).map((l) => l.replace(/^remote:\s*/i, '')).filter(Boolean);
  return { moved, refused: !moved && REFUSED.test(said), line: bang.replace(/^!\s*/, ''), remote };
}

module.exports = { classifyPushRefusal };
