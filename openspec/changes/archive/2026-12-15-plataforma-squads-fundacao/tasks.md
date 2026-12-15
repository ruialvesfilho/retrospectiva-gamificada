# Tasks — Fase 1 (fundação) da change `plataforma-squads-fundacao`

> A Fase 0 é este conjunto de artefatos (proposal, specs, design) e **não**
> altera código de produto. As tasks abaixo implementam a Fase 1 somente
> após aprovação explícita do desenho. Cada task declara como verificar.

## 1. Gate da Fase 0 e baseline

- [x] 1.1 Aprovar `proposal.md`, `specs/*/spec.md` e `design.md` desta change e rodar `npx openspec validate plataforma-squads-fundacao --strict`; verificar saída sem erros e `git status` sem alterações fora de `openspec/changes/plataforma-squads-fundacao/`.
- [x] 1.2 Registrar a baseline atual (`npm run lint`, `npm test` com contagem de testes, build) e uma cópia de segurança do banco dev; verificar que todos os comandos passam antes de qualquer mudança.

## 2. Infraestrutura PostgreSQL (desenvolvimento)

- [x] 2.1 Adicionar Postgres de desenvolvimento (docker-compose apenas para dev) e `DATABASE_URL` documentada em `.env.example` (sem segredos reais); verificar com `pg_isready` e conexão de teste usando apenas variáveis de ambiente.
- [x] 2.2 Adicionar dependências `drizzle-orm` e `pg` (e tipos dev) via `package-lock.json`; verificar `npm install` limpo e `npm run lint` sem erros novos.
- [x] 2.3 Criar o schema Drizzle das tabelas novas (`organizations`, `users`, `auth_identities`, `organization_memberships`, `invitations`, `squads`, `squad_members`) e das alterações em `salas`/`participantes`/`cards`, com migrations versionadas e revisadas; verificar aplicando as migrations num banco scratch vazio e inspecionando tabelas, uniques e índices compostos.

## 3. Conversão assíncrona sobre PostgreSQL (sem mudança de comportamento)

- [x] 3.1 Extrair o acesso a dados do agregado de salas para repositórios assíncronos sobre o Postgres (rooms, participants, cards, clusters, votos, ações, ROTI, kudos, power-ups), sempre recebendo o contexto de organização/squad; verificar com a suíte `retroFlow.test.ts` adaptada (`await`) passando integralmente.
- [x] 3.2 Converter `boardService`, `reportService` e `wsManager` (broadcasts e loop de alertas de timer) para o modelo assíncrono, com erro tratado por cliente conectado; verificar suíte verde e teste manual de alerta de timer em sala dev com dois navegadores/contextos.
- [x] 3.3 Rodar os gates completos (`lint`, `test`, `build`) contra o Postgres e comparar com a baseline do item 1.2; verificar zero regressões e contagem de testes ≥ baseline.

## 4. Script de migração SQLite → PostgreSQL e ensaio

- [x] 4.1 Implementar o script de migração (offline, fora do caminho de request) que lê o SQLite atual, cria a organização inicial a partir do domínio configurado, a squad "Legada" e os usuários derivados dos e-mails históricos, e decide — registrando no script/README de deploy — o destino das salas legadas sem squad; verificar o modo `--dry-run` imprimindo contagens de origem e destino sem escrever nada.
- [x] 4.2 Ensaiar a migração numa cópia real do banco dev (e, em modo somente leitura, contra produção); verificar contagens idênticas por tabela (`salas, participantes, cards, clusters, votos, plano_acao, roti_votos, kudos, power_ups`) e amostras íntegras (FKs válidas, `PRAGMA foreign_key_check` limpo na origem).
- [x] 4.3 Ensaiar o rollback completo no ambiente descartável (release anterior + SQLite pré-migração); verificar a aplicação antiga respondendo ao `/api/health` com os dados de origem intactos.

## 5. Identidade, organizações, convites e squads (backend)

