/**
 * Seed de demonstração para validar a Etapa 4 (encerramento persistente).
 *
 * Cria uma retrospectiva completa (cards, grupos, votos, kudos, ações e ROTI)
 * já posicionada na etapa 6 e ABERTA, pronta para o facilitador encerrar pela UI.
 *
 * Uso: npx tsx script/seed_demo_closure.ts
 */
import { runMigrations } from '../server/db/migrate.ts';
import { closeAllPools } from '../server/db/pool.ts';
import {
    createOrganizationWithOwner,
    createSquad,
    findOrCreateUserForLogin,
} from '../server/services/identityService.ts';
import {
    addKudos,
    createActionItem,
    createCard,
    moveOrClusterCard,
    renameCluster,
    toggleVote,
} from '../server/services/boardService.ts';
import {
    createRoom,
    getRoomSnapshot,
    joinOrUpdateParticipant,
    setRoomStage,
    submitRotiVote,
} from '../server/services/roomService.ts';
import type { UserProfile } from '../src/shared/retroTypes.ts';

const facilitator: UserProfile = {
    email: 'techlead@suaempresa.com.br',
    name: 'Clara Mendes',
    avatar: 'rocket',
    domain: 'suaempresa.com.br',
};

const bob: UserProfile = {
    email: 'bob@suaempresa.com.br',
    name: 'Bob Souza',
    avatar: 'terminal',
    domain: 'suaempresa.com.br',
};

const ana: UserProfile = {
    email: 'ana@suaempresa.com.br',
    name: 'Ana Lima',
    avatar: 'bug',
    domain: 'suaempresa.com.br',
};

await runMigrations();
const db: string | undefined = undefined;
const facilitatorUser = await findOrCreateUserForLogin({
    email: facilitator.email,
    name: facilitator.name,
    avatar: facilitator.avatar,
    provider: 'mock',
    subject: facilitator.email,
});
const demoOrg = await createOrganizationWithOwner({
    name: 'Organização de demonstração',
    creatorUserId: facilitatorUser.id,
});
const demoSquad = await createSquad({
    organizationId: demoOrg.id,
    name: 'Squad demo',
    actorUserId: facilitatorUser.id,
});

const room = await createRoom(
    {
        name: 'Sprint 42 — Encerramento (demo)',
        theme: 'deploy',
        previousRoomId: null,
        maxVotesPerUser: 5,
        facilitator,
        organizationId: demoOrg.id,
        squadId: demoSquad.id,
        facilitatorUserId: facilitatorUser.id,
    },
    db,
);

for (const user of [facilitator, bob, ana]) {
    await joinOrUpdateParticipant(room.id, user, true, db);
}

// Etapa 2 — coleta
await setRoomStage(room.id, facilitator.email, 2, db);
const c1 = await createCard(room.id, ana, 'build_passing', 'Pipeline de CI ficou 3x mais rápido com cache de deps', db);
const c2 = await createCard(room.id, bob, 'bugs_hotfixes', 'Flaky test no job de integração derrubou 4 builds', db);
const c3 = await createCard(room.id, bob, 'bugs_hotfixes', 'Timeout intermitente no healthcheck do deploy', db);
const c4 = await createCard(room.id, facilitator, 'tech_debt', 'Script de migração sem testes de rollback', db);
const c5 = await createCard(room.id, ana, 'refactor', 'Extrair cliente HTTP duplicado em 5 serviços', db);

// Etapa 3 — agrupamento
await setRoomStage(room.id, facilitator.email, 3, db);
await moveOrClusterCard(
    room.id,
    facilitator.email,
    { cardId: c3, targetColumnId: 'bugs_hotfixes', mergeWithCardId: c2 },
    db,
);
const clusterId = (await getRoomSnapshot(room.id, facilitator.email, db))!.clusters[0].id;
await renameCluster(room.id, clusterId, 'Estabilidade de build e deploy', db);

// Etapa 4 — votação (grupo + cards soltos)
await setRoomStage(room.id, facilitator.email, 4, db);
await toggleVote(room.id, facilitator.email, 'cluster', clusterId, db);
await toggleVote(room.id, bob.email, 'cluster', clusterId, db);
await toggleVote(room.id, ana.email, 'cluster', clusterId, db);
await toggleVote(room.id, bob.email, 'card', c1, db);
await toggleVote(room.id, ana.email, 'card', c1, db);
await toggleVote(room.id, facilitator.email, 'card', c5, db);

// Etapa 5 — ações
await setRoomStage(room.id, facilitator.email, 5, db);
await createActionItem(
    room.id,
    facilitator.email,
    {
        title: 'Estabilizar a suíte de integração com retry controlado',
        dueDate: '2026-12-05',
        assignees: [bob.email, ana.email],
        linkedClusterId: clusterId,
    },
    db,
);
await createActionItem(
    room.id,
    facilitator.email,
    {
        title: 'Documentar o cache de dependências no README de CI',
        dueDate: '2026-12-08',
        assignees: [ana.email],
        linkedCardId: c1,
    },
    db,
);
await createActionItem(
    room.id,
    facilitator.email,
    {
        title: 'Criar checklist de rollback para migrações',
        dueDate: '2026-12-12',
        assignees: [facilitator.email],
    },
    db,
);

await addKudos(room.id, bob, ana.email, 'Salvou o Deploy', 'Salvou o deploy na sexta à noite!', db);
await addKudos(room.id, ana, bob.email, 'Pair Programming Épico', 'Refactor do cliente HTTP ficou impecável', db);

// Etapa 6 — ROTI
await setRoomStage(room.id, facilitator.email, 6, db);
await submitRotiVote(room.id, facilitator.email, 5, 'Formato direto, tempo bem usado.', db);
await submitRotiVote(room.id, bob.email, 4, 'Bom, mas o agrupamento podia ser mais rápido.', db);
await submitRotiVote(room.id, ana.email, 5, 'Ações saíram bem definidas.', db);

const snap = (await getRoomSnapshot(room.id, facilitator.email, db))!;
console.log('Sala criada:', room.id);
console.log('  nome:', snap.room.name);
console.log('  etapa:', snap.room.stage, '| closedAt:', snap.room.closedAt);
console.log('  cards:', snap.cards.length, '| grupos:', snap.clusters.length);
console.log('  alvos de voto:', snap.voteTargets.length, '| ações:', snap.actions.length);
console.log('  roti:', snap.roti.length, '| kudos:', snap.kudos.length);
console.log('\nAbra: http://localhost:3000/?room=' + room.id);
await closeAllPools();
