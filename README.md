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
- **4 Temas Dev-Friendly:**
  1. **Deploy & Produção** (`✅ Build Passing`, `🐛 Bugs & Hotfixes`, `⚠️ Tech Debt`, `⚡ Refatoração`)
  2. **RPG / Dungeon Crawler** (`🛡️ Buffs`, `☠️ Debuffs`, `🧪 Poções & Loot`, `⚔️ Próxima Quest`)
  3. **Pit-Stop F1** (`🏎️ Volta Rápida`, `🛑 Bandeira Amarela`, `🔧 Ajuste de Telemetria`)
  4. **Clássico Ágil** (`🟢 O que foi bom`, `🟡 O que pode melhorar`, `🎯 Plano de ação`)
- **Fluxo Sincronizado em 6 Etapas:**
  1. **Lobby & Check-in ("Commit da Sprint"):** Termômetro de bateria (0–100%), resumo em formato `git commit -m "..."` e mural de **Kudos**.
  2. **Coleta de Percepções (Escrita Silenciosa):** Privacidade aplicada no servidor — outros participantes veem apenas placeholders até o facilitador avançar de fase.
  3. **Leitura e Agrupamento:** Revelação instantânea com Drag & Drop (`@dnd-kit`) para mover cards entre colunas ou mesclar cards em clusters nomeáveis.
  4. **Votação Anônima:** Limite de votos validado no SQLite sem expor a autoria dos votos no payload WebSocket; suporte a atalhos de teclado (`1`, `2`, `3`).
  5. **Discussão & Plano de Ação:** Timer individual por tópico, Power-Ups cooperativos e criação de ações com múltiplos responsáveis, critérios de aceite e prazo.
  6. **ROTI & Exportação:** Votação ROTI (1 a 5), derrota do **Boss da Sprint** com confete/efeitos sonoros 8-bit mutáveis, badges cooperativos e exportação em **Markdown** e **JSON**.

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
│   │   ├── retroThemes.ts        # Definição dos 4 temas, 6 etapas, avatares, kudos e power-ups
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
│       ├── ActionStage.tsx       # Etapa 5: Discussão, timer de tópico, Power-Ups e Ações
│       ├── SummaryStage.tsx      # Etapa 6: ROTI, Badges cooperativos e exportação
│       └── AvatarIcon.tsx        # Ícones tech/geek dos participantes
└── data/
    └── retrospective.db          # Banco SQLite 3 criado automaticamente em runtime
```

### Banco de Dados (SQLite 3 — `data/retrospective.db`)

Configurado com `PRAGMA journal_mode=WAL;`, `PRAGMA foreign_keys=ON;` e `PRAGMA busy_timeout=5000;`:
- `salas` — Configurações da retrospectiva, etapa atual, streak, timers e HP do Boss.
- `participantes` — Membros da sala, avatar, status de presença, bateria e commit de check-in.
- `kudos` — Badges de reconhecimento enviados entre participantes.
- `clusters` — Grupos de cards criados na Etapa 3.
- `cards` — Percepções criadas na Etapa 2 com vínculo opcional a clusters.
- `votos` — Votos anônimos com restrição `UNIQUE(card_id, participante_email)`.
- `plano_acao` — Itens de ação com múltiplos responsáveis (`assignees_json`), critério de aceite e status.
- `roti_votos` — Avaliações ROTI (1 a 5) por participante.
- `power_ups` — Histórico de Power-Ups ativados na discussão.

### Endpoints Principais e WebSocket

- **REST:**
  - `GET /api/health` — Status do servidor e modo WAL do SQLite.
  - `GET /api/auth/config` — Retorna se `devMockAuth` e `googleEnabled` estão ativos e qual `allowedDomain` está configurado.
  - `POST /api/auth/mock-login` — Login simulado (quando `DEV_MOCK_AUTH !== 'false'`).
  - `GET /api/auth/google/url` & `POST /api/auth/google/callback` — Fluxo Google OAuth 2.0.
  - `GET /api/auth/me` & `PUT /api/auth/profile` — Perfil e atualização de nome/avatar.
  - `GET /api/rooms` & `POST /api/rooms` — Listagem e criação de salas.
  - `GET /api/rooms/:roomId` — Snapshot completo da sala (com redação automática da Etapa 2 por usuário).
  - `PATCH /api/rooms/:roomId/actions/:actionId` — Alterna conclusão de item do plano de ação.
  - `GET /api/rooms/:roomId/export` — Exportação estruturada em JSON e Markdown.
- **WebSocket (`ws://<host>/ws?token=<jwt>&roomId=<id>`):**
  - Autenticado via JWT no handshake `upgrade`.
  - Sincroniza em tempo real eventos `presence:status`, `checkin:submit`, `kudos:send`, `card:create`, `card:delete`, `card:move`, `card:ungroup`, `cluster:rename`, `vote:toggle`, `stage:set`, `timer:control`, `topic_timer:control`, `powerup:trigger`, `action:create`, `action:toggle` e `roti:submit`.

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

# Executar servidor em modo produção (serve dist/ + API + WebSockets)
NODE_ENV=production npm start
```

## Instalação e Publicação em VM

O projeto inclui scripts para instalação manual em uma máquina virtual Linux, publicação por releases e manutenção da aplicação em produção. A documentação operacional detalhada está em [deploy/README.md](./deploy/README.md).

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
# Provisiona Node.js 22, usuário de serviço e systemd (preserva o Nginx existente)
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

Em produção, configure `DEV_MOCK_AUTH=false`, `ALLOWED_DOMAIN`, `APP_URL`, `JWT_SECRET` e, se utilizar Google OAuth, `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`.
O servidor de produção escuta apenas em `127.0.0.1`; o JWT de sessão não é transmitido na URL do WebSocket e o fluxo OAuth valida `state` de uso único. Consulte [deploy/README.md](./deploy/README.md) para publicar o hostname `retroapp.duckdns.org` através de um vhost separado no Nginx.


---

## Solução de Problemas Comuns

### "Erro de conexão com o servidor de autenticação" ao clicar em Entrar
- **Causa mais comum:** O front-end foi iniciado isoladamente com `vite` ou `npm run preview`, que servem apenas arquivos estáticos sem as rotas `/api/*` e WebSockets `/ws` do Express.
- **Solução:** Inicie sempre pelo servidor unificado usando `npm run dev` (desenvolvimento) ou `npm run build && NODE_ENV=production npm start` (produção), garantindo que a porta configurada em `PORT` (`3000`) esteja acessível.
- **Domínio corporativo:** Se `ALLOWED_DOMAIN` estiver configurado (ex.: `luizalabs.com`), utilize um e-mail desse domínio; no modo `DEV_MOCK_AUTH=true`, os perfis rápidos de teste adaptam-se automaticamente ao domínio configurado.
