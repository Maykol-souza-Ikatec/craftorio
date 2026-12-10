// The interface contract (T4 of the Craftorio migration): packages/contract/contract.json, the
// channels the engine's full composition declares (names, params, schemas, the desktop flag; never
// their code) and their contract hash (#339, packages/engine/service/contract.js). The app and the
// engine meet only through these channels; the file is what a release of either says it speaks, and
// what Changesets versions as @craftorio/contract. Generated from a service built in simulation on
// no workspace, so it reads nothing of the machine. The hash is also pinned in
// packages/engine/test/service/one-front-composition-590.test.js (MAIN_CONTRACT): `npm run contract`
// rewrites both, and `npm run check` (its `generated` rule, scripts/generated-files.js) says when
// either is behind, before the suite.
// The engine modules' contracts (#178, step 6 of #172): the contract of a module is the JSDoc types of
// its entry (packages/engine/domains/<module>/index.js, #176; scripts/layers.js entryOf). moduleHash
// hashes each export's name and its type, resolved through `typeof import('./file').fn` to the
// implementation's signature by the TypeScript checker (readEntries, shared with the contract tests'
// harness packages/engine/test/helpers/module-contract.js): a body or a description does not change it,
// a parameter, a return type or an export does. packages/contract/module-contracts.json (MODULES_FILE)
// holds one hash per module; the suite's `scope: module` (packages/engine/engine/affected-tests.js) runs
// only the consumers' contract tests when a changed module's hash is the base's.
// #247 (step 9 of #172): every `channel` entry of contract.json carries `hash` (channelHash: its method,
// params and schema, never the hash itself); changedChannelScreens compares two contract.json contents
// and names the screen modules of fronts/modules.json that call a changed or new channel, so only their
// tests run (each screen's contract.test.js, packages/ui-kit/test/helpers/screen-contract.js). The
// overall hash (contractHash) ignores the per-channel hashes.
//   npm run contract            rewrites contract.json, the pin and module-contracts.json
//   node scripts/contract.js --check   exit 1 when contract.json, the pin or the module hashes are not current
require('@craftorio/engine/domains/workspace/legacy-env'); // MULTIAGENT_* → CRAFTORIO_* for scripts and shells written before the rename (T2b)
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { domainModules, entryOf } = require('./layers');

const ROOT = path.join(__dirname, '..');
const FILE = path.join(__dirname, '..', 'packages', 'contract', 'contract.json');
const MODULES_FILE = path.join(path.dirname(FILE), 'module-contracts.json');
const PIN_FILE = path.join(__dirname, '..', 'packages', 'engine', 'test', 'service', 'one-front-composition-590.test.js');
const PIN = /^const MAIN_CONTRACT = '([0-9a-f]+)';$/m;
const NAME = (e) => e.channel || e.send || e.event || '';

// #247: the schema hash of one contract entry: 16 hex digits of its method, params and schema (its own
// `hash` field and its name ignored), the same for the same content
function channelHash(entry) {
  const { canonical } = require('@craftorio/engine/service/contract');
  const { method, params, schema } = entry || {};
  return crypto.createHash('sha256').update(canonical({ method, params, schema })).digest('hex').slice(0, 16);
}

// #247: the screen modules (layer screen_layer of `modules`, a fronts/modules.json content) calling a
// channel whose hash differs between the contract.json contents `before` and `after`, or that is new in
// `after` → [{ screen, tests, methods (its changed methods, in its channels' order) }], by screen name
function changedChannelScreens({ before, after, modules }) {
  const hashes = (c) => new Map((c?.entries || []).filter((e) => e.channel && e.method).map((e) => [e.method, e.hash]));
  const was = hashes(before);
  const changed = new Set([...hashes(after)].filter(([m, h]) => !was.has(m) || was.get(m) !== h).map(([m]) => m));
  return Object.entries(modules?.modules || {})
    .filter(([, m]) => m.layer === modules.screen_layer)
    .map(([screen, m]) => ({ screen, tests: m.tests, methods: (m.channels || []).filter((c) => changed.has(c)) }))
    .filter((s) => s.methods.length)
    .sort((a, b) => (a.screen < b.screen ? -1 : a.screen > b.screen ? 1 : 0));
}

// The contract of the engine's full composition: { hash, entries } in name order, each channel with its
// schema hash (#247)
function currentContract() {
  process.env.CRAFTORIO_SIMULATION_ONLY = '1';
  const { createService } = require('@craftorio/engine/service');
  const { contractHash } = require('@craftorio/engine/service/contract');
  const service = createService({ host: { appVersion: '0.0.0', isPackaged: false } });
  try {
    const entries = service.manifest
      .map((e) => ({ channel: e.channel, send: e.send, event: e.event, method: e.method, params: e.params, schema: e.schema, desktop: e.desktop }))
      .map((e) => Object.fromEntries(Object.entries(e).filter(([, v]) => v !== undefined)))
      .map((e) => (e.channel ? { ...e, hash: channelHash(e) } : e))
      .sort((a, b) => (NAME(a) < NAME(b) ? -1 : NAME(a) > NAME(b) ? 1 : 0));
    return { hash: contractHash(service.manifest), entries };
  } finally {
    service.shutdown();
  }
}

