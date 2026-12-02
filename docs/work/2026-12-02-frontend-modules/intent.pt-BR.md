---
item: 2026-12-02-frontend-modules
issue: "#172 (fase 2: frontend)"
stage: plan
status: approved          # aprovado pelo dono em 02/12/2026, questões D1 a D4 conforme a recomendação
author: Claude (sessão do Code), a partir do pedido do dono e do estudo de 2026-12-02
approver: Eduardo Galbiati (product owner)
date: 2026-12-02
translation: intent.md
---

# Intenção: o frontend em módulos

## Problema

O front é uma página só. `apps/desktop/renderer/index.html` carrega, em ordem, 234 scripts clássicos e 49
folhas de estilo, que conversam por 986 globais em `window`. A seleção de testes segue o `require()`; a
página segue o `<script>`. Os dois discordam, e o run paga pelos dois erros.

- **Seleção demais pelos modelos compartilhados.** Um arquivo de `packages/shared` é carregado pela página
  e requerido pelo engine. Mudar um seleciona 779 arquivos de teste (mediana), a maioria do engine: a
  seleção percorre o grafo do engine (#172). Só o `i18n.js` alcança 1.439 dos 1.921 arquivos de teste.
- **Seleção de menos para os scripts da página.** Um script de tela seleciona só os testes que citam o
  caminho dele (8, mediana); o `toast.js` não seleciona nenhum. Mas 261 testes carregam a página inteira
  pelo harness da página (`packages/ui-kit/test/renderer-app-harness.js`) e executam todos os scripts.
- **Dois hubs.** O `app.js` é usado por 134 arquivos (`esc`, `errMsg`, `$`, `showToast`, `showView`…) e
  chama de volta o kit de run e duas telas; os catálogos (`en.json`, `pt-BR.json`: 8.515 chaves, 1,3 MB)
  são lidos por 91 testes e editados pela maioria dos runs de UI.
- **Os runs.** As 86 rodadas de suíte que mexeram na UI, de 2026-11-25 a 2026-12-02, selecionaram 884
  arquivos de teste e levaram 469 s (medianas). O front em si (index.html, telas, kit) trouxe 3,7% desses
  arquivos; os arquivos do engine mudados no mesmo run, 58%; os modelos compartilhados, 14%; os catálogos,
  8%. Das 86 rodadas, 77 também mudaram o engine: um run de UI é um run full-stack.

![Hoje: uma página, um escopo global](images/today-page.png)

![Testes selecionados pela mudança de um arquivo](images/reach-per-file.png)

Por que agora: as suítes E2E acabaram de ser divididas por tela (#217–#221), o que dá as fronteiras dos
módulos de graça, e o #172 vai mudar como o run seleciona testes: o front deve entrar nessa regra, não
manter uma segunda.

## Resultado proposto

- Todo arquivo do front pertence a **um de 33 módulos em 6 camadas**: um módulo por suíte E2E de tela, uma
  home por front, a moldura do shell, o kit de run, o design kit, a API da página, modelos e i18n.
  O `npm run check` recusa um uso de global ou um require novo contra as camadas.
- Um teste que dirige uma tela **carrega os módulos dessa tela**, não a página; a seleção sabe quais.
- Cada módulo tem **seu próprio namespace no catálogo**; mudar um texto seleciona os testes dos módulos
  donos dele.
- Cada tela tem um **teste de contrato com os canais que chama**, conferido contra `packages/contract`.
- Um run que muda uma tela roda **os testes do módulo, os testes de contrato dos consumidores e as suítes E2E das telas mudadas (#218)**; as suítes inteiras de unidade e E2E rodam na release e à noite, como o #172 decidiu.
- O ganho é **medido** com os scripts deste estudo, antes e depois.

## Usuários e sistemas afetados

- **O dono e o roadmap**: runs de UI mais curtos quando o lado do engine entrar também (estimativa: suíte
  −19% a −28% nas rodadas de UI), e testes de página que rodam quando a página que testam muda.
- **Os agentes** (desenvolvedor, escritor de testes, revisor): uma tela e as globais públicas das camadas
  abaixo para ler, em vez de 234 scripts.
- **O front**: `fronts/*/views`, `packages/ui-kit`, `packages/shared/i18n*`, `apps/*/renderer`, seus 714
  arquivos de teste e os harnesses da página.
- **O ferramental**: `scripts/layers.js`, `scripts/dep-map.js`, `scripts/source-tree.js`,
  `scripts/generated-files.js`, `packages/engine/engine/affected-tests.js` e `test-reads.js`,
  `packages/contract/page-globals.js`, `jsconfig.pages.json`, `e2e-suites.json`.
- **Não afetados**: o que o usuário vê; o hash do contrato dos canais; projetos que não o Craftorio.

## Restrições

- **Sem reescrita, sem bundler.** Os scripts clássicos ficam; um módulo é uma lista de arquivos e as globais
  que oferece.
- **JavaScript com JSDoc**, como o #172 decidiu; os tipos da página ficam no `jsconfig.pages.json`.
- **Nenhuma ferramenta nova.** A regra estende o `scripts/layers.js`, que o `scripts/dep-map.js` já alimenta
  com as globais da página.
- **As regras do engine são as do #172.** O front acrescenta seus módulos; o lado do engine, `service`
  incluído, segue o #172.
- **Nunca mais verde do que é.** A suíte inteira continua rodando antes de uma release.

## Questões em aberto

**D1. Fase 2 do #172 ou um épico novo?**
**Recomendado:** fase 2 do #172. Sozinhos, os módulos do front economizam cerca de 7% do tempo de suíte das
rodadas de UI; com os módulos do engine, 19%, e 28% com o `service` dividido por tela. O ganho está no par.
**Decidido (dono, 02/12/2026):** conforme a recomendação.

**D2. Um módulo é uma suíte E2E?**
**Recomendado:** sim: 23 das 24 suítes de tela do `e2e-suites.json` (fora a exploratória; a `runs-list`
entra no kit de run, já que o único arquivo de página dela é usado por outros 16), mais as homes e os
módulos de base. Um mapa só para testes de unidade, E2E e dono; uma suíte dividida depois divide o módulo.
**Decidido (dono, 02/12/2026):** conforme a recomendação.

**D3. O index.html passa a ser gerado?**
**Recomendado:** sim, a partir do mapa de módulos, versionado e conferido pela regra `generated`, como o
`contract.json`. O harness da página passa a carregar a lista de um módulo em vez de ler a página.
**Decidido (dono, 02/12/2026):** conforme a recomendação.

**D4. Os catálogos se dividem no disco?**
**Recomendado:** primeiro por namespace no mapa (124 namespaces: 81 pertencem a um módulo só); os arquivos
se dividem depois, atrás de um catálogo unido gerado, para que os runs abertos continuem editando um
arquivo só enquanto isso.
**Decidido (dono, 02/12/2026):** conforme a recomendação.
