# RetroLabs — Sprint Retrospective Gamificada

Aplicação web em tempo real para condução de **Sprint Retrospectives gamificadas** para times de engenharia, com sincronização instantânea via **WebSockets**, persistência local em **SQLite 3** (`data/retrospective.db`), autenticação corporativa restrita por domínio (**Google OAuth 2.0 + JWT**) e fluxo guiado em 6 etapas.

---

## Principais Funcionalidades

- **Acesso Corporativo & Presença em Tempo Real:**
  - Validação de domínio corporativo no servidor (`ALLOWED_DOMAIN`) antes da emissão do JWT.
  - Suporte a **Google OAuth 2.0** em produção e **Modo Mock (`DEV_MOCK_AUTH=true`)** para testes locais.
  - Seleção de nome de exibição e avatar tech/geek, com detecção instantânea de conexão/desconexão via WebSocket e status (`idle`, `typing`, `ready`).
- **Criação de Salas, Convites e Streak (Combo XP):**
  - O facilitador cria a sala após o login, escolhe o tema da missão, configura o limite de votos por participante e pode vincular uma sprint anterior para ativar o multiplicador de XP (**Streak/Combo**) caso o plano de ação anterior tenha sido concluído.
  - Compartilhamento rápido via botão **Convidar**, que gera link direto (`/?room=<id>`).
- **6 Temas Dev-Friendly:**
  1. **Deploy & Produção** (`✅ Build Passing`, `🐛 Bugs & Hotfixes`, `⚠️ Tech Debt`, `⚡ Refatoração`)
  2. **RPG / Dungeon Crawler** (`🛡️ Buffs`, `☠️ Debuffs`, `🧪 Poções & Loot`, `⚔️ Próxima Quest`)
  3. **Pit-Stop F1** (`🏎️ Volta Rápida`, `🛑 Bandeira Amarela`, `🔧 Ajuste de Telemetria`)
  4. **Clássico Ágil** (`🟢 O que foi bom`, `🟡 O que pode melhorar`, `🎯 Plano de ação`)
  5. **Cidade Livre** (`🏁 Missões Concluídas`, `🚨 Batidas e Fugas`, `🕶️ Informantes`, `💼 Próximo Assalto`) — hook **Nível de Procura** de 1 a 5 estrelas
  6. **Reino Cogumelo** (`🪙 Moedas Coletadas`, `🐢 Casco de Tartaruga`, `🍄 Cogumelos 1-Up`, `🟢 Cano para o Próximo Mundo`) — hook **Vidas & Cogumelos 1-Up**
- **Fluxo Sincronizado em 6 Etapas:**
  1. **Lobby & Check-in ("Commit da Sprint"):** Termômetro de bateria (0–100%), resumo em formato `git commit -m "..."` e mural de **Kudos**.
  2. **Coleta de Percepções (Escrita Silenciosa):** Privacidade aplicada no servidor — outros participantes veem apenas placeholders até o facilitador avançar de fase.
  3. **Leitura e Agrupamento:** Revelação instantânea com Drag & Drop (`@dnd-kit`) para mover cards entre colunas ou mesclar cards em clusters nomeáveis.
  4. **Votação Anônima:** Cada grupo conta como um único alvo de voto (com seus cards-membros) e cada card solto como alvo individual; limite validado no SQLite sem expor a autoria dos votos no payload WebSocket, com atalhos de teclado (`1`, `2`, `3`).
  5. **Discussão & Plano de Ação:** Grupos priorizados como um único tópico de discussão, timer por tópico e criação de ações vinculadas a grupo, card ou à sprint, com múltiplos responsáveis e prazo.
  6. **ROTI, Encerramento & Exportação:** Votação ROTI (1 a 5), derrota do **Boss da Sprint** com confete/efeitos sonoros 8-bit mutáveis, badges cooperativos, exportação em **Markdown** e **JSON** e encerramento persistente pelo facilitador (sala vira somente leitura e permanece no histórico).

---

