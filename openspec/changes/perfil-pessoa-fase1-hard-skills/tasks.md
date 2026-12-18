## 1. Banco de dados e serviço de domínio

- [x] 1.1 Migration 0003: tabela `person_skills` (`id`, `organization_id`, `person_id` FK → `persons` ON DELETE CASCADE, `kind` hard/soft, `name`, `level` com CHECK 1–3, timestamps) com índice único `(organization_id, person_id, kind, lower(name))`; espelhar no schema Drizzle e no registro de migrations
- [x] 1.2 `personDevelopmentService`: guard `assertCanManagePerson` (owner/admin da organização **ou** líder ativo da squad da ficha; ficha de outra organização → 404) e CRUD de skills do tipo `hard` com nome normalizado (trim), validação de nível {1,2,3} e erro amigável para duplicidade
- [x] 1.3 Rotas `GET/POST/PATCH/DELETE /organizations/:organizationId/persons/:personId/skills` no router de organização, com try/catch e mapeamento de `TenancyError` → status (padrão existente)

## 2. Testes de backend

- [x] 2.1 Suíte `personDevelopment.test.ts` (banco efêmero, padrão das suítes atuais): CRUD completo de Hard Skills com níveis, rejeição de nível inválido e de nome duplicado ignorando caixa/espaços
- [x] 2.2 Matriz de autorização: líder da squad da ficha e owner/admin leem/escrevem; líder de outra squad, membro comum e a própria pessoa vinculada recebem negação e nenhum dado é exposto; pessoa de outra organização é inexistente/negada
- [x] 2.3 Cascata e troca de gestão: excluir a ficha remove as skills; mover a ficha para outra squad transfere a gestão para o novo líder da squad da ficha

## 3. Frontend — tela de perfil e Hard Skills

- [x] 3.1 Componente `PersonProfile`: cabeçalho no padrão do sistema (avatar, nome, `#crachá`, badge de status, cargo · senioridade, e-mail, chips de stacks, squad da ficha) + botão voltar; abas-painel (Hard Skills ativa; Soft Skills, Pontos +/−, 1:1s, Eventos, PDI e Visão Geral desabilitadas com selo "em breve"), contadores apenas nas sessões entregues
- [x] 3.2 Aba Hard Skills: grade de cards (nome + chip de nível 1 Básico/2 Intermediário/3 Avançado), contador na aba, modal "Gerenciar Skills" com adicionar (nome+nível), editar e remover com confirmação; erros de duplicidade/validação exibidos no modal sem fechá-lo
- [x] 3.3 Navegação: estado interno de perfil no `App.tsx` (fora do menu principal) mantendo a `TeamManagement` montada/oculta para preservar squad/busca/filtro ao voltar; 👁 "Visualizar Perfil" do card passa a abrir o perfil via callback; remover o modo `view` do `IntegranteFormModal` (volta a `create|edit`, sem uso pela Organização/Gestão além de criar/editar)

## 4. Verificação

- [x] 4.1 `npm run lint` limpo, suíte completa verde (inclui a nova suíte) e `npm run build` OK
- [x] 4.2 Regressão manual no dev: abrir perfil pelo card (líder da squad), CRUD de Hard Skills com contadores, abas futuras "em breve" não editáveis, voltar preservando o contexto; usuário sem permissão não acessa (👁/API negados); modal criar/editar integrante continua funcionando na Gestão de Times e na Organização
- [ ] 4.3 Deploy somente mediante autorização separada do usuário; após deploy validado, arquivar a change sincronizando `person-development` e o delta de `team-management`
