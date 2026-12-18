# Design — Fase 3: Pontos +/− no perfil da pessoa

## Contexto

O perfil já tem duas sessões funcionais (Hard/Soft Skills) sobre a tabela `person_skills` da migration 0003. Pontos +/− é um dado de outra natureza: títulos curtos sem nível, separados em dois tipos (ponto forte × área de atenção) exibidos em duas colunas. Por isso ganha tabela própria — `person_points` — em vez de sobrecarregar a `kind` de skills com valores novos.

## Decisões

### 1. Banco: migration 0004 `person_points`
- Colunas: `id` text PK, `organization_id` FK → organizations CASCADE, `person_id` FK → persons CASCADE, `kind` text CHECK (`strength`|`attention`), `title` text, `created_at`/`updated_at` (mesmo padrão da 0003)
- Índice único `(organization_id, person_id, kind, (lower(title)))` — duplicidade por tipo, consistente com skills
- Índice `(organization_id, person_id, kind)` para listagem por coluna
- Espelho em `server/db/schema.ts` (`personPoints`) + entrada idx 4 no journal de migrations

### 2. Serviço: pontos no mesmo módulo, mesmo guard
Em `personDevelopmentService` (ao lado das skills, reaproveitando `assertCanManagePerson`):
- Tipos: `PersonPointKind = 'strength' | 'attention'`, `PersonPointRecord`, inputs de criar/atualizar
- `listPersonPoints(org, person, actor, kind?, db?)` — sem `kind`, retorna todos (o frontend separa por coluna); com `kind`, filtra. Ordena por `lower(title)`
- `createPersonSkill` análogo: `createPersonPoint` (título normalizado trim/colapsa espaços/máx. 80 — mesmo teto das skills; `kind` default `strength`; inválido → 400 "Tipo de ponto inválido."; 23505 → 409 amigável)
- `updatePersonPoint`: busca por id+org+pessoa (sem filtro de tipo, pois o tipo pode mudar), aplica `title`/`kind` fornecidos; não encontrado → 404
- `deletePersonPoint`: DELETE … RETURNING por id+org+pessoa; não encontrado → 404

### 3. Rotas person-centric (padrão das skills)
- `GET /organizations/:orgId/persons/:personId/points?kind=` (omitido → todos)
- `POST .../points` `{ title, kind }` → 201 `{ point }`
- `PATCH .../points/:pointId` `{ title?, kind? }` → `{ point }`
- `DELETE .../points/:pointId` → 204
- Todas com `requireAuth` + `requireOrganizationContext` + try/catch → `handleError`

### 4. Frontend: terceira aba, duas colunas, modal Avaliar Pontos
`PersonProfile` hoje tem `activeKind: 'hard'|'soft'`. A Fase 3 generaliza a aba ativa para `'hard' | 'soft' | 'points'`:
- Na abertura, carrega também os pontos (GET `/points` sem filtro) em `pointsByKind: { strength: [], attention: [] }`; contador da aba Pontos = soma dos dois tipos
- Sessão: título "Pontos Fortes e Áreas de Atenção" + botão violeta "Avaliar Pontos"; duas colunas (grid 2) — Pontos Fortes (tons esmeralda, ícone Plus/TrendingUp) e Áreas de Atenção (tons rosé, ícone TriangleAlert/Eye) — cada uma com lista de títulos (cards compactos/chips no padrão das skills) e estado vazio próprio ("Nenhum ponto forte cadastrado ainda." / "Nenhuma área de atenção cadastrada ainda.")
- Modal **Avaliar Pontos**: formulário de adicionar (título + select de tipo), linhas agrupadas por tipo com chip do tipo, editar (título + tipo — mover de coluna), remover com `window.confirm`; erros no modal sem fechar; `busy` compartilhado como nas skills
- Escrita atualiza apenas o tipo afetado; ao trocar o tipo na edição, o ponto sai da lista antiga e entra na nova (contador total inalterado)
- `futureTabs` perde "Pontos +/−" (restam 1:1s, Eventos, PDI, Visão Geral). Trocar de aba continua limpando aviso/erro de página.

### 5. Autorização, cascata e pertencimento
Nenhuma regra nova: o guard existente governa os pontos (não olha o tipo) e a FK CASCADE apaga os pontos ao excluir a ficha. Os testes provam para os dois tipos.

## Testes

Estender `server/services/personDevelopment.test.ts`:
1. CRUD dos dois tipos: criar/listar (todos e por tipo)/editar/remover; editar trocando o tipo move o ponto; isolamento entre `strength`/`attention` e em relação às skills
2. Duplicidade por tipo (409), mesmo título nos dois tipos (201), tipo inválido (400), título vazio (400), ponto inexistente (404)
3. Autorização dos pontos: líder da ficha/owner OK; líder de outra squad, membro e a própria pessoa 403; outra organização 404
4. Cascata: excluir a ficha remove os pontos (e as skills das fases anteriores)

Regressão manual no dev: adicionar ponto forte e área de atenção com contadores, mover de coluna pela edição, remover com confirmação, duplicidade no modal sem fechar, abas futuras "em breve", voltar preservando o contexto; limpeza dos dados de teste ao final.

## Fora de escopo

- 1:1s, Eventos, PDI e Visão Geral (fases seguintes, uma change por sessão)
- Níveis/escalas nos pontos (são títulos livres, como no modelo de referência) e qualquer mudança nas sessões de skills
