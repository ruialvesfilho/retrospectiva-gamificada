import test from 'node:test';
import assert from 'node:assert/strict';

process.env.GOOGLE_CLIENT_ID = 'test-client-id';
process.env.GOOGLE_CLIENT_SECRET = 'test-client-secret';

const { appConfig } = await import('../config.ts');
const { closeAllPools, execute, getPool, queryOne } = await import('../db/pool.ts');
const { runMigrations } = await import('../db/migrate.ts');
const {
    acceptInvitation,
    addSquadMember,
    archiveSquad,
    archiveTribe,
    changeOrganizationMemberRole,
    createInvitation,
    createOrganizationWithOwner,
    createPerson,
    createSquad,
    createTribe,
    deletePerson,
    ensureDevBootstrap,
    ensureDomainOrganizationMemberships,
    findOrCreateUserForLogin,
    getMembership,
    getUserByEmail,
    listOrganizationMembers,
    listOrganizationsForUser,
    listPersons,
    listSquadMembers,
    listSquads,
    listTribes,
    removeOrganizationMember,
    removeSquadMember,
    renameOrganization,
    renameSquad,
    resolveOrganizationContext,
    updatePerson,
    updateSquad,
    getSquadRole,
} = await import('./identityService.ts');
const { exchangeGoogleCodeForEmail, issueSessionJwt, verifySessionJwt } = await import('../auth.ts');

// --- Harness PG efêmero (mesmo padrão de retroFlow.test.ts) -----------------

const testDatabaseUrls: string[] = [];
let testDbCounter = 0;

function adminConnectionString(): string {
    const url = new URL(appConfig.databaseUrl);
    url.pathname = '/postgres';
    return url.toString();
}

async function makeTestDb(): Promise<string> {
    testDbCounter += 1;
    const dbName = `retrolabs_tenancy_${process.pid}_${testDbCounter}`;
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

// --- 5.1 Identidade ---------------------------------------------------------

test('login novo cria conta reutilizável e login retornante reaproveita o mesmo usuário', async () => {
    const db = await makeTestDb();
    const first = await findOrCreateUserForLogin(
        { email: '  Alice@EMPRESA.com.br ', name: 'Alice', avatar: 'rocket', provider: 'google', subject: 'sub-123' },
        db,
    );
    assert.equal(first.email, 'alice@empresa.com.br');

    const second = await findOrCreateUserForLogin(
        { email: 'alice@empresa.com.br', name: 'Alice Cooper', avatar: 'bug', provider: 'google', subject: 'sub-123' },
        db,
    );
    assert.equal(second.id, first.id);
    assert.equal(second.name, 'Alice Cooper');

    const byEmail = await getUserByEmail('ALICE@empresa.com.br', db);
    assert.equal(byEmail?.id, first.id);
});

test('user_id viaja no JWT e a verificação não impõe domínio global único', async () => {
    const token = await issueSessionJwt(
        { email: 'bob@outro dominio.com.br', name: 'Bob', avatar: 'terminal', domain: 'outro dominio.com.br' },
        'user_abc',
    );
    const verified = await verifySessionJwt(token);
    // E-mail com espaço é inválido; domínio livre (sem ser o corporativo) passa.
    assert.equal(verified, null);

    const token2 = await issueSessionJwt(
        { email: 'Bob@QualquerDominio.com.br', name: 'Bob', avatar: 'bug', domain: 'qualquerdominio.com.br' },
        'user_abc',
    );
    const verified2 = await verifySessionJwt(token2);
    assert.equal(verified2?.userId, 'user_abc');
    assert.equal(verified2?.email, 'bob@qualquerdominio.com.br');
    assert.equal(verified2?.domain, 'qualquerdominio.com.br');
});

test('login Google sem e-mail verificado é rejeitado', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async (input: string | URL | Request) => {
        const url = String(input);
        if (url.includes('oauth2.googleapis.com/token')) {
            return { ok: true, json: async () => ({ access_token: 'tok' }) } as Response;
        }
        return {
            ok: true,
            json: async () => ({ email: 'mallory@empresa.com.br', verified_email: false, name: 'Mallory', sub: 's1' }),
        } as Response;
    }) as typeof fetch;
    try {
        await assert.rejects(
            exchangeGoogleCodeForEmail('code', 'http://localhost:3000/auth/callback'),
            /não verificado/,
        );
    } finally {
        globalThis.fetch = originalFetch;
    }
});

// --- 5.2 Organizações e isolamento ------------------------------------------

