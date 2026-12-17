## Context

`OrgAdminPanel.tsx` (873 linhas) é um painel único em coluna: criação de organização/squad no topo, listas de organizações, tribos, squads (com expansor "Membros e pessoas" contendo lista unificada + form de adicionar membro + form de cadastrar pessoa), membros da organização e convite no fim. Todos os dados e mutações já existem via API; o problema é composição. O painel é montado em `App.tsx` quando a aba Organização está ativa e o usuário é owner/admin da organização atual.

## Goals / Non-Goals

**Goals:**
- Hierarquia Organização→Tribo→Squad→Pessoa visível e navegável (master–detail).
- Uma linha por pessoa com estado (acesso/vínculo/status) legível por chips.
- Indicadores de saúde e atalhos de atenção derivados dos dados já carregados.
- Zero mudança de comportamento de servidor/API.

**Non-Goals (fases futuras):**
- Drawer unificado "Adicionar pessoa" (Fase B) — nesta fase os formulários de adicionar membro e cadastrar pessoa são mantidos, apenas realocados para modais/área da aba da squad.
- Vincular ficha existente a login (requer endpoint novo) e listar convites pendentes (endpoint novo).
- Qualquer mudança em `TeamManagement` (visão do líder).

## Decisions

- **Manter o componente único e os handlers atuais.** A reescrita é de JSX/estado de apresentação (aba ativa, squad selecionada, busca/filtros, modal aberto), reutilizando `request`, `run`, `loadMembers`, `loadSquadDetails` e todos os handlers de CRUD. Isso minimiza risco de regressão funcional.
- **Abas simples por estado local** (`structure | members | invites`) em vez de rotas — o painel já é uma "página" interna via `mainView` em `App`.
- **Seleção de squad por estado local**, inicializada na primeira squad não arquivada (ou respeitando uma seleção anterior válida); a árvore carrega contadores de `squadMembers`/`persons` já buscados por squad sob demanda — para contadores antes do clique, buscar detalhes de todas as squads ativas ao montar (N pequeno na prática; aceitável) ou exibir contadores apenas após o carregamento preguiçoso. Decisão: carregar detalhes de todas as squads não arquivadas em paralelo ao montar/atualizar a lista, pois a tela é administrativa e de baixo tráfego.
- **Chips de estado** derivados: acesso = squad_member por user_id (lead/member) ou cruzamento pessoa↔conta; vínculo = pessoa com `user_id` (vinculada) / conta sem pessoa (sem ficha) / pessoa com `user_id` mas sem squad_member correspondente (ficha não vinculada no sentido conta-sem-ficha-ligada — usar os três casos já computados hoje: `access`, `personsWithAccountOnly`).
- **Menus ⋯** com estado local (`openMenuKey`), fechando ao clicar fora/selecionar; confirmações mantêm `window.confirm` já existente.
- **Modais de criação customizados leves** (overlay + card) no padrão visual zinc já usado, com foco inicial no primeiro campo.
- **Responsivo:** em telas estreitas a árvore vira lista no topo e o detalhe abaixo (grid 1 coluna), preservando seleção.

## Risks / Trade-offs

- Contadores da árvore exigem N buscas (members+persons por squad): mitigado pelo tamanho típico (admin, poucas squads) e por cache em estado após cada mutação existente.
- Regressão de fluxos nos formulários realocados: mitigada mantendo os mesmos handlers/estados de formulário e cobrindo no checklist de regressão manual.
- Arquivo grande continua único; decomposição em subcomponentes internos ao arquivo é aceitável se ajudar a leitura.

## Migration Plan

Deploy padrão do projeto (release.sh com gates na VM). Rollback = release anterior via `deploy/rollback.sh`. Sem migração de dados.
