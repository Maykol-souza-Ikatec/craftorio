---
item: 2026-11-29-modular-monolith
issue: "#172"
stage: plan
status: accepted          # aceito pelo product owner em 29/11/2026, questões em aberto conforme a recomendação
author: Claude (sessão do Code), a partir do pedido do dono e do estudo de 29/11/2026
approver: Eduardo Galbiati (product owner)
date: 2026-11-29
source: intent.md (English)
---

# Intent: o engine como monólito modular

## Problema

Um run deste repositório testa muito mais do que a mudança pede, porque as pastas do engine importam umas às outras livremente.

- **Um ciclo de 25 pastas.** `packages/engine` tem 348 arquivos de código em 41 áreas, com 1 213 `require` entre áreas. Não existe ciclo entre arquivos, mas 23 domínios, `engine/` e `engine/run/` formam um ciclo só: de qualquer um chega-se a todos os outros.
- **Uma mudança pequena alcança centenas de testes.** Um arquivo típico do engine é alcançado por 179 dos 788 arquivos de teste rápidos (mediana; 579 no percentil 90). `domains/triggers` tem 2 arquivos e 5 testes próprios, e 463 arquivos de teste passam por ela.
- **Os runs pagam por isso.** Nos 64 runs concluídos de 25 a 29/11/2026 (62 h de trabalho, US$ 944), a suíte ocupou 21,7% do tempo de trabalho: 713 s de relógio por run (mediana), 460 s deles executando testes. Um run altera 10 arquivos de código e seleciona 587 arquivos de teste do engine; a última rodada roda os 11 workspaces inteiros (14 486 testes).
- **Nada diz o que uma pasta oferece.** Todo `require` entre pastas é um import profundo de um arquivo interno, então um agente que mexe numa pasta não tem fronteira até onde ler, e um revisor não distingue função pública de privada.

![Matriz de dependências de hoje: um ciclo de 25 pastas](images/matrix-today.png)

Por que agora: o roadmap roda vários runs por dia neste repositório, e cada domínio novo entra no mesmo ciclo.

## Resultado proposto

- Os arquivos do engine pertencem a **23 módulos em camadas**, e um módulo só importa módulos de camadas abaixo. O `npm run check` recusa um `require` novo contra as camadas.
- Cada módulo tem **uma entrada pública tipada**; os outros módulos não usam mais nada dele.
- Um run que altera um módulo roda **os testes desse módulo e os testes de contrato dos consumidores**, um conjunto pequeno de fumaça E2E, e mais nada. A suíte inteira roda na release e à noite.
- Os `require` que hoje quebram as camadas ficam **congelados numa lista que só encolhe**, até zero: não sobra ciclo entre módulos.
- O ganho é **medido**: o tempo de suíte por run, os testes selecionados por run e as falhas que a suíte noturna achou e um run deixou passar, antes e depois de cada passo.

## Usuários e sistemas afetados

- **O dono e o roadmap**: runs mais curtos, menos espera pela vaga da suíte quando os runs se sobrepõem.
- **Os agentes dos workflows de desenvolvimento** (developer, test writer, reviewer): um módulo e as entradas dos vizinhos para ler, em vez do engine.
- **O engine**: `packages/engine/domains/*`, `packages/engine/engine/*`, `packages/engine/service/*`, `packages/engine/fronts/*` e seus 857 arquivos de teste.
- **As ferramentas**: `scripts/layers.js`, `scripts/check.js`, `scripts/typecheck.js`, `scripts/contract.js`, `packages/engine/engine/affected-tests.js`, `packages/engine/engine/suite-step.js`, os passos de suíte de `workflows/*.yaml`.
- **Não afetados**: as telas do app, o contrato dos canais (`packages/contract`), o que o projeto de um usuário roda.

## Restrições

- **Só o engine.** O app, as páginas dos fronts e o UI kit mantêm a seleção de hoje.
- **Sem reescrita.** Os mesmos arquivos, reagrupados; comportamento igual a cada passo; o hash do contrato dos canais não muda.
- **JavaScript com JSDoc.** Sem renomear para `.ts`, sem migrar para Rust (dono, 29/11/2026).
- **Sem ferramenta nova.** A regra mora no `scripts/layers.js`, que já lê todo `require` e mantém uma lista de exceções que só encolhe.
- **Outros projetos não mudam.** Um projeto sem mapa de módulos mantém a seleção de hoje.
- **Nunca mais verde do que a verdade.** A suíte inteira continua rodando antes de uma release.

## Questões em aberto

**D1. Os arquivos mudam de lugar no disco, ou só no mapa?**
**Recommended:** só no mapa, no começo (`packages/engine/modules.json`). Mover 348 arquivos conflitaria com todo run aberto; as pastas acompanham depois, módulo a módulo, quando um módulo é convertido.
**Decidido (dono, 29/11/2026):** conforme a recomendação.

**D2. Onde a suíte inteira bloqueia?**
**Recommended:** na tag de release, como hoje. À noite ela abre uma issue com o run que fez o merge da mudança, e não bloqueia o roadmap.
**Decidido (dono, 29/11/2026):** conforme a recomendação.

**D3. Os outros workspaces seguem?**
**Recommended:** depois da última medição. O estudo estima a suíte em 115 s por run se a mesma regra valesse para eles, contra 263 s só no engine, então vale um item próprio depois que este provar o método.
**Decidido (dono, 29/11/2026):** conforme a recomendação.

**D4. Que tamanho um módulo pode ter?**
**Recommended:** no máximo 30 arquivos de código e 150 arquivos de teste que o importam diretamente; `run` (41 arquivos) e `service` (103) são divididos no último passo.
**Decidido (dono, 29/11/2026):** conforme a recomendação.
