// #277: a GitHub sync reads each issue's native issue type (Bug, Feature, Task) end to end: the authors read
// (one GraphQL call, #90) asks for `issueType{name}`, a host whose schema lacks the field is asked again without
// it, and the synced issue carries `issueType`, read as its type by IssueTypes.issueTypeOf. gh is the boundary:
// a fake exec answers `issue list` with the issues and `api graphql` with what gh's --jq would print.
const test = require('node:test');
const assert = require('node:assert/strict');

const issues = require('../../domains/backlog/issues');
const IssueTypes = require('@craftorio/shared/issue-types');

const REPO = 'https://github.com/o/r';
const ghIssue = (number, labels = []) => ({
  number, title: `Issue ${number}`, state: 'OPEN', labels: labels.map((name) => ({ name })), url: `${REPO}/issues/${number}`,
  author: { login: 'ana' }, assignees: [], body: 'Body', createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z',
});

// `graphql(query)` answers the GraphQL call (or throws); every GraphQL query is recorded
function fakeGh(list, graphql) {
  const queries = [];
  const exec = async (cli, args) => {
    if (args[0] === 'api' && args[1] === 'graphql') {
      const query = args.find((a) => String(a).startsWith('query=')) || '';
      queries.push(query);
      return JSON.stringify(graphql(query));
    }
    return JSON.stringify(list);
  };
  return { exec, queries };
}

const authors = (types) => [
  { number: 1, authorAssociation: 'OWNER', ...(types ? { issueType: { name: 'Bug' } } : {}) },
  { number: 2, authorAssociation: 'OWNER', ...(types ? { issueType: { name: 'Feature' } } : {}) },
  { number: 3, authorAssociation: 'OWNER' },
];

test('#277 a GitHub sync asks for the native issue type and each synced issue reads as its type', async () => {
  const gh = fakeGh([ghIssue(1), ghIssue(2), ghIssue(3)], (q) => authors(/issueType/.test(q)));
  const got = await issues.fetchIssues({ platform: 'github', repo: REPO, exec: gh.exec });
  assert.equal(/issueType\s*\{\s*name\s*\}/.test(gh.queries[0]), true);
  assert.deepEqual(got.map((i) => [i.number, i.issueType || null, IssueTypes.issueTypeOf(i)]), [[1, 'Bug', 'fix'], [2, 'Feature', 'feat'], [3, null, null]]);
  assert.equal(got.authorsError, undefined);
});

test('#277 a type:* label still wins over the native type on a synced issue', async () => {
  const gh = fakeGh([ghIssue(1, ['type:docs'])], () => authors(true));
  const [one] = await issues.fetchIssues({ platform: 'github', repo: REPO, exec: gh.exec });
  assert.deepEqual([one.issueType, IssueTypes.issueTypeOf(one)], ['Bug', 'docs']);
});

test('#277 a host whose schema has no issueType is asked again without it: authors still read, no type, no error', async () => {
  const gh = fakeGh([ghIssue(1), ghIssue(2)], (q) => {
    if (/issueType/.test(q)) throw new Error("GraphQL: Field 'issueType' doesn't exist on type 'Issue'");
    return authors(false);
  });
  const got = await issues.fetchIssues({ platform: 'github', repo: REPO, exec: gh.exec });
  assert.deepEqual([gh.queries.length, /issueType/.test(gh.queries[1])], [2, false]);
  assert.deepEqual(got.map((i) => [i.authorAssociation, i.outside, i.issueType || null]), [['OWNER', false, null], ['OWNER', false, null]]);
  assert.equal(got.authorsError, undefined);
});

test('#277 another GraphQL failure is not retried: the sync keeps its authors error, as before', async () => {
  const gh = fakeGh([ghIssue(1)], () => { throw new Error('HTTP 502: Bad Gateway'); });
  const got = await issues.fetchIssues({ platform: 'github', repo: REPO, exec: gh.exec });
  assert.deepEqual([gh.queries.length, /502/.test(got.authorsError || '')], [1, true]);
});
