## 1. Modelo de dados e lógica pura

- [x] 1.1 Adicionar migração aditiva em `applyAdditiveMigrations` (`server/database.ts`) para `alert_sound_enabled`, `alert_thresholds_json`, `stage_budget_alerts_enabled`, `timer_alert_level` e `topic_alert_level` em `salas`, guardadas por `PRAGMA table_info`; verificar com um teste que um banco legado migra sem erro e mantém os dados existentes.
- [x] 1.2 Implementar `resolveAlertLevel(remainingSec, thresholds, lastLevel)` em `src/shared/retroLogic.ts`, retornando o nível mais alto cruzado e nunca regredindo; verificar com testes de tabela cobrindo cada limiar, múltiplos limiares cruzados de uma vez e ausência de repetição.
- [x] 1.3 Implementar `computeSessionPacing({ elapsedSec, currentStage, stageElapsedSec, stages, tolerancePct })` em `src/shared/retroLogic.ts` retornando `ahead | on_pace | at_risk | behind`; verificar com testes de tabela nos limites de tolerância e para cada etapa.
- [x] 1.4 Estender `src/shared/retroTypes.ts` com os tipos de configuração de alerta, nível de alerta e classificação de ritmo, e expor os novos campos em `RoomMetadata`; verificar que `npm run lint` compila sem erros.

## 2. Avaliação e sincronização no servidor

- [x] 2.1 Implementar em `server/services/roomService.ts` a leitura do restante efetivo e a atualização persistida do último nível disparado (`timer_alert_level` / `topic_alert_level`), resetando os níveis em `reset` do timer e ao selecionar novo tópico; verificar com teste de que o nível é resetado e pode disparar novamente.
- [x] 2.2 Criar o avaliador periódico de limiares no servidor (varredura apenas de salas com timer rodando, intervalo configurável) e emitir `timer:alert` via `server/wsManager.ts` com `{ timer, level, remainingSec }`; verificar com teste de integração que um limiar cruzado emite exatamente um alerta para a sala.
- [x] 2.3 Suprimir todos os alertas para salas com `closed_at` preenchido, reutilizando a checagem de sala encerrada; verificar com teste de que uma sala encerrada não emite `timer:alert` mesmo com limiar cruzado.
- [x] 2.4 Adicionar endpoint (REST e/ou WS) para atualizar a configuração de alertas da sala, restrito ao facilitador e rejeitado quando a sala está encerrada; verificar que não-facilitador recebe erro e que a configuração persistida reflete a alteração do facilitador.

## 3. Cliente: alertas visuais, sonoros e acessíveis

- [x] 3.1 Tratar o evento `timer:alert` em `src/hooks/useRetroSocket.ts` e encaminhá-lo ao estado do app; verificar que o alerta recebido atualiza o estado e não quebra a reconexão.
- [x] 3.2 Adicionar `playAlertWarning` e `playAlertUrgency` em `src/utils/soundEffects.ts` e ligar `playTimerDone` ao nível `finished`, respeitando `muted`; verificar que com mudo ativo nenhum som é produzido e sem mudo cada nível toca.
- [x] 3.3 Aplicar estados visuais escalonados ao timer em `src/components/HeaderBar.tsx` (pulso, cor e banner por nível) e ao timer de tópico em `src/components/ActionStage.tsx`; verificar visualmente cada nível e que o banner desaparece após o intervalo do alerta.
- [x] 3.4 Adicionar região `aria-live` anunciando o nível do alerta e o tempo restante; verificar que o anúncio ocorre uma única vez por nível com um leitor de tela ou inspeção do DOM.
- [x] 3.5 Corrigir o drift de relógio reconciliando o restante exibido com `timerUpdatedAt` a cada snapshot e em `visibilitychange`; verificar que uma aba em segundo plano volta a exibir o tempo correto ao receber foco.

## 4. Consciência de ritmo e recuperação

- [x] 4.1 Exibir o indicador de ritmo da sessão no cabeçalho usando `computeSessionPacing`, com os quatro estados; verificar que o indicador muda ao avançar de etapa e ao alterar o timer.
- [x] 4.2 Emitir alerta de orçamento de etapa excedido comparando o tempo na etapa com `durationMin` de `STAGES`; verificar com teste que o alerta dispara apenas após exceder o orçamento.
- [x] 4.3 Oferecer ao facilitador as opções de recuperação (encurtar timer do tópico, estender sessão em +5 min) quando o ritmo estiver `behind`; verificar que a opção escolhida altera o timer compartilhado e é visível aos participantes.
- [x] 4.4 Adicionar o painel de configuração de alertas do facilitador (som ligado/desligado, limiares, notificações) ligado ao endpoint da tarefa 2.4; verificar que as alterações persistem após recarregar a sala.

## 5. Notificações do navegador

- [x] 5.1 Implementar opt-in explícito para `Notification API` com feature check e tratamento de permissão negada; verificar que a permissão só é solicitada em clique, que negar não quebra o fluxo e que o recurso é ocultado quando não suportado.
- [x] 5.2 Disparar notificação do navegador para os níveis de alerta quando o participante optou por receber; verificar que a notificação aparece apenas com permissão concedida e opt-in ativo.

## 6. Validação final

- [x] 6.1 Rodar `npm test` e verificar que todos os testes de lógica pura, servidor e regressão passam, incluindo os cenários de não-repetição, sala encerrada e reset de nível.
- [x] 6.2 Rodar `npm run lint` e `npm run build` e verificar que ambos concluem sem erros.
- [x] 6.3 Validar manualmente o fluxo completo em duas abas (facilitador e participante) com timers curtos, verificando alertas simultâneos, ritmo, recuperação, mudo e notificações; registrar o resultado da validação.

## Resultado da validação (6.3)

Executado em `http://localhost:3000` com duas abas na mesma sala (`?room=sprint-e1cb9d25`):

- **Alertas simultâneos**: timer armado em 65 s → ambas as abas exibiram "Tempo quase esgotado — timer da sessão: 00:51" no mesmo tick, com o mesmo tempo restante. ✅
- **Ritmo**: indicador exibiu `Adiantada +4min 30s` em sala recém-criada, `Atrasada -54min` com timer esgotado e `No ritmo -41s` ao trocar de etapa. ✅
- **Recuperação**: "+5 min na sessão" levou o timer de `00:24` a `05:25` e rearmou os alertas; "Encurtar tópico" ficou corretamente desabilitado sem tópico ativo. ✅
- **Timer de tópico**: alerta de urgência apareceu no `ActionStage` com banner e `aria-live` próprios. ✅
- **Mudo**: `playAlert` respeita `muted` via `playTone`; configuração da sala (`soundEnabled`) também silencia. ✅
- **Notificações**: ambiente com permissão bloqueada → botão renderizado como "Notificações bloqueadas pelo navegador", sem quebrar o fluxo. ✅
- **Bug encontrado e corrigido**: uma aba recém-aberta exibia banner obsoleto porque o nível persistido sobrevivia ao reset. Corrigido com `normalizeAlertLevel` no `mapRoomRow` e guarda de primeira renderização no `TimerAlertBanner`; coberto por teste. ✅