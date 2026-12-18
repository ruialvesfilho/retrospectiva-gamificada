## MODIFIED Requirements

### Requirement: Gestão de Integrantes da squad
A seção Gestão de times SHALL seguir o padrão visual do sistema (o mesmo do painel Organização): cabeçalho com título, missão da squad selecionada como subtítulo, seletor de squad e ação primária de adicionar integrante; chips de indicadores (total de integrantes, líderes, distribuição por senioridade) e alertas clicáveis (ficha não vinculada, sem acesso); abas Integrantes/Indicadores em estilo painel. Na aba Integrantes, a tela da squad selecionada SHALL exibir uma tabela única — ficha de Pessoa cruzada com o acesso da conta (`squad_members`) — com colunas Pessoa (nome, e-mail, cargo e, como meta discreta, senioridade, crachá, contratação e stacks), Acesso à squad (Líder, Membro ou Sem acesso), Login/ficha (Login vinculado, Ficha não vinculada, Ficha noutra squad (nome), Sem login ou Sem ficha) e Status operacional da ficha. Busca textual e filtros (Todas, Líderes, Ficha não vinculada, Sem acesso) SHALL reduzir a lista sem alterar dados, com contadores que correspondam exatamente às linhas resultantes: "Sem acesso" conta linhas sem acesso ativo à squad; "Ficha não vinculada" conta linhas com vínculo de login ausente em toda a organização (ficha sem login ou conta sem nenhuma ficha), excluindo quem tem ficha vinculada em outra squad. As ações por linha (editar ficha, cadastrar ficha quando aplicável, dar acesso, remover acesso, excluir ficha) SHALL estar em menu por linha, com as destrutivas separadas e confirmadas. Quando a conta estiver vinculada a uma ficha de Pessoa em outra squad da organização, os dados da ficha (cargo, senioridade, crachá, contratação, stacks) SHALL ser exibidos, a linha SHALL indicar "Ficha noutra squad (nome)" e SHALL NOT ser tratada como "sem cadastro de pessoa" nem oferecer cadastro de nova ficha.

#### Scenario: Lista unificada com os quatro casos
- **WHEN** o líder abre os integrantes de uma squad com uma pessoa sem login, uma conta com acesso sem ficha, uma ficha vinculada com acesso e uma ficha vinculada sem acesso
- **THEN** as quatro aparecem na mesma tabela, cada uma com seus chips de acesso e de login/ficha corretos

#### Scenario: Líder dono de ficha em outra squad
- **WHEN** o líder da squad B tem sua ficha de Pessoa cadastrada na squad A (sua squad principal) e possui acesso de líder em B
- **THEN** em B sua linha exibe cargo/senioridade da ficha de A, o chip de acesso de líder e o chip "Ficha noutra squad (A)", sem oferecer cadastrar ficha

#### Scenario: Distribuição por senioridade
- **WHEN** a squad tem integrantes com senioridades conhecidas e desconhecidas
- **THEN** o cabeçalho exibe o total de integrantes e a contagem por senioridade conhecida em indicadores

#### Scenario: Filtros contam as linhas que exibem
- **WHEN** a squad tem fichas sem login e sem acesso, contas com acesso sem nenhuma ficha e uma conta cuja ficha está em outra squad
- **THEN** o filtro "Sem acesso" lista exatamente as linhas com chip "Sem acesso", o filtro "Ficha não vinculada" lista as fichas sem login e as contas sem ficha (mas não a ficha em outra squad) e os contadores dos filtros coincidem com essas listas