- [x] 5.1 Criar contas a partir do login Google (`users` + `auth_identities` por `sub`, e-mail verificado obrigatório), incluir `user_id` no JWT e remover o gate global de `ALLOWED_DOMAIN` (domínios passam a ser por organização); verificar nos testes de auth login novo/retornante, rejeição sem e-mail verificado e ausência do comportamento de domínio único.
- [x] 5.2 Implementar organizações e memberships com papéis (`owner/admin/member`): criar organização atribuindo `owner` ao criador, resolver a organização ativa por membership em todas as rotas e recusar sem contexto/membership; verificar testes de isolamento A/B (IDs da outra organização → 404/403 genérico) e matriz de papéis da organização.
- [x] 5.3 Implementar convites por e-mail (token de alta entropia armazenado hasheado, uso único, expiração de 7 dias, aceite exige login com o e-mail convidado) respeitando `allowed_email_domains` da organização, decidindo e registrando o provedor de envio; verificar testes de aceite, expiração, reuso de token, e-mail divergente e domínio não permitido.
- [x] 5.4 Implementar squads e `squad_members` (papéis `lead/member`, arquivamento preservando histórico, saída de membro preservando participação passada); verificar testes da matriz squad×organização (member não administra, lead só na sua squad, arquivar não apaga histórico).
- [x] 5.5 Manter o mock de desenvolvimento atrás de `DEV_MOCK_AUTH` criando usuário + organização + squad padrão reutilizáveis, e recusando mock em produção; verificar login mock local fluindo até a criação de sala e tentativa equivalente em modo produção sendo recusada.

## 6. Retrospectiva escopada por organização/squad

- [x] 6.1 Vincular `salas` a `(organization_id, squad_id, facilitator_user_id)` e `participantes`/`cards` a usuários com snapshots preservados; validar no backend que `previous_room_id` é da mesma squad e que o streak só lê ações dessa squad; verificar testes de fluxo da retro migrados + casos novos (outra squad não ofertável, sem vínculo = streak neutro).
- [x] 6.2 Escopar todas as rotas REST e a emissão de ticket WebSocket ao contexto `(org, squad, user)`, negar entrada de não-membro e garantir que listagens/histórico/exportações só retornem a squad ativa; verificar testes negativos de outra squad/organização em REST e no ticket, e teste manual em tempo real com usuários de duas squads simultâneas sem vazamento de eventos.
- [x] 6.3 Entregar no frontend o mínimo necessário: seletor de squad no formulário de nova retrospectiva (oculto com squad única), contexto de organização/squad quando houver mais de uma, exibição de membros pelo nome/avatar da conta e telas mínimas de squads/convites para owner/admin; verificar no navegador com mock dev: bootstrap automático, criação de squad, convite, aceite e retrospectiva completa sem digitar identificação manual.

## 7. Deploy em produção e operação

- [x] 7.1 Provisionar o PostgreSQL na VM (serviço do sistema, escuta apenas em `127.0.0.1`, credenciais somente no `shared/.env` 600) e integrar `pg_dump` ao backup existente com retenção, mantendo o backup SQLite durante a transição; verificar `systemctl status`, backup gerado e restore do dump ensaiado num banco scratch da VM.
- [x] 7.2 Documentar no `deploy/README.md` o runbook da janela de manutenção (ordem exata, conferência de contagens, critérios de aborto/rollback) e atualizar `install.sh`/`deploy.sh`/`status.sh` para o novo serviço de banco; verificar revisão do runbook por dry-run somente leitura contra produção (contagens atuais conferidas).
- [x] 7.3 Executar a migração em produção na janela aprovada: backup SQLite → parar serviço → migrar dados → release nova → health check interno/público → smoke test das 6 etapas; verificar `/api/health` 200 interno e público, contagens pós-migração iguais às do item 7.2 e logs sem erros de conexão com o Postgres.
- [x] 7.4 Pós-deploy: provar o isolamento em produção com duas organizações de teste (positiva e negativa), observar logs/erros por um ciclo de uso real e registrar a checklist; verificar ausência de qualquer dado cruzado e decidir, em change separada, a aposentadoria do caminho SQLite e a remoção do fallback legado. **Concluída (2026-12-15):** isolamento A/B provado em produção (criar/listar/ler sala e ws-ticket escopados, cross-org 404, limpeza completa) e **ciclo de uso real observado** — login Google, criação de retrospectiva, squads operacionais (Pricing-Rede, ERP Comercial) e correções derivadas da validação publicadas; aposentadoria do SQLite decidida como entregável da Fase 2, em change própria.
