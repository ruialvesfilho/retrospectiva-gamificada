import test from 'node:test';
import assert from 'node:assert/strict';

process.env.GOOGLE_CLIENT_ID = 'test-client-id';
process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';

const { appConfig } = await import('../config.ts');
const { closeAllPools, execute, getPool } = await import('../db/pool.ts');
const { runMigrations } = await import('../db/migrate.ts');
const {
    addSquadMember,
    createOrganizationWithOwner,
    createSquad,
    findOrCreateUserForLogin,
    TenancyError,
} = await import('./identityService.ts');
const { getOrganizationIntelligence, getSquadIntelligence } = await import('./intelligenceService.ts');

// --- Harness PG efêmero (mesmo padrão de tenancy.test.ts) -------------------

const testDatabaseUrls: string[] = [];
let testDbCounter = 0;

function adminConnectionString(): string {
    const url = new URL(appConfig.databaseUrl);
    url.pathname = '/postgres';
    return url.toString();
}

async function makeTestDb(): Promise<string> {
    testDbCounter += 1;
    const dbName = `retrolabs_intel_${process.pid}_${testDbCounter}`;
    const adminPool = getPool(adminConnectionString());
    await adminPool.query(`CREATE DATABASE "${dbName}"`);
    const url = new URL(appConfig.databaseUrl);
    url.pathname = `/${dbName}`;
    const connectionString = url.toString();
    await runMigrations(connectionString);
    testDatabaseUrls.push(connectionString);
    return connectionString;
}

test.after(async () => {
    const adminPool = getPool(adminConnectionString());
    for (const connectionString of testDatabaseUrls) {
        const dbName = new URL(connectionString).pathname.slice(1);
        await adminPool.query(
            'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1',
            [dbName],
        );
        await adminPool.query(`DROP DATABASE IF EXISTS "${dbName}"`);
    }
    await closeAllPools();
});

async function createUser(email: string, db: string, name = 'Usuária Teste') {
    return findOrCreateUserForLogin(
        { email, name, avatar: 'rocket', provider: 'google', subject: `sub-${email}` },
        db,
    );
}

