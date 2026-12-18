## Context

` ux-organizacao` definiu na prática o padrão visual do sistema para telas administrativas: painel com cabeçalho (contexto + CTA primário), chips de indicadores/alertas clicáveis, abas em estilo painel, tabela única com chips de estado de vocabulário compartilhado, busca/filtros com contadores fiéis aos chips, ações em menu ⋯ e formulários em modal. A correção posterior dos totalizadores fixou as definições: "Sem acesso" = linha sem acesso ativo; "Ficha não vinculada" = vínculo de login ausente em toda a organização, excluindo ficha vinculada em outra squad ("Ficha noutra squad (nome)").

A Gestão de Times (`TeamManagement.tsx`, 472 linhas) antecede esse padrão: grade de cards, título divergente, missão/total em cards grandes, situação em frase longa e botões por card. Os dados que o padrão consome já vêm da API atual — `listSquadMembers` expõe cargo, senioridade e `person_squad_name` (squad da ficha vinculada) — e o modal `IntegranteFormModal` já segue o padrão modal.

## Goals / Non-Goals

**Goals:**
- Mesma linguagem visual e de estados da Organização (chips, filtros, menus), eliminando os dois vocabulários para a mesma pessoa.
- Lista que escala para ~50 integrantes: tabela escaneável em vez de cards.
- Contadores de filtro fiéis às linhas exibidas, com as definições já corrigidas.
- Zero mudança de backend, endpoints ou do modal de integrante.

**Non-Goals:**
- Alterar `SquadIntelligence` (aba Indicadores) além do agrupamento visual pelas abas do painel.
- Alterar `IntegranteFormModal`, permissões (líder da squad ou admin da organização) ou a semântica dos status operacionais.

## Decisions

- **Reescrever só o JSX de apresentação** de `TeamManagement.tsx`, reaproveitando estado, `load`, handlers de acesso/ficha e o modal — mesmo racional da Fase A da Organização, minimizando risco funcional.
- **Derivações por linha locais**: `hasPersonElsewhere` = linha só de conta (`!person`) com `person_squad_name`; vínculo ausente = `!person?.user_id && !hasPersonElsewhere`; sem acesso = `!access`. Mesmas definições da Organização (linhas só de ficha sem login entram nos dois filtros, como lá).
- **Seletor de squad como botão+menu** igual ao seletor de organização (nome, papel Líder/Admin, (atual)), fechando ao selecionar; ao trocar de squad, resetar busca/filtro/menu aberto.
- **Tabela com meta discreta**: cargo/senioridade/crachá/contratação/stacks da ficha (inclusive de outra squad, via `access.job_title/seniority` quando `person` é nulo) aparecem como linhas secundárias da célula Pessoa — a informação não se perde, só sai do protagonismo.
- **Menu ⋯ idêntico ao da Organização**: overlay invisível para fechar, itens condicionais por estado da linha, destrutiva (Excluir ficha) separada por divisor e em vermelho, confirmações existentes mantidas (`window.confirm` nos handlers).
- **Indicadores de saúde**: chips de alerta clicáveis aplicam o filtro correspondente (mesmo comportamento dos atalhos da Organização); contadores de senioridade permanecem informativos.
- **Avatar por paleta derivada do nome** (mesma função usada na Organização) em vez do gradiente violeta por card.

## Risks / Trade-offs

- Perda de protagonismo dos stacks/crachá na lista: aceitável — continuam visíveis como meta e completos no modal de edição.
- Regressão nos fluxos de dar/remover acesso e excluir ficha ao trocar botões por menu: mitigada reaproveitando os handlers intactos e cobrindo no checklist de regressão.
- Líder não-admin continua sem acesso à lista de membros da organização (o modal já trata isso); nada muda nesse fluxo.

## Migration Plan

Deploy padrão do projeto (release com gates na VM); rollback pela release anterior. Sem migração de dados.
