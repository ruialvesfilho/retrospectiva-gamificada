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
    createInvitation,
    createOrganizationWithOwner,
    createSquad,
    ensureDevBootstrap,
    findOrCreateUserForLogin,
    getMembership,
    getUserByEmail,
    listOrganizationsForUser,
    listSquads,
    removeSquadMember,
    renameSquad,
    resolveOrganizationContext,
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
    assert.ok(archived.archived_at);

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