## Pré-requisitos e Componentes Necessários

### 1. Ambiente Base
- **Node.js `>= 22.0.0`** *(obrigatório: o back-end utiliza o módulo nativo `node:sqlite` introduzido no Node 22)*
- **npm `>= 10.0.0`** (incluso na instalação padrão do Node.js)

### 2. Principais Bibliotecas do Projeto

**Back-end & Real-Time:**
- `express` (`^4.21.2`) — API REST e servidor HTTP unificado
- `ws` (`^8.23.0`) — Servidor WebSocket (`/ws`) acoplado ao servidor HTTP
- `node:sqlite` (nativo do Node 22) — Banco SQLite 3 em modo `WAL`
- `jose` (`^6.2.18`) — Assinatura e verificação de tokens JWT (HS256)
- `dotenv` (`^17.2.3`) — Carregamento de variáveis de ambiente via `.env`
- `tsx` (`^4.21.0`) — Executor TypeScript para desenvolvimento e suíte de testes

**Front-end:**
- `react` / `react-dom` (`^19.0.1`) — Interface SPA
- `vite` (`^8.3.0`) & `@vitejs/plugin-react` — Empacotamento e middleware de dev
- `tailwindcss` / `@tailwindcss/vite` (`^4.3.3`) — Estilização com suporte a tema claro/escuro
- `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities` — Drag & Drop para agrupamento de cards
- `lucide-react` (`^0.546.0`) — Iconografia da interface e avatares
- `motion` (`^12.23.24`) & `canvas-confetti` (`^1.9.4`) — Animações e celebração ao derrotar o Boss

---

## Como Instalar os Componentes

1. **Verifique a versão do Node.js:**
   ```bash
   node -v
   ```
   *(Confirme que retorna `v22.x` ou superior. Caso use `nvm`, execute `nvm install 22 && nvm use 22`.)*

2. **Instale todas as dependências do projeto:**
   ```bash
   npm install
   ```
   > Não é necessário instalar servidor de banco externo (Postgres, Redis, etc.): o SQLite 3 já funciona de forma embarcada via `node:sqlite` e cria automaticamente o arquivo `data/retrospective.db` na primeira execução.

---

## Variáveis de Ambiente

Crie um arquivo `.env` na raiz do projeto a partir do `.env.example`:

```bash
cp .env.example .env
```

| Variável | Obrigatória | Padrão | Descrição |
| :--- | :--- | :--- | :--- |
| `ALLOWED_DOMAIN` | Sim | `suaempresa.com.br` | Domínio(s) corporativo(s) autorizado(s) para login (suporta múltiplos separados por vírgula, ex.: `empresa.com,empresa.com.br`). |
| `DEV_MOCK_AUTH` | Não | `true` | Quando diferente de `'false'`, habilita o login simulado local (sem precisar de OAuth Google). Em produção, defina `DEV_MOCK_AUTH=false`. |
| `GOOGLE_CLIENT_ID` | Produção | `""` | Client ID OAuth 2.0 gerado no Google Cloud Console (necessário quando `DEV_MOCK_AUTH=false` ou para habilitar o botão "Entrar com Google"). |
| `GOOGLE_CLIENT_SECRET` | Produção | `""` | Chave secreta OAuth 2.0 mantida apenas no servidor para troca do código de autorização pela identidade do usuário no Google. |
| `APP_URL` | Não | `http://localhost:3000` | URL base da aplicação usada na montagem do `redirect_uri` do Google OAuth e links de referência. |
| `PORT` | Não | `3000` | Porta HTTP/WebSocket em que o servidor Express escuta. |
| `JWT_SECRET` | Recomendada (Prod) | Chave aleatória em memória | Segredo usado para assinar JWTs. Se omitido, o servidor gera um segredo efêmero em memória a cada restart (invalidando sessões antigas). |
| `GEMINI_API_KEY` | Não | `""` | Variável reservada no ambiente AI Studio (não obrigatória para o funcionamento padrão das retrospectivas). |

---

