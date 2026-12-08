// @ts-check
// #317: a review GitHub refuses (pulls:submitReview, service/areas/pulls.js) → a plain sentence instead of the raw
// answer `gh api` prints (the JSON body, then its own "gh: Unprocessable Entity (HTTP 422)" line). GitHub's known
// refusals have a code the screen words in the app's language: own_approve and own_request_changes (GitHub lets
// nobody approve or request changes on their own pull request, only comment); any other refusal is `refused` with
// its errors[] text (or the message when there is no errors[]) and nothing of the JSON around it. An output with no
// JSON body (a refusal for permission, gh not signed in) is not one of these: null, its caller words it as before.

const OWN = [
  { code: 'own_approve', test: /can ?not approve your own pull request/i, error: 'GitHub does not let you approve your own pull request: comment, or merge it.' },
  { code: 'own_request_changes', test: /can ?not request changes on your own pull request/i, error: 'GitHub does not let you request changes on your own pull request: comment, or merge it.' },
];
const REFUSAL_CODES = [...OWN.map((o) => o.code), 'refused'];

// the JSON body in gh's output (from its first "{" to its last "}") → the object, or null
function bodyOf(output) {
  const s = String(output || '');
  const from = s.indexOf('{');
  const to = s.lastIndexOf('}');
  if (from < 0 || to <= from) return null;
  try {
    const body = JSON.parse(s.slice(from, to + 1));
    return body && typeof body === 'object' ? body : null;
  } catch { return null; }
}

// errors[]'s texts: GitHub gives strings ("Review Can not approve…", its resource's name first) or objects
// ({ resource, field, code, message })
function errorTexts(body) {
  const list = Array.isArray(body.errors) ? body.errors : [];
  return list.map((e) => (typeof e === 'string' ? e : e?.message || [e?.field, e?.code].filter(Boolean).join(' ')))
    .map((x) => String(x || '').trim().replace(/^Review\s+(?=[A-Z])/, '')).filter(Boolean);
}

/**
 * A refused review's output → { code, reason, error } (error: the sentence in English), or null when it is not one.
 * @param {unknown} output
 * @returns {{ code: string, reason: string, error: string } | null}
 */
function reviewRefusal(output) {
  const body = bodyOf(output);
  if (!body) return null;
  const texts = errorTexts(body);
  const reason = texts.join('; ') || String(body.message || '').trim();
  if (!reason) return null;
  const own = OWN.find((o) => texts.some((x) => o.test.test(x)));
  if (own) return { code: own.code, reason, error: own.error };
  return { code: 'refused', reason, error: `GitHub refused the review: ${reason}` };
}

module.exports = {
  REFUSAL_CODES,
  reviewRefusal,
};
