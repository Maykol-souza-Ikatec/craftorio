// @ts-check
// A bounded pool (#235): pool(items, limit, fn, signal) runs fn over each item, at most `limit` at a
// time, and resolves to the results in the items' order. Once `signal` aborts it starts no new item and
// rejects with the signal's reason. Used by the dependency guard's registry checks
// (domains/security/dependency-guard.js) and the rule check's guards (engine/check-step.js).

/**
 * @template T, R
 * @param {T[]} items
 * @param {number} limit
 * @param {(item: T, index: number) => Promise<R>} fn
 * @param {AbortSignal} [signal]
 * @returns {Promise<R[]>}
 */
async function pool(items, limit, fn, signal) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      if (signal?.aborted) throw signal.reason || new Error('aborted');
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, limit), items.length) }, worker));
  return out;
}

module.exports = {
  pool,
};