## Arquitetura do Projeto

O sistema utiliza um servidor Node.js único (`server.ts`) rodando na porta `3000`, que serve tanto a API REST e os WebSockets quanto o front-end React (via middleware do Vite em desenvolvimento ou arquivos estáticos de `dist/` em produção).

### Estrutura de Pastas

```text
.
├── server.ts                     # Ponto de entrada: Express + HTTP + WebSocket + Vite/dist
├── server/
│   ├── config.ts                 # Leitura e defaults das variáveis de ambiente
│   ├── database.ts               # Conexão SQLite (WAL), DDL das tabelas e seed inicial
│   ├── auth.ts                   # JWT (jose), validação de domínio e troca de código Google OAuth
│   ├── wsManager.ts              # Servidor WebSocket (/ws), presença live e broadcast por usuário
│   ├── routes/
│   │   ├── authRouter.ts         # Endpoints /api/auth/*
│   │   └── roomRouter.ts         # Endpoints /api/rooms/*
│   └── services/
│       ├── roomService.ts        # Regras de sala, Streak, timers, Boss HP e ROTI
│       ├── boardService.ts       # Check-in, Kudos, Cards, Clusters, Votos e Plano de Ação
│       ├── reportService.ts      # Geração de relatório Markdown / JSON
│       └── retroFlow.test.ts     # Testes de integração E2E com SQLite
├── src/
│   ├── App.tsx                   # Orquestração de sessão, deep-link (?room=), tema e toast
│   ├── hooks/
│   │   └── useRetroSocket.ts     # Hook WebSocket com reconexão automática e ações tipadas
│   ├── utils/
│   │   └── soundEffects.ts       # Sintetizador Web Audio (SFX 8-bit + Lo-Fi mutáveis)
│   ├── shared/
│   │   ├── retroTypes.ts         # Contratos TypeScript compartilhados entre front e back
│   │   ├── retroThemes.ts        # Definição dos 6 temas, 6 etapas, avatares e kudos
│   │   ├── retroLogic.ts         # Regras puras (validação de domínio, Boss HP, redação Etapa 2, export)
│   │   └── retroLogic.test.ts    # Testes unitários da lógica pura
│   └── components/
│       ├── AuthScreen.tsx        # Login Google / Mock, escolha de nome e avatar
│       ├── RoomBrowser.tsx       # Criação de novas salas e lista de histórico/convite
│       ├── HeaderBar.tsx         # Cabeçalho fixo: timer, Boss HP, presença, convite, áudio e tema
│       ├── StageStepper.tsx      # Navegação e dicas de facilitação das 6 etapas
│       ├── LobbyStage.tsx        # Etapa 1: Check-in git commit, bateria e Kudos
│       ├── BoardStage.tsx        # Etapas 2 e 3: Escrita silenciosa e Drag & Drop / Clusters
│       ├── VotingStage.tsx       # Etapa 4: Votação anônima com atalhos 1/2/3
│       ├── ActionStage.tsx       # Etapa 5: Discussão por tópicos/grupos e plano de ação
│       ├── SummaryStage.tsx      # Etapa 6: ROTI, badges, exportação e encerramento da sala
│       ├── ClosureOverlay.tsx    # Agradecimento animado + contagem regressiva de encerramento
│       └── AvatarIcon.tsx        # Ícones tech/geek dos participantes
└── data/
    └── retrospective.db          # Banco SQLite 3 criado automaticamente em runtime
```

### Banco de Dados (SQLite 3 — `data/retrospective.db`)

