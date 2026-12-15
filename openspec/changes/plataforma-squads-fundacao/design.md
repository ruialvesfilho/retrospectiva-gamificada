# Design — Fase 0 (desenho) + Fase 1 (fundação multi-tenant)

> Este documento é o registro da **Fase 0**. Ele foi escrito antes de qualquer
> alteração de código: a base atual (SQLite, auth por domínio único, deploy)
> permanece intacta até a aprovação explícita do plano de implementação
> derivado dele. Motivação e escopo: ver `proposal.md`. Requisitos:
> ver `specs/*/spec.md` desta change.

## Context

Estado atual relevante (verificado no código):

- **Processo único** Express + `server.ts`; WebSocket (`server/wsManager.ts`)
  com clientes e tickets em `Map` em memória. Não há escala horizontal hoje —
  aceitável nesta fase, com decisão registrada abaixo.
- **Persistência** em SQLite via `node:sqlite` **síncrono** (`server/database.ts`);
  o tipo `DatabaseSync` atravessa `roomService`, `boardService`,
  `reportService` e `wsManager` (dezenas de assinaturas). Toda chamada de
  serviço é síncrona.
- **Identidade** é e-mail verificado do Google validado contra um único
  `ALLOWED_DOMAIN` de ambiente (`server/config.ts`, `server/auth.ts`); o JWT
  carrega `{name, email, avatar, domain}`. Não existe entidade usuário.
- **Participação** é desnormalizada por sala: `participantes(email, name,
  avatar)` por `sala_id`; o "dono" da sala é `salas.facilitator_email`.
- **Dados atuais:** produção foi esvaziada intencionalmente em 2026-12-11
  (0 salas) e possui backup restaurável; o banco dev local tem poucas salas.
  Isso reduz drasticamente o risco da migração — mas o plano **não** depende
  dessa janela: o script de migração é genérico e conferido por contagens.
- **Deploy:** release imutável por symlink + systemd + health check, com
  rollback de release (`deploy/deploy.sh`, `deploy/rollback.sh`) e backup
  SQLite (`deploy/backup.sh`). O Postgres precisa se encaixar nesse maquinário.

## Goals / Non-Goals

**Goals:**

- Modelar `Organização → Squad → Pessoa` de forma reutilizável pelos módulos
  futuros (pessoas/skills, 1:1, PDI, cerimônias), sem construí-los agora.
- Garantir isolamento entre organizações por construção (toda consulta
  escopada) e provar esse isolamento com testes automatizados.
- Trocar a persistência para PostgreSQL com o menor risco operacional,
  mantendo a retrospectiva funcionando e a suíte atual verde.
- Deixar caminhos claros para escala quando ela for necessária (sem
  implementá-la agora).

**Non-Goals:**

- Billing, planos e limites comerciais.
- Qualquer feature do SLabs além do cadastro mínimo de pessoas/squads
  (sem skills, férias, 1:1, feedback, PDI, métricas).
- Redis, múltiplas instâncias, filas e qualquer escala horizontal.
- Importar código, dependências ou telas do projeto SLabs (React 18/Tailwind 3
  dele não entram; o conceito é reimplementado na stack atual).
- Alterar comportamento visível da retrospectiva (fluxo, etapas, temas,
  textos, tempo real) além do exigido pelo novo vínculo sala↔squad.

## Decisions

### D1. Isolamento: banco compartilhado, `organization_id` obrigatório, escopo na camada de acesso

Todas as tabelas principais terão `organization_id NOT NULL` (nas filhas, via
`salas` + filtros de junção — ver D5). **Nenhuma** consulta de negócio roda sem
contexto de organização resolvido a partir da membership do usuário;
repositórios recebem o `orgId` explicitamente e filtram sempre.

Alternativas rejeitadas nesta fase:

- *Schema ou banco por organização:* isolamento máximo, porém custo
  operacional e de migração alto para o estágio atual (organizações de 1–200
  pessoas). Reavaliar apenas para clientes enterprise regulados.
- *Postgres Row-Level Security já no dia 1:* excelente defesa em profundidade,
  mas exige sessão/usuário dedicado por request e depuração mais complexa.
  Fica como evolução registrada (ver Open Questions), não como pré-requisito.

