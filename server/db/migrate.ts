import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getPool, withTransaction, type DbExecutor } from './pool.ts';

const migrationsDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

interface MigrationJournalEntry {
    idx: number;
    tag: string;
}

function readMigrationFiles(): Array<{ tag: string; sql: string }> {
    const journalPath = path.join(migrationsDir, 'meta', '_journal.json');
    const journal = JSON.parse(fs.readFileSync(journalPath, 'utf8')) as {
        entries: MigrationJournalEntry[];
    };
    return [...journal.entries]
        .sort((a, b) => a.idx - b.idx)
        .map((entry) => ({
            tag: entry.tag,
            sql: fs
                .readFileSync(path.join(migrationsDir, `${entry.tag}.sql`), 'utf8')
                // drizzle-kit separa statements com um marcador próprio.
                .replace(/--> statement-breakpoint/g, ''),
        }));
}

/** Aplica migrations pendentes (idempotente), registrando em schema_migrations. */
export async function runMigrations(connectionString?: string): Promise<string[]> {
    const applied: string[] = [];
    await withTransaction(async (client) => {
        await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        tag text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);
        const done = await client.query<{ tag: string }>('SELECT tag FROM schema_migrations');
        const doneSet = new Set(done.rows.map((r) => r.tag));
        const executor: DbExecutor = client;
        void executor;
        for (const migration of readMigrationFiles()) {
            if (doneSet.has(migration.tag)) continue;
            await client.query(migration.sql);
            await client.query('INSERT INTO schema_migrations (tag) VALUES ($1)', [migration.tag]);
            applied.push(migration.tag);
        }
    }, connectionString);
    void getPool(connectionString);
    return applied;
}
