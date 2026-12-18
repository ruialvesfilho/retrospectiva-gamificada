## Why

A Fase 1 entregou a tela de perfil da pessoa com a sessão Hard Skills funcional e a tabela `person_skills` já preparada para os dois tipos (`kind` hard/soft, índice único por tipo). A sessão Soft Skills é a próxima fatia do roteiro do perfil: mesmas regras de nível e gestão, agora para as competências comportamentais — sem nova migration e reaproveitando o guard de autorização existente.

## What Changes

- A aba **Soft Skills** do perfil da pessoa deixa de ser "em breve" e passa a ser funcional, com contador de registros:
  - Lista de cards nome + nível (1 Básico, 2 Intermediário, 3 Avançado), no mesmo padrão visual da Hard Skills
  - Modal "Gerenciar Soft Skills" com adicionar (nome + nível), editar e remover (com confirmação), erros exibidos no modal sem fechá-lo
  - Nome duplicado **dentro das Soft Skills** (ignorando caixa/espaços) rejeitado; nível inválido rejeitado
  - O mesmo nome pode existir como Hard Skill e como Soft Skill da mesma pessoa (duplicidade é avaliada por tipo)
- As rotas de skills passam a aceitar o tipo da competência (`kind`): consulta/remoção via query e criação/edição via corpo; omitido, o padrão continua sendo `hard` (retrocompatível com a Fase 1). Tipo inválido é rejeitado (400)
- A sessão Hard Skills permanece funcional e suas listas/contadores são independentes das Soft Skills
- Demais sessões (Pontos +/−, 1:1s, Eventos, PDI, Visão Geral) seguem "em breve", sem leitura/escrita

## Capabilities

### New Capabilities
- Nenhuma. A capability `person-development` já existe (criada na Fase 1).

### Modified Capabilities
- `person-development`: nova requirement da sessão Soft Skills (CRUD completo por tipo, com duplicidade avaliada dentro do tipo) e ajuste da requirement da tela de perfil para refletir duas sessões funcionais (Hard e Soft Skills), com as demais ainda "em breve"

## Impact

- **Backend:** `server/routes/organizationRouter.ts` repassa `kind` ao serviço (o serviço e a migration 0003 já suportam os dois tipos — nenhuma migration nova). Nenhuma alteração de autorização: o mesmo guard da Fase 1 (`assertCanManagePerson`) governa os dois tipos.
- **Frontend:** `src/components/PersonProfile.tsx` generaliza o estado por tipo de competência (listas e contadores independentes), ativa a aba Soft Skills e parametriza o modal Gerenciar por sessão.
- **Testes:** extensão da suíte `personDevelopment.test.ts` com CRUD de Soft Skills, isolamento entre tipos, duplicidade por tipo, tipo inválido e a mesma matriz de autorização.
- **Sem impacto** em salas, temas, Organização ou Gestão de Times além da própria tela de perfil.
