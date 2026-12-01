## Why

A interface do produto expõe jargão de infraestrutura ao usuário final: a primeira linha da tela de login anuncia "SQLite WAL + WebSockets", a seção principal de salas se chama "Salas Ativas & Histórico no SQLite" e o formulário de acesso promete uma "sessão JWT". Isso comunica a stack técnica em vez do valor entregue, fazendo o produto parecer um protótipo de engenharia e não uma ferramenta pronta para o mercado.

O problema não é o sotaque dev — os temas, avatares e badges são o diferencial do produto e permanecem intactos. O problema é a **infraestrutura vazando para a interface**, somada a mensagens de erro que descrevem o que quebrou em vez de orientar o que fazer.

## What Changes

**Escopo primário — telas de apresentação (login e criação de sala):**

- Remover todo vocabulário de infraestrutura da UI: `SQLite`, `WAL`, `JWT`, `WebSocket`/`WS`, `API`, `npm run dev`, `DEV_MOCK_AUTH`, `GOOGLE_CLIENT_ID`.
- Reescrever a proposta de valor do login para comunicar o resultado (retrospectiva que termina em plano de ação) em vez da mecânica.
- Renomear rótulos técnicos por linguagem de produto: "Nome da Sprint / Sala" → "Nome da retrospectiva", "Tema da Missão" → "Estilo visual", "Salas Ativas & Histórico no SQLite" → "Suas retrospectivas".
- Substituir instruções de interface por benefícios: "agrupamento colaborativo via drag-and-drop" → descrição do efeito para o time.
- Trocar mensagens de erro técnicas por orientação acionável ao usuário.
- Isolar mensagens de diagnóstico de operação (npm, variáveis de ambiente) para que apareçam apenas quando a autenticação de demonstração estiver ativa, nunca em produção.

**Metáfora de jogo — traduzir, não remover:**

- Manter `Boss`, `XP`, `Missão` como identidade visual do produto.
- Onde a metáfora bloqueia compreensão, adicionar tradução legível preservando o número: `Boss 76/100 HP` → `Engajamento do time 76%`.

**Escopo secundário — coerência pós-login (mesma leva de redação):**

- `WS Sincronizado` → `Sincronizado`.
- "Dados persistidos localmente em SQLite 3 (data/retrospective.db)" → "Relatório salvo automaticamente".
- "Exportação Dev-Ready" / "Copiar Markdown" → "Relatório para compartilhar" / "Copiar relatório".
- Dicas de facilitação que citam "criptografados no servidor" e "clusters" → linguagem de comportamento observável.

**Fora de escopo (não muda):**

- Nenhum texto de tema: `name`, `tagline`, `emoji`, `bossName`, `bossSubtitle`, `bannerAlt`, `columns[].title`, `columns[].subtitle`, `hookTitle`, `hookDescription`, `stageOverrides`.
- Nomes dos avatares (`Terminal Root`, `Kernel Core`, etc.).
- Contratos de API, esquema de dados, lógica de negócio, layout e estilos.
- Rótulos de etapas em si (`Check-in`, `Escrita`, `Agrupar`, `Votação`, `Ações`, `Resumo`).

## Capabilities

### New Capabilities

- `product-communication`: Define como a interface se comunica com o usuário final — proíbe exposição de vocabulário de infraestrutura, exige linguagem orientada a benefício nas telas de apresentação, exige mensagens de erro acionáveis e estabelece a regra de tradução (não remoção) da metáfora de jogo.

### Modified Capabilities

<!-- Nenhuma. As capabilities existentes (facilitation-pacing, retrospective-workflow, theme-catalog) descrevem comportamento do sistema, não redação de interface. Os textos de tema permanecem inalterados por decisão explícita. -->

## Impact

**Arquivos afetados (apenas strings de interface):**

| Arquivo | Natureza da mudança |
|---|---|
| `src/components/AuthScreen.tsx` | Proposta de valor, rótulos de formulário, mensagens de erro condicionais ao ambiente |
| `src/components/RoomBrowser.tsx` | Título de seção, rótulos do formulário, erros, rótulos de cartão |
| `src/components/HeaderBar.tsx` | Indicador de conexão |
| `src/components/SummaryStage.tsx` | Títulos de exportação e rodapé de persistência |
| `src/shared/retroThemes.ts` | Apenas `STAGES[].facilitationTip` (dicas de facilitação). Nenhum campo de identidade de tema |

**Não afetado:** `server/`, esquema SQLite, contratos de API, WebSocket, lógica de votação, cálculo de XP, layout, Tailwind, testes de lógica.

**Risco:** baixo. Mudanças são textuais e não alteram comportamento. O único ponto de atenção é a separação das mensagens de diagnóstico por ambiente, que reutiliza a flag `devMockAuth` já existente em `/api/auth/config`.