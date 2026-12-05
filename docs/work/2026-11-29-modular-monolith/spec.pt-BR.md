---
item: 2026-11-29-modular-monolith
issue: "#172"
stage: design
status: signed off        # assinado pelo dono em 29/11/2026, questões em aberto conforme a recomendação
intent: intent.md (accepted)
approver: Eduardo Galbiati (product owner, tech lead)
date: 2026-11-29
source: spec.md (English)
---

# Spec: o engine como monólito modular

Os mesmos arquivos, reagrupados em 23 módulos. Um módulo só importa módulos abaixo dele.

![23 módulos em camadas](images/layers.png)

## Requisitos

**R1. Mapa de módulos.** `packages/engine/modules.json` dá a cada arquivo de código do engine um módulo e a cada módulo uma camada. Um arquivo sem módulo falha no `npm run check`.

**R2. Camadas verificadas.** Um `require` de um módulo para outro da mesma camada ou de uma acima falha no `npm run check`, com o nome dos dois arquivos, a menos que esteja na lista congelada.

**R3. Ratchet.** A lista congelada começa com as violações de hoje (75 de 1 101 `require`) e só encolhe; uma entrada que nenhum arquivo tem mais falha até sair da lista.

**R4. Testes com dono.** Todo arquivo de teste do engine fica em `test/<módulo>/`. Um teste sem dono falha no check.

**R5. Seleção por módulo.** A suíte de um run roda os testes dos módulos alterados, os dos consumidores diretos, as guardas do repositório e os testes que leem um caminho alterado. A rodada final usa a mesma seleção.

**R6. Suíte inteira.** Roda na tag de release e à noite. Uma falha à noite abre uma issue com o run que fez o merge da mudança.

**R7. Entrada pública tipada.** Cada módulo tem um arquivo de entrada com `// @ts-check` e JSDoc em todo export. Um `require` de arquivo interno de outro módulo falha no check, com ratchet (1 101 hoje).

**R8. Sem ciclo.** A lista congelada do R3 chega a zero: nenhum módulo importa uma camada acima.

**R9. Testes de contrato.** Cada módulo tem `test/<módulo>/contract.test.js`, que confere cada export da entrada contra o tipo declarado, e um hash da entrada. Com o hash igual, um run roda os testes de contrato dos consumidores em vez dos testes inteiros deles.

**R10. Tamanho do módulo.** Nenhum módulo tem mais de 30 arquivos de código nem mais de 150 arquivos de teste que o importam diretamente: `run` e `service` são divididos por funcionalidade.

**R11. Medido.** Um script imprime os números do grafo e dos runs; eles são publicados no #172 depois do R5, do R8 e do R9.

**R12. Fallback.** Um projeto sem mapa de módulos, e um arquivo alterado sem módulo, mantêm a seleção de hoje.

## Design

A matriz de hoje não tem ordem que a deixe triangular. Com os módulos propostos ordenados por camada, quase tudo cai abaixo da diagonal: o que sobra acima é a lista congelada.

![Hoje: um ciclo de 25 pastas](images/matrix-today.png)

![Proposto: 23 módulos ordenados por camada](images/matrix-proposed.png)

| Camada | Módulos | Feito de |
|---|---|---|
| 11 | `transport` | `server/`, `control/`, `bin/` |
| 10 | `service` | `service/`, `fronts/` |
| 9 | `po`, `night` | os dois domínios |
| 8 | `roadmap`, `oracle`, `refactor` | os três domínios |
| 7 | `backlog`, `security`, `releases`, `triggers`, `chat`, `monitor` | os seis domínios |
| 6 | `run` | `engine/run/`, o executor de workflow, `domains/run`, `domains/supervisor` |
| 5 | `checks`, `workflow`, `insights` | os passos de suíte, check e seleção de testes; `domains/workflow`; `usage` + `analytics` |
| 4 | `project`, `agents` | `project` + `discovery` + `local` + `seed`; `domains/agents` |
| 3 | `providers`, `worktree`, `evidence` | as CLIs de IA; worktrees do git; evidências e screenshots |
| 2 | `workspace` | `workspace` + `session` + `account` |
| 1 | `platform` | `machine` + `cli`, processos, shell |
| 0 | `shared` | `packages/shared` |

O que um run testa, antes e depois:

```mermaid
flowchart LR
  A[1 · Mudança<br/>10 arquivos, 3 módulos] --> B[2 · Testes próprios<br/>desses módulos]
  B --> C[3 · Consumidores<br/>testes de contrato]
  C --> D[4 · Guardas e fumaça<br/>como hoje]
  D -.-> E[5 · Suíte inteira<br/>release e noite]
```

![Arquivos de teste do engine que um run executa](images/tests-per-run.png)

![Tempo de suíte por run](images/suite-per-run.png)

> [!NOTE]
> Hoje é medido em 57 runs reais. Os três cenários são estimativas: os testes de um módulo aproximados pelos que hoje o importam diretamente, o tempo como 15,4 s + 0,337 s por arquivo de teste (reta ajustada em 146 rodadas reais).

