// Test helper (not a test) for #409's Agents and Skills screen tests: what a person sees and reaches on
// the whole page (packages/ui-kit/test/agent-chat-page-harness.js, a small real DOM): visible text,
// controls by their accessible name, the item (row or card) an agent or skill is drawn in.
// Every helper returns primitives or elements for further queries; the tests compare primitives only.
const AGENT_LOOK = { body: '#7C5CFF', shell: '#F4F4F6', visor: '#15161A', glow: '#C9B8FF', eyes: 'dots', emblem: 'none' };

// a workflow agent as packages/engine/domains/agents/agents.js lists it, its capabilities line the
// engine's own (packages/engine/engine/capabilities.js describe)
function workflowAgent({ key, name, file = 'write-review.yaml', workflowName = 'Write and Review', effort = 'medium', session = 'ephemeral', skills = [] }) {
  const { describe } = require('@craftorio/engine/engine/capabilities');
  return {
    id: `workflow:${file}:${key}`, key, name, system: false, readOnly: true,
    workflow: { file, name: workflowName },
    description: `An agent of the ${workflowName} workflow.`, prompt: '',
    provider: 'claude', providerType: 'claude', model: 'claude-opus-5-5', effort, pickedAtStart: [],
    session, skills, capabilities: describe({ tools: ['read'], web: false }), steps: ['step-one'],
    appearance: null, updatedAt: null,
  };
}

const AGENTS = () => [
  { id: 'supervisor', name: 'Supervisor', system: true, description: 'Watches every run.', prompt: '', skills: [], appearance: AGENT_LOOK },
  { id: 'security-auditor', name: 'Security Auditor', description: 'Checks diffs for injection.', prompt: 'You audit diffs.', skills: ['code-review'], appearance: AGENT_LOOK, updatedAt: '2026-12-01T10:00:00Z' },
  { id: 'release-scribe', name: 'Release Scribe', description: 'Writes the changelog.', prompt: 'You write notes.', skills: ['release-notes'], appearance: AGENT_LOOK, updatedAt: '2026-12-01T10:00:00Z' },
  workflowAgent({ key: 'implementer', name: 'Implementer', skills: ['code-review'] }),
];

const SKILLS = () => [
  { id: 'code-review', name: 'code-review', description: 'A checklist for diffs.', body: '# Instructions', path: '/ws/skills/code-review', files: [] },
  { id: 'release-notes', name: 'release-notes', description: 'How to write a changelog entry.', body: '# Instructions', path: '/ws/skills/release-notes', files: [] },
];

// the whole page on a screen, in a language, with the fixtures above
async function openScreen(view, { lang = 'en', agents = AGENTS(), skills = SKILLS() } = {}) {
  const { loadPage, settle } = require('@craftorio/ui-kit/test/agent-chat-page-harness');
  const page = await loadPage({ api: { listAgents: async () => agents, listSkills: async () => skills } });
  page.run(`I18n.setLanguage(${JSON.stringify(lang)})`);
  page.sandbox.showView(view);
  await settle(20);
  return page;
}

function isShown(el) {
  for (let cur = el; cur && cur.nodeType === 1; cur = cur.parentNode) {
    if (cur.hasAttribute('hidden') || cur.classList.contains('hidden')) return false;
    if (String(cur.style?.display || '') === 'none') return false;
  }
  return true;
}

// the text a person sees inside `root` (hidden parts skipped; `skip`: a selector of parts left out)
function visibleText(root, { skip = '' } = {}) {
  if (!root) return '';
  if (root.nodeType === 3) return root.textContent;
  if (root.nodeType !== 1 || !isShown(root) || (skip && root.matches(skip))) return '';
  return root.childNodes.map((n) => visibleText(n, { skip })).join(' ');
}

const squash = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

// a control's accessible name (aria-label, aria-labelledby, a <label>, its own text, its title)
function accessibleName(el, document) {
  const aria = el.getAttribute('aria-label');
  if (aria && aria.trim()) return squash(aria);
  const by = el.getAttribute('aria-labelledby');
  if (by) {
    const text = by.split(/\s+/).map((id) => document.getElementById?.(id) || document.querySelector(`#${id}`)).filter(Boolean).map((n) => n.textContent).join(' ');
    if (text.trim()) return squash(text);
  }
  if (['input', 'select', 'textarea'].includes(el.localName)) {
    const label = (el.id && document.querySelector(`label[for="${el.id}"]`)) || el.closest('label');
    if (label && label.textContent.trim()) return squash(label.textContent);
    return squash(el.getAttribute('title') || '');
  }
  return squash(el.textContent) || squash(el.getAttribute('title') || '');
}

const SEARCH = 'input[type="search"], [role="searchbox"], input[type="text"], input:not([type])';
// the screen's search field: a search input (or role=searchbox) with an accessible name
function searchField(page, viewSel) {
  return page.document.querySelectorAll(`${viewSel} ${SEARCH}`).find((el) => isShown(el)
    && (el.getAttribute('type') === 'search' || el.getAttribute('role') === 'searchbox')) || null;
}

const FILTER = 'button, [role="radio"], [role="tab"], input[type="radio"], input[type="checkbox"]';
// a filter control named `name` (a toggle button, a radio, a tab)
function filterControl(page, viewSel, name) {
  return page.document.querySelectorAll(`${viewSel} ${FILTER}`)
    .find((el) => isShown(el) && accessibleName(el, page.document) === name) || null;
}

// on, as a toggle button, a radio or a tab says it
function isOn(el) {
  return el.getAttribute('aria-pressed') === 'true' || el.getAttribute('aria-checked') === 'true'
    || el.getAttribute('aria-selected') === 'true' || !!el.checked;
}

// the shown element whose own text is exactly `name` (the deepest one)
function nameElement(root, name) {
  const all = root.querySelectorAll('*').filter((el) => isShown(el) && squash(el.textContent) === name);
  return all.find((el) => !el.children.some((c) => squash(c.textContent) === name)) || null;
}

// the item (row or card) `name` is drawn in: the nearest ancestor of its name holding two buttons or more
function itemOf(root, name) {
  for (let cur = nameElement(root, name); cur && cur.nodeType === 1; cur = cur.parentNode) {
    if (cur.querySelectorAll('button').length >= 2) return cur;
    if (cur === root) break;
  }
  return null;
}

// the buttons shown inside `root`, by accessible name
function buttonNames(root, document) {
  return root ? root.querySelectorAll('button').filter((b) => isShown(b) && !b.closest('[role="menu"]')).map((b) => accessibleName(b, document)) : [];
}

// the item's ⋯ menu button: the one that says it opens a menu
function menuButton(item) {
  return item ? item.querySelectorAll('button').find((b) => isShown(b) && /^(menu|true)$/.test(String(b.getAttribute('aria-haspopup')))) || null : null;
}

// the open menus' entries (role=menuitem), by accessible name, and their whole text
function openMenus(document) {
  const menus = document.querySelectorAll('[role="menu"]').filter(isShown);
  return {
    entries: menus.flatMap((m) => m.querySelectorAll('[role="menuitem"], [role="menuitemcheckbox"]')),
    text: squash(menus.map((m) => m.textContent).join(' ')),
  };
}

module.exports = {
  AGENTS, SKILLS, workflowAgent, openScreen, isShown, visibleText, squash, accessibleName,
  searchField, filterControl, isOn, nameElement, itemOf, buttonNames, menuButton, openMenus,
};
