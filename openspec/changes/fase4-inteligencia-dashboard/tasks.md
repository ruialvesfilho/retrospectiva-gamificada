## 0. Backend — agregações e guardas

- [x] 0.1 Criar `server/services/intelligenceService.ts` com `getSquadIntelligence({ organizationId, squadId, actorUserId, from, to }, db?)` e `getOrganizationIntelligence({ organizationId, actorUserId, from, to }, db?)`: parsing/validação do período (padrão últimos 90 dias; `from > to` ou data inválida → erro de domínio legível), agregações SQL conforme D3 do design (realizadas por `closed_at` na janela, participantes por cerimônia/únicos, ações criadas×concluídas, membros atuais por squad como denominador), consolidação por somas brutas (nunca média de médias) incluindo squads ativas sem cerimônias no período.
- [x] 0.2 Rotas no `organizationRouter`: `GET /:organizationId/squads/:squadId/intelligence` com `requireSquadAdmin` (via serviço) e `GET /:organizationId/intelligence` restrita a owner/admin da organização; respostas JSON estáveis conforme design D5, sem escrita no banco.
- [x] 0.3 Testes em `server/services/intelligence.test.ts` (harness de DB efêmero): agregados por squad batendo com a fixture (realizadas só encerradas; média/taxa de participação; únicos; ações e taxa); período padrão e inválido; período vazio zerado; consolidação (totais = soma das squads, breakdown inclui squad sem cerimônias); guardas (membro comum e líder de outra squad → proibido na squad alheia; não-admin → proibido na consolidação; escopo de outra organização → 404).

## 1. Frontend — subseção Indicadores por squad

- [x] 1.1 Em `TeamManagement`, adicionar a alternância **Integrantes | Indicadores** compartilhando a squad selecionada e o escopo por papel existentes; criar o componente da seção de indicadores (arquivo próprio) com seletor de período por presets (30 dias, 90 dias padrão, 12 meses).
- [x] 1.2 Cards de KPI no padrão visual da Fase 3: Retrospectivas realizadas, Participação (média por cerimônia, taxa sobre membros atuais identificada como "base: membros atuais", participantes únicos) e Ações (criadas × concluídas com barra de proporção e taxa). Estados: carregando (busy desabilita presets), erro em `role=alert`, vazio amigável quando realizadas = 0. Buscar via endpoint da squad ao trocar squad/período; nenhum item novo no menu principal.

## 2. Frontend — visão consolidada da organização (owner/admin)

- [x] 2.1 Para owner/admin, oferecer dentro de Indicadores o modo **Visão da organização**: totais do período + lista/breakdown por squad ativa (incluindo zeradas), com filtro por squad aplicado sobre o breakdown (totais filtrados = squad selecionada). Para líder não-admin, o modo consolidado não é renderizado (a recusa real continua sendo do servidor).
- [x] 2.2 Verificar em navegador com mock dev: owner/admin alterna squad ↔ consolidado e filtra; líder de duas squads vê somente Indicadores das próprias squads e nunca o consolidado; erro de permissão forçado na API não vaza dados.

## 3. Verificação em navegador (três perfis + período vazio)

- [x] 3.1 Exercitar com líder (Clara — líder local): Indicadores da squad que lidera com números conferidos contra SQL local (salas encerradas no período, participantes, plano de ação); presets 30d/90d/12m recalculam; período sem cerimônias mostra estado vazio.
- [x] 3.2 Exercitar com owner/admin local e com membro comum (usuário descartável local, removido ao final): consolidado e filtro por squad corretos para owner/admin; membro comum continua sem Gestão de times no menu.

## 4. Gates e publicação

- [x] 4.1 Rodar `npm run lint`, `npm test` (suíte atual 69 testes + novos da inteligência) e `npm run build`; tudo deve passar sem regressões.
- [ ] 4.2 Publicar com `./script/release.sh "..." --deploy` (**somente mediante autorização explícita do operador**, como nas fases anteriores); sem migration. Verificar health interno/público.
- [ ] 4.3 Smoke somente-leitura em produção com a conta do operador: endpoint por squad (ERP Comercial/Pricing-Rede) responde com a estrutura esperada e `my_role` lead; endpoint consolidado responde para owner; contagens do banco inalteradas (nenhuma escrita). Sincronizar `tasks.md` no git ao concluir.
