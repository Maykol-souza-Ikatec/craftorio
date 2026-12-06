# Tela Documentos (Plan & Design › Documentos)

Tradução em pt-BR de `docs/screens/docs.md` e da seção Write doc de `docs/features/write-doc.md`
(#319). Esta pasta não entra no README gerado.

Uma coluna centralizada: o cabeçalho, o compositor **Novo item** no topo e, abaixo, um card por item
de trabalho do projeto escolhido (`docs/work/<data>-<slug>/`).

## Novo item

- **Qual é a ideia?**: uma caixa de texto grande; três chips de exemplo a preenchem.
- O título é sugerido a partir da ideia e pode ser editado; a pasta do item aparece embaixo.
- **Por onde começar**: **Intent** (recomendado), **Spec** (pula o intent) ou **Plano** (pula intent
  e spec), com uma linha que descreve a escolha.
- **+ Tela de referência** e **Vários writers** (AI Arena) ficam como opções secundárias.
- A estimativa de tempo e custo acompanha as escolhas; o botão diz o que faz ("Escrever o intent") e
  fica desabilitado sem ideia.
- Enquanto o writer trabalha: barra de progresso, os quatro passos da run (lendo o código, o
  problema, o resultado, as decisões em aberto) e **Parar**; a tela pode ser usada enquanto isso e o
  item já está no topo da lista.
- Rascunho pronto: o título, quanto tempo levou, quantas decisões em aberto, **Abrir e revisar** e
  **Novo item**.

## O card do item

Título (o cabeçalho do intent), uma linha de resumo, a data (ou a release que o entregou), um selo
com o estado em palavras, a trilha de cinco estágios (Intent, Spec, Plano, Construção, Entregue) com
uma sub-linha por estágio, uma linha de detalhe e as ações daquele estado. Cada documento abre de um
botão só.

Cores da trilha: feito em verde, agentes trabalhando na cor de destaque, esperando você em âmbar,
falhou em vermelho, estágio pulado tracejado. Um card que espera você tem borda âmbar; um que falhou,
vermelha. A legenda explica as cores, e o selo e a sub-linha dizem o mesmo em palavras.

Filtros: **Todos**, **Precisa de você**, **Em andamento**, **Entregues**, **Parados**, cada um com
sua contagem.

Cada estado vem do que o engine já guarda: o front matter dos documentos, o resumo do intent, a run
write-doc em andamento, seu gate e a nota e as observações do revisor, as issues do épico no Backlog
sincronizado, se alguma está no Roadmap, um PR aberto de uma delas e a release que as entregou. Um
estado que o engine ainda não sabe dizer fica fora do selo, nunca é adivinhado. Ainda não: a run de
construção e seu gate, uma construção que falhou, um PR com merge esperando a release, uma run
write-doc parada e a contagem de mockups da spec.

Os quatro passos do writer seguem os passos da própria run (lendo o código até `evidence` terminar,
o problema enquanto escreve, o resultado e as decisões em aberto quando o rascunho termina): não há
progresso mais fino que isso. **Vários writers** escolhe de 2 a 5 writers (3 por padrão).

A aba Intents, a ordenação, os documentos em outro repositório (#302) e os documentos só locais
(#304) continuam funcionando.
