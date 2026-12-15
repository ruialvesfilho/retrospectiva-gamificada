# Design — Fase 2: Operação Vendável

## Contexto

A Fase 1 está em produção (PostgreSQL, organizações/squads/memberships, convites por link) e foi validada com uso real. O estado atual relevante:

- `createInvitation` persiste token hasheado e devolve o token em texto uma única vez; a UI mostra link copiável (`/?invite=...`). Não há envio de e-mail.
- Login Google (`findOrCreateUserForLogin`) cria/reusa a conta, mas não concede membership — a entrada depende de convite (ou do bootstrap de dev no mock). Organizações já declaram `allowed_email_domains[]`, hoje usado só para restringir convites.
- `organizationRouter` já expõe: criar/listar organizações, criar convite, criar/listar/renomear (PATCH)/arquivar squads, adicionar/remover membro de squad. **Faltam**: listar membros da organização, alterar papel/remover membro da organização, listar membros da squad, renomear organização.
- `OrgAdminPanel` (owner/admin da org ativa) já tem: nova organização, nova squad, lista de squads (arquivar), organizações das quais participa, convite com link. Faltam: membros (org/squad), renames.
- Transição SQLite encerrada na prática (nenhuma escrita), mas `deploy/backup.sh` ainda gera backup SQLite legado e `config.ts` tem fallback de `DATABASE_URL` de desenvolvimento.

## Modelo de entidades-alvo (Organização → Tribo → Squad → Pessoa)

Modelo aprovado pelo operador em 2026-12-15 para sustentar a tese do produto integrado (PESSOAS, CERIMÔNIAS, DESENVOLVIMENTO, INTELIGÊNCIA sobre a mesma fundação). Nomes em inglês no padrão atual do schema.

### `organizations` (existente, sem novos atributos nesta fase)

`id`, `name`, `slug` (único, imutável), `allowed_email_domains[]`, `created_at`, `archived_at`.

### `tribes` (nova)

| Atributo | Tipo | Regras |
|---|---|---|
| `id` | text PK | `tribe_<uuid>` |
| `organization_id` | text FK → organizations | NOT NULL |
| `name` | text | NOT NULL, trim, ≤120 |
| `status` | text | enum `active \| archived`, default `active` |
| `created_at` / `updated_at` | timestamptz | default now / mantido em updates |

### `squads` (existente + evolução)

| Atributo | Tipo | Regras |
|---|---|---|
| `id` | text PK | inalterado |
| `organization_id` | text FK | NOT NULL (existente) |
| `tribe_id` | text FK → tribes | **NULLABLE** — squad sem tribo é estado válido |
| `name` | text | NOT NULL (era `nome_squad`) |
| `mission` | text | NULLABLE (missão da squad) |
| `status` | text | enum `active \| archived`, default `active`; **substitui** `archived_at` (backfill na migration) |
| `created_at` / `updated_at` | timestamptz | `updated_at` novo |

Liderança **não** é campo da squad: o líder é derivado de `squad_members` com `squad_role = 'lead'` (cuja conta vinculada, quando houver, resolve a `Pessoa` líder). Campos `leader`/`leader_email` foram descartados para não duplicar a fonte de papéis.

### `persons` (nova — cadastro de funcionário, distinto da conta de login)

| Atributo | Tipo | Regras |
|---|---|---|
| `id` | text PK | `person_<uuid>` |
| `organization_id` | text FK | NOT NULL |
| `squad_id` | text FK → squads | NOT NULL — **exatamente uma squad** por pessoa |
| `user_id` | text FK → users | NULLABLE, único quando presente — vínculo opcional com a conta de login |
| `name` | text | NOT NULL |
| `email` | text | NOT NULL, **único por organização** (não conflita com `users.email` global) |
| `badge_id` | text | NULLABLE, único por organização quando presente (crachá) |
| `job_title` | text | NULLABLE (cargo) |
| `seniority` | text | NULLABLE, enum `junior \| mid \| senior \| staff` (assunção revisável) |
| `primary_stack` | text | NULLABLE (stack principal, texto livre) |
| `hire_date` | date | NULLABLE (data de contratação) |
| `status` | text | enum `active \| on_leave \| terminated`, default `active` |
| `created_at` / `updated_at` | timestamptz | |

Relação com o modelo atual: `persons` é o registro de RH; `organization_memberships`/`squad_members` continuam sendo a fonte de **papéis e acesso** da aplicação (para contas de login). Quando `persons.user_id` está preenchido, a squad da pessoa deve coincidir com suas squad memberships — divergência é inconsistência de cadastro a ser sinalizada na UI futuramente, não bloqueio nesta fase (o módulo PESSOAS aprofundará).

## Goals / Non-Goals

**Goals:**

- Convite chegar ao convidado por e-mail quando houver remetente configurado, sem quebrar o fluxo atual por link.
- Primeiro login de quem pertence a um domínio declarado por uma organização terminar com acesso `member` utilizável (corrige a fricção validada em produção em 2026-12-15).
- Administração completa de membros (org e squad) pela interface, com guardas já modeladas no backend (soft removal, último owner).
- Renomear squad/organização pela interface.
- Encerrar a transição: backup somente PostgreSQL e boot de produção sem fallback silencioso.