- **A regra** mora no `scripts/layers.js`, ao lado da regra de camadas do #345 e com a mesma lista que só encolhe.
- **O contrato** de um módulo é o JSDoc da entrada; o hash é escrito pelo `npm run contract`, como o do contrato dos canais.
- **A seleção** é um modo novo de `packages/engine/engine/affected-tests.js`, usado pelo `scope: module` do passo de suíte.
- **O service** carrega as áreas listando uma pasta; o mapa declara essas áreas como `require` do `service`.
- **O ciclo** sai com dois movimentos: um registro de passos (o run para de importar `security`, `releases` e `refactor`; os passos deles se registram) e utilitários que descem uma camada.

## Pontos de atenção

![Para onde vai o tempo de um run](images/run-time-shares.png)

> [!WARNING]
> **O teto é cerca de 10% do tempo de um run.** A suíte é 21,7% dele e, no melhor caso, perde três quartos. O ganho é tempo de máquina, não tokens: a suíte não chama modelo.

> [!WARNING]
> **Um bug pode passar num run e aparecer à noite.** Rodar menos testes por run é o objetivo. Mitigação: o R6, e contar o que a suíte noturna pega (R11).

> [!WARNING]
> **Estado compartilhado.** O `ctx` único do service, o workspace em disco e o índice SQLite são de todos; um contrato de função não vê um módulo quebrando outro por eles. Mitigação: a fumaça E2E continua em todo run.

> [!WARNING]
> **Mudanças transversais.** Um run em cada seis toca seis módulos ou mais (i18n, um campo novo do run) e continua rodando quase tudo.

> [!NOTE]
> **Mover 326 arquivos de teste** (R4) conflita com branches abertas: entra num PR só, com poucos runs abertos.

## Decisões

| Requisito | Decisões |
|---|---|
| R2, R3 | D1, D2 |
| R7, R9 | D3 |
| R5, R6 | D4 |

### D1 · Como as fronteiras são garantidas
- [x] **A · Estender o `scripts/layers.js`** · decidido pelo dono
  - **+** Já lê todo `require`, inclusive os preguiçosos, e mantém uma lista que só encolhe.
  - **+** Nenhuma dependência nova; o `npm run check` já o roda.
  - **−** O relatório fica por nossa conta.
- [ ] **B · dependency-cruiser ou eslint-plugin-boundaries**
  - **+** Regras e grafos prontos.
  - **−** Uma segunda fonte de verdade ao lado da regra de camadas; o ESLint não está no check do repositório.

### D2 · Como chegar lá
- [x] **A · Ratchet: congelar as 75 violações, nunca crescer** · decidido pelo dono
  - **+** Cada passo deixa a main verde e pode parar ali.
  - **+** Código novo segue as camadas desde o primeiro dia.
  - **−** O ciclo dura até a lista esvaziar.
- [ ] **B · Reorganizar o engine primeiro**
  - **+** Limpo desde o início.
  - **−** Move 348 arquivos por baixo de vários runs abertos por dia.

### D3 · Como os tipos são garantidos
- [x] **A · JavaScript com JSDoc e `// @ts-check`** · decidido pelo dono
  - **+** Um arquivo entra sozinho; 72 de 348 já entraram. Sem build, nada a empacotar.
  - **+** O JSDoc da entrada é o contrato: sem um segundo schema.
  - **−** Casts verbosos.
- [ ] **B · Renomear para `.ts`**
  - **+** Lê melhor.
  - **−** Todo `require` e os 859 arquivos de teste mudam; o app empacotado precisa de build; os módulos carregam cerca de quatro vezes mais devagar.
- [ ] **C · Reescrever em Rust**
  - **+** Os tipos mais fortes.
  - **−** 75,6 mil linhas e seus testes escritos de novo, sem ganho no tempo de run: o engine espera processos.

> [!TIP]
> **Motivo:** o que faltava eram as fronteiras, não uma linguagem. Com entradas tipadas e testes de contrato, portar um módulo depois é uma decisão local.

### D4 · O que um run testa
- [x] **A · Por módulo no run, suíte inteira na release e à noite** · decidido pelo dono
  - **+** O run paga pelo que mudou.
  - **−** Um bug entre módulos pode esperar a noite.
- [ ] **B · Manter os workspaces inteiros na rodada final**
  - **+** Nada escapa de um run.
  - **−** 243 s por run, 14 486 testes, qualquer que seja a mudança.

## Questões em aberto

**D5. Quais módulos ganham a entrada primeiro?**
**Recommended:** as folhas (`triggers`, `monitor`, `chat`, `releases`, `security`): poucos consumidores, então a regra é provada barato antes de `workspace` e `run`.
**Decidido (dono, 29/11/2026):** conforme a recomendação.

**D6. Um hash de contrato alterado roda os testes inteiros dos consumidores?**
**Recommended:** sim, só um nível acima (os consumidores diretos), como no R5.
**Decidido (dono, 29/11/2026):** conforme a recomendação.
