## Context

Ver `proposal.md` — Why. O estado atual relevante:

- `src/shared/retroTypes.ts` declara `ThemeId` como união literal de quatro valores.
- `src/shared/retroThemes.ts` contém `RETRO_THEMES: Record<ThemeId, ThemeConfig>` e um array global `STAGES: StageDefinition[]` de seis etapas, com `durationMin` 5/10/10/5/25/5.
- `server/services/roomService.ts` valida o tema com `theme in RETRO_THEMES`, caindo em `'deploy'` quando o valor é desconhecido. Essa validação roda em três pontos (leitura, criação e releitura), sem aviso.
- `BoardStage.tsx` já escolhe entre grade de 4 e de 3 colunas a partir de `theme.columns.length`.
- `ThemeVisuals.tsx` já possui fallback visual quando a imagem falha.
- `vite.config.ts` possui um plugin que copia `src/assets` para `dist/src/assets` em build, porque os caminhos de imagem são root-relative.
- O motor de pacing já produz `AlertLevel` (`none|warning|urgency|finished`), `PacingResult` (`ahead|on_pace|at_risk|behind`) e persiste `timer_alert_level` / `topic_alert_level`.
- Não há teste cobrindo o catálogo de temas.

## Goals / Non-Goals

**Goals**

- Tornar o catálogo de temas extensível sem editar componentes: adicionar um tema deve ser uma alteração de dados.
- Permitir vocabulário por tema em etapas, colunas, alertas e ritmo.
- Falhar em tempo de build quando o catálogo estiver inconsistente, em vez de degradar silenciosamente para `'deploy'` em runtime.
- Manter os quatro temas existentes visualmente idênticos.

**Non-Goals**

- Não alterar o motor de pacing nem os limiares de alerta.
- Não alterar a máquina de estados das etapas (quantidade, ordem, duração).
- Não introduzir temas adicionais além dos dois solicitados.
- Não introduzir carregamento dinâmico de temas a partir do servidor.

## Decisions

### 1. Etapas passam a ser resolvidas por função, não por constante global

`STAGES` continua sendo a fonte global de número, ordem e duração. Cada `ThemeConfig` ganha um campo opcional `stageLabels?: Partial<Record<StageNumber, StageLabelOverride>>`, onde `StageLabelOverride` contém `shortTitle?`, `title?` e `facilitationTip?`.

Uma função pura `resolveStages(themeId): ResolvedStage[]` mescla `STAGES` com o override do tema, retornando sempre seis etapas com todos os campos preenchidos.

**Por que não colocar `stages` completo em cada tema:** duplicaria as durações em seis lugares, criando seis oportunidades de divergência. A duração é comportamento de fluxo (coberto por `retrospective-workflow`), não de tema.

**Por que não usar `Object.assign` direto no componente:** a resolução precisa ser testável sem React e reutilizada por `StageStepper`, `HeaderBar` e `ActionStage`.

**Alternativa descartada:** guardar o tema no servidor e enviar os rótulos já resolvidos no snapshot. Descartada porque aumentaria o payload de cada snapshot e faria o servidor depender de dados de apresentação.

### 2. Vocabulário de alerta e ritmo é um mapa opcional, não uma nova máquina de estados

`ThemeConfig` ganha `alertVocabulary?: Partial<Record<AlertLevel, AlertCopy>>` e `pacingVocabulary?: Partial<Record<SessionPacing, string>>`, ambos com fallback para o texto atual.

**Por que não criar um segundo sistema de alertas:** o motor já persiste o nível e já é idempotente. Duplicar essa lógica quebraria a garantia de que um alerta é emitido uma única vez por transição.

**Por que `Partial`:** permite que um tema sobrescreva apenas o nível que tem graça (por exemplo, Cidade Livre renomeando `urgency` para "Nível de Procura 3") e herde o resto.

### 3. Identificadores dos dois temas novos

`ThemeId` passa a incluir `'cidade-livre'` e `'reino-cogumelo'`. São kebab-case, sem acento, alinhados aos nomes já usados no material de referência.

**Por que não reutilizar `'rpg'` para o Reino Cogumelo:** `rpg` já existe com vocabulário de dungeon e boss próprio. Sobrescrever quebraria salas existentes.

### 4. Colunas: quatro por tema, identificadores novos

Cidade Livre e Reino Cogumelo usam quatro colunas, aproveitando a grade de quatro colunas já existente em `BoardStage.tsx`.

