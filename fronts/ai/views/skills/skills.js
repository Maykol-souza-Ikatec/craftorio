/* global api, Menu */
// Skills screen: the skill cards (Edit, a ⋯ menu with Folder and Move to trash; a click edits it) and
// the New / Edit skill dialog (name, description, SKILL.md body). Registers itself with registerView
// (view-registry.js); uses app.js globals ($, esc, state, api, errMsg, dateOf, openModal, closeModal,
// confirmDialog).
// #409: each card says which agents use the skill ("Used by", from api.listAgents()' skills); a search
// (name, description, using agents) and a filter by use: All / Workflows (a workflow's agent uses it) /
// Mine (one of your agents uses it) / Unused. The skills carry no origin field, so the filter reads their use.
// Move to trash names the agents that use the skill. When the agents cannot be read (agents: null), the
// "Used by" line and the filter by use are hidden and a note says the use is unknown.
// The search/filter bar and the ⋯ menu binding come from window.ListBar (views/agents/agents.js).

const skillsView = { query: '', origin: 'all', menu: null, agents: [], binding: null };
const SKILL_ORIGINS = ['all', 'workflows', 'mine', 'unused'];
// the agents (and workflow agents) that list a skill by its id; [] when the agents could not be read
const skillUsers = (s) => (skillsView.agents || []).filter((a) => (a.skills || []).includes(s.id));
function skillMatches(s) {
  const users = skillUsers(s);
  const origin = skillsView.origin;
  if (origin === 'workflows' && !users.some((a) => a.workflow)) return false;
  if (origin === 'mine' && !users.some((a) => !a.workflow && !a.system)) return false;
  if (origin === 'unused' && users.length) return false;
  const q = skillsView.query.trim().toLowerCase();
  return !q || [s.name, s.id, s.description, ...users.map((a) => a.name)].some((x) => String(x || '').toLowerCase().includes(q));
}
const skillUserName = (a) => (a.workflow ? `${a.name} (${a.workflow.name})` : a.name);

async function refreshSkills() {
  [state.skills, skillsView.agents] = await Promise.all([api.listSkills(), api.listAgents().catch(() => null)]);
  skillsView.menu = null;
  renderSkillList();
}

function renderSkillList() {
  const box = $('#skills-list');
  if (!box) return;
  skillsView.binding?.close();
  skillsView.binding = null;
  const known = skillsView.agents != null;
  if (!known) skillsView.origin = 'all';
  $('[data-testid="skills-origin-filter"]')?.classList.toggle('hidden', !known);
  $('#skills-usage-unknown')?.classList.toggle('hidden', known);
  if (!state.skills.length) {
    box.innerHTML = `<div class="empty-state"><b>${t('skills.no_skills_yet')}</b><p class="muted">${t('skills.skills_are_reusable_instructions_skill_md')}</p><button class="btn primary" id="empty-new-skill">${t('skills.new_skill')}</button></div>`;
    $('#empty-new-skill').onclick = () => openSkillModal(null);
    return;
  }
  const shown = state.skills.filter(skillMatches);
  box.innerHTML = shown.length ? shown.map(skillCard).join('')
    : `<div class="empty-state" data-testid="skills-no-match"><b>${t('skills.no_skill_matches')}</b><p class="muted">${t('skills.change_the_search_or_the_filter')}</p></div>`;
  box.querySelectorAll('.card[data-id]').forEach((c) => (c.onclick = (e) => {
    const s = state.skills.find((x) => x.id === c.dataset.id);
    if (e.target.closest('.ui-menu')) return; // the menu's own click (bindMenu's onPick)
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'menu') {
      e.stopPropagation();
      skillsView.menu = skillsView.menu === s.id ? null : s.id;
      return renderSkillList();
    }
    return skillAct(s, act);
  }));
  skillsView.binding = window.ListBar.bindCardMenu({
    box, menuSelector: '.skill-menu[role="menu"]', cardSelector: '.card[data-id]', view: skillsView, render: renderSkillList,
    pick: (id, act) => skillAct(state.skills.find((x) => x.id === id), act),
  });
}

function skillCard(s) {
  const users = skillUsers(s);
  const open = skillsView.menu === s.id;
  const label = t('skills.more_actions_for_name', { name: s.name });
  const usedBy = users.length
    ? `<span title="${esc(users.map(skillUserName).join(', '))}">${esc(t('skills.used_by_names', { names: users.slice(0, 3).map((a) => a.name).join(', ') }))}${users.length > 3 ? ` +${users.length - 3}` : ''}</span>`
    : `<span class="badge">${t('skills.unused')}</span>`;
  const meta = [s.updatedAt && t('skills.updated_date', { date: dateOf(s.updatedAt) }), s.files?.length && t('skills.more_files', { count: s.files.length })].filter(Boolean).join(' · ');
  return `
    <div class="card clickable" data-id="${esc(s.id)}" data-testid="skill-card">
      <div class="card-head">
        <span class="card-icon bolt"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></svg></span>
        <b class="card-title mono">${esc(s.name)}</b>
      </div>
      <p class="muted small clamp">${esc(s.error ? t('skills.error_error', { error: s.error }) : s.description || t('skills.no_description'))}</p>
      ${skillsView.agents ? `<p class="muted small skill-used-by" data-testid="skill-used-by">${usedBy}</p>` : ''}
      <div class="card-actions">
        <span class="muted small">${esc(meta)}</span>
        <span class="spacer"></span>
        <button class="btn sm" type="button" data-act="edit" data-testid="skill-edit">${t('skills.edit')}</button>
        <span class="agent-menu-wrap"><button class="btn sm ghost" type="button" data-act="menu" data-testid="skill-card-menu" aria-haspopup="menu" aria-expanded="${open}" aria-label="${esc(label)}" title="${esc(t('skills.more_actions'))}">⋯</button>${
  open ? Menu.menuHtml([
    { id: 'open', label: t('skills.folder'), testid: 'skill-menu-folder' },
    { divider: true },
    { id: 'remove', label: t('skills.move_to_trash'), danger: true, testid: 'skill-menu-remove' },
  ], { className: 'skill-menu', label }) : ''}</span>
      </div>
    </div>`;
}

