/**
 * Migração offline SQLite -> PostgreSQL (Fase 1 da plataforma, task 4.1).
 *
 * Lê o banco SQLite atual (somente leitura), cria a organização inicial a
 * partir de um domínio configurável, a squad "Legada" e os usuários
 * derivados dos e-mails históricos, e copia todas as salas e seus filhos
 * preservando IDs e contagens.
 *
 * DECISÃO (registrada aqui conforme a task 4.1): todas as salas legadas —
 * que não possuem squad — são vinculadas à squad "Legada" da organização
 * inicial, com `facilitator_user_id`/`participantes.user_id`/
 * `cards.author_user_id` apontando para os usuários derivados dos e-mails
 * históricos (snapshots de nome/avatar são preservados nas tabelas filhas).
 * Facilitadores históricos entram na squad como `lead`; demais participantes,
 * como `member`. Os usuários criados NÃO possuem identidade de login
 * (`auth_identities`): o vínculo com o Google acontece no primeiro login com
 * e-mail verificado equivalente (Fase 1, task 5.1).
 *
 * Uso:
 *   npx tsx script/migrate_sqlite_to_pg.ts --dry-run \
 *     [--sqlite data/retrospective.db] [--org-domain suaempresa.com.br]
 *   npx tsx script/migrate_sqlite_to_pg.ts \
 *     --sqlite data/retrospective.db --target "$DATABASE_URL" \
 *     --org-domain suaempresa.com.br
 *
 * O destino precisa estar vazio para a organização (slug derivado do
 * domínio); o script roda as migrations versionadas antes de inserir e
 * verifica as contagens ao final. Nada é escrito em `--dry-run`.
 */
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { Pool } from 'pg';
import { runMigrations } from '../server/db/migrate.ts';
import { appConfig } from '../server/config.ts';

const RETRO_TABLES = [
    'salas',
    'participantes',
    'cards',
    'clusters',
    'votos',
    'plano_acao',
    'roti_votos',
    'kudos',
    'power_ups',
] as const;

type RetroTable = (typeof RETRO_TABLES)[number];

type Row = Record<string, unknown>;

interface Args {
    sqlitePath: string;
    targetUrl: string;
    orgDomain: string;
    orgName: string;
    dryRun: boolean;
}

function parseArgs(argv: string[]): Args {
    const args: Args = {
        sqlitePath: 'data/retrospective.db',
        targetUrl: process.env.DATABASE_URL ?? appConfig.databaseUrl,
        orgDomain: process.env.MIGRATION_ORG_DOMAIN ?? 'legado.local',
        orgName: '',
        dryRun: false,
    };
    for (let i = 0; i < argv.length; i += 1) {
        const flag = argv[i];
        const next = argv[i + 1];
        if (flag === '--dry-run') {
            args.dryRun = true;
        } else if (flag === '--sqlite' && next) {
            args.sqlitePath = next;
            i += 1;
        } else if (flag === '--target' && next) {
            args.targetUrl = next;
            i += 1;
        } else if (flag === '--org-domain' && next) {
            args.orgDomain = next.trim().toLowerCase().replace(/^@/, '');
            i += 1;
        } else if (flag === '--org-name' && next) {
            args.orgName = next;
            i += 1;
        } else {
            throw new Error(`Argumento não reconhecido: ${flag}`);
        }
    }
    if (!args.orgName) args.orgName = `Organização ${args.orgDomain}`;
    return args;
}

