// @ts-check
// #388 the lab panel: what view-registry.js's showView draws in place of a lab screen (#215, a view's
// `nav.lab: true`) opened while Developer mode is off, from a Home card, a notification or a deep
// link. It shows the screen's title with the LAB badge, "Lab screen: not finished yet", a primary
// "Turn on Developer mode" button (saves the setting like Settings' switch, then applyDeveloperMode
// opens the asked screen without a reload) and a link to Settings › Advanced. One section,
// #view-lab-locked in main.content, made on first use and drawn again for each screen and language.
// Uses app.js's t, esc, errMsg, state, api, showView, showToast, applyDeveloperMode, labScreenBlocked
// and labHiddenReason, view-registry.js's LAB_BADGE and settings.js's showSettingsTab.

(/** @param {any} root */ function (root) {
  let section = null;

  function markup(view) {
    const key = `nav.${view}`;
    const name = t(key) !== key ? t(key) : view;
    return `<div class="lab-locked" data-testid="lab-locked" data-lab-view="${esc(view)}">
      <h2 class="lab-locked-title">${esc(name)} ${window.ViewRegistry?.LAB_BADGE || ''}</h2>
      <p class="lab-locked-note">${esc(t('settings.execution.developer_lab_panel_note'))}</p>
      <p class="lab-locked-help">${esc(labHiddenReason(view))}</p>
      <div class="lab-locked-actions">
        <button type="button" class="btn primary" data-testid="lab-locked-enable">${esc(t('settings.execution.developer_lab_turn_on'))}</button>
        <button type="button" class="link-btn" data-testid="lab-locked-settings">${esc(t('settings.execution.developer_lab_open_settings', { tab: t('settings.tabs.advanced') }))}</button>
      </div>
    </div>`;
  }

  // the panel's button: the setting saved like Settings' switch (settings.js), then the asked screen opens
  async function turnOn() {
    try {
      state.settings = await api.setSettings({ developerMode: true });
      applyDeveloperMode();
    } catch (e) { showToast(t('settings.execution.developer_lab_turn_on'), errMsg(e)); }
  }

  function draw(view) {
    if (!section) {
      section = document.createElement('section');
      section.id = 'view-lab-locked';
      section.className = 'view hidden';
      document.querySelector('main.content')?.appendChild(section);
    }
    section.innerHTML = markup(view);
    section.querySelector('[data-testid="lab-locked-enable"]').onclick = () => turnOn();
    section.querySelector('[data-testid="lab-locked-settings"]').onclick = () => { showView('settings'); window.showSettingsTab?.('advanced'); };
  }

  /** Shows the panel for the lab screen `view`, or hides it (`view` null). */
  function toggle(view) {
    if (view) draw(view);
    section?.classList.toggle('hidden', !view);
  }

  // the panel follows the interface language (#329)
  window.I18n?.onChange?.(() => { if (state.view && labScreenBlocked(state.view)) draw(state.view); });

  root.LabPanel = { toggle };
})(window);