**Non-Goals:**

- Billing/planos/limites; módulos SLabs (1:1, PDI, skills...); Postgres gerenciado; RLS; escala horizontal; SSO/SAML.
- Atribuição automática de squad na entrada por domínio.
- Mudança de slug ao renomear organização (estabilidade de URLs/convites futuros).

## Decisions

### D1. E-mail via SMTP configurável por ambiente, com fallback de link

- Novo `server/services/mailService.ts` usando `nodemailer` (nova dependência direta, pequena e estável) com transporte criado a partir de `MAIL_HOST`/`MAIL_PORT`/`MAIL_USER`/`MAIL_PASS`/`MAIL_FROM` (+ `MAIL_SECURE` opcional). Provedor (SMTP da VM vs. serviço transacional) é decisão operacional de configuração, não de código — resolve a Open Question da Fase 1 sem acoplar vendor.
- `mailService.isConfigured()` decide o modo: configurado → envia; não configurado → modo link manual atual (resposta da API e UI inalteradas).
- O envio acontece **depois** da criação do convite na rota `POST /:id/invitations`: falha de envio é logada (`console.error`) e **nunca** derruba a resposta 201 nem invalida o token — a UI continua exibindo o link copiável sempre.
- Conteúdo: assunto/corpo simples em pt-BR com o link `${APP_URL}/?invite=<token>`; nenhum dado sensível além do link (o token já é a credencial de uso único).
- Testes: transporte em memória quando `MAIL_TRANSPORT=json` (jsonTransport do nodemailer) com caixa de saída inspecionável exportada para asserções; nenhum teste toca rede.

Alternativas rejeitadas: API HTTP de provedor específico (vendor lock-in prematuro); fila/Redis só para e-mail (complexidade sem necessidade — envio é síncrono pós-criação com falha tolerada); envio dentro da transação de criação do convite (acopla latência/falha do SMTP à regra de negócio).

### D2. Entrada por domínio declarado = membership `member`, sem squad

- Novo `ensureDomainOrganizationMemberships(userId, db?)` no `identityService`: para cada organização ativa cujo `allowed_email_domains` contém o domínio do e-mail verificado do usuário, garante membership `member` via `INSERT ... ON CONFLICT (organization_id, user_id) DO NOTHING` (respeitando `left_at`: membership removida anteriormente não é recriada silenciosamente — `ON CONFLICT` sobre índice único de ativos não cobre linhas com `left_at`; a implementação deve tratar: se existe linha com `left_at NOT NULL`, não recria).
- Chamado nos dois caminhos de login (Google callback e mock dev) logo após `findOrCreateUserForLogin`. No mock, a org de dev não declara domínios → no-op.
- Nenhuma squad automática: a pessoa entra na organização e o admin a adiciona a squads (D4) ou ela participa via squad escolhida por quem facilita. Isso mantém o princípio da Fase 1 ("sem membership nascendo squad por acidente") e preserva o cenário "organização sem domínios segue invite-only".
- Honra o desenho da migração: a organização legada criada a partir do domínio corporativo já declara esse domínio — o efeito prático é restaurar a ergonomia pré-Fase 1 ("logou com e-mail da empresa, entrou") só onde a própria organização declarou o domínio.

Alternativas rejeitadas: auto-join também com squad padrão (decisão arbitrária para organizações com várias squads); auto-join global por `ALLOWED_DOMAIN` de ambiente (recria o gate global removido na Fase 1); entrada por domínio só via backfill manual (não escala para o próximo cliente).

### D3. Administração de membros: endpoints finos sobre o modelo existente

- Novos endpoints (todos atrás de `requireAuth` + `requireOrganizationContext` + guarda owner/admin no service):
  - `GET /:organizationId/members` — lista membros ativos (id, nome, e-mail, avatar, role, joined_at) ordenada por nome.
  - `PATCH /:organizationId/members/:targetUserId` `{ role: 'admin' | 'member' }` — `owner` não é atribuível por este endpoint (transferência de ownership fica fora desta fase); rejeita rebaixar/remover o último owner.
  - `DELETE /:organizationId/members/:targetUserId` — soft removal (`left_at = now()`), preservando histórico; rejeita remover o último owner. Remoção em cascata de squad_members é implícita pelo contexto (queries escopadas exigem membership ativa).
  - `GET /:organizationId/squads/:squadId/members` — lista membros ativos da squad (nome, e-mail, squad_role).
- `addSquadMember`/`removeSquadMember` existentes são reutilizados pela UI (incl. rejeição a não-membro da organização, já coberta no service).
- Proteção do último owner centralizada no service (`countOwners`), testada nos dois caminhos (PATCH e DELETE).

Alternativas rejeitadas: transferência de ownership completa (promote a `owner`) — modelo de papéis fica para quando houver necessidade real; hard delete de membership — destrói histórico e conflita com snapshots.

### D4. Renames: squad reaproveita o PATCH; organização ganha PATCH de nome

