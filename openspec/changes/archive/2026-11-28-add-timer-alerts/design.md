## Context

O modelo atual de timers é puramente reativo e local. Ver `proposal.md - Why` para a motivação. O que importa para o design:

- `salas` guarda `timer_remaining_sec`, `timer_running`, `timer_updated_at` e o trio equivalente `topic_timer_*`. O valor persistido é o **restante no momento em que o timer foi pausado/ajustado**; o restante efetivo é derivado por `getEffectiveRemaining(remaining, running, updatedAt)` em `server/services/roomService.ts`.
- O cliente **duplica** esse cálculo num `setInterval` local (`HeaderBar.tsx`, `ActionStage.tsx`), sem reconciliar com o servidor. Esse é o mecanismo do drift.
- O servidor não tem ciclo de tempo: ele só reage a eventos de controle (`timer:control`, `topic_timer:control`). Não existe avaliação periódica de limiares.
- O broadcast de snapshot é a única sincronização existente (`broadcastRoomSnapshot` em `server/wsManager.ts`), e é disparado por mutações, não por passagem de tempo.
- `STAGES` em `src/shared/retroThemes.ts` já define `durationMin` por etapa (5/10/10/5/25/5), mas nada compara o tempo real com esse orçamento.
- `playTimerDone()` existe em `src/utils/soundEffects.ts` e não é chamado por ninguém.
- Salas encerradas já rejeitam mutações via `assertRoomOpen`; o encerramento (`closedAt`) é a fronteira natural para suprimir alertas.

## Goals / Non-Goals

**Goals:**

- Tornar os alertas **autoritativos e síncronos**: um único ponto (servidor) decide quando um limiar é cruzado; todos os clientes recebem o mesmo evento.
- Eliminar o drift de relógio local sem introduzir dependência de NTP ou websocket de alta frequência.
- Manter a lógica de classificação de ritmo e seleção de limiar como **funções puras**, testáveis sem UI nem servidor.
- Preservar 100% do comportamento existente de start/pause/reset e de mudo do usuário.

**Non-Goals:**

- Não substituir o mecanismo de timers por um cronômetro baseado em `cron`/fila externa. O timer continua sendo estado em `salas`.
- Não implementar notificações push via service worker / Web Push. Apenas a `Notification API` local do navegador.
- Não redesenhar o layout do cabeçalho; apenas adicionar estados visuais ao timer existente.
- Não alterar o fluxo de encerramento da retrospectiva.

## Decisions

### D1. O servidor é a fonte da verdade dos alertas (não o cliente)

**Decisão:** um avaliador no servidor, executado por um intervalo periódico enquanto houver sala com timer rodando, calcula `getEffectiveRemaining` e emite `timer:alert` quando um limiar é cruzado.

**Por quê:** o requisito "todos recebem no mesmo instante" não é satisfazível com timers locais — abas em segundo plano são estranguladas e cada cliente parte de um `remaining` diferente. Centralizar remove a classe inteira de bugs de divergência.

**Alternativas consideradas:**
- *Cliente dispara e envia evento:* simples, mas transfere a autoridade para o cliente mais adiantado/atrasado e reintroduz o drift. Rejeitado.
- *WebSocket de tick a cada segundo:* síncrono por construção, mas multiplica tráfego por participantes × salas e não é necessário — só precisamos de precisão nos **limiares**, não em cada segundo. Rejeitado.

### D2. Avaliador com "tick" grosseiro + marca de limiar já disparado

**Decisão:** um único intervalo por processo (ex.: a cada 1–5 s) varre salas com `timer_running = 1` ou `topic_timer_running = 1`, calcula o restante efetivo e compara com os limiares. Uma coluna persistida guarda o **último nível disparado por countdown** (ex.: `timer_alert_level`, `topic_alert_level`), resetada ao dar `reset`/novo tópico.

**Por quê:** dá precisão suficiente ao limiar (erro máximo de um tick) com custo O(salas ativas) por tick. Persistir o último nível torna a idempotência correta mesmo com múltiplos processos ou reinício do servidor.

**Alternativas consideradas:**
- *Estado só em memória:* mais simples, mas reiniciar o servidor re-emitiria alertas já dados. Rejeitado.
- *Calcular o próximo limiar e agendar um `setTimeout` exato:* elegante, porém complexo com pause/reset/ajuste e múltiplas salas. Fica como otimização futura.

### D3. Alertas são eventos efêmeros, não estado de snapshot

**Decisão:** `timer:alert` é um evento pontual (`{ timer, level, remainingSec, stageId? }`). O snapshot continua sendo a fonte do tempo restante; o alerta é só o "sino".

**Por quê:** evita inflar o snapshot e evita re-render global a cada alerta. Quem entra depois não precisa do alerta passado — precisa do tempo correto (D4).

### D4. Cliente reconcilia com o relógio do servidor

**Decisão:** ao receber qualquer snapshot, o cliente recalcula o restante a partir de `remaining` + `updatedAt` + `Date.now()`, e usa `requestAnimationFrame`/`setInterval` apenas para *exibir* a contagem entre snapshots. No foco da aba (`visibilitychange`), força reconciliação.

