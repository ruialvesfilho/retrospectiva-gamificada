## Context

A ficha de Pessoa (`persons`) já carrega os dados do cabeçalho do perfil (nome, e-mail, cargo, senioridade, ID crachá, contratação, stacks em texto separado por vírgulas, status, squad principal) e tem CRUD existente aninhado em `/organizations/:id/squads/:squadId/persons`. A Gestão de Times exibe os integrantes em cards com ações circulares no hover, incluindo o 👁 "Visualizar Perfil", que hoje abre o `IntegranteFormModal` em modo somente-leitura (modo `view` criado na rodada do hover). O App navega por estado (`mainView: retrospectives | organization | teams`), sem router de URL. Não existe nenhuma tabela de desenvolvimento individual (skills, pontos, 1:1s, eventos, PDI).

Restrições herdadas do sistema: backend roda em produção via type-stripping do Node (somente tipos apagáveis); handlers Express precisam de try/catch com mapeamento de `TenancyError`; SQL cru via `server/db/pool.ts`; testes sobem bancos efêmeros a partir das migrations; padrão visual único (Organização/Gestão de Times) com header, chips/indicadores clicáveis, abas-painel, busca/filtros, menus/ações com confirmação para destrutivas.

## Goals / Non-Goals

**Goals:**
- Tela interna de Perfil da Pessoa aberta pelo 👁 do card, com cabeçalho da ficha e navegação por abas no padrão do sistema.
- Sessão Hard Skills funcional ponta a ponta: tabela, API restrita, tela com cards de nível e modal "Gerenciar" (adicionar/editar/remover).
- Autorização servidor-centrada: somente líder da squad da ficha ou owner/admin da organização leem/escrevem; a pessoa não acessa o próprio perfil.
- Base pronta para as próximas sessões (Soft Skills reaproveita a mesma estrutura; demais abas entram faseadas).

**Non-Goals:**
- Implementar Soft Skills, Pontos +/−, 1:1s, Eventos, PDI ou Visão Geral nesta change (somente a casca de abas com essas sessões indisponíveis).
- Calcular 9-box, risco de turnover, mentoria sugerida ou qualquer indicador derivado (decisão adiada para a fase da Visão Geral, com dados reais das sessões anteriores).
- Acesso da pessoa ao próprio perfil; abertura do perfil a partir da Organização; catálogo global de competências; notificações.

## Decisions

### 1. Perfil como view interna do App, sem URL própria
O `App.tsx` ganha um estado interno de perfil (pessoa selecionada) fora do menu principal; o `TeamManagement` recebe `onViewPerson(person)` e o 👁 navega para a tela em vez de abrir o modal `view`. A `TeamManagement` permanece montada (apenas oculta) enquanto o perfil está aberto, preservando squad selecionada, busca e filtro ao voltar — sem precisar elevar estado. Alternativa descartada: rota de URL (o app não tem router; introduzir um só para esta tela é desproporcional).

### 2. Endpoints centrados na pessoa, com autorização pela squad da ficha
O perfil pertence à **ficha**, não à squad de onde foi aberto. Endpoints novos aninhados na pessoa:
`GET/POST /organizations/:orgId/persons/:personId/skills`, `PATCH/DELETE .../skills/:skillId`.
Um único guard (`assertCanManagePerson`) resolve a ficha na organização e exige: membership owner/admin **ou** linha ativa em `squad_members` da squad da ficha (`persons.squad_id`) com papel `lead`. Ficha inexistente/outra organização → 404; sem permissão → 403. Isso faz a regra "mover a ficha troca quem gere o perfil" valer automaticamente. Alternativa descartada: aninhar em `squads/:squadId/persons/...` como o CRUD atual de pessoas — duplicaria a checagem com a squad da URL e quebraria o cenário de mudança de squad da ficha.

### 3. `person_skills` genérica por tipo desde a Fase 1
Migration 0003 cria `person_skills` com `kind` (`hard`/`soft`) já previsto, embora esta fase só exponha `hard`. A Fase 2 (Soft Skills) vira então puramente frontend + liberação da aba, sem nova migration. Colunas: `id`, `organization_id`, `person_id` (FK → `persons` ON DELETE CASCADE), `kind`, `name`, `level` inteiro com CHECK 1–3, timestamps. Unicidade por `(organization_id, person_id, kind, lower(name))` via índice único de expressão; o serviço também normaliza (trim) e traduz a violação em erro amigável.

