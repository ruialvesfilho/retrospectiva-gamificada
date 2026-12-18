# person-development Specification

## Purpose
A capability `person-development` cobre a gestão individual de cada Pessoa pela sua liderança: a tela de perfil individual aberta a partir da Gestão de Times, sua navegação por sessões (abas) e os dados de desenvolvimento registrados por sessão — começando pelas Hard Skills e crescendo sessão a sessão até a Visão Geral consolidada.

## Requirements

### Requirement: Acesso ao perfil individual da pessoa

O perfil individual de uma Pessoa SHALL ser acessível somente ao líder da squad da ficha (squad principal) dessa pessoa e a owner/admin da organização. O líder de outras squads, membros comuns e a própria pessoa SHALL NOT acessar o perfil — nem visualmente, nem via API (autorização verificada no servidor em todas as operações, com resposta de negação equivalente a 403/inexistente para quem não pode gerir aquela ficha). Perfis de pessoas de outra organização SHALL NOT ser acessíveis.

#### Scenario: Líder da squad da ficha abre o perfil
- **WHEN** o líder da squad à qual pertence a ficha da pessoa abre o perfil a partir do card na Gestão de Times
- **THEN** a tela de perfil exibe os dados cadastrais da ficha e permite gerir suas sessões

#### Scenario: Owner/admin abre qualquer perfil da organização
- **WHEN** um owner/admin da organização abre o perfil de qualquer pessoa com ficha na organização
- **THEN** o acesso é permitido em leitura e escrita nas sessões

#### Scenario: Líder de outra squad não acessa o perfil
- **WHEN** um usuário que lidera outra squad (na qual a pessoa tenha acesso, mas não a ficha) tenta abrir ou chamar a API do perfil da pessoa
- **THEN** o acesso é negado e nenhum dado do perfil é exposto

#### Scenario: A própria pessoa não acessa o próprio perfil
- **WHEN** a pessoa vinculada à ficha tenta abrir seu perfil individual
- **THEN** o acesso é negado; sua participação na ferramenta permanece a de membro da organização/squads

### Requirement: Tela de perfil e navegação por sessões

O perfil SHALL ser uma tela interna do sistema (sem rota de URL própria nesta fase), aberta a partir da Gestão de Times, com cabeçalho no padrão visual do sistema exibindo avatar, nome, `#crachá` (quando houver), badge de status operacional, cargo · senioridade, e-mail, chips de stacks da ficha e identificação da squad da ficha, além de ação de voltar para a Gestão de Times. Abaixo do cabeçalho, SHALL haver navegação por abas em estilo painel — Hard Skills, Soft Skills, Pontos +/−, 1:1s, Eventos, PDI e Visão Geral — cada uma com seu contador de registros. Nesta entrega, as sessões Hard Skills, Soft Skills e Pontos +/− são funcionais; as demais sessões SHALL ser exibidas como indisponíveis ("em breve"), sem permitir leitura/escrita de dados, até suas respectivas entregas.

#### Scenario: Abrir o perfil pelo card da pessoa
- **WHEN** o líder toca/clica em "Visualizar Perfil" no card de uma pessoa com ficha na squad selecionada
- **THEN** a tela de perfil abre com os dados da ficha no cabeçalho e a aba Hard Skills ativa

#### Scenario: Voltar para a Gestão de Times
- **WHEN** o usuário volta a partir do perfil
- **THEN** ele retorna à Gestão de Times com a mesma squad selecionada e os dados recarregados (incluindo stacks/cargo eventualmente alterados na ficha)

#### Scenario: Sessões futuras indisponíveis nesta fase
- **WHEN** o usuário acessa uma aba ainda não entregue (1:1s, Eventos, PDI ou Visão Geral)
- **THEN** ela se apresenta como "em breve", sem dados da pessoa e sem ações de escrita

### Requirement: Hard Skills da pessoa