### D2. Identidade global de usuário + memberships por organização

- `users`: uma conta por pessoa. E-mail normalizado (minúsculas, `unique`),
  nome de exibição e avatar (chave do catálogo atual). Criada no primeiro
  login bem-sucedido ou ao aceitar um convite.
- `auth_identities`: `(provider, provider_subject) → user_id` (Google `sub`
  hoje). Desacopla login de revendas futuras (e-mail/magic link, Microsoft).
- `organization_memberships`: `(org_id, user_id, role, joined_at, left_at)`,
  `role ∈ {owner, admin, member}`. `unique(org_id, user_id)` entre ativos.
- `invitations`: `(org_id, squad_id?, email, org_role, squad_role?,
  token_hash, expires_at, accepted_at, accepted_by_user_id)`. Token aleatório
  de alta entropia, armazenado **hasheado**, uso único, expiração curta
  (7 dias). Reenvio revoga o anterior.
- O `ALLOWED_DOMAIN` global **sai**. Cada organização pode declarar
  `allowed_email_domains[]` (vazio = convite também fora de domínio);
  convites continuam sendo a via de entrada. O JWT passa a carregar `user_id`
  (os campos atuais de perfil são mantidos por compatibilidade transitória).
- **Dev mock:** quando `DEV_MOCK_AUTH=true`, o login mock cria/reusa um
  usuário dev e uma organização dev + squad padrão, para o fluxo local de
  retrospectiva continuar igual ao de hoje. Em produção, mock permanece
  desligado (comportamento atual preservado).

### D3. Papéis em dois níveis (organização × squad)

| Ação | owner | admin | squad lead | member |
|---|---|---|---|---|
| Administrar memberships/convites da org | ✅ | ✅ | ❌ | ❌ |
| Criar/renomear/arquivar squads | ✅ | ✅ | ✅ (de sua org) | ❌ |
| Criar sala e facilitar retro da squad | ✅ | ✅ | ✅ (sua squad) | ✅ (sua squad) |
| Participar de retro da squad | ✅ | ✅ | ✅ | ✅ |
| Ver histórico da squad | ✅ | ✅ | ✅ | ✅ (sua squad) |

`owner` é papel da membership na organização; `lead` é papel do vínculo
pessoa↔squad (`squad_members.squad_role ∈ {lead, member}`). Ser "lead" não
concede nada fora da sua squad.

### D4. Persistência: PostgreSQL + Drizzle, serviços assíncronos

- **PostgreSQL** (mesma VM, escutando apenas em `127.0.0.1`, conexão via
  `DATABASE_URL` no `shared/.env`, modo 600, nunca versionada).
- **Drizzle ORM + `pg`**: leve, tipado, SQL próximo, migrations versionadas em
  SQL gerado e revisável. Alternativas: Prisma (mais abstração e peso de
  runtime; time já trabalha com SQL explícito) e `pg` puro (viável, mas perde
  tipagem de schema/migrations). A escolha é reversível: o acesso fica atrás
  de repositórios por agregado (`RoomRepository`, `UserRepository`, …).
- **Assincronia:** os serviços passam a `async` (o driver PG é assíncrono).
  Isso toca `roomService`, `boardService`, `reportService`, `wsManager`
  (broadcasts viram `await` com tratamento de erro por cliente) e os testes
  (chamadas com `await`; assertions inalteradas). É o maior custo técnico da
  fase e está dimensionado nas tasks como etapa própria, antes das features.

### D5. Modelo de dados (núcleo da Fase 1)

Novos agregados:

- `organizations(id, name, slug unique, allowed_email_domains text[],
  created_at, archived_at)`
- `users(id, email unique, name, avatar, created_at)`
- `auth_identities(id, user_id FK, provider, provider_subject unique(provider, subject))`
- `organization_memberships(id, org_id FK, user_id FK, role, joined_at, left_at)`
- `squads(id, org_id FK, name, created_at, archived_at)`
- `squad_members(id, org_id FK, squad_id FK, user_id FK, squad_role,
  joined_at, left_at)` — `left_at` preserva histórico de ex-membros.
- `invitations(...)` conforme D2.

Alterações nos agregados existentes:

