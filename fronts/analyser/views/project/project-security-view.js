// @ts-check
// The Security tab's markup (#154), without state of its own: project-security.js gives it what the service
// answered and what the owner opened, and writes what it returns. The owner's approved design (2026-11-29):
// - toolbar(m): what the tools are, the last run, "Update the stale ones (n)" and "Run all";
// - first(m): before any run, a card per tool that applies (its state, what suggested it, Run or Install), then
//   the tools of the later phases as "soon";
// - tiles(counts): the open findings per severity, then new / with an issue / fixed in 30 days;
// - tools(m): the tools in one line of chips, or (open) a table grouped by category with each one's state,
//   last run and action;
// - packages(m) (#170): the packages of findings (security:packages) above the findings, the one made by hand
//   first: each with its kind, what it is about, its count of the findings still checked ("3 npm packages · 4
//   findings"), its tools, a checkbox per finding (unchecked: left out) and "Create issue and prioritize the
//   package", or (prioritized) its issue and roadmap stage, also on each of its findings. #255: its first 20
//   findings by file then line, "Show n more" / "Show less" (m.expanded), "Uncheck all" / "Check all", a subject of
//   at most 3 folders ("+ n folders", all in its tooltip), over 200 findings a hint to split it by folder; a code
//   finding with no file is labelled by its rule and title, never a bare ':line';
// - findings(m): the filters (severity, state, tool), "Create issues (n)", "Make a package (n)" (#170: of the
//   findings selected with each row's checkbox) and a row per finding: the CVSS in the
//   coloured block (an icon for a secret or a code finding), what it is, its ids, the fixed version, the tools
//   that found it, then Create issue / Create issue and prioritize, or where its issue is; open, the problem
//   and the suggested fix, the dependency path, the references and "Accept the risk" with a reason and a term.
//   #256: a code or secret finding's place ("src/a.js:12") is a button (security-finding-open, data-psec-open)
//   that opens the file read-only with its lines marked (project-security-file.js); "Show on the map"
//   (security-finding-map, data-pv-goto="code:city", data-file, data-line) keeps #155's City at the file.
// statusOf(row) is a tool's status as [text, badge class]; countTone(worst) the tab count's badge class. A
// missing tool's Install button carries its command in data-run-command (command-hint.js confirms and runs it);
// #196: a tool Craftorio downloads itself (row.installDownload) carries data-psec-download instead, with its
// progress while it runs and a failed download's error (role="alert") in the install note.
// Uses app.js globals at call time: esc, t, dateOf, fmtRelative, Select. Browser: window.ProjectSecurityView.
(() => {
  const SEVERITIES = ['critical', 'high', 'medium', 'low'];
  const STATES = ['open', 'new', 'filed', 'fixed', 'accepted'];
  const CATEGORIES = ['dependencies', 'secrets', 'platform', 'code', 'container', 'posture'];
  const RISK_DAYS = [30, 90, 180, 365];
  const ICON_SECRET = '<svg class="psec-icon" viewBox="0 0 16 16" aria-hidden="true"><circle cx="5.5" cy="10.5" r="2.5"/><path d="M7.5 8.5l5-5M10.5 5.5l1.5 1.5"/></svg>';
  const ICON_CODE = '<svg class="psec-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5"/></svg>';
  const ICON_FIXED = '<svg class="psec-icon" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>';

  const k = (key, params) => t(`project_security.${key}`, params);
  const plural = (n, key) => k(key, { count: n });
  // a date without its time, in the interface language
  const dayOf = (iso) => new Date(iso).toLocaleDateString(typeof uiLocale === 'function' ? uiLocale() : undefined);
  const isOpen = (f) => f.state === 'new' || f.state === 'known';
  const sevLabel = (s) => k(`severity_${SEVERITIES.includes(s) ? s : 'low'}`);
  // a tool's name: its own (npm audit, gitleaks), but for the two whose name is a description
  const NAMED = { 'platform-alerts': 'tool_name_platform_alerts', licenses: 'tool_name_licenses' };
  const toolName = (id, tools) => (NAMED[id] ? k(NAMED[id]) : (tools || []).find((x) => x.id === id)?.name || id);
  const sentence = (text) => String(text || '').replace(/^./, (c) => c.toUpperCase());
  // an advisory's public ids (CVE-, GHSA-, RUSTSEC-, PYSEC-, GO-...), without the platform's own alert numbers
  const publicIds = (f) => (f.ids || []).filter((id) => !/^ALERT-/.test(id));
  const mainId = (f) => publicIds(f).find((id) => id.startsWith('CVE-')) || publicIds(f).find((id) => id.startsWith('GHSA-')) || publicIds(f)[0] || f.rule || '';
  // #255: '' without a file (never a bare ':5'): target falls back to the rule
  const place = (f) => (f.file ? `${f.file}${f.line ? `:${f.line}` : ''}` : '');
  const target = (f) => (f.kind === 'dependency' ? `${f.package}${f.version ? ` ${f.version}` : ''}` : place(f) || f.rule);
  const titleOf = (f) => (f.kind === 'secret' ? k('secret_title', { rule: f.title || f.rule }) : f.title || mainId(f));
  const suggested = (row) => (row.suggestedBy === 'git' ? k('suggested_git') : row.suggestedBy || '');
  // a temporarily disabled tool (security-tools.js PAUSED) has no Run and is left out of Run all and Update
  const runnable = (row) => !row.soon && !row.paused && row.applies;
  const stale = (row) => runnable(row) && ['never', 'stale', 'failed'].includes(row.state);
  const busyRow = (row) => row.state === 'running' || row.state === 'queued';

  /** The tab count's badge class for the worst open severity. */
  const countTone = (worst) => (worst === 'critical' || worst === 'high' ? 'psec-count-high' : worst ? 'warn' : '');

  /** A tool's status → [text, badge class]. */
  function statusOf(row) {
    switch (row.state) {
      case 'soon': return [k('state_soon', { phase: row.phase }), 'psec-soon'];
      case 'paused': return [k('state_paused'), 'psec-soon'];
      case 'not_applicable': return [k('state_not_applicable'), ''];
      case 'not_installed': return [k('state_not_installed'), 'warn'];
      case 'running': return [k('state_running'), 'live'];
      case 'queued': return [k('state_queued'), ''];
      case 'failed': return [k('state_failed'), 'psec-failed'];
      // #169: the commits on the remote lead (the local main behind its remote has no new commit of its own)
      case 'stale': return [row.remoteCommitsSince ? plural(row.remoteCommitsSince, 'state_stale_remote_commits') : row.commitsSince ? plural(row.commitsSince, 'state_stale_commits') : k('state_stale'), 'warn'];
      case 'ok': return [k('state_ok'), 'cat-monitor'];
      default: return [k(row.id === 'platform-alerts' ? 'state_never_synced' : 'state_never'), ''];
    }
  }

  // a tool's action: Install (its command behind the run-command confirmation), Run, or nothing
  function actionHtml(row, m) {
    const id = esc(row.id);
    if (!runnable(row) || busyRow(row)) return '';
    if (row.state === 'not_installed') {
      // #196: Craftorio's verified download (no shell command, no confirmation), its progress while it runs
      if (row.installDownload && !row.installCommand) {
        const installing = !!m.installing?.has(row.id);
        const progress = installing ? `<span class="small muted" role="status" data-testid="security-install-progress-${id}">${k('installing')}</span>` : '';
        return `${progress}<button type="button" class="btn sm primary" data-psec-download="${id}" data-testid="security-install-${id}" ${installing ? 'disabled' : ''}>${k('install')}</button>`;
      }
      if (!row.installCommand) return '';
      return `<button type="button" class="btn sm primary" data-run-command="${esc(row.installCommand)}" data-psec-install="${id}" data-testid="security-install-${id}">${k('install')}</button>`;
    }
    const label = k(row.state === 'failed' ? 'try_again' : row.id === 'platform-alerts' ? 'sync' : 'run');
    return `<button type="button" class="btn sm${stale(row) ? ' primary' : ''}" data-psec-run="${id}" data-testid="security-run-${id}" ${m.busy ? 'disabled' : ''}>${label}</button>`;
  }

  // what is missing and how to get it, under a tool that is not installed
  function installNote(row) {
    if (row.state !== 'not_installed') return '';
    const how = row.installCommand ? '' : ` ${esc(sentence(row.installTextKey ? t(row.installTextKey) : row.installText))}`;
    // #196: a failed download's error, beside the prose and its releases link
    const error = row.installError ? ` <span class="psec-error" role="alert" data-testid="security-install-error-${esc(row.id)}">${esc(row.installError)}</span>` : '';
    return `<span class="small muted" data-testid="security-install-note-${esc(row.id)}">${k('not_found', { cli: esc(row.cli || row.name) })}${how}${error}</span>`;
  }

  const lastRunText = (row) => (row.lastRun ? `${esc(fmtRelative(row.lastRun))}${row.durationMs != null ? ` · ${k('seconds', { n: Math.max(1, Math.round(row.durationMs / 1000)) })}` : ''}` : k('never'));

  function toolbar(m) {
    const rows = (m.tools || []).filter(runnable);
    const staleCount = rows.filter((r) => ['stale', 'failed'].includes(r.state)).length;
    const runnableNow = rows.filter((r) => r.state !== 'not_installed').length;
    const lead = m.busy
      ? `<b>${k('running_lead', { done: rows.filter((r) => !busyRow(r)).length, total: rows.length })}</b><br>${k('running_hint')}`
      : !m.ran
        ? `<b>${plural(rows.length, 'first_lead')}</b> ${k('first_lead_how')}<br>${k('lead_free')}`
        : `${k('lead_free')}<br>${m.lastRun ? k('last_run', { date: esc(dateOf(m.lastRun)) }) : ''}${staleCount ? ` · ${plural(staleCount, 'stale_tools')}` : ''}`;
    return `<div class="row psec-toolbar">
      <p class="muted small psec-lead" data-testid="security-lead">${lead}</p>
      <span class="spacer"></span>
      ${m.ran ? `<button type="button" class="btn" data-psec-run-stale data-testid="security-run-stale" ${m.busy || !staleCount ? 'disabled' : ''}>${k('run_stale', { count: staleCount })}</button>` : ''}
      <button type="button" class="btn primary" data-psec-run-all data-testid="security-run-all" ${m.busy || !runnableNow ? 'disabled' : ''}>${k(m.busy ? 'running_all' : 'run_all')}</button>
    </div>`;
  }

  // ---- the tools ---------------------------------------------------------------------------------
  function toolCard(row, m) {
    const [status, cls] = statusOf(row);
    return `<li class="seed-card psec-tool-card" data-testid="security-tool-${esc(row.id)}" data-state="${esc(row.state)}">
      <div class="row seed-head"><b class="seed-name">${esc(toolName(row.id, m.tools))}</b><span class="badge ${cls}" data-testid="security-tool-status-${esc(row.id)}">${esc(status)}</span></div>
      <div class="small muted">${k(`tool_text_${row.id.replace(/-/g, '_')}`)}</div>
      <div class="small"><span class="muted">${k('suggested_by')}</span> <span class="mono">${esc(suggested(row))}</span></div>
      ${installNote(row)}
      ${row.error ? `<div class="small psec-error" role="alert">${esc(row.error)}</div>` : ''}
      <div class="row seed-actions">${actionHtml(row, m)}</div>
    </li>`;
  }

  function soonRow(row, m) {
    const [status, cls] = statusOf(row);
    return `<div class="psec-tool-row psec-dim" data-testid="security-tool-${esc(row.id)}" data-state="soon">
      <div class="psec-tool-name"><b>${esc(toolName(row.id, m.tools))}</b><span class="small">${k(`tool_text_${row.id.replace(/-/g, '_')}`)}</span></div>
      <span class="small mono text-cut" title="${esc(suggested(row))}">${esc(suggested(row))}</span>
      <span><span class="badge ${cls}">${esc(status)}</span></span><span></span><span></span>
    </div>`;
  }

  function toolRow(row, m) {
    if (row.soon) return soonRow(row, m);
    const [status, cls] = statusOf(row);
    const count = row.state === 'ok' || row.state === 'stale' ? `<span class="small muted">${plural(row.count || 0, 'tool_findings')}</span>` : '';
    return `<div class="psec-tool-row" data-testid="security-tool-${esc(row.id)}" data-state="${esc(row.state)}">
      <div class="psec-tool-name"><b>${esc(toolName(row.id, m.tools))}</b><span class="small muted">${k(`tool_text_${row.id.replace(/-/g, '_')}`)}</span></div>
      <span class="small mono text-cut" title="${esc(suggested(row))}">${esc(suggested(row))}</span>
      <span class="psec-tool-state"><span class="badge ${cls}" data-testid="security-tool-status-${esc(row.id)}">${esc(status)}</span>${count}${installNote(row)}${row.error ? `<span class="small psec-error" role="alert">${esc(row.error)}</span>` : ''}</span>
      <span class="small muted">${lastRunText(row)}</span>
      <span class="psec-tool-act">${actionHtml(row, m)}</span>
    </div>`;
  }

  const soonNames = (rows, m) => {
    const names = rows.map((r) => toolName(r.id, m.tools));
    return names.length > 3 ? k('soon_more', { names: esc(names.slice(0, 3).join(', ')), count: names.length - 3 }) : esc(names.join(', '));
  };

  // before any run: the tools that apply as cards, the later phases listed under them
  function first(m) {
    const rows = m.tools || [];
    const now = rows.filter(runnable);
    const soon = rows.filter((r) => r.soon && r.applies);
    const out = rows.filter((r) => !r.applies);
    return `<h2 class="psec-heading">${k('suggested_heading')}</h2>
      ${now.length ? `<ul class="seed-grid psec-tool-grid" data-testid="security-tool-grid">${now.map((r) => toolCard(r, m)).join('')}</ul>` : `<div class="empty-state"><b>${k('no_tool_applies')}</b><p class="muted">${k('no_tool_applies_text')}</p></div>`}
      ${soon.length ? `<h2 class="psec-heading">${k('soon_heading')}</h2><section class="card psec-tools" data-testid="security-soon">${soon.map((r) => soonRow(r, m)).join('')}</section>` : ''}
      ${out.length ? `<p class="small muted" data-testid="security-not-applicable">${k('not_applicable_list', { names: esc(out.map((r) => toolName(r.id, m.tools)).join(', ')) })}</p>` : ''}`;
  }

  function toolsSummary(rows) {
    const now = rows.filter(runnable);
    const n = (state) => now.filter((r) => r.state === state).length;
    return [
      plural(now.length, 'tools_available'),
      n('ok') ? plural(n('ok'), 'tools_ok') : '',
      n('stale') ? plural(n('stale'), 'tools_stale') : '',
      n('failed') ? plural(n('failed'), 'tools_failed') : '',
      n('not_installed') ? plural(n('not_installed'), 'tools_not_installed') : '',
      rows.filter((r) => r.soon && r.applies).length ? plural(rows.filter((r) => r.soon && r.applies).length, 'tools_soon') : '',
      rows.filter((r) => r.paused && r.applies).length ? plural(rows.filter((r) => r.paused && r.applies).length, 'tools_paused') : '',
    ].filter(Boolean).join(' · ');
  }

  function chip(row, m) {
    const [status, cls] = statusOf(row);
    const act = row.state === 'stale' || row.state === 'failed' || row.state === 'never' ? actionHtml(row, m).replace('class="btn sm primary"', 'class="link-btn small"').replace('class="btn sm"', 'class="link-btn small"') : '';
    return `<li class="psec-chip" data-testid="security-chip-${esc(row.id)}" data-state="${esc(row.state)}"><span class="psec-dot psec-dot-${esc(row.state)}" aria-hidden="true"></span><b>${esc(toolName(row.id, m.tools))}</b><span class="small badge ${cls}">${esc(status)}</span>${act}</li>`;
  }

  function tools(m) {
    const rows = (m.tools || []).filter((r) => r.applies);
    const head = `<div class="row psec-tools-head"><h3>${k('tools')}</h3><span class="small muted" data-testid="security-tools-summary">${esc(toolsSummary(rows))}</span><span class="spacer"></span>
        <button type="button" class="link-btn" data-psec-tools-toggle data-testid="security-tools-toggle" aria-expanded="${!!m.toolsOpen}">${k(m.toolsOpen ? 'tools_hide' : 'tools_show')}</button></div>`;
    if (!m.toolsOpen) {
      const soon = rows.filter((r) => r.soon);
      return `<section class="card psec-tools psec-tools-closed" data-testid="security-tools" aria-label="${k('tools')}">${head}
        <ul class="psec-chips">${rows.filter(runnable).map((r) => chip(r, m)).join('')}${soon.length ? `<li class="psec-chip psec-chip-soon">${soonNames(soon, m)} · ${k('soon')}</li>` : ''}</ul></section>`;
    }
    const groups = CATEGORIES.map((c) => [c, rows.filter((r) => r.category === c)]).filter(([, list]) => list.length);
    return `<section class="card psec-tools" data-testid="security-tools" aria-label="${k('tools')}">${head}
      <div class="psec-tool-row psec-tool-head"><span>${k('col_tool')}</span><span>${k('suggested_by')}</span><span>${k('col_state')}</span><span>${k('col_last_run')}</span><span></span></div>
      ${groups.map(([c, list]) => `<div class="psec-tool-group">${k(`category_${c}`)}</div>${list.map((r) => toolRow(r, m)).join('')}`).join('')}
    </section>`;
  }

  // ---- the numbers -------------------------------------------------------------------------------
  function tiles(counts) {
    const sev = SEVERITIES.map((s) => `<div class="card psec-tile sev-${s}" data-testid="security-tile-${s}"><span class="psec-tile-num${counts.severity[s] ? '' : ' muted'}">${counts.severity[s] || 0}</span><span class="psec-tile-label"><span class="psec-sq" aria-hidden="true"></span>${sevLabel(s)}</span></div>`).join('');
    return `<div class="psec-tiles" data-testid="security-tiles">${sev}
      <div class="card psec-tile psec-flow">
        <span class="small muted"><b class="${counts.new ? 'psec-new' : ''}">${counts.new}</b>${k('flow_new')}</span>
        <span class="small muted"><b>${counts.filed}</b>${k('flow_filed')}</span>
        <span class="small muted"><b class="${counts.fixedRecently ? 'psec-fixed' : ''}">${counts.fixedRecently}</b>${k('flow_fixed')}</span>
      </div></div>`;
  }

  // ---- the findings ------------------------------------------------------------------------------
  const inState = (f, state) => (state === 'open' ? isOpen(f) : state === 'filed' ? isOpen(f) && !!f.filed : f.state === state);
  /** The findings a filter shows: { severity: all | <severity>, state, tool: all | <tool id> }. */
  function shown(findings, filter) {
    return (findings || []).filter((f) => inState(f, filter.state) && (filter.severity === 'all' || f.severity === filter.severity) && (filter.tool === 'all' || (f.tools || []).includes(filter.tool)));
  }
  /** The open findings shown without an issue, one per group of a shared fix: what "Create issues" files. */
  function toFile(findings, filter) {
    const seen = new Set();
    return shown(findings, filter).filter((f) => isOpen(f) && !f.filed && !seen.has(f.group) && seen.add(f.group));
  }
  function filters(m) {
    const all = m.view.findings || [];
    const f = m.filter;
    const inStateList = all.filter((x) => inState(x, f.state));
    const seg = (attr, value, label, n, on) => `<button type="button" class="${on ? 'active' : ''}" ${attr}="${value}" aria-pressed="${on}">${label} <span class="mono small">${n}</span></button>`;
    const left = toFile(all, f).length;
    // #170: the findings selected in the list, made into a package by hand
    const picked = (all.filter((x) => m.selected?.has(x.id) && isOpen(x) && !x.filed)).length;
    const used = [...new Set(all.flatMap((x) => x.tools || []))];
    return `<div class="row psec-filters">
      <div class="seg sm" role="group" aria-label="${k('filter_severity')}" data-testid="security-filter-severity">
        ${seg('data-psec-sev', 'all', k('all'), inStateList.length, f.severity === 'all')}${SEVERITIES.map((s) => seg('data-psec-sev', s, sevLabel(s), inStateList.filter((x) => x.severity === s).length, f.severity === s)).join('')}</div>
      <div class="seg sm" role="group" aria-label="${k('filter_state')}" data-testid="security-filter-state">
        ${STATES.map((s) => seg('data-psec-state', s, k(`filter_${s}`), all.filter((x) => inState(x, s)).length, f.state === s)).join('')}</div>
      ${Select.markup(`data-psec-tool data-testid="security-filter-tool" aria-label="${k('filter_tool')}"`, [['all', k('all_tools')], ...used.map((id) => [id, toolName(id, m.tools)])], f.tool)}
      <span class="spacer"></span>
      <button type="button" class="btn sm" data-psec-create-all data-testid="security-create-issues" ${left && !m.creating ? '' : 'disabled'} title="${esc(left ? plural(left, 'create_issues_title') : k('create_issues_none'))}">${k('create_issues', { count: left })}</button>
      <button type="button" class="btn sm" data-psec-package-make data-testid="security-package-make" ${picked && !m.creating ? '' : 'disabled'} title="${esc(k('package_make_title'))}">${k('package_make', { count: picked })}</button>
    </div>`;
  }

  // ---- #170 the suggested packages ----------------------------------------------------------------
  // the key of the package made by hand from the findings selected in the list
  const MADE = 'made';
  const KIND_TONES = { malicious: 'psec-failed', secret: 'warn', major: 'warn', unfixed: 'warn' };
  const PACKAGE_KINDS = ['malicious', 'dependencies', 'major', 'unfixed', 'code', 'secret', 'manual'];
  const folderOf = (file) => { const s = String(file || '').replace(/\\/g, '/'); const i = s.lastIndexOf('/'); return i < 0 ? './' : `${s.slice(0, i + 1)}`; };
  const uniq = (list) => [...new Set(list.filter(Boolean))];
  // #255: a package lists its first PACKAGE_SHOWN findings until "Show n more"; over PACKAGE_SPLIT_AT it suggests
  // splitting by folder; its subject names at most SUBJECT_SHOWN folders
  const PACKAGE_SHOWN = 20;
  const PACKAGE_SPLIT_AT = 200;
  const SUBJECT_SHOWN = 3;
  // what a package is about: its dependencies, its folders, its secret's place; #255: a finding with no file by its
  // rule (never './')
  const subjectsOf = (members) => uniq(members.map((f) => (f.kind === 'dependency' ? f.package : !f.file ? f.rule : f.kind === 'secret' ? place(f) : folderOf(f.file))));
  // #255: the subject's text, cut to SUBJECT_SHOWN names and "+ n folders" ("+ n more" for dependencies)
  function subjectText(subjects, members) {
    if (subjects.length <= SUBJECT_SHOWN) return esc(subjects.join(', '));
    const rest = subjects.length - SUBJECT_SHOWN;
    const more = members.some((f) => f.kind === 'dependency') ? k('package_more', { count: rest }) : plural(rest, 'package_more_folders');
    return `${esc(subjects.slice(0, SUBJECT_SHOWN).join(', '))} ${more}`;
  }
  // #255: code and secret findings by file, then line (3 before 10); dependencies in their own order
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const byPlace = (list) => (list.some((f) => f.kind === 'dependency') ? list : [...list].sort((a, b) => cmp(String(a.file || ''), String(b.file || '')) || (Number(a.line) || 0) - (Number(b.line) || 0)));
  // #255: a finding's label in its package: its place, a file-less code finding's rule and title
  const packageLabel = (f) => (f.kind === 'dependency' || place(f) ? target(f) : uniq([f.rule, titleOf(f)]).join(' · '));
  // the tools in the order of the tool list (npm audit · OSV-Scanner)
  const toolOrder = (m) => (id) => { const i = (m.tools || []).findIndex((x) => x.id === id); return i < 0 ? 1e6 : i; };

  /** A package's count of the findings still in it: "3 npm packages · 4 findings", "1 finding". */
  function packageCount(pkg, members) {
    const findingsText = plural(members.length, 'package_count_findings');
    const deps = members.filter((f) => f.kind === 'dependency');
    if (!deps.length) return findingsText;
    const names = uniq(deps.map((f) => f.package)).length;
    const ecosystems = uniq(deps.map((f) => f.ecosystem));
    const ecosystem = pkg.ecosystem || (ecosystems.length === 1 ? ecosystems[0] : '');
    const packagesText = ecosystem ? k('package_count_packages', { count: names, ecosystem: esc(ecosystem) }) : plural(names, 'package_count_packages_any');
    return `${packagesText} · ${findingsText}`;
  }

  function packageFindingHtml(f, key, on, locked) {
    const id = esc(f.id);
    const filed = f.filed ? `<span class="mono small">${filedLabel(f.filed)}</span><span class="badge">${esc(stageText(f.filed))}</span>` : '';
    return `<li class="psec-package-finding" data-testid="security-package-finding">
      <label class="psec-package-pick"><input type="checkbox" data-psec-package-pick="${id}" data-psec-package="${esc(key)}" ${on ? 'checked' : ''} ${locked ? 'disabled' : ''} /><span class="mono text-cut" title="${esc(titleOf(f))}">${esc(packageLabel(f))}</span></label>${filed}
    </li>`;
  }

  // #255: under a package's list: "Show n more" / "Show less" (when it has more than PACKAGE_SHOWN), "Uncheck all" /
  // "Check all" on every finding of the package, folded or not (not once it is prioritized)
  function packageToolsHtml(key, all, members, open, filed, m) {
    const more = all.length > PACKAGE_SHOWN
      ? `<button type="button" class="link-btn small" data-psec-package-more="${esc(key)}" data-testid="security-package-more" aria-expanded="${open}">${open ? k('package_show_less') : k('package_show_more', { count: all.length - PACKAGE_SHOWN })}</button>`
      : '';
    const busy = !!m.creating;
    const picks = filed || all.length < 2 ? '' : `<span class="spacer"></span>
      <button type="button" class="link-btn small" data-psec-package-all="${esc(key)}" data-on="0" data-testid="security-package-uncheck-all" ${members.length && !busy ? '' : 'disabled'}>${k('package_uncheck_all')}</button>
      <button type="button" class="link-btn small" data-psec-package-all="${esc(key)}" data-on="1" data-testid="security-package-check-all" ${members.length < all.length && !busy ? '' : 'disabled'}>${k('package_check_all')}</button>`;
    return more || picks ? `<div class="row psec-package-tools-row">${more}${picks}</div>` : '';
  }

  function packageHtml(pkg, m, key, byId) {
    const all = byPlace((pkg.findingIds || []).map((id) => byId.get(id)).filter(Boolean));
    if (!all.length) return '';
    const open = !!m.expanded?.has(key);
    const listed = open ? all : all.slice(0, PACKAGE_SHOWN);
    const off = m.unselected?.get(key) || new Set();
    const filed = pkg.filed || null;
    const members = filed ? all : all.filter((f) => !off.has(f.id));
    const order = toolOrder(m);
    const tools = uniq(pkg.tools?.length ? pkg.tools : all.flatMap((f) => f.tools || [])).sort((a, b) => order(a) - order(b)).map((id) => esc(toolName(id, m.tools))).join(' · ');
    const kind = PACKAGE_KINDS.includes(pkg.kind) ? pkg.kind : 'manual';
    const subjects = subjectsOf(all);
    const split = !filed && all.length > PACKAGE_SPLIT_AT ? `<p class="small muted psec-package-split" data-testid="security-package-split">${esc(k('package_split', { count: PACKAGE_SPLIT_AT }))}</p>` : '';
    // #208: every finding of a prioritized package fixed on the base: "Fixed" instead of its stage, nothing to do
    const state = pkg.state === 'fixed'
      ? `<span class="badge cat-monitor" data-testid="security-package-state" title="${esc(k('package_fixed_title'))}">${k('package_fixed')}</span>`
      : filed ? `<span class="badge">${esc(stageText(filed))}</span>` : '';
    const right = filed
      ? `${filed.issue ? `<span class="mono small">${filedLabel(filed)}</span>` : ''}${state}`
      : `<button type="button" class="btn sm" data-psec-package-create="${esc(key)}" data-testid="security-package-create" ${members.length && !m.creating ? '' : 'disabled'} title="${esc(k('package_create_title'))}">${k('package_create')}</button>`;
    return `<li class="psec-package" data-testid="security-package" data-package="${esc(key)}" data-kind="${esc(kind)}">
      <div class="row psec-package-head">
        <span class="badge ${KIND_TONES[kind] || ''}">${k(`package_kind_${kind}`)}</span>
        <b class="mono text-cut psec-package-subject" data-testid="security-package-subject" title="${esc(subjects.join(', '))}">${subjectText(subjects, all)}</b>
        <span class="small" data-testid="security-package-count">${packageCount(pkg, members)}</span>
        <span class="small muted" data-testid="security-package-tools">${tools}</span>
        <span class="spacer"></span>
        ${right}
      </div>
      ${split}
      <ul class="psec-package-findings">${listed.map((f) => packageFindingHtml(f, key, !!filed || !off.has(f.id), !!filed || !!m.creating)).join('')}</ul>
      ${packageToolsHtml(key, all, members, open, filed, m)}
    </li>`;
  }

  /** The packages of findings (security:packages) above the findings, the one made by hand first; '' when none. */
  function packages(m) {
    const byId = new Map((m.view?.findings || []).map((f) => [f.id, f]));
    const made = m.made?.length ? packageHtml({ id: null, kind: 'manual', findingIds: m.made, filed: null }, m, MADE, byId) : '';
    const cards = (m.packages || []).map((p) => packageHtml(p, m, p.id, byId)).join('');
    if (!made && !cards) return '';
    return `<section class="card psec-packages" data-testid="security-packages" aria-label="${k('packages')}">
      <div class="row psec-packages-head"><b>${k('packages')}</b><span class="small muted text-cut" title="${esc(k('packages_note'))}">${k('packages_note')}</span></div>
      <ul class="psec-package-list">${made}${cards}</ul>
    </section>`;
  }

  function scoreHtml(f) {
    if (f.state === 'fixed') return `<div class="arch-score psec-score psec-score-off psec-fixed" title="${k('filter_fixed')}">${ICON_FIXED}</div>`;
    if (f.state === 'accepted') return `<div class="arch-score psec-score psec-score-off" title="${k('filter_accepted')}">–</div>`;
    if (f.cvss) return `<div class="arch-score psec-score" title="${k('cvss')} ${f.cvss}">${Number(f.cvss).toFixed(1)}<small>${k('cvss')}</small></div>`;
    if (f.kind === 'secret') return `<div class="arch-score psec-score" title="${k('kind_secret')}">${ICON_SECRET}</div>`;
    if (f.kind === 'code') return `<div class="arch-score psec-score" title="${k('kind_code')}">${ICON_CODE}</div>`;
    return `<div class="arch-score psec-score" title="${k('no_cvss')}">–</div>`;
  }

  /** The suggested fix of a finding, in the interface language. */
  function fixText(f) {
    if (f.kind === 'secret') return k('fix_secret');
    if (f.kind === 'code') return k('fix_code', { rule: f.rule });
    if (!f.fixedIn) return k('fix_none', { package: f.package });
    const through = (f.path || [])[0] && f.path[0] !== f.package ? ` ${k('fix_through', { parent: f.path[0] })}` : '';
    return `${k(f.version ? 'fix_upgrade' : 'fix_upgrade_to', { package: f.package, from: f.version, to: f.fixedIn })} ${k(f.major ? 'fix_major' : 'fix_no_major')}${through}`;
  }

  // the short fix on the row's second line
  function fixShort(f) {
    if (f.kind === 'dependency') return f.fixedIn ? `<span class="psec-fix">${k('fixed_in', { version: `<b class="mono">${esc(f.fixedIn)}</b>` })}${f.major ? ` <span class="badge warn">${k('major')}</span>` : ''}</span>` : `<span class="warn-text">${k('no_fix_yet')}</span>`;
    return `<span>${k(f.kind === 'secret' ? 'fix_secret_short' : 'fix_code_short')}</span>`;
  }

  const stageText = (filed) => (filed.stage ? k('stage', { stage: filed.stage }) : k('off_roadmap'));
  // #207: a private issue filed locally (`where: 'local'`) shows its own id "L-<n>", never "#<n>" (a platform number)
  const filedLabel = (filed) => {
    const model = globalThis.RoadmapModel;
    return esc(model ? model.issueLabel(model.filedRef(filed)) : `#${filed.issue ?? ''}`);
  };
  const issueLink = (filed) => (filed.issueUrl ? `<a class="mono small" href="${esc(filed.issueUrl)}" target="_blank" rel="noopener" data-testid="security-finding-issue">${filedLabel(filed)}</a>` : `<span class="mono small" data-testid="security-finding-issue">${filedLabel(filed)}</span>`);

  // #158: where a finding was filed and why (a local issue: the repository is public or its visibility unknown; an
  // advisory; the platform's issue: the repository is private); nothing for a record filed before #158
  const WHERE_KEYS = { local: { public: 'filed_local_public', unknown: 'filed_local_unknown' }, platform: { private: 'filed_platform_private', internal: 'filed_platform_internal' } };
  function filedWhere(filed) {
    const key = filed.where === 'advisory' ? 'filed_advisory' : WHERE_KEYS[filed.where]?.[filed.visibility];
    if (!key) return '';
    const said = esc(k(key));
    return `<span class="small muted psec-filed-where" data-testid="security-filed-where" title="${said}">${said}</span>`;
  }
  // an advisory's link (it has no issue), else the issue's
  const filedLink = (filed) => (filed.where === 'advisory'
    ? (filed.advisoryUrl ? `<a class="small" href="${esc(filed.advisoryUrl)}" target="_blank" rel="noopener" data-testid="security-finding-advisory">${k('advisory_link')}</a>` : '')
    : issueLink(filed));

  // the row's right side: the issue buttons, or where the issue is, or how it ended
  function whereHtml(f, m) {
    const id = esc(f.id);
    const busy = m.creating ? 'disabled' : '';
    if (f.state === 'accepted') {
      return `<span class="badge" data-testid="security-finding-accepted">${k('accepted_until', { date: esc(dayOf(f.accepted.until)) })}</span><button type="button" class="btn sm ghost" data-psec-reopen="${id}" data-testid="security-reopen">${k('reopen')}</button>`;
    }
    if (f.state === 'fixed') {
      const how = f.filed?.prState === 'merged' ? k('fixed_merged') : f.filed?.issueState === 'closed' ? k('fixed_closed') : k('fixed_gone');
      return `${f.filed ? filedLink(f.filed) : ''}<span class="badge cat-monitor" data-testid="security-finding-fixed">${how}</span>`;
    }
    if (f.filed?.where === 'advisory') return `${filedWhere(f.filed)}${filedLink(f.filed)}`;
    if (f.filed) {
      return `${filedWhere(f.filed)}${issueLink(f.filed)}<span class="badge" data-testid="security-finding-stage" title="${esc(stageText(f.filed))}">${esc(stageText(f.filed))}</span>${f.filed.stage ? '' : `<button type="button" class="btn sm" data-psec-create="${id}" data-prioritize data-testid="security-prioritize" ${busy}>${k('prioritize')}</button>`}`;
    }
    // #158: on GitHub, a private security advisory draft instead of an issue
    const advisory = m.view?.advisory ? `<button type="button" class="btn sm ghost" data-psec-create="${id}" data-advisory data-testid="security-create-advisory" ${busy} title="${esc(k('create_advisory_title'))}">${k('create_advisory')}</button>` : '';
    return `<button type="button" class="btn sm" data-psec-create="${id}" data-testid="security-create-issue" ${busy} title="${esc(k('create_issue_title'))}">${t('project_architecture.create_issue')}</button><button type="button" class="btn sm" data-psec-create="${id}" data-prioritize data-testid="security-create-issue-prioritize" ${busy} title="${esc(t('project_architecture.create_issue_prioritize_title'))}">${t('project_architecture.create_issue_prioritize')}</button>${advisory}`;
  }

  function riskForm(f, m) {
    const id = esc(f.id);
    return `<div class="arch-finding-part psec-risk" data-testid="security-risk-form">
      <label for="psec-reason-${id}"><b>${k('risk_why')}</b></label>
      <input type="text" id="psec-reason-${id}" data-psec-reason="${id}" maxlength="500" value="${esc(m.risk.reason || '')}" placeholder="${esc(k('risk_placeholder'))}" />
      <div class="row psec-risk-term"><b class="small">${k('risk_how_long')}</b>
        <div class="seg sm" role="group" aria-label="${k('risk_how_long')}">${RISK_DAYS.map((d) => `<button type="button" class="${m.risk.days === d ? 'active' : ''}" data-psec-days="${d}" aria-pressed="${m.risk.days === d}">${plural(d, 'days')}</button>`).join('')}</div></div>
      <div class="row"><span class="small muted psec-risk-note">${k('risk_note')}</span><span class="spacer"></span>
        <button type="button" class="btn sm ghost" data-psec-risk-cancel>${t('common.cancel')}</button>
        <button type="button" class="btn sm" data-psec-risk-save="${id}" data-testid="security-risk-save">${k('risk_accept')}</button></div>
      ${m.risk.error ? `<p class="small psec-error" role="alert">${esc(m.risk.error)}</p>` : ''}
    </div>`;
  }

  function detailsHtml(f, m) {
    const tools = (f.tools || []).map((id) => esc(toolName(id, m.tools))).join(' · ');
    const same = (f.tools || []).length > 1 ? ` <span class="muted">${plural(f.tools.length, 'found_same')}</span>` : '';
    const links = (f.urls || []).map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(String(u).replace(/^https?:\/\/(www\.)?/, '').split('/')[0])}${f.urls.length > 1 ? ` ${i + 1}` : ''}</a>`).join(' · ');
    /** @type {string[][]} */
    const rows = [];
    const row = (shown2, label, html) => { if (shown2) rows.push([label, html]); };
    row(f.kind === 'dependency' && (f.path || []).length, k('dependency_path'), `<span class="mono">${esc((f.path || []).join(' › '))}</span>${(f.path || []).length === 1 ? ` <span class="muted">${k('direct')}</span>` : ''}`);
    row(f.kind === 'dependency' && f.file, k('declared_in'), `<span class="mono">${esc(f.file)}</span>${f.ecosystem ? ` <span class="muted">${esc(f.ecosystem)}</span>` : ''}`);
    row(f.kind !== 'dependency' && f.commit, k('commit'), `<span class="mono">${esc(String(f.commit).slice(0, 12))}</span>`);
    row(tools, k('found_by'), `${tools}${same}`);
    row(publicIds(f).length > 1, k('ids'), `<span class="mono">${esc(publicIds(f).join(', '))}</span>`);
    row(f.firstSeen, k('first_seen'), esc(dateOf(f.firstSeen)));
    row(f.state === 'accepted', k('risk_reason'), esc(f.accepted?.reason));
    row(links, k('learn_more'), links);
    const canAccept = isOpen(f) && m.risk?.id !== f.id;
    return `<div class="psec-details" data-testid="security-finding-details">
      <div class="arch-finding-pair">
        <div class="arch-finding-part arch-problem"><b>${t('project_architecture.problem')}</b><p>${esc(titleOf(f))}</p></div>
        <div class="arch-finding-part arch-proposal"><b>${k('suggested_fix')}</b><p>${esc(fixText(f))}</p></div>
      </div>
      <dl class="psec-kv">${rows.map(([dt, dd]) => `<dt>${dt}</dt><dd>${dd}</dd>`).join('')}</dl>
      ${f.acceptedExpired ? `<p class="small warn-text" data-testid="security-risk-ended">${k('risk_ended')}</p>` : ''}
      ${m.risk?.id === f.id ? riskForm(f, m) : ''}
      ${canAccept ? `<div class="row"><span class="small muted">${k('issue_note')}</span><span class="spacer"></span><button type="button" class="btn sm ghost" data-psec-risk="${esc(f.id)}" data-testid="security-accept-risk">${k('accept_risk')}</button></div>` : ''}
    </div>`;
  }

  // #256: a code or secret finding with a file opens it in the tab's read-only file view (project-security.js
  // openFile, data-psec-open); "Show on the map" (mapHtml) keeps #155's City link
  const opensFile = (f) => (f.kind === 'code' || f.kind === 'secret') && !!f.file;
  function targetHtml(f) {
    if (!opensFile(f)) return `<span class="mono arch-target psec-target" title="${esc(target(f))}">${esc(target(f))}</span>`;
    const where = place(f);
    return `<button type="button" class="link-btn mono arch-target psec-target" data-testid="security-finding-open" data-psec-open="${esc(f.id)}" data-file="${esc(f.file)}" data-line="${esc(f.line || '')}" title="${esc(k('open_file', { place: where }))}">${esc(where)}</button>`;
  }

  // #155/#256: the Code tab's City at the finding's file (project.js onProjectNavClick reads data-file/data-line)
  const mapHtml = (f) => (opensFile(f) ? `<button type="button" class="link-btn small" data-testid="security-finding-map" data-pv-goto="code:city" data-file="${esc(f.file)}" data-line="${esc(f.line || '')}">${k('show_on_map')}</button>` : '');

  function findingHtml(f, m) {
    const open = m.open.has(f.id);
    const id = esc(f.id);
    const state = f.state === 'new' ? `<span class="badge live" data-testid="security-finding-state">${k('state_new')}</span>` : f.state === 'known' && !f.filed ? `<span class="badge" data-testid="security-finding-state">${k('state_known')}</span>` : '';
    const tools = (f.tools || []).map((t2) => esc(toolName(t2, m.tools))).join(' · ');
    // a dependency: the path when a tool gave one (npm audit), else the file that names it (go.mod, Cargo.lock...)
    const depWhere = (f.path || []).length > 1 ? esc(f.path.join(' › ')) : (f.path || []).length === 1 ? k('direct_dependency') : esc(f.file || '');
    const where = f.kind === 'dependency' ? depWhere : f.commit ? k('commit_short', { commit: esc(String(f.commit).slice(0, 7)) }) : '';
    const sev = f.state === 'fixed' || f.state === 'accepted' ? '' : ` sev-${esc(f.severity)}`;
    return `<li class="arch-finding arch-row psec-finding${sev}${isOpen(f) ? '' : ' psec-done'}" data-testid="security-finding" data-finding="${id}" data-state="${esc(f.state)}" data-severity="${esc(f.severity)}">
      ${scoreHtml(f)}
      <div class="arch-finding-body">
        <div class="arch-finding-line">
          ${isOpen(f) && !f.filed ? `<input type="checkbox" class="psec-select" data-psec-select="${id}" data-testid="security-finding-select" ${m.selected?.has(f.id) ? 'checked' : ''} aria-label="${esc(k('select_finding', { finding: target(f) }))}" />` : ''}
          ${targetHtml(f)}
          <span class="arch-finding-summary" title="${esc(titleOf(f))}">${esc(titleOf(f))}</span>
          ${state}
          <button type="button" class="link-btn small" data-psec-more="${id}" data-testid="security-finding-more" aria-expanded="${open}">${k(open ? 'less' : 'details')}</button>
          <span class="spacer"></span>
          ${whereHtml(f, m)}
        </div>
        <div class="row small muted psec-meta">
          <span class="badge psec-sev">${sevLabel(f.severity)}</span>
          ${mainId(f) ? `<span class="badge mono">${esc(mainId(f))}</span>` : ''}
          ${f.source === 'review' ? `<span class="badge" data-testid="security-finding-source" title="${esc(f.runId || '')}">${k('source_review')}</span>` : ''}
          ${fixShort(f)}
          <span data-testid="security-finding-tools">${tools}</span>
          ${where ? `<span class="mono text-cut">${where}</span>` : ''}
          ${mapHtml(f)}
        </div>
        ${open ? detailsHtml(f, m) : ''}
      </div>
    </li>`;
  }

  function emptyHtml(m) {
    const c = m.view.counts;
    if (c.open) return `<p class="small muted psec-none" data-testid="security-none-shown">${k('none_shown')}</p>`;
    if (m.filter.state !== 'open') return `<p class="small muted psec-none" data-testid="security-none-shown">${k('none_in_state')}</p>`;
    const ran = (m.tools || []).filter((r) => runnable(r) && r.lastRun).length;
    return `<div class="psec-empty" data-testid="security-empty">
      <span class="psec-empty-mark" aria-hidden="true">${ICON_FIXED}</span>
      <b>${k('empty_title')}</b>
      <p class="muted">${plural(ran, 'empty_text')} ${k('empty_not_covered')}</p>
      <div class="row">${c.fixed ? `<button type="button" class="btn sm" data-psec-state="fixed">${plural(c.fixed, 'empty_see_fixed')}</button>` : ''}${c.accepted ? `<button type="button" class="btn sm ghost" data-psec-state="accepted">${plural(c.accepted, 'empty_see_accepted')}</button>` : ''}</div>
    </div>`;
  }

  function findings(m) {
    const list = shown(m.view.findings, m.filter);
    return `<section class="card psec-findings" data-testid="security-findings" aria-label="${k('findings')}">
      ${filters(m)}
      ${m.busy ? `<p class="small muted psec-busy-note" role="status">${k('busy_note')}</p>` : ''}
      ${list.length ? `<ul class="arch-findings psec-list${m.busy ? ' psec-stale' : ''}">${list.map((f) => findingHtml(f, m)).join('')}</ul>` : emptyHtml(m)}
    </section>`;
  }

  // #169: security:run could not bring the default branch up to its remote: why, and the commit the tools read
  // (the same reasons as the Architecture report's note, project-health.js updateNoteHtml)
  function updateNote(update) {
    if (!update || update.ok) return '';
    const key = { dirty: 'update_note_dirty', diverged: 'update_note_diverged', 'other-branch': 'update_note_other_branch' }[update.reason] || 'update_note_failed';
    const text = k(key, { branch: esc(update.branch || 'main'), commit: `<span class="mono">${esc(String(update.commit || '').slice(0, 7))}</span>` });
    return `<div class="small muted psec-update-note" role="status" data-testid="security-update-note" title="${esc(update.text || '')}">${text}</div>`;
  }

  window.ProjectSecurityView = {
    countTone,
    findings,
    first,
    fixText,
    MADE,
    packages,
    RISK_DAYS,
    SEVERITIES,
    sevLabel,
    shown,
    statusOf,
    tiles,
    titleOf,
    target,
    toFile,
    toolbar,
    toolName,
    tools,
    updateNote,
  };
})();
