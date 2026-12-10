# Channel tests

The channel sweep (#333), the channel contract (#338) and the contract tests over HTTP with the version handshake (#339).

## The channel sweep (#333)

`packages/engine/test/slow/service-channel-sweep-333.slow.test.js` enumerates the service's manifest (no
hand-written list: a new channel is swept by itself) and calls every channel in a scratch
workspace, under `CRAFTORIO_SIMULATION_ONLY`, with hostile values: the whole argument, then each
named param on its own, missing, `null`, a number, a list, an object, `''`, `../../outside`, an
absolute path outside the workspace, a 1 MB string and an object with a `__proto__` key. Each call
has 4 s. It passes when every call answers or rejects with an `Error` that names the problem
(never a raw "Cannot read properties of undefined"), nothing outside the workspace is created,
changed or trashed, and nothing is left unhandled. The calls run in a child process
(`packages/engine/test/service/channel-sweep-runner.js`): a call that blocks it is killed and named.

- **A failing channel is fixed at its entry**, with the guards of `packages/engine/service/common.js`:
  `requireId` (an id is a file name inside its folder), `requireText` (a string of at most N
  characters), `requireObject` (an options object). The service checks every channel with named
  params once (`requireArgs`): the argument is an object, and a `runId`, `projectId` or `cardId`
  in it is an id. A refusal carries status 400, so `npm run serve` answers it with a 4xx. A
  try/catch that hides the error is not a fix.
- **Gates**: `packages/engine/test/service/gates-hostile-333.test.js` checks that hostile input to
  `approval:resolve` and `runs:resume` never opens a human gate.
