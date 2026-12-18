## MODIFIED Requirements

### Requirement: Tela de perfil e navegação por sessões

O perfil SHALL ser uma tela interna do sistema (sem rota de URL própria nesta fase), aberta a partir da Gestão de Times, com cabeçalho no padrão visual do sistema exibindo avatar, nome, `#crachá` (quando houver), badge de status operacional, cargo · senioridade, e-mail, chips de stacks da ficha e identificação da squad da ficha, além de ação de voltar para a Gestão de Times. Abaixo do cabeçalho, SHALL haver navegação por abas em estilo painel — Hard Skills, Soft Skills, Pontos +/−, 1:1s, Eventos, PDI e Visão Geral — cada uma com seu contador de registros. Nesta entrega, as sessões Hard Skills e Soft Skills são funcionais; as demais sessões SHALL ser exibidas como indisponíveis ("em breve"), sem permitir leitura/escrita de dados, até suas respectivas entregas.

#### Scenario: Abrir o perfil pelo card da pessoa
- **WHEN** o líder toca/clica em "Visualizar Perfil" no card de uma pessoa com ficha na squad selecionada
- **THEN** a tela de perfil abre com os dados da ficha no cabeçalho e a aba Hard Skills ativa

#### Scenario: Voltar para a Gestão de Times
- **WHEN** o usuário volta a partir do perfil
- **THEN** ele retorna à Gestão de Times com a mesma squad selecionada e os dados recarregados (incluindo stacks/cargo eventualmente alterados na ficha)

#### Scenario: Sessões futuras indisponíveis nesta fase
- **WHEN** o usuário acessa uma aba ainda não entregue (Pontos +/−, 1:1s, Eventos, PDI ou Visão Geral)
- **THEN** ela se apresenta como "em breve", sem dados da pessoa e sem ações de escrita

## ADDED Requirements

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
