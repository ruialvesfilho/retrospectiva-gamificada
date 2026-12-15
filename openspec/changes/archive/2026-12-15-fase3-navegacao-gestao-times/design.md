# Design — Fase 3: Navegação e Gestão de Times

## Contexto

Estado atual relevante (ver proposal.md para a motivação):

- `App.tsx` alterna entre dois estados — sala de retrospectiva (`activeRoomId`) e lobby (`RoomBrowser`). O painel de administração mora **dentro** do `RoomBrowser` (`showAdminPanel`), atrás do botão "Organização", visível quando `organizationRole` é owner/admin da org ativa.
- O contexto (organizações, squads ativas, tribos) é carregado por `loadContext` e distribuído por props. O payload de squads **não informa o papel do usuário na squad** — hoje o cliente não sabe quais squads o usuário lidera.
- Endpoints existentes reutilizáveis: `GET/POST /squads/:id/persons`, `PATCH .../persons/:personId` (guarda `requireSquadAdmin` — owner/admin **ou líder da squad**), `GET /squads/:id/members` (qualquer membro da organização lista), `POST/DELETE /squads/:id/members` (squad admin). **Não existe** exclusão de ficha de Pessoa.
- `listSquadMembers` devolve nome/e-mail/avatar/`squad_role`, mas não cargo/senioridade — esses dados hoje só são enriquecidos em `listOrganizationMembers` (join em `persons` pela conta, sem filtro de squad).
- A tela de referência do operador ("Gestão de Integrantes") foi fornecida como motivação visual: seletor de squad, missão em destaque, total com distribuição por senioridade, cards de integrantes e modal "Cadastrar Integrante" com campos em grade rotulada.

## Goals / Non-Goals

**Goals:**

- Navegação permanente por funcionalidades com visibilidade por perfil, sem quebrar o fluxo de retrospectivas (lobby e sala intactos).
- Seção Organização como destino próprio, reusando o painel atual.
- Gestão de times escopada pelo líder: seleção de squad, tela de integrantes no padrão visual da referência, CRUD completo de integrantes (criar/editar/excluir ficha; conceder/remover acesso) sobre os endpoints existentes + dois incrementos backend mínimos.
- Padrão de formulário em modal documentado no código e aplicado aos integrantes; demais formulários do painel migrados ao mesmo padrão ao final.

**Non-Goals:**

- Módulos de desenvolvimento/inteligência (botão "Governança" da referência, 1:1, PDI, feedback, métricas) — o menu é desenhado para recebê-los depois.
- Router com URLs/deep-linking por seção; biblioteca de UI nova; redesign do lobby ou da sala.
- Mudança de permissões do backend ou do modelo de dados (nenhuma migration).

## Decisions

### D1. Shell com estado de view no `App`, menu horizontal — sem router

- Novo estado `mainView: 'retrospectives' | 'organization' | 'teams'` no `App`, renderizado **somente fora da sala** (com `activeRoomId`, a sala continua imersiva como hoje; ao sair, retorna-se à view anterior). O lobby (`RoomBrowser`) vira o conteúdo da view `retrospectives`, sem o botão/painel embutidos.
- Menu em **barra horizontal** abaixo do header existente (itens: Retrospectivas, Organização, Gestão de times), cada item uma aba no padrão visual já usado (Tailwind, dark/light). Alternativa rejeitada: sidebar fixa — o lobby é uma coluna central larga (`max-w-7xl`) e a sala é imersiva; sidebar agora comprime ambos sem ganho. Seção nova no futuro = item novo na barra.
- Alternativa rejeitada: `react-router` — adiciona dependência e URLs para um problema de estado local; deep-link não é requisito. O estado de view vive em memória, como o restante do contexto (organização/squad já persistem em `localStorage`).

### D2. Visibilidade derivada de papéis reais, com `my_role` no payload de squads

