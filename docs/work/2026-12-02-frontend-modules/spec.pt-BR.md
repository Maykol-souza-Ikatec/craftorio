---
item: 2026-12-02-frontend-modules
issue: "#172 (fase 2: frontend)"
stage: design
status: approved          # aprovado pelo dono em 02/12/2026, questões D1 a D4 conforme a recomendação
intent: intent.pt-BR.md (aprovada)
approver: Eduardo Galbiati (product owner, tech lead)
date: 2026-12-02
translation: spec.md
---

# Spec: o frontend em módulos

Os mesmos scripts, reagrupados em 33 módulos. Um módulo usa só as globais públicas das camadas abaixo dele.

![33 módulos do front em 6 camadas](images/layers-proposed.png)

## Requisitos

**R1. Mapa de módulos.** `fronts/modules.json` dá a todo arquivo-fonte do front (fronts, kit de UI,
modelos compartilhados, catálogos, as pastas de página dos apps) um módulo, e a todo módulo uma camada, seus
arquivos, as globais que oferece e os canais que chama. Um módulo de tela é uma suíte E2E do
`e2e-suites.json`. Um arquivo sem módulo reprova o `npm run check`.

**R2. Camadas conferidas.** Um script que lê uma global de outro módulo, ou requer um arquivo dele, da mesma
camada ou de uma acima, reprova o `npm run check`, nomeando os dois arquivos e a global, a não ser que
esteja na lista congelada. Telas nunca usam umas às outras.

**R3. Ratchet.** A lista congelada começa com os 56 usos de hoje (41 para cima, 15 de tela para tela) de
1.109 e só encolhe; uma entrada que nenhum arquivo tem mais reprova até sair da lista.

**R4. Testes têm dono.** Todo arquivo de teste do front pertence a um módulo, pela pasta
(`fronts/<front>/test/<suíte>/`, `packages/ui-kit/test/<módulo>/`). Um teste sem dono reprova o check.

**R5. Testes de página carregam seus módulos.** O harness da página carrega as camadas de base e os módulos
que o teste nomeia (`loadApp({ modules: ['build/backlog'] })`), não os 234 scripts. A seleção alcança um
teste de página quando muda um arquivo desses módulos.

**R6. Página gerada.** As listas de scripts e de folhas de estilo do `index.html` são geradas a partir do
mapa, por app, e conferidas pela regra `generated`.

**R7. Namespaces do catálogo.** Cada namespace do catálogo (o prefixo da chave, `backlog.`, `run_list.`…)
pertence a um módulo, ou ao `base/i18n` como comum. Uma chave mudada seleciona os testes do dono e as
guardas do catálogo.

**R8. Globais públicas tipadas.** Cada módulo oferece suas globais a partir de uma entrada com
`// @ts-check` e JSDoc, tipada em `packages/contract/page-globals.js`; outro módulo que lê uma global que a
entrada não oferece reprova o check, com ratchet.

**R9. Contratos de tela.** Cada módulo de tela tem `contract.test.js`: todo canal que ele chama existe em
`packages/contract`, e as respostas falsas que seus testes de página dão batem com o schema do canal. Um
canal cujo hash de schema muda seleciona os testes de toda tela que o chama.

**R10. Seleção por módulo.** A suíte de um run roda: os testes dos módulos mudados; os testes de contrato
dos consumidores (os testes inteiros deles quando o hash das globais públicas mudou); as telas que chamam um
schema de canal mudado; as guardas; os testes que leem um caminho mudado. O lado do engine segue o #172
(R5 de lá).

**R11. E2E por tela.** O E2E de um run roda `@issue-<n>`, `@smoke` e as suítes das telas mudadas, como o
#218 decidiu; os arquivos mudados chegam às suítes pelo mapa de módulos, para que módulos e suítes E2E nunca
se afastem. Todas as suítes rodam na release e à noite.

**R12. Sem ciclo.** A lista congelada do R3 chega a zero: nenhum módulo usa uma camada acima ou uma tela
irmã.

**R13. Medido.** Os scripts do estudo imprimem os números do grafo e dos runs; publicados depois de R5, R10
e R12.

## Desenho

![Módulos propostos: quem usa quem](images/matrix-proposed.png)

