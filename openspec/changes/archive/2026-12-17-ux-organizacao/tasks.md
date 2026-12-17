## 1. Estrutura do painel (master–detail)

- [x] Cabeçalho novo: título, seletor de organização (dropdown com organizações do usuário + "Nova organização"), papel atual, CTAs "＋ Nova squad" e "✉ Convidar pessoa"
- [x] Faixa de indicadores: tribos, squads, pessoas, líderes com ficha vinculada; atalhos de atenção (sem login vinculado, squads sem líder ativo)
- [x] Abas `Squads e pessoas | Membros da organização | Convites` com estado local; aba de membros mantém lista atual (papel + remover)
- [x] Árvore à esquerda: busca, grupos por tribo (+ "Sem tribo"), squads com contadores e selo "Sem líder ativo", botão ＋ por tribo, rodapé "＋ Nova tribo"

## 2. Detalhe da squad e tabela unificada

- [x] Cabeçalho do detalhe: nome, tribo (seletor), missão, contadores, menu ⋯ (Editar squad / Arquivar com confirmação)
- [x] Tabela de pessoas: avatar/iniciais, nome, e-mail, cargo/senioridade; chips de acesso, vínculo e status; menu ⋯ por pessoa (dar/remover acesso, alterar status)
- [x] Busca + filtros por chip (Todas / Líderes / Ficha não vinculada / Sem acesso) com contagens
- [x] Banner de atenção contextual quando houver fichas não vinculadas (explica a regra de criação de salas)
- [x] Formulários atuais preservados e realocados: "Adicionar quem já tem conta" e "Cadastrar pessoa" como modais/ações da aba da squad, reutilizando handlers e estados existentes
- [x] Estados vazios com CTA (squad sem pessoas; nenhuma tribo; busca sem resultados)

## 3. Criação sob demanda e convites

- [x] Modal Nova squad (nome, tribo pré-selecionada quando acionado por uma tribo, missão) e modal Nova tribo; criar organização via seletor de organizações
- [x] Aba Convites: formulário no topo, link gerado com botão copiar inline (comportamento atual preservado)
- [x] Renomear organização/tribo/squad realocados (menus ⋯ e modo de edição existente), sem formulários permanentes no topo

## 4. Verificação

- [x] `npm run lint` (tsc) limpo
- [x] `npm test` — suíte completa verde (79+)
- [x] `npm run build` OK
- [x] Regressão manual no dev (mock): abrir Organização como owner; navegar árvore/abas; buscar e filtrar pessoas; criar tribo/squad (pelo ＋ da tribo e pelo botão global); editar e arquivar squad com confirmação; dar/remover acesso; alterar status; cadastrar pessoa com e sem vínculo; promover membro; criar convite e copiar link; criar organização pelo seletor
- [x] Responsivo: conferir empilhamento árvore-acima-do-detalhe em largura estreita
- [x] Deploy somente mediante autorização separada do usuário
