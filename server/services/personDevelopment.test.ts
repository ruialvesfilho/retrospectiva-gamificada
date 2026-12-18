import test from 'node:test';
import assert from 'node:assert/strict';

process.env.GOOGLE_CLIENT_ID = 'test-client-id';
process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';

const { appConfig } = await import('../config.ts');
const { closeAllPools, execute, getPool, queryOne } = await import('../db/pool.ts');
const { runMigrations } = await import('../db/migrate.ts');
const {
    addSquadMember,
    createOrganizationWithOwner,
    createPerson,
    createSquad,
    deletePerson,
    findOrCreateUserForLogin,
} = await import('./identityService.ts');
const {
    createPersonSkill,
    deletePersonSkill,
    listPersonSkills,
    updatePersonSkill,
} = await import('./personDevelopmentService.ts');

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
    const dbName = `retrolabs_perfil_${process.pid}_${testDbCounter}`;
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

async function addOrgMember(db: string, organizationId: string, userId: string, role = 'member') {
    await execute(
        'INSERT INTO organization_memberships (id, organization_id, user_id, role) VALUES ($1,$2,$3,$4)',
        [`memb_${crypto.randomUUID()}`, organizationId, userId, role],
        db,
    );
}

function rejectsWithStatus(status: number) {
    return (err: unknown) =>
        err instanceof Error && (err as { status?: number }).status === status;
}

/**
 * C seed: uma organização, duas squads (A e B), líder em cada uma, uma
 * pessoa com ficha na squad A vinculada à conta `plain` (membro da A) e
 * um usuário externo à squads (`outsider`, só membro da organização).
 */
async function seed(db: string) {
    const owner = await createUser('dono@empresa.com', db);
    const leadA = await createUser('lidera@empresa.com', db);
    const leadB = await createUser('liderb@empresa.com', db);
    const plain = await createUser('pessoa@empresa.com', db);
    const outsider = await createUser('externo@empresa.com', db);

    const org = await createOrganizationWithOwner(
        { name: 'Org Perfil', creatorUserId: owner.id },
        db,
    );
    const squadA = await createSquad({ organizationId: org.id, name: 'Squad A', actorUserId: owner.id }, db);
    const squadB = await createSquad({ organizationId: org.id, name: 'Squad B', actorUserId: owner.id }, db);

    for (const user of [leadA, leadB, plain, outsider]) {
        await addOrgMember(db, org.id, user.id);
    }
    await addSquadMember({ organizationId: org.id, squadId: squadA.id, actorUserId: owner.id, targetUserId: leadA.id, squadRole: 'lead' }, db);
    await addSquadMember({ organizationId: org.id, squadId: squadB.id, actorUserId: owner.id, targetUserId: leadB.id, squadRole: 'lead' }, db);
    await addSquadMember({ organizationId: org.id, squadId: squadA.id, actorUserId: owner.id, targetUserId: plain.id, squadRole: 'member' }, db);

    const person = await createPerson({
        organizationId: org.id,
        squadId: squadA.id,
        actorUserId: owner.id,
        name: 'Pessoa Perfil',
        email: 'pessoa@empresa.com',
        userId: plain.id,
        jobTitle: 'Desenvolvedora',
        seniority: 'mid',
        primaryStack: 'TypeScript, React',
    }, db);

    return { owner, leadA, leadB, plain, outsider, org, squadA, squadB, person };
}

// --- CRUD de Hard Skills ------------------------------------------------------

test('perfil fase1: CRUD de Hard Skills com níveis, duplicidade e validações', async () => {
    const db = await makeTestDb();
    const { owner, org, person } = await seed(db);

    const kubernetes = await createPersonSkill({
        organizationId: org.id, personId: person.id, actorUserId: owner.id,
        name: 'Kubernetes', level: 3,
    }, db);
    assert.equal(kubernetes.kind, 'hard');
    assert.equal(kubernetes.level, 3);
    assert.equal(kubernetes.person_id, person.id);

    const python = await createPersonSkill({
        organizationId: org.id, personId: person.id, actorUserId: owner.id,
        name: 'Python', level: 1,
    }, db);

    const listed = await listPersonSkills(org.id, person.id, owner.id, 'hard', db);
    assert.deepEqual(listed.map((s) => s.name), ['Kubernetes', 'Python']);

    const updated = await updatePersonSkill({
        organizationId: org.id, personId: person.id, skillId: python.id,
        actorUserId: owner.id, level: 2,
    }, db);
    assert.equal(updated.level, 2);

    const renamed = await updatePersonSkill({
        organizationId: org.id, personId: person.id, skillId: python.id,
        actorUserId: owner.id, name: 'Python 3',
    }, db);
    assert.equal(renamed.name, 'Python 3');

    await assert.rejects(
        createPersonSkill({
            organizationId: org.id, personId: person.id, actorUserId: owner.id,
            name: ' kubernetes ', level: 2,
        }, db),
        rejectsWithStatus(409),
    );
    await assert.rejects(
        createPersonSkill({
            organizationId: org.id, personId: person.id, actorUserId: owner.id,
            name: 'Docker', level: 5,
        }, db),
        rejectsWithStatus(400),
    );
    await assert.rejects(
        createPersonSkill({
            organizationId: org.id, personId: person.id, actorUserId: owner.id,
            name: '   ', level: 2,
        }, db),
        rejectsWithStatus(400),
    );

    await deletePersonSkill(org.id, person.id, python.id, owner.id, 'hard', db);
    assert.deepEqual(
        (await listPersonSkills(org.id, person.id, owner.id, 'hard', db)).map((s) => s.name),
        ['Kubernetes'],
    );
    await assert.rejects(
        deletePersonSkill(org.id, person.id, python.id, owner.id, 'hard', db),
        rejectsWithStatus(404),
    );
    await assert.rejects(
        updatePersonSkill({
            organizationId: org.id, personId: person.id, skillId: python.id,
            actorUserId: owner.id, level: 1,
        }, db),
        rejectsWithStatus(404),
    );
});