| Camada | Módulos | Feito de | Arquivos |
|---|---|---|---|
| 5 | `shell/composition` | `apps/desktop/renderer`, `apps/web/renderer` (a página gerada) | 5 |
| 4 | 23 telas + 3 homes | `fronts/*/views/*` por suíte E2E; `ui-kit/views/*`; `fronts/*/<front>-home.js` | 159 |
| 3 | `base/run-kit` | as partes de run do kit: lista de runs, meta, gates, turno ao vivo, run 3D, gaveta de início, inputs | 48 |
| 2 | `shell/frame` | `app.js`, registro de views, navegação, menus, toasts, diálogos, notificações | 20 |
| 1 | `base/design-kit`, `base/page-api` | select, status pill, intervalo de datas, visualizadores, `style.css`; `window.api` | 17 |
| 0 | `base/models`, `base/i18n` | `packages/shared` (a camada 0 do #172); `i18n.js` e os catálogos | 59 |

As maiores telas: `analyser/city-and-quality` (29 arquivos, 68 testes), `build/backlog` (15, 99),
`build/project-wizard` (14, 35), `build/run` (12, 55). O que cruza as camadas hoje, e como sai:

| Uso contra as camadas | Usos | Como sai |
|---|---|---|
| `app.js` → kit de run (`initStartDrawer`, `initUsageWidget`, `noteRunMeta`, `initSupervisorDrawer`…) | 25 | um registro de boot: cada módulo registra seu init; a moldura chama a lista |
| moldura, kit e telas → `settings` (`showSettingsTab`, `Settings`) e `dashboard` (`renderDashboard`) | 13 | navegação pela moldura (`showView('settings', { tab })`) |
| `run-list.js` → `workflows.js`; `projects` → `workflows` | 5 | a peça compartilhada desce para o kit de run |
| gaveta de início, `arena`, `duo` → `Setup`; `command-hint.js` → dock do terminal | 5 | a checagem de CLIs do `Setup` desce para o kit de run; a dica pede à moldura |
| `toast.js`, `image-viewer.js` → `app.js` (`esc`, `errMsg`), `image-viewer.js` → `ArtifactMenu` | 4 | `esc`, `$`, `errMsg` descem para o design kit; o menu é passado como parâmetro |
| `run.js` → agentes e release da cidade (`ProjectCityAgents`) | 2 | a tela de run os recebe pelo registro |
| modelos compartilhados → globais da página (`StatusPill`, `$`) | 2 | o trecho só de página vai para o lado da página |

O ciclo de 8 módulos (moldura, kit de run, design kit, modelos e quatro telas) fecha nesses usos.

O que um run testa, antes e depois:

```mermaid
flowchart LR
  A[1 · Mudança<br/>tela + canal + textos] --> B[2 · Testes próprios<br/>dos módulos mudados]
  B --> C[3 · Consumidores<br/>testes de contrato]
  C --> D[4 · Telas de um<br/>schema de canal mudado]
  D --> E[5 · Guardas e E2E<br/>das telas mudadas]
  E -.-> F[6 · Suítes inteiras<br/>release e noite]
```

![Por que um run de UI seleciona ~900 arquivos de teste](images/selection-sources.png)

![Tempo de suíte das rodadas de UI por cenário](images/suite-scenarios.png)

> [!NOTE]
> O hoje é medido em 86 rodadas reais de UI. Os cenários são estimativas: os testes de um módulo
> aproximados pelos que importam, leem ou citam seus arquivos; os do engine como no #172 (testes que
> requerem o módulo); um arquivo de contrato por módulo consumidor; tempo como 59 s + 0,56 s por arquivo
> de teste, ajustado em 241 rodadas.

- **A regra** mora no `scripts/layers.js`, com as globais que o `scripts/dep-map.js` já encontra.
- **O harness da página** lê o mapa em vez do `index.html`; o `test-reads.js` aprende que um teste de
  página lê os arquivos dos seus módulos.
- **Os catálogos** mantêm um arquivo unido por idioma para a página; a divisão por namespace é gerada.
- **As imagens** são desenhadas em SVG (`images/*.svg`, as fontes); os PNGs ao lado são renderizados a partir delas para o site.

## Pontos de atenção

> [!WARNING]
> **Sozinho, o ganho é pequeno.** Os módulos do front economizam cerca de 7% do tempo de suíte das rodadas
> de UI: cortam os catálogos e o index.html, mas acrescentam os testes de página que o harness roda hoje
> sem serem selecionados (182 por rodada, mediana). O ganho está junto com o #172: 19%, e 28% com o
> `service` dividido por tela.

> [!WARNING]
> **Nomes de globais.** O verificador casa identificadores, não escopos: um `esc` local pode parecer a
> global. A lista congelada é revisada à mão uma vez; as entradas tipadas (R8) tiram a adivinhação.

> [!WARNING]
> **A página compartilha estado.** `window.api`, o `localStorage` e o estado da moldura são de todos; um
> contrato por módulo não vê uma tela quebrando outra por eles. As suítes E2E das telas mudadas (#218) rodam em todo run.

> [!NOTE]
> **Mover 714 arquivos de teste** (R4) conflita com branches abertos: um PR por front, com poucos runs
> abertos.

## Decisões

O dono aprovou as questões em aberto da intenção em 02/12/2026, conforme a recomendação:

| Questão | Decisão (dono, 02/12/2026) |
|---|---|
| D1 | Fase 2 do #172, não um épico novo |
| D2 | Um módulo é uma suíte E2E de tela do `e2e-suites.json` (R1) |
| D3 | O `index.html` é gerado a partir do mapa de módulos (R6) |
| D4 | Os catálogos se dividem primeiro por namespace no mapa, os arquivos depois (R7) |

## Questões em aberto

**D5. As homes e as telas do shell ficam separadas?**
**Recomendado:** sim, por enquanto (`build/home` tem 48 testes sem tela nomeada: o dono deles sai no R4).

**D6. Os modelos compartilhados ganham donos entre as telas?**
**Recomendado:** não neste item. Ficam na camada 0 do #172; um modelo que uma tela só usa vai para ela
depois.