### 4. Serviço de domínio novo, no padrão existente
`server/services/personDevelopmentService.ts` concentra list/create/update/delete de skills e o guard de autorização, reusando `queryAll/queryOne/execute` e `TenancyError` como `identityService`. Rotas registradas no `organizationRouter` existente com try/catch e status mapeado, seguindo o padrão atual. Nada muda em salas, realtime ou no CRUD de fichas.

### 5. UX da sessão: cards + modal "Gerenciar" com operações imediatas
A aba replica o modelo aprovado: título da seção, CTA primário violeta ("Gerenciar Skills") e grade de cards (nome + chip de nível colorido por faixa: 1 Básico, 2 Intermediário, 3 Avançado). O modal lista as competências atuais (edição inline de nome/nível, remoção com confirmação) e o formulário de nova competência no topo; cada operação persiste imediatamente via API (erro de duplicidade/validação aparece no modal, sem fechar). Contador real apenas nas sessões entregues; sessões futuras aparecem desabilitadas com o selo "em breve" e sem contador.

### 6. Aposentar o modo `view` do modal de integrante
Com o 👁 navegando para a tela, o modo somente-leitura do `IntegranteFormModal` perde o único ponto de uso (a Organização usa somente criar/editar). O tipo volta a `'create' | 'edit'` e os ramos `readOnly` são removidos, reduzindo superfície morta. O delta de `team-management` registra a mudança comportamental (visualizar = abrir o perfil).

## Roadmap das fases seguintes (changes futuras sobre `person-development`)

| Fase | Sessão | Entrega principal | Depende de |
|---|---|---|---|
| 1 | Hard Skills | Casca do perfil + `person_skills` + autorização + CRUD de competências técnicas | — |
| 2 | Soft Skills | Liberação da aba reusando `person_skills` com `kind=soft` (sem migration) | Fase 1 |
| 3 | Pontos +/− | Tabela `person_points` (fortes/atenção) + aba em duas colunas com CRUD | Fase 1 |
| 4 | 1:1s | Tabela `person_one_on_ones` (data, avaliação, notas, combinados) + timeline | Fase 1 |
| 5 | Eventos | Tabela `person_events` (data, tipo, descrição) + timeline de marcos | Fase 1 |
| 6 | PDI | Tabela `person_development_plans` (objetivo, ações, prazo, status) + gestão | Fases 1–5 (consome skills/pontos/1:1s) |
| 7 | Visão Geral | Indicadores derivados consolidados (saúde, 9-box, risco, mentoria) — **regra a desenhar com dados reais** | Fases 1–6 |

Cada fase: migration aditiva própria (exceto a 2), testes de autorização no mesmo padrão das suítes atuais, regressão no browser, deploy somente mediante autorização separada e arquivamento OpenSpec com sync da capability.

## Risks / Trade-offs

- **Vazamento de dados sensíveis (1:1s/avaliações futuras)**: o risco nasce já nesta fase com o guard centralizado e testado por matriz (líder da ficha, owner/admin, líder de outra squad, membro, própria pessoa, outra organização). Aceitamos o custo de testar a matriz agora para não redesenhar depois.
- **Autorização pela squad da ficha pode surpreender**: líder que vê a pessoa num card de outra squad não abre o perfil (a ficha não é da squad dele). É a regra de negócio escolhida ("somente líder da squad"); o card fora da squad da ficha nem exibe o 👁 hoje, então o comportamento é consistente.
- **Mover a ficha troca o gestor do perfil no meio de um ciclo**: comportamento explícito e especificado (a gestão segue a ficha), não um bug — mas deve ser comunicado na tela de Organização quando a pessoa tiver registros de desenvolvimento.
- **Casca com abas "em breve"**: risco de frustração/looks de feature incompleta; mitigado pelo selo explícito e pela entrega faseada curta entre sessões.
- **`kind` ocioso na Fase 1**: coluna `kind` sem uso imediato além do filtro `hard`; o ganho (Fase 2 sem migration) supera o custo de uma coluna.