test('criar organização atribui owner ao criador e contexto cruzado é negado', async () => {
    const db = await makeTestDb();
    const owner = await createUser('owner@empresa.com.br', db);
    const outsider = await createUser('outsider@empresa.com.br', db);

    const org = await createOrganizationWithOwner(
        { name: 'Empresa A', creatorUserId: owner.id },
        db,
    );
    const membership = await getMembership(owner.id, org.id, db);
    assert.equal(membership?.role, 'owner');

    const context = await resolveOrganizationContext(owner.id, org.id, db);
    assert.equal(context?.role, 'owner');
    assert.equal(context?.organization.id, org.id);

    // Isolamento A/B: outsider não resolve contexto da organização A.
    assert.equal(await resolveOrganizationContext(outsider.id, org.id, db), null);
    assert.equal(await getMembership(outsider.id, org.id, db), null);
    assert.deepEqual(await listOrganizationsForUser(outsider.id, db), []);

    const mine = await listOrganizationsForUser(owner.id, db);
    assert.equal(mine.length, 1);
    assert.equal(mine[0].role, 'owner');
});

// --- 5.3 Convites ------------------------------------------------------------

test('convite: aceite com e-mail convidado cria membership e squad membership', async () => {
    const db = await makeTestDb();
    const owner = await createUser('owner@empresa.com.br', db);
    const org = await createOrganizationWithOwner({ name: 'Empresa B', creatorUserId: owner.id }, db);
    const squad = await createSquad({ organizationId: org.id, name: 'Checkout', actorUserId: owner.id }, db);

    const { token } = await createInvitation(
        {
            organizationId: org.id,
            email: 'nova@empresa.com.br',
            squadId: squad.id,
            squadRole: 'member',
            createdByUserId: owner.id,
        },
        db,
    );

    const invited = await createUser('nova@empresa.com.br', db);
    const result = await acceptInvitation({ token, userId: invited.id, userEmail: invited.email }, db);
    assert.equal(result.organizationId, org.id);
    assert.equal(result.squadId, squad.id);
    assert.equal((await getMembership(invited.id, org.id, db))?.role, 'member');
    assert.equal(await getSquadRole(org.id, squad.id, invited.id, db), 'member');

    // Uso único: reusar o token falha.
    await assert.rejects(
        acceptInvitation({ token, userId: invited.id, userEmail: invited.email }, db),
        /já foi utilizado/,
    );
});

test('convite: e-mail divergente, expiração e domínio não permitido são rejeitados', async () => {
    const db = await makeTestDb();
    const owner = await createUser('owner@empresa.com.br', db);
    const org = await createOrganizationWithOwner(
        { name: 'Empresa C', creatorUserId: owner.id, allowedEmailDomains: ['empresa.com.br'] },
        db,
    );

    // Domínio fora da lista da organização: criação recusada.
    await assert.rejects(
        createInvitation(
            { organizationId: org.id, email: 'x@fora.com.br', createdByUserId: owner.id },
            db,
        ),
        /domínio/,
    );

    const { token, invitation } = await createInvitation(
        { organizationId: org.id, email: 'certa@empresa.com.br', createdByUserId: owner.id },
        db,
    );

    const wrong = await createUser('errada@empresa.com.br', db);
    await assert.rejects(
        acceptInvitation({ token, userId: wrong.id, userEmail: wrong.email }, db),
        /outro e-mail/,
    );

    // Expirado: volta o expires_at e o aceite falha.
    await execute('UPDATE invitations SET expires_at = now() - interval \'1 day\' WHERE id = $1', [invitation.id], db);
    const right = await createUser('certa@empresa.com.br', db);
    await assert.rejects(
        acceptInvitation({ token, userId: right.id, userEmail: right.email }, db),
        /expirou/,
    );
});

// --- 5.4 Squads ---------------------------------------------------------------

