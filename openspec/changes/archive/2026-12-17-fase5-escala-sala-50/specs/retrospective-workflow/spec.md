## ADDED Requirements

### Requirement: Atualizações de presença não distribuem o snapshot completo

Mudanças de presença (`idle`, `typing`, `ready`) SHALL ser propagadas como evento leve contendo apenas quem mudou e o novo status, fundido ao estado local de cada cliente. Status repetido (sem mudança efetiva) não gera escrita nem propagação. A digitação de um card não pode gerar distribuição do snapshot completo da sala.

#### Scenario: Teclas digitadas não disparam snapshot
- **WHEN** um participante digita o texto de um card (status já `typing`)
- **THEN** nenhum snapshot completo é montado ou distribuído por causa das teclas, e os demais clientes continuam vendo o indicador de digitação ativo

#### Scenario: Transição de presença chega a todos sem snapshot
- **WHEN** um participante passa de `idle` para `typing` ou de `typing` para `ready`
- **THEN** todos os clientes conectados recebem a mudança de presença e atualizam apenas o status daquele participante

#### Scenario: Quem entra no meio já vê a presença atual
- **WHEN** um cliente conecta numa sala já em andamento
- **THEN** o snapshot inicial contém os status de presença vigentes, sem depender de eventos anteriores

### Requirement: Uma montagem de dados por distribuição aos espectadores

Cada distribuição de atualização de uma sala SHALL montar os dados da sala uma única vez, independentemente do número de espectadores conectados. Campos individuais de cada espectador (seus votos, votos usados restantes e a ocultação dos cards de outros autores durante a escrita) SHALL ser derivados dessa montagem única, sem novas consultas ao banco por espectador.

#### Scenario: Dezenas de espectadores não multiplicam as consultas
- **WHEN** uma atualização é distribuída numa sala com dezenas de clientes conectados
- **THEN** o número de consultas para montar a atualização é o mesmo de uma sala com um único cliente

#### Scenario: Visão individual preservada na distribuição única
- **WHEN** a mesma atualização é entregue a autores e não-autores durante a etapa de escrita
- **THEN** cada autor vê os próprios cards e os alheios ocultos, e cada cliente vê corretamente os votos que ele próprio deu — igual ao comportamento atual

### Requirement: Rajadas simultâneas são coalescidas sem perder o estado final

Alterações quase simultâneas na mesma sala SHALL ser agrupadas numa janela curta e distribuídas uma única vez ao final da janela, com número de revisão monotônico crescente por sala. Nenhuma alteração é perdida e nenhum cliente aplica uma revisão mais antiga sobre uma mais nova, mesmo se mensagens chegarem fora de ordem.

#### Scenario: Rajada de votos gera uma distribuição
- **WHEN** dezenas de votos chegam em poucos instantes na etapa de votação
- **THEN** os clientes recebem a atualização consolidada ao final da janela, já com todos os votos da rajada refletidos nos totais

#### Scenario: Snapshot atrasado não sobrescreve o novo
- **WHEN** um cliente recebe uma revisão mais antiga depois de já ter aplicado uma mais nova
- **THEN** a mais antiga é ignorada e o estado exibido permanece o da revisão mais nova

#### Scenario: Mudança de etapa não fica presa na janela
- **WHEN** o facilitador muda a etapa da sala
- **THEN** a distribuição acontece ao final da mesma janela curta, sem atraso perceptível além dela

### Requirement: Sala com cinquenta participantes simultâneos é utilizável

Com ~50 participantes conectados na mesma sala e um volume típico de cards (~150), rajadas simultâneas de presença, criação de cards e votação SHALL completar com propagação rápida e estado final consistente entre todos os clientes, sem desconexões em cascata nem degradação progressiva pelo tamanho da sala.

#### Scenario: Ensaio de carga com cinquenta clientes simulados
- **WHEN** um ensaio local conecta 50 clientes simulados e dispara rajadas de digitação, criação de cards e votação, medindo o tempo até cada cliente receber o estado correspondente
- **THEN** a propagação p95 fica abaixo de 1 segundo, sem desconexões, e ao final todos os clientes convergem para o mesmo estado da sala

#### Scenario: Pico não degrada as ações seguintes
- **WHEN** uma rajada de escrita termina e o facilitador avança a etapa
- **THEN** as distribuições seguintes voltam ao comportamento normal imediatamente, sem fila acumulada de snapshots
