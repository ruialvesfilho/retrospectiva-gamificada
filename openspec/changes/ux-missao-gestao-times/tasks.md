## 1. Frontend — faixa de missão na Gestão de Times

- [x] 1.1 Em `TeamManagement.tsx`: remover o subtítulo da missão do cabeçalho e inserir a faixa de destaque em largura total entre o cabeçalho e os chips de indicadores — ícone Compass em círculo violeta (`aria-hidden`), rótulo "MISSÃO DA SQUAD" e texto da missão em `text-sm` médio sem truncamento (`max-w-3xl`), fundo/borda violeta suaves com paridade dark; variante neutra (sem cor de alerta) com a orientação "Missão não definida — defina em Organização → Squads" quando a squad não tem missão

## 2. Verificação

- [x] 2.1 `npm run lint` limpo, suíte completa verde e `npm run build` OK
- [x] 2.2 Regressão manual no dev: squad com missão (faixa em destaque entre cabeçalho e indicadores), squad sem missão (variante neutra), troca de squad atualizando a faixa, dark mode e viewport estreito; demais elementos do cabeçalho (seletor, CTA) e da tela inalterados
- [ ] 2.3 Deploy somente mediante autorização separada do usuário; após deploy validado, arquivar a change sincronizando o delta de `team-management`
