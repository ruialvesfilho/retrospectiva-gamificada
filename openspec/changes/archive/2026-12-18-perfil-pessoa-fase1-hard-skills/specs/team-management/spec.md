## MODIFIED Requirements

### Requirement: Gestão de Integrantes da squad
A seção Gestão de times SHALL seguir o padrão visual do sistema (o mesmo do painel Organização): cabeçalho com título, missão da squad selecionada como subtítulo, seletor de squad e ação primária de adicionar integrante; chips de indicadores (total de integrantes, líderes, distribuição por senioridade) e alertas clicáveis (ficha não vinculada, sem acesso); abas Integrantes/Indicadores em estilo painel. Na aba Integrantes, a tela da squad selecionada SHALL exibir os integrantes como grade de cards — cada card combinando a ficha de Pessoa (quando houver: nome, cargo · e-mail, meta com senioridade, crachá e contratação, e stacks como chips individuais) com o acesso da conta (`squad_members`), exibindo chips de Acesso à squad (Líder, Membro ou Sem acesso) e de Login/ficha (Login vinculado, Ficha não vinculada, Ficha noutra squad (nome), Sem login ou Sem ficha) e o badge de Status operacional da ficha. Busca textual e filtros (Todas, Líderes, Ficha não vinculada, Sem acesso) SHALL reduzir a lista sem alterar dados, com contadores que correspondam exatamente aos cards resultantes: "Sem acesso" conta cards sem acesso ativo à squad; "Ficha não vinculada" conta cards com vínculo de login ausente em toda a organização (ficha sem login ou conta sem nenhuma ficha), excluindo quem tem ficha vinculada em outra squad. As ações do card (abrir o perfil individual da pessoa na capability `person-development`, editar ficha, cadastrar ficha quando aplicável, dar acesso, remover acesso, excluir ficha) SHALL aparecer como botões circulares sobre o card ao passar o mouse ou focar pelo teclado (sempre visíveis em telas touch), com as destrutivas destacadas em vermelho no hover e confirmadas. Quando a conta estiver vinculada a uma ficha de Pessoa em outra squad da organização, os dados da ficha (cargo, senioridade, crachá, contratação, stacks) SHALL ser exibidos, o card SHALL indicar "Ficha noutra squad (nome)" e SHALL NOT ser tratado como "sem cadastro de pessoa" nem oferecer cadastro de nova ficha.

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

### Requirement: Criar e editar integrante em formulário modal
Criar e editar integrante SHALL acontecer em formulário modal rotulado, com nome completo e e-mail corporativo obrigatórios, squad de alocação pré-selecionada, e campos opcionais de cargo, senioridade, ID crachá, data de contratação, status operacional e stack principal (texto separado por vírgulas). Ao selecionar uma conta existente para vínculo, nome e e-mail SHALL ser preenchidos automaticamente a partir da conta — e cargo/senioridade quando a conta já tiver ficha vinculada — permanecendo editáveis. Quando houver conta vinculada, o formulário SHALL oferecer conceder acesso à squad ao salvar. Cancelar SHALL NOT persistir nada; erro de validação ou de unicidade (e-mail/crachá/vínculo já usados na organização) SHALL ser exibido sem fechar o formulário.

#### Scenario: Cadastro com conta existente concede acesso
- **WHEN** o líder cadastra uma pessoa selecionando uma conta existente da organização e marcando conceder acesso
- **THEN** a ficha é criada já vinculada à conta e a pessoa passa a aparecer com acesso à squad

#### Scenario: E-mail duplicado na organização é rejeitado no formulário
- **WHEN** o líder tenta salvar um integrante com e-mail já cadastrado como Pessoa na organização
- **THEN** o formulário permanece aberto exibindo o erro correspondente, sem criar registro parcial
