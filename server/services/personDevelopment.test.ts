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
    createPersonPoint,
    createPersonSkill,
    deletePersonPoint,
    deletePersonSkill,
    listPersonPoints,
    listPersonSkills,
    updatePersonPoint,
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

// --- Fase 2: Soft Skills -------------------------------------------------------

test('perfil fase2: CRUD de Soft Skills isolado das Hard Skills, com duplicidade por tipo', async () => {
    const db = await makeTestDb();
    const { owner, org, person } = await seed(db);

    const comunicacao = await createPersonSkill({
        organizationId: org.id, personId: person.id, actorUserId: owner.id,
        kind: 'soft', name: 'Comunicação', level: 3,
    }, db);
    assert.equal(comunicacao.kind, 'soft');
    assert.equal(comunicacao.level, 3);

    const empatia = await createPersonSkill({
        organizationId: org.id, personId: person.id, actorUserId: owner.id,
        kind: 'soft', name: 'Empatia', level: 2,
    }, db);

    // Isolamento: cada tipo lista somente os seus registros.
    assert.deepEqual(
        (await listPersonSkills(org.id, person.id, owner.id, 'soft', db)).map((s) => s.name),
        ['Comunicação', 'Empatia'],
    );
    assert.deepEqual(await listPersonSkills(org.id, person.id, owner.id, 'hard', db), []);

    // Editar/remover mirando o tipo errado não encontra o registro.
    await assert.rejects(
        updatePersonSkill({
            organizationId: org.id, personId: person.id, skillId: empatia.id,
            actorUserId: owner.id, kind: 'hard', level: 3,
        }, db),
        rejectsWithStatus(404),
    );
    await assert.rejects(
        deletePersonSkill(org.id, person.id, empatia.id, owner.id, 'hard', db),
        rejectsWithStatus(404),
    );

    const updated = await updatePersonSkill({
        organizationId: org.id, personId: person.id, skillId: empatia.id,
        actorUserId: owner.id, kind: 'soft', level: 3,
    }, db);
    assert.equal(updated.level, 3);

    // Duplicidade dentro das Soft Skills (ignorando caixa/espaços): 409.
    await assert.rejects(
        createPersonSkill({
            organizationId: org.id, personId: person.id, actorUserId: owner.id,
            kind: 'soft', name: ' comunicação ', level: 1,
        }, db),
        rejectsWithStatus(409),
    );

    // O mesmo nome pode existir como Hard Skill e como Soft Skill da pessoa.
    const liderancaHard = await createPersonSkill({
        organizationId: org.id, personId: person.id, actorUserId: owner.id,
        kind: 'hard', name: 'Liderança', level: 2,
    }, db);
    assert.equal(liderancaHard.kind, 'hard');
    const liderancaSoft = await createPersonSkill({
        organizationId: org.id, personId: person.id, actorUserId: owner.id,
        kind: 'soft', name: 'liderança', level: 1,
    }, db);
    assert.equal(liderancaSoft.kind, 'soft');
    assert.equal((await listPersonSkills(org.id, person.id, owner.id, 'soft', db)).length, 3);
    assert.equal((await listPersonSkills(org.id, person.id, owner.id, 'hard', db)).length, 1);

    // Tipo inválido é rejeitado.
    await assert.rejects(
        createPersonSkill({
            organizationId: org.id, personId: person.id, actorUserId: owner.id,
            kind: 'medium' as 'soft', name: 'Teste', level: 1,
        }, db),
        rejectsWithStatus(400),
    );
    await assert.rejects(
        listPersonSkills(org.id, person.id, owner.id, 'medium' as 'soft', db),
        rejectsWithStatus(400),
    );

    await deletePersonSkill(org.id, person.id, comunicacao.id, owner.id, 'soft', db);
    assert.deepEqual(
        (await listPersonSkills(org.id, person.id, owner.id, 'soft', db)).map((s) => s.name),
        ['Empatia', 'liderança'],
    );
    // As Hard Skills permanecem intactas.
    assert.equal((await listPersonSkills(org.id, person.id, owner.id, 'hard', db)).length, 1);
});