Configurado com `PRAGMA journal_mode=WAL;`, `PRAGMA foreign_keys=ON;` e `PRAGMA busy_timeout=5000;`:
- `salas` — Configurações da retrospectiva, etapa atual, streak, timers, HP do Boss e `closed_at` (encerramento persistente).
- `participantes` — Membros da sala, avatar, status de presença, bateria e commit de check-in.
- `kudos` — Badges de reconhecimento enviados entre participantes.
- `clusters` — Grupos de cards criados na Etapa 3.
- `cards` — Percepções criadas na Etapa 2 com vínculo opcional a clusters.
- `votos` — Votos anônimos com restrição `UNIQUE(card_id, participante_email)`.
- `plano_acao` — Itens de ação com múltiplos responsáveis (`assignees_json`), critério de aceite (legado) e status.
- `roti_votos` — Avaliações ROTI (1 a 5) por participante.
- `power_ups` — Histórico legado de Power-Ups (somente leitura; ativações foram removidas).

### Endpoints Principais e WebSocket

- **REST:**
  - `GET /api/health` — Status do servidor e modo WAL do SQLite.
  - `GET /api/auth/config` — Retorna se `devMockAuth` e `googleEnabled` estão ativos e qual `allowedDomain` está configurado.
  - `POST /api/auth/mock-login` — Login simulado (quando `DEV_MOCK_AUTH !== 'false'`).
  - `GET /api/auth/google/url` & `POST /api/auth/google/callback` — Fluxo Google OAuth 2.0.
  - `POST /api/auth/ws-ticket` — Emite ticket WebSocket de uso único (requer sessão e `roomId` no corpo).
  - `GET /api/auth/me` & `PUT /api/auth/profile` — Perfil e atualização de nome/avatar.
  - `GET /api/rooms` & `POST /api/rooms` — Listagem e criação de salas.
  - `GET /api/rooms/:roomId` — Snapshot completo da sala (com redação automática da Etapa 2 por usuário).
  - `POST /api/rooms/:roomId/close` — Encerra a retrospectiva (somente facilitador, a partir da Etapa 6; idempotente).
  - `PATCH /api/rooms/:roomId/actions/:actionId` — Alterna conclusão de item do plano de ação.
  - `GET /api/rooms/:roomId/export` — Exportação estruturada em JSON e Markdown.
  - Salas encerradas recusam qualquer mutação (REST ou WebSocket) com erro, mantendo snapshot e exportação disponíveis para leitura.
- **WebSocket (`ws[s]://<host>/ws?ticket=<ticket>`):**
  - O cliente solicita `POST /api/auth/ws-ticket` com `roomId` no corpo; o ticket de uso único expira em 30 segundos e identifica a sala.
  - O JWT de sessão não é enviado na URL do WebSocket.
  - Sincroniza em tempo real eventos `presence:status`, `checkin:submit`, `kudos:send`, `card:create`, `card:delete`, `card:move`, `card:ungroup`, `cluster:rename`, `vote:toggle`, `stage:set`, `timer:control`, `topic_timer:control`, `action:create`, `action:toggle`, `roti:submit` e `room:close` (com broadcast de `room:closed`).

---

## Como Configurar e Rodar Localmente

### Opção A — Modo Rápido para Desenvolvimento (`DEV_MOCK_AUTH=true`)

1. Instale as dependências:
   ```bash
   npm install
   ```
2. Crie o `.env` configurando o domínio desejado (para testes locais, o modo mock já vem ativo por padrão):
   ```env
   PORT=3000
   APP_URL=http://localhost:3000
   ALLOWED_DOMAIN=suaempresa.com.br
   DEV_MOCK_AUTH=true
   JWT_SECRET=troque-por-um-segredo-forte-local
   ```
3. Inicie o servidor de desenvolvimento:
   ```bash
   npm run dev
   ```
4. Acesse no navegador:
   ```text
   http://localhost:3000
   ```
   - Faça login com uma das personas de teste (ex.: `techlead@suaempresa.com.br`) ou informe qualquer e-mail pertencente ao `ALLOWED_DOMAIN`.
   - Na tela **Nova Sala de Retrospectiva**, configure a sprint e clique em **Criar Sala & Iniciar Missão**.
   - Use o botão **Convidar** para copiar o link direto da sala e testar com múltiplos participantes em abas diferentes.

### Opção B — Modo Corporativo com Google OAuth 2.0 (`DEV_MOCK_AUTH=false`)

