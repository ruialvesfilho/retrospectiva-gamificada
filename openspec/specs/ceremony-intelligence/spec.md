# ceremony-intelligence Specification

## Purpose
Transforma os dados já produzidos pelas retrospectivas (salas encerradas, participantes e plano de ação) em indicadores de gestão por squad e consolidados da organização, por período selecionável — sem coleta manual de dados.

## Requirements

### Requirement: Indicadores de cerimônias por squad e período

O sistema SHALL calcular, para uma squad e um período, os indicadores derivados das suas retrospectivas: cerimônias realizadas (salas encerradas no período), participação e ações do plano de ação. Os indicadores são somente leitura e sempre calculados dos dados existentes — nenhum indicador é cadastrado ou editado manualmente.

#### Scenario: Líder consulta os indicadores da própria squad
- **WHEN** o líder (ou admin) solicita os indicadores de uma squad que ele lidera/adminstra em um período
- **THEN** a resposta traz os três blocos (realizadas, participação, ações) referentes somente às cerimônias daquela squad encerradas no período

#### Scenario: Quem não lidera nem administra a squad não consulta
- **WHEN** um membro comum (ou líder de outra squad) solicita os indicadores de uma squad que não lidera
- **THEN** a solicitação é rejeitada por falta de permissão e nenhum dado é retornado

### Requirement: Retrospectivas realizadas no período

O sistema SHALL contar como realizada cada retrospectiva da squad **encerrada** (`closed_at` preenchido) dentro do período. Salas abertas ou criadas e não encerradas no período não contam como realizadas.

#### Scenario: Salas encerradas contam, abertas não
- **WHEN** no período há 3 salas encerradas e 1 ainda aberta da squad
- **THEN** o indicador de realizadas é 3

#### Scenario: Período sem nenhuma cerimônia encerrada
- **WHEN** não há sala encerrada da squad no período
- **THEN** realizadas é 0 e os demais indicadores vêm zerados, sem erro

### Requirement: Participação nas cerimônias

Para as cerimônias realizadas do período, o sistema SHALL informar: (a) a média de participantes por cerimônia; (b) a taxa média de participação, calculada sobre os membros atuais com acesso ativo à squad; e (c) o número de participantes únicos (e-mails distintos) no período. Com zero cerimônias realizadas, participação é 0.

#### Scenario: Média e taxa por cerimônia
- **WHEN** duas cerimônias realizadas tiveram 6 e 8 participantes e a squad tem hoje 10 membros com acesso ativo
- **THEN** a média é 7 participantes/cerimônia e a taxa média é 70%

#### Scenario: Participantes únicos no período
- **WHEN** as cerimônias do período reuniram os mesmos e-mails repetidamente e 2 endereços novos
- **THEN** participantes únicos conta cada e-mail uma única vez no período

### Requirement: Ações criadas x concluídas

O sistema SHALL contar as ações do plano de ação vinculadas às cerimônias realizadas do período: total de ações criadas, total de ações concluídas (`completed`) e a taxa de conclusão (concluídas/criadas; 0 quando não há ações).

#### Scenario: Taxa de conclusão das ações do período
- **WHEN** as cerimônias do período geraram 10 ações e 4 estão concluídas
- **THEN** o indicador mostra 10 criadas, 4 concluídas e taxa de 40%

#### Scenario: Sem ações no período
- **WHEN** nenhuma cerimônia realizada do período tem ações
- **THEN** criadas e concluídas são 0 e a taxa é 0 (sem divisão por zero)

### Requirement: Período selecionável com padrão e validação

O sistema SHALL aceitar o período por `from`/`to` (datas `YYYY-MM-DD`, `to` inclusivo). Sem período informado, aplica os últimos 90 dias até hoje. Datas inválidas ou `from` posterior a `to` são rejeitadas com erro legível, sem retornar indicadores.

#### Scenario: Presets da interface
- **WHEN** o usuário escolhe os presets de 30 dias, 90 dias ou 12 meses
- **THEN** os indicadores recalculam para exatamente esse intervalo

#### Scenario: Período inválido
- **WHEN** `from` é posterior a `to` (ou data malformada)
- **THEN** a solicitação falha com erro explicando o problema de período

### Requirement: Consolidação da organização para owner/admin

Owner/admin da organização SHALL poder consultar a visão consolidada: os mesmos três blocos totalizados para toda a organização no período, acompanhados do breakdown por squad (incluindo squads sem cerimônias no período). A visão consolidada pode ser filtrada por uma squad específica. Líder não-admin e membro comum **não** acessam a consolidação, apenas os indicadores das squads que lideram.

#### Scenario: Owner vê totais e breakdown por squad
- **WHEN** o owner consulta a consolidação da organização em um período
- **THEN** recebe os totais da organização e, por squad ativa, seus indicadores (zerados quando a squad não teve cerimônias no período)

#### Scenario: Filtro por squad na consolidação
- **WHEN** o owner filtra a consolidação por uma squad
- **THEN** os totais exibidos correspondem somente àquela squad

#### Scenario: Líder sem papel de admin não acessa a consolidação
- **WHEN** um líder de squad sem papel owner/admin solicita a visão consolidada da organização
- **THEN** a solicitação é rejeitada por falta de permissão