test('perfil fase2: autorização das Soft Skills segue a mesma regra do perfil', async () => {
    const db = await makeTestDb();
    const { owner, leadA, leadB, plain, outsider, org, person } = await seed(db);

    const skill = await createPersonSkill({
        organizationId: org.id, personId: person.id, actorUserId: leadA.id,
        kind: 'soft', name: 'Trabalho em equipe', level: 2,
    }, db);
    assert.equal((await listPersonSkills(org.id, person.id, owner.id, 'soft', db)).length, 1);

    await assert.rejects(listPersonSkills(org.id, person.id, leadB.id, 'soft', db), rejectsWithStatus(403));
    await assert.rejects(
        createPersonSkill({
            organizationId: org.id, personId: person.id, actorUserId: leadB.id,
            kind: 'soft', name: 'Foco', level: 1,
        }, db),
        rejectsWithStatus(403),
    );
    await assert.rejects(
        updatePersonSkill({
            organizationId: org.id, personId: person.id, skillId: skill.id,
            actorUserId: leadB.id, kind: 'soft', level: 3,
        }, db),
        rejectsWithStatus(403),
    );
    await assert.rejects(
        deletePersonSkill(org.id, person.id, skill.id, leadB.id, 'soft', db),
        rejectsWithStatus(403),
    );
    await assert.rejects(listPersonSkills(org.id, person.id, plain.id, 'soft', db), rejectsWithStatus(403));
    await assert.rejects(listPersonSkills(org.id, person.id, outsider.id, 'soft', db), rejectsWithStatus(403));
});

test('perfil fase2: excluir a ficha apaga também as Soft Skills', async () => {
    const db = await makeTestDb();
    const { owner, org, squadA, person } = await seed(db);

    await createPersonSkill({
        organizationId: org.id, personId: person.id, actorUserId: owner.id,
        kind: 'soft', name: 'Resiliência', level: 2,
    }, db);
    await createPersonSkill({
        organizationId: org.id, personId: person.id, actorUserId: owner.id,
        kind: 'hard', name: 'SQL', level: 2,
    }, db);

    await deletePerson({
        organizationId: org.id,
        squadId: squadA.id,
        actorUserId: owner.id,
        personId: person.id,
    }, db);
    const remaining = await queryOne<{ c: number }>(
        'SELECT count(*)::int AS c FROM person_skills WHERE person_id = $1',
        [person.id],
        db,
    );
    assert.equal(remaining?.c, 0);
});

// --- Fase 3: Pontos +/− --------------------------------------------------------

test('perfil fase3: CRUD de pontos dos dois tipos, mover de coluna e duplicidade por tipo', async () => {
    const db = await makeTestDb();
    const { owner, org, person } = await seed(db);

    const estudioso = await createPersonPoint({
        organizationId: org.id, personId: person.id, actorUserId: owner.id,
        kind: 'strength', title: 'Estudioso',
    }, db);
    assert.equal(estudioso.kind, 'strength');
    assert.equal(estudioso.title, 'Estudioso');

    const prolixo = await createPersonPoint({
        organizationId: org.id, personId: person.id, actorUserId: owner.id,
        kind: 'attention', title: 'Prolixo',
    }, db);
    assert.equal(prolixo.kind, 'attention');

    // Todos e por tipo; skills permanecem separadas.
    assert.equal((await listPersonPoints(org.id, person.id, owner.id, undefined, db)).length, 2);
    assert.deepEqual(
        (await listPersonPoints(org.id, person.id, owner.id, 'strength', db)).map((s) => s.title),
        ['Estudioso'],
    );
    assert.deepEqual(
        (await listPersonPoints(org.id, person.id, owner.id, 'attention', db)).map((s) => s.title),
        ['Prolixo'],
    );
    assert.deepEqual(await listPersonSkills(org.id, person.id, owner.id, 'hard', db), []);

    // Editar movendo de coluna: sai de strength e entra em attention.
    const moved = await updatePersonPoint({
        organizationId: org.id, personId: person.id, pointId: estudioso.id,
        actorUserId: owner.id, kind: 'attention',
    }, db);
    assert.equal(moved.kind, 'attention');
    assert.deepEqual(await listPersonPoints(org.id, person.id, owner.id, 'strength', db), []);
    assert.deepEqual(
        (await listPersonPoints(org.id, person.id, owner.id, 'attention', db)).map((s) => s.title),
        ['Estudioso', 'Prolixo'],
    );

    const renamed = await updatePersonPoint({
        organizationId: org.id, personId: person.id, pointId: prolixo.id,
        actorUserId: owner.id, title: 'Prolixo demais',
    }, db);
    assert.equal(renamed.title, 'Prolixo demais');

    // Duplicidade dentro do mesmo tipo (ignorando caixa/espaços): 409.
    await assert.rejects(
        createPersonPoint({
            organizationId: org.id, personId: person.id, actorUserId: owner.id,
            kind: 'attention', title: ' estudioso ',
        }, db),
        rejectsWithStatus(409),
    );

    // O mesmo título pode existir nos dois tipos.
    const intensoAttention = await createPersonPoint({
        organizationId: org.id, personId: person.id, actorUserId: owner.id,
        kind: 'attention', title: 'Intenso',
    }, db);
    assert.equal(intensoAttention.kind, 'attention');
    const intensoStrength = await createPersonPoint({
        organizationId: org.id, personId: person.id, actorUserId: owner.id,
        kind: 'strength', title: 'intenso',
    }, db);
    assert.equal(intensoStrength.kind, 'strength');

    // Validações: tipo inválido, título vazio e ponto inexistente.
    await assert.rejects(
        createPersonPoint({
            organizationId: org.id, personId: person.id, actorUserId: owner.id,
            kind: 'medium' as 'strength', title: 'Teste',
        }, db),
        rejectsWithStatus(400),
    );
    await assert.rejects(
        createPersonPoint({
            organizationId: org.id, personId: person.id, actorUserId: owner.id,
            kind: 'strength', title: '   ',
        }, db),
        rejectsWithStatus(400),
    );
    await assert.rejects(
        updatePersonPoint({
            organizationId: org.id, personId: person.id, pointId: 'point_inexistente',
            actorUserId: owner.id, title: 'Novo',
        }, db),
        rejectsWithStatus(404),
    );

    await deletePersonPoint(org.id, person.id, prolixo.id, owner.id, db);
    assert.equal((await listPersonPoints(org.id, person.id, owner.id, undefined, db)).length, 3);
    await assert.rejects(
        deletePersonPoint(org.id, person.id, prolixo.id, owner.id, db),
        rejectsWithStatus(404),
    );
});