1. No **Google Cloud Console**, crie credenciais **OAuth 2.0 Client ID (Aplicativo da Web)**.
2. Adicione a URI de redirecionamento autorizada:
   - Local: `http://localhost:3000/auth/callback`
   - Produção: `https://seu-dominio.com/auth/callback`
3. Configure o `.env`:
   ```env
   PORT=3000
   APP_URL=http://localhost:3000
   ALLOWED_DOMAIN=suaempresa.com.br
   DEV_MOCK_AUTH=false
   GOOGLE_CLIENT_ID=seu-client-id.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=seu-client-secret
   JWT_SECRET=gere-uma-chave-aleatoria-segura
   ```
4. Inicie com `npm run dev` (ou em produção conforme abaixo).

---

## Scripts Disponíveis

```bash
# Rodar em modo desenvolvimento (Express + WS + Vite HMR desativável)
npm run dev

# Executar testes unitários e de integração (SQLite + lógica de negócio)
npm test

# Verificar tipagem TypeScript (front-end, back-end e shared)
npm run lint

# Gerar build de produção do front-end (pasta dist/)
npm run build

# Teste local do servidor de produção (na VM, use systemd + Nginx)
NODE_ENV=production npm start
```

## Publicação (GitHub + Deploy)

O fluxo de publicação é automatizado por [`script/release.sh`](./script/release.sh). Ele sincroniza este diretório de desenvolvimento com o clone do repositório GitHub, cria o commit, envia para `origin/main` e, opcionalmente, publica na VM.

> **Por que existem dois diretórios?** O projeto é desenvolvido em `retrospectivapp/` e versionado a partir de `retrospectivapp_github/` (clone do repositório). O script mantém os dois em sincronia, excluindo `node_modules/`, `dist/`, `data/`, `.env*` e `.aistudio/`.

```bash
# Apenas versionar: sincroniza + commit + push (não toca em produção)
./script/release.sh "feat: descreva a mudança"

# Versionar e publicar em produção (backup + build + lint + testes + restart)
./script/release.sh "feat: descreva a mudança" --deploy

# Publicar o que já está commitado, com mensagem automática
./script/release.sh --deploy

# Simular tudo sem alterar nada
./script/release.sh --dry-run "msg" --deploy
```

O que o script garante:

- **Nunca** executa `git push --force`. Se o remoto tiver commits que você não possui, ele aborta com instrução de correção.
- Aborta antes de qualquer escrita se os diretórios ou a chave SSH não existirem.
- Propaga a falha de `deploy.sh` e imprime o comando de rollback.
- Ao final, valida o health interno (`127.0.0.1:3000`) **e** o endpoint público, falhando se não retornarem HTTP 200.

Configuração por variável de ambiente (sobrescreve os padrões):

| Variável | Padrão |
| :--- | :--- |
| `GITHUB_DIR` | `../retrospectivapp_github` |
| `BRANCH` | `main` |
| `SSH_KEY` | `~/.ssh/pvt_key_magacloud_rui.f.filho` |
| `SSH_HOST` | `ubuntu@201.23.15.144` |
| `REMOTE_CLONE` | `/tmp/retrospectivapp` |
| `PUBLIC_URL` | `https://retroapp.duckdns.org` |

## Instalação e Publicação em VM

O projeto inclui scripts para instalação manual em uma máquina virtual Linux, publicação por releases e manutenção da aplicação em produção. A documentação operacional detalhada está em [deploy/README.md](./deploy/README.md).

#### Checkpoint atual

- Produção publicada em `https://retroapp.duckdns.org`, com certificado Let's Encrypt emitido e renovação automática agendada.
- O Nginx existente atende esse hostname e `controle-financeiro.duckdns.org` em vhosts separados.
- O serviço `retrospectivapp` roda com systemd e escuta apenas em `127.0.0.1:3000`; externamente, o acesso passa pelo Nginx em HTTPS.
- O health check local foi validado com HTTP 200 e SQLite em modo WAL; a aplicação foi confirmada funcionando.
- Para futuras atualizações, execute `./script/release.sh "mensagem" --deploy` a partir do diretório de desenvolvimento. O script faz commit, push, `git pull` na VM e `sudo ./deploy/deploy.sh`. Não reexecute o instalador de provisionamento.