function slugFromDomain(domain: string): string {
    return domain.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function shortHash(value: string): string {
    return createHash('sha1').update(value).digest('hex').slice(0, 16);
}

function normalizeEmail(value: unknown): string {
    return String(value ?? '').trim().toLowerCase();
}

/**
 * Colunas epoch-ms que no SQLite legado podem conter ISO strings (a coluna
 * era INTEGER mas a tipagem flexível aceitava texto). Converte para ms.
 */
const EPOCH_COLUMNS: Record<string, Set<string>> = {
    salas: new Set([
        'timer_updated_at',
        'timer_started_at',
        'stage_started_at',
        'topic_timer_updated_at',
    ]),
    power_ups: new Set(['created_at']),
};

function coerceValue(table: string, column: string, value: unknown): unknown {
    if (EPOCH_COLUMNS[table]?.has(column) && typeof value === 'string') {
        const parsed = Date.parse(value);
        return Number.isNaN(parsed) ? 0 : parsed;
    }
    return value;
}

interface DerivedUser {
    id: string;
    email: string;
    name: string;
    avatar: string;
}

function collectUsers(tables: Record<RetroTable, Row[]>): {
    users: Map<string, DerivedUser>;
    facilitatorEmails: Set<string>;
    participantEmails: Set<string>;
} {
    const users = new Map<string, DerivedUser>();
    const facilitatorEmails = new Set<string>();
    const participantEmails = new Set<string>();

    const upsert = (emailRaw: unknown, nameRaw?: unknown, avatarRaw?: unknown) => {
        const email = normalizeEmail(emailRaw);
        if (!email || !email.includes('@')) return;
        const existing = users.get(email);
        const name = String(nameRaw ?? '').trim();
        const avatar = String(avatarRaw ?? '').trim();
        if (!existing) {
            users.set(email, {
                id: `user_${shortHash(email)}`,
                email,
                name: name || email.split('@')[0],
                avatar: avatar || 'terminal',
            });
        } else {
            if (name && existing.name === email.split('@')[0]) existing.name = name;
            if (avatar && existing.avatar === 'terminal') existing.avatar = avatar;
        }
    };

    for (const room of tables.salas) {
        upsert(room.facilitator_email);
        facilitatorEmails.add(normalizeEmail(room.facilitator_email));
    }
    for (const participant of tables.participantes) {
        upsert(participant.email, participant.name, participant.avatar);
        participantEmails.add(normalizeEmail(participant.email));
    }
    for (const card of tables.cards) {
        upsert(card.author_email, card.author_name, card.author_avatar);
    }
    for (const kudo of tables.kudos) {
        upsert(kudo.from_email, kudo.from_name);
        upsert(kudo.to_email, kudo.to_name);
    }
    for (const vote of tables.votos) upsert(vote.participante_email);
    for (const roti of tables.roti_votos) upsert(roti.participante_email);
    for (const action of tables.plano_acao) upsert(action.created_by);

    return { users, facilitatorEmails, participantEmails };
}

async function main(): Promise<void> {
    const args = parseArgs(process.argv.slice(2));

    const sqlite = new DatabaseSync(args.sqlitePath, { readOnly: true });
    const fkViolations = sqlite
        .prepare('PRAGMA foreign_key_check')
        .all() as Row[];
    if (fkViolations.length > 0) {
        sqlite.close();
        throw new Error(
            `PRAGMA foreign_key_check encontrou ${fkViolations.length} violação(ões); migração abortada.`,
        );
    }

    const tables = {} as Record<RetroTable, Row[]>;
    for (const table of RETRO_TABLES) {
        tables[table] = sqlite.prepare(`SELECT * FROM ${table}`).all() as Row[];
    }
    sqlite.close();

    const { users, facilitatorEmails, participantEmails } = collectUsers(tables);
    const slug = slugFromDomain(args.orgDomain);
    const orgId = `org_legacy_${shortHash(args.orgDomain)}`;
    const squadId = `squad_legacy_${shortHash(args.orgDomain)}`;

    const originCounts = Object.fromEntries(
        RETRO_TABLES.map((t) => [t, tables[t].length]),
    );

    console.log('=== Origem (SQLite) ===');
    for (const table of RETRO_TABLES) console.log(`  ${table}: ${originCounts[table]}`);
    console.log(`  foreign_key_check: limpo`);
    console.log(`  usuários derivados: ${users.size}`);
    console.log(`  organização destino: ${args.orgName} (slug ${slug}, domínio ${args.orgDomain})`);
    console.log(`  squad destino das salas legadas: Legada (${squadId})`);

    if (args.dryRun) {
        console.log('\n=== Destino planejado (PostgreSQL) — modo dry-run, nada escrito ===');
        for (const table of RETRO_TABLES) console.log(`  ${table}: ${originCounts[table]}`);
        console.log(`  organizations: 1, users: ${users.size}, squads: 1`);
        console.log(`  salas -> squad Legada: ${tables.salas.length}`);
        return;
    }

    await runMigrations(args.targetUrl);
    const pool = new Pool({ connectionString: args.targetUrl });
    const client = await pool.connect();

    try {
        const existingOrg = await client.query<{ id: string }>(
            'SELECT id FROM organizations WHERE slug = $1',
            [slug],
        );
        if (existingOrg.rowCount && existingOrg.rowCount > 0) {
            throw new Error(
                `Já existe organização com slug "${slug}" no destino; use um banco destino novo ou outro domínio.`,
            );
        }

        // Colunas disponíveis no destino por tabela (interseção com a origem).
        const pgColumns = new Map<string, string[]>();
        for (const table of RETRO_TABLES) {
            const res = await client.query<{ column_name: string }>(
                'SELECT column_name FROM information_schema.columns WHERE table_name = $1 ORDER BY ordinal_position',
                [table],
            );
            pgColumns.set(table, res.rows.map((r) => r.column_name));
        }

        const droppedColumns = new Set<string>();
        const insertRows = async (
            table: string,
            rows: Row[],
            injected: (row: Row) => Row,
        ) => {
            const available = pgColumns.get(table) ?? [];
            for (const rawRow of rows) {
                const row = injected(rawRow);
                for (const key of Object.keys(rawRow)) {
                    if (!available.includes(key)) droppedColumns.add(`${table}.${key}`);
                }
                const columns = available.filter((c) => c in row);
                const values = columns.map((c) => coerceValue(table, c, row[c]));
                const placeholders = columns.map((_, i) => `$${i + 1}`);
                await client.query(
                    `INSERT INTO ${table} (${columns.join(', ')}) VALUES (${placeholders.join(', ')})`,
                    values as never[],
                );
            }
        };

        await client.query('BEGIN');
        try {
            await client.query(
                'INSERT INTO organizations (id, name, slug, allowed_email_domains) VALUES ($1, $2, $3, $4)',
                [orgId, args.orgName, slug, [args.orgDomain]],
            );
            for (const user of users.values()) {
                await client.query(
                    'INSERT INTO users (id, email, name, avatar) VALUES ($1, $2, $3, $4)',
                    [user.id, user.email, user.name, user.avatar],
                );
                await client.query(
                    'INSERT INTO organization_memberships (id, organization_id, user_id, role) VALUES ($1, $2, $3, $4)',
                    [`memb_org_${shortHash(user.email)}`, orgId, user.id, 'member'],
                );
            }
            await client.query(
                'INSERT INTO squads (id, organization_id, name) VALUES ($1, $2, $3)',
                [squadId, orgId, 'Legada'],
            );
            for (const email of users.keys()) {
                const isFacilitator = facilitatorEmails.has(email);
                const isParticipant = participantEmails.has(email);
                if (!isFacilitator && !isParticipant) continue;
                await client.query(
                    'INSERT INTO squad_members (id, organization_id, squad_id, user_id, squad_role) VALUES ($1, $2, $3, $4, $5)',
                    [
                        `memb_squad_${shortHash(email)}`,
                        orgId,
                        squadId,
                        users.get(email)!.id,
                        isFacilitator ? 'lead' : 'member',
                    ],
                );
            }

            const userIdFor = (emailRaw: unknown) =>
                users.get(normalizeEmail(emailRaw))?.id ?? null;

            await insertRows('salas', tables.salas, (row) => ({
                ...row,
                organization_id: orgId,
                squad_id: squadId,
                facilitator_user_id: userIdFor(row.facilitator_email),
            }));
            await insertRows('participantes', tables.participantes, (row) => ({
                ...row,
                user_id: userIdFor(row.email),
            }));
            await insertRows('clusters', tables.clusters, (row) => row);
            await insertRows('cards', tables.cards, (row) => ({
                ...row,
                author_user_id: userIdFor(row.author_email),
            }));
            for (const table of ['votos', 'plano_acao', 'roti_votos', 'kudos', 'power_ups'] as const) {
                await insertRows(table, tables[table], (row) => row);
            }

            await client.query('COMMIT');
        } catch (err) {
            await client.query('ROLLBACK');
            throw err;
        }

        if (droppedColumns.size > 0) {
            console.log(`Colunas da origem ignoradas no destino: ${[...droppedColumns].join(', ')}`);
        }

        console.log('\n=== Verificação pós-migração (PostgreSQL) ===');
        let mismatch = false;
        for (const table of RETRO_TABLES) {
            const res = await client.query<{ c: string }>(
                `SELECT COUNT(*) AS c FROM ${table} WHERE ${table === 'salas' ? 'organization_id = $1' : 'sala_id IN (SELECT id FROM salas WHERE organization_id = $1)'}`,
                [orgId],
            );
            const destCount = Number(res.rows[0].c);
            const ok = destCount === originCounts[table];
            if (!ok) mismatch = true;
            console.log(`  ${table}: origem ${originCounts[table]} -> destino ${destCount} ${ok ? 'OK' : 'DIVERGE'}`);
        }
        const orphanRooms = await client.query<{ c: string }>(
            'SELECT COUNT(*) AS c FROM salas WHERE organization_id = $1 AND squad_id IS NULL',
            [orgId],
        );
        console.log(`  salas sem squad: ${orphanRooms.rows[0].c}`);
        if (mismatch) {
            throw new Error('Contagens divergem entre origem e destino; migração considerada falida.');
        }
        console.log('Migração concluída com contagens idênticas.');
    } finally {
        client.release();
        await pool.end();
    }
}

main().catch((err) => {
    console.error('Falha na migração:', err instanceof Error ? err.message : err);
    process.exit(1);
});
