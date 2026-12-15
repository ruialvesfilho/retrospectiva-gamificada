## Why

A Fase 1 (fundação multi-tenant sobre PostgreSQL) foi validada em produção com uso real — login Google, criação de retrospectivas, squads e convites funcionando — e a validação expôs as fricções que ainda separam a base de um produto operável por terceiros: convites dependem de copiar um link manualmente (não há envio por e-mail), não há gestão de membros na interface (listar, papéis, remover), não dá para renomear organizações/squads pela UI, o primeiro acesso de uma pessoa fora do fluxo de convite cai num estado sem organização, e o caminho SQLite da transição ainda vive nos scripts de backup. Esta change cobre a **Fase 2 — operação vendável**: fechar essas pontas sobre a fundação entregue, sem novos módulos de negócio.

## What Changes

- **Convites por e-mail**: ao criar um convite, o sistema envia o link por e-mail transacional quando um remetente está configurado (SMTP via ambiente); sem configuração, o comportamento atual (link copiável no painel) permanece como fallback. Falha de envio nunca invalida o convite.
- **Entrada por domínio declarado**: organização que declara `allowed_email_domains` passa a receber automaticamente, como `member`, quem se autentica com e-mail verificado daquele domínio (idempotente, sem atribuição automática de squad). Organizações sem domínios declarados continuam exigindo convite (comportamento atual preservado).
- **Gestão de membros (org e squad)**: owner/admin podem listar membros com papéis, alterar papel de membro da organização, remover membro (histórico preservado) e ver/adicionar/remover membros de uma squad — endpoints administrativos quando faltarem e telas no painel existente.
- **Fundação Tribo + cadastro de Pessoas**: nova entidade `Tribo` entre organização e squad (`squads.tribe_id` anulável, status em enum) e cadastro mínimo de `Pessoa` por squad (funcionário, com `user_id` opcional vinculando a conta de login), como base dos módulos futuros PESSOAS/CERIMÔNIAS/INTELIGÊNCIA — escopo restrito ao cadastro mínimo, sem telas de módulo.
- **Renomear organização e squad pela interface**: squad já tem PATCH no backend (falta a UI); organização ganha rename de nome (slug imutável nesta fase).
- **Aposentadoria do caminho SQLite**: `backup.sh` passa a ser somente PostgreSQL, o runbook marca a transição como encerrada e o boot em produção falha rápido se `DATABASE_URL` estiver ausente (sem cair no fallback de desenvolvimento). O arquivo SQLite histórico permanece preservado em `data/`/`backups/`, sem escrita.

## Fora de escopo

- Billing, planos e limites comerciais.
- Novos módulos do conceito SLabs (pessoas/skills, 1:1, PDI, feedbacks, férias, métricas) — Fase 3+.
- Migração para Postgres gerenciado e RLS no banco (decisões registradas como evolução no design da Fase 1; não bloqueiam esta fase).
- Escala horizontal/Redis, SSO/SAML e provedores de login além do Google.
- Atribuição automática de squad na entrada por domínio (squad continua via convite ou gestão de membros).

## Capabilities

### New Capabilities

- Nenhuma capability nova: a Fase 2 completa as capacidades criadas na Fase 1.

### Modified Capabilities

- `identity-access`: entrega de convites por e-mail (com fallback de link manual) e entrada automática em organizações com domínios declarados.
- `platform-tenancy`: administração de membros da organização (listar, papéis, remover) e renomear organização.
- `squad-directory`: renomear squad pela interface e administração de membros da squad pela interface (listar, adicionar, remover).

## Impact

- **Banco de dados:** migration aditiva para a fundação Tribo/Pessoas (novas tabelas `tribes`/`persons`; `squads.tribe_id`/`mission`/`status`/`updated_at` com backfill de status). Convites e memberships não exigem mudança de schema.
- **Backend:** novo serviço de envio de e-mail (transporte SMTP configurável por ambiente, com transporte em memória para testes); `ensureDomainOrganizationMemberships` no fluxo de login; endpoints `GET/PATCH/DELETE /api/organizations/:id/members`, `GET .../squads/:id/members` e `PATCH /api/organizations/:id`; `config.ts` falha no boot em produção sem `DATABASE_URL`.
- **Frontend:** seções no `OrgAdminPanel` existente (membros da organização e da squad, renomear squad/organização); nenhum texto do fluxo de retrospectiva muda.
- **Deploy/operação:** variáveis `MAIL_*` opcionais no `shared/.env`; `backup.sh` somente PostgreSQL; runbook atualizado. Sem janela de manutenção (sem mudança de schema de dados).
- **Testes:** novos testes cobrindo envio de convite (com/sem configuração e com falha), entrada por domínio, gestão de membros (incl. guarda do último owner) e renames; suíte atual (60 testes) continua verde.

## Critérios de aceite (resumo)

Critérios completos e mensuráveis estão nas specs delta e na seção final do `design.md`. Em resumo, a change está concluída quando:

1. Um convite criado por owner/admin chega por e-mail (com remetente configurado) e o aceite conclui a entrada na organização/squad; sem remetente configurado, o link manual continua funcionando.
2. Pessoa com e-mail de domínio declarado por uma organização entra nela como `member` ao primeiro login, sem convite; organização sem domínios declarados não concede acesso automático.
3. Owner/admin lista membros da organização e de cada squad, altera papel, adiciona membro existente à squad e remove membros — com o histórico de retrospectivas preservado e o último owner protegido.
4. Renomear organização e squad pela interface reflete nos seletores/listas sem alterar slug nem vínculos.
5. `backup.sh` gera somente backup PostgreSQL (restore ensaiado), produção sem `DATABASE_URL` não sobe com fallback de desenvolvimento, e suíte completa + build verdes.
6. Produção atualizada (release nova) com `/api/health` 200 interno e público e smoke dos fluxos alterados.
