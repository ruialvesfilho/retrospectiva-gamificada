## Why

Os quatro temas atuais (`deploy`, `rpg`, `f1`, `classic`) compartilham o mesmo registro emocional: são todos tensos, técnicos ou competitivos. Isso limita a adoção por equipes que já chegam cansadas de incidentes e reduz a percepção de variedade do produto, porque a única coisa que muda entre temas é a paleta e o nome do boss — as seis etapas da cerimônia permanecem idênticas em todos.

Duas lacunas de produto motivam esta mudança:

1. **Engajamento por meme interno.** Um tema ancorado em cultura pop reconhecível cria piadas internas que sobrevivem à cerimônia e puxam as pessoas de volta para a próxima retrospectiva.
2. **Contrapeso emocional.** Falta um tema leve e afetivo que reduza a carga emocional da cerimônia sem perder estrutura. Hoje, uma equipe que acabou de passar por uma crise só tem opções que reforçam o tom de crise.

Esta mudança adiciona dois temas novos — **Cidade Livre** (inspirado em jogos de mundo aberto urbano) e **Reino Cogumelo** (inspirado em plataforma/jardim) — e, mais importante, introduz a infraestrutura para que temas possam renomear **etapas** e **colunas**, não apenas cores. Sem essa infraestrutura, qualquer tema novo seria cosmético.

## What Changes

- Adiciona dois novos `ThemeId`: `cidade-livre` e `reino-cogumelo`.
- Estende o contrato de tema para permitir **rótulos de etapa por tema** (título curto, título e dica de facilitação), preservando as etapas globais como fallback quando um tema não as redefine.
- Cada tema novo define **quatro colunas de board** com vocabulário próprio, reaproveitando o layout de 4 colunas que já existe.
- Adiciona **rótulos de "Nível de Procura"** ao tema Cidade Livre, mapeados sobre o motor de alertas/pacing já entregue (`timerAlertLevel`, `PacingIndicator`) — sem criar um segundo sistema de alertas.
- Adiciona **rótulos afetivos de progresso** ao tema Reino Cogumelo, mapeados sobre o mesmo motor.
- Introduz um **teste de contrato de tema** que falha se um `ThemeId` existir sem configuração correspondente, ou se uma configuração tiver colunas/etapas inconsistentes.
- Introduz um **pipeline de importação de material externo** (pasta de entrada com baseline de checksums) para trazer arte e definições vindas de protótipo externo sem sobrescrever arquivos existentes de forma silenciosa.

Fora de escopo: novos temas além dos dois citados; mudanças no motor de alertas; mudanças no esquema do banco.

## Capabilities

### New Capabilities

- `theme-catalog`: catálogo de temas de retrospectiva — registro de temas disponíveis, contrato de configuração visual e textual, rótulos de etapa e coluna por tema, mapeamento de níveis de alerta para linguagem temática, e garantias de integridade entre o identificador do tema e sua configuração.

### Modified Capabilities

Nenhuma. As capabilities existentes (`retrospective-workflow`, `facilitation-pacing`) descrevem o comportamento do fluxo e do motor de pacing; esta mudança não altera nenhum de seus requisitos — apenas consome seus estados (`AlertLevel`, `PacingResult`) para apresentá-los com vocabulário temático.

## Impact

**Código afetado**

- `src/shared/retroTypes.ts` — união `ThemeId` estendida; novos tipos de rótulo temático.
- `src/shared/retroThemes.ts` — duas novas entradas em `RETRO_THEMES`; estrutura de etapas passa a admitir override por tema.
- `src/components/RoomBrowser.tsx` — seletor de tema já itera `Object.keys(RETRO_THEMES)`, portanto os dois temas aparecem automaticamente; precisa acomodar 6 cards.
- `src/components/StageStepper.tsx`, `HeaderBar.tsx`, `ActionStage.tsx`, `BoardStage.tsx` — consomem rótulos de etapa/coluna via tema em vez de `STAGES` global.
- `src/assets/images/` — dois novos banners 1376×768.
- Testes — novo arquivo de contrato de tema.

**Compatibilidade**

- Salas existentes guardam `theme` como `TEXT`; valores desconhecidos já caem em `'deploy'` (`roomService.ts:121,154,290`). Nenhuma migração de banco é necessária.
- Nenhuma sala existente muda de aparência: os quatro temas atuais mantêm exatamente os mesmos valores.

**Riscos**

- A degradação silenciosa para `'deploy'` mascara erros de registro. O teste de contrato existe justamente para tornar essa falha ruidosa em tempo de build.
- O projeto não está sob controle de versão; a importação de arte externa precisa de baseline de checksums para ser auditável e reversível.