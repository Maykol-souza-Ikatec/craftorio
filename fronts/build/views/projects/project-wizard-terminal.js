/* global api, esc, t */
// #140: the wizard's step 3 analysis terminal, split out of project-wizard.js (its size cap).
// window.ProjectWizardTerminal({ cur, jobOf, jobs, renderSoon }) gives the wizard, over its own state (`cur()`: the onboarding with
// its logPath, cur().terminalOpen and cur().terminalText):
// - html(): under the phase rows, wizard-analysis-terminal-toggle ("Hide terminal" / "View terminal", aria-expanded)
//   and wizard-analysis-terminal: a read-only role="log" (data-log-path, one line per log entry, no field to type in),
//   open by default (a failed phase keeps it open), `hidden` once collapsed. '' while the state has no logPath;
// - jobTime(id): a phase row's wizard-job-time-<id>: m:ss elapsed since startedAt (it moves in place each second)
//   or its durationMs once ended; '' before it starts;
// - follow(): reads the log's tail (api.onboardingLogTail, by the project: never a path) at each state change and every
//   second while a phase runs, writes it in place and scrolls to the last line (the failing one when a phase failed);
// - scroll(): the terminal to its last line, after each draw of the step;
// - onClick(e), before the wizard's: the toggle (cur().terminalOpen, the step drawn again); true when handled;
// - stop(): the timer, when the wizard closes.
// Plain text lines, not xterm: the lines stay readable (innerText) and the last one is scrolled into view.
// Uses app.js globals (api, esc, t) and window.AgentChat.elapsed (m:ss).

(function () {
  const TICK_MS = 1000;
  // the engine's line prefix: [ISO time], shown as the local clock time
  const STAMP = /^\[(\d{4}-\d\d-\d\dT[^\]]+)\]\s?/;

  window.ProjectWizardTerminal = function ({ cur, jobOf, jobs, renderSoon }) {
    let timer = null;
    let reads = 0; // only the latest read applies

    const elapsed = (ms) => window.AgentChat.elapsed(ms);
    const logPath = () => cur()?.onboarding?.logPath || '';
    const isOpen = () => cur()?.terminalOpen !== false;
    const running = () => ['clone', ...jobs].some((id) => jobOf(id).status === 'running');

    function jobTime(id) {
      const job = jobOf(id);
      const since = Date.parse(job.startedAt);
      if (job.status === 'running' && Number.isFinite(since)) {
        return `<span class="wizard-job-time mono small muted" data-testid="wizard-job-time-${id}" data-started="${esc(job.startedAt)}">${esc(elapsed(Date.now() - since))}</span>`;
      }
      if (!Number.isFinite(job.durationMs)) return '';
      return `<span class="wizard-job-time mono small muted" data-testid="wizard-job-time-${id}">${esc(elapsed(job.durationMs))}</span>`;
    }

    function lineHtml(line) {
      const [stamp, iso] = line.match(STAMP) || [];
      const at = iso ? new Date(iso) : null;
      const clock = at && Number.isFinite(at.getTime()) ? at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
      const rest = stamp ? line.slice(stamp.length) : line;
      return `<div class="wizard-term-line">${clock ? `<span class="wizard-term-clock">${esc(clock)}</span> ` : ''}${esc(rest)}</div>`;
    }

    function body() {
      const lines = String(cur()?.terminalText || '').split(/\r?\n/).filter((l) => l.trim());
      return lines.length ? lines.map(lineHtml).join('') : `<div class="wizard-term-line muted">${esc(t('onboarding.terminal_empty'))}</div>`;
    }

    function html() {
      if (!logPath()) return '';
      const open = isOpen();
      return `<div class="wizard-analysis-term">
          <button type="button" class="link-btn small" data-act="terminal-toggle" data-testid="wizard-analysis-terminal-toggle" aria-controls="wizard-analysis-terminal" aria-expanded="${open}">${esc(t(open ? 'onboarding.terminal_hide' : 'onboarding.terminal_show'))}</button>
          <div class="wizard-analysis-terminal mono" id="wizard-analysis-terminal" role="log" aria-live="polite" tabindex="0" data-testid="wizard-analysis-terminal" data-log-path="${esc(logPath())}"${open ? '' : ' hidden'}>${body()}</div>
        </div>`;
    }

    const node = () => document.getElementById('wizard-analysis-terminal');
    // to the last line (after each draw of the step too)
    function scroll() {
      const el = node();
      if (!el || el.hidden) return;
      el.scrollTop = el.scrollHeight;
    }
    function paint() {
      const el = node();
      if (!el) return;
      el.innerHTML = body();
      scroll();
    }

    function read() {
      const c = cur();
      const projectId = c?.projectId;
      if (!projectId || !logPath() || !api.onboardingLogTail) return;
      const n = ++reads;
      Promise.resolve().then(() => api.onboardingLogTail(projectId))
        .then((r) => {
          if (n !== reads || cur() !== c || typeof r?.text !== 'string' || r.text === c.terminalText) return;
          c.terminalText = r.text;
          if (!isOpen()) return;
          if (node()) paint(); // in place: the step's controls keep their focus
          else renderSoon(); // not drawn yet: the step draws it with the lines
        })
        .catch(() => {}); // the lines stay as they are, the next read tells
    }

    // each second: the running phases' clocks in place, then the log
    function tick() {
      for (const el of document.querySelectorAll('[data-testid^="wizard-job-time-"][data-started]')) {
        const since = Date.parse(el.getAttribute('data-started'));
        if (Number.isFinite(since)) el.textContent = elapsed(Date.now() - since);
      }
      follow();
    }

    function stop() {
      clearInterval(timer);
      timer = null;
    }

    function follow() {
      if (!cur() || !logPath()) { stop(); return; }
      read();
      if (running()) timer ||= setInterval(tick, TICK_MS);
      else stop(); // the read above says how it ended
    }

    function onClick(e) {
      const c = cur();
      if (!c || e.target?.closest?.('[data-act]')?.dataset.act !== 'terminal-toggle') return false;
      c.terminalOpen = !isOpen();
      renderSoon();
      document.querySelector('[data-testid="wizard-analysis-terminal-toggle"]')?.focus?.();
      return true;
    }

    return {
      follow,
      html,
      jobTime,
      onClick,
      scroll,
      stop,
    };
  };
}());
