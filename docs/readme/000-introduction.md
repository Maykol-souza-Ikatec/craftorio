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

## Where Craftorio's own documents live

Craftorio's SDLC documents (intents, specs, plans, test reports and release records of each work item) live in their
own repository, [eduardogalbiati/craftorio-docs](https://github.com/eduardogalbiati/craftorio-docs) (folder `intents/`),
which also publishes them as the documentation portal. This repository's `.craftorio/project.yaml` declares that
location, so the Documents screen of a fresh import offers to add craftorio-docs.
