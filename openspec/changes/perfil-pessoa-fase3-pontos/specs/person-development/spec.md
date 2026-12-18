## MODIFIED Requirements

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

### Requirement: Dados do perfil pertencem à ficha

Os dados de desenvolvimento da pessoa SHALL pertencer à sua ficha de Pessoa na organização. Ao excluir a ficha, seus registros de perfil SHALL ser removidos em cascata. Mover a ficha para outra squad (operação administrativa existente) SHALL manter os registros do perfil, que passam a ser geridos pelo líder da nova squad da ficha (e owner/admin).

#### Scenario: Excluir a ficha apaga o perfil
- **WHEN** a ficha da pessoa é excluída
- **THEN** suas Hard Skills, Soft Skills e Pontos +/− deixam de existir e nenhuma referência ao perfil permanece

#### Scenario: Mover a ficha troca quem pode gerir o perfil
- **WHEN** a ficha é movida para outra squad da organização
- **THEN** o líder da nova squad da ficha passa a poder abrir e gerir o perfil, e o líder da squad anterior perde o acesso

## ADDED Requirements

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
