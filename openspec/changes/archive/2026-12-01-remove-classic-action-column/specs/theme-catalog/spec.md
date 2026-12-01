## MODIFIED Requirements

### Requirement: Todo tema define identidade visual e textual completa

Cada configuração de tema SHALL declarar, no mínimo: nome, frase de efeito, emoji, nome e subtítulo do antagonista, arte de banner com texto alternativo, paleta de destaque e entre duas e quatro colunas de board com identificador estável.

#### Scenario: Tema é renderizado no seletor de salas
- **WHEN** o seletor de temas é exibido
- **THEN** cada tema do catálogo aparece como um cartão selecionável
- **AND** o cartão mostra a arte de banner, o nome, o antagonista e a contagem de colunas do tema

#### Scenario: Arte de banner indisponível não quebra a interface
- **WHEN** a imagem de banner de um tema não pode ser carregada
- **THEN** a interface apresenta um substituto visual derivado da paleta do tema
- **AND** o nome e o antagonista do tema continuam legíveis

#### Scenario: Contagem de colunas determina o layout do board
- **WHEN** o board é renderizado para um tema de quatro colunas
- **THEN** as quatro colunas são dispostas em uma grade de quatro colunas em telas largas
- **AND** um tema de três colunas é disposto em uma grade de três colunas
- **AND** um tema de duas colunas é disposto em uma grade de duas colunas centralizada, ocupando a largura disponível sem deixar uma célula vazia

#### Scenario: Identificadores de coluna são estáveis por tema
- **WHEN** cards existentes são renderizados em um tema
- **THEN** cada card é associado à coluna cujo identificador coincide com o identificador persistido
- **AND** cards cujo identificador de coluna não existe no tema são apresentados sem quebrar a renderização