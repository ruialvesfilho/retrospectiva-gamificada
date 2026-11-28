## Why

O sistema já cronometra a retrospectiva (timer global de 60 min e timer por tópico), mas o tempo passa em silêncio: o único sinal existente é o texto ficar vermelho abaixo de 5 minutos no cabeçalho, e **apenas o facilitador que estiver olhando para a tela** percebe. O timer de tópico da etapa 5 não tem sinal algum — cor fixa, nenhum aviso. Existe até um som de fim de timer (`playTimerDone`) implementado no sintetizador de áudio, mas **nenhum componente o chama**: é código morto.

Isso gera três falhas reais de facilitação:

1. **Estouro silencioso de etapa.** As etapas têm orçamentos de tempo definidos (5/10/10/5/25/5 min), mas nada compara o tempo decorrido com o previsto. Uma retrospectiva de 60 min vira 90 min sem que ninguém perceba até ser tarde.
2. **Divergência entre clientes.** O decremento é 100% local (`setInterval` no navegador). Em abas em segundo plano o navegador estrangula o intervalo, então cada participante vê um relógio diferente. Um alerta disparado localmente dispararia em momentos distintos — ou não dispararia.
3. **Nenhum fechamento de ciclo.** Quando o tempo chega a `00:00`, o contador simplesmente para. Não há som, nem aviso, nem sugestão de próximo passo.

A oportunidade de diferencial: transformar um cronômetro passivo em um **assistente de ritmo de facilitação** — que avisa a todos no mesmo instante, escalona a urgência, aponta se a sessão está adiantada ou atrasada em relação ao orçamento das etapas e oferece ações de recuperação ao facilitador. Nenhuma ferramenta de retrospectiva do mercado faz isso de forma síncrona e multi-cliente.

## What Changes

### Alertas escalonados e sincronizados

- Introduzir uma **escada de alertas** configurável por sala, aplicada tanto ao timer global quanto ao timer de tópico. Limiares padrão: **T-5min (aviso), T-1min (urgência), T-0 (encerrado)**; o timer de tópico usa **T-1min, T-30s, T-0**.
- Cada nível tem três canais combinados: **visual** (pulso + cor + banner no timer), **sonoro** (reaproveitando o sintetizador 8-bit existente, respeitando o botão de mudo) e **acessível** (região `aria-live` para leitores de tela).
- Os alertas são **autoritativos no servidor**: o servidor calcula o tempo restante efetivo e emite um evento `timer:alert` com o nível, para que **todos os clientes conectados** recebam o mesmo alerta no mesmo instante — eliminando a divergência de relógio entre abas.
- O cliente passa a **recalcular o tempo a partir do relógio do servidor** (`timerUpdatedAt`) em vez de confiar cegamente no decremento local, corrigindo o drift de abas em segundo plano.

### Consciência de ritmo (o diferencial)

- Novo indicador de **ritmo da sessão**: compara o tempo consumido do timer global com o progresso pelas etapas e classifica a sessão em **Adiantada / No ritmo / Atenção / Atrasada**, exibido no cabeçalho.
- Alerta específico de **estouro de orçamento de etapa**: quando o tempo gasto na etapa atual ultrapassa o `durationMin` definido em `STAGES`, dispara um aviso próprio ("Etapa 2 já consumiu 12 min de 10 previstos").
- **Sugestões de recuperação para o facilitador** quando a sessão entra em "Atrasada": encurtar o timer do tópico, pular para a etapa de Ações, ou estender a sessão em +5 min (com registro do ajuste).

### Fechamento de ciclo e notificações

- Ao chegar a `00:00`, disparar o som de encerramento (finalmente ligando `playTimerDone`) e um toast "Tempo esgotado" para todos.
- **Notificação do navegador opcional** (opt-in explícito, via `Notification API`), útil quando a aba não está em foco.
- Ao encerrar a retrospectiva (comportamento já existente), os alertas param e nenhum disparo ocorre em salas encerradas.

### Configuração

- Painel de configuração de alertas acessível ao facilitador: ativar/desativar som, escolher limiares, ligar/desligar notificações do navegador. Persistido por sala.
- Preferência de mudo do usuário continua prevalecendo sobre alertas sonoros (sem regressão).

## Capabilities

### New Capabilities

- `facilitation-pacing`: define o comportamento observável de alertas temporais escalonados, sincronização multi-cliente, consciência de ritmo por etapa, sugestões de recuperação, notificações opcionais e a configuração desses alertas pelo facilitador.

### Modified Capabilities

Nenhuma. `openspec/specs/` está vazio (a change anterior ainda não foi arquivada), portanto não há capability existente cujos requisitos estejam sendo alterados; este trabalho introduz uma capability nova. O comportamento de encerramento de sala já especificado em `improve-retrospective-flow` é apenas consumido (salas encerradas não disparam alertas), não redefinido.

## Impact

**Backend**
- `server/services/roomService.ts`: cálculo do tempo efetivo, classificação de ritmo, persistência de configuração de alertas e estado de alertas já disparados (evitar reenvio).
- `server/wsManager.ts`: novo evento `timer:alert` e broadcast síncrono; avaliação de limiares no ciclo do servidor.
- `server/database.ts`: migração aditiva para colunas de configuração de alertas em `salas` (e, se necessário, marca de último nível disparado por timer).
- `server/routes/roomRouter.ts`: endpoint para atualizar a configuração de alertas (somente facilitador).

**Frontend**
- `src/components/HeaderBar.tsx`: pulso/cor/banner por nível, indicador de ritmo, correção de drift.
- `src/components/ActionStage.tsx`: alertas do timer de tópico e correção de drift.
- `src/utils/soundEffects.ts`: ligar `playTimerDone` e adicionar tons de aviso/urgência distintos.
- Novo componente de alerta/toast e de configuração de alertas.
- `src/hooks/useRetroSocket.ts`: tratar `timer:alert`.
- `src/shared/retroTypes.ts` / `retroLogic.ts`: tipos e funções puras de classificação de ritmo e seleção de nível (testáveis isoladamente).

**Compatibilidade e risco**
- Migração puramente aditiva (colunas nullable/com default) — bancos existentes seguem válidos.
- Alertas são opt-out via mudo; nada quebra se o navegador não suportar `Notification`.
- Sem novas dependências externas: áudio já existe (`Web Audio`), notificações são API nativa.
- Risco principal: excesso de alertas. Mitigado por limiares padrão conservadores, supressão de repetição e teste de aceitação dedicado a "não incomodar".