test('squads: matriz de papéis (member não cria, lead só administra a própria) e arquivo preserva histórico', async () => {
    const db = await makeTestDb();
    const owner = await createUser('owner@empresa.com.br', db);
    const org = await createOrganizationWithOwner({ name: 'Empresa D', creatorUserId: owner.id }, db);
    const squadA = await createSquad({ organizationId: org.id, name: 'Alpha', actorUserId: owner.id }, db);
    const squadB = await createSquad({ organizationId: org.id, name: 'Beta', actorUserId: owner.id }, db);

    const member = await createUser('member@empresa.com.br', db);
    const lead = await createUser('lead@empresa.com.br', db);
    const { token: memberInvite } = await createInvitation(
        { organizationId: org.id, email: member.email, squadId: squadA.id, squadRole: 'member', createdByUserId: owner.id },
        db,
    );
    await acceptInvitation({ token: memberInvite, userId: member.id, userEmail: member.email }, db);
    const { token: leadInvite } = await createInvitation(
        { organizationId: org.id, email: lead.email, squadId: squadA.id, squadRole: 'lead', createdByUserId: owner.id },
        db,
    );
    await acceptInvitation({ token: leadInvite, userId: lead.id, userEmail: lead.email }, db);

    // Member comum não cria squad nem renomeia.
    await assert.rejects(
        createSquad({ organizationId: org.id, name: 'Gamma', actorUserId: member.id }, db),
        /owner\/admin/,
    );
    await assert.rejects(
        renameSquad({ organizationId: org.id, squadId: squadA.id, name: 'Alpha X', actorUserId: member.id }, db),
        /Sem permissão/,
    );

    // Lead renomeia a própria squad, mas não a outra.
    const renamed = await renameSquad(
        { organizationId: org.id, squadId: squadA.id, name: 'Alpha Prime', actorUserId: lead.id },
        db,
    );
    assert.equal(renamed.name, 'Alpha Prime');
    await assert.rejects(
        renameSquad({ organizationId: org.id, squadId: squadB.id, name: 'Beta X', actorUserId: lead.id }, db),
        /Sem permissão/,
    );

    // Arquivar preserva a squad e suas salas.
    await execute(
        'INSERT INTO salas (id, name, facilitator_email, organization_id, squad_id, facilitator_user_id, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7)',
        ['sala-historica', 'Retro antiga', owner.email, org.id, squadA.id, owner.id, new Date().toISOString()],
        db,
    );
    const archived = await archiveSquad(
        { organizationId: org.id, squadId: squadA.id, actorUserId: owner.id },
        db,
    );
    assert.equal(archived.status, 'archived');

    const visible = await listSquads(org.id, owner.id, {}, db);
    assert.deepEqual(visible.map((s) => s.id), [squadB.id]);
    const withArchived = await listSquads(org.id, owner.id, { includeArchived: true }, db);
    assert.equal(withArchived.length, 2);
});

test('squad_members: saída preserva o histórico e lead não remove lead alheio', async () => {
    const db = await makeTestDb();
    const owner = await createUser('owner@empresa.com.br', db);
    const org = await createOrganizationWithOwner({ name: 'Empresa E', creatorUserId: owner.id }, db);
    const squad = await createSquad({ organizationId: org.id, name: 'Delta', actorUserId: owner.id }, db);

    const lead = await createUser('lead@empresa.com.br', db);
    const member = await createUser('member@empresa.com.br', db);
    await addSquadMember(
        { organizationId: org.id, squadId: squad.id, actorUserId: owner.id, targetUserId: lead.id, squadRole: 'lead' },
        db,
    ).catch(async () => {
        // Usuário ainda não é membro da organização: entra por convite.
        const { token } = await createInvitation(
            { organizationId: org.id, email: lead.email, squadId: squad.id, squadRole: 'lead', createdByUserId: owner.id },
            db,
        );
        await acceptInvitation({ token, userId: lead.id, userEmail: lead.email }, db);
    });
    const { token } = await createInvitation(
        { organizationId: org.id, email: member.email, squadId: squad.id, squadRole: 'member', createdByUserId: owner.id },
        db,
    );
    await acceptInvitation({ token, userId: member.id, userEmail: member.email }, db);

    // Lead não remove a si mesmo nem outro lead sem ser owner/admin.
    await assert.rejects(
        removeSquadMember(
            { organizationId: org.id, squadId: squad.id, actorUserId: lead.id, targetUserId: lead.id },
            db,
        ),
        /lead/,
    );

    // Owner remove o member; a membership fica como histórico (left_at).
    await removeSquadMember(
        { organizationId: org.id, squadId: squad.id, actorUserId: owner.id, targetUserId: member.id },
        db,
    );
    assert.equal(await getSquadRole(org.id, squad.id, member.id, db), null);
    const history = await queryOne<{ c: number }>(
        'SELECT COUNT(*) AS c FROM squad_members WHERE squad_id = $1 AND user_id = $2 AND left_at IS NOT NULL',
        [squad.id, member.id],
        db,
    );
    assert.equal(history?.c, 1);
});

// --- 5.5 Bootstrap do mock ----------------------------------------------------

test('bootstrap de desenvolvimento é idempotente e dá owner/lead ao usuário', async () => {
    const db = await makeTestDb();
    const user = await findOrCreateUserForLogin(
        { email: 'dev@empresa.com.br', name: 'Dev', provider: 'mock', subject: 'dev@empresa.com.br' },
        db,
    );
    const first = await ensureDevBootstrap(user.id, db);
    const second = await ensureDevBootstrap(user.id, db);
    assert.equal(second.organizationId, first.organizationId);
    assert.equal(second.squadId, first.squadId);
    assert.equal((await getMembership(user.id, first.organizationId, db))?.role, 'owner');
    assert.equal(await getSquadRole(first.organizationId, first.squadId, user.id, db), 'lead');
});