const render = (contract) => `${JSON.stringify(contract, null, 1)}\n`;

// null when contract.json is current, else what to do (`contract`: the current one, when already built)
function checkContract(file = FILE, contract = currentContract()) {
  const want = render(contract);
  let have = null;
  try { have = fs.readFileSync(file, 'utf8'); } catch { /* missing */ }
  if (have === want) return null;
  const was = have ? (() => { try { return JSON.parse(have).hash; } catch { return 'unreadable'; } })() : 'missing';
  return `packages/contract/contract.json is not the engine's contract (${was} → ${contract.hash}): run npm run contract, and add a changeset for @craftorio/contract`;
}

// The hash the #590 test pins, or null when the file or its pin line is missing
function pinnedHash(file = PIN_FILE) {
  try { return PIN.exec(fs.readFileSync(file, 'utf8'))?.[1] ?? null; } catch { return null; }
}

// null when the #590 test pins `hash` (or has no pin to check), else what to do
function checkPin(hash, file = PIN_FILE) {
  const pinned = pinnedHash(file);
  if (pinned === null || pinned === hash) return null;
  return `${path.relative(path.join(__dirname, '..'), file).split(path.sep).join('/')} pins the contract hash ${pinned}, the engine's is ${hash}: run npm run contract (it rewrites the pin), and add a changeset for @craftorio/contract`;
}

// Rewrites the #590 test's pin to `hash`; false when the file has no pin line
function writePin(hash, file = PIN_FILE) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return false; }
  if (!PIN.test(text)) return false;
  const next = text.replace(PIN, `const MAIN_CONTRACT = '${hash}';`);
  if (next !== text) fs.writeFileSync(file, next);
  return true;
}

// #178: the engine modules with an entry → { <module>: <entry path relative to root> }, in name order
function moduleEntries(root = ROOT) {
  return Object.fromEntries(domainModules(root).map((m) => [m, entryOf(root, m)]).filter(([, entry]) => entry));
}

// The compiler options of the repository's jsconfig.json, fixed whatever folder the entry is in (the same
// code gives the same types anywhere); the type roots are the repository's.
function compilerOptions(ts) {
  const parsed = ts.convertCompilerOptionsFromJson(JSON.parse(fs.readFileSync(path.join(ROOT, 'jsconfig.json'), 'utf8')).compilerOptions, ROOT);
  return { ...parsed.options, noEmit: true, checkJs: false, typeRoots: [path.join(ROOT, 'node_modules', '@types')] };
}

// The object literal an entry assigns to module.exports, or null
function exportsLiteral(ts, source) {
  for (const s of source.statements) {
    if (!ts.isExpressionStatement(s) || !ts.isBinaryExpression(s.expression)) continue;
    const { left, right, operatorToken } = s.expression;
    if (operatorToken.kind === ts.SyntaxKind.EqualsToken && left.getText(source) === 'module.exports' && ts.isObjectLiteralExpression(right)) return right;
  }
  return null;
}

// #178: the declared type of each export of the entries, read by the TypeScript checker (one program for
// all of them) → { ts, checker, program, entries: Map(<absolute entry file> → [{ name, type }]) }, the
// exports in their order in the entry. A getter's type is its @returns (`typeof import('./file').fn`).
function readEntries(files) {
  const ts = require('typescript');
  const abs = files.map((f) => path.resolve(f));
  const program = ts.createProgram({ rootNames: abs, options: compilerOptions(ts) });
  const checker = program.getTypeChecker();
  const entries = new Map();
  for (const file of abs) {
    const source = program.getSourceFile(file);
    const literal = source && exportsLiteral(ts, source);
    const list = [];
    if (literal) {
      for (const prop of checker.getTypeAtLocation(literal).getProperties()) {
        list.push({ name: prop.getName(), type: checker.getTypeOfSymbolAtLocation(prop, literal) });
      }
    }
    entries.set(file, list);
  }
  return { ts, checker, program, entries };
}

const MAX_DEPTH = 6;

