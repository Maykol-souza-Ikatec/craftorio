// The engine modules' contract harness (#178, step 6 of #172): a module's contract is the JSDoc types of
// its entry (packages/engine/domains/<module>/index.js), read by scripts/contract.js readEntries (the
// TypeScript checker, the same reader as the module hashes). checkContract calls every export of the entry
// with its fixture's args, awaits a promise, and checks the value against the export's declared return type
// (Promise<T> unwrapped, arrays element by element, objects by their required properties, unions, literals;
// any and unknown accept anything; a type declared by the platform's libraries only by its kind). A
// constant export is checked as it is. Each module's test/<module>/contract.test.js uses it; how to write
// one: docs/agents/testing/module-contracts.md.
//   checkContract({ entryFile, fixtures: { <export>: { args: [...] } }, allowance: [<export>] })
//   → { problems: string[] (each names its export), missing: string[] (the exports with no fixture, sorted) }
// allowance: the exports of exports-without-contract.js for this module (allowanceOf); an allowed export
// that has a fixture is a problem (it leaves the list), so the list only shrinks.
'use strict';

const path = require('path');

const REPO_ROOT = path.join(__dirname, '..', '..', '..', '..');
const MAX_DEPTH = 6;
const brief = (value) => {
  try { return JSON.stringify(value === undefined ? null : value).slice(0, 200); } catch { return String(value).slice(0, 200); }
};

// The exports of exports-without-contract.js for one module
function allowanceOf(mod) {
  return require('./exports-without-contract').filter((e) => e.module === mod).map((e) => e.export);
}

// null when `value` has the type `type`, else why not (`at` is the path of the value in the result)
function mismatch(ctx, type, value, at, depth = 0) {
  const { ts, checker, program } = ctx;
  const F = ts.TypeFlags;
  const f = type.flags;
  const shown = () => `${at} is ${brief(value)}, declared ${checker.typeToString(type)}`;
  if (depth > MAX_DEPTH || f & (F.Any | F.Unknown | F.TypeParameter | F.Index | F.IndexedAccess | F.Conditional | F.Substitution)) return null;
  if (f & F.Never) return shown();
  if (type.isUnion()) {
    const misses = type.types.map((t) => mismatch(ctx, t, value, at, depth));
    return misses.some((m) => m === null) ? null : shown();
  }
  if (type.isIntersection()) return type.types.map((t) => mismatch(ctx, t, value, at, depth)).find(Boolean) || null;
  if (f & F.Null) return value === null ? null : shown();
  if (f & (F.Undefined | F.Void)) return value === undefined ? null : shown();
  if (type.isStringLiteral() || type.isNumberLiteral()) return value === type.value ? null : shown();
  if (f & F.BooleanLiteral) return value === (checker.typeToString(type) === 'true') ? null : shown();
  if (f & F.StringLike) return typeof value === 'string' ? null : shown();
  if (f & F.NumberLike) return typeof value === 'number' ? null : shown();
  if (f & F.BooleanLike) return typeof value === 'boolean' ? null : shown();
  if (f & F.BigIntLike) return typeof value === 'bigint' ? null : shown();
  if (f & F.ESSymbolLike) return typeof value === 'symbol' ? null : shown();
  if (!(f & (F.Object | F.NonPrimitive))) return null;
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) return shown();
  if (checker.isTupleType(type)) {
    if (!Array.isArray(value)) return shown();
    return checker.getTypeArguments(type).map((t, i) => mismatch(ctx, t, value[i], `${at}[${i}]`, depth + 1)).find(Boolean) || null;
  }
  if (checker.isArrayType(type)) {
    if (!Array.isArray(value)) return shown();
    const [element] = checker.getTypeArguments(type);
    for (let i = 0; i < value.length; i++) {
      const m = mismatch(ctx, element, value[i], `${at}[${i}]`, depth + 1);
      if (m) return m;
    }
    return null;
  }
  if (checker.getSignaturesOfType(type, ts.SignatureKind.Call).length && !type.getProperties().length) {
    return typeof value === 'function' ? null : shown();
  }
  // a type of the platform's libraries (Map, Date, Buffer, Promise…): its kind only, not its members
  const declared = type.getSymbol()?.getDeclarations()?.[0]?.getSourceFile();
  if (declared && (program.isSourceFileDefaultLibrary(declared) || /[\\/]node_modules[\\/]/.test(declared.fileName))) return null;
  for (const prop of type.getProperties()) {
    const name = prop.getName();
    const v = value[name];
    if (v === undefined && prop.flags & ts.SymbolFlags.Optional) continue;
    const m = mismatch(ctx, checker.getTypeOfSymbol(prop), v, `${at}.${name}`, depth + 1);
    if (m) return m;
  }
  for (const info of checker.getIndexInfosOfType(type)) {
    if (!(info.keyType.flags & F.String)) continue;
    for (const [k, v] of Object.entries(value)) {
      const m = mismatch(ctx, info.type, v, `${at}.${k}`, depth + 1);
      if (m) return m;
    }
  }
  return null;
}

// The type an export's call resolves to (its return types, Promise<T> unwrapped), or null for a constant
function resultTypes(ctx, type) {
  const { ts, checker } = ctx;
  const calls = checker.getSignaturesOfType(type, ts.SignatureKind.Call);
  if (!calls.length) return null;
  return calls.map((s) => {
    const ret = checker.getReturnTypeOfSignature(s);
    return checker.getAwaitedType(ret) || ret;
  });
}

async function checkContract({ entryFile, fixtures = {}, allowance = [] }) {
  const { readEntries } = require(path.join(REPO_ROOT, 'scripts', 'contract.js'));
  const file = path.resolve(entryFile);
  const ctx = readEntries([file]);
  const declared = new Map(ctx.entries.get(file).map((e) => [e.name, e.type]));
  const entry = require(file);
  const names = Object.keys(entry);
  const allowed = new Set(allowance);
  const problems = [];
  const missing = names.filter((n) => !Object.hasOwn(fixtures, n)).sort();
  for (const n of missing) if (!allowed.has(n)) problems.push(`${n}: no contract test (a fixture in its module's contract.test.js), and exports-without-contract.js does not list it`);
  for (const n of allowance) if (Object.hasOwn(fixtures, n)) problems.push(`${n}: has a contract test now, remove it from exports-without-contract.js`);
  for (const n of Object.keys(fixtures)) if (!names.includes(n)) problems.push(`${n}: a fixture for a name the entry does not export`);
  for (const n of names.filter((x) => Object.hasOwn(fixtures, x))) {
    const type = declared.get(n);
    if (!type) { problems.push(`${n}: the entry declares no type for it (a getter with @returns {typeof import('./file').${n}})`); continue; }
    let value;
    try {
      const exported = entry[n];
      if (typeof exported === 'function') {
        const args = fixtures[n].args || [];
        value = await exported(...args);
      } else value = exported;
    } catch (e) {
      problems.push(`${n}: threw on its fixture: ${String(e && e.message || e).split('\n')[0]}`);
      continue;
    }
    const types = typeof entry[n] === 'function' ? resultTypes(ctx, type) : [type];
    if (!types) { problems.push(`${n}: a function whose declared type is not callable (${ctx.checker.typeToString(type)})`); continue; }
    const misses = types.map((t) => mismatch(ctx, t, value, 'the result'));
    if (misses.every(Boolean)) problems.push(`${n}: ${misses[0]}`);
  }
  return { problems, missing };
}

module.exports = {
  allowanceOf,
  checkContract,
};
