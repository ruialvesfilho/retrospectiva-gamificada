## Context

See proposal.md - Why. Estado atual relevante (verificado no código):

- As fontes já existem e estão indexadas para este uso: `salas` (`organization_id`, `squad_id`, `closed_at` texto ISO anulável, `created_at`, índice `salas_org_squad_created_idx`), `participantes` (sala + e-mail único por sala, `joined_at`) e `plano_acao` (sala, `completed` 0/1, índice por sala).
- A Gestão de times (Fase 3) já resolve seleção de squad por papel (`my_role` em `listSquads`), guarda de squad admin (`requireSquadAdmin` = líder da squad ou owner/admin da organização) e o padrão visual de cards/estados.
- Não há endpoint ou tela de agregação hoje; `reportService` resume retrospectiva individual, não consolida períodos/squads.

## Goals / Non-Goals

**Goals:**

- Indicadores por squad e consolidados da organização (realizadas, participação, ações) calculados sob demanda, sem migration e sem escrita.
- Reuso total das guardas e do shell da Fase 3 (menu, seletor de squad, papéis).

**Non-Goals:**

- Temas recorrentes, ROTI, séries temporais comparativas, exportação, alertas, benchmarks.
- Cadastro manual de indicadores. "Cadastrar/editar/excluir dados" do líder já existe na Gestão de Integrantes (Fase 3) e não muda; indicadores são derivados.

## Decisions

### D1. Indicadores vivem como subseção de Gestão de times (sem item de menu)

Alternância **Integrantes | Indicadores** dentro de `TeamManagement`, compartilhando o estado da squad selecionada e o seletor já escopado por papel. A visão consolidada é um modo extra dentro da mesma subseção, renderizado somente quando `isOrgAdmin`. Justificativa: decisão do usuário; evita inflar o menu principal (3 destinos) e reaproveita o contexto de squad já resolvido.

### D2. Dois endpoints de leitura, papel no servidor

- `GET /api/organizations/:organizationId/squads/:squadId/intelligence?from&to` — guarda `requireSquadAdmin` (líder da squad selecionada ou owner/admin), igual às rotas de pessoas/membros.
- `GET /api/organizations/:organizationId/intelligence?from&to` — guarda de admin da organização; retorna totais + breakdown por squad ativa. O filtro por squad da consolidação é feito no cliente sobre o breakdown (totais filtrados = linha da squad), sem parâmetro extra no servidor.

O frontend esconde o que não se aplica, mas a guarda real é sempre do servidor (mesma convenção das Fases 2–3).

### D3. Definições das métricas (período = salas encerradas)

Janela: `closed_at ∈ [fromT00:00:00Z, (to+1dia)T00:00:00Z)`; `CAST(closed_at AS timestamptz)` nas comparações (valores são ISO UTC; salas abertas têm `closed_at` nulo e ficam fora).

- **Realizadas**: `count(salas da squad com closed_at na janela)`.
- **Participação**: por cerimônia realizada, `count(participantes)`; média = soma/cerimônias. Taxa média = média ÷ membros atuais com acesso ativo (`squad_members.left_at IS NULL` hoje) — denominador é retrato atual, limitação documentada na UI ("base: membros atuais"). Únicos = `count(distinct email)` de participantes das salas da janela.
- **Ações**: `plano_acao` juntando às salas da janela: criadas = count, concluídas = `sum(completed=1)`, taxa = concluídas/criadas (0 se criadas=0).
- **Consolidação**: serviço agrega por squad ativa (GROUP BY `squad_id`, incluindo squads sem salas na janela via LEFT JOIN a partir das squads ativas da organização) e totaliza somando contagens brutas (NÃO média de médias): médias/taxas da organização derivam das somas (participantes totais ÷ cerimônias totais; ÷ membros atuais somados).

### D4. Período: presets no cliente, validação no servidor

Interface oferece 30 dias / 90 dias (padrão) / 12 meses e envia `from`/`to` (`YYYY-MM-DD`). Sem parâmetros, o serviço aplica hoje−90d..hoje. Datas malformadas ou `from > to` lançam o erro de domínio já usado no `organizationRouter` (`handleError`), sem retornar agregados parciais.

### D5. Serviço dedicado e resposta estável

Novo `server/services/intelligenceService.ts` com `getSquadIntelligence` e `getOrganizationIntelligence` (funções puras de leitura sobre `pool`, recebendo `db?` como os demais serviços), facilitando teste com DB efêmero no mesmo harness de `tenancy.test.ts`. Respostas com números inteiros e taxas arredondadas a 1 casa (percentual 0–100) para a UI só formatar.

### D6. UI mínima e consistente com a Fase 3

Cards de KPI no padrão dos cards atuais (mesmas classes de borda/fundo), pilulas de período, barra CSS simples para a razão concluídas/criadas (sem lib de gráficos), estados `busy`/erro/`role=alert` reaproveitando `request()` de `TeamManagement` e estado vazio ("Nenhuma retrospectiva encerrada neste período") quando realizadas = 0. Números formatados pt-BR (`Intl.NumberFormat`/`NumberFormat` percentual).

## Risks / Trade-offs

- **Denominador histórico da participação** (membros atuais vs. época da cerimônia) → documentado na UI; v1 aceita a aproximação (decisão registrada; alocação histórica é escopo de outra change).
- **`closed_at` como texto** → cast `timestamptz` cobre os valores ISO gravados pelas Fases 0–3; linhas legadas com formato divergente apareceriam como erro de cast → mitigar com `NULLIF`+regex de formato ou filtrar `closed_at ~ '^\d{4}-\d{2}-\d{2}T'` antes do cast. Definido na implementação com teste usando o formato real gravado pelo fluxo de encerramento.
- **Custo de agregação** → índices existentes (`salas_org_squad_created_idx`, `plano_acao_sala_idx`, `participantes_sala_idx`) bastam no volume atual; sem materialização/cache na v1.

## Migration Plan

Sem migration e sem escrita: deploy aditivo (backend novo + frontend). Sequência: backend + testes → subseção Indicadores por squad → consolidação owner/admin → gates → deploy (autorização separada) → smoke somente-leitura em produção. Rollback: release anterior (nenhum estado é criado/alterado por esta change).