// A type as text, its structure spelled out: a named typedef or interface of the repository is expanded to
// its properties (a change inside DocsLocation changes the text, not only its name), signatures to their
// parameters and return, unions sorted; a type of the platform's libraries (Promise, Map, Buffer…) by its
// name and type arguments; never the absolute paths of the files that declare it (`import("/tmp/x/read").Run`).
function typeText(ctx, type, depth = 0, seen = new Set()) {
  const { ts, checker, program } = ctx;
  const plain = () => checker.typeToString(type, undefined, ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseFullyQualifiedType).replace(/import\("[^"]*"\)\./g, '');
  if (depth > MAX_DEPTH) return plain();
  const inner = new Set(seen).add(type);
  const shape = (t) => typeText(ctx, t, depth + 1, inner);
  if (type.isUnion()) return [...new Set(type.types.map(shape))].sort().join(' | ');
  if (type.isIntersection()) return type.types.map(shape).sort().join(' & ');
  if (!(type.flags & ts.TypeFlags.Object) || seen.has(type)) return plain();
  if (checker.isTupleType(type)) return `[${checker.getTypeArguments(type).map(shape).join(', ')}]`;
  if (checker.isArrayType(type)) return `${shape(checker.getTypeArguments(type)[0])}[]`;
  const declared = type.getSymbol()?.getDeclarations()?.[0]?.getSourceFile();
  if (declared && (program.isSourceFileDefaultLibrary(declared) || /[\\/]node_modules[\\/]/.test(declared.fileName))) {
    const args = type.objectFlags & ts.ObjectFlags.Reference ? checker.getTypeArguments(type) : [];
    return args.length ? `${type.getSymbol().getName()}<${args.map(shape).join(', ')}>` : plain();
  }
  const param = (p) => {
    const d = p.valueDeclaration;
    const rest = d && ts.isParameter(d) && d.dotDotDotToken ? '...' : '';
    const optional = d && ts.isParameter(d) && checker.isOptionalParameter(d) ? '?' : '';
    return `${rest}${p.getName()}${optional}: ${shape(checker.getTypeOfSymbol(p))}`;
  };
  const calls = checker.getSignaturesOfType(type, ts.SignatureKind.Call)
    .map((s) => `(${s.getParameters().map(param).join(', ')}) => ${shape(checker.getReturnTypeOfSignature(s))}`);
  const props = type.getProperties()
    .map((p) => `${p.getName()}${p.flags & ts.SymbolFlags.Optional ? '?' : ''}: ${shape(checker.getTypeOfSymbol(p))}`)
    .sort();
  const index = checker.getIndexInfosOfType(type).map((i) => `[k: ${shape(i.keyType)}]: ${shape(i.type)}`);
  const members = [...index, ...props];
  if (calls.length && !members.length) return calls.join(' & ');
  return [...calls, `{ ${members.join('; ')} }`].join(' & ');
}

// The hash of one entry's exports: their names and types, in name order (never paths, bodies or prose)
function hashOf(ctx, list) {
  const lines = list.map(({ name, type }) => `${name}: ${typeText(ctx, type)}`).sort();
  return crypto.createHash('sha256').update(lines.join('\n')).digest('hex').slice(0, 16);
}

// #178: the contract hash of one entry file
function moduleHash(entryFile) {
  const ctx = readEntries([entryFile]);
  return hashOf(ctx, ctx.entries.get(path.resolve(entryFile)));
}

// #178: { <module>: its contract hash } for every module of moduleEntries
function moduleHashes(root = ROOT) {
  const mods = moduleEntries(root);
  const ctx = readEntries(Object.values(mods).map((e) => path.join(root, e)));
  return Object.fromEntries(Object.entries(mods).map(([m, e]) => [m, hashOf(ctx, ctx.entries.get(path.resolve(root, e)))]));
}

// #178: null when `file` holds these module hashes, else what to do (naming the stale modules only)
function checkModuleHashes(file = MODULES_FILE, hashes = moduleHashes()) {
  const name = path.relative(ROOT, file).split(path.sep).join('/');
  let have;
  try { have = JSON.parse(fs.readFileSync(file, 'utf8')).modules || {}; } catch { return `${name} is missing or unreadable: run npm run contract`; }
  const stale = [...new Set([...Object.keys(hashes), ...Object.keys(have)])].filter((m) => have[m] !== hashes[m]).sort();
  if (!stale.length) return null;
  return `${name} is not the engine modules' contract (${stale.join(', ')}): run npm run contract`;
}

if (require.main === module) {
  const contract = currentContract();
  const hashes = moduleHashes();
  if (process.argv.includes('--check')) {
    const problems = [checkContract(FILE, contract), checkPin(contract.hash), checkModuleHashes(MODULES_FILE, hashes)].filter(Boolean);
    for (const p of problems) console.error(p);
    if (problems.length) process.exit(1);
    console.log('contract: current');
  } else {
    fs.writeFileSync(FILE, render(contract));
    const pinned = writePin(contract.hash);
    fs.writeFileSync(MODULES_FILE, render({ modules: hashes }));
    console.log(`contract: ${contract.entries.length} entries, hash ${contract.hash}${pinned ? '' : ' (no pin found in the #590 test)'}; ${Object.keys(hashes).length} module hashes`);
  }
  process.exit(0);
}

module.exports = {
  changedChannelScreens,
  channelHash,
  checkContract,
  checkModuleHashes,
  checkPin,
  currentContract,
  FILE,
  moduleEntries,
  moduleHash,
  moduleHashes,
  MODULES_FILE,
  PIN_FILE,
  pinnedHash,
  readEntries,
  writePin,
};
