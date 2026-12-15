## 0. Pré-condição e backend mínimo

- [x] 0.1 Arquivar a change `fase2-operacao-vendavel` (24/24 publicada em produção), sincronizando suas delta specs às principais; verificar `openspec list` sem changes ativas anteriores a esta.
- [x] 0.2 Incluir `my_role` (`lead | member | null`) no retorno de `listSquads`, via LEFT JOIN em `squad_members` filtrado pelo ator; verificar testes cobrindo líder, membro e não-membro da squad.
- [x] 0.3 Enriquecer `listSquadMembers` com `job_title`/`seniority` da ficha de Pessoa vinculada à conta em qualquer squad da organização (LEFT JOIN por `user_id` + organização, sem filtro de squad); verificar teste do cenário "líder com ficha em outra squad" e do caso sem ficha (nulos).
- [x] 0.4 Confirmar por inspeção de `server/db/schema.ts` que nenhuma FK referencia `persons`; implementar `DELETE /:organizationId/squads/:squadId/persons/:personId` no service (guarda `requireSquadAdmin`, escopo por organização+squad) e na rota; verificar testes: líder da squad exclui, líder de outra squad é negado, ficha de outra organização responde 404, conta e acessos preservados após a exclusão.

## 1. Shell de navegação e visibilidade

- [x] 1.1 Introduzir o estado de view no `App` (`retrospectives | organization | teams`, fora da sala) e a barra de menu horizontal abaixo do header, com item ativo destacado; sala continua imersiva e o retorno restaura a view anterior.
- [x] 1.2 Aplicar a visibilidade por perfil: Organização somente para owner/admin da org ativa; Gestão de times para owner/admin ou usuário com `my_role = 'lead'` em alguma squad ativa; nenhum item fora do perfil é renderizado.
- [x] 1.3 Estender o tipo `SquadSummary` no frontend com `my_role` opcional e repassar o necessário ao menu; verificar lint/build e exercício em navegador com os três perfis (owner, líder de duas squads, membro comum).

## 2. Seção Organização em destino próprio

- [x] 2.1 Mover a montagem do `OrgAdminPanel` do `RoomBrowser` para a view `organization` do shell, com as mesmas props e comportamento; remover o botão "Organização" e o estado `showAdminPanel` do lobby.
- [x] 2.2 Verificar em navegador com mock dev: lobby sem painel embutido continua criando/listando salas normalmente (seleção de organização/squad intacta) e a seção Organização exibe todas as funcionalidades atuais (organizações, tribos, squads, membros, convites).

## 3. Gestão de times — seleção de squad e leitura de integrantes

- [x] 3.1 Criar a seção Gestão de times com seletor de squad escopado por papel (owner/admin: todas as ativas; líder: somente as que lidera, incluindo múltiplas lideranças; arquivadas fora da lista), persistindo a seleção apenas em estado local.
- [x] 3.2 Implementar a tela Gestão de Integrantes (somente leitura nesta etapa): cabeçalho com missão da squad, total de integrantes e distribuição por senioridade (dedupe por `user_id` na fusão ficha+acesso); grade de cards com iniciais, nome, cargo, selo de status operacional, senioridade, `#badge_id`, data de contratação formatada (DD/MM/AAAA), chips de stack (vírgulas de `primary_stack`) e selos de situação (com acesso Líder/Membro, tem conta sem acesso, sem login, sem cadastro de pessoa) — incluindo cargo/senioridade vindos de ficha em outra squad.
- [x] 3.3 Verificar em navegador com mock dev: squad com os quatro casos de situação, líder de duas squads alternando seleção, e contadores conferidos contra o banco local.

## 4. Integrantes — criar, editar, excluir e acessos

- [x] 4.1 Criar o componente de modal de integrante (padrão D6 do design: overlay, grade rotulada, obrigatórios marcados, rodapé Cancelar/Salvar, erro no modal, ocupado desabilitando controles) servindo para criar e editar; campos: nome*, e-mail*, squad pré-selecionada (travada na edição), cargo, senioridade, ID crachá, data de contratação (`input[type=date]`), status operacional, stack principal e vínculo opcional com conta existente com preenchimento automático (nome/e-mail sempre; cargo/senioridade da ficha vinculada quando houver), excluindo das opções contas já vinculadas a fichas desta squad.
- [x] 4.2 Plugar o modal: criar via `POST persons` (+ conceder acesso via `POST members` quando vinculado e a opção estiver marcada) e editar via `PATCH persons`; recarregar a lista ao salvar e exibir erros do backend (unicidade/validação) dentro do modal sem fechá-lo.
- [x] 4.3 Ações por card com confirmação e rótulos distintos: Editar (abre o modal), Dar acesso / Remover acesso (ações sobre `squad_members`), Excluir ficha (novo endpoint do grupo 0, com texto de confirmação deixando claro que conta e acessos são preservados); verificar cada ação e os cancelamentos em navegador com mock dev.

## 5. Padrão de formulários no painel Organização

- [x] 5.1 Migrar os formulários inline do `OrgAdminPanel` (nova organização, nova squad, tribos, convite e edições inline) para o padrão visual do D6 (rótulos por campo, grade/espaçamentos consistentes, placeholders com exemplos), sem alterar endpoints, validações nem fluxos.
- [x] 5.2 Verificar em navegador com mock dev o exercício completo do painel (criar tribo/squad, renomear, convidar, alterar papel de membro) após a migração visual.

## 6. Gates e publicação

- [x] 6.1 Rodar `npm run lint`, `npm test` (suíte atual + novos testes dos grupos 0.2–0.4) e `npm run build` verdes; verificar contagem de testes ≥ baseline pós-Fase 2.
- [x] 6.2 Exercício final em navegador com mock dev cobrindo os três perfis (owner, líder de duas squads, membro comum) nas três seções do menu e no CRUD de integrantes.
- [x] 6.3 Publicar com `./script/release.sh "..." --deploy` (sem migration; backend aditivo); verificar `/api/health` interno e público (`database: postgres`) e logs sem erros.
- [x] 6.4 Smoke em produção: menu com visibilidade correta para a conta do operador (owner + líder de Pricing-Rede e ERP Comercial), Gestão de Integrantes das duas squads conferida contra o banco, nenhuma sala criada/alterada; verificar contagens de base inalteradas ao final.