async function insertSala(
    db: string,
    orgId: string,
    squadId: string,
    facilitatorEmail: string,
    facilitatorUserId: string,
    opts: { closedAt: string | null; createdAt: string },
): Promise<string> {
    const id = `sala_${crypto.randomUUID()}`;
    await execute(
        `INSERT INTO salas (id, organization_id, squad_id, name, facilitator_email, facilitator_user_id, closed_at, created_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [id, orgId, squadId, `Retro ${id.slice(-4)}`, facilitatorEmail, facilitatorUserId, opts.closedAt, opts.createdAt],
        db,
    );
    return id;
}

async function insertParticipante(db: string, salaId: string, email: string): Promise<void> {
    await execute(
        "INSERT INTO participantes (id, sala_id, email, name, joined_at) VALUES ($1,$2,$3,$4,'2026-11-10T14:00:00.000Z')",
        [`part_${crypto.randomUUID()}`, salaId, email, email.split('@')[0]],
        db,
    );
}

async function insertAcao(db: string, salaId: string, completed: number, createdByEmail: string): Promise<void> {
    await execute(
        "INSERT INTO plano_acao (id, sala_id, title, completed, created_by, created_at) VALUES ($1,$2,$3,$4,$5,'2026-11-10T16:00:00.000Z')",
        [`acao_${crypto.randomUUID()}`, salaId, 'Ação de teste', completed, createdByEmail],
        db,
    );
}

async function expectTenancyError(promise: Promise<unknown>, status: number): Promise<void> {
    await assert.rejects(promise, (err: unknown) => {
        assert.ok(err instanceof TenancyError, `esperava TenancyError, veio: ${String(err)}`);
        assert.equal(err.status, status);
        return true;
    });
}

// --- Fixture compartilhada ---------------------------------------------------

async function makeFixture() {
    const db = await makeTestDb();
    const owner = await createUser('dono@empresa.com', db);
    const lead = await createUser('lider@empresa.com', db);
    const member = await createUser('membro@empresa.com', db);
    const org = await createOrganizationWithOwner(
        { name: 'Org Inteligência', creatorUserId: owner.id },
        db,
    );
    const squadA = await createSquad({ organizationId: org.id, name: 'Squad A', actorUserId: owner.id }, db);
    const squadB = await createSquad({ organizationId: org.id, name: 'Squad B', actorUserId: owner.id }, db);

    for (const [userId, squadRole] of [[lead.id, 'lead'], [member.id, 'member']] as const) {
        await execute(
            'INSERT INTO organization_memberships (id, organization_id, user_id, role) VALUES ($1,$2,$3,$4)',
            [`memb_${crypto.randomUUID()}`, org.id, userId, 'member'],
            db,
        );
        await addSquadMember({
            organizationId: org.id, squadId: squadA.id, actorUserId: owner.id, targetUserId: userId, squadRole,
        }, db);
    }
    // Cinco membros extras na squad A: total de membros atuais = 7 (lead + 6).
    for (let i = 1; i <= 5; i += 1) {
        const extra = await createUser(`extra${i}@empresa.com`, db);
        await execute(
            'INSERT INTO organization_memberships (id, organization_id, user_id, role) VALUES ($1,$2,$3,$4)',
            [`memb_${crypto.randomUUID()}`, org.id, extra.id, 'member'],
            db,
        );
        await addSquadMember({
            organizationId: org.id, squadId: squadA.id, actorUserId: owner.id, targetUserId: extra.id, squadRole: 'member',
        }, db);
    }

    // Novembro/2026: duas encerradas (6 e 8 participantes; p1 repetido), uma aberta e uma de outubro.
    const sala1 = await insertSala(db, org.id, squadA.id, lead.email, lead.id, {
        closedAt: '2026-11-10T15:00:00.000Z', createdAt: '2026-11-10T14:00:00.000Z',
    });
    for (const email of ['p1@empresa.com', 'p2@empresa.com', 'p3@empresa.com', 'p4@empresa.com', 'p5@empresa.com', 'p6@empresa.com']) {
        await insertParticipante(db, sala1, email);
    }
    await insertAcao(db, sala1, 1, lead.email);
    await insertAcao(db, sala1, 0, lead.email);

    const sala2 = await insertSala(db, org.id, squadA.id, lead.email, lead.id, {
        closedAt: '2026-11-20T15:00:00.000Z', createdAt: '2026-11-20T14:00:00.000Z',
    });
    for (const email of ['p1@empresa.com', 'p7@empresa.com', 'p8@empresa.com', 'p9@empresa.com', 'p10@empresa.com', 'p11@empresa.com', 'p12@empresa.com', 'p13@empresa.com']) {
        await insertParticipante(db, sala2, email);
    }
    await insertAcao(db, sala2, 1, lead.email);

    const salaAberta = await insertSala(db, org.id, squadA.id, lead.email, lead.id, {
        closedAt: null, createdAt: '2026-11-25T14:00:00.000Z',
    });
    await insertParticipante(db, salaAberta, 'fantasma@empresa.com');
    await insertAcao(db, salaAberta, 1, lead.email);

    const salaOutubro = await insertSala(db, org.id, squadA.id, lead.email, lead.id, {
        closedAt: '2026-10-05T15:00:00.000Z', createdAt: '2026-10-05T14:00:00.000Z',
    });
    await insertParticipante(db, salaOutubro, 'antigo@empresa.com');

    return { db, owner, lead, member, org, squadA, squadB };
}

// --- Testes ------------------------------------------------------------------

test('fase4: indicadores da squad agregam realizadas, participação e ações do período', async () => {
    const { db, owner, lead, org, squadA } = await makeFixture();

    const intel = await getSquadIntelligence({
        organizationId: org.id,
        squadId: squadA.id,
        actorUserId: lead.id,
        from: '2026-11-01',
        to: '2026-11-30',
    }, db);

    assert.equal(intel.squadName, 'Squad A');
    assert.deepEqual(intel.period, { from: '2026-11-01', to: '2026-11-30' });
    assert.equal(intel.ceremoniesCompleted, 2);
    assert.equal(intel.participation.averageParticipants, 7);
    assert.equal(intel.participation.currentMembers, 7);
    assert.equal(intel.participation.participationRate, 100);
    assert.equal(intel.participation.uniqueParticipants, 13);
    assert.deepEqual(intel.actions, { created: 3, completed: 2, completionRate: 66.7 });

    // Owner/admin também acessa (canAdminSquad), com os mesmos números.
    const asOwner = await getSquadIntelligence({
        organizationId: org.id,
        squadId: squadA.id,
        actorUserId: owner.id,
        from: '2026-11-01',
        to: '2026-11-30',
    }, db);
    assert.equal(asOwner.ceremoniesCompleted, 2);
});

test('fase4: guardas — membro comum e líder de outra squad não veem indicadores alheios; consolidação é owner/admin', async () => {
    const { db, owner, lead, member, org, squadA, squadB } = await makeFixture();
    const period = { from: '2026-11-01', to: '2026-11-30' };

    // Membro comum da squad (sem liderança): 403 na squad.
    await expectTenancyError(
        getSquadIntelligence({ organizationId: org.id, squadId: squadA.id, actorUserId: member.id, ...period }, db),
        403,
    );

    // Líder da squad A pedindo a squad B (que não lidera): 403.
    await expectTenancyError(
        getSquadIntelligence({ organizationId: org.id, squadId: squadB.id, actorUserId: lead.id, ...period }, db),
        403,
    );

    const otherOrg = await createOrganizationWithOwner({ name: 'Outra Org', creatorUserId: owner.id }, db);
    await expectTenancyError(
        getSquadIntelligence({ organizationId: otherOrg.id, squadId: squadA.id, actorUserId: owner.id, ...period }, db),
        404,
    );

    // Consolidação: líder e membro recebem 403; owner recebe totais + breakdown com squad zerada.
    await expectTenancyError(
        getOrganizationIntelligence({ organizationId: org.id, actorUserId: lead.id, ...period }, db),
        403,
    );
    await expectTenancyError(
        getOrganizationIntelligence({ organizationId: org.id, actorUserId: member.id, ...period }, db),
        403,
    );

    const consolidated = await getOrganizationIntelligence(
        { organizationId: org.id, actorUserId: owner.id, ...period },
        db,
    );
    assert.equal(consolidated.totals.ceremoniesCompleted, 2);
    assert.equal(consolidated.totals.actions.created, 3);
    assert.equal(consolidated.totals.actions.completed, 2);
    assert.equal(consolidated.totals.participation.uniqueParticipants, 13);
    assert.equal(consolidated.squads.length, 2);
    const squadBRow = consolidated.squads.find((s) => s.squadId === squadB.id);
    assert.equal(squadBRow?.ceremoniesCompleted, 0);
    assert.equal(squadBRow?.participation.currentMembers, 0);
});

test('fase4: período padrão (90 dias), inválido e vazio', async () => {
    const { db, owner, org, squadA } = await makeFixture();

    const withDefault = await getSquadIntelligence({
        organizationId: org.id, squadId: squadA.id, actorUserId: owner.id,
    }, db);
    const toMs = Date.parse(`${withDefault.period.to}T00:00:00.000Z`);
    const fromMs = Date.parse(`${withDefault.period.from}T00:00:00.000Z`);
    assert.equal(Math.round((toMs - fromMs) / 86_400_000), 89);

    await expectTenancyError(
        getSquadIntelligence({ organizationId: org.id, squadId: squadA.id, actorUserId: owner.id, from: '2026-12-01', to: '2026-11-01' }, db),
        400,
    );
    await expectTenancyError(
        getSquadIntelligence({ organizationId: org.id, squadId: squadA.id, actorUserId: owner.id, from: '10/11/2026', to: '2026-11-30' }, db),
        400,
    );
    await expectTenancyError(
        getOrganizationIntelligence({ organizationId: org.id, actorUserId: owner.id, from: '2026-02-30' }, db),
        400,
    );

    const empty = await getSquadIntelligence({
        organizationId: org.id, squadId: squadA.id, actorUserId: owner.id, from: '2030-01-01', to: '2030-01-31',
    }, db);
    assert.equal(empty.ceremoniesCompleted, 0);
    assert.equal(empty.participation.averageParticipants, 0);
    assert.equal(empty.participation.participationRate, 0);
    assert.equal(empty.participation.uniqueParticipants, 0);
    assert.deepEqual(empty.actions, { created: 0, completed: 0, completionRate: 0 });
});
