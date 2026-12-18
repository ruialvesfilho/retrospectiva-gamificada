## 1. Backend — rotas aceitam `kind`

- [x] 1.1 `organizationRouter`: repassar `kind` ao serviço nas 4 rotas de skills — GET e DELETE via query (`?kind=`), POST/PATCH via corpo (`body.kind`), omitido = `hard` (retrocompatível); sem migration nova (a 0003 já cobre `soft`) e sem novo endpoint

## 2. Testes de backend

- [x] 2.1 Estender `personDevelopment.test.ts`: CRUD de Soft Skills (criar/listar/editar/remover) com isolamento entre tipos (listar `hard` não retorna `soft` e vice-versa)
- [x] 2.2 Duplicidade por tipo: nome duplicado dentro das Soft Skills (ignorando caixa/espaços) → 409; mesmo nome como Hard Skill e Soft Skill da mesma pessoa coexistem; `kind` inválido → 400
- [x] 2.3 Autorização e cascata para `soft`: líder da squad da ficha e owner/admin leem/escrevem; líder de outra squad, membro comum e a própria pessoa → 403; excluir a ficha remove também as Soft Skills

## 3. Frontend — aba Soft Skills

- [x] 3.1 `PersonProfile` generalizado por tipo: aba ativa (`hard`|`soft`), estado/listas e contadores independentes por tipo (carregamento das duas listas na abertura), remoção de "Soft Skills" da lista de abas "em breve"
- [x] 3.2 Sessão Soft Skills no mesmo padrão visual: título "Competências Comportamentais", grade de cards nome+nível, estado vazio, botão e modal "Gerenciar Soft Skills" parametrizados pelo tipo ativo (adicionar/editar/remover com confirmação; erros no modal sem fechá-lo; escritas enviam `kind`)

## 4. Verificação

- [x] 4.1 `npm run lint` limpo, suíte completa verde (inclui a extensão da suíte do perfil) e `npm run build` OK
- [x] 4.2 Regressão manual no dev: CRUD nas duas sessões com contadores independentes, Hard Skills intactas ao gerir Soft Skills, duplicidade dentro da sessão rejeitada no modal, abas futuras seguem "em breve", voltar preservando o contexto da Gestão de Times
- [ ] 4.3 Deploy somente mediante autorização separada do usuário; após deploy validado, arquivar a change sincronizando o delta de `person-development`
