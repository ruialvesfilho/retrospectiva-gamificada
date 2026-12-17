# organization-admin Specification

## Purpose
TBD - created by archiving change ux-organizacao. Update Purpose after archive.

## Requirements

### Requirement: Navegação pela hierarquia no painel da organização

O painel de administração SHALL apresentar a organização como estrutura navegável: árvore de tribos contendo suas squads (mais o agrupamento "Sem tribo" quando houver squads sem tribo), cada squad com contagem de pessoas, acessos e líderes e selo quando não houver líder ativo. Selecionar uma squad SHALL exibir seu detalhe sem expandir/recolher linhas.

#### Scenario: Admin varre a estrutura

- **WHEN** owner/admin abre a aba Organização
- **THEN** vê as tribos agrupando suas squads, com contadores por squad, e o detalhe da primeira squad selecionada à direita

#### Scenario: Squad sem líder ativo é sinalizada

- **WHEN** uma squad não possui membro ativo com papel de líder
- **THEN** a linha da squad na árvore exibe o selo "Sem líder ativo"

#### Scenario: Busca filtra a árvore

- **WHEN** o admin digita na busca da árvore
- **THEN** apenas tribos/squads correspondentes permanecem visíveis

### Requirement: Tabela unificada de pessoas da squad

O detalhe da squad SHALL mostrar uma única lista cruzando fichas de pessoa, contas e acessos à squad por `user_id`. Cada linha SHALL indicar nome, e-mail, cargo, acesso (Líder/Membro/sem acesso), estado do vínculo (login vinculado, ficha não vinculada ou sem ficha de pessoa) e status da ficha. Busca textual e filtros SHALL reduzir a lista sem alterar dados.

#### Scenario: Os quatro estados de uma pessoa são distinguíveis

- **WHEN** a squad tem pessoa com login vinculado e acesso de líder, pessoa com conta mas ficha não vinculada, conta sem ficha e ficha sem login
- **THEN** cada caso aparece com chip próprio e ação de conexão disponível no menu da linha (dar acesso, remover acesso, alterar status)

#### Scenario: Filtro por ficha não vinculada

- **WHEN** o admin ativa o filtro "Ficha não vinculada"
- **THEN** só aparecem linhas cujo vínculo com login está ausente, com a explicação de que líder nessa condição não cria salas

### Requirement: Abas de membros e convites

O painel SHALL organizar membros da organização e convites em abas separadas da estrutura, cada uma com ação primária visível: gestão de papel/remoção na aba de membros, criação de convite com link copiável na aba de convites.

#### Scenario: Admin promove e convida sem rolar a página inteira

- **WHEN** o admin troca para a aba Membros
- **THEN** vê a lista de membros com seletor de papel e remoção; na aba Convites, o formulário e o link gerado com botão de copiar

### Requirement: Criação sob demanda

Criar organização, tribo e squad SHALL ocorrer por ações acionadas pelo usuário (seletor de organização, botões contextuais por tribo/globais), não por formulários permanentes no topo do painel. O formulário de squad SHALL permitir escolher a tribo (inclusive "Sem tribo", pré-selecionando a tribo do agrupamento quando acionado a partir dela).

#### Scenario: Nova squad a partir de uma tribo

- **WHEN** o admin aciona "＋" no cabeçalho de uma tribo
- **THEN** o modal de nova squad abre já com essa tribo selecionada

### Requirement: Indicadores de saúde da estrutura

O cabeçalho do painel SHALL resumir a organização atual: total de tribos, squads, pessoas cadastradas e líderes com ficha vinculada, além de atalhos de atenção para condições acionáveis (pessoas sem login vinculado, squads sem líder ativo).

#### Scenario: Atenção acionável visível sem expandir nada

- **WHEN** há pessoas sem login vinculado
- **THEN** o indicador correspondente aparece em destaque e leva à lista filtrada correspondente

### Requirement: Ações destrutivas fora da linha principal

Arquivar tribo/squad e remover acessos/membros SHALL estar em menus ⋯ (não como botões permanentes ao lado de Editar) e SHALL exigir confirmação antes de executar.

#### Scenario: Arquivar squad exige confirmação

- **WHEN** o admin escolhe Arquivar no menu de uma squad e cancela a confirmação
- **THEN** nada é alterado; confirmando, a squad sai da estrutura ativa