- `salas` ganha `organization_id NOT NULL`, `squad_id NOT NULL`,
  `facilitator_user_id NOT NULL`. `previous_room_id` continua, com validação
  de mesma squad no backend.
- `participantes` ganha `user_id` (e `squad_member_id` quando aplicável),
  mantendo `name`/`avatar` como **snapshot** para exibição histórica.
- `cards` ganha `author_user_id`, mantendo snapshot `author_name/avatar`
  (necessário para anonimato posterior e leitura histórica).
- Tabelas filhas (`cards`, `clusters`, `votos`, `plano_acao`, `roti_votos`,
  `kudos`, `power_ups`) **não** ganham `organization_id` próprio: pertencem à
  org através de `salas`, e todos os repositórios filtram por `sala_id`
  já escopado + conferem `organization_id` nas junções. Índices compostos
  `(organization_id, squad_id, created_at)` em `salas` e
  `(org_id, user_id)` nos vínculos.

### D6. Contexto de organização nas APIs e no tempo real

- Requests autenticadas resolvem a organização por membership: o cliente
  envia a organização ativa (header `x-organization-id`); o servidor valida a
  membership ativa e só então executa. Sem contexto ou sem membership → 403
  genérico (sem revelar existência de dados).
- O ticket WebSocket passa a ser emitido já vinculado a
  `(user_id, org_id, room_id)`; conexão fora da squad é recusada na emissão.
- Frontend: seletor mínimo de organização/squad (aparece só quando >1),
  seletor de squad no formulário de nova retrospectiva (ausente quando o
  usuário tem uma única squad), lista de membros da squad e tela mínima de
  convites para owner/admin. Nenhuma tela nova além disso nesta fase.

### D7. Migração de dados: big-bang com ensaio (não dual-write)

Dada a janela atual (produção vazia) e o volume dev pequeno, a migração é
**big-bang em janela de manutenção curta**, com ensaio obrigatório:

1. Backup SQLite prévio (`deploy/backup.sh` atual) + dump da cópia dev.
2. Ensaio completo em ambiente descartável: subir Postgres, rodar migrations,
   executar o script de migração, conferir contagens e rodar a suíte.
3. Em produção: parar o serviço, backup, migrar, subir a release nova,
   health check, smoke test de uma retrospectiva completa.
4. Rollback: release anterior (symlink) + restauração do arquivo SQLite
   pré-migração (mantido intacto e fora do Postgres durante a transição).

Dual-write/dual-read foi rejeitado: dobra a complexidade justamente na camada
que está sendo trocada e atrasaria o benefício. Organização dev inicial é
criada a partir do domínio corporativo atual, com o usuário operador como
owner; salas legadas sem squad são atribuídas a uma squad "Legada" da
organização (ou descartadas na janela, se o operador preferir — decisão no
ensaio, registrada nas tasks).

### D8. O que fica para depois (e por quê)

- **Redis/escala horizontal:** o estado em memória (tickets, clientes,
  `oauthStates`) continua válido com 1 processo. Quando houver >1 instância,
  tickets/clients migram para Redis pub/sub — desenhado, não implementado.
- **RLS no Postgres:** evolução de segurança pós-fundação (D1).
- **Subdomínios por organização:** slug já existe no modelo; a rota por
  subdomínio é decisão de produto posterior.
- **Hospedagem do Postgres:** nesta fase, Postgres na mesma VM (custo zero,
  operação conhecida). Banco gerenciado é decisão comercial futura.

## Risks / Trade-offs