// --- Fase 2: tribos, pessoas, membros, rename de organização, domínio, e-mail ---

test('fase2: entrada por domínio declarado concede member sem squad; demais casos não concedem', async () => {
    const db = await makeTestDb();
    const owner = await createUser('dono@empresa.com', db);
    const org = await createOrganizationWithOwner(
        { name: 'Empresa Declarada', creatorUserId: owner.id, allowedEmailDomains: ['empresa.com'] },
        db,
    );
    const orgSemDominios = await createOrganizationWithOwner(
        { name: 'Empresa Sem Dominios', creatorUserId: owner.id },
        db,
    );
    const squad = await createSquad(
        { organizationId: org.id, name: 'Squad X', actorUserId: owner.id },
        db,
    );

    const joao = await createUser('joao@empresa.com', db);
    const joined = await ensureDomainOrganizationMemberships(joao.id, db);
    assert.deepEqual(joined, [org.id]);
    assert.equal((await getMembership(joao.id, org.id, db))?.role, 'member');
    assert.equal(await getSquadRole(org.id, squad.id, joao.id, db), null);

    // Idempotente e sem rebaixar quem já é owner.
    assert.deepEqual(await ensureDomainOrganizationMemberships(joao.id, db), []);
    assert.deepEqual(await ensureDomainOrganizationMemberships(owner.id, db), []);
    assert.equal((await getMembership(owner.id, org.id, db))?.role, 'owner');
    assert.equal((await getMembership(owner.id, orgSemDominios.id, db))?.role, 'owner');

    const maria = await createUser('maria@outro.com', db);
    assert.deepEqual(await ensureDomainOrganizationMemberships(maria.id, db), []);
    assert.equal(await getMembership(maria.id, org.id, db), null);
});


test('fase2: entrada por domínio vincula member à Tribo Comercial (idempotente, sem rebaixar lead)', async () => {
    const db = await makeTestDb();
    const owner = await createUser('dono2@empresa.com', db);
    const org = await createOrganizationWithOwner(
        { name: 'Empresa Tribo', creatorUserId: owner.id, allowedEmailDomains: ['empresa2.com'] },
        db,
    );
    const tribo = await createSquad(
        { organizationId: org.id, name: 'Tribo Comercial', actorUserId: owner.id },
        db,
    );

    const novo = await createUser('novo@empresa2.com', db);
    assert.deepEqual(await ensureDomainOrganizationMemberships(novo.id, db), [org.id]);
    assert.equal(await getSquadRole(org.id, tribo.id, novo.id, db), 'member');

    // Idempotente na segunda chamada (membership já existente).
    assert.deepEqual(await ensureDomainOrganizationMemberships(novo.id, db), []);
    assert.equal(await getSquadRole(org.id, tribo.id, novo.id, db), 'member');

    // Lead pré-existente não é rebaixado para member pelo auto-vínculo.
    const lider = await createUser('lider@empresa2.com', db);
    await ensureDomainOrganizationMemberships(lider.id, db);
    await execute(
        "UPDATE squad_members SET squad_role = 'lead' WHERE organization_id = $1 AND squad_id = $2 AND user_id = $3",
        [org.id, tribo.id, lider.id],
        db,
    );
    assert.equal(await getSquadRole(org.id, tribo.id, lider.id, db), 'lead');
    await ensureDomainOrganizationMemberships(lider.id, db);
    assert.equal(await getSquadRole(org.id, tribo.id, lider.id, db), 'lead');

    // Domínio sem correspondência: sem membership e sem vínculo de squad.
    const externo = await createUser('externo@outro2.com', db);
    assert.deepEqual(await ensureDomainOrganizationMemberships(externo.id, db), []);
    assert.equal(await getSquadRole(org.id, tribo.id, externo.id, db), null);
});

