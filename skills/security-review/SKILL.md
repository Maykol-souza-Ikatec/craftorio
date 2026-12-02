---
name: security-review
description: The code reviewer's security pass over a diff (#203) - scope (only when the change touches an attack surface), a STRIDE threat model of the change, input-to-sink tracing against OWASP Top 10 / CWE Top 25, a false-positive filter, and findings with CWE, exploit, confidence and severity in `security_findings`. Only a critical or high finding with high confidence and a concrete exploit blocks; the rest are non-blocking Security notes.
summary: "Scope → STRIDE threat model → trace input to sink (OWASP/CWE) → false-positive filter → `security_findings`; blocks only critical/high + high confidence + a concrete exploit"
used_by: "reviewer"
---

# Security review

A method for the security part of a code review, written for a **diff**. It must catch a real hole
and never hold the run up for a weak or speculative one. Our own text; it follows Anthropic's
`claude-code-security-review` (diff-focused, a false-positive filtering pass, a confidence
threshold), the OWASP Top 10, the CWE Top 25 and Microsoft's STRIDE.

## 1. Scope (cheap when nothing is exposed)

Look at the changed files first. Go on only when the change touches an **attack surface**:
- routes, handlers, controllers, IPC or message handlers, CLI entry points;
- auth and session code, permissions, tokens, cookies;
- input parsing (request bodies, query strings, uploaded files, headers, environment);
- sinks: file paths, shell commands, SQL or other queries, HTML/templates, outbound URLs, eval;
- crypto, randomness for tokens, deserialization (YAML, pickle, object mappers);
- CI workflows, dependency manifests and lock files, security-relevant config (CORS, CSP, TLS).

None touched: write one line, "no attack surface changed", in your summary, leave
`security_findings` empty and stop here. No deeper pass.

## 2. Threat model of the change (STRIDE, a few lines)

Who can reach the new code (anonymous user, signed-in user, another tenant, an admin, only the
local machine), with what input, and what it can touch (data, files, processes, other services).
Go through STRIDE only where it applies: Spoofing, Tampering, Repudiation, Information disclosure,
Denial of service, Elevation of privilege.

## 3. Trace input to sink

For each new or changed path, follow the untrusted input from where it enters to every sink it
reaches, and check the guard on the way (validation, parameterization, encoding, an authorization
check at the point of use). The classes to check (OWASP Top 10 / CWE Top 25):
- injection: SQL (CWE-89), OS command (CWE-78), code/template (CWE-94);
- broken access control: a missing check (CWE-862), IDOR (CWE-639), an unauthenticated route that
  writes data (CWE-306);
- SSRF (CWE-918), path traversal (CWE-22), XSS (CWE-79), CSRF (CWE-352);
- unsafe deserialization (CWE-502);
- auth and session flaws (CWE-287, CWE-384), insecure crypto or randomness (CWE-327, CWE-330);
- secrets in code, config or logs (CWE-798, CWE-532);
- supply chain: a new or changed dependency, an install script, a CI step running untrusted code
  (CWE-829), next to the dependency check's results.

## 4. False-positive filter

A false positive costs a whole fix round: filter before you write a finding.

Drop a candidate when:
- the framework already prevents it (an ORM's bound parameters, a template engine that escapes by
  default, the router's own auth middleware on that route);
- it needs an attacker who already controls the machine, the repository or the CI secrets;
- it is a theoretical DoS (resource use without a concrete amplification) or a rate-limit wish;
- it is in test-only code, fixtures or examples that never ship;
- it is missing hardening, not a vulnerability (a header, a stricter lint, defence in depth);
- you cannot name a concrete input that reaches the sink.

## 5. Each surviving finding

One entry in `security_findings`:
- `cwe`: the CWE id (`CWE-89`);
- `severity`: critical, high, medium or low (critical: remote, unauthenticated, data or system
  takeover; high: an authenticated user reaches other users' data or runs code; medium: limited
  impact or a hard precondition; low: the rest);
- `confidence`: high, medium or low (high: you traced the input to the sink in the diff);
- `exploit`: a concrete scenario: who, which request or input, what happens;
- `file`, `line`: where in the diff; `fix`: the simplest fix.

Never print a secret's value: name the file, the line and the kind of secret only.

## 6. What blocks

A finding blocks (the run goes back to the developer) **only** when it is critical or high, with
high confidence and a concrete exploit scenario in the diff: an unauthenticated route that writes
data, SQL built from request input, a secret in the diff. Everything else is a non-blocking
Security note: it goes to the run summary and the PR body, and the owner may send it to the
Security tab; it never changes your verdict. Security findings go in `security_findings`, not in
the review's `findings`. A note listed from the previous round is not raised again; a blocker the
fix round did not resolve is.
