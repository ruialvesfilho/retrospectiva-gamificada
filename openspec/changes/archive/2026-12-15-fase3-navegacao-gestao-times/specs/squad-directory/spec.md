## ADDED Requirements

### Requirement: Exclusão da ficha de Pessoa da squad
Um administrador da squad (owner/admin da organização ou líder dela) SHALL poder excluir a ficha de Pessoa de um integrante da sua squad. A exclusão SHALL ser restrita à ficha da organização e da squad informadas (identificadores de outra organização ou squad respondem como não encontrado), SHALL NOT remover a conta de login, a membership da organização nem os acessos da conta a outras squads, e o histórico de retrospectivas permanece preservado.

#### Scenario: Líder exclui a ficha de um integrante da própria squad
- **WHEN** o líder exclui a ficha de uma Pessoa da squad que lidera
- **THEN** a ficha deixa de existir e de aparecer nas listagens, mantendo-se a conta e seus acessos

#### Scenario: Líder de outra squad não exclui a ficha
- **WHEN** um líder tenta excluir uma ficha de Pessoa de uma squad que não lidera (e não é owner/admin da organização)
- **THEN** a operação é rejeitada por autorização

#### Scenario: Ficha de outra organização não é alcançável
- **WHEN** uma requisição referencia uma ficha existente apenas em outra organização
- **THEN** a resposta é "não encontrada", sem revelar o registro alheio

### Requirement: Ficha vinculada localizada em qualquer squad da organização
Para exibição de integrantes, os dados da ficha de Pessoa vinculada a uma conta SHALL ser localizáveis a partir do vínculo com a conta em qualquer squad da mesma organização — uma pessoa pode ser líder de várias squads e a conta de owner simultaneamente, mantendo uma única ficha (em sua squad principal). A listagem de membros de uma squad SHALL incluir cargo e senioridade da ficha vinculada quando ela existir, em qualquer que seja a squad da ficha.

#### Scenario: Cargo visível na squad liderada secundária
- **WHEN** um líder tem ficha cadastrada na squad A e acessa a squad B, que também lidera
- **THEN** a listagem de membros de B inclui o cargo e a senioridade da ficha de A para aquele usuário

#### Scenario: Conta sem ficha em squad alguma
- **WHEN** uma conta membro de uma squad não tem ficha de Pessoa em nenhuma squad da organização
- **THEN** cargo e senioridade vêm nulos na listagem dessa squad
