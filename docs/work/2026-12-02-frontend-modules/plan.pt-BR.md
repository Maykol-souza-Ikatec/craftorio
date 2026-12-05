---
item: 2026-12-02-frontend-modules
issue: "#172 (fase 2: frontend; sub-issues abaixo)"
stage: build
status: approved          # aprovado pelo dono em 02/12/2026, questões D1 a D4 conforme a recomendação
spec: spec.pt-BR.md (aprovada)
date: 2026-12-02
translation: plan.md
---

# Plano: o frontend em módulos

Dez passos, uma issue cada. Todo passo deixa a main verde e pode parar ali. O passo 6 espera o
#175 (a seleção por módulo do engine), o passo 10 o #218 (as suítes E2E das telas mudadas).

```mermaid
flowchart LR
  A[1 · Mapa e relatório] --> B[2 · Regra de globais<br/>e ratchet]
  A --> C[3 · Testes com dono]
  A --> D[4 · Harness por módulo<br/>página gerada]
  A --> E[5 · Namespaces do catálogo]
  C --> F[6 · Seleção por módulo]
  D --> F
  E --> F
  B --> G[7 · Quebrar o app.js<br/>sem ciclo]
  G --> H[8 · Globais públicas tipadas]
  H --> I[9 · Contratos de tela]
  F -.-> J[10 · Medir, um mapa<br/>com o #218]
```

## Ordem do trabalho