### Estrutura criada em `/opt/retrospectivapp`

```text
/opt/retrospectivapp/
├── current -> releases/AAAAMMDDTHHMMSSZ
├── releases/
├── shared/.env
├── data/retrospective.db
└── backups/
```

A configuração e o banco ficam separados das versões do código. Dessa forma, atualizações não apagam dados ou segredos e permitem manter releases anteriores para rollback.

### Scripts de operação

```bash
# Provisionamento inicial; pode atualizar pacotes do sistema
sudo ./deploy/install.sh

# Faz backup, build, testes e publica uma nova release
sudo ./deploy/deploy.sh

# Retorna à release anterior
sudo ./deploy/rollback.sh

# Cria um backup consistente do SQLite
sudo ./deploy/backup.sh

# Restaura um banco salvo em backup
sudo ./deploy/restore.sh /opt/retrospectivapp/backups/retrospective-AAAA.sqlite3

# Exibe status do service, release ativa e health da API
./deploy/status.sh
```

Arquivos adicionais incluídos:

- `deploy/systemd/retrospectivapp.service`: inicialização automática e reinício pelo systemd.
- `deploy/nginx/retrospectivapp.conf`: vhost de `retroapp.duckdns.org`, separado do site existente.
- `deploy/README.md`: primeira instalação, configuração HTTPS, deploy, backup, restauração e rollback.

Antes do primeiro deploy, configure `/opt/retrospectivapp/shared/.env` e gere um segredo persistente:

```bash
openssl rand -hex 32
```

Em produção, configure `DEV_MOCK_AUTH=false`, `ALLOWED_DOMAIN`, `APP_URL`, `JWT_SECRET` e, se utilizar Google OAuth, `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`. No Google Cloud Console, a origem autorizada é `https://retroapp.duckdns.org` e o URI de redirecionamento autorizado é `https://retroapp.duckdns.org/auth/callback`. `ALLOWED_DOMAIN` deve ser o domínio corporativo de e-mail, não `duckdns.org`.
O servidor de produção escuta apenas em `127.0.0.1`; o JWT de sessão não é transmitido na URL do WebSocket e o fluxo OAuth valida `state` de uso único. O provisionamento executa atualizações de pacotes do Ubuntu, que podem reiniciar serviços existentes; planeje uma janela de manutenção e confira os serviços após a instalação. Consulte [deploy/README.md](./deploy/README.md) para os passos e precauções de publicação do hostname dedicado.


---

## Solução de Problemas Comuns

### "Erro de conexão com o servidor de autenticação" ao clicar em Entrar
- **Causa mais comum:** O front-end foi iniciado isoladamente com `vite` ou `npm run preview`, que servem apenas arquivos estáticos sem as rotas `/api/*` e WebSockets `/ws` do Express.
- **Solução:** Em desenvolvimento, inicie pelo servidor unificado usando `npm run dev`. Em produção, use o serviço systemd e o proxy Nginx documentados em [deploy/README.md](./deploy/README.md); o Node escuta apenas em `127.0.0.1:3000`, que não deve ser exposta publicamente.
- **Domínio corporativo:** Se `ALLOWED_DOMAIN` estiver configurado (ex.: `luizalabs.com`), utilize um e-mail desse domínio; no modo `DEV_MOCK_AUTH=true`, os perfis rápidos de teste adaptam-se automaticamente ao domínio configurado.

---

## Análise de Escalabilidade

> Diagnóstico arquitetural realizado em **30/11/2026**. As conclusões abaixo vêm de leitura estática do código e inspeção da infraestrutura de produção — **não** de teste de carga. Onde há estimativa, ela está marcada como tal.

### Veredito

