## Why

A faixa de missão da Gestão de Times (entrega anterior) resolveu a leitura, mas revelou o próximo atrito: para ajustar uma palavra na missão, o líder precisa sair da Gestão, ir à Organização, abrir a edição da squad e voltar. A Fase B elimina esse desvio com edição rápida inline na própria faixa — mesmo padrão de hover do sistema, sem modal novo.

## What Changes

- A faixa da missão ganha um **botão de lápis** (padrão hover/focus dos cards da Gestão: aparece ao passar o mouse ou focar; sempre visível em touch), acessível tanto com missão definida quanto no estado neutro — ou seja, também **define** a missão de uma squad que ainda não tem uma
- Ao clicar, o texto vira um **campo de edição inline** (textarea) com Salvar/Cancelar no lugar do parágrafo:
  - Salvar persiste pelo endpoint já existente de atualização da squad (`PATCH` parcial só com `mission` — o backend já aceita, com trim, teto de 500 caracteres e vazio = limpar a missão) e a faixa reflete o novo texto de imediato
  - Cancelar (ou trocar de squad com a edição aberta) descarta o rascunho sem persistir nada
  - Erro ao salvar é exibido dentro da própria faixa, sem sair da edição
- Autorização inalterada: o endpoint já exige owner/admin ou líder da squad — exatamente quem enxerga a Gestão daquela squad. Nenhuma mudança de backend, banco ou Organização; mudança 100% de frontend (`TeamManagement.tsx` + uma prop opcional no `App.tsx`)

## Capabilities

### New Capabilities
- Nenhuma.

### Modified Capabilities
- `team-management`: a requirement do padrão visual da Gestão passa a exigir a edição inline da missão na faixa (lápis, salvar/cancelar, vazio limpa, erro na faixa, troca de squad descarta o rascunho)

## Impact

- **Frontend:** `TeamManagement.tsx` (estado de edição da faixa + override otimista do texto exibido + chamada ao callback de recarga de contexto) e `App.tsx` (passa o `onContextChanged` existente para a Gestão, o mesmo já usado pela Organização).
- **Backend/banco:** nenhum — reaproveita `updateSquad` parcial e seu guard (`requireSquadAdmin`), já cobertos pela suíte atual.
- **Sem impacto** na edição completa da squad na Organização (continua existindo para nome/tribo/missão) nem nas demais telas.