- Visibilidade no cliente: **Organização** se `role` da org ativa é owner/admin; **Gestão de times** se owner/admin **ou** se existe squad ativa com `my_role = 'lead'`. Isso cobre a nota do operador: uma conta pode ser owner e líder de N squads — todas as suas lideranças derivam de `squad_members`.
- Para isso, `listSquads` passa a incluir `my_role` (`lead | member | null`), obtido por LEFT JOIN em `squad_members` filtrado pelo ator — campo **aditivo** no payload (clientes atuais o ignoram). O seletor da Gestão de times lista: owner/admin → todas as ativas; líder → somente `my_role = 'lead'`.
- O menu apenas espelha a visibilidade: toda mutação continua atrás das guardas existentes (`requireSquadAdmin` etc.). Esconder item de menu nunca é a fronteira de segurança.

### D3. Tela Gestão de Integrantes sobre os endpoints existentes, com lista unificada

- Ao selecionar a squad, a tela busca `GET .../persons` (fichas **desta** squad) e `GET .../members` (acessos), e funde as duas listas por `user_id` — o mesmo algoritmo da lista unificada da Fase 2, agora em cards.
- `listSquadMembers` passa a enriquecer cada membro com `job_title`/`seniority` da ficha vinculada **em qualquer squad da organização** (LEFT JOIN em `persons` por `user_id` + organização, sem filtro de squad — o índice único parcial de `user_id` garante no máximo uma ficha). É isso que impede o falso "sem cadastro de pessoa" para quem lidera várias squads mantendo a ficha numa só (squad principal, decisão da Fase 2 que não muda nesta fase).
- Cabeçalho: seletor de squad; card de missão (`squads.mission`, quando houver); total = pessoas únicas da lista fundida (dedupe por `user_id`, com fichas sem conta contando por `person.id`); distribuição por senioridade calculada no cliente a partir das fichas conhecidas (desconhecidas entram no total, não nos buckets).
- Card (padrão da referência, adaptado): iniciais em avatar circular, nome, cargo (`job_title`), selo de status operacional (`active` → "Disponível", `on_leave` → "Em licença", `terminated` → "Desligado"; sem ficha, o selo é a situação de acesso), selos de acesso (Líder/Membro, sem login, sem cadastro), linha `Senioridade · #badge_id · DD/MM/AAAA` (data convertida de ISO), chips de stack dividindo `primary_stack` por vírgulas (somente apresentação; o campo continua texto livre único).
- Rótulos de senioridade: `junior` Júnior, `mid` Pleno, `senior` Sênior, `staff` **Especialista** — liderança aparece como selo separado (`squad_role`), não misturada à senioridade (no modelo da referência "Especialista/Lead" juntava as duas coisas; aqui ficam ortogonais, como já é no backend).

### D4. Formulário de integrante: um modal para criar e editar