- **How to add a skip**: only a channel with effects outside the process (the desktop shell, the
  network, `gh`/`glab`, a push, the machine's shared caches or its own files, installing software as
  `cli-setup:start`, #740) is skipped. Add
  `{ channel, reason }` (or `<area>:*` for a whole area) to `apps/desktop/test/service/channel-sweep-skips.js`;
  the sweep checks that every skip names a channel of the manifest and says why.

## The channel contract (#338)

Every manifest entry carries `schema: { params, result }` (JSON Schema; shared definitions in
`packages/engine/service/schemas.js`, the validator in `packages/engine/domains/workspace/json-schema.js`). The service checks the arguments
against `params` before the channel runs, in the app too (a refusal is a 400 naming the parameter
and the rule). **The result is checked only under the test runner** (`packages/engine/service/contract.js`:
`node --test` sets `NODE_TEST_CONTEXT` in each test file's process): every channel call any test
makes through `service.api` also checks what the channel answers against `schema.result`, and a
mismatch rejects the call (`<channel> answered outside its schema.result: …`), so the test fails.
A test that fails that way found a schema that says less than the channel answers (or a channel
that broke its contract): fix the schema or the channel, never the check. In the app no result is
validated (no runtime cost).

- **The ratchet**: `packages/engine/test/service/channel-schema-ratchet-338.test.js` fails on a channel without a
  schema unless `packages/engine/test/service/channels-without-schema.js` lists it with its reason (arguments
  free-form by design). The list only shrinks: a listed channel that gains a schema leaves it.
- **The reference**: `npm run docs` writes `docs/agents/channels.md` (gitignored), every channel
  with its arguments and result.

## Contract tests over HTTP and the version handshake (#339)

The same contract, seen from outside as a client sees it: `packages/engine/test/service/contract/contract.test.js` calls
each channel of `packages/engine/test/service/contract/fixtures.js` with `POST /api/<channel>` and checks the status, the
result against the engine's own `schema.result` (from `GET /api/manifest`) and a 400 for one invalid
argument. The JS engine's answers are the reference a second engine (the Rust phases) must match.

- **Which engine**: `ENGINE_URL` (+ `ENGINE_TOKEN`, the server's token) names one, e.g.
  `npm run serve -- --port 7300` with `CRAFTORIO_SERVER_TOKEN` set, then
  `ENGINE_URL=http://127.0.0.1:7300 ENGINE_TOKEN=<token> node --test packages/engine/test/service/contract/`. Without it the
  suite starts `node packages/engine/bin/craftorio-engine.js` itself on a scratch workspace in simulation, with no account,
  and stops it after; that is how it runs in `npm test` (about 10 s). Never point it at a workspace
  you use: fixtures create projects, cards, agents, skills and simulated runs.
- **Fixtures**: `{ arg, status?, invalid?, setup?, teardown? }`; `setup` makes the state the call
  needs through the API itself (a project, a card, a simulated run), under unique names, so the
  suite runs in any order and twice in a row against the same engine. Desktop-only channels are
  skipped, as the browser skips them.
- **Coverage ratchet**: the suite prints `contract tests: N of M channels with a schema`;
  `packages/engine/test/workspace/contract-harness-339.test.js` fails on a channel with a schema and no fixture unless
  `packages/engine/test/service/contract/channels-without-fixture.js` lists it with its reason. The list only shrinks.
- **The handshake**: `GET /api/version` (and the `app:version` channel over IPC) answers
  `{ app, contract }`, `contract` being `contractHash` of the manifest (`packages/engine/service/contract.js`):
  any change to a channel, its params or its schemas changes it. `GET /api/manifest` carries the
  same `contract`; the browser UI (`apps/web/renderer/api-http.js`) compares them on every WebSocket
  connection and shows a Reload banner when the engine speaks another contract.

## Screen contract tests (#247)

The contract between a screen and the engine is `packages/contract`'s entries (owner's decision,
2026-12-02). Every screen module (layer 4 of `fronts/modules.json`) has a `contract.test.js` in its
test folder (`fronts/<front>/test/<suite>/contract.test.js`, `packages/ui-kit/test/<module>/contract.test.js`
for the shell screens): one line, `screenContractTests('<screen>')` from the helper
`packages/ui-kit/test/helpers/screen-contract.js`.

- **Channels exist**: `checkScreenChannels(screen)` scans the screen's files for `api.X(` calls (the
  scan `fronts/modules.json`'s `channels` come from) and fails on a method `contract.json` does not
  have, naming the screen, the file and the method. Fix the screen or add the channel to the engine
  (then `npm run contract`), never the check.
- **Fakes match**: the page harness (`packages/ui-kit/test/renderer-app-harness.js`) records what a
  test's own `api` overrides answer, per method and in call order (`app.answersTo(name)`; the
  harness's defaults are not recorded). When a page test file's process is done (`beforeExit`, so a
  file loading the harness inside a test is checked whole) a hook checks them with
  `checkFakeAnswers` against the channel's `schema.result`; a mismatch fails the file, naming the
  test (`loadApp({ test })`, else the test file) and the field (`result.title: required`). A
  channel without a result schema accepts anything.
- **The ratchet**: `packages/ui-kit/test/helpers/fake-answers-known.json` lists, per page test file,
  the methods whose fakes had drifted when the check landed. It only shrinks: fix a fake, remove
  its line; the screen's contract test fails on a listed file that no longer exists.
- **Hash per channel and selection**: `npm run contract` writes a `hash` on every channel entry
  (`channelHash` in `scripts/contract.js`: its method, params and schema). The contract's overall
  hash and the version handshake ignore it. `changedChannelScreens({ before, after, modules, beforeModules })`
  (`packages/engine/engine/affected-tests.js`, re-exported by `scripts/contract.js`) names the
  screens that call a channel whose hash changed, that is new, or that is gone (the base's
  `fronts/modules.json` names who still called it).
- **When it runs**: the suite's `affected` and `module` scopes (`affectedTests`): a changed
  `contract.json` selects every test in the folder of each screen `changedChannelScreens` names
  (its `contract.test.js` and its page tests, which run the fakes' check), and only those screens;
  a changed file of a screen module selects that screen's `contract.test.js`
  (`screenTestSelection`). The whole suite runs them all.
- **In or outside the change**: `classifyFailures` (#396) counts a failing test of that selection as
  in the change, like one that imports a changed file. The suite step has no base there, so a changed
  `contract.json` puts every screen's tests in the change.
- **Channel scan**: a file that declares its own `api` object (a UMD module's `const api = factory()`)
  has its `<object>.api.X(` calls checked (`window.api`, `root.api`, `g.api`), not its bare `api.X(`;
  `const api = g.api` is an alias of the page's API, whose `api.X(` calls count.
