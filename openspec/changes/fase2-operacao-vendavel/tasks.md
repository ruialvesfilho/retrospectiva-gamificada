## 0. Fundação Tribo + cadastro de Pessoas

- [x] 0.1 Evoluir `server/db/schema.ts` e gerar migration aditiva: tabelas `tribes` e `persons`; em `squads`, `tribe_id` anulável, `mission`, `status` (enum `active|archived`, backfill de `archived_at`) e `updated_at`; aplicar migration em banco de teste e verificar contagens inalteradas e backfill correto.
- [x] 0.2 Implementar service + rotas de tribos (criar, listar da organização, renomear, arquivar) e atribuição de tribo à squad (PATCH squad aceitando `tribeId`/`mission`), com guardas owner/admin existentes; verificar testes de API dos cenários da spec (com/sem tribo, arquivar preserva squads).
- [x] 0.3 Implementar service + rotas do cadastro de Pessoas (criar/listar/editar por squad; `user_id` opcional; unicidade de e-mail/badge por organização; enums de `seniority`/`status`); verificar testes cobrindo registro sem login, vínculo com conta e rejeição de duplicidade.
- [x] 0.4 No `OrgAdminPanel`: seção de tribos (criar/renomear/arquivar), seletor de tribo e campo de missão na squad, e lista mínima de Pessoas por squad com cadastro básico; verificar lint/build e exercício em navegador com mock dev.

## 1. Convites por e-mail

- [x] 1.1 Adicionar `nodemailer` como dependência direta e criar `server/services/mailService.ts` com transporte SMTP a partir de `MAIL_HOST`/`MAIL_PORT`/`MAIL_USER`/`MAIL_PASS`/`MAIL_FROM`/`MAIL_SECURE`, `isConfigured()`, envio de convite (assunto/corpo pt-BR com link `/?invite=`) e transporte em memória inspecionável quando `MAIL_TRANSPORT=json`; verificar com `npm run lint` e suíte verde.
- [x] 1.2 Integrar o envio na rota `POST /api/organizations/:id/invitations`: após criar o convite, enviar sem derrubar a resposta 201 em caso de falha (logar erro), mantendo o token no retorno para o link manual; verificar teste automatizado cobrindo os três cenários da spec (configurado envia, não configurado não envia, falha preserva convite e link).
- [x] 1.3 Documentar as variáveis `MAIL_*` no `deploy/README.md` (seção de configuração) e no `.env.example` se existir; verificar revisão do texto e `grep` por `MAIL_` consistente entre código e docs.

## 2. Entrada por domínio declarado

- [x] 2.1 Implementar `ensureDomainOrganizationMemberships(userId, db?)` no `identityService`: concede `member` (idempotente, sem recriar memberships com `left_at`) nas organizações ativas cujo `allowed_email_domains` contém o domínio do e-mail verificado; verificar lint e tipos.
- [x] 2.2 Chamar a função nos caminhos de login Google e mock logo após `findOrCreateUserForLogin` (no mock deve ser no-op para a org de dev); verificar teste HTTP de login cobrindo a chamada sem erro nos dois caminhos.
- [x] 2.3 Adicionar testes em `tenancy.test.ts` para os cenários da spec: domínio declarado entra como member sem squad e acessa a organização; domínio não declarado não entra; organização sem domínios não concede; retorno não altera papel/squad nem duplica membership; verificar suíte verde.

## 3. Administração de membros (backend)

- [x] 3.1 Implementar no service `listOrganizationMembers`, `changeOrganizationMemberRole` (apenas `admin`/`member`) e `removeOrganizationMember` (soft, `left_at`), com guarda do último owner nos dois caminhos de mutação e exigência de owner/admin do ator; verificar lint.
- [x] 3.2 Expor `GET /:organizationId/members`, `PATCH /:organizationId/members/:targetUserId` e `DELETE /:organizationId/members/:targetUserId` no `organizationRouter` atrás de `requireAuth` + `requireOrganizationContext`, mapeando `TenancyError` para status; verificar teste HTTP de autorização por papel.
- [x] 3.3 Implementar `GET /:organizationId/squads/:squadId/members` reutilizando as regras de visibilidade da organização; verificar teste com squad vazia e com membros.
- [x] 3.4 Adicionar testes cobrindo: listar reflete papéis, promover/rebaixar, remoção perde acesso e preserva histórico, último owner protegido (PATCH e DELETE), `member` comum negado; verificar suíte verde.

## 4. Renomear organização e squad (backend)

- [x] 4.1 Implementar `renameOrganization` no service (owner/admin, nome trim ≤120, slug intocado) e rota `PATCH /:organizationId`; verificar teste de rename + rejeição de nome vazio + slug preservado.

## 5. Interface: painel Organização completo

- [x] 5.1 No `OrgAdminPanel`, adicionar seção de membros da organização: lista (nome/e-mail/papel), seletor de papel para `admin`/`member` e botão remover com confirmação, usando os endpoints do grupo 3 e `onContextChanged` para recarregar; verificar lint/build e exercício em navegador com mock dev.
- [x] 5.2 No `OrgAdminPanel`, adicionar por squad: lista de membros, adicionar membro existente da organização (seletor alimentado pela lista do grupo 3) e remover da squad, reutilizando os endpoints existentes; verificar em navegador com mock dev (adicionar → aparece na lista; remover → some da lista, histórico intacto).
- [x] 5.3 Adicionar edição de nome inline para squad na lista de squads (PATCH existente) e renomear organização a partir da seção de organizações (PATCH do grupo 4), com erros exibidos no padrão atual do painel; verificar em navegador com mock dev.

## 6. Aposentadoria do caminho SQLite

- [x] 6.1 Alterar `deploy/backup.sh` para gerar somente o dump PostgreSQL (mantendo retenção de 30 dias) e remover o ramo de backup SQLite; atualizar o runbook no `deploy/README.md` marcando a transição como encerrada e o novo ponto de retorno; verificar `bash -n` e backup gerado em ambiente local/VM de teste.
- [x] 6.2 Fazer `server/config.ts` falhar no boot quando `NODE_ENV=production` sem `DATABASE_URL` (fallback de desenvolvimento mantido fora de produção); verificar teste/boot local nos dois modos (com e sem a variável).
- [x] 6.3 Confirmar por `grep` que não resta caminho de escrita SQLite em `server/` e `deploy/` (exceto documentação histórica e o arquivo preservado em `data/`); verificar saída do grep revisada.

## 7. Gates e publicação

- [x] 7.1 Rodar `npm run lint`, `npm test` (suíte atual + novos testes) e `npm run build` verdes; verificar contagem de testes ≥ baseline de 60.
- [x] 7.2 Publicar com `./script/release.sh "..." --deploy` (commit, push, deploy na VM com backup PG prévio); verificar `/api/health` 200 interno e público (`database: postgres`) e logs sem erros.
- [x] 7.3 Smoke em produção: convite sem `MAIL_*` continua por link manual; entrada por domínio com conta de teste descartável (criada e removida ao fim, incluindo memberships criados); rename de squad/organização de teste revertido; verificar contagens de volta à base e `salas` inalterado.