**Escala verticalmente para uso interno de um time: sim. Escala horizontalmente (múltiplas réplicas): não** — três decisões arquiteturais bloqueiam.

O ponto forte do projeto é a **higiene operacional** (releases imutáveis, troca de symlink, auto-rollback, backup pré-deploy). O limitante é o **modelo de execução**: tudo assume "um processo, uma máquina, memória compartilhada".

### Arquitetura atual

| Camada | Realidade |
| :--- | :--- |
| Processo | 1 Node 22, single-threaded, systemd `Restart=always` |
| VM | 4 vCPU, 7.8 GB RAM, 31 GB livres, sem swap |
| Banco | SQLite via `node:sqlite` **`DatabaseSync` (síncrono)**, WAL, `busy_timeout=5000` |
| Estado em memória | `roomClients`, `websocketTickets`, `oauthStates` |
| Sessão | JWT stateless (`jose`) — único componente realmente stateless |
| Proxy | Nginx + Let's Encrypt, `proxy_buffering off`, upgrade WS |

### O que já está bem resolvido

1. **Sessões stateless** — JWT assinado; a autenticação escala trivialmente.
2. **Broadcast com escopo de sala** — não há fan-out global para todas as conexões.
3. **Tickets WebSocket com TTL e teto** — validade de 30s e limite de 5000 pendentes.
4. **Índices corretos** — `idx_votos_target`, `idx_votos_sala_email`, `idx_cards_sala`, `idx_participantes_sala`.
5. **Deploy atômico com rollback automático** — troca de symlink e reversão se `/api/health` não responder em 20s.
6. **Segredos fora do repositório** — `.env` excluído tanto do rsync quanto do `tar` de release.

### Bloqueadores de escala (P0)

#### 1. Broadcast N+1 — o gargalo mais grave

`broadcastRoomSnapshot` (`server/wsManager.ts`) recalcula o snapshot **completo da sala uma vez por cliente conectado**:

```ts
for (const client of clients) {
  const snapshot = getRoomSnapshot(roomId, client.user.email); // ~16 prepared statements
  client.ws.send(JSON.stringify({ type: 'room:state', payload: snapshot }));
}
```

`getRoomSnapshot` executa **~16 queries**. Com 10 pessoas na sala, **um único broadcast = 160 queries síncronas**. Existem **22 pontos de chamada** de `broadcastRoomSnapshot` no `wsManager.ts` — cada card movido, cada voto e cada mudança de presença dispara esse custo.

Complexidade efetiva por interação: `O(clientes × 16)` queries **bloqueantes**.

#### 2. `DatabaseSync` bloqueia o event loop

Não é assíncrono. Cada query trava o processo inteiro — incluindo os WebSockets de **todas as outras salas**. Combinado com o N+1 acima, uma sala movimentada degrada a latência de todas as demais.

#### 3. Estado em memória impede réplica

| Estado | Consequência com 2 instâncias |
| :--- | :--- |
| `websocketTickets` | Instância B rejeita com 401 um ticket emitido por A |
| `roomClients` | Broadcast de A não alcança clientes de B |
| `setInterval(runTimerAlertPass, 2000)` | **Alertas duplicados** — cada processo dispara os seus |
| `UPDATE participantes SET connected = 0` no boot | Subir B marca todos offline, mesmo com A segurando sockets vivos |

O último item é o mais pernicioso: a própria inicialização do banco assume que existe **exatamente um** processo.

### Degradações (P1/P2)

