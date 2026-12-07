// The menu's groups (#254, #386): the sidebar is grouped by kind of work, three groups with short
// titles that fit on one line: Work (Projects, Backlog, Roadmap, PRs, Releases, Runs), Automation
// (Workflows, Agents, Skills, Night watch) and More (the rest, folded until the user opens it). A
// view's `nav` entry names its group (`group: 'work'`); an entry without one stands alone (Home;
// Settings is pinned at the sidebar's bottom, `pinned: true`, view-registry.js). Everything sits by
// `order`: a group at its own, its entries by theirs inside it. A group folds, and the choice is remembered.
// No DOM here: view-registry.js draws the groups; a test feeds navLayout the views' entries.
// load: early (view-registry.js reads the groups when the views register)
// Browser: window.NavGroups; Node: module.exports.
(function (root) {
  // `collapsed: true`: folded until the user opens it (#386: More)
  const GROUPS = [
    { id: 'work', title: 'Work', order: 30 },
    { id: 'automation', title: 'Automation', order: 60 },
    { id: 'more', title: 'More', order: 100, collapsed: true },
  ];
  const COLLAPSED_KEY = 'craftorio.navCollapsed';
  // #386 the groups folded by default that the user opened
  const OPENED_KEY = 'craftorio.navOpened';
  const byOrder = (a, b) => a.order - b.order;

  /** The menu, top to bottom: a block per group that has entries (`{ group, title, order, items }`) and per entry without a group (`{ group: null, order, items: [entry] }`). */
  function navLayout(entries) {
    const groups = GROUPS.map((g) => ({ group: g.id, title: g.title, order: g.order, items: entries.filter((e) => e.group === g.id).sort(byOrder) }))
      .filter((b) => b.items.length);
    const alone = entries.filter((e) => !GROUPS.some((g) => g.id === e.group)).map((e) => ({ group: null, order: e.order, items: [e] }));
    return [...groups, ...alone].sort(byOrder);
  }

  // the ids stored under `key`, read each time: another window may have changed them
  function idsOf(storage, key) {
    try {
      const ids = JSON.parse(storage.getItem(key) || '[]');
      return Array.isArray(ids) ? ids : [];
    } catch { return []; }
  }
  function store(storage, key, ids) {
    try { storage.setItem(key, JSON.stringify(ids)); } catch { /* storage unavailable */ }
  }
  const foldedByDefault = (groupId) => !!GROUPS.find((g) => g.id === groupId)?.collapsed;

  /** True when the group is folded: folded by the user, or folded by default and not opened since. */
  const isCollapsed = (groupId, storage) => idsOf(storage, COLLAPSED_KEY).includes(groupId)
    || (foldedByDefault(groupId) && !idsOf(storage, OPENED_KEY).includes(groupId));

  /** Folds or unfolds a group, remembered in `storage`. */
  function setCollapsed(groupId, on, storage) {
    const ids = idsOf(storage, COLLAPSED_KEY).filter((id) => id !== groupId);
    if (on) ids.push(groupId);
    store(storage, COLLAPSED_KEY, ids);
    if (!foldedByDefault(groupId)) return;
    const opened = idsOf(storage, OPENED_KEY).filter((id) => id !== groupId);
    if (!on) opened.push(groupId);
    store(storage, OPENED_KEY, opened);
  }

  const api = {
    GROUPS,
    isCollapsed,
    navLayout,
    setCollapsed,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.NavGroups = api;
})(typeof window !== 'undefined' ? window : globalThis);
