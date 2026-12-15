## Why

As cerimônias já geram os dados de gestão — salas encerradas, participantes por sala e plano de ação com conclusão — mas nada os transforma em informação: para saber se a squad está fazendo retrospectiva com cadência, se o time participa e se as ações saem do papel, o líder (ou o dono da organização) precisa garimpar sala a sala. A tese do produto (Organização -> Tribo -> Squad -> Pessoa) prevê o módulo **INTELIGÊNCIA** para fechar esse ciclo: os dados das CERIMÔNIAS viram leitura executiva por squad e por organização, sem nenhuma coleta nova.

## What Changes

- Nova capacidade `ceremony-intelligence`: indicadores calculados sob demanda a partir das retrospectivas existentes, por período selecionável:
  - **Retrospectivas realizadas**: cerimônias encerradas da squad no período.
  - **Participação**: média de participantes por cerimônia realizada, taxa média sobre os membros atuais com acesso à squad e participantes únicos no período.
  - **Ações**: criadas nas cerimônias do período × concluídas, com taxa de conclusão.
- A seção **Gestão de times** ganha a subseção **Indicadores**, ao lado de Integrantes, respeitando a squad selecionada:
  - O **líder** vê somente os indicadores das squads que lidera (somente leitura — indicador é derivado, não cadastrável).
  - **Owner/admin** veem também a **visão consolidada da organização** (totais + breakdown por squad), com filtro por squad.
  - Membro comum da organização continua sem acesso à Gestão de times, como hoje.
- Período selecionável por presets (30 dias, 90 dias — padrão — e 12 meses); período vazio/sem cerimônias mostra estado vazio amigável, sem erro.
- Backend aditivo: endpoints de leitura de inteligência (por squad e consolidado da organização) reutilizando os papéis atuais (`requireSquadAdmin`/admin da organização). **Nenhuma migration** — apenas consultas/agregações sobre `salas`, `participantes` e `plano_acao` existentes.

### Non-goals

- Temas recorrentes/comentários qualitativos das retrospectivas e evolução temporal comparativa (séries históricas) — fora da v1, aprovados apenas como direção futura.
- Métricas de sentimento (ROTI) ou de votação.
- Cadastro manual/edição de indicadores pelo líder: os números são sempre derivados das cerimônias; o que o líder cadastra/edita/exclui continua sendo o já existente na Gestão de Integrantes.
- Exportação (PDF/CSV), alertas/notificações e benchmarks entre organizações.
- Novo item de menu: o dashboard vive dentro de Gestão de times, sem entrada própria na navegação principal.
- Mudanças de permissões: reutiliza exatamente os papéis da Fase 3.

## Capabilities

### New Capabilities

- `ceremony-intelligence`: indicadores de cerimônias (realizadas, participação e ações) por squad e consolidados da organização, por período, derivados das retrospectivas existentes.

### Modified Capabilities

- `team-management`: Gestão de times passa a incluir a subseção Indicadores, com a mesma seleção de squad da tela de Integrantes e a visão consolidada da organização restrita a owner/admin.

## Impact

- **Backend**: novo serviço de inteligência (`server/services/intelligenceService.ts`) com agregações SQL sobre `salas`/`participantes`/`plano_acao` e contagem atual de membros por squad; dois endpoints GET em `organizationRouter` (por squad e consolidado). Sem migration, sem escrita.
- **Frontend**: `TeamManagement` ganha as abas Integrantes | Indicadores, seletor de período (presets) e cards de KPI no padrão visual existente; a visão consolidada aparece apenas para owner/admin. Nenhum item novo no menu principal.
- **Testes**: suíte nova do serviço de inteligência com fixtures (agregações por squad/período, totais da organização, guardas de papel e período inválido/vazio).
- **Compatibilidade**: mudança aditiva — nenhum comportamento atual de Integrantes, permissões ou do fluxo de retrospectivas é alterado.