| # | Problema | Evidência | Impacto |
| :--- | :--- | :--- | :--- |
| 1 | **Zero observabilidade** | Nenhum log estruturado, métrica ou tracing no servidor | Impossível saber quantos usuários cabem — hoje é estimativa |
| 2 | **Sem graceful shutdown** | Nenhum handler de `SIGTERM`/`SIGINT` | `systemctl restart` corta todos os WebSockets abruptamente |
| 3 | **`DEV_MOCK_AUTH` fail-open** | `server/config.ts` — default `true` (`!== 'false'`) | Se o `.env` faltar/errar em produção, qualquer e-mail do domínio entra sem OAuth |
| 4 | **Sem rate limit** | Nenhum em `/api/auth/*` | Brute force / spam de tickets (mitigado apenas pelo teto de 5000) |
| 5 | **Sem `trust proxy`** | `server.ts` não configura | Logs e rate-limit futuros veriam o IP do nginx |
| 6 | **`X-Powered-By: Express` exposto** | Confirmado nos headers públicos | Fingerprint desnecessário |
| 7 | **Reconnect sem jitter** | `src/hooks/useRetroSocket.ts` — backoff linear `min(5000, 600 × attempt)` | Após um restart, todos os clientes reconectam em sincronia (thundering herd) |
| 8 | **`listRooms` sem paginação** | `server/services/roomService.ts` — `SELECT *` sem `LIMIT` | OK com centenas de salas; degrada com dezenas de milhares |
| 9 | **`JWT_SECRET` com fallback aleatório** | `server/config.ts` | Se ausente, cada restart invalida sessões — e réplicas divergiriam |
| 10 | **`@google/genai` e `GEMINI_API_KEY` não usados** | Nenhuma referência no código | Dependência morta e superfície de segredo desnecessária |

### Capacidade estimada

*Estimativa por análise estática, não medida.*

| Cenário | Estimativa | Limitante |
| :--- | :--- | :--- |
| 1 sala, 8 pessoas | Confortável | — |
| 20 salas, ~80 conexões | Provavelmente OK, latência perceptível em picos | N+1 × `DatabaseSync` |
| 50+ salas, 200+ conexões | Degradação superlinear | Event loop saturado |
| Múltiplas réplicas | **Não funciona** | Estado em memória |

Para uma ferramenta interna de retrospectiva, **o teto realista atual provavelmente já cobre o uso**. O risco não é imediato — é não haver instrumentação para saber quando o limite se aproxima.

### Roadmap priorizado

**Etapa 1 — alto ganho, esforço baixo (≈2-3 dias)**
1. **Eliminar o N+1** — calcular o snapshot **uma vez** por broadcast e aplicar a redação por viewer. Ganho esperado de ~10× menos queries. *(maior ROI do projeto)*
2. **`DEV_MOCK_AUTH` fail-closed** — default `false`, opt-in explícito.
3. **Graceful shutdown** — `SIGTERM` → fechar WSS, drenar, `server.close()`.
4. **Rate limit** em `/api/auth/*` (`express-rate-limit`).
5. **Logs estruturados + endpoint de métricas** com contadores de salas, conexões e latência de broadcast.

**Etapa 2 — decidir o caminho com dado**
6. **Teste de carga (k6)** simulando N salas × M clientes para substituir as estimativas por números reais.
7. **Jitter no reconnect** — backoff exponencial com aleatoriedade.
8. **Remover `X-Powered-By`**, adicionar `helmet`, configurar `trust proxy`.

**Etapa 3 — somente se a medição exigir escala horizontal**
9. **Redis** para `roomClients` (pub/sub), `websocketTickets` e `oauthStates`.
10. **Postgres** (ou driver assíncrono) no lugar de `DatabaseSync`.
11. **Leader election** para o loop de alertas, ou movê-lo para um worker único.
12. Remover o `UPDATE participantes SET connected = 0` do boot — trocar por reconciliação via presença.

### Recomendação

**Não escalar horizontalmente agora.** O custo é alto (Redis + Postgres + leader election + reescrita do broadcast) e o benefício é hipotético para um time interno.

O melhor custo-benefício é executar a **Etapa 1** e um **teste de carga** para descobrir o teto real — o que provavelmente multiplica a capacidade atual por 5-10× sem mudar a arquitetura. A migração para Redis/Postgres deve ser **acionada por medição**, não por precaução. Hoje esse dado não existe, e esse é o maior gap: não é que o sistema não escale — é que não há como saber quando ele está no limite.
