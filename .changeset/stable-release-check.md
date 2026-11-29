---
"@craftorio/engine": minor
"@craftorio/contract": minor
"@craftorio/ui-kit": minor
"@craftorio/shared": patch
---

An install on the `stable` branch is told when a new release is out and can update in one click (#171). At start and
once a day the app compares its `HEAD` with `origin/stable` (`git ls-remote`, no API, no account); a failed check
(offline) says nothing. A new release shows "New version X.Y.Z available" with that version's CHANGELOG entry,
Update now and Later (hidden until the next version). Update now lists the runs in progress first, then fetches,
fast-forwards to `origin/stable`, runs `npm install` when the lock file changed and restarts; it is refused with the
reason when the checkout has local changes or is not a fast-forward, and goes back to the previous commit when the
install fails. On `main` the check is off by default; a packaged app links to the new release's download instead.
Settings › About has the check's switch and the last check's time and result. New channels:
`app-update:release-check`, `app-update:release-state`, `app-update:release-update`.