test('fase2: tribos agrupam squads, arquivar desvincula e squad sem tribo segue utilizável', async () => {
    const db = await makeTestDb();
    const owner = await createUser('dono@empresa.com', db);
    const member = await createUser('membro@empresa.com', db);
    const org = await createOrganizationWithOwner(
        { name: 'Org Tribos', creatorUserId: owner.id },
        db,
    );
    await execute(
        'INSERT INTO organization_memberships (id, organization_id, user_id, role) VALUES ($1,$2,$3,$4)',
        [`memb_${crypto.randomUUID()}`, org.id, member.id, 'member'],
        db,
    );

    await assert.rejects(
        createTribe({ organizationId: org.id, name: 'Tribo Proibida', actorUserId: member.id }, db),
        (err: unknown) => err instanceof Error && (err as { status?: number }).status === 403,
    );

    const tribe = await createTribe({ organizationId: org.id, name: 'Tribo Plataforma', actorUserId: owner.id }, db);
    assert.equal(tribe.status, 'active');
    assert.deepEqual((await listTribes(org.id, member.id, {}, db)).map((t) => t.id), [tribe.id]);

    const squad = await createSquad(
        { organizationId: org.id, name: 'Squad Core', actorUserId: owner.id, tribeId: tribe.id, mission: 'Núcleo da plataforma' },
        db,
    );
    assert.equal(squad.tribe_id, tribe.id);
    assert.equal(squad.mission, 'Núcleo da plataforma');

    const updated = await updateSquad({
        organizationId: org.id,
        squadId: squad.id,
        actorUserId: owner.id,
        tribeId: null,
        mission: 'Missão revisada',
    }, db);
    assert.equal(updated.tribe_id, null);
    assert.equal(updated.mission, 'Missão revisada');

    const reassigned = await updateSquad({
        organizationId: org.id,
        squadId: squad.id,
        actorUserId: owner.id,
        tribeId: tribe.id,
    }, db);
    assert.equal(reassigned.tribe_id, tribe.id);

    const archived = await archiveTribe(
        { organizationId: org.id, tribeId: tribe.id, actorUserId: owner.id },
        db,
    );
    assert.equal(archived.status, 'archived');
    const squadAfter = (await listSquads(org.id, owner.id, {}, db)).find((s) => s.id === squad.id);
    assert.equal(squadAfter?.tribe_id, null);
    assert.equal(squadAfter?.status, 'active');
    assert.deepEqual(await listTribes(org.id, owner.id, {}, db), []);
});

test('fase2: cadastro de Pessoas sem login, vínculo único e unicidade por organização', async () => {
    const db = await makeTestDb();
    const owner = await createUser('dono@empresa.com', db);
    const org = await createOrganizationWithOwner(
        { name: 'Org Pessoas', creatorUserId: owner.id },
        db,
    );
    const squadA = await createSquad({ organizationId: org.id, name: 'Squad A', actorUserId: owner.id }, db);
    const squadB = await createSquad({ organizationId: org.id, name: 'Squad B', actorUserId: owner.id }, db);

    const ana = await createPerson({
        organizationId: org.id,
        squadId: squadA.id,
        actorUserId: owner.id,
        name: 'Ana Ribeiro',
        email: 'ana@empresa.com',
        badgeId: 'CR-001',
        jobTitle: 'Engenheira de Software',
        seniority: 'senior',
        primaryStack: 'TypeScript',
        hireDate: '2023-04-10',
    }, db);
    assert.equal(ana.status, 'active');
    assert.equal(ana.user_id, null);
    assert.equal(ana.hire_date, '2023-04-10');

    await assert.rejects(
        createPerson({
            organizationId: org.id,
            squadId: squadB.id,
            actorUserId: owner.id,
            name: 'Ana Clone',
            email: 'ANA@empresa.com',
        }, db),
        (err: unknown) => err instanceof Error && (err as { status?: number }).status === 409,
    );
    await assert.rejects(
        createPerson({
            organizationId: org.id,
            squadId: squadA.id,
            actorUserId: owner.id,
            name: 'Inválido',
            email: 'inv@empresa.com',
            seniority: 'wizard' as never,
        }, db),
        (err: unknown) => err instanceof Error && (err as { status?: number }).status === 400,
    );

    const linkedUser = await createUser('carlos@empresa.com', db);
    const carlos = await createPerson({
        organizationId: org.id,
        squadId: squadA.id,
        actorUserId: owner.id,
        name: 'Carlos Mota',
        email: 'carlos.mota@empresa.com',
        userId: linkedUser.id,
    }, db);
    assert.equal(carlos.user_id, linkedUser.id);

    const updated = await updatePerson({
        organizationId: org.id,
        squadId: squadA.id,
        actorUserId: owner.id,
        personId: ana.id,
        jobTitle: 'Engenheira Staff',
        status: 'on_leave',
    }, db);
    assert.equal(updated.job_title, 'Engenheira Staff');
    assert.equal(updated.status, 'on_leave');

    assert.deepEqual(
        (await listPersons(org.id, squadA.id, owner.id, db)).map((p) => p.id).sort(),
        [ana.id, carlos.id].sort(),
    );
    assert.deepEqual(await listPersons(org.id, squadB.id, owner.id, db), []);
});

