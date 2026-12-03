---
name: developer-self-review
description: The checklist the developer runs on its own diff before its last message (#756) - the shared reuse pass, then the issue's tasks one by one, each with the files of the diff that answer it. Use for the developer of any workflow with a code review.
summary: "Before handing over: the reuse pass on the diff, and each task of the issue mapped to the files of the diff (`left_out` otherwise)"
used_by: "developer"
# the one reuse pass text (shared with code-review), read from its folder: inline it would push the
# develop prompt over its 40K bound (#418); bug-diagnosis too, for fix turns (#123: 36K margin)
reads: [reuse-pass, bug-diagnosis]
---

# Developer self-review

Before your last message, the reviewer's checks on your diff:
1. **Reuse pass** (read the `reuse-pass` skill below): for every new function, constant, mapping
   table or rule of your diff, search for an existing one and reuse it; your summary's "reuse
   pass" line says what you searched and reused.
2. **The issue's tasks, one by one** (Docs and Tests included), each with the file(s) of your diff
   that answer it. A task with no file goes to `left_out` with its reason, never "done"; your
   summary never claims a task the diff skips. Check the other readers and writers of data you changed.
3. **A changeset** (#224, when `.changeset/` exists): a code change adds
   `.changeset/<slug>-<issue>.md`: each changed package with its bump (`patch` fix, `minor`
   feature, `major` breaking) and one user-facing line; tests or docs alone need none.

A fix of something broken (a failing test, check or build, a delegated fix) follows the
`bug-diagnosis` skill: read it from its folder below before the first change.
