// @ts-check
// The simulated provider's plan answers (#331), apart from providers.js (code-health.md, 'File size
// ratchet'): write-doc's first draft of a plan with two steps, and file_issues filing one issue per
// step, so a simulated plan's sign-off lists several issues. Applied by providers.js mockAnswer.

// write-doc's first draft of a plan (its prompt: "the first draft of the plan of `<item>`"): a plan
// DocModel's lint accepts, with two steps in its Order of work. No `# ` heading: the item keeps the
// title its earlier documents give it.
function mockPlanDraft(prompt) {
  const m = /first draft of the plan of `([^`]+)`/.exec(String(prompt ?? ''));
  if (!m) return null;
  const date = new Date().toISOString().slice(0, 10);
  const doc = (link, sections) => ['---', `item: ${m[1]}`, 'stage: plan', 'status: draft', `date: ${date}`, link, '---', '',
    ...sections.flatMap(([title, ...body]) => [`## ${title}`, '', ...body, '']), ''].join('\n');
  return {
    source_text: doc('translation: plan.pt-BR.md', [
      ['Files that change', '- src/feature.js (simulated)'],
      ['Order of work', '1. Add the feature (simulated).', '2. Show it on the screen (simulated).'],
      ['Risks', 'None found (simulated).'],
      ['Proof', 'The unit tests (simulated).'],
    ]),
    translation_text: doc('source: plan.md', [
      ['Arquivos que mudam', '- src/feature.js (simulado)'],
      ['Ordem do trabalho', '1. Adicionar a funcionalidade (simulado).', '2. Mostrá-la na tela (simulado).'],
      ['Riscos', 'Nenhum encontrado (simulado).'],
      ['Prova', 'Os testes unitários (simulado).'],
    ]),
  };
}

// write-doc's file_issues (its prompt: "file one issue per step"): one issue per step of
// mockPlanDraft's Order of work, titled as the prompt asks. Number 0: the sign-off's service numbers a
// simulated run's issues after the project's highest (packages/engine/fronts/plan/channels/plan-signoff.js).
function mockFiledIssues(prompt) {
  const text = String(prompt ?? '');
  if (!/file one issue per step/.test(text)) return null;
  const title = /the title "(.*): <the step's short name>"/.exec(text)?.[1] || 'Plan';
  const filed = ['Add the feature', 'Show it on the screen'].map((step) => ({ action: 'created', number: 0, url: '', title: `${title}: ${step}` }));
  return { filed, summary: `Filed ${filed.length} issues, one per step of the plan (simulated).` };
}

// Overlays the plan answers on a schema's mock answer `out` (in place)
function applyMockPlan(out, prompt) {
  if (!out || typeof out !== 'object') return;
  if ('source_text' in out) Object.assign(out, mockPlanDraft(prompt));
  if (Array.isArray(out.filed)) Object.assign(out, mockFiledIssues(prompt));
}

module.exports = {
  applyMockPlan,
};
