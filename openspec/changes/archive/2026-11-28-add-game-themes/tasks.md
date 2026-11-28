## 1. Contrato e tipos de tema

- [x] 1.1 Estender `ThemeId` em `src/shared/retroTypes.ts` com `'cidade_livre'` e `'reino_cogumelo'` (snake_case, alinhado às imagens e aos testes de referência); verificar com `npm run lint`.
- [x] 1.2 Adicionar a `ThemeConfig` em `src/shared/retroThemes.ts` os campos opcionais `headingClass`, `hookTitle`, `hookDescription` e `stageOverrides`; verificar com `npm run lint` que os quatro temas existentes continuam válidos sem alteração.
- [x] 1.3 Declarar os tipos de métrica do hook (`CidadeLivreHookMetrics`, `ReinoCogumeloHookMetrics`, `ThemeHookMetrics`) em `src/shared/retroTypes.ts`; verificar com `npm run lint`.

## 2. Dados dos temas

- [x] 2.1 Adicionar a entrada `cidade_livre` em `RETRO_THEMES` com identidade completa, paleta, `headingClass`, `hookTitle`, `hookDescription`, `stageOverrides` das 6 etapas e 4 colunas; verificar que `Object.keys(RETRO_THEMES).length === 6`.
- [x] 2.2 Adicionar a entrada `reino_cogumelo` em `RETRO_THEMES` com identidade completa, paleta, `hookTitle`, `hookDescription`, `stageOverrides` das 6 etapas e 4 colunas; verificar que `Object.keys(RETRO_THEMES).length === 6`.
- [x] 2.3 Confirmar que os quatro temas pré-existentes permanecem com os mesmos valores de configuração; verificar por inspeção de `RETRO_THEMES` e `npm run lint`.

## 3. Lógica pura de tema

- [x] 3.1 Implementar `getThemeStageDefinition(themeId, stageNumber)` em `src/shared/retroLogic.ts` mesclando `STAGES` com `stageOverrides`, retornando sempre 6 etapas com `durationMin` global; verificar por teste unitário.
- [x] 3.2 Implementar `computeThemeHookMetrics({ themeId, cards, actions, kudos })` em `src/shared/retroLogic.ts` com as fórmulas de Nível de Procura e Vidas/1-Up; verificar por teste unitário os limites 0..5 estrelas e 0 vidas.
- [x] 3.3 Garantir que `computeThemeHookMetrics` retorna `null` para temas sem hook; verificar por teste unitário com `deploy` e `classic`.

## 4. Componente visual do hook

- [x] 4.1 Implementar `ThemeHookGraphic` em `src/components/ThemeVisuals.tsx` (estrelas SVG + barra de calor para Cidade Livre; cogumelo, moeda e corações para Reino Cogumelo), com `data-testid` por tema; verificar renderização nos 6 temas.
- [x] 4.2 Integrar `ThemeHookGraphic` em `MissionArenaBanner` sem remover as props existentes (`cardsCount`, `clustersCount`, `actionsCount`, `kudosCount`); verificar com `npm run lint`.
- [x] 4.3 Integrar `ThemeHookGraphic` em `SummaryAnalytics` exibindo o veredito do hook; verificar com `npm run lint`.

## 5. Fiação por etapa

- [x] 5.1 Trocar `StageStepper.tsx` para usar `getThemeStageDefinition`; verificar no navegador que os 4 temas antigos mantêm os rótulos globais.
- [x] 5.2 Aplicar `theme.headingClass` no título da sala em `HeaderBar.tsx` preservando `PacingIndicator`, `RecoveryOptions`, `TimerAlertBanner` e `useCountdownTimer`; verificar no navegador que alertas e ritmo continuam funcionando.
- [x] 5.3 Aplicar `theme.headingClass` nos títulos de coluna de `BoardStage.tsx`; verificar no navegador.
- [x] 5.4 Adicionar `ThemeHookGraphic` em `LobbyStage.tsx`, `BoardStage.tsx`, `VotingStage.tsx` e `ActionStage.tsx` sem remover `TimerAlertBanner`, `topicAlertLevel` ou a votação por cluster; verificar com `npm run lint` e no navegador.
- [x] 5.5 Propagar `cards`, `actions` e `kudos` em `App.tsx` até os componentes que exibem o hook, preservando `AlertConfigPanel`, `notificationsEnabled`, `onTimerAlert` e `onStageBudgetAlert`; verificar com `npm run lint`.
- [x] 5.6 Ajustar `RoomBrowser.tsx` para exibir 6 temas com `hookTitle`/`hookDescription` e `headingClass`; verificar no navegador que os 6 cards aparecem e são selecionáveis.
- [x] 5.7 Atualizar `AuthScreen.tsx` de "4 temas" para "6 temas"; verificar no navegador.

