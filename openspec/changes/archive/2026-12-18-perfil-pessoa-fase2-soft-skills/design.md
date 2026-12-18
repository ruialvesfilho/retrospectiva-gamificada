# Design — Fase 2: Soft Skills no perfil da pessoa

## Contexto

A Fase 1 entregou a tela de perfil (`PersonProfile`) com a sessão Hard Skills funcional e preparou o terreno para esta fase:

- Migration `0003_perfil_pessoa_skills`: coluna `kind` com CHECK `hard|soft` e índice único `(organization_id, person_id, kind, lower(name))` — duplicidade já é por tipo no banco.
- `personDevelopmentService`: `listPersonSkills/createPersonSkill/updatePersonSkill/deletePersonSkill` já recebem `kind` (default `hard`), com `normalizeKind` rejeitando valores fora de `hard|soft` (400) e o guard `assertCanManagePerson` aplicado em todas as operações.
- O que falta é só a borda: as rotas ainda não repassam `kind` e o frontend só conhece um tipo.

## Decisões

### 1. Rotas repassam `kind` sem quebrar a Fase 1
- `GET /skills?kind=soft` (omitido → `hard`, comportamento atual)
- `POST /skills` com `kind` no corpo (omitido → `hard`)
- `PATCH /skills/:skillId` com `kind` no corpo (omitido → `hard`)
- `DELETE /skills/:skillId?kind=soft` (omitido → `hard`)
- `kind` inválido cai no `normalizeKind` do serviço → 400 "Tipo de competência inválido." (sem validação nova no router)
- Nenhuma migration nova; nenhum endpoint novo.

### 2. Frontend generaliza por tipo, sem duplicar componente
`PersonProfile` passa a ter aba ativa (`hard` | `soft`) e:
- Estado por tipo: `{ hard: PersonSkill[], soft: PersonSkill[] }` carregado na abertura (dois GETs em paralelo), para os dois contadores aparecerem corretos sem esperar a troca de aba. Erro de carregamento continua por página (primeira falha exibida), como hoje.
- Rótulos por sessão: Hard Skills → "Competências Técnicas" / botão "Gerenciar Skills"; Soft Skills → "Competências Comportamentais" / botão "Gerenciar Soft Skills". Cards, chips de nível e o modal Gerenciar são os mesmos, parametrizados pelo tipo ativo (título do modal e label do campo "nova competência" acompanham a sessão).
- Toda escrita envia o `kind` da sessão ativa e atualiza apenas a lista daquele tipo.
- `futureTabs` perde "Soft Skills" (restam Pontos +/−, 1:1s, Eventos, PDI, Visão Geral como "em breve").

### 3. Autorização e cascata inalteradas
O guard existente já governa os dois tipos (ele não olha `kind`), e a FK com cascata já apaga os dois tipos ao excluir a ficha. A Fase 2 só prova isso com testes para `soft`.

## Testes

Estender `server/services/personDevelopment.test.ts` (mesma suíte efêmera):
1. CRUD de Soft Skills: criar "Comunicação" nível 3 → listar `soft` a retorna; listar `hard` **não** a retorna (isolamento); editar nível/nome; remover.
2. Duplicidade por tipo: mesma Soft Skill com caixa/espaços diferentes → 409; mesmo nome como Hard Skill e Soft Skill coexistem (201 nos dois).
3. `kind` inválido rejeitado (400) em listar/criar.
4. Autorização para `soft`: líder da squad da ficha e owner/admin leem/escrevem; líder de outra squad, membro comum e a própria pessoa recebem 403.
5. Cascata: excluir a ficha remove também as Soft Skills.

Regressão manual no dev: CRUD nas duas sessões com contadores independentes, Hard Skills intactas ao gerir Soft Skills, modal de erros (duplicidade) sem fechar, voltar à Gestão de Times preservando contexto.

## Fora de escopo

- Pontos +/−, 1:1s, Eventos, PDI e Visão Geral (fases seguintes, uma change por sessão).
- Qualquer mudança em Organização, Gestão de Times ou no modal de ficha.
