## Why

A administração da plataforma cresceu dentro da própria página de retrospectivas: o botão "Organização" abre hoje um painel embutido no lobby, e as funcionalidades de pessoas/times (Fase 2) dividem espaço com o fluxo principal cuja única tarefa deveria ser criar e entrar em retrospectivas. Com as próximas funcionalidades do produto integrado (gestão de pessoas, 1:1, PDI, inteligência), esse arranjo não escala: falta uma navegação permanente, separação clara entre cerimônia e gestão, e uma experiência de formulário consistente e reutilizável (o formulário atual de cadastro de pessoas é compacto, sem rótulos por campo, e não segue o modelo validado pelo operador em tela de referência "Gestão de Integrantes").

## What Changes

- **Navegação permanente (menu/shell):** a aplicação passa a ter um shell com menu de funcionalidades ao lado do fluxo de retrospectivas. A sala continua sendo a experiência principal; o menu aparece fora da sala.
- **Organização como destino próprio:** o conteúdo atual do `OrgAdminPanel` (organizações, tribos, membros da organização, squads, convites) sai do painel embutido no lobby e vira a seção **Organização** do menu, visível somente a owner/admin da organização ativa.
- **Gestão de times (nova seção):** visível a quem lidera ao menos uma squad (líder de squad) ou é owner/admin. O usuário seleciona a squad a gerenciar (líder enxerga as squads que lidera; owner/admin, todas as squads ativas da organização) e acessa a tela **Gestão de Integrantes (Membros)** dessa squad:
  - Cabeçalho com seletor de squad, missão da squad em destaque e total de integrantes com distribuição por senioridade;
  - Grade de cards por pessoa: avatar/iniciais, nome, cargo, selo de status operacional, senioridade, crachá (`#badge_id`), data de contratação e chips de stack (a partir de `primary_stack` separado por vírgulas);
  - Selos que distinguem, na mesma lista unificada da Fase 2: com acesso (Líder/Membro), tem conta sem acesso, sem login, sem cadastro de pessoa;
  - Ações por pessoa: editar ficha, conceder/remover acesso à squad, e excluir a ficha de pessoa (nova operação — hoje só existe remoção de acesso e edição).
- **Formulário de integrante em modal, no padrão novo:** modelo "Cadastrar Integrante" da tela de referência — nome completo*, e-mail corporativo*, squad pré-selecionada, cargo, senioridade, ID crachá, data de contratação, status operacional, stack principal (vírgulas), vínculo opcional com conta existente (com preenchimento automático já entregue na Fase 2) e, quando houver conta vinculada, opção de conceder acesso à squad ao salvar. O mesmo modal serve para editar.
- **Padrão de formulários do produto:** definição de um padrão visual/interação reutilizável para os próximos formulários (campos rotulados, obrigatórios marcados, grade em duas colunas, rodapé com Cancelar/Salvar, erro por campo e erro geral, estado ocupado, responsivo), aplicado primeiro ao formulário de integrantes e, depois, migrado nos demais formulários do painel Organização.
- **Uma pessoa conta, vários papéis:** nada muda no modelo — uma conta pode ser owner e líder de várias squads simultaneamente (`organization_memberships` + `squad_members`); a Gestão de times deriva as squads gerenciáveis exatamente desses vínculos, e a ficha de Pessoa vinculada à conta é localizada em qualquer squad da organização para exibição (a ficha continua tendo uma squad principal — decisão registrada no design).

Não-goals: módulos de desenvolvimento/inteligência (1:1, PDI, feedback, skills, métricas) — o botão "Governança" da tela de referência representa esse futuro e fica fora; alocação de pessoa a múltiplas squads como ficha (N:N); notificações; mudança de permissões do backend.

## Capabilities

### New Capabilities
- `team-management`: navegação permanente por funcionalidades (visibilidade por perfil), seção Organização como destino próprio, seção Gestão de times com seleção de squad pelo líder, tela Gestão de Integrantes (listar/criar/editar/excluir integrantes da squad com a lista unificada pessoas+acesso) e o padrão de formulário em modal para integrantes.

### Modified Capabilities
- `squad-directory`: adiciona o requisito de gestão de integrantes pela squad liderada — listagem unificada (ficha de Pessoa cruzada com acesso da conta, incluindo ficha localizada em outra squad da organização), exclusão da ficha de pessoa pelo líder/administrador da squad e escopo das squads gerenciáveis por papel (líder: as suas; owner/admin: todas as ativas).

## Impact

- **Frontend:** `src/App.tsx` (shell de navegação e seleção de view), `src/components/RoomBrowser.tsx` (deixa de hospedar o painel embutido), `src/components/OrgAdminPanel.tsx` (vira seção Organização; formulários migram ao padrão novo na etapa final), novos componentes de menu/seção Gestão de times, `GestaoIntegrantes` (tela + cards + distribuição por senioridade) e modal de integrante reaproveitável para criar/editar.
- **Backend (mínimo e aditivo):** enriquecer a listagem de membros da squad com cargo/senioridade da ficha vinculada (em qualquer squad da organização) para exibição correta de quem lidera várias squads; novo endpoint de exclusão de ficha de Pessoa (`DELETE .../persons/:personId`, guarda de squad admin equivalente à criação/edição). Nenhuma migration; nenhuma mudança de modelo.
- **Compatibilidade:** comportamento das retrospectivas, convites, entrada por domínio e permissões atuais permanece intacto — a navegação apenas reorganiza onde as funcionalidades vivem; o backend continua a autoridade de autorização (menu apenas espelha visibilidade).
- **Pré-condição operacional:** arquivar a change `fase2-operacao-vendavel` (24/24 concluída e publicada) sincronizando suas delta specs às principais antes/durante o apply desta change.