## 6. Tipografia

- [x] 6.1 Adicionar `Barlow Condensed` ao `index.html`; verificar que a fonte carrega no navegador.
- [x] 6.2 Adicionar `--font-condensed` e `.font-condensed` em `src/index.css` preservando os keyframes de alerta existentes; verificar que `.animate-alert-warning` e `.animate-alert-urgency` continuam definidos.

## 7. Arte dos banners

- [x] 7.1 Promover as duas imagens de `tmp_new_themes/code/novos_temas/src/assets/images/` para `src/assets/images/` mantendo os nomes `theme_cidade_livre_1795895725134.jpg` e `theme_reino_cogumelo_1795895725510.jpg`; verificar que os 4 JPGs originais mantêm o hash.
- [x] 7.2 Verificar que ambas as imagens são 1376×768 e que `bannerImage` aponta para os caminhos corretos; verificar no navegador que carregam sem acionar o fallback.

## 8. Testes e validação final

- [x] 8.1 Criar `src/shared/retroThemes.test.ts` com o contrato do catálogo: correspondência biunívoca `ThemeId` ↔ `RETRO_THEMES`, `id` igual à chave, 3–4 colunas com IDs únicos, `bannerImage`/`bannerAlt` não vazios; verificar com `npm test`.
- [x] 8.2 Adicionar testes de `getThemeStageDefinition` e `computeThemeHookMetrics` ao `retroLogic.test.ts`; verificar com `npm test`.
- [x] 8.3 Rodar `npm test` e confirmar que os 32 testes anteriores continuam passando somados aos novos.
- [x] 8.4 Rodar `npm run lint` e confirmar zero erros de tipo.
- [x] 8.5 Rodar `npm run build` e confirmar build limpo com os novos assets em `dist/src/assets/images/`.
- [x] 8.6 Validar no navegador: criar sala com cada tema novo, percorrer as 6 etapas, confirmar rótulos temáticos, colunas, banner, hook e que o motor de alertas/pacing continua operando; registrar em `tasks.md`.

  **Registro da validação (navegador, 2026-11-28):**
  - **Cidade Livre** — Etapas: `Esconderijo → Reconhecimento → Montagem do Grupo → Escolha do Alvo → O Assalto → Fuga Limpa`. Boss "Chefe da Máfia do Escopo". Colunas: 🏁 Missões Concluídas · 🚨 Batidas e Fugas · 🕶️ Informantes · 💼 Próximo Assalto. Hook reativo confirmado: 0 bloqueios → `0⭐ / 5⭐ — Saímos limpos!` (0%); ao criar card em Batidas e Fugas → `1⭐ / 5⭐` (20%, 1 estrela SVG acesa). Hook presente no Lobby, Board, Voting e Summary.
  - **Reino Cogumelo** — Etapas: `Mundo 1-1 → Fase de Coleta → Blocos "?" → Batalha contra o Chefe → Castelo → Bandeira Final`. Boss "Bowser do Retrabalho". Colunas: 🪙 Moedas Coletadas · 🐢 Casco de Tartaruga · 🍄 Cogumelos 1-Up · 🟢 Cano para o Próximo Mundo. Fórmula confirmada: 3 vidas iniciais; +1 Kudos → `4 vidas — Combo alegre com +1 Cogumelo 1-Up via Kudos!`; +1 card em Casco de Tartaruga → `3 vidas`.
  - **Tipografia** — `font-condensed` resolvido para `"Barlow Condensed"` no título da sala e no hook de Cidade Livre; Reino Cogumelo mantém a fonte padrão (sem `headingClass`).
  - **Motor de alertas/pacing** — `PacingIndicator` ("Adiantada +4min 57s"), `TimerAlertBanner`, `AlertConfigPanel` ("Alertas de tempo", aviso/urgência) e `RecoveryOptions` operando normalmente nos temas novos.
  - **Não-regressão dos 4 temas antigos** — Deploy, RPG, F1 e Clássico: etapa 1 mantém `Check-in`, sem hook renderizado, header/timer/XP intactos.
  - **Banner** — as duas novas imagens 1376×768 renderizam no picker e na arena; `dist/src/assets/images/` contém os 6 JPGs.: criar sala com cada tema novo, percorrer as 6 etapas, confirmar rótulos temáticos, colunas, banner, hook e que o motor de alertas/pacing continua operando; registrar em `tasks.md`.
- [x] 8.7 Confirmar por `sha256sum` que nenhum arquivo do motor de alertas/pacing foi alterado e que os 4 temas originais permanecem intactos.
- [x] 8.8 Rodar `npx openspec validate add-game-themes --strict` e confirmar que a change permanece válida.