test('fase2: administração de membros da organização com guarda do último owner', async () => {
    const db = await makeTestDb();
    const owner = await createUser('dono@empresa.com', db);
    const member = await createUser('membro@empresa.com', db);
    const org = await createOrganizationWithOwner(
        { name: 'Org Membros', creatorUserId: owner.id },
        db,
    );
    await execute(
        'INSERT INTO organization_memberships (id, organization_id, user_id, role) VALUES ($1,$2,$3,$4)',
        [`memb_${crypto.randomUUID()}`, org.id, member.id, 'member'],
        db,
    );

    await assert.rejects(
        listOrganizationMembers(org.id, member.id, db),
        (err: unknown) => err instanceof Error && (err as { status?: number }).status === 403,
    );
    assert.equal((await listOrganizationMembers(org.id, owner.id, db)).length, 2);

    const promoted = await changeOrganizationMemberRole(
        { organizationId: org.id, targetUserId: member.id, role: 'admin', actorUserId: owner.id },
        db,
    );
    assert.equal(promoted.role, 'admin');

    await assert.rejects(
        changeOrganizationMemberRole(
            { organizationId: org.id, targetUserId: owner.id, role: 'member', actorUserId: owner.id },
            db,
        ),
        (err: unknown) => err instanceof Error && (err as { status?: number }).status === 400,
    );
    await assert.rejects(
        removeOrganizationMember(
            { organizationId: org.id, targetUserId: owner.id, actorUserId: owner.id },
            db,
        ),
        (err: unknown) => err instanceof Error && (err as { status?: number }).status === 400,
    );

    await removeOrganizationMember(
        { organizationId: org.id, targetUserId: member.id, actorUserId: owner.id },
        db,
    );
    assert.equal(await getMembership(member.id, org.id, db), null);
    assert.equal((await listOrganizationMembers(org.id, owner.id, db)).length, 1);
});

test('fase2: rename de organização preserva slug; lista de membros da squad', async () => {
    const db = await makeTestDb();
    const owner = await createUser('dono@empresa.com', db);
    const member = await createUser('membro@empresa.com', db);
    const org = await createOrganizationWithOwner(
        { name: 'Org Antiga', creatorUserId: owner.id },
        db,
    );
    await execute(
        'INSERT INTO organization_memberships (id, organization_id, user_id, role) VALUES ($1,$2,$3,$4)',
        [`memb_${crypto.randomUUID()}`, org.id, member.id, 'member'],
        db,
    );
    const squad = await createSquad({ organizationId: org.id, name: 'Squad Lista', actorUserId: owner.id }, db);
    await addSquadMember({
        organizationId: org.id,
        squadId: squad.id,
        actorUserId: owner.id,
        targetUserId: member.id,
        squadRole: 'lead',
    }, db);
    const squadMembers = await listSquadMembers(org.id, squad.id, member.id, db);
    assert.equal(squadMembers.length, 1);
    assert.equal(squadMembers[0].email, 'membro@empresa.com');
    assert.equal(squadMembers[0].squad_role, 'lead');

    const renamed = await renameOrganization(
        { organizationId: org.id, name: 'Org Nova', actorUserId: owner.id },
        db,
    );
    assert.equal(renamed.name, 'Org Nova');
    assert.equal(renamed.slug, org.slug);

    await assert.rejects(
        renameOrganization({ organizationId: org.id, name: '   ', actorUserId: owner.id }, db),
        (err: unknown) => err instanceof Error && (err as { status?: number }).status === 400,
    );
    await assert.rejects(
        renameOrganization({ organizationId: org.id, name: 'Invasor', actorUserId: member.id }, db),
        (err: unknown) => err instanceof Error && (err as { status?: number }).status === 403,
    );
});

