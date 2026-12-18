## Why

A Gestão de Times mostra apenas a ficha cadastral da pessoa (nome, cargo, crachá, stacks). Para um líder exercer gestão individual — identificar pontos a desenvolver, registrar conversas, acompanhar evolução — não existe nenhuma tela hoje: o ícone "Visualizar Perfil" apenas abre o formulário da ficha em somente-leitura. Este programa cria a **tela de Perfil da Pessoa** (visão individual do módulo Desenvolvimento), entregue **por sessão (aba)**, começando pelas Hard Skills.

## What Changes

- **Nova tela interna "Perfil da Pessoa"** (view do App, sem rota de URL nova), aberta pelo 👁 "Visualizar Perfil" no card da pessoa na Gestão de Times, com botão de voltar. Cabeçalho padrão do sistema com os dados da ficha (avatar, nome, #crachá, badge de status, cargo · senioridade, e-mail, chips de stacks, squad da ficha).
- **Casca de abas** no padrão painel do sistema (mesma gramática visual de Organização/Gestão de Times): Hard Skills, Soft Skills, Pontos +/−, 1:1s, Eventos, PDI e Visão Geral, com contadores. **Nesta fase, somente a aba Hard Skills é funcional**; as demais aparecem desabilitadas/indicadas como "em breve" e ganham implementação nas fases seguintes. A aba Visão Geral será a **última** fase por ser a visão consolidada das demais sessões.
- **Hard Skills (Competências Técnicas)**: CRUD completo — listar as competências técnicas da pessoa (cards com nome + nível 1–3: 1 Básico, 2 Intermediário, 3 Avançado), adicionar, editar nível/nome e remover, via modal "Gerenciar" no padrão do sistema. Nome livre por pessoa (sem catálogo global nesta fase); duplicidade de nome por pessoa+tipo é rejeitada.
- **Autorização estrita no servidor**: somente o **líder da squad da ficha** da pessoa ou **owner/admin da organização** podem visualizar ou alterar o perfil. A própria pessoa **não** acessa o perfil. Demais usuários recebem 403.
- **A ação 👁 "Visualizar Perfil" deixa de abrir o modal somente-leitura** e passa a navegar para a tela de perfil. O modo `view` do `IntegranteFormModal` é removido (criar/editar no modal, usados pela Organização e pela Gestão, permanecem inalterados).
- **Nova capability `person-development`**: perfil individual da pessoa, escopo e autorização, e as sessões entregues incrementalmente (esta change cobre a casca + Hard Skills; as demais sessões são changes futuras sobre a mesma capability).
- Migration aditiva criando a tabela `person_skills` (escopo organização + pessoa, FK para `persons` com cascade na exclusão da ficha).

## Capabilities

### New Capabilities
- `person-development`: tela de perfil individual da pessoa — acesso restrito ao líder da squad da ficha/owner-admin, cabeçalho com dados da ficha, navegação por abas (sessões) e, nesta fase, CRUD de Hard Skills com níveis.

### Modified Capabilities
- `team-management`: a ação "visualizar" do card de integrante passa a abrir a tela de perfil individual (capability `person-development`) em vez do formulário modal em somente-leitura; removida a referência ao modo somente-leitura no requisito do formulário modal.

## Impact

- **Banco**: migration 0003 — nova tabela `person_skills` (`id`, `organization_id`, `person_id` FK→`persons` ON DELETE CASCADE, `name`, `level` 1–3, timestamps; unique por organização+pessoa+nome normalizado).
- **Backend**: novo serviço de domínio (ex.: `personDevelopmentService`) com endpoints centrados na pessoa (`GET/POST/PATCH/DELETE /organizations/:id/persons/:personId/skills`), todos com checagem de autorização (líder da squad da ficha ou owner/admin); rotas registradas no router de organização existente. Nenhuma mudança em salas/realtime.
- **Frontend**: nova view interna no `App.tsx` (estado de navegação com pessoa selecionada + voltar), componente de perfil (cabeçalho + abas + aba Hard Skills com modal gerenciar), callback `onViewPerson` no `TeamManagement` substituindo a abertura do modal `view`; remoção do modo `view` do `IntegranteFormModal`.
- **Testes**: suíte nova do domínio de desenvolvimento (CRUD de skills + matriz de autorização: líder da ficha, líder de outra squad, membro, owner/admin, outra organização, pessoa sem ficha) seguindo o padrão das suítes existentes com banco efêmero.
- **Fora de escopo desta fase**: Soft Skills, Pontos +/−, 1:1s, Eventos, PDI, Visão Geral consolidada (9-box/indicadores derivados — regra a analisar com dados das fases anteriores), acesso da pessoa ao próprio perfil, e abertura do perfil a partir da Organização.
