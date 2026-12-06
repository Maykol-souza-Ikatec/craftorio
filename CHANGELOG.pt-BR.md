---
source: CHANGELOG.md (English)
---

# Changelog

Todas as releases do app, da mais nova para a mais antiga. Os itens levam aos seus documentos do SDLC; `#123` leva à issue.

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
