## 1. Banco de dados e serviço de domínio

- [x] 1.1 Migration 0004 `person_points` (`id`, `organization_id`, `person_id` FK → `persons` ON DELETE CASCADE, `kind` strength/attention com CHECK, `title`, timestamps; índice único `(organization_id, person_id, kind, lower(title))` e índice por pessoa/tipo); espelhar no schema Drizzle e no journal de migrations
- [x] 1.2 Serviço de pontos em `personDevelopmentService` reaproveitando `assertCanManagePerson`: listar (todos ou por tipo), criar (título normalizado, tipo validado), atualizar (título e/ou tipo — mover de coluna) e remover, com erro amigável para duplicidade por tipo
- [x] 1.3 Rotas `GET/POST /organizations/:organizationId/persons/:personId/points` e `PATCH/DELETE .../points/:pointId` no router de organização, com try/catch e mapeamento de `TenancyError` → status (padrão existente)

## 2. Testes de backend

- [x] 2.1 Estender `personDevelopment.test.ts`: CRUD de pontos dos dois tipos (criar/listar todos e por tipo/editar/remover) com isolamento entre `strength`/`attention` e em relação às skills
- [x] 2.2 Duplicidade e validações: duplicado dentro do tipo → 409; mesmo título nos dois tipos coexiste; editar trocando o tipo move o ponto de coluna; tipo inválido e título vazio → 400; ponto inexistente → 404
- [x] 2.3 Autorização e cascata para pontos: líder da squad da ficha e owner/admin leem/escrevem; líder de outra squad, membro comum e a própria pessoa → 403; pessoa de outra organização → 404; excluir a ficha remove os pontos

## 3. Frontend — aba Pontos +/−

- [x] 3.1 `PersonProfile`: aba ativa generalizada (`hard`|`soft`|`points`), pontos carregados na abertura com contadores por tipo e total na aba, remoção de "Pontos +/−" da lista de abas "em breve"
- [x] 3.2 Sessão em duas colunas (Pontos Fortes × Áreas de Atenção) com listas e estados vazios próprios + modal "Avaliar Pontos" (adicionar título+tipo, editar título/tipo, remover com confirmação; erros no modal sem fechá-lo; atualizações refletem na hora nas colunas e no contador)

## 4. Verificação

- [x] 4.1 `npm run lint` limpo, suíte completa verde (inclui a extensão da suíte do perfil) e `npm run build` OK
- [x] 4.2 Regressão manual no dev: adicionar ponto forte e área de atenção com contadores, mover de coluna pela edição, remover com confirmação, duplicidade rejeitada no modal, skills intactas, abas futuras seguem "em breve", voltar preservando o contexto da Gestão de Times; limpar dados de teste ao final
- [ ] 4.3 Deploy somente mediante autorização separada do usuário; após deploy validado, arquivar a change sincronizando o delta de `person-development`
