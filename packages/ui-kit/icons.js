// @ts-check
// The app's line icons (#343): one set, 16 px on a 16 × 16 grid, 1.5 px stroke in the current colour, so a
// screen draws its toolbar, bar, menu and selection buttons with the same icons instead of its own SVGs.
// - names() → [name]: the icons of the set (pointer, hand, desktop, tablet, phone, fit, zoom-in, zoom-out,
//   focus, chat, history, kit, more, check, freeze, play, issues, download, paperclip, share, trash, compare,
//   branch, flow, alert, close, zoom, document; #346 link, unlink, lock, pencil).
// - icon(name) → '<svg …>' markup (viewBox="0 0 16 16", width/height 16, fill="none", stroke="currentColor",
//   stroke-width="1.5", round caps and joins, aria-hidden="true": the button's text or aria-label names it);
//   an unknown name draws an empty icon of the same size (the slot keeps its place).
// Menu entries take it as `iconHtml` (menu.js). First user: the Mockups editor (fronts/plan/views/mockups/).
// Browser: window.Icons; Node: module.exports.
(function (root) {
  // each icon's inner markup, drawn on the 16 × 16 grid
  const PATHS = {
    alert: '<path d="M8 2.5 14 13H2z"/><path d="M8 6.5v3"/><path d="M8 11.5h.01"/>',
    branch: '<circle cx="4.5" cy="3.5" r="1.5"/><circle cx="4.5" cy="12.5" r="1.5"/><circle cx="11.5" cy="5.5" r="1.5"/><path d="M4.5 5v6"/><path d="M11.5 7c0 2.5-3 2.5-6.5 4"/>',
    chat: '<path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z"/>',
    check: '<path d="m3 8.5 3 3 7-7"/>',
    close: '<path d="m4 4 8 8"/><path d="m12 4-8 8"/>',
    compare: '<rect x="2" y="3" width="5" height="10" rx="1"/><rect x="9" y="3" width="5" height="10" rx="1"/>',
    desktop: '<rect x="1.5" y="2.5" width="13" height="8.5" rx="1"/><path d="M5.5 14h5"/><path d="M8 11v3"/>',
    document: '<path d="M4 1.5h5.5l3 3v10H4z"/><path d="M9.5 1.5v3h3"/><path d="M6 8.5h4.5"/><path d="M6 11h4.5"/>',
    download: '<path d="M8 2.5v8"/><path d="m4.5 7 3.5 3.5L11.5 7"/><path d="M2.5 13.5h11"/>',
    fit: '<path d="M2.5 6V2.5H6"/><path d="M10 2.5h3.5V6"/><path d="M13.5 10v3.5H10"/><path d="M6 13.5H2.5V10"/>',
    flow: '<rect x="1.5" y="2.5" width="5" height="4" rx="1"/><rect x="9.5" y="9.5" width="5" height="4" rx="1"/><path d="M4 6.5v3.5h5.5"/>',
    focus: '<path d="M2.5 5.5v-3h3"/><path d="M10.5 2.5h3v3"/><path d="M13.5 10.5v3h-3"/><path d="M5.5 13.5h-3v-3"/><circle cx="8" cy="8" r="1.5"/>',
    freeze: '<path d="M8 1.5v13"/><path d="m2.4 4.75 11.2 6.5"/><path d="m2.4 11.25 11.2-6.5"/><path d="m6.5 2.5 1.5 1.5 1.5-1.5"/><path d="m6.5 13.5 1.5-1.5 1.5 1.5"/>',
    hand: '<path d="M5.5 8.5V3.75a1.25 1.25 0 0 1 2.5 0V7.5"/><path d="M8 7V3a1.25 1.25 0 0 1 2.5 0v4.5"/><path d="M10.5 7.5V4.75a1.25 1.25 0 0 1 2.5 0V10a4.5 4.5 0 0 1-4.5 4.5H8a4 4 0 0 1-3.2-1.6L2.6 9.9a1.2 1.2 0 0 1 1.9-1.5l1 1.1"/>',
    history: '<path d="M2.5 8a5.5 5.5 0 1 0 1.6-3.9"/><path d="M2.5 2.5v3h3"/><path d="M8 5v3l2 1.5"/>',
    issues: '<circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="1.5"/>',
    kit: '<rect x="2" y="2" width="5" height="5" rx="1"/><rect x="9" y="2" width="5" height="5" rx="1"/><rect x="2" y="9" width="5" height="5" rx="1"/><path d="M11.5 9v5"/><path d="M9 11.5h5"/>',
    link: '<path d="M6.5 9.5 9.5 6.5"/><path d="M7 4.5 8.5 3a2.5 2.5 0 0 1 3.5 3.5L10.5 8"/><path d="M9 11.5 7.5 13A2.5 2.5 0 0 1 4 9.5L5.5 8"/>',
    lock: '<rect x="3" y="7" width="10" height="7" rx="1"/><path d="M5 7V5a3 3 0 0 1 6 0v2"/>',
    more: '<path d="M3.5 8h.01"/><path d="M8 8h.01"/><path d="M12.5 8h.01"/>',
    paperclip: '<path d="m13 7.5-5.3 5.3a3 3 0 0 1-4.2-4.2L9 3.1a2 2 0 0 1 2.8 2.8l-5.4 5.4a1 1 0 0 1-1.4-1.4L10 4.9"/>',
    pencil: '<path d="M10.5 2.5 13.5 5.5 5.5 13.5H2.5v-3z"/><path d="m9 4 3 3"/>',
    phone: '<rect x="4.5" y="1.5" width="7" height="13" rx="1.5"/><path d="M7.25 12.5h1.5"/>',
    play: '<path d="M4.5 2.5v11l9-5.5z"/>',
    pointer: '<path d="M3 2.5 13 7l-4.5 1.5L7 13z"/>',
    share: '<circle cx="12" cy="3.5" r="1.5"/><circle cx="4" cy="8" r="1.5"/><circle cx="12" cy="12.5" r="1.5"/><path d="m5.3 7.3 5.4-3"/><path d="m5.3 8.7 5.4 3"/>',
    tablet: '<rect x="2.5" y="1.5" width="11" height="13" rx="1.5"/><path d="M7.25 12.5h1.5"/>',
    trash: '<path d="M2.5 4.5h11"/><path d="M6 4.5V2.5h4v2"/><path d="M4 4.5l.7 9h6.6l.7-9"/>',
    unlink: '<path d="M7 4.5 8.5 3a2.5 2.5 0 0 1 3.5 3.5L10.5 8"/><path d="M9 11.5 7.5 13A2.5 2.5 0 0 1 4 9.5L5.5 8"/><path d="m2.5 2.5 11 11"/>',
    zoom: '<circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3"/>',
    'zoom-in': '<circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3"/><path d="M5 7h4"/><path d="M7 5v4"/>',
    'zoom-out': '<circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3"/><path d="M5 7h4"/>',
  };
  const OPEN = '<svg class="ui-icon" viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">';

  const names = () => Object.keys(PATHS).sort();
  const icon = (name) => `${OPEN}${PATHS[name] || ''}</svg>`;

  const api = {
    icon,
    names,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Icons = api;
})(typeof window !== 'undefined' ? window : globalThis);
