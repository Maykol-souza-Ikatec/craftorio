// @ts-check
// The page's shared helpers (design kit, #245): what every layer above uses, so none of them reads the
// frame (app.js) for it.
// load: early (the helpers exist before app.js and the views)
// - `$` (the document's querySelector) and `esc` (the five HTML characters; null and undefined read as '');
// - numbers, costs, durations and dates in the interface language (#329, shared/i18n.js; English stays
//   en-US) and in the workspace's time zone (#273, shared/time-zone.js);
// - errMsg: an error as people read it (the IPC prefix dropped; a channel the running process lacks
//   says the app needs a restart, #83, and shows the code banner);
// - the modal helpers and the confirm dialog (#confirm-modal).
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// numbers, costs and dates in the interface language (#329, shared/i18n.js); English stays en-US
const uiLocale = () => { const l = window.I18n?.getLanguage(); return !l || l === 'en' ? 'en-US' : l; };
const fmtNum = (n) => (n || 0).toLocaleString(uiLocale());
// #387: every amount through I18n.formatCost (US$, in the interface language)
const fmtCost = (n, approx = false) => (n == null ? '—' : `${approx ? '≈ ' : ''}${window.I18n.formatCost(n, uiLocale(), 4)}`);
function fmtDur(ms) {
  if (ms == null) return '—';
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}h${String(m).padStart(2, '0')}m` : m ? `${m}m${String(r).padStart(2, '0')}s` : `${r}s`;
}
// in the workspace's time zone (#273, time-zone.js); TimeZone.titleOf names the zone for a tooltip
const timeOf = (iso) => new Date(iso).toLocaleTimeString(uiLocale(), { timeZone: TimeZone.current() });
const dateOf = (iso) => new Date(iso).toLocaleString(uiLocale(), { dateStyle: 'short', timeStyle: 'short', timeZone: TimeZone.current() });
// how long ago, in the interface language: just now, N min ago, N h ago, else the local date
function fmtRelative(iso) {
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (!Number.isFinite(s)) return '';
  if (s < 60) return t('common.ago_now');
  if (s < 3600) return t('common.ago_minutes', { n: Math.floor(s / 60) });
  if (s < 86400) return t('common.ago_hours', { n: Math.floor(s / 3600) });
  return new Date(iso).toLocaleDateString(uiLocale(), { timeZone: TimeZone.current() });
}
// A channel or method the running main process (or server) doesn't have: the code on disk is newer
// than the process (#83). The error says so and the restart banner shows.
const NEEDS_RESTART = 'This feature needs an app restart (the app was updated while running).';
const missingChannel = (msg) => /No handler registered for '|Unknown channel: |\bapi\.\w+ is not a function/.test(msg);
const errMsg = (e) => {
  const msg = String(e?.message || e);
  if (missingChannel(msg)) { window.showCodeBanner?.(); return NEEDS_RESTART; }
  return msg.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
};

// #389: the shared dialog (dialog.js): one overlay at a time, the focus moved in, held and given back, Esc closes
function openModal(sel, opts) { window.Dialog ? window.Dialog.open($(sel), opts) : $(sel).classList.remove('hidden'); }
function closeModal(sel) { window.Dialog ? window.Dialog.close($(sel)) : $(sel).classList.add('hidden'); }

// `tone: 'primary'`: an accent yes button for an action that destroys nothing (red stays for deletes and stops); `command`: shown
// as code under the message. The default look is restored on close: other dialogs fill this modal themselves (project-remove.js)
function confirmDialog(title, message, yes = t('common.confirm'), { tone = 'danger', command = '' } = {}) {
  // #511: a named-choice question still open (kept-work-dialog.js) takes its buttons away first
  window.Actions?.call('cancelChoiceDialog');
  const yesBtn = $('#btn-confirm-yes');
  const look = (primary, text) => { yesBtn.classList.toggle('danger-solid', !primary); yesBtn.classList.toggle('primary', primary); $('#confirm-command').textContent = text; $('#confirm-command').classList.toggle('hidden', !text); };
  $('#confirm-title').textContent = title; $('#confirm-message').textContent = message;
  $('#confirm-details').classList.add('hidden');
  yesBtn.textContent = yes; look(tone === 'primary', command);
  openModal('#confirm-modal');
  return new Promise((resolve) => {
    const done = (answer) => { closeModal('#confirm-modal'); look(false, ''); resolve(answer); };
    yesBtn.onclick = () => done(true); $('#btn-confirm-no').onclick = () => done(false);
  });
}