test('perfil fase3: autorização dos pontos segue a mesma regra do perfil', async () => {
    const db = await makeTestDb();
    const { owner, leadA, leadB, plain, outsider, org, person } = await seed(db);

    const point = await createPersonPoint({
        organizationId: org.id, personId: person.id, actorUserId: leadA.id,
        kind: 'strength', title: 'Curioso',
    }, db);
    assert.equal((await listPersonPoints(org.id, person.id, owner.id, undefined, db)).length, 1);

    await assert.rejects(listPersonPoints(org.id, person.id, leadB.id, undefined, db), rejectsWithStatus(403));
    await assert.rejects(
        createPersonPoint({
            organizationId: org.id, personId: person.id, actorUserId: leadB.id,
            kind: 'attention', title: 'Atrasado',
        }, db),
        rejectsWithStatus(403),
    );
    await assert.rejects(
        updatePersonPoint({
            organizationId: org.id, personId: person.id, pointId: point.id,
            actorUserId: leadB.id, title: 'Outro',
        }, db),
        rejectsWithStatus(403),
    );
    await assert.rejects(
        deletePersonPoint(org.id, person.id, point.id, leadB.id, db),
        rejectsWithStatus(403),
    );
    await assert.rejects(listPersonPoints(org.id, person.id, plain.id, undefined, db), rejectsWithStatus(403));
    await assert.rejects(listPersonPoints(org.id, person.id, outsider.id, undefined, db), rejectsWithStatus(403));

    const otherOwner = await createUser('dono3@empresa.com', db);
    const otherOrg = await createOrganizationWithOwner(
        { name: 'Org Vizinhos', creatorUserId: otherOwner.id },
        db,
    );
    await assert.rejects(
        listPersonPoints(otherOrg.id, person.id, otherOwner.id, undefined, db),
        rejectsWithStatus(404),
    );
});

test('perfil fase3: excluir a ficha apaga também os pontos', async () => {
    const db = await makeTestDb();
    const { owner, org, squadA, person } = await seed(db);

    await createPersonPoint({
        organizationId: org.id, personId: person.id, actorUserId: owner.id,
        kind: 'strength', title: 'Pontual',
    }, db);
    await createPersonSkill({
        organizationId: org.id, personId: person.id, actorUserId: owner.id,
        kind: 'hard', name: 'SQL', level: 2,
    }, db);

    await deletePerson({
        organizationId: org.id,
        squadId: squadA.id,
        actorUserId: owner.id,
        personId: person.id,
    }, db);
    const remainingPoints = await queryOne<{ c: number }>(
        'SELECT count(*)::int AS c FROM person_points WHERE person_id = $1',
        [person.id],
        db,
    );
    assert.equal(remainingPoints?.c, 0);
    const remainingSkills = await queryOne<{ c: number }>(
        'SELECT count(*)::int AS c FROM person_skills WHERE person_id = $1',
        [person.id],
        db,
    );
    assert.equal(remainingSkills?.c, 0);
});