A sessão Hard Skills SHALL listar as competências técnicas da pessoa como cards com nome e nível — 1 Básico, 2 Intermediário, 3 Avançado — exibindo também o contador na aba. Um modal "Gerenciar" SHALL permitir adicionar competência (nome + nível), editar nome/nível e remover competência existente, com remoção confirmada. Nomes duplicados para a mesma pessoa (ignorando caixa e espaços nas bordas) SHALL ser rejeitados com erro exibido no modal, sem fechar o formulário nem persistir alteração parcial. Nível fora do conjunto {1, 2, 3} SHALL ser rejeitado. As alterações SHALL ser refletidas imediatamente na lista e no contador da aba, sem recarregar a tela inteira.

#### Scenario: Adicionar competência técnica
- **WHEN** o líder adiciona "Kubernetes" com nível 3 para a pessoa
- **THEN** o card aparece na sessão com o chip "3 · Avançado" e o contador da aba aumenta em um

#### Scenario: Editar nível de uma competência
- **WHEN** o líder altera o nível de uma competência existente de 1 para 2 no modal Gerenciar
- **THEN** o card passa a exibir "2 · Intermediário" após salvar

#### Scenario: Remover competência com confirmação
- **WHEN** o líder remove uma competência e confirma
- **THEN** o card desaparece da sessão e o contador diminui em um; cancelar a confirmação mantém o card

#### Scenario: Competência duplicada é rejeitada
- **WHEN** o líder tenta adicionar uma competência cujo nome já existe para a pessoa (ignorando caixa/espaços)
- **THEN** o modal permanece aberto exibindo o erro e nenhum registro duplicado é criado

### Requirement: Dados do perfil pertencem à ficha

Os dados de desenvolvimento da pessoa SHALL pertencer à sua ficha de Pessoa na organização. Ao excluir a ficha, seus registros de perfil SHALL ser removidos em cascata. Mover a ficha para outra squad (operação administrativa existente) SHALL manter os registros do perfil, que passam a ser geridos pelo líder da nova squad da ficha (e owner/admin).

#### Scenario: Excluir a ficha apaga o perfil
- **WHEN** a ficha da pessoa é excluída
- **THEN** suas Hard Skills, Soft Skills e Pontos +/− deixam de existir e nenhuma referência ao perfil permanece

#### Scenario: Mover a ficha troca quem pode gerir o perfil
- **WHEN** a ficha é movida para outra squad da organização
- **THEN** o líder da nova squad da ficha passa a poder abrir e gerir o perfil, e o líder da squad anterior perde o acesso

### Requirement: Soft Skills da pessoa

A sessão Soft Skills SHALL listar as competências comportamentais da pessoa como cards com nome e nível — 1 Básico, 2 Intermediário, 3 Avançado — exibindo também o contador na aba. Um modal "Gerenciar Soft Skills" SHALL permitir adicionar competência (nome + nível), editar nome/nível e remover competência existente, com remoção confirmada. Nomes duplicados entre as Soft Skills da mesma pessoa (ignorando caixa e espaços nas bordas) SHALL ser rejeitados com erro exibido no modal, sem fechar o formulário nem persistir alteração parcial; a duplicidade SHALL ser avaliada dentro do próprio tipo, de modo que o mesmo nome pode existir como Hard Skill e como Soft Skill da mesma pessoa. Nível fora do conjunto {1, 2, 3} SHALL ser rejeitado. As alterações SHALL ser refletidas imediatamente na lista e no contador da aba, sem recarregar a tela inteira, e SHALL NOT alterar as Hard Skills da pessoa. O acesso e a gestão das Soft Skills obedecem à mesma regra de autorização do perfil individual (líder da squad da ficha ou owner/admin).

#### Scenario: Adicionar competência comportamental
- **WHEN** o líder adiciona "Comunicação" com nível 3 como Soft Skill para a pessoa
- **THEN** o card aparece na sessão Soft Skills com o chip "3 · Avançado", o contador da aba aumenta em um e as Hard Skills permanecem inalteradas

