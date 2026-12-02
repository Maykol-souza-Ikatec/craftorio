// @ts-check
// #228: the review draft the PRs screen keeps per pull request (fronts/build/views/pulls/mock-data.js reviewDraft):
// the owner's comments on the diff's lines, each to the agents (`agent`: "Send to the agents" starts the run's fix
// round with them) or to GitHub (`github`: "Publish on GitHub" posts them as one review) / GitLab (`gitlab`, #230:
// each posted as a diff discussion). One JSON file in the
// workspace folder, <workspace>/pulls/drafts.json = { [run-pr.js urlKey(url)]: { comments: [{ id, path, line, body,
// to }] } }, created on demand and written atomically (state-file.js writeJsonSafe): the draft survives closing the
// screen and restarting the app.

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { writeJsonSafe } = require('../workspace/state-file');
const github = require('@craftorio/shared/platforms/github');
const gitlab = require('@craftorio/shared/platforms/gitlab');
const { urlKey } = require('./run-pr');

// to the agents, or to the platform (its adapter's id; #230: a GitLab MR's comments go to `gitlab`)
const DRAFT_TARGETS = ['agent', github.id, gitlab.id];
const fileOf = (ws) => path.join(ws.root, 'pulls', 'drafts.json');

// every PR's draft; {} when the file is missing or unreadable
function readAll(ws) {
  try {
    const all = JSON.parse(fs.readFileSync(fileOf(ws), 'utf8'));
    return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
  } catch { return {}; }
}

// one stored comment, or null when it is not one
function commentOf(c) {
  if (!c || typeof c !== 'object' || !DRAFT_TARGETS.includes(c.to)) return null;
  return { id: String(c.id || ''), path: String(c.path || ''), line: Number.isInteger(c.line) ? c.line : null, body: String(c.body || ''), to: c.to };
}

// the draft of the PR `url` → { comments }
function readDraft(ws, url) {
  const entry = readAll(ws)[urlKey(url)];
  return { comments: (Array.isArray(entry?.comments) ? entry.comments : []).map(commentOf).filter(Boolean) };
}

// writes the PR's comments (none: its entry leaves the file) → { comments }
function writeDraft(ws, url, comments) {
  const all = readAll(ws);
  if (comments.length) all[urlKey(url)] = { comments };
  else delete all[urlKey(url)];
  writeJsonSafe(fileOf(ws), all);
  return { comments };
}

// adds { path, line, body, to } with a new id → the draft
/**
 * @param {any} ws
 * @param {string} url
 * @param {{ path?: string, line?: number | null, body?: string, to?: string }} [comment]
 */
function addDraftComment(ws, url, { path: file, line, body, to } = {}) {
  const c = commentOf({ id: crypto.randomUUID(), path: file, line, body, to });
  if (!c || !c.body.trim()) throw new Error('A draft comment needs a body and a target (agent, github or gitlab).');
  return writeDraft(ws, url, [...readDraft(ws, url).comments, c]);
}

// removes the comments whose ids are in `ids` (what was sent: a comment added meanwhile stays) → the draft
const removeDraftComments = (ws, url, ids) => {
  const sent = new Set((ids || []).map(String));
  return writeDraft(ws, url, readDraft(ws, url).comments.filter((c) => !sent.has(c.id)));
};

// removes the comment `id` → the draft
const removeDraftComment = (ws, url, id) => removeDraftComments(ws, url, [id]);

module.exports = {
  addDraftComment,
  DRAFT_TARGETS,
  readDraft,
  removeDraftComment,
  removeDraftComments,
};
