---
"@craftorio/engine": minor
"@craftorio/shared": minor
"@craftorio/ui-kit": minor
"@craftorio/front-build": minor
---

Run queue (#424): the Runs screen shows a Queue section (position, title, issue, why it waits and since when; runs going back to fix their PR go first) and a Waiting section (runs waiting for a merge or a person's answer, with the PR or gate link), and a sidebar indicator ("2 queued · 3 waiting", hidden at zero) opens a panel listing the queue with links to each run or roadmap item; both update live.
