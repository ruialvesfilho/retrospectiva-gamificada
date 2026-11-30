## 1. Exibição do facilitador no card da sala

- [x] 1.1 Em `src/components/RoomBrowser.tsx`, extrair `const isFacilitator = r.facilitatorEmail === user.email;` por card e usá-la tanto na nova linha de metadados quanto na condição que renderiza o botão "Excluir"; verificar com `npm run lint` que não há duplicação de condição
- [x] 1.2 Adicionar à linha de metadados do card um item com ícone de usuário exibindo `Facilitador: você` quando `isFacilitator` for verdadeiro e `Facilitador: <r.facilitatorEmail>` caso contrário, com `title`/`aria-label` contendo o e-mail completo; verificar no navegador que ambos os casos aparecem corretamente
- [x] 1.3 Garantir que o novo item respeite o `flex-wrap` e o `min-w-0` da linha existente e que e-mails longos não quebrem o layout; verificar visualmente em viewport estreita (≤ 640px) e nos temas claro e escuro

## 2. Verificação

- [x] 2.1 Executar `npm run lint`, `npm test` e `npm run build` e verificar que todos passam
- [x] 2.2 Validar na lista de salas que uma sala cujo facilitador é o usuário logado mostra `Facilitador: você`, que uma sala de outro facilitador mostra o e-mail, e que uma sala encerrada do histórico também exibe o facilitador; confirmar também que o botão "Excluir" continua aparecendo apenas nas salas do próprio usuário