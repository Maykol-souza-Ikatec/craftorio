// The output schema as an agent's prompt shows it: JSON indented by two spaces, except that an object or an
// array whose one-line form fits in ONE_LINE characters stays on one line ({ "type": "string" },
// { "type": "array", "items": { "type": "string" } }). The same JSON with far fewer lines than
// JSON.stringify(schema, null, 2): the develop prompt of feature.yaml stays under its 40K budget
// (develop-prompt-300) with the #238 review tables in its schema.
// @ts-check
'use strict';

const ONE_LINE = 200;

/** @param {unknown} v @returns {string} */
function oneLine(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(oneLine).join(', ')}]`;
  const entries = Object.entries(v);
  return entries.length ? `{ ${entries.map(([k, x]) => `${JSON.stringify(k)}: ${oneLine(x)}`).join(', ')} }` : '{}';
}

/** @param {unknown} v @param {string} [pad] @returns {string} */
function schemaText(v, pad = '') {
  const short = oneLine(v);
  if (v === null || typeof v !== 'object' || short.length <= ONE_LINE) return short;
  const inner = `${pad}  `;
  if (Array.isArray(v)) return `[\n${v.map((x) => inner + schemaText(x, inner)).join(',\n')}\n${pad}]`;
  return `{\n${Object.entries(v).map(([k, x]) => `${inner}${JSON.stringify(k)}: ${schemaText(x, inner)}`).join(',\n')}\n${pad}}`;
}

module.exports = { schemaText };
