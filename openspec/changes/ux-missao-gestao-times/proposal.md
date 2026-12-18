## Why

Na Gestão de Times, a missão da squad é exibida como um subtítulo de 12px em cinza sob o título — hierarquia de rodapé para um texto de identidade. O líder troca de squad pelo seletor e avalia pessoas logo abaixo, mas o "porquê" daquela squad some ao bater o olho. Esta melhoria dá destaque à missão seguindo o padrão visual do sistema, sem mudar dados nem fluxos.

## What Changes

- A missão da squad selecionada deixa de ser subtítulo do cabeçalho e passa a ser exibida numa **faixa de destaque em largura total**, entre o cabeçalho (título + seletor + ação primária) e os chips de indicadores:
  - Ícone de bússola em círculo violeta suave, rótulo "MISSÃO DA SQUAD" em micro-caps violeta e o texto da missão em destaque legível (14px, peso médio, sem truncamento, largura máxima de leitura)
  - Fundo violeta muito suave com borda hairline, no idioma visual dos painéis existentes; paridade total em dark mode
  - Ao trocar de squad no seletor, a faixa atualiza junto com o contexto da tela
- Squad **sem missão**: a faixa aparece em tom neutro (sem cor de alerta), com ícone apagado e a orientação "Missão não definida — defina em Organização → Squads"
- A edição da missão continua na Organização (Gestão apenas apresenta) — nenhum backend, migration ou mudança de dados; mudança 100% de frontend (`TeamManagement.tsx`)

## Capabilities

### New Capabilities
- Nenhuma.

### Modified Capabilities
- `team-management`: a requirement do padrão visual da Gestão de times passa a exigir a faixa de destaque da missão (com os estados com/sem missão) em vez do subtítulo discreto sob o título

## Impact

- **Frontend:** apenas o bloco do cabeçalho em `src/components/TeamManagement.tsx` (remove o `<p>` da missão e insere a faixa); nenhum outro componente, hook ou API é tocado.
- **Spec:** delta MODIFIED em `team-management` (requirement do padrão visual + 2 cenários novos).
- **Sem impacto** em backend, banco, Organização (onde a missão é editada), cards de integrantes, perfil da pessoa ou demais telas.