1. **Mapa de módulos e relatório (#239).** `fronts/modules.json`: o módulo e a camada de cada arquivo do front, os
   arquivos, as globais oferecidas e os canais de cada módulo; o `scripts/dep-map.js` imprime a matriz.
   **Arquivos:** `fronts/modules.json`, `scripts/source-tree.js`, `scripts/dep-map.js`, `scripts/check.js`.
   **Pronto quando:** os 308 arquivos do front caem em 33 módulos; um arquivo sem módulo reprova o
   `npm run check`; o relatório mostra 1.109 usos e 56 contra as camadas.
2. **Regra de globais com ratchet (#240).** A regra `modules` do #173 passa a ler as globais da página.
   **Arquivos:** `scripts/layers.js`, `apps/desktop/test/layers-345.test.js`.
   **Pronto quando:** um uso novo de global para cima ou de tela para tela reprova o check nomeando
   arquivo, global e módulos; os 56 ficam congelados com motivo; uma entrada velha reprova até sair.
3. **Todo teste do front no seu módulo (#241).** Os 714 testes do front vão para `fronts/<front>/test/<suíte>/` e
   `packages/ui-kit/test/<módulo>/`; uma guarda para teste sem dono. Um PR por front.
   **Arquivos:** as pastas de teste, `test/test-suite-layout-305-306.test.js`, `docs/agents/testing.md`.
   **Pronto quando:** todo teste do front tem um módulo dono; os 48 testes sem dono de `build/home` têm
   lugar.
4. **Harness da página por módulo, página gerada (#242).** `loadApp({ modules })` carrega as camadas de base e os
   módulos nomeados; as listas do `index.html` são geradas a partir do mapa; o `test-reads.js` liga um
   teste de página aos arquivos dos seus módulos.
   **Arquivos:** `packages/ui-kit/test/renderer-app-harness.js`, `agent-chat-page-harness.js`,
   `fronts/plan/test/discovery-board-harness.js`, `apps/*/renderer/index.html`,
   `scripts/generated-files.js`, `packages/engine/engine/test-reads.js`.
   **Pronto quando:** mudar o `toast.js` seleciona os testes de página que o carregam (0 hoje); a página
   gerada é idêntica, byte a byte, à de hoje.
5. **Namespaces do catálogo (#243).** Cada um dos 124 namespaces tem dono no mapa (81 de um módulo, 25 de dois ou
   três, 12 comuns); uma chave mudada seleciona os testes dos donos.
   **Arquivos:** `fronts/modules.json`, `packages/engine/engine/affected-tests.js`,
   `apps/desktop/test/i18n-catalog-check-329.test.js`.
   **Pronto quando:** mudar uma chave de `backlog.` seleciona os testes de `build/backlog` e as guardas do
   catálogo, não os 91 testes que leem o `en.json`.
6. **Seleção por módulo nos runs (#244).** O front entra no `scope: module` do #175: testes próprios, contratos
   dos consumidores, telas de um schema de canal mudado, guardas.
   **Arquivos:** `packages/engine/engine/affected-tests.js`, `suite-step.js`, `workflows/*.yaml`.
   **Pronto quando:** o replay das 86 rodadas de UI deste estudo seleciona os conjuntos estimados; a suíte
   inteira na release e à noite não muda.
7. **Quebrar o `app.js`, sem ciclo (#245).** Um registro de boot para os inits do kit de run; `esc`, `$`, `errMsg`
   para o design kit; navegação para settings e dashboard pela moldura.
   **Arquivos:** `packages/ui-kit/app.js`, `view-registry.js`, o kit de run, os 13 usos de settings.
   **Pronto quando:** a lista congelada está vazia; nenhum ciclo de módulos; o `app.js` usado por menos de
   40 arquivos.
8. **Globais públicas tipadas (#246).** Uma entrada por módulo com `// @ts-check` e JSDoc, tipada no
   `page-globals.js`; ler uma global não oferecida é violação, com ratchet.
   **Arquivos:** a entrada de cada módulo, `packages/contract/page-globals.js`, `jsconfig.pages.json`.
   **Pronto quando:** os módulos de base e cinco telas estão tipados; o `npm run typecheck` passa.
9. **Contratos de tela (#247).** `contract.test.js` por tela: seus canais existem, as respostas falsas dos seus
   testes de página batem com o schema de cada canal; o hash de schema de um canal seleciona suas telas.
   **Arquivos:** `fronts/*/test/<suíte>/contract.test.js`, `packages/ui-kit/test/helpers/screen-contract.js`,
   `scripts/contract.js`.
   **Pronto quando:** os 61 canais chamados por mais de uma tela são cobertos primeiro; uma mudança de
   schema seleciona exatamente as telas que o chamam.
10. **Medir, um mapa com o #218 (#248).** A medição do estudo vira um script do repositório; o mapeamento de
    arquivos mudados → suítes E2E do #218 lê o mapa de módulos, para que os dois nunca discordem.
    **Arquivos:** `scripts/front-module-metrics.js` (novo), `scripts/e2e-screens.js` (#218), `scripts/check.js`.
    **Pronto quando:** o script reproduz a linha de base com até 10% de diferença (884 arquivos, 469 s por
    rodada de UI; suíte por run de UI 554 s no modelo, 507 s medidos, mediana); números publicados no #172
    depois dos passos 4, 6 e 7.

> [!NOTE]
> **Esperado (estimativa):** tempo de suíte nas rodadas de UI de 11,7 h para 10,9 h só com o passo 6; com
> os módulos do engine do #172, 9,5 h; com o `service` dividido por tela (#179), 8,5 h. Por run de UI,
> de 554 s para 340 s no melhor caso: cerca de 3,6 minutos de um run de 65 minutos.

## Riscos

> [!WARNING]
> **O passo 3 move 714 arquivos** e o passo 4 reescreve as listas da página: entram sozinhos, front por
> front, com o roadmap calmo.

> [!WARNING]
> **O passo 4 seleciona mais testes de página** (182 por rodada de UI, mediana): fecha um buraco, e custa
> tempo até o harness menor deixar cada teste de página mais rápido.

> [!WARNING]
> **O passo 7 é o trabalho de verdade**: 56 usos a desfazer, a maioria no `app.js`; cada módulo de base
> entra no seu PR.

## Progresso

| Passo | Status | Run | Commit / PR |
|---|---|---|---|
| 1. Mapa de módulos e relatório (#239) | não iniciado | | |
| 2. Regra de globais com ratchet (#240) | não iniciado | | |
| 3. Todo teste do front no seu módulo (#241) | não iniciado | | |
| 4. Harness da página por módulo, página gerada (#242) | não iniciado | | |
| 5. Namespaces do catálogo (#243) | não iniciado | | |
| 6. Seleção por módulo nos runs (#244) | não iniciado | | |
| 7. Quebrar o `app.js`, sem ciclo (#245) | não iniciado | | |
| 8. Globais públicas tipadas (#246) | não iniciado | | |
| 9. Contratos de tela (#247) | não iniciado | | |
| 10. Medir, um mapa com o #218 (#248) | não iniciado | | |