async function skillAct(s, act) {
  if (!s) return undefined;
  if (act === 'open') return api.openPath(s.path);
  if (act === 'remove') {
    const users = skillUsers(s);
    const text = users.length
      ? t('skills.move_the_skill_name_used_by', { name: s.name, names: users.map(skillUserName).join(', ') })
      : t('skills.move_the_skill_name_to_the', { name: s.name });
    if (await confirmDialog(t('skills.remove_skill'), text, t('skills.move_to_trash'))) { await api.removeSkill(s.id); refreshSkills(); }
    return undefined;
  }
  return openSkillModal(s);
}

const skillsFilterBarHtml = () => `${window.ListBar.listBarHtml({
  prefix: 'skills', search: t('skills.search_skills'), group: t('skills.used_by'), origins: SKILL_ORIGINS, view: skillsView,
  labelOf: (o) => t(`skills.origin_${o}`),
})}
        <p id="skills-usage-unknown" class="muted small hidden" role="status" data-testid="skills-usage-unknown">${t('skills.usage_unavailable')}</p>`;
const bindSkillsFilterBar = () => window.ListBar.bindListBar({ prefix: 'skills', view: skillsView, render: renderSkillList });

let editingSkill = null;
function openSkillModal(s) {
  editingSkill = s;
  $('#skill-modal-title').textContent = s ? s.name : t('skills.new_skill');
  $('#sk-name-field').classList.toggle('hidden', !!s);
  $('#sk-name').value = '';
  $('#sk-description').value = s?.description || '';
  $('#sk-body').value = s?.body ?? '# Instructions\n\n- \n';
  $('#btn-sk-folder').classList.toggle('hidden', !s);
  $('#btn-sk-folder').onclick = () => s && api.openPath(s.path);
  $('#sk-error').textContent = '';
  openModal('#skill-modal');
  (s ? $('#sk-description') : $('#sk-name')).focus({ preventScroll: true });
}

async function saveSkill(e) {
  e.preventDefault();
  const data = { name: $('#sk-name').value, description: $('#sk-description').value, body: $('#sk-body').value };
  try {
    if (editingSkill) await api.saveSkill(editingSkill.id, data);
    else await api.createSkill(data);
    closeModal('#skill-modal');
    refreshSkills();
  } catch (err) {
    $('#sk-error').textContent = errMsg(err);
  }
}

registerView({
  id: 'skills',
  nav: { label: 'Skills', order: 80, group: 'ai', icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 4 14h7l-1 8 9-12h-7z" /></svg>' },
  markup: () => `
      <section id="view-skills" class="view hidden">
        <div class="page-head">
          <div>
            <h1>${t('skills.skills')}</h1>
            <p class="muted small">${t('skills.one_folder_per_skill_with_a')} <span class="mono">${t('skills.skill_md')}</span> ${t('skills.claude_code_format_in')} <span id="skills-dir" class="mono"></span></p>
          </div>
          <div class="row">
            <button id="btn-skills-folder" class="btn ghost">${t('skills.open_folder')}</button>
            <button id="btn-new-skill" class="btn primary">${t('skills.new_skill')}</button>
          </div>
        </div>
        ${skillsFilterBarHtml()}
        <div id="skills-list" class="card-grid"></div>
      </section>`,
  modals: () => `
  <div id="skill-modal" class="modal hidden">
    <form id="skill-form" class="modal-card wide">
      <h3 id="skill-modal-title">${t('skills.new_skill')}</h3>
      <div class="field" id="sk-name-field">
        <label for="sk-name">${t('skills.name')} <span class="req">*</span></label>
        <input type="text" id="sk-name" name="name" placeholder="${t('skills.e_g_code_review_checklist')}" />
      </div>
      <div class="field">
        <label for="sk-description">${t('skills.description')} <span class="muted">${t('skills.when_the_agent_should_use_the')}</span></label>
        <input type="text" id="sk-description" name="description" />
      </div>
      <div class="field">
        <label for="sk-body">${t('skills.instructions_markdown')}</label>
        <textarea id="sk-body" name="body" rows="14" class="mono"></textarea>
      </div>
      <p id="sk-error" class="error small"></p>
      <div class="modal-actions">
        <button type="button" id="btn-sk-folder" class="btn ghost hidden">${t('skills.open_folder')}</button>
        <span class="spacer"></span>
        <button type="button" id="btn-sk-cancel" class="btn ghost">${t('common.cancel')}</button>
        <button type="submit" class="btn primary">${t('common.save')}</button>
      </div>
    </form>
  </div>`,
  mount() {
    $('#btn-new-skill').onclick = () => openSkillModal(null);
    $('#btn-skills-folder').onclick = () => api.openPath(state.ws.skills);
    bindSkillsFilterBar();
    $('#skill-form').onsubmit = saveSkill;
    $('#btn-sk-cancel').onclick = () => closeModal('#skill-modal');
  },
  show: refreshSkills,
});
