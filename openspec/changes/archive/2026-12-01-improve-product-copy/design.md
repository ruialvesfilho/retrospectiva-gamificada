## Context

Ver `proposal.md` — Why. A interface atual mistura três camadas de vocabulário: infraestrutura (SQLite, JWT, WebSocket, npm), mecânica de interface (drag-and-drop, Markdown) e ambientação lúdica (Boss, XP, Missão). Apenas a primeira camada deve desaparecer; a terceira deve ser preservada com tradução pontual.

Restrições que moldam a abordagem:

- Os textos residem em componentes React (`AuthScreen.tsx`, `RoomBrowser.tsx`, `HeaderBar.tsx`, `SummaryStage.tsx`) e em `STAGES[].facilitationTip` dentro de `src/shared/retroThemes.ts`.
- `src/shared/retroThemes.ts` concentra simultaneamente identidade de tema (protegida) e dicas de facilitação (elegíveis para reescrita). É preciso separar cirurgicamente os dois.
- A resposta de `/api/auth/config` já expõe `devMockAuth`, `googleEnabled` e `allowedDomain` — não é necessário criar mecanismo novo para distinguir ambiente.
- Existem testes (`retroThemes.test.ts`, `retroLogic.test.ts`, `retroFlow.test.ts`, `auth.test.ts`) que podem referenciar textos. Precisam ser verificados antes de assumir que a mudança é puramente textual.

## Goals / Non-Goals

**Goals:**

- Estabelecer um vocabulário único de produto, com uma tabela de tradução explícita que sirva de referência para revisões futuras.
- Tornar a separação produção/demonstração mecânica e verificável, não uma convenção informal.
- Garantir que a mudança seja rastreável: cada string alterada deve poder ser localizada por busca textual.

**Non-Goals:**

- Não introduzir sistema de internacionalização (i18n), arquivo de traduções centralizado ou feature flag de copy. O produto é monolíngue e a mudança é de redação, não de arquitetura.
- Não alterar estrutura de componentes, hierarquia JSX, classes Tailwind ou espaçamento. Alguns textos novos são mais longos que os atuais; a decisão de onde quebrar linha fica para a implementação, dentro do layout existente.
- Não reescrever conteúdo gerado (relatório Markdown), apenas os rótulos que o cercam.

## Decisions

### D1 — Tabela de tradução como artefato de referência, não como código

Definir a correspondência termo-técnico → termo-de-produto em documentação (este design + `tasks.md`), não em um módulo de constantes.

**Rationale:** criar um módulo de copy centralizado seria over-engineering para ~30 strings em 5 arquivos, e introduziria indireção que dificulta a leitura do JSX. A tabela em tasks.md funciona como checklist auditável.

**Alternativas consideradas:** (a) módulo `src/shared/copy.ts` — rejeitado por adicionar camada sem necessidade; (b) i18n completo — rejeitado por escopo e por não haver segundo idioma.

### D2 — Diagnóstico técnico condicionado à flag existente, não a `NODE_ENV`

As mensagens que citam `npm run dev`, `DEV_MOCK_AUTH` e `/api/auth/config` devem renderizar apenas quando `config.devMockAuth === true`.

**Rationale:** `devMockAuth` é o sinal de que o ambiente aceita login de demonstração — exatamente o contexto em que o operador local precisa do diagnóstico. Usar `NODE_ENV` exigiria expor essa variável ao cliente, criando nova superfície de informação.

**Alternativas consideradas:** (a) `NODE_ENV` no bundle — rejeitado, expõe detalhe de build; (b) remover as mensagens por completo — rejeitado, prejudica quem desenvolve localmente.

### D3 — Tradução da metáfora por justaposição, preservando o valor numérico

Onde a metáfora aparece como métrica, manter o rótulo lúdico e acrescentar (ou substituir por) leitura legível com o mesmo número. Casos concretos:

| Local | Atual | Proposto |
|---|---|---|
| Cartão de sala — antagonista | `Boss 76/100 HP` | `Engajamento 76%` |
| Cartão de sala — antagonista derrotado | `Boss derrotado` | `Meta atingida` |
| Cartão de sala — combo | `1.0x XP` | `Sem combo` |
| Cabeçalho da sala | `Sprint Boss` / `HP` | preservado (contexto lúdico já estabelecido) |

**Rationale:** no cartão de sala o usuário decide *em qual retrospectiva entrar*, então a métrica precisa ser compreensível fora do contexto do jogo. Dentro da sala, o usuário já está imerso e a metáfora sustenta a experiência.

**Alternativas consideradas:** (a) remover a metáfora de toda a interface — rejeitado pelo usuário (decisão: manter); (b) manter `Boss HP` em todo lugar — rejeitado, é o ponto de confusão identificado na análise.

### D4 — Reescrita da proposta de valor centrada no entregável

O texto principal do login passa a descrever o percurso e o resultado (plano de ação com responsáveis), não a mecânica das etapas.

**Rationale:** o diferencial competitivo não é "ter drag-and-drop" (todos têm) e sim "a retrospectiva termina com ações concretas e donos definidos". A mecânica de escrita silenciosa e votação anônima é mencionada como experiência, não como instrução.

**Alternativas consideradas:** manter a menção a "criptografada no servidor" — rejeitado, levanta dúvida desnecessária sobre privacidade sem entregar confiança real.

### D5 — Preservação da identidade de tema por exclusão explícita

Nenhum campo de `ThemeConfig` que componha identidade será tocado. Apenas `STAGES[].facilitationTip` é elegível.

**Rationale:** o usuário foi explícito — "não quero alterar nenhum texto dos temas". Uma regra de exclusão escrita evita que a implementação "melhore" um título de coluna por engano.

**Alternativas consideradas:** (a) traduzir `facilitationTip` de temas com `stageOverrides` — rejeitado, `facilitationTip` é global em `STAGES`, não por tema; os overrides de tema definem apenas `shortTitle`/`title`.

## Risks / Trade-offs

| Risco | Mitigação |
|---|---|
| Textos novos mais longos estouram o layout (ex.: proposta de valor do login com ~200 caracteres) | Validar visualmente em 1440px e 420px; o container já usa `max-w-lg` com `text-balance`, que absorve bem textos longos |
| Testes existentes verificam strings específicas e quebram | Auditar `*.test.ts` antes de editar; ajustar apenas asserções que dependam de copy de interface, nunca de lógica |
| Traduzir `Boss 76/100 HP` para `Engajamento 76%` cria ambiguidade semântica (HP não é engajamento) | Rotular como `Energia da sessão` ou `Progresso` em vez de `Engajamento`, que tem conotação de RH; decidir na implementação com validação visual |
| Perder o sotaque dev e descaracterizar o produto | Rota A confirmada: mantém-se vocabulário dev de domínio (commit, sprint, PR) e a metáfora; remove-se apenas infraestrutura |
| Mensagens condicionais a `devMockAuth` escondem erro real de configuração em produção | Em produção, falha de auth continua exibindo mensagem de erro legível; apenas o *diagnóstico técnico* é ocultado |

## Migration Plan

Não há migração de dados. A mudança é de apresentação.

1. Auditar strings e testes (read-only).
2. Aplicar reescritas por arquivo, começando pelas telas de apresentação.
3. Validar lint + testes + build.
4. Validar visualmente login e criação de sala em viewport larga e estreita, tema claro e escuro.
5. Deploy é decisão separada do usuário.

Rollback: reverter o commit — nenhuma mudança de esquema ou de contrato de API acompanha esta alteração.

## Open Questions

Nenhuma pendente que altere specs ou abordagem. A escolha do rótulo final para a métrica de antagonista no cartão de sala (`Engajamento`, `Energia da sessão` ou `Progresso`) será decidida durante a implementação com validação visual, sem impacto nos requisitos.