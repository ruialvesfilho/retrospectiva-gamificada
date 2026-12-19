# team-management Specification

## Purpose
Define a navegação permanente da aplicação por funcionalidades (com visibilidade por perfil) e a seção Gestão de times, onde líderes de squad gerenciam os integrantes das squads que lideram — membros com conta e fichas de Pessoa numa única visão.

## Requirements

### Requirement: Navegação permanente com visibilidade por perfil
A aplicação SHALL apresentar um menu permanente, fora da sala de retrospectiva, com as funcionalidades disponíveis ao usuário logado. A seção **Organização** SHALL ser visível somente a owner/admin da organização ativa; a seção **Gestão de times** SHALL ser visível somente a quem é owner/admin ou lidera ao menos uma squad ativa; itens não disponíveis a um perfil SHALL NOT ser exibidos. O backend continua sendo a autoridade de autorização de todas as operações acessadas pelo menu.

#### Scenario: Líder de squad vê Gestão de times, mas não Organização
- **WHEN** um usuário que é apenas líder de squad (nem owner, nem admin da organização) acessa a aplicação
- **THEN** o menu exibe Retrospectivas e Gestão de times, e não exibe Organização

#### Scenario: Owner vê as duas seções
- **WHEN** o owner da organização ativa acessa a aplicação
- **THEN** o menu exibe Retrospectivas, Organização e Gestão de times

#### Scenario: Membro comum vê apenas Retrospectivas
- **WHEN** um membro comum, sem liderança de squad, acessa a aplicação
- **THEN** o menu exibe somente Retrospectivas

### Requirement: Organização como destino próprio
A administração da organização (organizações das quais participa, tribos, squads, membros da organização e convites) SHALL viver na seção Organização, e o lobby de retrospectivas SHALL NOT mais embutir esse painel. As operações e permissões dessa seção permanecem as já especificadas para o painel atual.

#### Scenario: Admin acessa a administração pela seção Organização
- **WHEN** um admin abre a seção Organização no menu
- **THEN** ele vê a administração completa da organização ativa (incluindo membros e convites) fora do fluxo de criação de retrospectivas

### Requirement: Seleção da squad gerenciável
Na Gestão de times, o usuário SHALL selecionar a squad a gerenciar. Um líder de squad SHALL enxergar somente as squads ativas que lidera; owner/admin SHALL enxergar todas as squads ativas da organização. Uma mesma conta pode ser owner e líder de várias squads, e todas as suas lideranças SHALL aparecer para seleção. Squads arquivadas SHALL NOT ser selecionáveis.

#### Scenario: Líder de duas squads seleciona entre elas
- **WHEN** um usuário lidera a squad A e a squad B
- **THEN** o seletor da Gestão de times lista A e B, e não lista squads que ele apenas integra como membro

#### Scenario: Trocar de squad troca o contexto de gestão
- **WHEN** o líder troca a squad selecionada na Gestão de times
- **THEN** missão, integrantes e ações exibidos passam a ser os da squad recém-selecionada

