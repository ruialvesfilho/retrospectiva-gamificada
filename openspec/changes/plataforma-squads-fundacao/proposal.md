## Why

O Retrospectivapp nasceu para uso pessoal com um único domínio corporativo, um único banco SQLite e participantes identificados apenas por e-mail dentro de cada sala. Para virar um produto vendável como SaaS multi-tenant para PMEs de tecnologia — com a retrospectiva como primeiro módulo de uma plataforma de gestão de squads (conceito do SLabs reimplementado sobre esta base, sem importar seu código) — é necessária uma fundação de organizações, usuários reais, squads e papéis antes de qualquer feature comercial.

Esta change cobre **somente a Fase 0 (desenho) + Fase 1 (fundação técnica)** dessa jornada. A retrospectiva atual deve continuar funcionando em produção durante toda a transição.

## What Changes

- **Fase 0 — Desenho (sem alteração de código):** modelo conceitual `Organização → Squad → Pessoa`, matriz de papéis/permissões, regra de isolamento entre organizações, estratégia de migração SQLite → Postgres e critérios de aceite mensuráveis, registrados nesta change (`design.md`).
- **Fase 1 — Fundação multi-tenant:**
  - Introdução de **organizações** como fronteira de isolamento de dados (toda entidade principal passa a pertencer a uma organização).
  - Introdução de **usuários reais** (conta única por pessoa, login Google mantido, acesso por vínculo/convite — **BREAKING**: remoção do bloqueio por um único `ALLOWED_DOMAIN` de ambiente; organizações podem declarar domínios permitidos).
  - Introdução de **squads** e **memberships com papel** (owner, admin, squad lead, membro) como cadastro mínimo reutilizável pelos módulos futuros.
  - **Salas de retrospectiva passam a pertencer a uma squad** de uma organização; participantes passam a ser vinculados a usuários/memberships, não mais apenas nome/e-mail digitados por sala (**BREAKING** no modelo de dados e nas APIs internas).
  - Substituição do SQLite (`node:sqlite` síncrono) por **PostgreSQL com migrations versionadas**, atrás de uma camada de acesso a dados; os dados existentes são migrados com backup prévio e verificação de contagens.
  - Manutenção, sem regressão, do fluxo atual de retrospectiva (criar sala, etapas, tempo real via WebSocket, encerramento, listagem e exclusão pelo facilitador), dos temas e dos testes existentes.
- **Explicitamente fora de escopo:** billing/pagamentos, 1:1, feedbacks, PDI, skills, férias/ausências, métricas de tribo, integrações (calendário, Slack, Jira), SSO/SAML, Redis/escala horizontal e importação do código do SLabs.

## Capabilities

### New Capabilities

- `platform-tenancy`: organizações como fronteira de isolamento, criação de organização, memberships e papéis, e garantia de que nenhum dado vaze entre organizações.
- `identity-access`: conta de usuário reutilizável entre organizações, autenticação Google e acesso por convite/vínculo, substituindo o domínio único de ambiente.
- `squad-directory`: cadastro mínimo de squads e seus membros (pessoas vinculadas a usuários), reutilizável pela retrospectiva e por módulos futuros.

### Modified Capabilities

- `retrospective-workflow`: salas passam a pertencer a uma organização/squad; participantes são membros vinculados; histórico, retrospectiva anterior e streak são calculados dentro da mesma squad.

## Impact

- **Banco de dados:** nova infraestrutura PostgreSQL (local/dev e VM), migrations versionadas, script de migração a partir do SQLite atual com backup (`deploy/backup.sh`) e conferência de contagens por tabela; `server/database.ts` e a assinatura `DatabaseSync` dos serviços (`roomService`, `boardService`, `reportService`, `wsManager`) são substituídos por acesso via repositórios/ORM.
- **Autenticação e configuração:** `server/config.ts` perde o `ALLOWED_DOMAIN` global; `server/auth.ts` e rotas de auth passam a resolver acesso por membership/convite; `DEV_MOCK_AUTH` permanece apenas para desenvolvimento.
- **Tempo real:** tickets e conexão WebSocket passam a carregar o contexto de organização/squad do usuário (estado continua em memória nesta fase, processo único).
- **Frontend:** contexto mínimo de organização/squad selecionado, cadastro básico de squad/membros e convites; telas da retrospectiva mantêm comportamento e textos atuais.
- **Deploy/operação:** `deploy/install.sh`/`deploy.sh` passam a prever PostgreSQL na VM, variável de conexão via `.env` (nunca versionada), backup do Postgres além do SQLite durante a transição e rollback documentado.
- **Testes:** suíte atual (50 testes) continua verde; novos testes cobrem isolamento entre organizações, papéis e vínculo sala↔squad.

## Critérios de aceite (resumo)

Critérios completos e mensuráveis estão nas specs delta e na seção final do `design.md`. Em resumo, a change está concluída quando:

1. O desenho da Fase 0 está aprovado no `design.md` (modelo, papéis, isolamento, migração) sem nenhuma alteração prévia na base atual.
2. Duas organizações de teste coexistem sem que nenhum usuário visualize ou acesse dados (salas, membros, convites) da outra — provado por testes automatizados de isolamento.
3. Um usuário convidado entra com Google, é vinculado a uma organização/squad e participa de uma retrospectiva completa sem digitar nome/e-mail manualmente.
4. A retrospectiva atual funciona sem regressão no PostgreSQL (fluxo ponta a ponta validado em navegador e suíte completa verde).
5. Dados pré-migração são conferidos por contagem (salas, cards, votos, ações, participantes) antes/depois, com backup restaurável disponível.
6. Produção é atualizada com health check OK e rollback documentado/executável.
