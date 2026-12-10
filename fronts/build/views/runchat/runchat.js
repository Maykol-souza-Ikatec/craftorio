// Run chat: any workflow run as a conversation (RunChatModel in run-chat-model.js), live or
// replayed from its events.jsonl. Agents get their robot (robots.js) by provider and model, every message on the
// left and the orchestrator's plain lines folded (groupSystemLines; the redesign of 2026-11-28), fan-out
// steps sit side by side, human gates are answered inline (never automatically). Opened from the
// runs lists ("Open chat"), the Backlog and the Run screen's Chat tab, and by every way of opening a
// run while Chat is the remembered run view (showRun in app.js). Its header is the same tab row as
// the Run screen's (#410, #407: Summary · Artifacts · Sessions · Events · Chat · 3D first, in the same place; the
// first four open the Run screen on that tab, their aria-controls naming its tabpanels), then the title, status,
// cost, Run folder and Stop. A run always
// opens at its latest message; "Jump to latest" shows while scrolled up.
// Write & Review and AI Arena runs keep their own chat screens (openChatFor routes them).
// Registers itself with registerView; its mount also wires the Run screen's Chat button.
// load: after views/runchat/run-chat-model.js views/run/run.js (RunChatModel as it loads, #run-mode-chat in its mount)
(() => {
  const $c = (sel) => document.querySelector(sel);
  const { RunChatModel, splitAnswer, providerType } = window.RunChatModel;
  const md = (t) => (typeof markdownHtml === 'function' ? markdownHtml(t) : `<pre>${esc(t)}</pre>`);
  const clock = (ts) => new Date(ts || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', timeZone: TimeZone.current() });
  const fmtK = (n) => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n || 0));
  const fmtSecs = (ms) => (ms >= 60000 ? `${Math.floor(ms / 60000)}m ${String(Math.round((ms % 60000) / 1000)).padStart(2, '0')}s` : `${Math.round((ms || 0) / 1000)}s`);
  const DOING = { thinking: 'runchat.doing_thinking', reading: 'runchat.doing_reading', writing: 'runchat.doing_writing' };

  // a run's model, with the user's prices (Usage › Prices) as on the Run screen (#117)
  const newModel = () => new RunChatModel({ prices: typeof state === 'undefined' ? null : state.usage?.prices });
  // openLogs / tails (#795): the orchestrator messages whose log tail is expanded, and the tails read
  // html / pending (#206): the last html drawn per item, the items changed since the last frame
  let chat = { model: newModel(), runId: null, live: false, follow: false, loading: false, buffer: [], openLogs: new Set(), tails: new Map(), html: new Map(), pending: new Set() };

  // ---------------------------------------------------------------- avatars
  const isSupervisor = (agent) => /^_?supervisor$/.test(agent || '');
  // Each agent keeps one colour through the chat (the supervisor has its own): its role's fixed
  // colour, or the workflow's `color` (#224, agent-colors.js); the name hash only for other agents.
  const agentDef = (agent) => AgentColors.defIn(state.workflows, chat.model.run?.workflow, agent);
  const agentColor = (agent) => AgentColors.colorFor(agent, agentDef(agent));
  const colorStyle = (agent) => (isSupervisor(agent) ? '' : ` style="--rc-agent:${agentColor(agent)}"`);
  // the colour its robot is painted in (#227), as #RRGGBB
  const paintOf = (agent) => AgentColors.hexFor(agent, agentDef(agent));
  const nameOf = (agent) => (isSupervisor(agent) ? 'Supervisor' : chat.model.nameOf(agent));
  // Robots face the centre of the screen (as in Write & Review and AI Arena): one on the left
  // looks right (mirrored), one on the right looks left. The supervisor sits on the left.
  function robot(who, st = 'idle', opts = {}) {
    const mirror = isSupervisor(who.agent) || who.side !== 'right';
    if (isSupervisor(who.agent)) return Robots.svg('supervisor', st, { mirror, ...opts });
    // a look saved for this workflow's agent in Agents, else the provider's robot painted in the
    // agent's colour (#227): the emblem and the plaque keep the provider
    const saved = window.AgentLooks?.forWorkflow(chat.model.run?.workflow, who.agent);
    const variant = saved || Robots.variantFor(providerType(who.provider, who.model), who.model || '');
    const color = !saved && window.AgentColors ? paintOf(who.agent) : undefined;
    return Robots.svg(variant, st, { plaque: who.model ? Robots.plaqueFor(who.model) : undefined, mirror, ...(color ? { color } : {}), ...opts });
  }
  // #117: no brand on the avatar ("CHATGPT" on a Codex turn): the turn's tag names the CLI and model
  // #206: drawn once per agent and look, as SPEAKERS (Robots.svg makes new ids on every call, so a message
  // redrawn with a new drawing would never read the same); emptied when a look changes (robots:changed) and when
  // a run is opened (reset)
  const AVATARS = new Map();
  const avatar = (who) => {
    const key = [chat.model.run?.workflow, who.agent, who.provider, who.model, who.side].join('|');
    if (!AVATARS.has(key)) AVATARS.set(key, `<span class="duo-robot still" aria-hidden="true">${robot(who, 'idle', { bubble: false, brand: false })}</span>`);
    return AVATARS.get(key);
  };

  // The hover card of an agent: provider, model and effort as recorded in the run, its session mode and turn.
  // the CLI's short name ("Claude"), from the provider registry through run-chat-model.js
  const PROVIDERS = { shortName: providerType.short };
  const MODES = { persistent: 'persistent session', ephemeral: 'new session every turn', handoff: 'new session with a handoff note' };
  function cardLines(who) {
    const provider = `${PROVIDERS.shortName(who.provider, who.model) || who.provider || 'Unknown provider'}${who.provider === 'mock' ? ' (simulated)' : ''}`;
    const first = [provider, who.model ? Robots.plaqueFor(who.model) : '', who.effort ? `effort ${who.effort}` : ''].filter(Boolean).join(' · ');
    const second = [MODES[who.mode] || '', who.turn ? `turn ${who.turn}` : ''].filter(Boolean).join(' · ');
    return [first, second].filter(Boolean);
  }
  function agentAvatar(who) {
    const lines = cardLines(who);
    return `<span class="rc-who" tabindex="0" aria-label="${esc(`${nameOf(who.agent)}: ${lines.join(', ')}`)}">${avatar(who)}</span>
      <span class="rc-card" role="tooltip">${lines.map((l) => `<span>${esc(l)}</span>`).join('')}<span class="mono muted">${esc(who.agent)}</span></span>`;
  }
  // #245: a step by its readable name, its id in the tooltip
  // (a run recorded without them: its workflow's own `display` names, as the Run screen's progress)
  // #41: with WorkflowInputs (the app), the Run screen's names: recorded and the workflow's (a repository one too)
  // in the interface language (runStepNames), from the shell's run (it has the projectId), else the chat model's
  const workflowStepNames = () => {
    if (typeof WorkflowInputs === 'object') return WorkflowInputs.runStepNames(state.runs?.get?.(chat.runId)?.run ?? chat.model.run, state.workflows);
    const wf = (state.workflows || []).find((w) => w && (w.file === chat.model.run?.workflow || w.name === chat.model.run?.workflow));
    return wf ? Object.fromEntries((wf.steps || []).filter((s) => s.display).map((s) => [s.id, s.display])) : null;
  };
  const stepName = (stepId) => (!stepId ? '' : chat.model.run?.stepNames && typeof WorkflowInputs !== 'object' ? chat.model.stepName(stepId) : displayName(stepId, workflowStepNames()));
  const stepTag = (stepId, visit, sub) => `<span class="rc-step" data-testid="run-chat-step" title="${esc(`Step ${stepId || ''}`.trim())}">${esc(stepName(stepId))}${sub ? ` · ${esc(sub)}` : ''}${visit > 1 ? t('runchat.visit_visit', { visit }) : ''}</span>`;

  // ---------------------------------------------------------------- the mould (#201)
  // Every message is the same mould (the owner's Claude Design proposal of 2026-11-29): an avatar column
  // (48px) and a bubble of the same width (up to 980px, runchat.css), its header the author's name in their
  // colour · chips · state · time on the right, a left border in the author's colour. The authors: an agent
  // (its robot), the orchestrator (the 3D view's console), a question for you (the gate's person, amber) and
  // you (the same person, blue), each drawn by Robots.speaker once and reused.
  const SPEAKERS = {};
  const speakerAvatar = (kind) => `<span class="rc-av" aria-hidden="true">${(SPEAKERS[kind] ||= window.Robots?.speaker?.(kind) || '')}</span>`;
  const SPEAKER_NAME = { orchestrator: 'runchat.orch_label', ask: 'runchat.question_for_you', you: 'runchat.you' };
  // who: orchestrator | ask | you | supervisor; cls: the root's own classes (its state: warn, fail, ok, waiting);
  // attrs: its data-item, data-testid…; head: the chips and pills after the name; body: the bubble under the header
  function mould({ who, cls = '', attrs = '', avatar, name, head = '', time, body = '', bubble = '' }) {
    return `<div class="rc-m rc-m-${who}${cls ? ` ${cls}` : ''}" data-speaker="${who}" ${attrs}>${avatar ?? speakerAvatar(who)}<div class="rc-b${bubble ? ` ${bubble}` : ''}">
      <div class="rc-h"><b class="rc-author">${name ?? t(SPEAKER_NAME[who])}</b>${head}<time>${time}</time></div>${body}</div></div>`;
  }
  // "a → b · cond" with its target in the accent (an orchestrator line, already escaped)
  const lineHtml = (text) => esc(text).replace(/^(↺ )?(\S+) → (\S+)/, '$1$2 <span class="to">→ $3</span>');

  // ---------------------------------------------------------------- items → HTML
  function turnHtml(it) {
    const { prose, json, decisions } = splitAnswer(it.text);
    let body = prose ? md(prose) : '';
    if (!body && json) body = `<pre class="rc-json">${esc(json)}</pre>`;
    if (!body) body = `<p class="muted small">${t('runchat.no_text')}</p>`;
    const extras = [];
    if (json && prose) extras.push(`<details class="rc-more"><summary>${t('runchat.structured_answer')}</summary><pre class="rc-json">${esc(json)}</pre></details>`);
    if (decisions) extras.push(`<details class="rc-more"><summary>${t('runchat.decision_log')}</summary><pre class="rc-json">${esc(decisions)}</pre></details>`);
    if (it.handoff) extras.push(`<details class="rc-more"><summary>${t('runchat.handoff_note')}</summary><div class="rc-body md">${md(it.handoff)}</div></details>`);
    const tools = it.activity.filter((a) => a.kind === 'tool');
    const thinking = it.activity.filter((a) => a.kind === 'thinking');
    if (it.activity.length) {
      const subagents = tools.filter((a) => a.subagent).length;
      const what = [tools.length ? t('runchat.tool_calls_count', { count: tools.length }) : '', subagents ? t('runchat.sub_agents_count', { count: subagents }) : '', thinking.length ? t('runchat.thinking') : ''].filter(Boolean).join(' · ');
      // a sub-agent call shows its type and description, not its whole prompt
      const toolHtml = (a) => (a.subagent
        ? `<li class="rc-subagent${a.error ? ' err' : ''}"><b class="mono">${esc(a.name)}</b> <span class="tag">${esc(a.subagent.type)}</span> ${esc(a.subagent.description)}</li>`
        : `<li class="${a.error ? 'err' : ''}"><b class="mono">${esc(a.name)}</b> <span class="mono muted">${esc(a.input)}</span></li>`);
      // #201: "What the agent did (N actions)", the counts in its tooltip
      extras.push(`<details class="rc-more rc-activity"><summary title="${esc(what)}">${t('runchat.agent_did', { count: it.activity.length })}</summary><ol>${it.activity.map((a) => (a.kind === 'tool'
        ? toolHtml(a)
        : `<li class="think"><i>${esc(a.text)}</i></li>`)).join('')}</ol></details>`);
    }
    // context window: at the first request of the turn → its largest request (a fresh session starts small)
    // #387: in the interface language, the cost through I18n.formatCost
    const ctx = it.context?.peak ? ` · ${t(it.fresh ? 'runchat.context_fresh' : 'runchat.context', { start: fmtK(it.context.start), peak: fmtK(it.context.peak) })}` : '';
    const foot = it.durationMs ? `${t('arena.tokens_in_out', { input: fmtK(it.tokensIn), output: fmtK(it.tokensOut) })}${ctx} · ${showsTokens() ? fmtTokCost(it.tokens || 0) : it.costUnknown ? esc(t('run_list.cost_unknown')) : I18n.formatCost(it.cost)} · ${fmtSecs(it.durationMs)}` : '';
    // the redesign (2026-11-28, the owner's choice): every message on the left, one column to read down, each
    // agent keeping its robot and colour (the model's `side` no longer moves it); #201: in the mould
    return `<div class="rc-msg rc-left rc-m rc-m-agent" data-speaker="agent" data-testid="run-chat-turn" data-agent="${esc(it.agent)}" data-item="${it.id}"${colorStyle(it.agent)}>${agentAvatar({ ...it, side: 'left' })}<div class="rc-b">
      <div class="rc-h"><b class="rc-name rc-author" title="${esc(it.agent)}">${esc(nameOf(it.agent))}</b>${isSupervisor(it.agent) ? '' : AgentColors.roleChip(it.agent, agentDef(it.agent))}${it.model ? turnModelTag(it) : ''}${stepTag(it.stepId, it.visit, it.sub)}<time>${clock(it.ts)}</time></div>
      <div class="rc-body md">${body}</div>${extras.join('')}${foot ? `<div class="duo-foot">${esc(foot)}</div>` : ''}</div></div>`;
  }
  // #262: the provider and the model that answered the turn (a simulated one: its workflow provider)
  function turnModelTag(it) {
    const id = it.simulates || (it.provider === 'mock' ? '' : it.provider);
    // #117: the CLI's name ("Codex · gpt-6-luna"), never the account type nor the robot's brand
    const provider = id ? PROVIDERS.shortName(id, it.model) || id : '';
    return `<span class="tag" data-testid="run-chat-turn-model" data-step="${esc(it.stepId || '')}"${it.simulates ? ` title="${t('runchat.simulated_no_model_was_called')}"` : ''}>${esc([provider, it.model].filter(Boolean).join(' · '))}</span>`;
  }
  // #262: an agent's provider out of credits (or past its usage limit): the turn moved on to the next one
  const fallbackEntry = (entry) => String(entry || '').replace(':', ' · ');
  // #312: a reset time as "Oct 26, 15:00" in the app's time zone
  const untilText = (iso) => new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: TimeZone.current() });
  const withUntil = (key, it, params) => t(it.until ? `${key}_until` : key, { ...params, until: it.until ? untilText(it.until) : '' });
  // #201: a warning is said by the orchestrator: its mould with an amber left border and the Warning pill, the
  // agent's name leading the text
  const warnPill = () => `<span class="pill pill-warn">${t('runchat.warning')}</span>`;
  const warnHtml = (it, testid, step, text, title = '') => mould({ who: 'orchestrator', cls: 'warn', attrs: `data-item="${it.id}" data-testid="${testid}"${title ? ` title="${esc(title)}"` : ''}`,
    head: `${step}${warnPill()}`, time: clock(it.ts), body: `<p class="rc-txt">${text}</p>` });
  const ACCOUNT_ITEMS = {
    account: (it) => warnHtml(it, 'run-chat-account-switch', stepTag(it.stepId, it.visit, it.sub), `<b>${esc(nameOf(it.agent))}</b> ${esc(withUntil('runchat.account_switch', it, { to: it.to, from: it.from }))}`, it.reason),
    credits: (it) => warnHtml(it, 'run-waiting-credits', stepTag(it.stepId, it.visit, it.sub), `<b>${esc(nameOf(it.agent))}</b> ${esc(withUntil('runchat.waiting_credits', it, { provider: it.provider }))}`),
  };
  function fallbackHtml(it) {
    if (ACCOUNT_ITEMS[it.variant]) return ACCOUNT_ITEMS[it.variant](it);
    return warnHtml(it, 'run-chat-fallback', '', `<b>${esc(nameOf(it.agent))}</b> ${t('runchat.fell_back_in_stepid', { stepId: stepTag(it.stepId, it.visit, it.sub) })} <span class="mono">${esc(fallbackEntry(it.from))}</span> → <span class="mono">${esc(fallbackEntry(it.to))}</span> · ${esc(it.reason.slice(0, 160))}`, it.reason);
  }

  // #288: a run whose events never ended (no workflow.finished) and that no app runs any more: the
  // app closed while it ran or waited at a gate. Nothing waits for an answer; Resume goes on.
  // A run another app window runs (runningElsewhere, #112) is neither: its gates are answered there.
  const interrupted = () => !chat.live && !chat.loading && !chat.elsewhere && chat.model.run.status === 'running';
  const elsewhereHtml = () => mould({ who: 'orchestrator', cls: 'warn rc-interrupted', attrs: 'data-testid="runchat-elsewhere-note"',
    head: `<span class="pill pill-running" data-status="running">${t('runchat.running_in_another_app_window')}</span>`, time: clock(chat.model.run.lastTs),
    body: `<p class="rc-txt">${t('runchat.value_follow_it_and_answer_its', { value: esc(chat.elsewhere.host || 'this computer') })}</p>` });
  // where it stopped: the gate left waiting, else the step it was at
  const stoppedStep = () => chat.model.pendingGates().at(-1)?.stepId || chat.model.run.stepId || null;
  const resumeButton = () => `<button type="button" class="btn sm primary" data-testid="runchat-resume" data-resume-at="${esc(stoppedStep() || '')}" title="${t('runchat.resume_the_run_where_it_stopped')}">${t('runchat.resume')}</button>`;
  // #117: the run's total as on every screen (run-list.js runCostText, usage-widget.js fmtUsd): "unknown" with no price, "(partial)"
  // #143: in tokens (input + output) with Show costs in › Tokens, when the run counted any
  const costText = (c) => runCostText({ usd: c.cost, approx: c.costApprox, unknown: c.costUnknown, partial: c.costPartial, tokens: c.tokens ? { total: c.tokens } : null }, fmtUsd);
  // the chat's last message while the run is interrupted (drawn by draw, after the items)
  function interruptedHtml() {
    const r = chat.model.run;
    const at = stoppedStep();
    const spent = r.lastTs && r.startedAt ? Date.parse(r.lastTs) - Date.parse(r.startedAt) : 0;
    return mould({ who: 'orchestrator', cls: 'fail rc-interrupted', attrs: 'data-testid="runchat-interrupted-note"',
      head: `<span class="pill pill-interrupted" data-status="interrupted">${esc(StatusPill.statusLabel('interrupted'))}</span>`, time: clock(r.lastTs),
      body: `<p class="rc-txt"><b>${t('runchat.interrupted_at')} <span title="${esc(at || '')}">${esc(at ? stepName(at) : t('runchat.its_first_step'))}</span></b> ${t('runchat.the_app_closed_value', { value: costText(r) })} ${fmtSecs(spent)}</p>
      <div class="rc-actions">${resumeButton()}<button type="button" class="link-btn small" data-resume title="${t('runchat.start_a_new_run_from_another')}">${t('runchat.resume_from_step')}</button></div>` });
  }

  // the gate's summary card (#213); #30: a check_environment gate says its cause in one line, in the
  // interface language (as on the Run screen), instead of the engine's English card
  function gateSummaryHtml(it, open, full) {
    const envText = window.gateEnvironmentText?.(it) || '';
    if (envText) return `<p class="gate-card-what" data-testid="check-environment-message">${esc(envText)}</p>`;
    // #166: the "New dependency" gate's packages lead its card
    const deps = window.gateDependenciesHtml?.(it) || '';
    if (it.shape || it.brief?.headline) return deps + (window.gateCardHtml?.(chat.runId, open ? it : { ...it, runApp: false, localPreview: null }, full) || '');
    return deps + (open ? window.gateBriefHtml?.(chat.runId, it, full) || '' : '');
  }

  function gateHtml(it) {
    // Why a gate takes no answer here: the run ended, was interrupted, or waits in another app window
    function gateStateNote(stale, away) {
      if (it.resolved) return '';
      if (it.closed) return `<p class="muted small">${t('runchat.the_run_ended_before_an_answer')}</p>`;
      if (stale) return `<p class="muted small" data-testid="runchat-gate-interrupted">${t('runchat.this_gate_was_waiting_when_the')}</p>`;
      return away ? `<p class="muted small" data-testid="runchat-gate-elsewhere">${t('runchat.this_gate_waits_in_another_app')}</p>` : '';
    }
    // #201: "Question for you" in the mould, "Waiting for you" while it asks (an amber frame), "Answered" after
    function gateStatePill(asking) {
      if (asking) return `<span class="pill pill-warn" data-testid="run-chat-gate-state" data-state="waiting">${t('runchat.gate_waiting')}</span>`;
      return it.resolved ? `<span class="pill pill-success" data-testid="run-chat-gate-state" data-state="answered">${t('runchat.gate_answered')}</span>` : '';
    }
    const off = !chat.live || it.resolved || it.closed ? ' disabled' : '';
    // #288: a gate an interrupted run left waiting: nobody can take the answer, resuming brings it back
    const waits = !chat.live && !it.resolved && !it.closed;
    const stale = waits && !chat.elsewhere;
    const away = waits && !!chat.elsewhere;
    const why = away ? 'The run waits in another app window: answer this gate there' : 'The run was interrupted: resume it to answer this gate';
    // with "Accept and save to issue #n" when the run is about an issue (gateChoices in app.js, #125)
    const choices = typeof gateChoices === 'function' ? gateChoices({ choices: it.choices, save_to_issue: it.saveToIssue }) : it.choices;
    // #438: the choices as a list in the gate's order, the recommended one pre-selected and highlighted (not the
    // first), each with its consequence (gate-panel.js gateOptionsHtml); the chosen one marked once answered
    const asking = !it.resolved && !it.closed && !waits;
    const attrsOf = (c) => {
      const title = waits ? why : c.intent ? c.title : '';
      return `data-testid="run-gate-choice" data-approval="${esc(it.approvalId)}" data-choice="${esc(c.id)}"${c.intent ? ` data-intent="${esc(c.intent)}"` : ''}${title ? ` title="${esc(title)}"` : ''}${c.feedback_required ? ' data-needs-text="1"' : ''}${off}`;
    };
    const chosenOf = (c) => !!it.resolved && String(c.id) === it.resolved.choice && (c.intent || null) === (it.resolved.intent || null);
    // the answer's key: gate-panel.js gateKeyOf (true → approve, false → reject); its rows are only drawn with it
    const keyOf = window.gateKeyOf || String;
    const rows = choices.map((c) => ({ c, key: keyOf(c.id), label: c.label }));
    const buttons = (window.gateOptionsHtml ? gateOptionsHtml(it, rows, attrsOf, { answered: !asking, chosenOf })
      : choices.map((c) => `<button type="button" class="btn sm" ${attrsOf(c)}>${esc(c.label)}</button>`).join(''))
      + (stale ? resumeButton() : '')
      // #183: "Interact with Oracle" at the end of the row
      + (window.GateOracle?.gateOracleButtonHtml({ approval_id: it.approvalId, run_id: chat.runId, step_id: it.stepId }) || '');
    // Run App / Open the worktree (app.js), only while the gate waits in the live run
    const open = chat.live && !it.resolved && !it.closed;
    const tools = open && typeof gateToolsHtml === 'function' ? gateToolsHtml(it, { runId: chat.runId }) : '';
    // the text field: open when optional; closed until "Ask for changes" (an answer that needs it) is clicked
    const field = it.feedback && !it.resolved && !it.closed
      ? window.gateFeedbackHtml?.(it, { rows: 2, disabled: !!off, fallback: t('runchat.instructions_optional') }) ?? '' : '';
    const state = gateStateNote(stale, away);
    // every gate's summary card (#213), the long message in its Details; a gate that tries the change
    // (#108) also gets the run's Artifacts panel on the right while it waits
    // a report (#290: the release summary) leads the message, rendered on its own
    // #224: then the release notes (the Ship gate of a release run)
    const parts = window.gateReportParts?.(it) || { reportHtml: '', message: it.message };
    const notes = window.gateNotesParts?.(chat.runId, parts.message) || { notesHtml: '', message: parts.message };
    const full = `${parts.reportHtml}${notes.notesHtml}<div class="rc-body md">${md(notes.message)}</div>`;
    const card = gateSummaryHtml(it, open, full);
    // #438: one Confirm and the collapsed Details (one fact per item, then the whole message) under the options
    const footer = card && window.gateFooterHtml ? gateFooterHtml(it, parts.reportHtml + notes.notesHtml, { answered: !asking, fullHtml: `<div class="rc-body md">${md(notes.message)}</div>` }) : '';
    const side = open && typeof gateSideHtml === 'function' ? gateSideHtml(it, chat.runId) : '';
    const pill = gateStatePill(asking);
    const main = `<div class="rc-h"><b class="rc-author">${t('runchat.question_for_you')}</b>${asking ? window.gateStatusBadgeHtml?.(it) || '' : ''}${stepTag(it.stepId)}${pill}<time>${clock(it.ts)}</time></div>
      ${card || full}${tools}<div class="row gate-choices">${buttons}</div>${field}${footer}${state}`;
    const status = window.gateStatusClass ? ` ${gateStatusClass(it)}` : '';
    return `<div class="rc-gate rc-m rc-m-ask${status}${asking ? ' waiting' : ''}${side ? ' wide' : ''}" data-speaker="ask" data-item="${it.id}">${speakerAvatar('ask')}<div class="rc-b duo-ask${side ? ' run-gate-wide' : ''}" data-testid="run-chat-gate" data-gate="${esc(it.approvalId)}">
      ${side ? `<div class="run-gate-main">${main}</div>${side}` : main}</div></div>`;
  }

  function groupHtml(it) {
    const state = !it.done ? StatusPill.statusPill('running')
      : it.error ? StatusPill.statusPill('failed')
        : it.failed?.length ? `<span class="pill pill-warn">${it.failed.length} ${t('runchat.failed')}</span>` : StatusPill.statusPill('done');
    return `<div class="rc-group" data-item="${it.id}"><div class="rc-group-head">
      <span>${t('runchat.parallel_stepid', { stepId: stepTag(it.stepId, it.visit) })} ${it.agents.map((a) => `<b${colorStyle(a)} title="${esc(a)}">${esc(nameOf(a))}</b>`).join(', ')}</span>${state}</div>
      <div class="rc-group-body"></div></div>`;
  }

  // #795: the deterministic orchestrator working on a step with no agent (a suite, a check, a merge): one
  // message per visit, updated in place: its state, elapsed time (ticking while it runs, tickOrchestrator)
  // and timeout, the counts, the first failures, why it waits; the tail of its log one click away
  // (api.runLogTail, followed while it runs) and the whole log in a log terminal (termAction, #465)
  const ORCH_PILL = { running: 'pill-running', waiting: 'pill-warn', passed: 'pill-success', failed: 'pill-failed' };
  const orchState = (s) => ({ running: t('runchat.orch_running'), waiting: t('runchat.orch_waiting'), passed: t('runchat.orch_passed'), failed: t('runchat.orch_failed'), not_run: t('runchat.orch_not_run'), skipped: t('runchat.orch_skipped') })[s] || esc(s);
  const orchLive = (it) => it.state === 'running' || it.state === 'waiting';
  // a step still open in a run nobody runs any more (#288) stopped at its last event
  const orchElapsed = (it) => (it.finishedAt ? it.durationMs ?? Date.parse(it.finishedAt) - Date.parse(it.startedAt)
    : (chat.live ? Date.now() : Date.parse(chat.model.run.lastTs || it.startedAt)) - Date.parse(it.startedAt));
  // its log: "▸ Show log" (the tail, followed while it runs) and the whole log's link
  function orchLogHtml(it) {
    if (!it.log) return '';
    const open = chat.openLogs.has(it.id);
    return `<div class="rc-orch-log"><button type="button" class="rc-toggle" data-testid="runchat-orchestrator-log-toggle" data-orch-toggle="${it.id}" aria-expanded="${open}">${t(open ? 'runchat.orch_hide_log' : 'runchat.orch_show_log')}</button>
      <button type="button" class="link-btn small mono" data-term="log" data-orch-log="${esc(it.log)}" data-testid="runchat-orchestrator-log-link" title="${esc(t('runchat.orch_whole_log', { log: it.log }))}">${esc(it.log)}</button></div>
      <pre class="rc-orch-tail" data-testid="runchat-orchestrator-log-tail"${open ? '' : ' hidden'}>${esc(chat.tails.get(it.id) ?? '')}</pre>`;
  }
  function orchestratorHtml(it) {
    const meta = [t('runchat.orch_round', { round: it.round }), it.scope || '', it.timeoutMin ? t('runchat.orch_timeout', { min: it.timeoutMin }) : it.stallMin ? t('runchat.orch_stall', { min: it.stallMin }) : '',
      it.counts?.passed != null ? t('runchat.orch_passed_count', { count: it.counts.passed }) : '', it.counts?.failed ? t('runchat.orch_failed_count', { count: it.counts.failed }) : ''].filter(Boolean).join(' · ');
    // the scope's reason (the engine's selection) stays after the end; then why it waits, failed or was skipped
    const scopeWhy = it.why && it.why !== it.notes.at(-1) ? it.why : '';
    const why = it.waitingReason || it.error || it.summary || (orchLive(it) ? it.notes.at(-1) : '') || '';
    const fails = it.failures.length ? `<div class="rc-orch-fails"><span class="muted small">${t('runchat.orch_first_failures')}</span><ul>${it.failures.map((f) => `<li class="mono" title="${esc(f.file || f.test)}">${esc(f.test)}</li>`).join('')}</ul></div>` : '';
    // #201: in the orchestrator's mould; a failed step's border red, a waiting one's amber (a passed one keeps the
    // orchestrator's colour, as the proposal draws it)
    return mould({ who: 'orchestrator', cls: `rc-orch${it.state === 'failed' ? ' fail' : it.state === 'waiting' ? ' warn' : ''}`,
      attrs: `data-item="${it.id}" data-testid="runchat-orchestrator-message" data-step="${esc(it.step)}" data-state="${esc(it.state)}"`,
      head: `${stepTag(it.stepId, it.visit)}<span class="pill ${ORCH_PILL[it.state] || ''}">${orchState(it.state)}</span><span class="mono small muted" data-elapsed="${orchLive(it) && chat.live ? esc(it.startedAt) : ''}">${fmtSecs(orchElapsed(it))}</span>`,
      time: clock(it.ts),
      body: `${it.command ? `<p class="rc-line rc-orch-cmd" title="${esc(it.command)}">$ ${esc(it.command)}</p>` : ''}${meta ? `<p class="rc-txt">${esc(meta)}</p>` : ''}
      ${scopeWhy ? `<div class="muted small rc-orch-scope" title="${esc(it.why)}">${esc(scopeWhy)}</div>` : ''}${why ? `<p class="rc-txt rc-orch-why">${esc(why)}</p>` : ''}${fails}${orchLogHtml(it)}` });
  }
  // the tail of an expanded message's log, kept across redraws
  async function loadTail(id) {
    const it = chat.model.byId.get(id);
    const runId = chat.runId;
    if (!it?.log || !runId) return;
    let text;
    try { text = (await api.runLogTail(runId, it.log))?.text || t('runchat.orch_tail_empty'); } catch (e) { text = t('runchat.orch_tail_error', { error: errMsg(e) }); }
    if (chat.runId !== runId) return;
    chat.tails.set(id, text);
    const pre = $c(`#rc-messages [data-item="${id}"] [data-testid="runchat-orchestrator-log-tail"]`);
    if (pre) { pre.textContent = text; pre.scrollTop = pre.scrollHeight; }
  }
  function toggleLog(btn) {
    const id = btn.dataset.orchToggle;
    const open = !chat.openLogs.has(id);
    if (open) chat.openLogs.add(id); else chat.openLogs.delete(id);
    btn.setAttribute('aria-expanded', String(open));
    btn.textContent = t(open ? 'runchat.orch_hide_log' : 'runchat.orch_show_log');
    const pre = btn.closest('.rc-orch')?.querySelector('[data-testid="runchat-orchestrator-log-tail"]');
    if (pre) pre.hidden = !open;
    if (open) loadTail(id);
  }
  // each second while the run is live: the elapsed times, and every 2 s the expanded tails of running steps
  let ticks = 0;
  function tickOrchestrator() {
    if (!chat.live || !visible()) return;
    for (const el of $c('#rc-messages').querySelectorAll('[data-elapsed]:not([data-elapsed=""])')) el.textContent = fmtSecs(Date.now() - Date.parse(el.dataset.elapsed));
    if (++ticks % 2) return;
    for (const id of chat.openLogs) if (orchLive(chat.model.byId.get(id) || {})) loadTail(id);
  }

  // #396: the end's pill of a run that went on without a green suite (the event's summary, else its row's `tested`)
  // (#71: or with nothing to test, a neutral pill; #81: or with no test runner)
  const TESTED = {
    'no test command': () => ` <span class="pill" data-testid="runchat-tested" title="${esc(t('runchat.no_test_command_tip'))}">${t('runchat.no_test_command')}</span>`,
    'no tests': () => ` <span class="pill" data-testid="runchat-tested" title="${esc(t('runchat.no_tests_tip'))}">${t('runchat.no_tests')}</span>`,
    'not green': () => ` <span class="pill pill-warn" data-testid="runchat-tested" title="${t('runchat.the_run_reached_the_build_without')}">${t('runchat.not_tested_green')}</span>`,
  };
  const testedPill = (it) => TESTED[it.tested || chat.tested]?.() || '';

  const SUP_WHAT = { retry:'Asked for a new attempt.', fix_output: 'Fixed the answer so the run can continue.', ask_human: 'Needs you: see the gate below.', fail: 'Could not recover this step.' };
  // the run's first message: its workflow, task, inputs, the run it resumes and its issues
  // #201: said by you, in the mould: the workflow file as its chip, "▸ Inputs (n)"
  function startHtml(it) {
    const issue = it.issues.length ? `${it.issues.length > 1 ? 'Issues' : 'Issue'} ${it.issues.map((i) => `<a href="${esc(i.url)}" target="_blank" rel="noopener">#${esc(i.number)}</a> ${esc(i.title || '')}`).join(' · ')}` : '';
    const inputs = Object.entries(it.inputs).filter(([k, v]) => k !== 'task' && v !== '' && v != null);
    return mould({ who: 'you', cls: 'rc-start', attrs: `data-item="${it.id}" data-testid="run-chat-start"`, time: clock(it.ts),
      head: `<span class="rc-step">${esc(it.workflow)}</span>${it.version ? `<span class="tag">v${esc(it.version)}</span>` : ''}${it.mock ? `<span class="badge p-mock">${t('runchat.simulated')}</span>` : ''}`,
      body: `${it.task ? `<div class="rc-body md">${md(it.task)}</div>` : `<p class="muted small">${t('runchat.no_task')}</p>`}
      ${inputs.length ? `<details class="rc-more"><summary>${t('runchat.inputs_count', { count: inputs.length })}</summary><dl class="rc-inputs">${inputs.map(([k, v]) => `<dt class="mono">${esc(k)}</dt><dd class="mono">${esc(typeof v === 'string' ? v : JSON.stringify(v))}</dd>`).join('')}</dl></details>` : ''}
      ${it.resumedFrom ? `<p class="muted small">${t('runchat.resumed_from_run_id_at', { run_id: esc(it.resumedFrom.run_id) })} <span title="${esc(it.resumedFrom.step)}">${esc(stepName(it.resumedFrom.step))}</span></p>` : ''}${issue ? `<p class="muted small">${issue}</p>` : ''}` });
  }

  // a supervisor's decision; #71: the answer it gave a gate by itself; #201: in the mould, its robot as the avatar
  function supervisorHtml(it) {
    return mould({ who: 'supervisor', attrs: `data-item="${it.id}"`, avatar: avatar({ agent: 'supervisor' }), name: t('runchat.supervisor'), time: clock(it.ts),
      head: `${stepTag(it.stepId)}<span class="tag">${esc(it.action)}${it.goto ? ` → ${esc(it.goto)}` : ''}${it.causeClass ? ` · ${esc(it.causeClass)}` : ''}</span>`,
      body: `<p class="rc-txt duo-msg-text">${esc(it.explanation)}</p>${it.instruction ? `<p class="rc-txt duo-msg-text">${esc(it.instruction)}</p>` : ''}
      ${it.answered ? `<p class="muted small" data-testid="runchat-gate-answered">${esc(t('runchat.supervisor_answered_gate', { answer: it.answered }))}</p>` : ''}${SUP_WHAT[it.action] ? `<p class="muted small">${SUP_WHAT[it.action]}</p>` : ''}` });
  }

  // #201: an orchestrator line that is not folded: a warning (the orchestrator's amber mould) or the supervisor's
  // own line (its mould); the plain ones (transitions, /loop, a goal, a fail line, an error) fold (groupSystemLines)
  function systemHtml(it) {
    if (it.level === 'warn') return warnHtml(it, 'run-chat-warning', it.stepId ? stepTag(it.stepId) : '', esc(it.text));
    if (it.level === 'supervisor') return mould({ who: 'supervisor', attrs: `data-item="${it.id}"`, avatar: avatar({ agent: 'supervisor' }), name: t('runchat.supervisor'),
      head: it.stepId ? stepTag(it.stepId) : '', time: clock(it.ts), body: `<p class="rc-txt">${esc(it.text)}</p>` });
    return `<div class="rc-sys ${it.level}" data-item="${it.id}"${it.stepId ? ` data-step="${esc(it.stepId)}"` : ''}><time>${clock(it.ts)}</time><span>${lineHtml(it.text)}</span></div>`;
  }

  // #201: the run's end, said by the orchestrator: a green border when it succeeded, red when not, its cost and
  // duration in the header, Resume from step… in its actions (the accent button when the run did not succeed)
  function endHtml(it) {
    const ok = it.status === 'success';
    const tested = testedPill(it);
    // #384: the run that resumed this one (its row's resumedBy, read when a past run opens)
    return mould({ who: 'orchestrator', cls: ok ? 'ok' : 'fail', attrs: `data-item="${it.id}" data-testid="run-chat-finished"`, time: clock(it.ts),
      head: `<span class="pill ${ok ? 'pill-success' : `pill-${esc(it.status)}`}" data-status="${esc(it.status)}">${ok ? t('runchat.done') : esc(StatusPill.statusLabel(it.status))}</span>${tested}<span class="mono small muted">${costText(it)} · ${fmtSecs(it.durationMs)}</span>`,
      body: `<p class="rc-txt${ok ? '' : ' rc-bad'}">${ok ? t('runchat.run_finished') : esc(it.error ? it.error.slice(0, 240) : t('runchat.run_did_not_finish'))}${StatusPill.resumedLink(chat.resumedBy)}</p>
      <div class="rc-actions"><button type="button" class="btn sm${ok ? '' : ' primary'}" data-resume title="${t('runchat.start_a_new_run_from_a')}">${t('runchat.resume_from_step')}</button></div>` });
  }

  // #201: an answer to a gate, said by you (or who answered), in the mould on the left
  function replyHtml(it) {
    return mould({ who: 'you', cls: 'reply', attrs: `data-item="${it.id}" data-testid="run-chat-reply"`, name: it.by === 'user' ? t('runchat.you') : esc(it.by),
      head: stepTag(it.stepId), time: clock(it.ts), body: `<p class="rc-txt strong">${esc(it.label)}</p>${it.feedback ? `<p class="rc-txt duo-msg-text">${esc(it.feedback)}</p>` : ''}` });
  }

  function itemHtml(it) {
    switch (it.kind) {
      case 'start': return startHtml(it);
      case 'turn': return turnHtml(it);
      case 'fallback': return fallbackHtml(it);
      case 'group': return groupHtml(it);
      case 'orchestrator': return orchestratorHtml(it); // #795
      case 'gate': return gateHtml(it);
      // #809: the PR monitor's card (pr-monitor-card.js), updated in place by each read
      // #201: said by the orchestrator, in its mould
      case 'pr_card': return mould({ who: 'orchestrator', cls: 'rc-pr', attrs: `data-item="${it.id}"`, time: clock(it.checkedAt || it.ts),
        body: window.PrMonitorCard.html(it, { runId: chat.live ? chat.runId : '' }) }); // #810: its buttons act on a live run only
      case 'system': return systemHtml(it);
      // #147: the run's context allowance and why, said by the orchestrator at the start (never folded)
      case 'allowance': return mould({ who: 'orchestrator', attrs: `data-item="${it.id}" data-testid="run-chat-context-allowance"`, time: clock(it.ts), body: `<p class="rc-txt">${esc(it.text)}</p>` });
      case 'fail': return `<div class="rc-sys error" data-testid="run-chat-fail" data-item="${it.id}"${it.stepId ? ` data-step="${esc(it.stepId)}"` : ''}><time>${clock(it.ts)}</time><span title="${esc(it.stepId)}">${esc(stepName(it.stepId))} ${t('runchat.failed_2')} ${esc(it.text.slice(0, 400))}</span></div>`;
      case 'reply': return replyHtml(it);
      case 'supervisor': return supervisorHtml(it);
      // redesign (2026-11-28): a run that did not succeed says it here once (its fail line folds with the
      // orchestrator's), and Resume from step… is its accent button
      case 'end': return endHtml(it);
      default: return '';
    }
  }

  // ---------------------------------------------------------------- rendering
  // Only what an event added or changed is (re)drawn: open <details> and a half-written
  // gate answer survive new messages.
  // #206: an item whose html reads as last drawn is left alone; a changed one is updated in place (patch): its
  // frame and its avatar stay the same nodes, only the parts that changed are written
  const htmlNode = (html) => { const div = document.createElement('div'); div.innerHTML = html; return div.firstElementChild; };
  // attributes the owner or a check set on a node (an open <details>, a test's data-e2e-* mark) stay
  const keepAttr = (el, name) => name.startsWith('data-e2e-') || (name === 'open' && el.localName === 'details');
  function syncAttrs(el, to) {
    for (const name of el.getAttributeNames()) if (!to.hasAttribute(name) && !keepAttr(el, name)) el.removeAttribute(name);
    for (const name of to.getAttributeNames()) {
      const v = to.getAttribute(name);
      if (!keepAttr(el, name) && el.getAttribute(name) !== v) el.setAttribute(name, v);
    }
  }
  function morph(el, to) {
    if (el.nodeType !== to.nodeType || el.nodeName !== to.nodeName) { el.replaceWith(to); return; }
    if (el.nodeType !== 1) { if (el.data !== to.data) el.data = to.data; return; }
    if (el.hasAttribute('data-gate-side') && el.classList.contains('ap')) return; // a mounted Artifacts panel (gate-panel.js)
    syncAttrs(el, to);
    // a box's state follows the html as the old outerHTML did (a dirty checkbox no longer reads its attribute;
    // the morph is positional, so a checked node may now stand for another item), and so does the PR card's fix
    // note, drawn from its draft (pr-monitor-card.js)
    if (el.localName === 'input' && (el.type === 'checkbox' || el.type === 'radio') && el.checked !== to.checked) el.checked = to.checked;
    if (el.matches('textarea.pr-fix-note') && el.value !== to.value) el.value = to.value;
    // an avatar's drawing is never drawn again; a gate answer's textarea is the owner's
    if (el.matches('.rc-av, .duo-robot, textarea')) return;
    const kids = [...el.childNodes];
    const next = [...to.childNodes];
    next.forEach((n, i) => (i < kids.length ? morph(kids[i], n) : el.appendChild(n)));
    for (const k of kids.slice(next.length)) k.remove();
  }
  const patch = (el, html) => { const to = htmlNode(html); if (to) morph(el, to); else el.remove(); };

  // an interrupted run's note stays the last message (#288); #206: redrawn only when it changes
  function drawNote(box) {
    const note = interrupted() ? interruptedHtml() : chat.elsewhere && !chat.live && chat.model.run.status === 'running' ? elsewhereHtml() : '';
    const shown = box.querySelector(':scope > [data-testid="runchat-interrupted-note"], :scope > [data-testid="runchat-elsewhere-note"]');
    if (shown && chat.noteHtml === note) { if (box.lastElementChild !== shown) box.append(shown); return; }
    shown?.remove();
    if (note) box.insertAdjacentHTML('beforeend', note);
    chat.noteHtml = note;
  }

  function draw(ids) {
    const box = $c('#rc-messages');
    const scroller = $c('#rc-scroll');
    const stick = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 240;
    for (const id of ids) {
      const it = chat.model.byId.get(id);
      if (!it) continue;
      const el = box.querySelector(`[data-item="${id}"]`);
      const html = it.kind === 'group' ? groupHtml(it) : itemHtml(it);
      if (el && chat.html.get(id) === html) continue;
      chat.html.set(id, html);
      if (el && it.kind === 'group') {
        const head = htmlNode(html)?.querySelector('.rc-group-head');
        if (head) morph(el.querySelector('.rc-group-head'), head);
        continue;
      }
      const parent = !el && it.parent && box.querySelector(`[data-item="${it.parent}"] .rc-group-body`);
      if (el) patch(el, html);
      else (parent || box).insertAdjacentHTML('beforeend', html);
      // #795: an expanded message's tail follows its step (the outcome's last lines too)
      if (it.kind === 'orchestrator' && chat.openLogs.has(id)) loadTail(id);
    }
    drawNote(box);
    groupSystemLines(box);
    // a gate's Artifacts panel and Run App state (app.js)
    window.mountGateSides?.(box);
    window.paintGateApps?.();
    drawTyping();
    drawHead();
    // #206: events batched in a frame that arrived while the run was live still follow it (workflow.finished in the frame)
    if (stick && (chat.live || chat.pendingLive)) scroller.scrollTop = scroller.scrollHeight;
    drawJump();
  }

  // The redesign (2026-11-28, the owner's choice): the orchestrator's plain lines one after another (a transition
  // and its condition, /loop, a goal, a step's fail line the end repeats) fold into one closed line, "Orchestrator ·
  // N events" and the last one's text, opened on a click (a single line too). Never folded: a warning (a fallback, an account switch,
  // the wait for credits), the supervisor's lines, the orchestrator's messages with their state and log (#795),
  // the agents, the gates. Redone after each draw, from the items as they are: the lines go back in place, then
  // each run of them is wrapped again; a group the owner opened stays open (by its first line's item).
  // #201: the group is the orchestrator's message in the mould: the last line (its target in the accent) under the
  // header (its step, its time), "▸ N events" opening every line with its time
  const FOLDED = '.rc-sys';
  const openGroups = new Set();
  // #206: incremental: a new line right after a message joins it at the end (the message, its Details and its lines
  // stay the same nodes), other new lines get their message; then each message's header and last line are refreshed,
  // written only where they changed
  function groupSystemLines(box) {
    const kids = [...box.children];
    for (let i = 0; i < kids.length; i++) {
      if (!kids[i].matches(FOLDED)) continue;
      const lines = [kids[i]];
      while (kids[i + 1]?.matches(FOLDED)) lines.push(kids[++i]);
      const prev = lines[0].previousElementSibling;
      if (prev?.matches('.rc-events-msg')) prev.querySelector('.rc-events-body').append(...lines);
      else wrapSystemLines(lines);
    }
    for (const msg of box.querySelectorAll(':scope > .rc-events-msg')) refreshEvents(msg);
  }
  // a single line folds too: one closed line ("Orchestrator · 1 event · a → b") reads shorter than a raw condition
  function wrapSystemLines(lines) {
    const first = lines[0].dataset.item;
    const wrap = document.createElement('div');
    wrap.innerHTML = mould({ who: 'orchestrator', cls: 'rc-events-msg', time: '',
      body: `<p class="rc-line rc-events-last"></p><details class="rc-events" data-testid="run-chat-events" data-first="${esc(first)}"><summary></summary><div class="rc-events-body"></div></details>` });
    const msg = wrap.firstElementChild;
    const g = msg.querySelector('details');
    g.open = openGroups.has(first);
    lines[0].before(msg);
    g.querySelector('.rc-events-body').append(...lines);
    g.ontoggle = () => (g.open ? openGroups.add(first) : openGroups.delete(first));
  }
  // the message's step chip, time, last line (its target in the accent), "N events" and failed state, from its lines
  function refreshEvents(msg) {
    const g = msg.querySelector('[data-testid="run-chat-events"]');
    const lines = [...g.querySelector('.rc-events-body').children];
    const last = lines.at(-1);
    if (!last) { msg.remove(); return; }
    const failed = lines.some((l) => l.classList.contains('error'));
    const step = [...lines].reverse().find((l) => l.dataset.step)?.dataset.step || '';
    const set = (el, prop, v) => { if (el && el[prop] !== v) el[prop] = v; };
    set(msg.querySelector('.rc-events-last'), 'innerHTML', last.querySelector('span')?.innerHTML || '');
    set(msg.querySelector('.rc-h > time'), 'textContent', last.querySelector('time')?.textContent || '');
    set(g.querySelector('summary'), 'textContent', t('runchat.events_count', { count: lines.length }));
    if (msg.classList.contains('fail') !== failed) msg.classList.toggle('fail', failed);
    if (g.classList.contains('failed') !== failed) g.classList.toggle('failed', failed);
    if (msg.getAttribute('data-events-step') !== step) {
      msg.setAttribute('data-events-step', step);
      msg.querySelector('.rc-h > .rc-step')?.remove();
      if (step) msg.querySelector('.rc-h > .rc-author').insertAdjacentHTML('afterend', stepTag(step));
    }
  }

  // "Jump to latest" while scrolled up from the last message.
  const scrolledUp = (s) => s.scrollHeight - s.scrollTop - s.clientHeight >= 240;
  const drawJump = () => $c('#rc-jump').classList.toggle('hidden', !scrolledUp($c('#rc-scroll')));
  function toLatest() {
    const scroller = $c('#rc-scroll');
    scroller.scrollTop = scroller.scrollHeight;
    drawJump();
  }

  // Who is working right now, below the last message (several at once in a fan-out).
  // #206: one line per agent at work (by its key in model.active), its robot drawn once; a state change only
  // rewrites its label and hover text
  const typingLabel = (a) => `<b>${esc(nameOf(a.agent))}</b> ${t(DOING[a.state] || DOING.thinking)}… <span class="muted" title="${esc(a.stepId)}">(${esc(stepName(a.stepId))})</span>`;
  const TYPING_LABELS = new WeakMap(); // a line → the label it shows
  const typingTitle = (a) => [a.agent, ...(isSupervisor(a.agent) ? [] : cardLines(a))].join('\n');
  function drawTyping() {
    const el = $c('#rc-typing');
    const active = chat.live ? [...chat.model.active.entries()] : [];
    const key = active.map(([k, a]) => `${k}:${a.agent}:${a.state}:${a.stepId}:${a.turn}`).join('|');
    if (el.dataset.key === key) return;
    el.dataset.key = key;
    const keys = new Set(active.map(([k]) => String(k)));
    for (const row of [...el.querySelectorAll(':scope > .duo-typing')]) if (!keys.has(row.dataset.key)) row.remove();
    for (const [k, a] of active) {
      const label = typingLabel(a);
      const title = typingTitle(a);
      const row = [...el.children].find((r) => r.dataset.key === String(k));
      if (!row) {
        el.insertAdjacentHTML('beforeend', `<div class="duo-typing" data-key="${esc(k)}"${colorStyle(a.agent)} title="${esc(title)}"><span class="duo-robot" aria-hidden="true">${robot({ ...a, side: 'left' }, a.state)}</span>
      <span class="duo-dots"><i></i><i></i><i></i></span><span class="duo-label">${label}</span></div>`);
        TYPING_LABELS.set(el.lastElementChild, label);
        continue;
      }
      if (TYPING_LABELS.get(row) !== label) { TYPING_LABELS.set(row, label); row.querySelector('.duo-label').innerHTML = label; }
      if (row.getAttribute('title') !== title) row.setAttribute('title', title);
    }
  }

  function drawHead() {
    const r = chat.model.run;
    // the run's title (editable) and PR (#84, app.js), its workflow next to them
    const run = { ...r, id: r.id };
    if (!$c('#rc-title .run-title-input')) $c('#rc-title').innerHTML = r.id
      ? `<b>${window.runTitleHtml ? runTitleHtml(run) : esc(r.workflow)}</b> ${window.runPrBadge ? runPrBadge(run) : ''} <span class="muted small">${esc(r.workflow)}</span>${r.mock ? ` <span class="badge p-mock">${t('runchat.simulated')}</span>` : ''}${r.chain && window.ChainModel ? ` ${ChainModel.chainBadgesHtml(r.chain)}` : ''} <span class="muted small mono" data-testid="run-screen-id">${esc(r.id)}</span>`
      : `<span class="muted mono" data-testid="run-screen-id">${esc(chat.runId || '')}</span>`;
    const status = chat.loading ? 'loading' : r.status === 'running' && !chat.live && !chat.elsewhere ? 'interrupted' : r.status || 'unknown';
    const waiting = chat.live && chat.model.pendingGates().length;
    const pill = $c('#rc-status');
    pill.className = `pill pill-${waiting ? 'warn' : status}`;
    pill.dataset.status = waiting ? 'waiting' : status;
    pill.textContent = StatusPill.statusLabel(status, { waiting: !!waiting });
    // #31: a simulated run reads $0.00 (the title's badge says simulated); #143: 0 tokens with Show costs in › Tokens
    $c('#rc-cost').innerHTML = r.mock ? (showsTokens() ? esc(fmtTokCost(0)) : '$0.00') : r.cost || r.costUnknown || r.tokens ? costText(r) : '';
    $c('#rc-stop').classList.toggle('hidden', !chat.live);
  }

  function reset(runId) {
    chat = { model: newModel(), runId, live: false, elsewhere: null, follow: chat.follow, loading: true, buffer: [], openLogs: new Set(), tails: new Map(), html: new Map(), pending: new Set() };
    if (frame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame);
    frame = 0;
    $c('#rc-messages').innerHTML = '';
    openGroups.clear(); // another run's items reuse the same ids
    AVATARS.clear(); // a workflow's agent colours may have changed since (the key does not hold them)
    $c('#rc-typing').innerHTML = '';
    delete $c('#rc-typing').dataset.key;
    $c('#rc-jump').classList.add('hidden');
  }

  const isCurrentRun = (runId) => isRunLive(runId);

  // Opens a run's chat: replays what is on disk, then follows it live when it is the run in
  // progress. `follow`: when the run ends, the next run started in this window takes its place.
  async function openRun(runId, { running = false, follow = false } = {}) {
    chat.follow = follow;
    reset(runId);
    // set before showing the view, so a pending gate of this run is asked inline right away
    chat.live = running || isCurrentRun(runId);
    showView('runchat');
    drawHead();
    let events = [];
    try {
      events = await api.runEvents(runId, { activity: true }); // with tool calls and thinking
    } catch (e) {
      chat.loading = false;
      $c('#rc-messages').innerHTML = `<p class="error">${t('runchat.could_not_load_the_run')} ${esc(errMsg(e))}</p>`;
      drawHead();
      return;
    }
    if (chat.runId !== runId) return; // another run was opened meanwhile
    const ids = [];
    for (const ev of [...events, ...chat.buffer]) ids.push(...chat.model.apply(ev));
    chat.buffer = [];
    chat.loading = false;
    chat.live = chat.live && chat.model.run.status === 'running';
    // a past run's row: a run without an end that this window does not run is interrupted, or alive in
    // another app window (its row's runningElsewhere, #112; unreadable, it reads as interrupted); an
    // ended run may have been resumed by a later run (#384)
    if (!chat.live) {
      try {
        const [row] = (await api.listRuns?.({ ids: [runId] }))?.runs || [];
        if (chat.runId !== runId) return;
        if (chat.model.run.status === 'running') chat.elsewhere = row?.status === 'running' && row.runningElsewhere || null;
        chat.resumedBy = row?.resumedBy || null;
        chat.tested = row?.tested || null;
      } catch { /* the run list could not be read */ }
    }
    draw(ids);
    // live or past, a run opens at its latest message (where the outcome is)
    toLatest();
  }

  function onEvent(ev) {
    if (!chat.runId) return;
    if (ev.type === 'workflow.started' && ev.run_id !== chat.runId && chat.follow && !chat.live && visible()) {
      reset(ev.run_id);
      chat.loading = false;
      chat.live = true;
      draw(chat.model.apply(ev));
      return;
    }
    if (ev.run_id !== chat.runId) return;
    if (chat.loading) { chat.buffer.push(ev); return; }
    if (ev.type === 'workflow.started') chat.live = true;
    const ids = chat.model.apply(ev);
    if (ev.type === 'workflow.finished') {
      chat.live = false;
      ids.push(...[...chat.model.gates.values()].map((g) => g.id)); // gates get disabled
    }
    drawSoon(ids);
  }

  // #206: the DOM is written once per animation frame, whatever the number of events (a frame is asked for even
  // with no item changed: the typing line and the header follow the run too)
  let frame = 0;
  function drawSoon(ids) {
    for (const id of ids) chat.pending.add(id);
    chat.pendingLive ||= chat.live;
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const due = [...chat.pending];
      chat.pending.clear();
      if (chat.runId && !chat.loading) draw(due);
      chat.pendingLive = false;
    });
  }

  const visible = () => !$c('#view-runchat').classList.contains('hidden');

  // Write & Review and AI Arena runs open in their own chat screens.
  function openChatFor({ runId, workflow, running = false, follow = false }) {
    if (workflow === 'writer-reviewer' && window.openDuoRun) return window.openDuoRun(runId, { running });
    if (workflow === 'ai-arena' && window.openArenaRun) return window.openArenaRun(runId, { running });
    return openRun(runId, { running, follow });
  }
  window.openRunChat = openChatFor;
  // true while this screen shows the live run (its gates are answered here, not in a dialog)
  window.runChatShowsRun = (runId) => chat.live && chat.runId === runId && visible();
  // the run this screen shows (live or replayed), for desktop notifications
  window.runChatShownRunId = () => (visible() ? chat.runId : null);
  // its title or PR state changed (app.js onRunMeta); not while the title is being edited
  window.runChatRefreshHead = () => { if (chat.runId && !$c('#rc-title .run-title-input')) drawHead(); };

  function init() {
    if (!$c('#view-runchat')) return;
    $c('#rc-messages').addEventListener('click', (e) => {
      const resumed = e.target.closest('[data-testid="run-resumed-link"]');
      if (resumed) { e.preventDefault(); window.showRun?.(resumed.dataset.run); return; }
      const at = e.target.closest('[data-resume-at]');
      if (at) { window.openResumeDialog?.(chat.runId, at.dataset.resumeAt ? { step: at.dataset.resumeAt } : {}); return; }
      if (e.target.closest('[data-resume]')) { window.openResumeDialog?.(chat.runId); return; }
      // #795: an orchestrator message's log: its tail, or the whole log in a log terminal
      const tail = e.target.closest('[data-orch-toggle]');
      if (tail) { toggleLog(tail); return; }
      const whole = e.target.closest('[data-orch-log]');
      if (whole) {
        window.termAction?.(whole, { sessionId: whole.dataset.orchLog, runId: chat.runId, label: whole.dataset.orchLog })
          .then((r) => { if (r?.error) showToast(t('runchat.orch_whole_log_failed'), r.text); });
        return;
      }
      if (e.target.closest('[data-gate-tool]')) { if (chat.live) onGateTool(e, chat.runId); return; }
      if (e.target.closest('[data-gate-feedback-cancel]')) { window.gateCloseFeedback?.(e.target.closest('.duo-ask')); return; }
      // #438: a radio picks an option; Confirm answers the picked one (the recommended one unless another was picked)
      if (window.gatePickOption?.(e.target.closest('.duo-ask'), e.target)) return;
      const b = e.target.closest('[data-gate-confirm]') ? window.gatePickedButton?.(e.target.closest('.duo-ask')) : e.target.closest('button[data-approval]');
      if (!b || !chat.live || b.disabled) return;
      // redesign (2026-11-28): "Ask for changes" first opens the request field; its Send answers the gate
      if (window.gateOpenFeedback?.(b.closest('.duo-ask'), b)) return;
      const v = b.dataset.choice;
      const text = b.closest('.duo-ask')?.querySelector('textarea')?.value || '';
      if (b.dataset.needsText && !text.trim()) { showToast(t('runchat.write_your_request_first'), t('runchat.textcontent_sends_the_text_to_the', { textContent: b.textContent })); b.closest('.duo-ask')?.querySelector('textarea')?.focus({ preventScroll: true }); return; }
      const buttons = b.closest('.duo-ask').querySelectorAll('button');
      buttons.forEach((x) => { x.disabled = true; });
      // the answer opposite to the gate's recommendation asks once (#213); images pasted into the feedback (#130) go with it
      const answer = v === 'true' ? true : v === 'false' ? false : v;
      const send = () => PasteImage.collect(b.closest('.duo-ask').querySelector('textarea')).then((images) => api.resolveApproval(b.dataset.approval, answer, text, chat.runId, b.dataset.intent || null, ...(images.length ? [images] : [])))
        // the engine's answer: refused (buttons back), or answered before, elsewhere (#603)
        .then((ok) => {
          if (ok === false) { buttons.forEach((x) => { x.disabled = false; }); showToast(t('run.the_gate_did_not_accept_the'), t('run.it_needs_a_text_or_it')); return; }
          if (ok?.already_answered) showToast(t('run.already_answered_at', { time: TimeZone.formatTime(ok.answered_at, TimeZone.current()) }));
        })
        .catch((err) => { buttons.forEach((x) => { x.disabled = false; }); showToast(t('run.could_not_answer_the_gate'), errMsg(err)); });
      const gate = chat.model.gates.get(b.dataset.approval);
      // #438: Send of a written request (Ask for changes) is a deliberate pick: it never asks
      if (b.hasAttribute('data-gate-feedback-send') || !window.gateAgainstRecommendation?.(gate, answer)) { send(); return; }
      window.confirmGateAnswer(gate, answer).then((ok) => (ok ? send() : buttons.forEach((x) => { x.disabled = false; })));
    });
    $c('#rc-stop').onclick = () => api.stopRun(chat.runId);
    $c('#rc-logs').onclick = () => chat.model.run.runDir && api.openPath(chat.model.run.runDir);
    // Chat / Details: the Run screen, for a past run rebuilt from its events (openPastRun). The
    // choice is remembered: the next run opened shows the same view (setRunView in app.js).
    $c('#rc-details').onclick = () => {
      setRunView('details');
      if (state.runs.has(chat.runId)) selectRun(chat.runId);
      else openPastRun(chat.runId);
    };
    // #407: Summary, Artifacts (the button above), Sessions and Events open the Run screen the same way, on that tab
    // (openPastRun / selectRun set the tab before they await anything)
    $c('#view-runchat').querySelectorAll('[data-rc-tab]').forEach((b) => b.addEventListener('click', () => {
      if (b.id !== 'rc-details') $c('#rc-details').onclick();
      switchTab(b.dataset.rcTab);
    }));
    $c('#run-mode-chat').onclick = () => {
      if (!state.run) return;
      setRunView('chat');
      openChatFor({ runId: state.run.id, workflow: state.run.workflow, running: state.run.status === 'running', follow: true });
    };
    $c('#rc-scroll').addEventListener('scroll', drawJump, { passive: true });
    $c('#rc-jump').onclick = toLatest;
    // the supervisor's look and the workflow agents' looks are customizable in Agents
    document.addEventListener('robots:changed', (e) => {
      if (!['supervisor', 'workflow-agents'].includes(e.detail?.name) || chat.loading || !chat.runId) return;
      // #206: every avatar and robot drawn again in its new look
      AVATARS.clear();
      chat.html.clear();
      chat.noteHtml = undefined;
      $c('#rc-messages').innerHTML = '';
      $c('#rc-typing').innerHTML = '';
      delete $c('#rc-typing').dataset.key;
      draw(chat.model.items.map((it) => it.id));
    });
    api.onEvent(onEvent);
    setInterval(tickOrchestrator, 1000); // #795
  }

  registerView({
    id: 'runchat',
    markup: () => `
      <section id="view-runchat" class="view hidden" role="tabpanel" aria-label="${t('runchat.chat')}">
        <header class="duo-chat-head run-tab-row" data-testid="run-tab-row">
          <div class="tabs" role="tablist" aria-label="${t('runchat.run_view')}">
            <button class="tab" type="button" role="tab" aria-selected="false" data-rc-tab="summary" aria-controls="run-panel-summary">${t('run.summary')}</button>
            <button id="rc-details" class="tab" type="button" role="tab" aria-selected="false" data-rc-tab="artifacts" aria-controls="tab-artifacts" title="${t('runchat.sessions_prompts_and_events_of_this')}">${t('run.artifacts')}</button>
            <button class="tab" type="button" role="tab" aria-selected="false" data-rc-tab="detail" aria-controls="tab-detail">${t('run.sessions')}</button>
            <button class="tab" type="button" role="tab" aria-selected="false" data-rc-tab="events" aria-controls="tab-events">${t('run.events')}</button>
            <button class="tab active" type="button" role="tab" aria-selected="true" aria-controls="view-runchat">${t('runchat.chat')}</button>
            <button id="rc-3d" class="tab" type="button" role="tab" aria-selected="false" aria-controls="run-panel-3d" data-run3d="chat" data-testid="run-3d" title="${t('runchat.show_this_run_in_3d')}">3D</button>
          </div>
          <div id="rc-title" class="rc-title"></div>
          <span id="rc-status" class="pill" data-testid="run-screen-status"></span>
          <div class="spacer"></div>
          <span id="rc-cost" data-testid="runchat-cost" class="mono small muted" title="${t('runchat.cost_so_far')}"></span>
          <button id="rc-logs" class="btn ghost sm" type="button" title="${t('runchat.open_the_run_folder_events_sessions')}">${t('runchat.run_folder')}</button>
          <button id="rc-stop" class="btn danger sm hidden" type="button">${t('runchat.stop')}</button>
        </header>
        <div id="rc-scroll" class="rc-scroll">
          <div id="rc-messages" class="duo-messages rc-messages"></div>
          <div id="rc-typing" class="rc-typing"></div>
        </div>
        <button id="rc-jump" class="btn sm rc-jump hidden" type="button" title="${t('runchat.scroll_to_the_latest_message')}">${t('runchat.jump_to_latest')}</button>
      </section>`,
    mount: init,
  });
})();
