// @ts-check
// The PRs / MRs screen's diffs (pulls-preview.js; split out of it by #231 to keep it under the file size cap).
// fileHtml(diff, comment, path): #227's Files changed tab's diff, each hunk and line with its test id and both line
// numbers ("" on the side it lacks). reviewHtml(diff, path, drafted, ctx): the Review's diff, each line with its
// number (the new side's, the old one for a removed line); a line of the new side has "Comment on line n" (shown on
// hover / focus), #228's composer under the line it comments, a drafted line marked. ctx: { L (the screen's texts in
// the platform's words), composer (the comment being written), platform (its id: "to GitHub / GitLab"), busy }.
// Uses app.js globals (esc).
// Browser: window.PullsDiff = { fileHtml, reviewHtml }.

(() => {
  const hunkHtml = (text, attrs = '') => `<div class="pulls-diff-line pulls-diff-hunk"${attrs}><span class="pulls-diff-n"></span><span class="pulls-diff-s"></span><span class="pulls-diff-t">${esc(text)}</span></div>`;

  function fileHtml(diff, comment, path = '') {
    const rows = diff.hunks.flatMap((h) => [{ kind: 'hunk', text: h.header }, ...h.lines]);
    const n = (v) => esc(v ?? '');
    const row = (l) => (l.kind === 'hunk'
      ? hunkHtml(l.text, ' data-testid="pull-diff-hunk"')
      : `<div class="pulls-diff-line pulls-diff-${esc(l.kind)}${comment && l.new === comment.line ? ' mark' : ''}" data-testid="pull-diff-line" data-kind="${esc(l.kind)}" data-old="${n(l.old)}" data-new="${n(l.new)}"><span class="pulls-diff-n">${n(l.kind === 'del' ? l.old : l.new)}</span><span class="pulls-diff-s">${{ add: '+', del: '−' }[l.kind] || ''}</span><span class="pulls-diff-t">${esc(l.text)}</span></div>`);
    return `<div class="pulls-diff mono" data-testid="pull-diff" data-path="${esc(path)}" data-commit="${esc(diff.commit || '')}">${rows.map(row).join('')}</div>`;
  }

  // #228: the comment being written on a diff line: to the agent or straight to the platform, its text, Add to the draft
  function composerHtml(c, { L, platform, busy }) {
    const to = (v, key) => `<button type="button" class="${c.to === v ? 'active' : ''}" aria-pressed="${c.to === v}" data-testid="pr-comment-to-${v}" data-pp-act="composer-to" data-value="${v}">${esc(L(key))}</button>`;
    return `<div class="pulls-composer" data-testid="pr-comment-composer"><div class="pulls-composer-head"><span class="pulls-label">${esc(L('comment_on_line', { line: c.line }))}</span><div class="seg sm pulls-push" role="group" aria-label="${esc(L('send_to_label'))}">${to('agent', 'to_agent')}${platform ? to(platform, 'to_github') : ''}</div></div>
        <label class="pulls-sr" for="pulls-pp-comment">${esc(L('comment_label'))}</label><textarea id="pulls-pp-comment" rows="2" data-pp-composer>${esc(c.body)}</textarea>
        ${c.error ? `<p class="pulls-error" role="alert">${esc(c.error)}</p>` : ''}
        <div class="pulls-composer-foot"><button type="button" class="btn sm" data-pp-act="composer-cancel">${esc(L('cancel'))}</button><button type="button" class="btn sm pulls-acc" data-testid="pr-comment-add" data-pp-act="composer-add"${busy ? ' disabled' : ''}>${esc(L('add_to_draft'))}</button></div></div>`;
  }

  function reviewHtml(diff, path, drafted, ctx) {
    const { L, composer } = ctx;
    const rows = diff.hunks.flatMap((h) => [{ kind: 'hunk', text: h.header }, ...h.lines]);
    return `<div class="pulls-diff mono">${rows.map((l) => {
      if (l.kind === 'hunk') return hunkHtml(l.text);
      const line = l.kind === 'del' ? null : l.new;
      const mark = line != null && drafted.has(line) ? ' mark' : '';
      const add = line != null ? `<button type="button" class="pulls-diff-c" data-testid="pr-diff-comment" data-pp-act="line-comment" data-line="${esc(line)}" aria-label="${esc(L('comment_on_line', { line }))}" title="${esc(L('comment_on_line', { line }))}">${window.Icons.icon('plus')}</button>` : '';
      const row = `<div class="pulls-diff-line pulls-diff-${l.kind}${mark}" data-testid="pr-diff-line" data-path="${esc(path)}" data-line="${esc(line ?? '')}"><span class="pulls-diff-n">${esc(l.kind === 'del' ? l.old : l.new ?? '')}</span><span class="pulls-diff-s">${add || ({ del: '−' }[l.kind] || '')}</span><span class="pulls-diff-t">${esc(l.text)}</span></div>`;
      return composer && composer.path === path && composer.line === line ? row + composerHtml(composer, ctx) : row;
    }).join('')}</div>`;
  }

  window.PullsDiff = { fileHtml, reviewHtml };
})();
