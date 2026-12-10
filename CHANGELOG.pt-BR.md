---
source: CHANGELOG.md (English)
---

# Changelog

Todas as releases do app, da mais nova para a mais antiga. Os itens levam aos seus documentos do SDLC; `#123` leva à issue.

## [1.11.1] - 2026-12-09

> Uma correção para Windows: execuções cujo merge encontra um conflito não ficam mais travadas no meio de um rebase.

### Correções
- No Windows, quando o merge de uma execução encontra um conflito, o Craftorio agora desfaz o rebase automaticamente, em vez de deixar a execução travada no meio dele, como já acontecia no Linux (#501). Isso corrige o problema que fez o build para Windows da v1.11.0 falhar, e por isso essa versão não foi publicada.

## [1.11.0] - 2026-12-09

> Execuções de Refactor agora podem mover ou alterar testes conforme o tipo de contrato escolhido, o workflow Feature volta a funcionar no Windows e os releases partem da branch padrão do projeto.

### Funcionalidades
- O workflow Refactor agora permite escolher um tipo de contrato (#495). `keep` é o padrão e nenhum teste pode mudar. Com `move`, os arquivos de teste podem ir para um caminho que a suíte executa e ter seus caminhos de require/import atualizados. A suíte então confere se a quantidade de arquivos de teste e os testes executados são os mesmos do commit dos testes fixados. Com `change`, o autor dos testes migra os testes dos chamadores depois do desenvolvedor, seguindo o mapa de contrato antigo → novo da issue. Defina o tipo na execução ou marque a issue com `refactor:move` ou `refactor:change`. A tela da execução mostra o tipo escolhido.

### Correções
- O prompt de desenvolvimento do workflow Feature ficou menor novamente, então continua dentro do limite de 36K também no Windows, onde todo agente recebe ainda a linha de leitura em UTF-8 (#497). O build do v1.10.0 para Windows falhou por isso e essa versão não foi publicada.
- Um release agora parte da branch padrão do projeto, e não mais da branch em que a última execução local fez merge (#500). A tela de Releases mostra essa branch em "Release from" antes de Run checks. Um projeto que faz release a partir de outra branch pode digitá-la ali.

## [1.10.0] - 2026-12-08

> Editores de Documentos e Mockups redesenhados, fila de execuções, auto-merge por projeto, revisão de PRs e gates humanos mais claros.

### Funcionalidades
- As telas de Agentes e Skills agora têm busca e filtro por origem (Todos, Sistema, Meus, Workflows) (#409). Agentes e skills de workflows aparecem em tabelas com botões nomeados ("Duplicar como meu", "Editar") e um menu ⋯ para as ações menos comuns. A coluna "Usado por" de uma skill nomeia os agentes que a usam, e excluí-la vira "Mover para a lixeira", citando esses agentes. Os metadados dos agentes (esforço, sessão, web, MCP) agora aparecem traduzidos.
- Auto-merge por projeto (#422): ative em Configurações do projeto (ou com `auto_merge` em `.craftorio/project.yaml`) e o Craftorio faz o merge do PR/MR de uma execução com o método de merge do projeto, assim que todos os checks obrigatórios estiverem verdes e não houver revisão pendente. Ele nunca contorna a proteção de branch, informa na execução e na tela de PRs por que a plataforma recusou, devolve um check vermelho ao caminho de correção de CI e nunca faz merge de uma execução Fork + PR.
- "Nova issue" do Backlog (#403) agora é o botão principal da tela e abre um formulário de issue em vez do painel Iniciar workflow: "O que precisa ser feito?", o tipo (Funcionalidade / Correção / Outro), "Quebra compatibilidade", o workflow recolhido em "Como a issue é criada" e "Criar issue" ao lado de "Criar e escrever outra".
- O Backlog ficou mais legível (#404): cada linha mostra o título completo da issue uma vez e seu estado por extenso (Aberta, Fechada, Arquivada), "Atualizada" é um único cabeçalho de coluna e as abas mostram suas contagens ("Issues · 4 | Épicos · 0"). A aba Épicos de um projeto local explica o que é um épico local, e não o do GitHub, com uma única ação "Organizar em épicos…"; o posicionamento automático só aparece depois que existe um épico.
- No Builder de workflows, Salvar é o botão principal e Executar fica desativado até o workflow ter um nome e cada etapa ter uma tarefa, dizendo ao lado o que falta ("Falta: nome e tarefa da etapa 1") (#408). As categorias, origens de agentes, acesso a pastas, revisor e esforço do Builder estão traduzidos; os valores salvos no YAML não mudam.
- O limite de contexto agora é uma salvaguarda (#309): os workflows incluídos só pausam por contexto acima de 200M de tokens lidos, valor que você pode alterar em Configurações › Execução. O gate diz que se trata da salvaguarda de contexto, e o aviso de tamanho do Product Owner e a referência de dia da Vigília noturna seguem o mesmo valor.
- O editor de Documentos mostra um só idioma (#332): o documento abre no idioma dos seus documentos, definido uma vez em Configurações › Geral › Idioma › Documentos (por padrão, o da interface), sem abas EN / PT. O outro idioma acompanha cada alteração aceita, e uma linha só aparece quando a tradução ficou para trás. O original em inglês abre somente leitura a partir de um discreto menu "Mais", sem nada que grave enquanto ele é exibido.
- Um card de Documentos abre o documento em vez de executar a próxima etapa direto da lista (#369). O card de um plano aceito diz "Abrir o plano" e o abre com a aprovação (issues, épico, etapa do roadmap) à frente, e "Criar as issues" as registra no idioma, épico e etapa escolhidos ali. Uma intenção aceita diz "Abrir a intenção", uma spec aprovada "Abrir a spec" e um rascunho no gate de edição "Abrir e editar". A linha do card diz o que vem a seguir ("Próximo: criar as issues e colocá-las no roadmap").
- O editor de documentos revisa as alterações do redator uma de cada vez no painel da seção (#326): cada alteração leva o nome do seu pedido, com antes e depois em texto simples e só as palavras alteradas marcadas, e as ações Está bom / Desfazer / Pedir ajuste. As alterações restantes são contadas por seção e na barra do próximo passo, com um link discreto para a visão tipo git. Uma alteração que apenas registra uma opção escolhida já entra revisada.
- Editor de documentos: cada decisão em aberto aparece como um card de opções ("Recomendada" marcada, "Outra" com texto livre) (#327). O foco vai para a próxima decisão sem resposta, um único controle aceita todas as recomendações e "Registrar N decisões" envia todas as respostas ao redator de uma vez. O commit que as registra entra na revisão de alterações como já revisado, e o lint do documento aceita uma decisão respondida (`**Chosen:**` / `**Escolhido:**`). `run:request-edit` aceita `decisions`, e a etapa de edição do write-doc as monta com o seu `decisions_prompt`.
- Os cards de decisão do editor de documentos seguem o frame C2 (#374): um card por vez com um controle "próxima", cada opção pelo seu rótulo curto (texto completo ao passar o mouse) e a lista de seções com uma linha "D1 · a decidir" por decisão em aberto mais um grupo recolhido "Decididas · N". "Aceitar a recomendação" é o próximo passo em destaque, e "Registrar N decisões" conta as respondidas, para que um conjunto parcial possa ser registrado. O andamento diz "Registrando… · costuma levar ~1 min" e depois "N decisões registradas de uma só vez", e o pedido do card da alteração de opção escolhida fica no idioma da interface.
- O editor de documentos revisa por seções (#325): as seções com seu estado de revisão à esquerda, uma seção à direita com links anterior / próxima e, em uma barra inferior, o próximo passo como único botão em destaque, dizendo por que está desativado. O chat do redator fica em um painel aberto pelo seu botão ou por um trecho selecionado, em inglês ou pt-BR (#321). Todo controle desativado diz o que está esperando (#322).
- Importar um projeto agora mantém seus documentos locais por padrão (#475): a pergunta sobre documentos no assistente abre com **Somente local** selecionado, então o Craftorio nunca faz commit de intenções, specs e planos em um repositório importado, a menos que você escolha. Cada resposta diz o que grava e onde. Um projeto criado pelo Craftorio continua com **Este repositório** como padrão, os projetos existentes mantêm o local atual e Configurações do projeto › Documentos ainda os move a qualquer momento.
- O editor de Documentos abre a etapa Manter (maintain.md) de um item em Documento inteiro, para que a tabela de Incidentes apareça sem passar pela introdução (#406).
- O editor de documentos mostra o veredito do revisor como uma nota colorida pela qualidade, com o veredito em palavras (#329). As notas em aberto ficam listadas à parte e fixadas em suas seções (cada seção conta suas notas; as antigas ficam em Geral), com Aplicar, Editar e Descartar (com Desfazer). A próxima ação sobre as notas ou a aprovação é o único botão em destaque da barra do próximo passo, e o painel de aprovação sobre o documento deixou de existir para intenções, specs e planos.
- O painel do redator no editor de documentos pergunta a partir de um trecho selecionado ("Aplicar agora" ou "Enfileirar") e mostra cada pedido na fila com sua seção e trecho, para editá-lo ou removê-lo antes do envio. Fecha com o × no canto superior direito ou com Esc. Enquanto uma execução de write-doc trabalha, mostra o momento dela (primeiro rascunho, aplicando pedidos, revisor lendo, mesclando, registrando issues) com o tempo decorrido e a duração habitual de execuções anteriores (#328, fecha #320).
- A tela de Documentos foi redesenhada (#319): uma coluna centralizada com o compositor de Novo item no topo (a ideia, um título sugerido, por onde começar, a estimativa, o andamento do redator e o rascunho pronto), seguido de um card por item com título, selo de estado, a trilha de cinco etapas e as ações do seu estado. Os filtros mostram suas contagens (Precisa de você, Em andamento, Entregues, Interrompidos).
- Os gates humanos agora seguem uma forma fixa (#438): o que aconteceu, a opção recomendada com seu motivo, uma consequência por opção e detalhes recolhidos. Todo gate incluído recomenda uma opção, o diagnóstico do supervisor vem em campos curtos e uma verificação de formato roda antes de o gate abrir. O card do gate (tela da execução e chat da execução) pré-seleciona a opção recomendada em vez da primeira, com Interromper a execução sempre por último.
- Início (#415): a Visão geral tem um "Iniciar workflow" principal ao lado das abas, com ou sem projetos, que abre o painel Iniciar. Cada etapa do fluxo é um card-link focável com sua contagem, seu nome e para onde leva ("Abrir Backlog →").
- Uma nova intenção pode começar com uma entrevista curta (#333): o compositor de Novo item oferece "Começar com uma entrevista" (recomendado, pré-selecionado) ou "Escrever direto". O redator primeiro reafirma a ideia ("Entendi assim") até você confirmar, reescrevendo-a inteira a cada ajuste, e depois faz de 4 a 6 perguntas, uma por card, com uma opção recomendada, "Outra", voltar e pular. Cada resposta entra no rascunho na hora, e "Pronto, pode escrever" (disponível a qualquer momento) escreve o rascunho, transformando cada pergunta pulada em uma decisão em aberto com a recomendação do redator.
- Vínculos de dependência entre issues (#381): as issues carregam `## Depends on` / `## Blocks` (o "bloqueada por" nativo do GitHub ou os vínculos de bloqueio do GitLab quando a API responde), e o Backlog mostra "depende de #n · bloqueia #m". O roadmap preenche `dependsOn` a partir deles e segura um item que depende de um item em execução, ou compartilha com ele os arquivos esperados ("aguarda #413: mesmo arquivo settings.js"). Os prompts das execuções e o Product Owner recebem um mapa curto de dependências.
- O editor de Mockups coloca o canvas em primeiro lugar (#343): a tela em tamanho real ajustada à área (Ajustar · N%, 100%, 50%, − / +, arrastar para mover), uma barra de ferramentas flutuante (Desenhar | Interagir, dispositivo, zoom, Foco) com atalhos, um cabeçalho enxuto com um selo de saúde e uma barra inferior com Pedir ao designer, Versões, Kit, Mais e um próximo passo em destaque (Revisar esta tela → Congelar → Preparar issues / Iniciar uma execução de desenvolvimento). Os itens desativados do menu Mais dizem por quê, e há o modo Foco (F, Esc sai). O kit ganha um conjunto de ícones de linha (`window.Icons`).
- O designer de Mockups agora é um painel inferior (#344), fechado por padrão e aberto por Pedir ao designer ou pela barra flutuante de seleção (Pedir ao designer, Vincular a uma tela, Promover ao kit). Enquanto desenha, diz "Desenhando vN · tempo decorrido · costuma levar ~habitual", o canvas mantém a versão anterior com o selo "vN a caminho" e novos pedidos esperam em uma fila enviada junto depois. Um turno que falha diz o que falhou, mostra "vN falhou · vN-1 mantida" e oferece Tentar de novo como próximo passo. Versões e variantes ficam em uma faixa inferior, com Comparar como um modo dela, e o custo do chat (por turno e total) fica no painel.
- Mockups podem ser congelados e vinculados a um documento (#346). "Congelar vN" exige o kit de UI; depois, o painel de issues é oferecido, nunca imposto: "Congelar sem criar issues agora" mantém a versão congelada e faz do próximo passo "Iniciar uma execução" ou "Preparar as issues desta tela", que continua acessível em Mais. Mais › "Vincular a um documento" abre um seletor dos documentos do projeto (título, Intenção/Spec, etapa): uma spec lista suas telas mais "Nova tela nesta spec" com chips de requisitos, uma intenção recebe o mockup como referência visual e uma spec aceita recebe o vínculo como uma alteração a revisar. O menu de vínculo começa com "Vinculado a: Spec X · tela Y", depois "Alterar o vínculo…" e "Desvincular" (com Desfazer), e uma versão mais nova do mockup marca o vínculo como desatualizado.
- O kit de UI dentro da tela de Mockups (#345): um projeto sem kit abre em "Construir o kit de UI do projeto", mostrando os momentos da construção (lendo o código, construindo os componentes, verificando lint e axe), o tempo decorrido e a duração habitual, além de um secundário "Desenhar um rascunho sem kit". Um rascunho sem kit mostra "Rascunho · sem kit" e nunca oferece Congelar ("construa o kit de UI antes de congelar"). O painel do Kit lista os componentes do kit que o mockup usa e os novos com "Promover ao kit", mostra a saúde do kit (lint, axe, Storybook, desconhecida quando não medida) e contorna no canvas os usos de um componente. O engine envia `mockups:kit-progress` e registra as verificações do kit.
- A Vigília noturna mostra seu horário de término antes de ser ligada (#411): com a vigília desligada, um bloco de status tem o campo "Ligada até" (preenchido com o término padrão), um atalho "Em 8 h" e "Ligar a vigília noturna" como ação principal. O horário de término ainda precisa estar no futuro. As descrições de permissões e o seu Desfazer agora quebram linha por inteiro em vez de serem cortados com "…".
- A central de notificações mantém um item por execução, atualizado com seu estado final (#417). Cada item mostra a chave da sua issue como o Backlog (L-1 para uma issue local) e para onde um clique leva ("Abrir execução", "Abrir Roadmap"), e o aviso "Roadmap concluído" segue o idioma da interface.
- A aprovação de um plano agora conclui o trabalho (#331): antes do clique, lista as issues que vai criar (título, rótulos, o idioma escolhido ali mesmo), o épico em que ficam (primeiro um épico existente do item, senão um novo) e a etapa do roadmap (uma nova etapa, a próxima etapa aberta ou fora do roadmap por ora). Depois que as issues são registradas, elas são vinculadas como sub-issues do épico e colocadas no roadmap, e o estado concluído mostra seus números, o link do épico, a etapa e "Abrir o Roadmap", com "Tentar de novo" quando a colocação falha.
- A aprovação do plano segue o frame C5b (#376): a prévia das issues ocupa o lugar do documento, sob "Ao aceitar, estas issues serão criadas", com a faixa da nota da revisão e, em cada linha, o repositório e se a issue será criada (ou por que não). Português vem primeiro em uma interface pt-BR, e um estado de andamento "Criando as issues…" aparece após o aceite. Há um único aceite (os antigos cards de épico / Build saíram), a etapa do roadmap segue a recomendação do plano (uma execução e um PR para tudo por padrão, uma execução por issue só quando o plano pede PRs separados) e intenção e spec puladas aparecem como puladas no passo a passo do editor.
- Revisão de PRs (#421): com `pr_review` ativado em `.craftorio/project.yaml`, o Craftorio revisa cada novo commit de topo de um pull request aberto por uma pessoa, usando seu revisor de código (e o UI Reviewer contra os frames da issue vinculada quando telas mudaram). Publica a nota e os comentários de linha no PR (uma discussão no MR do GitLab), aprova ou pede alterações conforme o limite do projeto, nunca faz merge e mostra na tela de PRs o status, a nota e o custo da revisão frente ao orçamento.
- Idioma do conteúdo do repositório (#420): `language: <BCP-47>` em `.craftorio/project.yaml` define o idioma que o Craftorio escreve no repositório (issues, textos de PR/MR, mensagens de commit, nomes de branch, a fonte em inglês dos documentos), qualquer que seja o idioma da interface da pessoa. A página do projeto informa isso e o motivo, e a aprovação do plano trava o idioma das issues nele.
- O cabeçalho do Roadmap ficou claro (#405): seus números são Planejado (o que falta), Concluído, Previsão ("Sem itens planejados" quando nada falta) e Gasto, sempre com a unidade. "Pedir uma proposta ao Product Owner" abre um painel cujo campo tem um rótulo visível. Sem nenhuma etapa, a ação principal é "Planejar issues do Backlog" e o "Nova issue…" do Backlog deixa de aparecer ali.
- Fila de execuções (#424): a tela de Execuções mostra uma seção Fila (posição, título, issue, por que espera e desde quando; execuções que voltam para corrigir o PR vão primeiro) e uma seção Aguardando (execuções esperando um merge ou a resposta de uma pessoa, com o link do PR ou do gate). Um indicador na barra lateral ("2 na fila · 3 aguardando", oculto em zero) abre um painel que lista a fila com links para cada execução ou item do roadmap. Ambos se atualizam ao vivo.
- Tela da execução: uma única linha de abas (Resumo · Artefatos · Sessões · Eventos · Chat · 3D; a execução ainda abre em Artefatos) e um caminho "Execuções › workflow · #issue (ou id curto da execução) › título da execução" de volta à lista de Execuções. Eventos agora é uma tabela: hora, tipo traduzido com seu código, etapa e um resumo de uma linha, "Ver JSON" por linha, chips por tipo (Etapas, Sessões, Logs, Ações), uma busca e "mostrando N de M". A data de "Salvo na issue" segue o idioma da interface (#407).
- Configurações (#412): cada entrada do menu ocupa uma linha (o resumo vai para a dica), de modo que todas as seções aparecem sem rolagem. Um campo "Buscar nas configurações" encontra uma configuração pelo nome e abre sua seção com ela à vista, com um estado vazio quando nada corresponde, e o cabeçalho de cada seção diz que as alterações são salvas automaticamente.
- Configurações › Agentes e CLIs (#413): quando o orquestrador salvo não está autenticado ou instalado, sua linha avisa que as execuções reais não vão iniciar, com um botão Entrar / Instalar. O botão de opção desativado do orquestrador de uma CLI não instalada mostra o motivo ("Não instalada") ao lado.
- Execuções e Artefatos: no modo Simulação, as execuções simuladas são listadas (e contadas no resumo de Execuções) por padrão; com o modo Simulação desligado, ficam ocultas. Quando ocultas, Execuções mostra "N execuções simuladas ocultas · Mostrar" sob a barra de ferramentas, e o "Mostrar mais N" de Artefatos está traduzido (#406).
- Uma execução que apenas espera (pelo merge do seu pull request ou por uma pessoa em um gate) devolve seu espaço de execução, para que outra execução possa começar no lugar (#423). Um check vermelho, um conflito de merge ou uma correção de revisão a recolocam na fila por um espaço livre. A próxima etapa do roadmap não espera mais por merges, exceto itens que dependem de um, e o Roadmap e a tela da execução mostram os espaços em uso frente às execuções em espera.
- Um rascunho do write-doc agora sai já revisado (#366): o revisor roda logo depois do redator, e o editor abre no rascunho com a nota e as observações fixadas nas seções. O gate de edição oferece a aprovação direto, ou Revisar de novo (secundário) quando o texto mudou depois da revisão, cujo veredito então diz que foi dado antes das suas alterações. O gate aparece no idioma da interface e a estimativa de Novo item inclui a revisão.
- Oracle: um campo de pergunta com rótulo e eventos da execução escritos como frases com links para as issues (#416).

### Correções
- O auto-merge agora realmente faz o merge (#439): uma execução iniciada com o Merge automático do projeto ligado (feature, fix, refactor…) agora faz o merge do seu PR verde por conta própria, quaisquer que sejam as entradas declaradas pelo workflow, e mantém a configuração ao ser retomada ou recuperada. A tela de PRs diz "fazendo merge" só enquanto uma execução ativa com auto-merge ligado espera pelo PR; fora disso mostra o estado real (aguardando checks, recusado, desligado para esta execução, nenhuma execução fazendo o merge).
- Depois que o desenvolvedor envia uma correção de CI, a execução espera os checks do novo commit sem chamar um agente (nenhuma sessão de CI pusher ou de supervisor enquanto um job ainda roda), e o card do PR e a tela de PRs dizem quantos checks ainda rodam ao lado de um que falhou (#447).
- Um workspace novo roda vários workflows ao mesmo tempo, até o que a máquina suporta (#356), de modo que um mockup pode ser feito enquanto a spec é escrita. Quando o limite recusa uma execução, a mensagem diz qual execução está no caminho, no seu idioma na tela de Mockups, com um link para Configurações › Execução.
- Configurações › Execução: o interruptor "Permitir vários workflows ao mesmo tempo" agora tem um nome acessível (o título da sua linha), para que leitores de tela e cenários E2E o encontrem pelo nome (#428).
- O app desktop não trava mais com a caixa de erro "EPIPE: broken pipe" quando o terminal ou a saída redirecionada de onde foi iniciado deixa de existir (#355); as gravações no console são descartadas e o app continua rodando.
- A revisão de alterações do editor de documentos segue o frame C1 (#362): antes e depois no idioma exibido (o texto em pt-BR com PT aberto), as respostas à vista junto da alteração e Enter = Está bom. O contador mantém sua posição e as contagens ficam em palavras ("1 alteração a revisar"). A revisão é o próximo passo em destaque, com Enviar para revisão desativado até não restar nenhuma alteração; as abas de visualização são Uma por vez / Documento inteiro / Comparar versões, e as alterações por pedido saíram de baixo das seções para a visão git.
- Iniciar um documento na tela de Documentos agora o abre (#364): depois de Escrever a intenção (ou a spec, ou o plano), o editor do novo item abre na hora, onde chega o rascunho do redator. Uma caixa "Criar outro" ao lado do botão de iniciar mantém você na lista com a caixa de Novo item aberta e vazia (o início preservado) para o próximo item, e continua marcada pelo resto da sessão.
- O editor de Documentos nomeia as etapas de um item como a trilha da lista (#352): ao editar a intenção, Intenção fica destacada, e o passo a passo e o cabeçalho da seção mostram Intenção, Spec, Plano, Build, Entregue e Manter, em inglês e em Português (Brasil).
- Documentos agora é uma tela comum (#351): uma instalação nova a lista em Planejar e Desenhar, sem Modo desenvolvedor e sem o selo LAB. Caixa de entrada, Descoberta, Achados e Erros continuam como telas de laboratório.
- Uma execução iniciada pelo painel Iniciar agora recebe as configurações do projeto (#440): Merge automático, padrões de execução e parâmetros do workflow, como pelo roadmap ou pela CLI. Um início que não nomeia projeto usa as configurações do projeto cuja pasta ele executa.
- A barra de ferramentas flutuante do editor de Mockups segue o design aprovado (#360): segmentos rotulados Desenhar | Interagir e Desktop | Tablet | Celular, um grupo de zoom "− Ajustar · N% +" cujo valor abre Ajustar, 100% e 50%, e Foco com seu rótulo.
- A rodada de testes afetados da suíte agora lista os arquivos alterados de uma execução quando sua base existe só no origin, em vez de recorrer à suíte inteira. A barra lateral mostra "aguardando merge" (traduzido) para uma execução em seu monitor de PR, e uma falha de infraestrutura vista de novo depois da reexecução diz que nenhum agente foi chamado (#444).
- Um release de um projeto sem produtos segue a convenção de tags do próprio repositório (#314): onde as tags são v0.1.0, v0.2.0, um release chamado 0.3.0 (ou v0.3.0) recebe a tag v0.3.0; onde são 1.4.0, 1.5.0, recebe 1.6.0; sem nenhuma tag ainda, o nome é usado como digitado. O formulário de novo release mostra "Tag: v0.3.0" enquanto você digita, e o gate Ship diz qual tag o Ship cria.
- Tela de PRs (#317): em um pull request aberto pela sua própria conta, Aprovar e Pedir alterações ficam desativados com uma linha dizendo por quê e um link Merge ao lado. Uma revisão que o GitHub recusa agora mostra uma frase simples no idioma do app em vez do JSON bruto, com essa resposta em Detalhes.
- A atualização ao vivo do Roadmap (a cada 5 s enquanto uma execução está ativa) não tira mais o foco do teclado do botão ⋮ de uma etapa nem do selo "Desativada", e os Detalhes do gate Ship voltam a abrir pelo resumo do release, antes dos fatos do gate (#481).
- Configurações do projeto › Workflows (#433): os blocos de Modo da tabela "Workflow por tipo de issue" não se sobrepõem mais nem derramam seus rótulos sobre o bloco vizinho e sobre "O que comprova". Ficam no máximo dois por linha (os quatro de feat em uma grade 2×2) e se empilham um por linha em uma célula estreita, em vez de encolher.
- O botão do painel Iniciar não é mais bloqueado por uma execução que apenas espera (#443): com execuções simultâneas desligadas, uma execução em um gate humano ou esperando o merge do seu PR devolve seu espaço (#423), então Iniciar continua habilitado. Uma execução trabalhando ainda o bloqueia.
- Documentos: o título sugerido de um novo item resume a ideia em poucas palavras (sem começar com "Quero…" e sem terminar em preposição), e seu card mostra o título que você aceitou desde o momento em que o item é criado, não o nome da pasta (#363).
- O Uso ficou mais claro (#410): no modo Tokens, os cards dizem "Tokens neste mês / hoje" em vez de um rótulo de custo, e no modo em dólares o valor segue o idioma da interface. Cada campo da tabela de preços tem rótulo e colunas traduzidas, e uma CLI do GitHub sem login mostra "Indisponível: a CLI do GitHub não está autenticada" com um link para Configurações › Agentes e CLIs (a mensagem do próprio gh sob demanda).
- O passo 3 do assistente de novo projeto segue o modo de trabalho que o repositório declara em `.craftorio/project.yaml` (`mode` de `kinds.feature` / `kinds.fix`) antes do deduzido pelo histórico do git, diz "de .craftorio/project.yaml" ao lado e mostra os erros do manifesto quando o invalidam (#315). Um repositório no qual você não pode fazer push ainda mantém sua escolha de fork.
- Os cards de Feature do passo 3 do assistente de novo projeto e das configurações de Workflows do projeto dizem o que a execução faz: "testes primeiro" (os testes de aceitação da issue antes do código) e "código primeiro", com "· com E2E" só quando o projeto tem uma suíte E2E. Um projeto sem ela recebe um card de Correção por modo, em vez de um card "…, depois E2E" que executa o mesmo, e sua linha de motivo diz que código primeiro escreve os testes de aceitação depois do código (#316). Projetos e execuções salvos mantêm suas variantes.

## [1.9.0] - 2026-12-06

> Issues agora têm tipo e marca de breaking change, cada tipo roda seu próprio workflow, o Craftorio entende como seu projeto lança versões e os documentos podem ficar em outro repositório ou só nesta máquina.

### Adicionado
- Marque qualquer issue como "Breaking change" (#288): ao criá-la ou quando o Product Owner a marcar na triagem. O Backlog e o roadmap mostram um selo de breaking. Os workflows de feature, fix, refactor, deps e CI passam a escrever notas de migração (com deprecações e docs), a fazer commit com `!` e um rodapé `BREAKING CHANGE:` e a parar sempre em um portão humano que mostra as notas antes do merge. A sugestão de release passa a ser major.
- Um novo workflow de CI altera o pipeline e o processo de release por meio de um pull request comprovado na plataforma (#285). O desenvolvedor edita o pipeline (ou aplica um modelo de fluxo de release: milestone, por merge, train, release candidates + estável), valida localmente e lista os secrets que você precisa adicionar. As verificações do pull request rodam no monitor de PR, e as que falham voltam com o log do job. Você aprova um antes/depois do processo de release antes do merge. "Mudar para release candidates" na tela Releases inicia o fluxo, e o fluxo de release do projeto é atualizado depois do merge do pull request.
- Os documentos agora podem ficar só nesta máquina (#304). Em Configurações do projeto › Documentos e no assistente de projeto há a opção **Somente local**: uma pasta git no workspace que nunca é enviada (push). O assistente pergunta onde os documentos ficam (este repositório, outro repositório ou somente local) ao criar ou importar um projeto. O sdlc-release escreve o `deploy.md` no local dos documentos e move uma iniciativa para `stage: released` com a versão quando o release contém a última issue dela. Ele faz push do repositório de documentos quando o envio de documentos do projeto está ligado. O Craftorio ainda não cria um novo repositório de documentos: essa escolha é recusada, com a indicação do que fazer.
- As issues carregam sua intenção (#277). Um rótulo `type:<t>` (feat, fix, perf, refactor, style, test, docs, build, ci, chore, revert) é escolhido em Nova issue (com sugestão a partir do título), proposto com o motivo pelo Product Owner na triagem (você confirma ou altera no rascunho antes de Criar) e escolhido em um card da Inbox (as issues dele são criadas com esse tipo). Ele é criado no GitHub quando falta, no momento em que a issue é registrada, e lido dos rótulos legados `bug` / `enhancement` e do tipo nativo de issue do GitHub. Aparece como um chip nas linhas do Backlog, nos itens do roadmap e no detalhe da issue.
- Cada tipo de issue roda seu workflow padrão (#278). O mapa cobre os 11 tipos (docs → write-doc, build → deps, test, perf, ci, revert…), obtido da escolha do projeto, depois de `kinds` em `.craftorio/project.yaml` e, por fim, do padrão incluído. Se o workflow de um tipo não estiver instalado, a issue roda Feature (Fix no caso de revert) e o item do roadmap avisa. As Configurações do projeto listam todos os tipos com seu workflow, e você pode editá-lo. Projetos sem rótulos de tipo se comportam como antes.
- O Craftorio lê como um projeto importado faz seus releases (#286): tags, jobs de release no CI, changesets, semantic-release ou release-please, changelog e checksums. A importação define o fluxo de release do projeto a partir do que encontra, e a etapa de análise do assistente mostra o processo encontrado (ainda editável). O card "Processo de release" da tela Releases lista lacunas e riscos (sem build disparado por tag, sem changelog, versões fora de sincronia, release candidates publicados como latest), cada um com Aplicar, que registra a mudança sugerida como uma issue de ci. Nada muda até você aplicar, e funciona offline, a partir dos arquivos.
- Escolha um workflow por tipo de issue (#291). Configurações do projeto › Workflows lista os 11 tipos de issue com seu workflow (com selo de padrão, ajustado, do repositório ou em breve, indicando o workflow que roda no lugar), modo e prova, com filtros e "Restaurar padrões". A etapa 3 do assistente de projeto mostra a mesma grade, preenchida com os padrões e com os ajustes da análise (com o motivo). Cada escolha é salva como a entrada do tipo em `workflowKinds` do projeto, que é o que o engine executa.
- A tela Workflows agrupa os workflows por intenção (#289). Code & Build vem primeiro, com um card por tipo de issue (seu workflow, o que ele comprova, etapas, modo, Padrão / Ajustado), os filtros Todos / Ajustados / Não instalados e um card "Importar um workflow". Em seguida vem Ship & Maintain (release, segurança, test backfill, sync fork), depois Planning & Design ao lado de Monitor & Improve. A AI Arena fica apenas na barra lateral.

### Alterado
- O workflow de perf mede antes e depois e libera conforme a meta (#281).
- O workflow de build/deps atualiza uma dependência ou ferramenta e a comprova em todas as plataformas (#284).
- O workflow de revert desfaz uma mudança já integrada, comprova que a regressão sumiu e reabre a issue (#287).
- As execuções registram seu trabalho no repositório de documentos do projeto, e uma configuração do projeto permite que o app faça o push dele (#290).
- Documentos em um repositório separado (fase 4): `docs/work` e o portal antigo foram removidos do repositório do produto (#305).
- O local dos documentos fica em `.craftorio/project.yaml`, e a tela Documentos oferece adicionar um repositório de documentos que esteja faltando (#308).

### Corrigido
- A recomendação do Product Owner volta a citar o Test backfill pelo próprio título, em vez de "Test, backfill" (uma variante do workflow Test incluído) (#286).
- Os releases agora leem a intenção (#280). A versão sugerida vem dos tipos das issues e dos prefixos dos commits desde o último release (breaking → major, feat → minor, fix/perf → patch, demais sem incremento), e o motivo cita as issues que a definiram. Os changesets continuam prevalecendo, com a divergência apontada. As notas de release agrupam por tipo (Breaking changes, Features, Fixes, Performance, Other) em en e pt-BR, então o trabalho integrado sem changeset também chega a elas.
- Terminais (#275): um terminal live, CLI ou CLI retomado sem id de sessão, e um terminal de log sem caminho de log, agora são recusados com um erro que diz o que falta, em vez de montar uma busca ou um caminho a partir de `undefined`. Os botões do terminal mostram uma mensagem inline sem consultar o engine. O substituto de teste do whisper não grava mais `undefined.txt` na pasta atual quando um `node --test` simples o executa sem argumentos.

## [1.8.1] - 2026-12-04

> A tela de Releases agora avisa quando o main local está atrás do origin, evitando rodar as verificações de release com código desatualizado.

### Corrigido
- Releases (#270): a tela agora consulta o origin automaticamente (no máximo a cada 5 minutos). Se o main local estiver atrás, "Ready to ship?" avisa e mantém o Run checks desativado até você atualizá-lo.

## [1.8.0] - 2026-12-04

> Uma tela de Runs redesenhada, com um painel ao vivo do que está rodando, do que precisa de você e do que terminou, e uma tela de Releases que agora acompanha a run de release.

### Adicionado
- Runs: Workflows › Runs foi redesenhada. No topo, indicadores mostram as runs em andamento e os agentes trabalhando, o que está esperando por você e desde quando, as últimas 24 horas comparadas às 24 horas anteriores, o gasto de hoje e seu custo por run, e a duração média e as rodadas do período. Logo abaixo, "Precisa de você" lista gates abertos, runs pausadas e falhas que ninguém retomou. Chips de status, filtros de workflow, origem (manual, etapa do roadmap, pipeline, run filha) e período, Simulado e a busca restringem a lista. Em andamento mostra uma raia por workflow, com as estações do Roadmap como colunas, a pílula de estação de cada run e seu progresso estimado. Concluídas agrupa as runs por dia no seu fuso horário, com suas estações, a duração comparada ao tempo habitual do workflow, o custo e o resultado (PR mesclado ou aberto, mesclado localmente, runs filhas entregues). As runs filhas de uma run pai aparecem abaixo dela. Clique em uma run para ver seus passos à direita (quem trabalhou neles, tempo, custo, rodadas e os testes que falharam). O card da run abre logo abaixo, com Retomar a partir do passo…, Enviar ao supervisor, Abrir run, suas sessões com os terminais, seus Artefatos e seu Repositório. Projetos › Projeto mantém sua lista de runs.

### Corrigido
- Releases (#270): quando não há commit desde a tag da última release nem issue, a tela agora diz "Nada para lançar desde vX". Os botões Executar verificações e Regenerar ficam desativados, e a tela explica o motivo.
- Releases (#270): a barra de etapas agora acompanha a run de release. Ela mostra Verificações enquanto a run está em andamento, Publicar no gate Ship e um link para a run na etapa atual. "Pronto para publicar?" também acompanha a run: lista as suítes uma a uma com suas contagens e mostra as notas que a run escreveu. Fica verde no gate Ship. `releases:list` agora informa em qual gate a run está esperando (`gate`) e em que ponto estão suas notas e suítes (`steps`).

## [1.7.0] - 2026-12-04

> Uma tela de Releases redesenhada, uma página de Configurações do projeto organizada em seções e visualização de arquivos somente leitura nas abas Qualidade e Segurança.

### Adicionado
- Editor de documentos (#263): a barra de ferramentas agora destaca uma ação principal conforme o estado do documento. Um documento em rascunho ou proposto que nenhuma execução esteja escrevendo pode ser aceito pela tela (Accept intent / Sign off spec / Accept plan), com confirmação e um commit local, sem push. Durante a edição de uma execução, a ação é Send to review. Na aprovação da execução, é o Accept da assinatura. Um documento aceito oferece a próxima etapa (Write the spec / Write the plan / Create the issues). Uma ação desabilitada explica o motivo na dica, e a última etapa avisa que é a última. Abrir uma intenção em rascunho não inicia mais o seu redator.
- Projeto › Configurações agora é uma página de seções (#267): Workflows (os cartões do assistente por tipo, o workflow padrão, o modelo de trabalho e os workflows do projeto), Parâmetros do workflow (uma aba por tipo, com as entradas que o workflow marca como `project: true`, cada valor com sua origem e "Reset to default"), Documentos, Geral e Avançado, com uma única barra de salvar. Os valores do projeto são salvos no registro do projeto. Uma execução usa os valores na ordem workflow → repositório → projeto → execução, o log informa quais foram usados, e o painel Iniciar já abre com eles.
- Aba Qualidade (#257): o cabeçalho de um achado mostra o nome do arquivo com a pasta abreviada pela esquerda (caminho completo ao passar o mouse, `+n` para os outros arquivos). Cada `path:lines`, e o arquivo do cabeçalho, abre uma visualização de arquivo compartilhada e somente leitura. Ela marca todos os trechos do arquivo e mostra título, tipo e severidade do achado ao lado do código. Também traz um aviso quando o arquivo mudou desde a análise ou não existe mais. O novo canal `project:readFile` lê um arquivo dentro da pasta do projeto no commit da análise.
- Releases (#270): a tela de Releases foi redesenhada, e seus dados vêm do novo `releases:overview` do engine. No topo ficam os indicadores (tempo desde a última release, o que espera o próximo envio, seu custo, os testes da última release, o tempo entre releases) e as etapas de uma release no fluxo de release do projeto. A próxima release segue esse fluxo: a release do roadmap e seu progresso, cada merge, release train ou RC → estável. A versão vem do nome no roadmap ou dos labels das issues, e "Why vX?" cita as issues que a definiram. As últimas releases e "Suggest version" ficam acima dela. As issues mostram tipo, área, peso e custo da execução. As notas têm Preview / Edit / Regenerate, e Regenerate pergunta antes se você as editou. "Ready to ship?" fica ao lado de "Run the release checks". Os release candidates aparecem em todos os fluxos, cada um com Hold e Promote to stable. As releases publicadas formam uma linha do tempo com tipos, áreas, testes e botões para suas issues, notas, resumo da execução e mapa. A release de outro produto informa qual é. Uma página de comparação aceita quaisquer duas releases, ou uma release e a seguinte. Só o modo desenvolvedor mantém o seletor de fluxo e um mock para ver todos os fluxos. O que o engine ainda não guarda (a agenda do train, #269; uma release por merge) é indicado na tela.
- Um bloco de release criado a partir de uma execução de release sem entrada (falha ou em espera) agora também pode sair do roadmap (#253). O menu ⋮ oferece "Remove from the roadmap". `roadmap:remove-release` também recebe uma `version` (`removeRoadmapRelease(projectId, releaseId, version)`), oculta essa versão (`removedReleases`) e registra a edição para o Desfazer. Ele recusa enquanto a execução está em andamento ou quando o Roadmap não desenha essa release. Qualquer nova execução de release dessa versão (iniciada ou retomada) a mostra de novo.
- Aba Segurança (#256): o `file:line` de um achado de código ou segredo abre o arquivo somente leitura na aba. As linhas ficam marcadas (trechos do Semgrep, Trivy e SARIF), todos os achados do arquivo são listados e o clicado fica em foco. Um arquivo ausente é informado, e o valor de um segredo continua mascarado. "Show on the map" ainda abre a Cidade da aba Código. O novo canal `projects:read-file` lê apenas arquivos dentro da pasta do projeto.

### Alterado
- Aba Segurança: um pacote lista seus primeiros achados com 'Ver mais', e os achados de código sempre mostram o arquivo (#255).
- Editor de documentos: as etapas mantêm tamanho fixo, e a etapa atual não se expande mais (#261).

### Corrigido
- Editor de documentos (#264): a pasta abaixo do título e o pedido "Create the epic and one issue per phase" do Product Owner agora indicam a pasta real dos documentos (`intents/<item>/` quando o projeto os mantém em outro repositório, #259). O status não mostra mais o comentário inline do front matter (`proposed # note` aparece como `proposed`) no editor, na lista nem na aba Intents.
- Editor de mockups, modo Interagir: uma tela agora se comporta como uma página dentro de si mesma. Um link interno (#id), um label, um radio, um checkbox ou um <summary> mantêm o próprio clique, então abas e seções só com CSS funcionam. Um link para outra tela ainda segue seu fluxo, e um link externo continua bloqueado.

## [1.6.0] - 2026-12-03

> Os projetos agora podem manter seus documentos de SDLC em um repositório de documentos separado.

### Adicionado
- Um projeto agora pode manter seus documentos no repositório de outro projeto (#259). Em Configurações › "Documents live in", escolha o repositório de documentos e a pasta dele (por exemplo, `craftorio-docs`, `intents`). A tela Documentos passa a listar, editar e aceitar os documentos ali. As execuções de write-doc trabalham nesse repositório e fazem merge na branch padrão dele, sem dar push. O redator e o revisor continuam lendo o seu projeto, e as issues do plano continuam sendo abertas no repositório do projeto. Se você não configurar nada, nada muda: os documentos ficam em `docs/work`, no repositório do próprio projeto.

## [1.5.0] - 2026-12-03

> A tela de PRs agora funciona como o GitHub, no GitHub e no GitLab, com revisões, checks e execuções de correção. As releases escrevem suas próprias notas, e mockups, segurança e roadmap ganham várias melhorias.

### Adicionado
- A etapa de E2E de uma execução de desenvolvimento agora roda o conjunto smoke, os cenários da issue e as suítes das telas que ela alterou (#218). Cenários `@slow` e `@webgl` ficam de fora por padrão, e a release roda todas as faixas.
- O redator de testes E2E agora estende os cenários já existentes da tela em vez de criar um arquivo de feature por issue, e só adiciona um cenário para um caminho novo (#219). Cada suíte tem um orçamento de cenários e passos que o `npm run check` verifica.
- A tela de PRs agora funciona também em projetos GitLab (#230). Ela cobre merge requests por estado com contagens, e o detalhe com execução, linha do tempo, alterações, commits e discussões. Você pode responder, resolver, comentar e aprovar, publicar um rascunho de revisão, e fazer merge ou fechar. Os jobs do pipeline do MR aparecem como seus checks, com logs de job com falha, Rerun e "Open a fix run". Onde o GitLab não tem equivalente, como "solicitar alterações", a tela avisa em vez de simular.
- Mockups: agora você pode escolher o provedor e o modelo do designer (#194). O padrão é Claude + Fable 5.2, o Grok Build está disponível, a escolha fica registrada na tela, e a estimativa de custo usa o modelo escolhido.
- Mockups agora funcionam com um motor remoto (#195). As amostras do Kit e o canvas do editor carregam no navegador e no app desktop conectado a um motor remoto. O app desktop abre sua própria janela de editor no motor, e o navegador abre o editor dentro da página.
- A tela de PRs mostra os checks de um pull request (#229). Cada check tem status, duração e um link para a plataforma, e um check com falha mostra as últimas linhas do log. Você pode usar Rerun ou, em um pull request aberto que nenhuma execução abriu, "Open a fix run" (nunca é mesclado sozinho e é recusado em pull request de fork).
- A tela de PRs mostra o detalhe de qualquer pull request da plataforma (#226). Isso inclui descrição, labels e revisores, a execução que o abriu com seus gates e rodadas de correção, e uma linha do tempo única dos eventos da execução e do PR. Também explica por que um PR que não pode ser lido não é exibido.
- A tela de PRs mostra os arquivos alterados e os commits de um pull request (#227). Cada arquivo tem status, +/- e um diff com números de linha, e os commits mostram autor, idade e CI. Há um alternador "Desde minha revisão" e marcas de "visto" guardadas por PR e arquivo.
- A tela de PRs mostra todas as threads de revisão, as revisões e o diff do PR, e permite agir sobre elas (#228). Você pode responder e resolver threads, e comentar linhas do diff em um rascunho de revisão. Pode publicar o rascunho no GitHub como uma única revisão (comentar, aprovar ou solicitar alterações) ou enviar os comentários aos agentes da execução como uma rodada de correção. Uma ação recusada diz o motivo, e nada é publicado duas vezes.
- A tela de PRs lista pull requests abertos, mesclados e fechados da plataforma (#225). Ela tem contagens por estado, filtros (autor, vindo de uma execução, CI, revisão, busca) e paginação, e mostra os erros de limite de requisições da plataforma.
- A tela de PRs agora é a experiência estilo GitHub para todos (#231): sem aba Preview e sem dados de exemplo. O PR selecionado oferece Merge, Merge ignorando proteção e Fechar, e o card de PR da execução tem "Abrir em PRs".
- Uma execução de release agora escreve suas notas de release (#224). Depois da versão, uma seção `## [x.y.z] - data` (Adicionado / Alterado / Corrigido) vai para os changelogs do produto, montada a partir dos changesets e das issues mescladas desde a última tag, e o gate Ship a exibe.

### Alterado
- Em simulação, um projeto sem remoto agora chega a uma primeira issue local (#38).
- Os custos são exibidos em tokens por padrão, com uma configuração para exibir em dólares (#143).
- O limite de contexto de uma execução agora segue a complexidade da issue, em vez de um valor fixo de 40M (#147).
- Aba Segurança, fase 2: adiciona Semgrep, Trivy, zizmor e Electronegativity (#155).
- "Criar issue e priorizar" agora passa pelo Product Owner, que agrupa e posiciona as issues priorizadas (#161).
- As execuções agora protegem contra novas dependências: sem scripts de instalação por padrão, pacotes verificados contra conteúdo malicioso ou suspeito, e um gate para uma nova dependência direta (#166).
- Linha do roadmap: uma estação que a execução pula ou que não se aplica agora parece inacabada, e o card de hover não diz mais isso (#168).
- A pasta de um item de trabalho agora começa com a data de criação (AAAA-MM-DD-nome), e as existentes são renomeadas (#182).
- Em um repositório sem CI nos pull requests, as execuções Remote não esperam mais 10 minutos por checks que nunca chegam (#184).
- A lista de achados de uma execução de Segurança fica recolhida na linha do roadmap, com Mostrar mais (#187).
- Mockups mostram um loader grande enquanto os componentes do kit são mapeados, em vez de "Kit pronto" (#189).
- Um novo mockup mostra um loader até a primeira versão do designer, em vez de um espaço reservado (#192).
- Aba Segurança: instalação com um clique do OSV-Scanner e do gitleaks no Linux, a partir do binário de release verificado (#196).
- Você pode sincronizar um fork com o original pela tela Projetos, com um workflow que mescla o upstream e deixa o desenvolvedor resolver os conflitos (#197).
- Clone e fork de remotos agora usam SSH primeiro e HTTPS só quando o SSH falha, e projetos cujo origin não aceita push são reparados (#198).
- Lista de execuções na barra lateral: um item repetido aparece como um único card com sua tentativa, não como duas execuções idênticas (#199).
- As execuções Rust agora reaproveitam a compilação, com um target do Cargo compartilhado (ou sccache) por projeto e os crates afetados testados primeiro (#200).
- O app oferece instalar o lizard quando os fatos de qualidade deixam arquivos de código sem medição, com instalação em um clique (e Python, se faltar) (#202).
- O revisor de código agora inclui uma revisão de segurança, com skill própria que combina OWASP, STRIDE e filtro de falsos positivos, e só achados críticos bloqueiam (#203).
- O chat da execução não pisca mais enquanto a execução está ao vivo (#206).
- Issues locais não colidem mais com números posteriores da plataforma, então o roadmap não resolve mais uma issue do GitHub para uma local privada (#207).
- Uma execução de Segurança cujo achado já foi corrigido na main não espera mais para sempre por um pull request que não pode existir (#208).
- O roadmap não mostra mais a rodada 3 para uma execução na segunda rodada (#209).
- Um bloco de release no roadmap agora tem um menu ⋮ com Remover do roadmap, como as etapas (#210).
- Pílula da estação do roadmap: a linha do trilho não é mais desenhada sobre "Esperando você" (#213).
- Item de menu Vigília noturna: a lua e a contagem do selo agora ficam empilhadas em duas linhas (#214).
- O modo Desenvolvedor agora é o modo Simulação, e um novo modo Desenvolvedor mostra as telas de laboratório (#215).
- Os arquivos de feature E2E agora ficam em uma pasta por suíte de tela, marcados com @screen-<nome> (#217).
- Os cenários das 19 suítes E2E menores foram reunidos em jornadas por tela (#220).
- As cinco suítes E2E grandes foram reunidas em jornadas em subsuítes (#221).
- Uma nova suíte E2E exploratória percorre os caminhos de onboarding, apenas na release (#222).
- A suíte E2E foi medida de novo após as fusões, sem nenhum cenário em quarentena (#223).
- Mudanças de UI sem efeito visível agora dispensam o retorno das telas (#237).

### Corrigido
- Backlog: "Mostrar no mapa" no menu ⋯ de uma issue agora fecha o menu, que não fica mais aberto sobre a linha da issue seguinte depois que o modal da cidade fecha.
- O orçamento de requisições do Develop agora segue a complexidade da issue (#236). Nos workflows com testes primeiro, a primeira visita do develop recebe 60 requisições ao modelo na complexidade 3 ou mais (desconhecida conta como 3) e 40 abaixo de 3, e as rodadas de correção mantêm 40.

## [1.4.0] - 2026-11-29

> Uma aba de Segurança com workflow próprio, um Product Owner que reorganiza o roadmap, e instalações pelo código-fonte que acompanham as releases. O número do app pula para o do engine (1.4.0); daqui em diante cada um segue o seu.

### Adicionado
- **Aba de Segurança** na tela de Projeto: npm audit, OSV-Scanner, gitleaks no histórico inteiro e os alertas da plataforma numa lista só de achados, sem repetição, com o estado de cada um (novo, conhecido, corrigido, risco aceito) (#154).
- **Pacotes de correção**: a aba agrupa os achados por regra (as atualizações compatíveis juntas, cada versão maior sozinha, achados de código por área, cada segredo sozinho, pacotes maliciosos primeiro); um pacote vira uma issue e uma run (#170).
- **Workflow Security**: corrige um pacote e prova com as mesmas ferramentas; uma versão maior é testada numa branch própria e mostrada num gate, e depois de aceita não é perguntada de novo; um segredo vazado é removido, e a troca da chave e a reescrita do histórico param em gates (#159, #167).
- **O Product Owner reorganiza o roadmap planejado**: junta, move e reordena itens planejados, com antes e depois e Desfazer (#160).
- **Aviso de versão nova** para quem instalou pela branch `stable`, com "Atualizar agora" (#171).

### Alterado
- **A instalação pelo código-fonte clona a branch `stable`**, que acompanha a última release; a `main` é o trabalho em andamento.
- Um achado de segurança de um repositório público vira issue privada, e as runs dele escrevem commits neutros (#158).
- A aba de Segurança atualiza a main antes de examinar, e uma ferramenta atrás do remoto aparece como desatualizada (#169).
- O Product Owner mede uma issue sem rótulo pela própria estimativa, grava o rótulo, e os avisos dele nunca bloqueiam (#162).
- As runs param em 60M tokens de contexto por padrão, não mais 40M.
- **Aceite de novo os workflows do repositório**: os workflows hero mudaram.

### Corrigido
- O workflow Security aparece no idioma da interface (#165).
- Testes que falhavam só nas máquinas do CI (Linux, macOS e Windows).

## [1.2.0] - 2026-11-29

> Telas de Execução, Início, Projeto e PR redesenhadas, um terminal ao vivo na análise de um projeto novo, os workflows do próprio repositório como padrão, e os problemas encontrados testando no macOS.

### Adicionado
- **A análise do assistente mostra um terminal ao vivo** do que está rodando, com o tempo e o custo de cada etapa (#140).
- **Um projeto cujo repositório tem workflows próprios usa esses workflows**; o assistente só pergunta a escolha do app quando não há nenhum (#142).
- O menu da etapa no Roadmap abre a execução da etapa pela primeira opção, e uma etapa desativada se ativa pelo selo (#136, #131).
- O Refresh da Arquitetura atualiza a main antes, e a run de um achado de refactor reanalisa quando termina (#137).
- O Setup e o início de uma run real avisam quando o Git não tem identidade de commit (#134).

### Alterado
- **Nova tela de Execução**: um cabeçalho só nos Detalhes, as respostas dos gates em cards, um chat mais leve.
- **Novo Início**: o que precisa de você primeiro, o fluxo em estações, a última vigília ao lado das últimas 24 horas.
- **Novas abas da tela de Projeto**: Resumo, Execuções, Código, Qualidade, Relatórios e Configurações; um relatório abre em tela cheia (#139).
- **Novo cartão de PR** no item do Roadmap, na execução e na tela de PRs: uma faixa de resultado, as verificações em blocos, o merge no cartão.
- Uma issue de refactor entra ativada no roadmap, e o workflow de refactor segue o modo de trabalho do projeto (#132, #130).
- O guarda de memória vem desligado por padrão (#129).
- **Aceite de novo os workflows do repositório**: os workflows hero mudaram.

### Corrigido
- macOS: o guarda de memória mede certo (#128), o app se chama Craftorio no Dock e no menu (#135), a importação por fork avisa que espera o clone (#126), e a etapa 3 do assistente tem a seta de voltar (#127).
- Um monorepo com workspaces ou um app Electron é detectado como full-stack, não frontend (#141).
- O plano do Product Owner guarda só entradas que o workflow aceita, e o roadmap não para mais por isso (#133).
- O menu da etapa do Roadmap abre inteiro dentro da janela (#131); textos em inglês que sobravam no pt-BR (#121); detalhes do assistente e do Setup (#122).
- Falhas do Rust que já existem na base viram "base vermelha" (#120); o repositório de um projeto novo fica em repos/ (#99).
- O engine nunca é pausado pelo terminal de onde foi iniciado (o PATH do shell de login é lido numa sessão própria).

## [1.1.1] - 2026-11-28

> Um Roadmap mais leve, runs que resistem a uma recuperação, e a tela de Docs oferecendo só o que o item ainda precisa.

### Alterado
- **O Roadmap mostra os itens de uma etapa em raias**: um grupo por workflow, as estações como colunas nomeadas uma vez, e uma linha por execução com o status, as suas ações, um ícone por estação e o andamento (custo, tempo); a linha abre com os números, o resumo e as ações do item. O cabeçalho ficou mais leve: a pílula de estado diz o estado, e os números mostram primeiro o que falta.

### Corrigido
- Uma run recuperada mantém o tempo de espera nos gates, então responder um gate na manhã seguinte não estoura mais o limite de duração da run (#10).
- Uma run iniciada pela linha de comando é dona da sua pasta: o app nunca a retoma enquanto ela ainda roda, e retomar uma run encerrada para os processos que sobraram (#7).
- A tela de Docs não oferece um segundo épico nem um plano para um item que já tem a sua issue, e um item pronto aparece como pronto (#12).

## [1.1.0] - 2026-11-27

> O Codex como IA orquestradora, projeto a partir de qualquer pasta, Setup e wizard novos, e os bugs dos testes exploratórios.

### Adicionado
- **Escolha da IA orquestradora no Setup**: Claude Code ou Codex. Os workflows padrão usam os modelos desse provedor, e o Codex cai para os modelos que a sua conta oferece, dizendo quais (#97, #111).
- Um projeto pode começar de qualquer pasta deste computador: uma pasta comum ou um repositório sem commits vira um repositório novo a partir de uma cópia dos arquivos, sem mexer na original (#98).
- O Product Owner trata issues públicas como dados: o autor é marcado, injeções são filtradas e nada roda antes da aprovação do dono (#90).

### Alterado
- **Layout novo do Setup e do wizard de novo projeto**: ferramentas em cards, a origem em três cards, uma coisa por vez no passo 3 (#100).
- O Supervisor só responde um gate sozinho com uma resposta segura; qualquer resposta que levaria ao merge abre o gate para você, e um gate que ele atravessou aparece na run (#124).
- **Aceite de novo os workflows do repositório**: os workflows hero mudaram.

### Corrigido
- Um developer no Codex faz commit no worktree da run, e um passo que termina sem commit falha na hora, com a causa (#116).
- As telas de uma run do Codex: custo desconhecido em vez de $0,00, verificações puladas aparecem como "Pulado", o CLI e o modelo como marca do passo, textos em pt-BR (#117).
- Importar uma pasta local mantém o remoto real, ou ganha o backlog local quando não tem remoto (#105); trocar a pasta do workspace recusa uma pasta com arquivos de outro projeto (#106).
- Uma URL de repositório errada diz o motivo no idioma da interface e não deixa projeto quebrado (#107); o nome de um projeto novo avisa quando está vazio e mostra a pasta que ele realmente recebe (#108).
- O wizard: uma análise recusada não trava mais na tela de análise, a revisão não diz mais que o mapa está rodando, e uma URL colada no filtro encontra o repositório (#101, #102, #103).
- A verificação da base lê o cargo test: falhas que já existem na base não contam como da mudança (#109).
- Textos em inglês que sobravam na interface em pt-BR, e os valores de entrada do Product Owner em pt-BR (#110, #95).
- O passo de E2E seleciona exatamente os cenários da issue (#93); o chat do Oracle tem o modelo de reserva (#77).
- A janela do app mostra o ícone do Craftorio quando roda do código-fonte.

## [1.0.1] - 2026-11-26

> Correções do primeiro uso real da 1.0.0: importar e começar um projeto, a primeira run, o pt-BR e runs que paravam onde nada estava errado.

### Adicionado
- As runs procuram segredos nos próprios commits (gitleaks) antes da revisão; um achado volta para o desenvolvedor (#49).
- A checagem de regras acha o linter e o type checker do próprio projeto, também em fix e refactor (#50), e cobre Rust com cargo clippy (#82).
- A primeira tela de um projeto novo ganha capturas e a revisão visual (#57).
- Importar um projeto diz quanto as análises custam antes de rodar (#74), e uma run de custo desconhecido diz isso (#72).

### Mudado
- **A verificação da base vem desligada**: quem quiser liga em Configurações › Execução (#85).
- O Night watch tenta de novo um item que falhou e só pula um item com Pular ligado (#87).
- Um projeto sem test runner é avisado no começo, em vez de parar em test_failed (#81).
- O build só bloqueia por vulnerabilidade que a mudança traz; a que já estava na base é relatada, nunca corrigida de carona, e uma correção nunca sobe versão major.
- No projeto do usuário, o revisor de UI segue as convenções do próprio projeto, nunca as regras da casa deste app.
- O app tem um logotipo novo.
- **Aceite de novo os workflows do repositório**: os workflows hero mudaram.

### Corrigido
- Um repositório importado consegue fazer push: o clone usa um protocolo que funciona (#79); importar por caminho local mantém o nome do repositório, e repositório só de documentação não vira Backend (#84).
- As pastas de tela vêm dos arquivos do projeto: nenhuma run herda o `src/renderer/` deste app (#80).
- A verificação da base não registra mais testes cancelados ou que estouraram o tempo como vermelhos na base (#78).
- Um projeto Node com `node_modules/` no .gitignore não para mais no gate do passo de testes a cada rodada.
- Um script de teste que compila antes (`tsc && node --test dist`) roda a suíte inteira, nunca os fontes TypeScript sozinhos.
- A rodada test:affected da suíte guarda o relatório de cada workspace (#91).
- O onboarding, o workflow refactor, a run esperando na barra lateral e a primeira run aparecem em pt-BR (#37, #40, #41, #70, #83).
- O logotipo e a captura do Findings funcionam numa aba do navegador no servidor do engine.

## [1.0.0] - 2026-11-25

> A primeira release com o nome Craftorio. As versões recomeçam; as releases abaixo são do Multiagent Orchestrator, o mesmo app.

### Added
- **Craftorio**: o novo nome do app, dos pacotes e das variáveis. O que uma instalação antiga deixou (workspace, configurações, conta) continua sendo encontrado.
- **Instalação por um prompt**: uma sessão de IA instala o app e o workspace, pelo [INSTALL.md](INSTALL.md) (#44).
- **O Oracle no workspace**: uma sessão do Claude Code ou do Codex aberta na pasta do workspace gerencia o app, pelo canal de controle (#32, #42, #43).
- Um projeto sem remoto tem um backlog local (#25, #35).
- Uma run de release escolhe o produto, o app ou o engine (#46).
- O onboarding do primeiro projeto, escrito como documentos do AI-native SDLC ([first-project-onboarding](docs/work/2026-10-31-first-project-onboarding/)).

### Changed
- O app e o engine são lançados separadamente, de um só repositório com Turborepo e Changesets.
- Os agentes rodam nos modelos atuais: Fable 5.2, Sonnet 5.5 e Haiku 5.5 (#56).
- Uma run que abre um pull request espera num monitor do PR em vez de uma etapa de Approve.
- O primeiro início depois da troca de nome usa o engine deste computador, mesmo que a instalação antiga fosse cliente de um remoto; o endereço e o token continuam salvos, e Configurações › Execução › Engine volta a ele (#64).
- **Aceite de novo os workflows do repositório**: uma cópia alterada precisa ser aceita na tela Workflows.
- O onboarding, a primeira issue e o roadmap falam pt-BR (#23, #28, #36).

### Fixed
- Os agentes de run do Claude voltam a carregar o CLAUDE.md / AGENTS.md do repositório (#45).
- Uma dependência faltando na primeira run para uma vez num gate, em vez de mandar o desenvolvedor de volta (#30).
- Uma run simulada não mostra gasto (#31).
- A gaveta do Product Owner não leva o texto não enviado de outro projeto (#26); Iniciar abre no workflow padrão do projeto (#27).
- O Backlog Refresh funciona num projeto criado de uma pasta local: acha o repositório no GitHub ou GitLab por trás da pasta, e para antes de qualquer chamada de modelo quando não há nenhum (#63, #65).
- O guarda de servidor deixado em primeiro plano para o servidor certo no Windows e no Linux, pela hora de início, nunca o que o agente iniciou em segundo plano (#66).

## [1.4.0] - 2026-10-26

> Release candidate antes de cada estável, e o app dividido num pacote de engine e fronts modulares.

### Added
- Releases como release candidate e estável: um rc por push, e uma pessoa promove a estável.
- O engine descobre canais e áreas pelos fronts instalados (#591).

### Changed
- npm workspaces: `packages/engine`, `packages/shared` e `packages/ui-kit`; as telas vão para os fronts build, plan, analyser e ai (#563, #580–#596).
- Electron 45, three 0.186 e Playwright 1.64.

### Fixed
- As simulações usam o keychain falso do Chromium: nenhum diálogo do keychain do macOS no smoke, nos screenshots ou no E2E (#584).

## [1.3.0] - 2026-10-23

> O app fala o seu idioma, aprende como o seu projeto trabalha e pode rodar em outro computador.

### Added
- Idioma da interface: todas as telas traduzidas, e os agentes escrevem no idioma escolhido (#330).
- Ways of working: um seed de análise lê o repositório e compõe os workflows (#487).
- Workflows do repositório: `.multiagent/project.yaml`, aceito por commit (#485).
- Engine remoto: o app desktop como janela para um engine em outro computador (#420).
- Um terminal ao vivo nos passos determinísticos: acompanhar a suíte, o E2E ou os screenshots enquanto rodam (#465).
- A barra do roadmap mostra quanto o roadmap planejado custa e quanto tempo leva, por release (#421).

### Fixed
- O roadmap não busca mais o backlog inteiro a cada evento de run (#491).
- A cópia de um workflow no repositório não esconde mais a cópia editada pelo dono (#554).

### Security
- Checklist de prontidão para open source e revisão de segurança (#484).

## [1.1.2] - 2026-10-13

### Changed
- Checagem de tipos com `checkJs` e tipos JSDoc, arquivo por arquivo, com uma catraca (#346).
- Simulação como adaptadores injetados em vez de ramos de mock no engine (#353).

## [1.1.1] - 2026-10-13

### Added
- Testes de contrato por HTTP contra qualquer URL de engine, e um handshake de versão (#339).
- O tail de sessão e o cliente de controle como binários Rust: o app empacotado não precisa de Node (#342).

## [1.1.0] - 2026-10-12

> Assista a um run de workflow como um andar em 3D.

### Added
- Visão 3D do run: um run como um andar de passos e agentes, ao vivo e em replay, claro ou escuro.
- Um passo de revisão escreve o resumo da release mostrado no gate Ship (#290).

## [orchestrator-1.0.0] - 2026-10-05

> A primeira release estável.

### Added
- Workflows multiagente em YAML, rodados por Claude Code, Codex CLI e Grok Build como agentes headless.
- Um engine determinístico, com um supervisor de IA chamado quando um passo falha.
- Gates de aprovação humana que nenhuma automação atravessa.
- O roadmap com linhas de corte, e o workflow de release com um gate Ship só humano (#260).
- Builds para Windows, macOS e Linux.
