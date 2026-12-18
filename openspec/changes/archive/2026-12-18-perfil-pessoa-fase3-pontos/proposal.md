## Why

Fases 1 e 2 entregaram Hard e Soft Skills no perfil da pessoa. A próxima sessão do roteiro é **Pontos +/−** (Pontos Fortes × Áreas de Atenção): observações curtas em duas colunas que o líder registra para enxergar, num olhar só, o que a pessoa tem de forte e onde ela precisa evoluir — insumo direto para o 1:1 e, depois, para o PDI.

## What Changes

- A aba **Pontos +/−** do perfil deixa de ser "em breve" e passa a ser funcional, com contador total de registros:
  - Duas colunas lado a lado no padrão visual do sistema: **Pontos Fortes** e **Áreas de Atenção**, cada uma com sua lista (com estado vazio próprio)
  - Cada ponto é um título curto (ex.: "Estudioso", "Prolixo") classificado como ponto forte ou área de atenção — sem nível
  - Modal **"Avaliar Pontos"** com adicionar (título + tipo), editar título/tipo (permite mover o ponto de uma coluna para a outra) e remover com confirmação; erros exibidos no modal sem fechá-lo
  - Título duplicado **dentro do mesmo tipo** para a mesma pessoa (ignorando caixa/espaços) rejeitado; o mesmo título pode existir como ponto forte e como área de atenção; tipo inválido e título vazio rejeitados
- Nova tabela `person_points` (migration 0004), com FK em cascata para a ficha — excluir a ficha apaga os pontos; mover a ficha passa a gestão ao líder da nova squad (mesma regra das sessões anteriores)
- Endpoints person-centric no mesmo padrão das skills: `GET/POST /organizations/:orgId/persons/:personId/points` e `PATCH/DELETE .../points/:pointId`, governados pelo mesmo guard de autorização do perfil
- Sessões Hard/Soft Skills permanecem intactas; 1:1s, Eventos, PDI e Visão Geral seguem "em breve"

## Capabilities

### New Capabilities
- Nenhuma. A capability `person-development` já existe (Fases 1 e 2).

### Modified Capabilities
- `person-development`: nova requirement da sessão Pontos +/− (duas colunas por tipo, CRUD completo com duplicidade por tipo) e ajustes nas requirements de navegação (três sessões funcionais) e de pertencimento à ficha (cenário de exclusão cobre também os pontos)

## Impact

- **Banco:** migration `0004_perfil_pessoa_pontos` — tabela `person_points` (`id`, `organization_id`, `person_id` FK CASCADE, `kind` strength/attention, `title`, timestamps) com índice único `(organization_id, person_id, kind, lower(title))`; espelho no schema Drizzle + journal. Aplicada automaticamente no boot/deploy (padrão existente).
- **Backend:** funções de pontos em `personDevelopmentService` reaproveitando `assertCanManagePerson`; rotas novas em `organizationRouter` com try/catch e `handleError` (padrão atual).
- **Frontend:** `PersonProfile` ganha a terceira aba funcional (estado/contadores dos pontos carregados na abertura, sessão em duas colunas, modal Avaliar Pontos). Nenhuma mudança em Gestão de Times/Organização.
- **Testes:** extensão da suíte `personDevelopment.test.ts` (CRUD dos dois tipos, duplicidade por tipo, mover de coluna, inválidos, matriz de autorização, cascata).
- **Sem impacto** em salas, temas ou nas sessões já entregues além da própria tela de perfil.
