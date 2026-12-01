## 1. Auditoria e preparação

- [x] 1.1 Auditar os testes existentes (`src/shared/retroThemes.test.ts`, `src/shared/retroLogic.test.ts`, `src/shared/retroFlow.test.ts`, `server/auth.test.ts`) procurando asserções que dependam de textos de interface; listar as que precisarão de ajuste e verificar que nenhuma depende de lógica de negócio
- [x] 1.2 Registrar a linha de base: executar `npm run lint`, `npm test` e `npm run build` e confirmar que os três passam antes de qualquer edição, para isolar eventuais regressões

## 2. Tela de login (`src/components/AuthScreen.tsx`)

- [x] 2.1 Substituir a faixa de destaque `Acesso corporativo verificado · SQLite WAL + WebSockets` por texto de confiança sem termos de infraestrutura; verificar com busca por `SQLite|WAL|WebSocket` no arquivo que não resta ocorrência visível
- [x] 2.2 Reescrever o título principal e o parágrafo de proposta de valor para comunicar o resultado da retrospectiva; verificar que o parágrafo não contém `drag-and-drop`, `criptografada` nem `Markdown`
- [x] 2.3 Reescrever os três destaques (`6 etapas sincronizadas · 6 temas dev-friendly · Exportação Markdown`) em linguagem de produto; verificar que `dev-friendly` não aparece mais no arquivo
- [x] 2.4 Renomear os rótulos do formulário: título da seção, subtítulo do domínio, rótulo de perfis de demonstração, rótulo de e-mail, rótulo de nome, rótulo de avatar e texto do botão de envio; verificar que `JWT` não aparece mais no arquivo
- [x] 2.5 Condicionar as mensagens de diagnóstico técnico (comandos `npm run dev`/`npm start`, `DEV_MOCK_AUTH`, `GOOGLE_CLIENT_ID`, caminho `/api/auth/config`) à flag `config.devMockAuth`; verificar que, com `devMockAuth === false`, nenhuma dessas strings é renderizada
- [x] 2.6 Reescrever as mensagens de erro de autenticação em linguagem acionável para o caso de produção; verificar que o caminho de erro sem diagnóstico técnico exibe orientação de nova tentativa

## 3. Tela de salas (`src/components/RoomBrowser.tsx`)

- [x] 3.1 Renomear o título e o subtítulo da coluna de criação (`Nova Sala de Retrospectiva`, `Escolha o tema da missão e vincule a sprint anterior para ativar o Combo de XP.`) para vocabulário de retrospectiva; verificar que `Combo de XP` não aparece mais nesse bloco
- [x] 3.2 Renomear os rótulos do formulário de criação: nome, tema, vínculo com sessão anterior, limite de votos e texto do botão de envio; verificar com inspeção visual do formulário que todos os rótulos nomeiam o que o usuário cria ou escolhe
- [x] 3.3 Substituir o título `Salas Ativas & Histórico no SQLite` e seu subtítulo; verificar que `SQLite` não aparece mais no arquivo
- [x] 3.4 Reescrever as mensagens de validação, falha de criação, falha de conexão e confirmação de exclusão em linguagem acionável; verificar que nenhuma menciona `servidor` ou comandos técnicos
- [x] 3.5 Traduzir os rótulos de métrica dos cartões de sala conforme D3 (`Boss 76/100 HP`, `Boss derrotado`, `1.0x XP`, `Ações n/m`); verificar que cada métrica exibe leitura legível com o mesmo valor numérico
- [x] 3.6 Ajustar os rótulos dos botões de ação dos cartões (`Ver Resumo`/`Entrar na Sala`) para consistência de capitalização; verificar que ambos usam o mesmo padrão

## 4. Coerência pós-login

- [x] 4.1 Em `src/components/HeaderBar.tsx`, substituir `WS Sincronizado` por rótulo de estado legível; verificar que a sigla do protocolo não aparece mais no arquivo
- [x] 4.2 Em `src/components/SummaryStage.tsx`, reescrever o título da área de exportação, seu subtítulo, o rótulo do botão de cópia e o rodapé de persistência; verificar que `SQLite`, `Dev-Ready` e `data/retrospective.db` não aparecem mais no arquivo
- [x] 4.3 Em `src/shared/retroThemes.ts`, reescrever apenas os `facilitationTip` de `STAGES` que citam `criptografados no servidor` e `clusters`; verificar com `git diff` que nenhum campo de identidade de tema (`name`, `tagline`, `emoji`, `bossName`, `bossSubtitle`, `bannerAlt`, `columns`, `hookTitle`, `hookDescription`, `stageOverrides`) foi alterado

## 5. Verificação final

- [x] 5.1 Executar `npm run lint`, `npm test` e `npm run build` e confirmar que os três passam; comparar com a linha de base de 1.2 para garantir que nenhum teste regrediu
- [x] 5.2 Varrer a interface com busca textual por `SQLite|WAL|JWT|WebSocket|WS |dev-friendly|drag-and-drop|Dev-Ready|npm run|DEV_MOCK_AUTH|data/retrospective.db` em `src/components/` e confirmar que as ocorrências restantes estão apenas em código condicionado ao ambiente de demonstração
- [x] 5.3 Validar visualmente a tela de login em viewport 1440px e 420px, nos temas claro e escuro, confirmando que os textos novos cabem no layout sem estouro ou truncamento
- [x] 5.4 Validar visualmente a tela de salas em viewport 1440px e 420px, confirmando que os rótulos de métrica traduzidos permanecem legíveis nos cartões
- [x] 5.5 Confirmar que o seletor de temas exibe nome, antagonista e descrição de mecânica inalterados para os seis temas, comparando com a versão anterior