test('fase2: lista de membros expoe a squad da ficha vinculada (ficha noutra squad)', async () => {
    const db = await makeTestDb();
    const owner = await createUser('dono2@empresa.com', db);
    const member = await createUser('lider@empresa.com', db);
    const org = await createOrganizationWithOwner(
        { name: 'Org Ficha Cruzada', creatorUserId: owner.id },
        db,
    );
    await execute(
        'INSERT INTO organization_memberships (id, organization_id, user_id, role) VALUES ($1,$2,$3,$4)',
        [`memb_${crypto.randomUUID()}`, org.id, member.id, 'member'],
        db,
    );
    const squadA = await createSquad({ organizationId: org.id, name: 'Squad Principal', actorUserId: owner.id }, db);
    const squadB = await createSquad({ organizationId: org.id, name: 'Squad Secundaria', actorUserId: owner.id }, db);
    // Ficha unica da pessoa fica na squad A; o acesso de lider e na squad B.
    await createPerson({
        organizationId: org.id,
        squadId: squadA.id,
        actorUserId: owner.id,
        name: 'Lider Cruzado',
        email: 'lider@empresa.com',
        userId: member.id,
        jobTitle: 'Tech Lead',
    }, db);
    await addSquadMember({
        organizationId: org.id,
        squadId: squadB.id,
        actorUserId: owner.id,
        targetUserId: member.id,
        squadRole: 'lead',
    }, db);
    const membersB = await listSquadMembers(org.id, squadB.id, owner.id, db);
    assert.equal(membersB.length, 1);
    assert.equal(membersB[0].person_squad_id, squadA.id);
    assert.equal(membersB[0].person_squad_name, 'Squad Principal');
    assert.equal(membersB[0].job_title, 'Tech Lead');

    // Membro sem ficha vinculada: campos nulos (a UI trata como "sem cadastro").
    const semFicha = await createUser('semficha@empresa.com', db);
    await execute(
        'INSERT INTO organization_memberships (id, organization_id, user_id, role) VALUES ($1,$2,$3,$4)',
        [`memb_${crypto.randomUUID()}`, org.id, semFicha.id, 'member'],
        db,
    );
    await addSquadMember({
        organizationId: org.id,
        squadId: squadB.id,
        actorUserId: owner.id,
        targetUserId: semFicha.id,
        squadRole: 'member',
    }, db);
    const membersB2 = await listSquadMembers(org.id, squadB.id, owner.id, db);
    const rowSemFicha = membersB2.find((m) => m.user_id === semFicha.id);
    assert.equal(rowSemFicha?.person_squad_id ?? null, null);
    assert.equal(rowSemFicha?.person_squad_name ?? null, null);
});

test('fase2: e-mail de convite — sem configuração, com transporte em memória e com falha', async () => {
    const mail = await import('./mailService.ts');
    const keys = ['MAIL_TRANSPORT', 'MAIL_HOST', 'MAIL_PORT', 'MAIL_USER', 'MAIL_PASS', 'MAIL_FROM'];
    const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
    const clear = () => { for (const k of keys) delete process.env[k]; };
    try {
        clear();
        assert.equal(mail.isMailConfigured(), false);
        const notConfigured = await mail.sendInvitationEmail({ to: 'ana@empresa.com', token: 'tok-1' });
        assert.equal(notConfigured.delivered, false);
        assert.equal(notConfigured.error, 'not_configured');

        clear();
        process.env.MAIL_TRANSPORT = 'json';
        const before = mail.sentMails.length;
        const delivered = await mail.sendInvitationEmail({ to: 'ana@empresa.com', token: 'tok-2' });
        assert.equal(delivered.delivered, true);
        assert.equal(mail.sentMails.length, before + 1);
        assert.ok(mail.sentMails[before].text.includes('/?invite=tok-2'));

        clear();
        process.env.MAIL_HOST = '127.0.0.1';
        process.env.MAIL_PORT = '1';
        const failed = await mail.sendInvitationEmail({ to: 'ana@empresa.com', token: 'tok-3' });
        assert.equal(failed.delivered, false);
        assert.ok(failed.error && failed.error !== 'not_configured');
    } finally {
        clear();
        for (const [k, v] of Object.entries(saved)) if (v !== undefined) process.env[k] = v;
    }
});

// --- Fase 3 (grupo 0): my_role, enriquecimento cross-squad e exclusão de ficha ---

test('fase3: listSquads expõe my_role do ator (lead, member e null)', async () => {
    const db = await makeTestDb();
    const owner = await createUser('dono@empresa.com', db);
    const lead = await createUser('lider@empresa.com', db);
    const member = await createUser('membro@empresa.com', db);
    const org = await createOrganizationWithOwner(
        { name: 'Org My Role', creatorUserId: owner.id },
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
            organizationId: org.id,
            squadId: squadA.id,
            actorUserId: owner.id,
            targetUserId: userId,
            squadRole,
        }, db);
    }

    const forLead = await listSquads(org.id, lead.id, {}, db);
    assert.equal(forLead.find((s) => s.id === squadA.id)?.my_role, 'lead');
    assert.equal(forLead.find((s) => s.id === squadB.id)?.my_role, null);

    const forMember = await listSquads(org.id, member.id, {}, db);
    assert.equal(forMember.find((s) => s.id === squadA.id)?.my_role, 'member');

    const forOwner = await listSquads(org.id, owner.id, {}, db);
    assert.equal(forOwner.find((s) => s.id === squadA.id)?.my_role, null);
});

