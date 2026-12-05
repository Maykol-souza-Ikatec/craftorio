# Craftorio

**Bring your own harness.** Craftorio is an open-source desktop app that turns the AI coding harnesses you already
use (**Claude Code**, **Codex CLI**, **Grok Build**) into a software factory on your machine: a roadmap of issues,
test-first workflows, agents that review each other, releases, and a human gate on every step that cannot be undone.

## Bring your own harness

You may know *bring your own key* and *bring your own model*. Craftorio goes one level up: it does not ship its own
coding agent. It drives the harness you already pay for and trust (the CLI with its own tools, sign-in, permissions and
loop) and adds the process around it.

| Harness | Role in Craftorio |
|---|---|
| Claude Code | required: the default agents, the Oracle and the Supervisor |
| Codex CLI | optional: agents and reviewers on OpenAI models |
| Grok Build | optional: agents on xAI models |

Each agent of a workflow picks its harness and model, so one run can mix them (for example a Claude developer and a
Codex reviewer). Your subscriptions and keys stay in each CLI; Craftorio records every session's time, tokens and cost.

## Set it up with an AI session

**Recommended: from the source code.** Paste this in Claude Code or Codex (it needs Git and Node.js 24 or newer; it
checks them and asks before installing what is missing):

```
Clone the stable branch of https://github.com/eduardogalbiati/craftorio and install Craftorio from the source code following its INSTALL.md
```

**Or the app (the executable).** The builds are not signed yet, so Windows and macOS warn once when it first opens
(Windows: **More info** › **Run anyway**).

```
Install the Craftorio app (the executable) following https://github.com/eduardogalbiati/craftorio/blob/main/INSTALL.md
```

It downloads the app (or builds it from the code), checks it, creates the workspace folder and tells you the last step: open a session in that folder,
which then works as the **Oracle** and manages the app for you, also from the phone. The steps it follows:
[INSTALL.md](INSTALL.md).

Under the hood: an Electron app that runs multi-agent workflows defined in YAML (`<workspace>/workflows/`), opening
**Claude Code**, **Codex CLI** and **Grok Build** sessions (your harnesses) and recording the observability of each
session (open/active time, tokens, cost, prompts, thinking, tool calls, output).
