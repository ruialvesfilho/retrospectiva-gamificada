# Tasks — Fase B: edição rápida da missão na faixa da Gestão de Times

## 1. Frontend — edição inline da missão

- [x] 1.1 Em `TeamManagement.tsx`: botão de lápis na faixa da missão (padrão hover/focus dos cards, sempre visível em touch; presente também no estado neutro) com `title`/`aria-label` "Editar missão da squad"
- [x] 1.2 Em `TeamManagement.tsx`: modo de edição inline na faixa — textarea pré-preenchido (placeholder "Descreva a missão da squad…"), Salvar/Cancelar, estado `busy` travando a tela durante o save e erro inline (`role="alert"`) mantendo a edição aberta; cancelar e trocar de squad descartam o rascunho; salvar envia `PATCH { mission: trim || null }` pelo endpoint existente e atualiza a faixa de imediato via override local + `onContextChanged?.()`
- [x] 1.3 Em `App.tsx`: passar `onContextChanged={() => setContextVersion((v) => v + 1)}` à Gestão de Times (mesmo callback da Organização), com a prop opcional em `TeamManagement` para não quebrar outros usos

## 2. Verificação e entrega

- [x] 2.1 Gates: `npm run lint`, suíte completa verde (endpoint intocado) e `npm run build`
- [x] 2.2 Regressão no dev: squad com missão — editar pelo lápis (hover e teclado), salvar atualiza a faixa na hora e o mesmo texto aparece na Organização, cancelar não persiste, salvar vazio limpa (faixa volta ao neutro); squad sem missão — definir a missão pela faixa; trocar de squad com edição aberta descarta o rascunho; dark mode e viewport estreito
- [x] 2.3 Deploy somente após autorização separada; marcar esta tarefa ao concluir e arquivar a change sincronizando o delta de `team-management`
