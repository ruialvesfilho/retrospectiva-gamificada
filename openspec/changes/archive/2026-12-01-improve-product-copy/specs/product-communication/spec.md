## Purpose

Define como a interface do produto se comunica com o usuário final: proíbe a exposição de vocabulário de infraestrutura, exige linguagem orientada a benefício nas telas de apresentação, exige mensagens de erro acionáveis e estabelece a regra de tradução — não remoção — da metáfora de jogo.

## ADDED Requirements

### Requirement: Interface não expõe vocabulário de infraestrutura

O sistema SHALL NOT exibir ao usuário final, em qualquer tela ou mensagem, termos que descrevam a stack de implementação ou a operação do serviço. Termos vedados incluem, no mínimo: `SQLite`, `WAL`, `JWT`, `WebSocket`, `WS`, `API`, `HTTP`, nomes de arquivos de banco de dados, caminhos de endpoint, comandos de linha de comando e nomes de variáveis de ambiente.

A vedação aplica-se a títulos, subtítulos, rótulos de formulário, textos de ajuda, estado de conexão, rodapés e mensagens de erro visíveis ao usuário final.

#### Scenario: Tela de login não menciona a stack técnica
- **WHEN** a tela de login é exibida
- **THEN** nenhum texto visível contém termos de infraestrutura como `SQLite`, `WAL`, `JWT` ou `WebSocket`
- **AND** a faixa de destaque superior comunica confiança de acesso, não a tecnologia empregada

#### Scenario: Lista de salas não menciona o banco de dados
- **WHEN** a tela de seleção de salas é exibida
- **THEN** o título da seção descreve as retrospectivas do usuário
- **AND** nenhum texto visível contém o nome do banco de dados ou de seu arquivo

#### Scenario: Indicador de conexão usa linguagem de estado, não de protocolo
- **WHEN** a conexão em tempo real está estabelecida
- **THEN** o indicador de estado apresenta um rótulo de estado legível
- **AND** o rótulo não contém a sigla do protocolo de transporte

#### Scenario: Rodapé de exportação descreve o resultado, não a persistência
- **WHEN** a tela de resumo é exibida
- **THEN** o rodapé da área de exportação informa que o relatório está salvo
- **AND** não cita o motor de banco de dados, seu arquivo ou seu caminho

### Requirement: Telas de apresentação comunicam benefício, não mecanismo

As telas de login e de criação de sala SHALL apresentar ao usuário o resultado que ele obtém, e SHALL NOT descrever a mecânica de interação como instrução textual.

#### Scenario: Login comunica o resultado da retrospectiva
- **WHEN** a tela de login é exibida
- **THEN** o texto principal descreve o valor entregue ao final da retrospectiva
- **AND** o texto não instrui o usuário sobre como operar controles de interface
- **AND** o texto não afirma que o conteúdo é criptografado no servidor

#### Scenario: Destaques do login descrevem capacidades em linguagem de produto
- **WHEN** a tela de login exibe a lista de destaques
- **THEN** cada destaque descreve uma capacidade em linguagem compreensível ao usuário final
- **AND** nenhum destaque usa o termo `dev-friendly` nem o nome de um formato de arquivo como nome de funcionalidade

#### Scenario: Criação de sala usa vocabulário de retrospectiva
- **WHEN** o formulário de criação de sala é exibido
- **THEN** os rótulos dos campos nomeiam o que o usuário está criando e escolhendo
- **AND** o rótulo de vinculação à sessão anterior descreve o efeito de acompanhamento, não o nome interno do mecanismo de recompensa

### Requirement: Mensagens de erro orientam a próxima ação

O sistema SHALL apresentar mensagens de erro em linguagem acionável ao usuário final, descrevendo o que fazer em seguida. O sistema SHALL NOT expor em mensagens de erro visíveis ao usuário final comandos de linha de comando, nomes de variáveis de ambiente, caminhos de endpoint ou códigos de status do transporte.

#### Scenario: Falha de conexão oferece orientação
- **WHEN** uma operação de criação ou entrada falha por indisponibilidade do serviço
- **THEN** a mensagem informa que não foi possível concluir a operação
- **AND** a mensagem sugere uma ação de nova tentativa
- **AND** a mensagem não contém comandos de terminal nem nomes de variáveis de ambiente

#### Scenario: Validação de campo nomeia o que falta
- **WHEN** o usuário tenta criar uma retrospectiva sem nome
- **THEN** a mensagem pede um nome para a retrospectiva em linguagem direta

#### Scenario: Confirmação de exclusão descreve o impacto
- **WHEN** o facilitador solicita excluir uma retrospectiva
- **THEN** a confirmação descreve o que será removido e que a ação é irreversível

### Requirement: Diagnóstico de operação é restrito ao ambiente de demonstração

O sistema SHALL exibir mensagens de diagnóstico técnico — incluindo comandos de execução, variáveis de ambiente e caminhos de endpoint — somente quando a autenticação de demonstração estiver ativa. O sistema SHALL NOT exibir tais mensagens em ambiente de produção.

#### Scenario: Produção não revela detalhes de configuração
- **WHEN** a autenticação de demonstração está desativada
- **THEN** nenhuma tela exibe comandos de execução, variáveis de ambiente ou caminhos de endpoint
- **AND** falhas de autenticação apresentam apenas orientação ao usuário

#### Scenario: Ambiente de demonstração mantém diagnóstico
- **WHEN** a autenticação de demonstração está ativa
- **THEN** a interface pode exibir orientação técnica de configuração para quem opera o ambiente local

### Requirement: Metáfora de jogo é traduzida, não removida

O sistema SHALL preservar a identidade lúdica do produto — incluindo os termos `Boss`, `XP` e `Missão` como vocabulário de ambientação — e SHALL apresentar, junto a métricas expressas em linguagem de jogo, uma leitura compreensível ao usuário final que preserve o mesmo valor numérico.

#### Scenario: Métrica de jogo acompanha leitura legível
- **WHEN** a lista de salas exibe o estado do antagonista da sessão
- **THEN** a métrica é apresentada em linguagem de jogo
- **AND** o mesmo valor é apresentado com uma descrição legível por quem não conhece a mecânica

#### Scenario: Multiplicador de recompensa é apresentado por extenso
- **WHEN** uma sala não possui sessão anterior vinculada
- **THEN** o indicador de recompensa informa ausência de bônus em linguagem direta
- **AND** não exibe apenas o fator numérico isolado

### Requirement: Identidade dos temas permanece inalterada

O sistema SHALL NOT alterar os textos que compõem a identidade dos temas: nome, frase de efeito, emoji, nome e subtítulo do antagonista, texto alternativo do banner, títulos e subtítulos das colunas, títulos de mecânica exclusiva e substituições de rótulo de etapa.

#### Scenario: Catálogo de temas preserva seus textos
- **WHEN** o seletor de temas é exibido
- **THEN** cada tema apresenta seu nome, antagonista e descrição de mecânica conforme definidos em sua configuração
- **AND** nenhum desses textos é substituído por redação genérica de produto

#### Scenario: Colunas do board preservam seus títulos
- **WHEN** o board de uma retrospectiva é exibido
- **THEN** cada coluna apresenta o título e o subtítulo definidos pelo tema selecionado