- [Refatoração síncrono→assíncrono quebra comportamentos sutis (timers, broadcasts)] → Etapa dedicada nas tasks, suíte completa verde a cada passo, nenhuma feature nova junto da troca; smoke test manual do fluxo de 6 etapas antes do deploy.
- [Vazamento entre organizações por uma consulta sem filtro] → Repositórios exigem `orgId`; revisões de código com checklist de escopo; testes de isolamento negativos (ID de outra org → 404) em todas as rotas novas e alteradas; nenhum endpoint lista sem contexto.
- [Migração de dados perde registros] → Ensaio obrigatório em cópia real; conferência automática de contagens por tabela antes/depois; backups SQLite e PG pré-deploy; rollback testado no ensaio.
- [Janela de produção vazia fecha (usuários reais voltam a criar salas no SQLite)] → A janela é vantagem, não pré-requisito: o plano big-bang funciona com dados, apenas exigindo a janela de manutenção; se houver salas, a squad "Legada" (D7) as absorve.
- [Tokens de convite vazam em logs/e-mails] → Token hasheado no banco, uso único, expiração de 7 dias, nunca logado; aceite exige login com o e-mail convidado.
- [Postgres na VM vira ponto único de falha operacional] → Backup via `pg_dump` em `backups/` com retenção (junto ao backup atual), restore testado no ensaio; migração para banco gerenciado fica registrada como evolução comercial.
- [Escopo inchado (Fase 1 virar "a plataforma toda")] → Non-goals explícitos acima; qualquer item novo entra como change separada.

## Migration Plan

**Fase 0 (esta change, sem código de produto):** aprovar este desenho e as
specs delta. Nenhum arquivo fora de `openspec/changes/plataforma-squads-fundacao/`
é alterado.

**Fase 1 (implementação, em ordem):**

1. Infra de desenvolvimento: Postgres local (docker-compose apenas dev) +
   `DATABASE_URL`; Drizzle schema/migrations das tabelas novas e alteradas.
2. Repositórios assíncronos e conversão dos serviços/testes (sem mudança de
   comportamento observável) contra o Postgres vazio.
3. Script de migração SQLite→Postgres + ensaio com conferência de contagens.
4. Identidade/memberships/convites (backend + telas mínimas) e contexto de
   organização/squad (API, WebSocket, frontend).
5. Deploy: backup SQLite, parar serviço, migrar produção, release nova,
   health + smoke; rollback = release anterior + SQLite pré-migração.
6. Pós-deploy: verificação de isolamento entre duas organizações em produção
   (teste positivo/negativo) e remoção programada do caminho SQLite após um
   período de convivência saudável (change separada, se desejado).

**Rollback em qualquer etapa:** como a Fase 0 não altera a base atual e a
Fase 1 só troca a persistência num único deploy com backup, voltar significa
restaurar o symlink da release anterior e o arquivo SQLite — procedimento
já existente (`deploy/rollback.sh` + `deploy/restore.sh`).

## Critérios de aceite mensuráveis

1. **Desenho aprovado:** este `design.md` + specs revisados e validados por
   `openspec validate --strict`; zero arquivos de produto alterados pela Fase 0.
2. **Isolamento provado:** suíte com testes automatizados nos quais um usuário
   da organização A recebe 404/403 ao acessar squads, salas, membros e
   convites da organização B por ID adivinhado — todos verdes.
3. **Convite ponta a ponta:** convite criado por owner/admin → aceite com
   login Google do e-mail convidado → membership ativa com o papel correto →
   participação em retrospectiva da squad sem digitar identificação manual.
4. **Sem regressão da retrospectiva:** suíte atual completa verde (contagem de
   testes ≥ baseline de 50) e validação manual navegável do fluxo de 6 etapas
   no Postgres, em dev e em produção pós-deploy.
5. **Migração conferida:** relatório de contagens por tabela (antes/depois)
   idêntico para `salas, participantes, cards, clusters, votos, plano_acao,
   roti_votos, kudos, power_ups`; backups pré-migração presentes e restore
   ensaiado.
6. **Produção saudável:** release nova ativa, `/api/health` interno e público
   HTTP 200, serviço systemd ativo; rollback executado uma vez em ensaio e
   documentado para produção.

## Open Questions

- **RLS do Postgres (defesa em profundidade):** adotar já na Fase 1 ou como
  hardening posterior? Não muda specs nem o modelo de repositórios — pode ser
  decidido na implementação.
- **Provedor de envio dos convites por e-mail** (SMTP do provedor da VM vs.
  serviço transacional) e remetente: decisão operacional da Fase 1, sem
  impacto no comportamento especificado.
- **Postgres definitivo:** permanecer na VM ou migrar para banco gerenciado
  antes do primeiro cliente pagante? Decisão comercial posterior; o desenho
  não muda.
- **Destinos das salas legadas sem squad:** squad "Legada" automática ou
  descarte na janela de migração? Decidir no ensaio com dados reais dev/prod.
