# Module contract tests

How to write an engine module's contract test (#178, step 6 of #172), the module hashes and how the run's `scope: module` selection uses them.

## The contract

A module's contract is the JSDoc types of its entry, `packages/engine/domains/<module>/index.js`
(the owner's decision: no separate schema language, no `.ts`; how an entry is written:
`docs/agents/engine/module-entries.md`).

Each export's declared return type is what its consumers rely on: annotate the implementations behind
the entry with `@param`/`@returns`, or the type is whatever TypeScript infers from the body.

`scripts/contract.js` reads the types with the TypeScript checker (`readEntries`), for the harness
and for the hash alike.

## Writing a module's contract test

Each module with an entry has `packages/engine/test/<module>/contract.test.js`. It requires the
harness, `packages/engine/test/helpers/module-contract.js`, and calls `checkContract`:

```js
const { allowanceOf, checkContract } = require('../helpers/module-contract');
const ENTRY = path.join(__dirname, '..', '..', 'domains', '<module>', 'index.js');

test('#178 the <module> entry keeps its contract', async (t) => {
  const ws = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), '<module>-contract-')));
  t.after(() => fs.rmSync(ws, { recursive: true, force: true, maxRetries: 3 }));
  const fixtures = { slugify: { args: ['My Project!'] } };   // one per export
  const r = await checkContract({ entryFile: ENTRY, fixtures, allowance: allowanceOf('<module>') });
  assert.deepEqual(r.problems, []);
});
```

- **One fixture per export**, `{ args: [...] }`: the harness calls the export with them, awaits a
  promise and checks the value against the declared type (`Promise<T>` unwrapped, arrays element by
  element, objects by their required properties, unions, literals; `any` and `unknown` accept
  anything). A constant export is checked as it is.
- **Disk in a temp workspace**: an export that reads or writes files gets a folder made with
  `fs.mkdtempSync` and removed in `t.after`; never the owner's workspace.
- A problem names its export: an export with no fixture and not in the allowance, an export that
  throws, a value that does not match its type, a fixture for a name the entry does not export.

## The allowance (exports without a contract)

`packages/engine/test/helpers/exports-without-contract.js` lists `{ module, export, reason }`, one per
line, sorted, like the channels' `channels-without-fixture.js`.

Only exports whose call cannot run in a test (a watcher, a spawned process, the network, a terminal)
belong there, or the modules whose contract test has not been written yet (each in its own PR).

The list only shrinks: an allowed export that has a fixture fails (`must leave the list`), and a
module of `moduleEntries()` with no `contract.test.js` must have every export listed.

## The module hashes

`npm run contract` writes `packages/contract/module-contracts.json` (`{ modules: { <module>: <hash> } }`)
next to the channel contract. `npm run check` (the `generated` rule) fails when a committed hash is stale.

The hash covers each exported name and its signature, never paths, bodies or comments: a body change
keeps it, a signature change changes it.

Named types are expanded (a typedef's properties, a function's signature, union members sorted) up to
depth 6, so removing a property of a typedef such as `DocsLocation` changes the hash too.

## The selection

With `scope: module` (`docs/agents/testing/affected-tests.md`), a changed module whose hash is the same
as on the base runs its own tests and only the `contract.test.js` of its consumers.

A consumer that requires a file of the module other than its entry (a deep import, #176) keeps its
whole tests: the hash does not cover what it uses (reason "requires its internal files").

A changed hash (or no hash on the base) runs the consumers' whole tests, as in step 3. Either way the
`contract.test.js` of the modules it consumes is added.

The `@smoke` E2E and the whole suite at release and at night are unchanged: a function contract does
not catch a module breaking another through the workspace on disk or the service's shared `ctx`.
