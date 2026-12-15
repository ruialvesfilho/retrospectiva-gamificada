## ADDED Requirements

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
