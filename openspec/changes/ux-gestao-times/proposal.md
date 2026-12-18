## Why

A Gestão de Times ainda usa o layout antigo de cards: título divergente da navegação ("Gestão de Integrantes (Membros)"), missão e totais em cards grandes, grade de cards que não escala para squads de ~50 pessoas, botões de ação (incluindo o destrutivo "Excluir ficha") repetidos por card e um vocabulário de situação em frase longa ("Com acesso · Líder · ficha noutra squad…") diferente dos chips adotados na Organização remodelada. A mesma pessoa é lida de duas formas em telas irmãs.

## What Changes

- Adoção do padrão visual da Organização como **padrão do sistema**: cabeçalho com seletor de contexto + CTA primário violeta, chips de indicadores/alertas clicáveis, abas em estilo painel, tabela única com chips de estado, ações em menu ⋯ e criação/edição em modal.
- Título passa a "Gestão de times" (igual à navegação); missão da squad vira subtítulo do cabeçalho; totais e distribuição por senioridade viram chips no cabeçalho.
- Lista de integrantes em **tabela única** (Pessoa · Acesso · Login/ficha · Status) reutilizando exatamente os chips da Organização: Líder/Membro/Sem acesso e Login vinculado / ⚠ Ficha não vinculada / Ficha noutra squad (nome) / Sem login / Sem ficha. Cargo, senioridade, crachá, contratação e stacks viram meta discreta da célula Pessoa.
- Busca textual e filtros (Todas / Líderes / Ficha não vinculada / Sem acesso) com contadores fiéis aos chips, usando as mesmas definições corrigidas na Organização: "Sem acesso" = sem `squad_members` ativo; "Ficha não vinculada" = vínculo com login ausente na organização (ficha sem login ou conta sem ficha), **excluindo** quem tem ficha vinculada em outra squad.
- Ações por linha no menu ⋯ (Editar ficha, Cadastrar ficha quando aplicável, Dar acesso, Remover acesso, Excluir ficha separada em vermelho); destrutivos fora da linha principal, sempre com confirmação.
- Seletor de squad vira botão com menu (nome + papel do usuário), no padrão do seletor de organização.
- Aba Indicadores e o modal de integrante são preservados; **nenhuma mudança de API**.

## Capabilities

### New Capabilities
- Nenhuma.

### Modified Capabilities
- `team-management`: o requisito "Gestão de Integrantes da squad" passa a exigir a apresentação em tabela única com o vocabulário de chips do padrão do sistema, busca/filtros com contadores coerentes e ações por menu — mantendo missão, total/distribuição por senioridade, os quatro casos da lista unificada e o tratamento da ficha em outra squad.

## Impact

- Frontend: reescrita do JSX de `src/components/TeamManagement.tsx` (mesmas props `token`, `organizationId`, `squads`, `isOrgAdmin`); handlers (`load`, `grantAccess`, `removeAccess`, `deletePerson`, modal via `IntegranteFormModal`) e endpoints inalterados.
- Sem impacto em `server/` ou banco; suíte atual deve continuar verde. Regressão manual no navegador (dev) cobrindo troca de squad, filtros, menu de ações, modal criar/editar e aba Indicadores.
- Fora de escopo: mudanças em `SquadIntelligence`, no `IntegranteFormModal` e no painel Organização.
