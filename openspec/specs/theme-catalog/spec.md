# theme-catalog Specification

## Purpose

Define o catálogo de temas de retrospectiva: quais temas existem, qual contrato de configuração cada tema cumpre, como um tema substitui rótulos de etapa e de coluna, e como estados de alerta e de ritmo já existentes são apresentados com o vocabulário de cada tema sem duplicar o motor que os calcula.

## Requirements

### Requirement: Catálogo de temas é enumerável e íntegro

O sistema SHALL expor um catálogo de temas em que cada identificador de tema publicado possui exatamente uma configuração correspondente, e cada configuração declara o mesmo identificador sob o qual está registrada.

#### Scenario: Catálogo e configurações estão em correspondência biunívoca
- **WHEN** a lista de identificadores de tema é comparada com as chaves do catálogo de configurações
- **THEN** todo identificador possui uma configuração
- **AND** toda configuração declara um identificador presente na lista
- **AND** não há identificador nem configuração órfãos

#### Scenario: Identificador desconhecido não é aceito pelo catálogo
- **WHEN** um identificador de tema fora da lista publicada é consultado no catálogo
- **THEN** a consulta falha explicitamente em vez de retornar uma configuração substituta

#### Scenario: Sala com tema legado ou desconhecido é recuperável
- **WHEN** uma sala persistida referencia um tema que não existe mais no catálogo
- **THEN** a sala é apresentada com o tema padrão
- **AND** a sala permanece acessível e jogável
- **AND** nenhuma escrita de migração é exigida para abrir a sala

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

### Requirement: Tema pode substituir rótulos de etapa

O sistema SHALL permitir que um tema substitua os rótulos exibidos de cada etapa da cerimônia — título curto, título completo e dica de facilitação — mantendo inalterada a quantidade de etapas, sua ordem e suas durações.

#### Scenario: Tema sem override usa os rótulos globais
- **WHEN** um tema não define rótulo para uma etapa
- **THEN** os rótulos globais daquela etapa são exibidos
- **AND** a etapa mantém sua duração global

#### Scenario: Tema com override exibe seu vocabulário
- **WHEN** um tema define rótulo para uma etapa
- **THEN** o título curto, o título completo e a dica de facilitação daquele tema são exibidos no lugar dos globais
- **AND** o número, a ordem e a duração da etapa permanecem os globais

#### Scenario: Override de etapa não altera o fluxo da cerimônia
- **WHEN** uma sala avança de etapa sob um tema com overrides
- **THEN** a transição de etapa ocorre nas mesmas condições de um tema sem overrides
- **AND** o servidor não é informado de qual tema está ativo para decidir a transição

#### Scenario: Override de etapa é parcial e independente por etapa
- **WHEN** um tema define override para apenas algumas etapas
- **THEN** as etapas com override exibem o vocabulário do tema
- **AND** as demais etapas exibem os rótulos globais

### Requirement: Níveis de alerta são apresentados com vocabulário do tema

O sistema SHALL traduzir os níveis de alerta de tempo já calculados pelo motor de facilitação para um rótulo e uma descrição próprios de cada tema, sem recalcular nem redefinir os limiares de alerta.

#### Scenario: Tema mapeia níveis de alerta para sua linguagem
- **WHEN** um nível de alerta é emitido para um temporizador
- **THEN** o tema ativo fornece o rótulo e a descrição correspondentes àquele nível
- **AND** o nível permanece o mesmo valor produzido pelo motor de facilitação

#### Scenario: Tema sem vocabulário de alerta usa o texto padrão
- **WHEN** o tema ativo não define vocabulário para um nível de alerta
- **THEN** o texto padrão daquele nível é exibido
- **AND** o comportamento de som, notificação e destaque visual permanece inalterado

#### Scenario: Vocabulário temático não altera limiares
- **WHEN** um tema define vocabulário para os níveis de alerta
- **THEN** os segundos que definem cada nível continuam sendo os configurados para a sala
- **AND** a mudança de tema não dispara nem suprime nenhum alerta

### Requirement: Estado de ritmo é apresentado com vocabulário do tema

O sistema SHALL apresentar o estado de ritmo da sessão com rótulo próprio de cada tema, preservando o estado calculado e o desvio em segundos reportados pelo motor de facilitação.

#### Scenario: Tema rotula o estado de ritmo
- **WHEN** o indicador de ritmo é exibido sob um tema que define vocabulário de ritmo
- **THEN** o rótulo do tema é exibido para o estado de ritmo corrente
- **AND** o desvio em segundos continua sendo o valor calculado pelo motor

#### Scenario: Ações de recuperação mantêm seus efeitos originais
- **WHEN** o facilitador aciona uma ação de recuperação sob qualquer tema
- **THEN** a ação altera o tempo exatamente como faria sob qualquer outro tema
- **AND** apenas o texto apresentado muda conforme o tema

### Requirement: Importação de material externo é auditável e não destrutiva

O sistema de trabalho SHALL permitir incorporar definições de tema e arte vindas de um protótipo externo por meio de uma área de entrada dedicada, comparando cada arquivo recebido com o estado atual antes de qualquer substituição.

#### Scenario: Arquivo recebido idêntico ao existente é descartado
- **WHEN** um arquivo de entrada possui conteúdo binariamente idêntico ao arquivo de destino
- **THEN** nenhuma escrita ocorre no destino
- **AND** o arquivo é reportado como idêntico

#### Scenario: Arquivo recebido com mesmo nome e conteúdo diferente exige aprovação
- **WHEN** um arquivo de entrada possui o mesmo caminho de um arquivo existente e conteúdo diferente
- **THEN** as diferenças são apresentadas antes de qualquer escrita
- **AND** o arquivo de destino não é modificado sem aprovação explícita

#### Scenario: Arquivo novo é promovido sem afetar existentes
- **WHEN** um arquivo de entrada não corresponde a nenhum arquivo existente
- **THEN** ele é promovido para o destino pretendido
- **AND** nenhum arquivo preexistente é alterado por essa promoção

#### Scenario: Promoção de arte preserva o formato esperado pela interface
- **WHEN** uma imagem de banner é promovida
- **THEN** ela é verificada quanto a formato, proporção e faixa de tamanho esperados
- **AND** uma imagem fora do esperado é reportada em vez de promovida silenciosamente