- Squad: UI no `OrgAdminPanel` (edição inline na lista de squads) chamando o `PATCH /:id/squads/:squadId` existente.
- Organização: novo `PATCH /:organizationId` `{ name }` + `renameOrganization` no service (owner/admin; nome trim até 120 chars; slug intocado). Sem migration.

### D5. Aposentadoria do SQLite: backup só PG + boot fail-fast sem DATABASE_URL

- `deploy/backup.sh`: remove o ramo SQLite (arquivo continua em `data/` e cópias antigas em `backups/`; nada é apagado). Retenção PG de 30 dias já existente é mantida. `deploy/README.md` registra o fim da transição e o novo ponto de retorno (dump PG + release anterior).
- `config.ts`: se `NODE_ENV=production` e `DATABASE_URL` ausente, o boot falha com erro explícito — o fallback `localhost:5433` continua apenas para desenvolvimento local.
- `deploy/status.sh` pode exibir a versão do PostgreSQL (cosmético, opcional na implementação).

### D6. Migration aditiva para Tribo/Pessoas; deploy normal

A fundação Tribo/Pessoas exige migration versionada **aditiva**: novas tabelas `tribes` e `persons`; em `squads`, colunas `tribe_id` (anulável), `mission`, `status` (backfill a partir de `archived_at`: `archived_at NOT NULL → 'archived'`, demais → `'active'`) e `updated_at`. Nenhuma linha existente é apagada ou reescrita além do backfill de status. Convites, memberships e renames não exigem mudança de schema. O deploy é o fluxo normal (`release.sh --deploy` aplica a migration no boot), com rollback pela release anterior.

## Risks / Trade-offs

- [E-mail configurado mas não entregue (SPF/DKIM/reputação)] → Fora do código: a UI mantém o link copiável como caminho garantido; logs registram falhas de envio.
- [Entrada por domínio surpreender organizações que declararam domínios só como restrição de convite] → O significado passa a ser "domínio declarado ⇒ entrada como member"; organizações que não querem auto-entrada devem esvaziar a lista. Registrado na spec como comportamento normativo novo (revisão da proposta valida a decisão).
- [Remover membro com sessão/WS ativo] → O contexto é resolvido por request no banco (membership ativa), então o efeito é imediato nas próximas requisições; tickets WS já emitidos expiram em 30s e a reconexão revalida.
- [SMTP lento na criação de convite] → Envio pós-criação sem bloquear a regra de negócio; latência do SMTP não afeta a resposta além do tempo de envio tentado (timeout curto no transporte).

## Rollout

1. Implementação na ordem das tarefas (e-mail → domínio → membros backend → renames → UI → aposentadoria SQLite → gates).
2. Deploy normal com `release.sh --deploy` (sem parar serviço; sem janela). Rollback: release anterior via `deploy/rollback.sh`.
3. Pós-deploy: verificar `/api/health` interno/público; smoke — (a) criar convite sem `MAIL_*` (link manual OK), (b) com `MAIL_TRANSPORT`/SMTP configurado em ambiente de teste local; (c) login de usuário de domínio declarado (conta de teste descartável, removida ao fim); (d) renomear squad/organização e removê-los de volta se forem dados de teste.

## Critérios de aceite mensuráveis

1. **Convite por e-mail:** com remetente configurado, o convite criado pelo painel chega à caixa de saída (teste automatizado com transporte em memória) e o aceite do link entregue conclui a entrada com papel/squad corretos; sem configuração, o fluxo atual por link continua verde nos testes existentes.
2. **Entrada por domínio:** teste automatizado — usuário novo de domínio declarado ganha membership `member` (sem squad) e consegue `GET /api/rooms` na organização; usuário de domínio não declarado e organização sem domínios seguem sem acesso (404/403 como hoje).
3. **Gestão de membros:** testes de API/service para listar, promover/rebaixar, remover (AC perde acesso, histórico intacto), guarda do último owner e negação a `member` comum; UI exercitada em navegador com mock dev (criar squad → adicionar membro → remover).
4. **Renames:** squad e organização renomeadas pela UI refletem em seletores/listas; nome vazio rejeitado; slug da organização inalterado (asserção em teste).
5. **Transição encerrada:** `backup.sh` gera apenas `retrolabs-*.pgdump` (restore ensaiado), boot sem `DATABASE_URL` em `NODE_ENV=production` falha, e `grep` não encontra caminho de escrita SQLite em `server/`/`deploy/` (exceto documentação histórica).
6. **Sem regressão:** suíte completa verde (contagem ≥ 60 + novos testes), lint e build verdes, `/api/health` 200 interno e público após o deploy.

## Open Questions

- **Significado de `allowed_email_domains`**: esta proposta assume que declarar domínios passa a significar também "entrada automática como member" (D2). Se a preferência for manter os domínios apenas como restrição de convite, o entregável 2 cai e fica só a gestão de membros — decisão para a revisão desta proposta, antes do apply.
- **Provedor SMTP concreto** (VM vs. serviço transacional) e remetente: decisão operacional de configuração no momento do deploy; o código é agnóstico (D1).