### Requirement: Gestão de Integrantes da squad
A seção Gestão de times SHALL seguir o padrão visual do sistema (o mesmo do painel Organização): cabeçalho com título, seletor de squad e ação primária de adicionar integrante; faixa de destaque com a missão da squad selecionada exibida entre o cabeçalho e os indicadores — ícone, rótulo "Missão da squad" e texto da missão em destaque legível, sem truncamento; quando a squad não tem missão cadastrada, a faixa SHALL exibir orientação neutra para defini-la em Organização → Squads; a faixa SHALL oferecer edição inline da missão — botão de lápis que troca o texto por um campo de edição com salvar e cancelar — para quem pode gerir a squad selecionada (líder da squad ou owner/admin, com a autorização verificada no servidor pela atualização da squad); salvar SHALL persistir o texto (vazio limpa a missão) e atualizar a faixa de imediato, cancelar SHALL NOT persistir alteração, erro ao salvar SHALL ser exibido na própria faixa sem sair da edição, e trocar de squad durante a edição SHALL descartar o rascunho; chips de indicadores (total de integrantes, líderes, distribuição por senioridade) e alertas clicáveis (ficha não vinculada, sem acesso); abas Integrantes/Indicadores em estilo painel. Na aba Integrantes, a tela da squad selecionada SHALL exibir os integrantes como grade de cards — cada card combinando a ficha de Pessoa (quando houver: nome, cargo · e-mail, meta com senioridade, crachá e contratação, e stacks como chips individuais) com o acesso da conta (`squad_members`), exibindo chips de Acesso à squad (Líder, Membro ou Sem acesso) e de Login/ficha (Login vinculado, Ficha não vinculada, Ficha noutra squad (nome), Sem login ou Sem ficha) e o badge de Status operacional da ficha. Busca textual e filtros (Todas, Líderes, Ficha não vinculada, Sem acesso) SHALL reduzir a lista sem alterar dados, com contadores que correspondam exatamente aos cards resultantes: "Sem acesso" conta cards sem acesso ativo à squad; "Ficha não vinculada" conta cards com vínculo de login ausente em toda a organização (ficha sem login ou conta sem nenhuma ficha), excluindo quem tem ficha vinculada em outra squad. As ações do card (abrir o perfil individual da pessoa na capability `person-development`, editar ficha, cadastrar ficha quando aplicável, dar acesso, remover acesso, excluir ficha) SHALL aparecer como botões circulares sobre o card ao passar o mouse ou focar pelo teclado (sempre visíveis em telas touch), com as destrutivas destacadas em vermelho no hover e confirmadas. Quando a conta estiver vinculada a uma ficha de Pessoa em outra squad da organização, os dados da ficha (cargo, senioridade, crachá, contratação, stacks) SHALL ser exibidos, o card SHALL indicar "Ficha noutra squad (nome)" e SHALL NOT ser tratado como "sem cadastro de pessoa" nem oferecer cadastro de nova ficha.

#### Scenario: Grade de cards com os quatro casos
- **WHEN** o líder abre os integrantes de uma squad com uma pessoa sem login, uma conta com acesso sem ficha, uma ficha vinculada com acesso e uma ficha vinculada sem acesso
- **THEN** as quatro aparecem na mesma grade de cards, cada uma com seus chips de acesso e de login/ficha corretos

#### Scenario: Líder dono de ficha em outra squad
- **WHEN** o líder da squad B tem sua ficha de Pessoa cadastrada na squad A (sua squad principal) e possui acesso de líder em B
- **THEN** em B seu card exibe cargo/senioridade da ficha de A, o chip de acesso de líder e o chip "Ficha noutra squad (A)", sem oferecer cadastrar ficha

#### Scenario: Distribuição por senioridade
- **WHEN** a squad tem integrantes com senioridades conhecidas e desconhecidas
- **THEN** o cabeçalho exibe o total de integrantes e a contagem por senioridade conhecida em indicadores

#### Scenario: Filtros contam os cards que exibem
- **WHEN** a squad tem fichas sem login e sem acesso, contas com acesso sem nenhuma ficha e uma conta cuja ficha está em outra squad
- **THEN** o filtro "Sem acesso" lista exatamente os cards com chip "Sem acesso", o filtro "Ficha não vinculada" lista as fichas sem login e as contas sem ficha (mas não a ficha em outra squad) e os contadores dos filtros coincidem com essas listas

#### Scenario: Missão em destaque na faixa da squad
- **WHEN** o líder abre a Gestão de times de uma squad com missão cadastrada
- **THEN** a missão aparece na faixa de destaque entre o cabeçalho e os chips de indicadores, legível de imediato, com o rótulo "Missão da squad"

#### Scenario: Squad sem missão cadastrada
- **WHEN** o líder abre a Gestão de times de uma squad sem missão cadastrada
- **THEN** a faixa de destaque exibe a orientação neutra "Missão não definida — defina em Organização → Squads", sem destaque visual de erro e sem ocupar o lugar do título

#### Scenario: Editar a missão pela faixa
- **WHEN** o líder da squad toca no lápis da faixa de missão, altera o texto e salva
- **THEN** a faixa passa a exibir a nova missão de imediato e a missão salva é a mesma exibida na Organização

#### Scenario: Definir a missão de uma squad sem missão
- **WHEN** o líder abre a edição na faixa de uma squad sem missão cadastrada, escreve a missão e salva
- **THEN** a faixa sai do estado neutro e passa a exibir a missão definida em destaque

