## 1. Cabeçalho e indicadores (padrão Organização)

- [x] Título "Gestão de times" + missão da squad selecionada como subtítulo (fallback "Sem missão cadastrada — defina em Organização → Squads")
- [x] Seletor de squad em botão+menu (nome, papel Líder/Admin, marca da squad atual), resetando busca/filtro/menu ao trocar
- [x] Chips de indicadores: total de integrantes, líderes, distribuição por senioridade; alertas clicáveis "⚠ N sem login/ficha não vinculada" e "⚠ N sem acesso" aplicando o filtro correspondente
- [x] Abas Integrantes/Indicadores em estilo painel; aba Indicadores preservada (`SquadIntelligence`)

## 2. Tabela única de integrantes

- [x] Colunas Pessoa · Acesso à squad · Login/ficha · Status, com os mesmos chips da Organização (Líder/Membro/Sem acesso; Login vinculado / ⚠ Ficha não vinculada / Ficha noutra squad (nome) / Sem login / Sem ficha)
- [x] Célula Pessoa: avatar da paleta do sistema, nome, e-mail · cargo; meta discreta com senioridade, crachá, contratação e stacks (da ficha da própria squad ou da vinculada noutra squad)
- [x] Busca textual + filtros Todas/Líderes/Ficha não vinculada/Sem acesso com contadores fiéis às linhas (definições da Organização: sem acesso = sem acesso ativo; ficha não vinculada = vínculo ausente na organização, excluindo ficha em outra squad)
- [x] Banner de atenção no filtro "Ficha não vinculada" (mesmo texto da Organização)

## 3. Ações por menu e modal

- [x] Menu ⋯ por linha: Editar ficha (se ficha), Cadastrar ficha (só conta sem nenhuma ficha), Dar acesso (ficha vinculada sem acesso), Remover acesso (se acesso), divisor e Excluir ficha em vermelho (se ficha) — handlers e confirmações existentes intactos
- [x] CTA primário "＋ Adicionar integrante" e estado vazio com CTA; modal `IntegranteFormModal` inalterado (criar/editar)

## 4. Verificação

- [x] `npm run lint` (tsc) limpo
- [x] `npm test` — suíte completa verde (80)
- [x] `npm run build` OK
- [x] Regressão manual no dev (mock líder + owner): trocar de squad pelo seletor; conferir chips com os dados reais (ficha noutra squad sem botão de cadastrar, ficha sem login contada em Sem acesso e Ficha não vinculada); aplicar busca/filtros; abrir modal criar (autopreenchimento) e editar; dar/remover acesso e excluir ficha com confirmação; alternar para Indicadores
- [x] Deploy somente mediante autorização separada do usuário