**Por quê:** corrige o drift de abas em segundo plano sem servidor de tick. É a mudança mínima que elimina o sintoma visível.

**Alternativas consideradas:**
- *Confiar no decremento local:* é o status quo com bug. Rejeitado.

### D5. Classificação de ritmo como função pura sobre dados de etapa

**Decisão:** `computeSessionPacing({ elapsedSec, totalSec, currentStage, stageElapsedSec, stages })` retorna `'ahead' | 'on_pace' | 'at_risk' | 'behind'` e um detalhamento. A função recebe o orçamento das etapas e a tolerância como parâmetros, sem acessar banco nem React.

**Por quê:** é o coração do diferencial e precisa ser exaustivamente testável (muitas combinações de tempo × etapa). Isolar em `retroLogic.ts` mantém o mesmo padrão de `computeBossHp`/`redactBoardForUser`.

**Alternativas consideradas:**
- *Calcular no componente:* intestável e duplicaria lógica entre cabeçalho e resumo. Rejeitado.

### D6. Áudio reaproveita o sintetizador existente, respeitando o mudo

**Decisão:** adicionar `playAlertWarning` / `playAlertUrgency` ao `RetroAudioEngine` e ligar `playTimerDone` ao nível `finished`. Toda emissão passa por `playTone`, que já retorna cedo quando `muted`.

**Por quê:** zero dependências novas, consistência com a estética 8-bit, e o mudo do usuário já é honrado no nível mais baixo.

**Alternativas consideradas:**
- *Arquivos de áudio:* mais controle timbrístico, porém adiciona assets e peso. Não compensa para bipes curtos.

### D7. Configuração de alertas persistida por sala, mutável só pelo facilitador

**Decisão:** colunas aditivas em `salas` (`alert_sound_enabled`, `alert_thresholds_json`, `stage_budget_alerts_enabled`), expostas no snapshot e atualizáveis via endpoint REST/WS com checagem de facilitador e `assertRoomOpen`.

**Por quê:** alinha com o padrão já usado (facilitador controla timers/etapas) e mantém a configuração coerente para todos.

**Alternativas consideradas:**
- *Configuração por usuário:* permitiria preferências individuais, mas o requisito é que a sala soe igual para todos; preferências individuais já existem via mudo. Rejeitado.

### D8. Notificações do navegador são opt-in e best-effort

**Decisão:** a permissão só é pedida num clique explícito; o recurso é tratado como opcional e nunca bloqueia o fluxo. Ausência de suporte é detectada por feature check.

**Por quê:** pedir permissão automaticamente é hostil e frequentemente bloqueado pelos navegadores.

## Risks / Trade-offs

- **[Excesso de alertas irrita o time]** → limiares padrão conservadores (5min/1min/0), supressão de repetição por nível, e um teste de aceitação específico de "não re-alertar dentro da mesma faixa". Configuração permite desligar som.
- **[Tick do servidor consome CPU em muitas salas]** → varredura só de salas com timer rodando, intervalo grosseiro (1–5 s), uma query agregada por tick. Escala suficiente para uso corporativo interno.
- **[Precisão do alerta depende do tick]** → erro máximo de um intervalo; aceitável para avisos de minutos. Se precisar de precisão de segundo, evoluir para `setTimeout` agendado (D2, alternativa).
- **[Reinício do servidor no meio de um countdown]** → como o último nível é persistido, não há re-emissão espúria; ao retomar, o nível continua de onde parou.
- **[Drift residual entre snapshots]** → mitigado por reconciliação em `visibilitychange` e por todo snapshot carregar `timerUpdatedAt`.
- **[Complexidade da classificação de ritmo gerar falsos "atrasada"]** → tolerância configurável e testes de tabela cobrindo os limites; classificação é apenas informativa, não bloqueia nada.
- **[Migração de schema]** → colunas aditivas com default; rollback = ignorar as colunas, já que o código antigo não as lê.

## Migration Plan

1. Migração aditiva em `applyAdditiveMigrations`: adicionar `alert_sound_enabled INTEGER DEFAULT 1`, `alert_thresholds_json TEXT`, `stage_budget_alerts_enabled INTEGER DEFAULT 1`, `timer_alert_level INTEGER DEFAULT 0`, `topic_alert_level INTEGER DEFAULT 0`, guardadas por `PRAGMA table_info`.
2. Deploy é retrocompatível: código novo lê defaults; código antigo ignora as colunas.
3. Rollback: reverter o binário; as colunas extras permanecem inertes. Nenhum dado de retrospectiva é perdido.
4. Nenhum backfill necessário — alertas só valem para countdowns futuros.

## Open Questions

- Qual intervalo de tick é o melhor equilíbrio custo/precisão em produção (1 s vs 5 s)? Pode ser decidido no apply com um benchmark simples.
- A extensão de sessão (+5 min) deve ser registrada no relatório exportado como evento de facilitação? Pode ser decidido depois sem alterar as specs.