#### Scenario: Cancelar a edição da missão
- **WHEN** o líder altera o texto no campo de edição e cancela (ou troca de squad com a edição aberta)
- **THEN** nenhuma alteração é persistida e a faixa volta a exibir a missão anterior da squad

### Requirement: Criar e editar integrante em formulário modal
Criar e editar integrante SHALL acontecer em formulário modal rotulado, com nome completo e e-mail corporativo obrigatórios, squad de alocação pré-selecionada, e campos opcionais de cargo, senioridade, ID crachá, data de contratação, status operacional e stack principal (texto separado por vírgulas). Ao selecionar uma conta existente para vínculo, nome e e-mail SHALL ser preenchidos automaticamente a partir da conta — e cargo/senioridade quando a conta já tiver ficha vinculada — permanecendo editáveis. Quando houver conta vinculada, o formulário SHALL oferecer conceder acesso à squad ao salvar. Cancelar SHALL NOT persistir nada; erro de validação ou de unicidade (e-mail/crachá/vínculo já usados na organização) SHALL ser exibido sem fechar o formulário.

#### Scenario: Cadastro com conta existente concede acesso
- **WHEN** o líder cadastra uma pessoa selecionando uma conta existente da organização e marcando conceder acesso
- **THEN** a ficha é criada já vinculada à conta e a pessoa passa a aparecer com acesso à squad

#### Scenario: E-mail duplicado na organização é rejeitado no formulário
- **WHEN** o líder tenta salvar um integrante com e-mail já cadastrado como Pessoa na organização
- **THEN** o formulário permanece aberto exibindo o erro correspondente, sem criar registro parcial

### Requirement: Remover acesso e excluir ficha são operações distintas
Na lista de integrantes, remover o acesso de uma conta à squad e excluir a ficha de Pessoa SHALL ser ações separadas e rotuladas como tal, ambas com confirmação. Remover acesso SHALL NOT apagar a ficha; excluir a ficha SHALL NOT apagar a conta, a membership da organização nem memberships em outras squads.

#### Scenario: Excluir ficha preserva o acesso da conta
- **WHEN** o líder exclui a ficha de uma pessoa que tem acesso à squad
- **THEN** a ficha some da lista, mas a conta continua com acesso à squad (exibida como "sem cadastro de pessoa")

#### Scenario: Cancelar confirmações não altera a squad
- **WHEN** o líder inicia uma remoção/exclusão e cancela na confirmação
- **THEN** nenhum registro é alterado

### Requirement: Padrão de formulário para integrantes
O formulário de integrantes SHALL seguir o padrão visual definido para os próximos formulários do produto: rótulo visível por campo, obrigatórios marcados, exemplos como texto de apoio nos campos opcionais, ações Cancelar/Salvar em rodapé, formulário em coluna única em telas estreitas, e controles desabilitados com feedback enquanto o salvamento está em andamento.

#### Scenario: Salvamento em andamento não duplica submissões
- **WHEN** o líder clica em Salvar e a requisição está em andamento
- **THEN** os controles do formulário ficam desabilitados até a resposta chegar

### Requirement: Seção Indicadores dentro de Gestão de times

A Gestão de times SHALL incluir a subseção **Indicadores**, ao lado de Integrantes, operando sobre a mesma squad selecionada: o líder vê os indicadores somente das squads que lidera; owner/admin veem os indicadores da squad selecionada **e** a visão consolidada da organização com filtro por squad. Nenhum item novo é criado no menu principal por causa dos indicadores.

#### Scenario: Líder alterna entre Integrantes e Indicadores da mesma squad
- **WHEN** o líder seleciona uma squad que lidera e muda para a subseção Indicadores
- **THEN** os indicadores apresentados são os da squad selecionada, sem trocar de contexto

#### Scenario: Seletor continua escopado por papel
- **WHEN** um líder de duas squads abre a Gestão de times
- **THEN** o seletor lista somente essas duas squads — inclusive na subseção Indicadores

#### Scenario: Consolidação visível apenas para owner/admin
- **WHEN** um líder sem papel de admin usa a subseção Indicadores
- **THEN** a visão consolidada da organização não é oferecida nem acessível

#### Scenario: Membro comum não alcança os indicadores
- **WHEN** um membro comum sem liderança abre o produto
- **THEN** a Gestão de times (e, portanto, os Indicadores) continua invisível, como na Fase 3
