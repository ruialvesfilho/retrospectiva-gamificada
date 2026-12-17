## Why

A tela Organização (`OrgAdminPanel`) empilha seis seções numa coluna única: formulários de criação no topo, hierarquia Organização→Tribo→Squad→Pessoa invisível (tribo é só sufixo de texto), gestão de pessoas escondida atrás de expansores por squad e três listas para reconciliar uma mesma pessoa (membro da organização, ficha e acesso à squad). Quem administra não consegue varrer saúde da estrutura — squads sem líder ativo, líderes sem ficha vinculada que não criam salas — sem expandir item a item.

## What Changes

- Layout master–detail: coluna de navegação com a árvore Tribo→Squads (busca, contadores, selo "Sem líder ativo") e detalhe da squad selecionada à direita.
- Tabela única de pessoas da squad (ficha + conta + acesso cruzados por `user_id`): avatar/nome/e-mail/cargo, chip de acesso (Líder/Membro), chip de vínculo (login vinculado / ficha não vinculada / sem ficha), status; busca e filtros por chip.
- Abas: **Squads e pessoas** (padrão), **Membros da organização** e **Convites** — cada uma com sua ação primária no topo.
- Criação deixa de ser formulário permanente: "Nova organização" vai ao seletor de organização; "Nova squad"/"Nova tribo" viram ações contextuais (botão por tribo, botão global, rodapé da árvore) abrindo modal; convite ganha aba própria com resultado inline.
- Indicadores no cabeçalho (tribos, squads, pessoas, líderes com ficha vinculada, atalhos de atenção).
- Ações destrutivas (arquivar/remover) saem da linha principal para menus ⋯, mantendo confirmação.
- Reusa 100% dos endpoints atuais; nenhuma mudança de API nesta fase.

## Capabilities

### New Capabilities
- `organization-admin`: composição e comportamento observável do painel de administração da organização (owner/admin) — navegação pela hierarquia, tabela unificada de pessoas, abas de membros/convites e criação sob demanda.

### Modified Capabilities
- Nenhuma: o comportamento de servidor (permissões, CRUD, convites) permanece o das specs existentes (`platform-tenancy`, `team-management`); esta mudança é apenas a apresentação no cliente.

## Impact

- Frontend: reescrita de `src/components/OrgAdminPanel.tsx` (mesmas props `organizationId`, `organizationName`, `organizations`, `tribes`, `squads`, `onClose`, `onOrganizationsChange`, `onSquadsChange`, `onTribesChange`, `onOrganizationRenamed`).
- Sem impacto em `server/`, banco ou APIs. Testes existentes devem continuar verdes; regressão visual no navegador (dev mock) cobrindo abas, seleção de squad, filtros e fluxos de criação/edição/arquivamento.
- Fora de escopo (fases futuras): drawer unificado "Adicionar pessoa" (Fase B), endpoint de vínculo de ficha existente e listagem de convites pendentes (Fase C).