- Componente modal único (`IntegranteFormModal`) usado no "Adicionar integrante" e no "Editar" de cada card, seguindo o padrão definido em D6. Modo criar: POST persons (+ `POST members` opcional se "conceder acesso" marcado e conta vinculada). Modo editar: PATCH persons (campos da ficha; a squad de alocação fica travada na squad selecionada — trocar de squad é fora de escopo).
- Seleção de conta existente com preenchimento automático de nome/e-mail (+cargo/senioridade da ficha vinculada, via `listOrganizationMembers` já enriquecido na Fase 2) — comportamento entregue na Fase 2, reaproveitado aqui; contas já vinculadas a uma ficha **desta** squad são excluídas das opções.
- Ações por card, rotuladas sem ambiguidade: **Editar**, **Dar acesso**/**Remover acesso** (quando aplicável), **Excluir ficha** (confirmação own com texto explicando que conta/acessos são preservados). Excluir pessoa sem acesso continua possível pela mesma ação.
- Erros do backend (unicidade de e-mail/crachá/vínculo, validações) são exibidos no modal sem fechá-lo (padrão atual `run()`/error do painel, adaptado ao modal).

### D5. Exclusão de ficha: novo endpoint, hard delete da ficha

- `DELETE /:organizationId/squads/:squadId/persons/:personId` com a mesma guarda da criação (`requireSquadAdmin`), respondendo 404 para ficha de outra organização/squad conforme o padrão de `updatePerson`.
- Hard delete da linha em `persons`: nenhuma tabela referencia `persons` por FK (participações de retrospectiva referem-se a contas de usuário e guardam snapshots próprios), e "desligado" como conceito de RH já é modelado por `status = terminated` na edição. A conta, a membership da organização e os `squad_members` ficam intactos — a pessoa volta a aparecer como "sem cadastro de pessoa" se tiver acesso.
- Alternativa rejeitada: soft delete com nova coluna — schema novo para um registro administrativo cujo ciclo de vida já tem o estado `terminated`.

### D6. Padrão de formulários do produto (vale para as próximas telas)

Padrão a ser aplicado primeiro no modal de integrantes e depois nos demais formulários do painel Organização:

- **Modal:** overlay com blur, cartão centrado (`max-w-2xl`), cabeçalho com título + botão fechar (×), corpo em grade (`grid-cols-1 sm:grid-cols-2` com campo span quando necessário), rodapé à direita com **Cancelar** (neutro) e **Salvar** (primário), fechamento por ×/Cancelar/Esc, foco inicial no primeiro campo.
- **Campos:** rótulo visível acima do campo (pequeno, caixa-alta, espaçado), `*` em obrigatórios, placeholder com exemplo real ("Ex.: Desenvolvedor, PO"), `inputClass` existente como base visual (mesmos tokens dark/light), datas com `input[type=date]`, selects nativos estilizados como os inputs atuais.
- **Feedback:** erro por campo quando aplicável + faixa de erro geral no topo do modal (reaproveitando o padrão `role="alert"`/`role="status"` do painel), controles desabilitados durante o salvamento, avisos de sucesso via `notice` da seção ao fechar.
- Formulários inline que continuarem no painel (nova organização, tribo, convite) adotam os mesmos rótulos/grade/espaçamentos, sem virar modal nesta fase.

### D7. Seção Organização: migração sem reescrever o painel

`OrgAdminPanel` vira o conteúdo da view `organization` com as mesmas props (`token`, organizações, `organizationId`, squads, tribos, `onContextChanged`) — o `RoomBrowser` apenas deixa de montá-lo e perde o botão "Organização". A migração dos formulários internos ao padrão D6 acontece num grupo de tarefas final, sobre o componente já em destino próprio.

## Risks / Trade-offs

- [Visibilidade só no cliente vazar intenção de permissão] → Mitigação: o menu é apenas UX; toda rota continua guardada no backend (cenários de negação já cobertos nos testes de tenancy).
- [Contagem/distribuição divergir entre ficha e acessos] → Mitigação: dedupe explícito por `user_id` na fusão e buckets só sobre senioridades conhecidas; coberto por teste da lógica de fusão/contagem se extraível, senão exercícios em navegador com missões/totais conferidos contra o banco.
- [Hard delete de ficha com referência futura] → Mitigação: na implementação, antes do endpoint, confirmar por inspeção do schema que nenhuma FK referencia `persons`; o cenário de teste garante conta/acessos preservados.
- [Regressão no lobby ao extrair o painel] → Mitigação: `RoomBrowser` perde apenas o botão e a montagem do painel; `loadContext` e criação de salas não mudam. Exercício completo do lobby (criar sala, selecionar org/squad) no gate final.
- [`my_role` no payload de squads quebrar clientes atuais] → Mitigação: campo aditivo e anulável; tipo `SquadSummary` passa a declará-lo opcional no frontend.

## Migration Plan

1. Arquivar `fase2-operacao-vendavel` (sincroniza as delta specs às principais) — pré-condição registrada na proposal.
2. Implementar na ordem das tarefas: backend mínimo (`my_role`, enriquecimento de `listSquadMembers`, `DELETE` de pessoa) → shell/menu e visibilidade → seção Organização em destino próprio → Gestão de times/Integrantes (leitura) → modal criar/editar e ações por card → padrão de formulários nos demais formulários do painel.
3. Gates locais (lint, testes, build) e exercício em navegador com mock dev (usuário líder em duas squads + owner) antes de qualquer publicação.
4. Deploy normal (`release.sh --deploy`, sem migration). Rollback: release anterior via `deploy/rollback.sh` — o backend aditivo é compatível com o frontend antigo.