test('fase3: membros da squad exibem cargo/senioridade da ficha vinculada em outra squad', async () => {
    const db = await makeTestDb();
    const owner = await createUser('dono@empresa.com', db);
    const carlaUser = await createUser('carla@empresa.com', db);
    const org = await createOrganizationWithOwner(
        { name: 'Org Cross Squad', creatorUserId: owner.id },
        db,
    );
    const squadA = await createSquad({ organizationId: org.id, name: 'Squad A', actorUserId: owner.id }, db);
    const squadB = await createSquad({ organizationId: org.id, name: 'Squad B', actorUserId: owner.id }, db);
    await execute(
        'INSERT INTO organization_memberships (id, organization_id, user_id, role) VALUES ($1,$2,$3,$4)',
        [`memb_${crypto.randomUUID()}`, org.id, carlaUser.id, 'member'],
        db,
    );
    // Ficha principal na squad A, vinculada à conta da Carla.
    await createPerson({
        organizationId: org.id,
        squadId: squadA.id,
        actorUserId: owner.id,
        name: 'Carla Nunes',
        email: 'carla.nunes@empresa.com',
        userId: carlaUser.id,
        jobTitle: 'Designer',
        seniority: 'mid',
    }, db);
    // Acesso à squad B (onde ela também atua), sem ficha própria em B.
    await addSquadMember({
        organizationId: org.id,
        squadId: squadB.id,
        actorUserId: owner.id,
        targetUserId: carlaUser.id,
        squadRole: 'lead',
    }, db);

    const membersB = await listSquadMembers(org.id, squadB.id, owner.id, db);
    const carlaB = membersB.find((m) => m.user_id === carlaUser.id);
    assert.equal(carlaB?.squad_role, 'lead');
    assert.equal(carlaB?.job_title, 'Designer');
    assert.equal(carlaB?.seniority, 'mid');
});

test('fase3: deletePerson exclui só a ficha, com guarda de squad admin e escopo', async () => {
    const db = await makeTestDb();
    const owner = await createUser('dono@empresa.com', db);
    const leadA = await createUser('lider.a@empresa.com', db);
    const org = await createOrganizationWithOwner(
        { name: 'Org Delete Person', creatorUserId: owner.id },
        db,
    );
    const squadA = await createSquad({ organizationId: org.id, name: 'Squad A', actorUserId: owner.id }, db);
    const squadB = await createSquad({ organizationId: org.id, name: 'Squad B', actorUserId: owner.id }, db);
    await execute(
        'INSERT INTO organization_memberships (id, organization_id, user_id, role) VALUES ($1,$2,$3,$4)',
        [`memb_${crypto.randomUUID()}`, org.id, leadA.id, 'member'],
        db,
    );
    await addSquadMember({
        organizationId: org.id,
        squadId: squadA.id,
        actorUserId: owner.id,
        targetUserId: leadA.id,
        squadRole: 'lead',
    }, db);

    const anaUser = await createUser('ana@empresa.com', db);
    await execute(
        'INSERT INTO organization_memberships (id, organization_id, user_id, role) VALUES ($1,$2,$3,$4)',
        [`memb_${crypto.randomUUID()}`, org.id, anaUser.id, 'member'],
        db,
    );
    const ana = await createPerson({
        organizationId: org.id,
        squadId: squadA.id,
        actorUserId: owner.id,
        name: 'Ana Excluída',
        email: 'ana.excluida@empresa.com',
        userId: anaUser.id,
    }, db);
    await addSquadMember({
        organizationId: org.id,
        squadId: squadB.id,
        actorUserId: owner.id,
        targetUserId: anaUser.id,
        squadRole: 'member',
    }, db);

    // Escopo errado (ficha é da squad A, tentativa via B pelo owner): 404.
    await assert.rejects(
        deletePerson(
            { organizationId: org.id, squadId: squadB.id, actorUserId: owner.id, personId: ana.id },
            db,
        ),
        (err: unknown) => err instanceof Error && (err as { status?: number }).status === 404,
    );
    // Líder de A não administra B: excluir ficha de B como líder alheio é negado.
    const bia = await createPerson({
        organizationId: org.id,
        squadId: squadB.id,
        actorUserId: owner.id,
        name: 'Bia Outra Squad',
        email: 'bia@empresa.com',
    }, db);
    await assert.rejects(
        deletePerson(
            { organizationId: org.id, squadId: squadB.id, actorUserId: leadA.id, personId: bia.id },
            db,
        ),
        (err: unknown) => err instanceof Error && (err as { status?: number }).status === 403,
    );

    // O líder de A exclui a ficha da própria squad.
    await deletePerson(
        { organizationId: org.id, squadId: squadA.id, actorUserId: leadA.id, personId: ana.id },
        db,
    );
    assert.deepEqual(await listPersons(org.id, squadA.id, owner.id, db), []);
    // Conta, membership da organização e acesso à outra squad permanecem.
    assert.notEqual(await getMembership(anaUser.id, org.id, db), null);
    assert.equal(await getSquadRole(org.id, squadB.id, anaUser.id, db), 'member');
});
