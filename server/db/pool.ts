import pg from 'pg';
import { appConfig } from '../config.ts';

const { Pool } = pg;

export type DbExecutor = pg.Pool | pg.PoolClient | string;

function resolveExecutor(executor?: DbExecutor): pg.Pool | pg.PoolClient {
    if (typeof executor === 'string') return getPool(executor);
    return executor ?? getPool();
}

const pools = new Map<string, pg.Pool>();

const BIGINT_COLUMNS = new Set([
    'timer_updated_at',
    'timer_started_at',
    'stage_started_at',
    'topic_timer_updated_at',
    // Contagens do Postgres (int8) chegam como string pelo driver pg.
    'c',
    'count',
    'total',
    'mine',
    'vote_count',
    'user_voted',
    'max_pos',
    'active_participants',
    'total_participants',
    'action_count',
    'completed_action_count',
]);

function normalizeRow<T extends Record<string, unknown>>(row: T): T {
    if (!row || typeof row !== 'object') return row;
    const out: Record<string, unknown> = { ...row };
    for (const key of Object.keys(out)) {
        const value = out[key];
        const isBigIntColumn =
            BIGINT_COLUMNS.has(key) ||
            // power_ups.created_at é epoch bigint; nas demais tabelas é texto ISO.
            (key === 'created_at' && 'triggered_by' in out);
        if (isBigIntColumn && typeof value === 'string' && /^-?\d+$/.test(value)) {
            out[key] = Number(value);
        }
    }
    return out as T;
}

export function getPool(connectionString?: string): pg.Pool {
    const url = connectionString ?? appConfig.databaseUrl;
    let pool = pools.get(url);
    if (!pool) {
        pool = new Pool({ connectionString: url, max: 10 });
        pool.on('error', (err) => {
            // Evita derrubar o processo por um cliente ocioso; o erro reaparece
            // na próxima consulta que usar o pool.
            console.error('[db] erro no pool de conexões:', err.message);
        });
        pools.set(url, pool);
    }
    return pool;
}

export async function queryAll<T extends object = Record<string, unknown>>(
    text: string,
    params: unknown[] = [],
    executor?: DbExecutor,
): Promise<T[]> {
    const client = resolveExecutor(executor);
    const result = await client.query(text, params as never[]);
    return result.rows.map((r) => normalizeRow(r as Record<string, unknown>) as T);
}

export async function queryOne<T extends object = Record<string, unknown>>(
    text: string,
    params: unknown[] = [],
    executor?: DbExecutor,
): Promise<T | undefined> {
    const rows = await queryAll<T>(text, params, executor);
    return rows[0];
}

export async function execute(
    text: string,
    params: unknown[] = [],
    executor?: DbExecutor,
): Promise<number> {
    const client = resolveExecutor(executor);
    const result = await client.query(text, params as never[]);
    return result.rowCount ?? 0;
}

/** Executa `fn` dentro de uma transação dedicada, com commit/rollback. */
export async function withTransaction<T>(
    fn: (client: pg.PoolClient) => Promise<T>,
    connectionString?: string,
): Promise<T> {
    const client = await getPool(connectionString).connect();
    try {
        await client.query('BEGIN');
        const value = await fn(client);
        await client.query('COMMIT');
        return value;
    } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
    } finally {
        client.release();
    }
}

export async function closeAllPools(): Promise<void> {
    const all = [...pools.values()];
    pools.clear();
    await Promise.all(all.map((p) => p.end().catch(() => undefined)));
}
