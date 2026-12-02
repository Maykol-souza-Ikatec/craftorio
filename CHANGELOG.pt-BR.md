---
source: CHANGELOG.md (English)
---

# Changelog

Todas as releases do app, da mais nova para a mais antiga. Os itens levam aos seus documentos do SDLC; `#123` leva à issue.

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