// --- Matriz de autorização ------------------------------------------------------

test('perfil fase1: somente líder da squad da ficha ou owner/admin gerem o perfil', async () => {
    const db = await makeTestDb();
    const { owner, leadA, leadB, plain, outsider, org, person } = await seed(db);

    // Owner (admin da organização) e líder da squad da ficha: permitidos.
    const skill = await createPersonSkill({
        organizationId: org.id, personId: person.id, actorUserId: leadA.id,
        name: 'PostgreSQL', level: 2,
    }, db);
    assert.equal(skill.level, 2);
    assert.equal((await listPersonSkills(org.id, person.id, owner.id, 'hard', db)).length, 1);
    assert.equal((await listPersonSkills(org.id, person.id, leadA.id, 'hard', db)).length, 1);

    // Líder de outra squad: negado em leitura e escrita.
    await assert.rejects(listPersonSkills(org.id, person.id, leadB.id, 'hard', db), rejectsWithStatus(403));
    await assert.rejects(
        createPersonSkill({
            organizationId: org.id, personId: person.id, actorUserId: leadB.id,
            name: 'Redis', level: 1,
        }, db),
        rejectsWithStatus(403),
    );
    await assert.rejects(
        updatePersonSkill({
            organizationId: org.id, personId: person.id, skillId: skill.id,
            actorUserId: leadB.id, level: 3,
        }, db),
        rejectsWithStatus(403),
    );
    await assert.rejects(
        deletePersonSkill(org.id, person.id, skill.id, leadB.id, 'hard', db),
        rejectsWithStatus(403),
    );

    // A própria pessoa (membro comum da squad) e membro sem vínculo: negados.
    await assert.rejects(listPersonSkills(org.id, person.id, plain.id, 'hard', db), rejectsWithStatus(403));
    await assert.rejects(listPersonSkills(org.id, person.id, outsider.id, 'hard', db), rejectsWithStatus(403));

    // Outra organização não enxerga a ficha (404 sem vazar existência).
    const otherOwner = await createUser('dono2@empresa.com', db);
    const otherOrg = await createOrganizationWithOwner(
        { name: 'Org Vizinha', creatorUserId: otherOwner.id },
        db,
    );
    await assert.rejects(
        listPersonSkills(otherOrg.id, person.id, otherOwner.id, 'hard', db),
        rejectsWithStatus(404),
    );
});

// --- Cascata e troca de gestor ao mover a ficha -------------------------------

test('perfil fase1: mover a ficha troca o gestor; excluir a ficha apaga as skills', async () => {
    const db = await makeTestDb();
    const { owner, leadA, leadB, org, squadB, person } = await seed(db);

    await createPersonSkill({
        organizationId: org.id, personId: person.id, actorUserId: owner.id,
        name: 'Go', level: 2,
    }, db);

    // A movimentação de ficha entre squads é operação administrativa (SQL);
    // o guard do perfil acompanha a squad atual da ficha.
    await execute('UPDATE persons SET squad_id = $1 WHERE id = $2', [squadB.id, person.id], db);
    assert.equal((await listPersonSkills(org.id, person.id, leadB.id, 'hard', db)).length, 1);
    await assert.rejects(listPersonSkills(org.id, person.id, leadA.id, 'hard', db), rejectsWithStatus(403));

    await deletePerson({
        organizationId: org.id,
        squadId: squadB.id,
        actorUserId: owner.id,
        personId: person.id,
    }, db);
    const remaining = await queryOne<{ c: number }>(
        'SELECT count(*)::int AS c FROM person_skills WHERE person_id = $1',
        [person.id],
        db,
    );
    assert.equal(remaining?.c, 0);
    await assert.rejects(
        listPersonSkills(org.id, person.id, owner.id, 'hard', db),
        rejectsWithStatus(404),
    );
});