Os identificadores de coluna dos temas novos **não podem colidir semanticamente** com os existentes (`build`, `bugs`, `debt`, `refactor`, etc.), porque cards antigos de uma sala migrada não devem aparecer na coluna errada. Como o tema é escolhido na criação da sala e não muda depois, a colisão não ocorre em prática; ainda assim, o teste de contrato verifica unicidade dentro de cada tema.

### 5. Teste de contrato em vez de validação em runtime

Um novo arquivo `src/shared/retroThemes.test.ts` verifica:

- toda chave de `RETRO_THEMES` pertence a `ThemeId` e vice-versa;
- cada configuração tem `id` igual à sua chave;
- cada tema tem 3 ou 4 colunas, com identificadores únicos e não vazios;
- `resolveStages` retorna exatamente seis etapas para todo tema, com `durationMin` idêntico ao global;
- todo `ThemeId` tem `bannerImage` não vazio e `bannerAlt` não vazio.

**Por que não validar em runtime:** o custo cairia em toda requisição, e o erro seria detectado pelo usuário final em vez do build. O teste roda em `npm test`, que já está no fluxo do projeto.

**Limitação assumida:** o teste não valida a existência física do arquivo de imagem, porque o caminho é root-relative e resolvido pelo Vite em build. A verificação de existência fica no script de importação de material externo.

### 6. Pipeline de importação com baseline de checksums

Antes de qualquer importação, é gerado `.theme-baseline.sha256` com o hash de todos os arquivos de tema e imagens. O script de importação classifica cada arquivo recebido em `novo`, `idêntico` ou `conflitante`, e só escreve nos casos `novo` e, com aprovação, `conflitante`.

**Por que não usar git:** o projeto não está sob controle de versão. Sem baseline, uma sobrescrita por nome igual seria irreversível.

**Por que checksums e não comparação de data:** datas de cópia não são confiáveis ao mover arquivos entre sistemas; o hash é determinístico.

## Risks / Trade-offs

- **Degradação silenciosa para `'deploy'` continua existindo em runtime.** O teste de contrato cobre apenas o código compilado; um valor inválido vindo do banco (por exemplo, sala criada por versão futura) ainda cai no padrão. → Mitigação: manter o fallback (é o comportamento correto para resiliência) e cobri-lo com um cenário de spec explícito.
- **Renomear etapas pode confundir quem já conhece o fluxo.** → Mitigação: o override é por etapa e sempre opcional; as durações e a ordem permanecem visíveis no stepper.
- **Vocabulário temático pode dessincronizar do texto padrão** se o texto padrão mudar e o tema não. → Mitigação: `Partial` faz o tema herdar o padrão; só o que tem graça é sobrescrito.
- **Imagens externas podem vir em proporção errada.** → Mitigação: o script de importação valida formato, proporção 16:9 e faixa de tamanho, reportando em vez de promover.
- **Seis temas em uma grade de dois cards por linha** aumenta a altura do seletor. → Mitigação: aceitável; a grade já é responsiva e o seletor está em um formulário rolável.

## Migration Plan

1. Estender `ThemeId` e o contrato de `ThemeConfig` com campos opcionais — sem quebrar os quatro temas existentes.
2. Adicionar `resolveStages` e o teste de contrato; rodar `npm test` para provar que os quatro temas atuais continuam íntegros.
3. Adicionar as duas entradas em `RETRO_THEMES` com paleta e textos, usando o fallback de imagem até a arte ser promovida.
4. Trocar os consumidores de `STAGES` por `resolveStages(themeId)`.
5. Aplicar o vocabulário de alerta e ritmo nos componentes que já recebem `timerAlertLevel` / `PacingResult`.
6. Promover as imagens via pipeline de importação e apontar `bannerImage`.

**Rollback:** cada passo é aditivo. Reverter consiste em remover as duas entradas de `RETRO_THEMES` e os dois valores de `ThemeId`; os quatro temas originais nunca são tocados. Salas que já referenciem os temas novos caem no fallback `'deploy'`, que é o comportamento atual para qualquer valor desconhecido.

## Open Questions

Nenhuma pendente que altere specs, abordagem ou tarefas. Detalhes de copy final de cada tema (nomes de coluna, textos de boss, piadas internas) entram como dados no passo 3 e podem ser ajustados sem tocar em arquitetura.