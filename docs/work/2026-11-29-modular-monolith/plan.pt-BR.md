---
item: 2026-11-29-modular-monolith
issue: "#172 (sub-issues #173 a #180)"
stage: build
status: accepted          # aceito pelo dono (engenheiro / tech lead) em 29/11/2026
spec: spec.md (signed off)
date: 2026-11-29
source: plan.md (English)
---

# Plan: o engine como monólito modular

Oito passos, uma issue cada. Cada passo deixa a main verde e pode parar ali.

```mermaid
flowchart LR
  A[1 · Mapa e regra<br/>#173] --> B[2 · Testes com dono<br/>#174]
  B --> C[3 · Seleção por módulo<br/>#175]
  A --> D[4 · Entradas tipadas<br/>#176]
  D --> E[5 · Quebrar o ciclo<br/>#177]
  D --> F[6 · Contratos<br/>#178]
  E -.-> G[7 · Dividir run e service<br/>#179]
  F -.-> H[8 · Medir de novo<br/>#180]
```

## Arquivos que mudam

**Novos**
- `packages/engine/modules.json`: o módulo de cada arquivo, a camada e a entrada de cada módulo.
- `packages/engine/domains/<módulo>/index.js`: a entrada pública tipada, uma por módulo.
- `packages/engine/test/<módulo>/contract.test.js` e `packages/engine/test/helpers/module-contract.js`.
- `scripts/module-metrics.js`: os números do grafo e dos runs.

**Alterados**
- `scripts/layers.js`, `scripts/check.js`: a regra `modules`, a regra de import profundo, as listas que só encolhem, o relatório.
- `scripts/typecheck.js`: as entradas em `CHECKED`.
- `scripts/contract.js`, `scripts/generated-files.js`: um hash por módulo.
- `packages/engine/engine/affected-tests.js`, `packages/engine/engine/suite-step.js`, `scripts/affected-tests.js`: a seleção por módulo.
- `workflows/ai-development-local-hero.yaml` e os workflows que compartilham seus passos de suíte: `scope: module`.
- `packages/engine/test/`: 326 arquivos de teste da raiz movidos para `test/<módulo>/`.
- `packages/engine/engine/run/`, `packages/engine/engine/machine-actions.js`: o registro de passos.
- Docs: `docs/agents/engine.md`, `docs/agents/testing.md`, `docs/features/test-options.md`.

## Ordem do trabalho

1. **Mapa e regra (#173).** `modules.json`, a regra no `npm run check`, as 75 violações congeladas. Nenhum arquivo muda de lugar.
2. **Testes com dono (#174).** Os 326 testes da raiz vão para `test/<módulo>/`; uma guarda para teste sem dono. Um PR só, com poucos runs abertos.
3. **Seleção por módulo (#175).** `scope: module` no passo de suíte e na rodada final; a suíte inteira na release e à noite. Esperado: 460 s → cerca de 382 s de suíte por run.
4. **Entradas tipadas (#176).** Um `index.js` por módulo com `// @ts-check`, as folhas primeiro; imports profundos num ratchet (1 101 hoje).
5. **Quebrar o ciclo (#177).** O registro de passos, utilitários que descem, `workspace → providers` invertido; a lista congelada chega a zero.
6. **Contratos (#178).** `contract.test.js` e um hash por módulo, os cinco mais consumidos primeiro. Esperado: cerca de 263 s de suíte por run.
7. **Dividir `run` e `service` (#179).** Por funcionalidade, até no máximo 30 arquivos de código por módulo.
8. **Medir de novo (#180).** Os mesmos números da linha de base, depois dos passos 3, 5 e 6.

> [!NOTE]
> **Pronto quando:** não há ciclo entre módulos, todo módulo tem entrada tipada e teste de contrato, e o tempo de suíte por run medido está no #172 contra a linha de base de 460 s.

## Riscos

> [!WARNING]
> **O passo 2 move 326 arquivos.** Branches abertas que mexem neles conflitam. Ele entra sozinho, com o roadmap calmo.

> [!WARNING]
> **O passo 3 roda menos testes.** O que um run deixa passar aparece à noite. O passo 8 conta esses casos; se passarem de um por semana, a seleção volta um nível (os testes inteiros dos consumidores).

> [!WARNING]
> **Os passos 5 e 6 são o trabalho de verdade.** 75 `require` a desfazer e testes de contrato para 23 módulos. Cada módulo entra no seu PR.

## Progresso

| Passo | Status | Run | Commit / PR |
|---|---|---|---|
| 1. Mapa de módulos e regra no check (#173) | not started | | |
| 2. Todo arquivo de teste no seu módulo (#174) | not started | | |
| 3. Seleção da suíte por módulo (#175) | not started | | |
| 4. Entradas públicas tipadas (#176) | not started | | |
| 5. Nenhum require para cima, sem ciclo (#177) | not started | | |
| 6. Testes de contrato e hashes (#178) | not started | | |
| 7. `run` e `service` divididos (#179) | not started | | |
| 8. Medido de novo (#180) | not started | | |
