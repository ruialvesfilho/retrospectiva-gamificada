# Design — Destaque da missão da squad na Gestão de Times

## Diagnóstico

Em `TeamManagement.tsx`, a missão é renderizada como subtítulo do cabeçalho:

```tsx
<h1>Gestão de times</h1>
<p className="mt-0.5 text-xs text-zinc-500">{selectedSquad?.mission || 'Sem missão cadastrada — ...'}</p>
```

12px em zinc-500, na mesma coluna do título, competindo com o seletor de squad e o CTA à direita. É texto de identidade com hierarquia de nota de rodapé. A spec vigente (`team-management`) cristaliza isso: "missão da squad selecionada como subtítulo".

## Decisão

### Faixa dedicada em largura total (entre cabeçalho e indicadores)

```
+------------------------------------------------------------------+
|  Gestão de times                                  [Squad v] [+]  |
|  +------------------------------------------------------------+  |
|  | (o)  MISSÃO DA SQUAD                                       |  |
|  |      Desenvolver o checkout mais rápido do varejo          |  |
|  |      brasileiro, com qualidade e previsibilidade.          |  |
|  +------------------------------------------------------------+  |
|  [chip integrantes] [chip líderes] ...                           |
|  [Aba Integrantes] [Aba Indicadores]                             |
+------------------------------------------------------------------+
```

- **Estrutura:** `<div>` irmão do bloco do cabeçalho, com margens laterais alinhadas ao `px-5` da seção: painel `rounded-xl border border-violet-500/20 bg-violet-500/[0.05] px-4 py-3` contendo ícone + coluna (rótulo + texto). Vive entre o `pb-3` do cabeçalho e a linha de chips (`px-5 pb-3`), sem tocar os dois blocos.
- **Ícone:** `Compass` do lucide dentro de círculo `bg-violet-500/15 text-violet-600 dark:text-violet-300`, 32px, com `aria-hidden="true"` (decorativo; o rótulo já nomeia o bloco).
- **Rótulo:** "MISSÃO DA SQUAD" — `text-[10px] font-bold uppercase tracking-wide text-violet-600 dark:text-violet-300` (mesma micro-tipografia dos rótulos de seção do perfil/itens do sistema).
- **Texto:** `text-sm font-medium text-zinc-800 dark:text-zinc-100`, `max-w-3xl`, **sem truncamento** — missão longa quebra em múltiplas linhas; é conteúdo de identidade, não metadado.
- **Estado vazio (sem missão):** variante neutra — `border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-zinc-950/60`, ícone e rótulo em zinc (`text-zinc-400`), texto `text-sm text-zinc-500 dark:text-zinc-400`: *"Missão não definida — defina em Organização → Squads."* Neutro de propósito: missão ausente orienta, não alarma (não é erro nem alerta clicável como os chips âmbar/rosé existentes).
- **Cabeçalho:** remove o `<p>` da missão; o título fica sozinho e o bloco esquerdo deixa de limitar a leitura ("max-w-xl" pode sair, sem impacto visual relevante).
- **Reatividade:** a faixa lê `selectedSquad` como hoje — trocar de squad no seletor atualiza missão junto de indicadores/cards, reforçando a troca de contexto.
- **Somente leitura:** nenhuma edição aqui (a fonte continua em Organização → Squads). Lápis de atalho é possível Fase B, fora desta change.
- **Dark mode:** pares claros/espelhos para cada token (fundo violeta 5% funciona nos dois temas; borda violeta 20% idem).

### Alternativa considerada e descartada
Manter no subtítulo elevando para 14px/médio: melhora a legibilidade, mas continua disputando a linha do título com seletor e CTA, e não cria o "momento de identidade" ao trocar de squad. A faixa separada resolve as duas coisas por custo visual baixo (uma faixa fina).

## Verificação

- `npm run lint` + suíte completa (sem testes novos — mudança presentacional; regressão existente cobre a tela) + `npm run build`
- Regressão manual no dev: squad **com** missão (faixa em destaque, texto longo sem truncar se houver) e squad **sem** missão (variante neutra), troca de squad atualizando a faixa, dark mode, viewport estreito
- Deploy somente com autorização separada; arquivar sincronizando o delta de `team-management`

## Fora de escopo

- Editar a missão na Gestão de Times; qualquer mudança de backend/dados; aplicar faixa equivalente em outras telas (Organização já exibe a missão no detalhe da squad selecionada)
