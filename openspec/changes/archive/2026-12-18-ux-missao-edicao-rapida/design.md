# Design — Fase B: edição rápida da missão na faixa da Gestão de Times

## Contexto

A mudança anterior trocou o subtítulo da missão por uma faixa de destaque somente leitura. Esta Fase B adiciona a edição inline nessa faixa, reaproveitando tudo que já existe:

- **API:** `PATCH /organizations/:orgId/squads/:squadId` → `updateSquad` já é parcial (aplica só os campos presentes), com guard `requireSquadAdmin` (owner/admin ou líder da squad), `mission` com trim + teto de 500 + vazio→`null`. A Organização envia nome+tribo+missão; aqui basta `{ mission }`.
- **Dados na tela:** as squads chegam por prop (`squads`) do `App` e são filtradas localmente (`managedSquads`); a faixa lê `selectedSquad.mission`.
- **Padrão de ação discreta:** os cards da Gestão revelam ações circulares no hover/focus (sempre visíveis em touch) — o lápis da faixa segue a mesma regra.

## Decisões

### 1. Lápis na faixa, com os dois estados
- Botão circular discreto (`Pencil`, 13px) no canto direito do bloco de texto, `title="Editar missão"` + `aria-label="Editar missão da squad"`, revelado por `group-hover`/`group-focus-within` em telas `lg` e sempre visível abaixo disso (`opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100`), reaproveitando a classe de hover actions já usada nos cards.
- Visível **também no estado neutro** (sem missão): é o caminho para definir a missão sem sair da tela. No estado neutro o lápis usa o tom zinc; com missão, violeta no hover como os demais ícones de ação.

### 2. Edição inline substituindo o parágrafo
- Estado local: `editingMission` (bool), `missionDraft` (string), `missionError` (string|null), `missionBusy` (pode reusar o `busy` da tela — preferência: `busy` existente, para travar seletor/CTA durante o save como nas demais ações).
- Ao abrir: `missionDraft = selectedSquad.mission ?? ''`, erro limpo. Campo: `<textarea rows={2}>` com `inputClass` do sistema, `aria-label="Missão da squad"`, placeholder "Descreva a missão da squad…", autofocus.
- Abaixo do campo: linha com erro (se houver, `role="alert"` em rosé, como os alertas do sistema) + **Salvar** (primário violeta, igual ao de adicionar integrante) e **Cancelar** (ghost/borda). Salvar desabilitado enquanto `busy`.
- Cancelar: fecha a edição, limpa erro/rascunho, nada é enviado.

### 3. Salvar: endpoint existente + atualização imediata dupla
- `PATCH .../squads/:id` com `{ mission: draft.trim() || null }` usando o `request` já existente do componente (Bearer + erro padronizado).
- Sucesso: sai da edição **e** atualiza a faixa na hora com override local (`missionOverride: { squadId, mission }` — a faixa exibe o override quando ele é da squad selecionada), porque as squads vêm por prop e só recarregam via contexto; em seguida chama `onContextChanged?.()` (nova prop opcional, repassada pelo `App` com o mesmo `setContextVersion` da Organização) para sincronizar a fonte — a Organização passa a mostrar o mesmo texto sem reload manual.
- Erro: `missionError` recebe a mensagem do servidor (`err.message`) e a edição **permanece aberta** com o rascunho intacto (mesma filosofia dos modais).

### 4. Troca de squad descarta o rascunho
- O efeito que já acompanha `selectedSquadId` (seleção inicial/manutenção) também fecha a edição e limpa erro/rascunho ao trocar de squad — nunca salvar a missão de um contexto no outro.

### 5. Sem mudanças de backend/spec de API
Nenhuma migration, rota ou guard novo. A suíte atual já cobre `updateSquad` parcial e sua autorização; esta change é presentacional sobre endpoint existente.

## Verificação

- `npm run lint`, suíte completa verde (backend intocado) e `npm run build`
- Regressão manual no dev: squad **com** missão → lápis (hover e teclado), editar e salvar (faixa atualiza na hora; conferir o mesmo texto na Organização), cancelar não persiste, salvar vazio volta ao estado neutro; squad **sem** missão → definir pela faixa; trocar de squad com edição aberta descarta; dark mode e viewport estreito
- Deploy somente com autorização separada; arquivar sincronizando o delta de `team-management`

## Fora de escopo

- Editar nome/tribo na Gestão (continua na Organização); qualquer mudança no endpoint ou na política de autorização; atalhos de edição em outras telas