#### Scenario: Editar nível de uma competência comportamental
- **WHEN** o líder altera o nível de uma Soft Skill existente de 2 para 3 no modal Gerenciar Soft Skills
- **THEN** o card passa a exibir "3 · Avançado" após salvar

#### Scenario: Remover competência comportamental com confirmação
- **WHEN** o líder remove uma Soft Skill e confirma
- **THEN** o card desaparece da sessão e o contador diminui em um; cancelar a confirmação mantém o card

#### Scenario: Competência comportamental duplicada é rejeitada
- **WHEN** o líder tenta adicionar uma Soft Skill cujo nome já existe entre as Soft Skills da pessoa (ignorando caixa/espaços)
- **THEN** o modal permanece aberto exibindo o erro e nenhum registro duplicado é criado

#### Scenario: Mesmo nome como Hard Skill e Soft Skill
- **WHEN** a pessoa já possui uma Hard Skill "Liderança" e o líder adiciona "liderança" como Soft Skill
- **THEN** o registro é criado na sessão Soft Skills sem erro de duplicidade, e cada sessão mantém seu próprio registro

### Requirement: Pontos +/− da pessoa

A sessão Pontos +/− SHALL apresentar duas listas lado a lado — Pontos Fortes e Áreas de Atenção — com os pontos da pessoa em títulos curtos, exibindo também o contador total de pontos na aba. Um modal "Avaliar Pontos" SHALL permitir adicionar ponto (título + tipo: ponto forte ou área de atenção), editar título e/ou tipo de um ponto existente (permitindo movê-lo entre as listas) e remover ponto existente, com remoção confirmada. Títulos duplicados dentro do mesmo tipo para a mesma pessoa (ignorando caixa e espaços nas bordas) SHALL ser rejeitados com erro exibido no modal, sem fechar o formulário nem persistir alteração parcial; a duplicidade SHALL ser avaliada dentro do próprio tipo, de modo que o mesmo título pode existir como ponto forte e como área de atenção. Título vazio e tipo fora do conjunto {ponto forte, área de atenção} SHALL ser rejeitados. As alterações SHALL ser refletidas imediatamente nas listas e no contador da aba, sem recarregar a tela inteira, e SHALL NOT alterar as Hard/Soft Skills da pessoa. O acesso e a gestão dos pontos obedecem à mesma regra de autorização do perfil individual (líder da squad da ficha ou owner/admin).

#### Scenario: Adicionar um ponto forte
- **WHEN** o líder adiciona "Estudioso" como ponto forte para a pessoa
- **THEN** o título aparece na coluna Pontos Fortes, o contador da aba aumenta em um e as Áreas de Atenção permanecem inalteradas

#### Scenario: Adicionar uma área de atenção
- **WHEN** o líder adiciona "Prolixo" como área de atenção para a pessoa
- **THEN** o título aparece na coluna Áreas de Atenção e o contador da aba aumenta em um

#### Scenario: Editar um ponto movendo-o de coluna
- **WHEN** o líder edita um ponto forte existente e altera seu tipo para área de atenção
- **THEN** o título sai da coluna Pontos Fortes e passa a aparecer em Áreas de Atenção, sem alterar o contador total

#### Scenario: Remover um ponto com confirmação
- **WHEN** o líder remove um ponto e confirma
- **THEN** o título desaparece da sua coluna e o contador da aba diminui em um; cancelar a confirmação mantém o ponto

#### Scenario: Título duplicado no mesmo tipo é rejeitado
- **WHEN** o líder tenta adicionar um ponto forte cujo título já existe entre os pontos fortes da pessoa (ignorando caixa/espaços)
- **THEN** o modal permanece aberto exibindo o erro e nenhum registro duplicado é criado

#### Scenario: Mesmo título como ponto forte e área de atenção
- **WHEN** a pessoa já possui o ponto forte "Intenso" e o líder adiciona "intenso" como área de atenção
- **THEN** o registro é criado na coluna Áreas de Atenção sem erro de duplicidade, e cada coluna mantém seu próprio registro
