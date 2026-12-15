/**
 * Inteligência de cerimônias (Fase 4): indicadores derivados das
 * retrospectivas existentes — realizadas, participação e plano de ação —
 * por squad e consolidados da organização, por período.
 *
 * Somente leitura: nenhum dado é criado/alterado por este serviço.
 * Definições das métricas e decisões: design da change
 * fase4-inteligencia-dashboard (D3–D5).
 */
import { queryAll, queryOne } from '../db/pool.ts';
import { requireOrganizationAdmin, requireSquadAdmin, TenancyError } from './identityService.ts';

export interface IntelligencePeriod {
    from: string;
    to: string;
}

export interface IntelligenceBlock {
    ceremoniesCompleted: number;
    participation: {
        averageParticipants: number;
        participationRate: number;
        uniqueParticipants: number;
        currentMembers: number;
    };
    actions: {
        created: number;
        completed: number;
        completionRate: number;
    };
}

export interface SquadIntelligence extends IntelligenceBlock {
    organizationId: string;
    squadId: string;
    squadName: string;
    period: IntelligencePeriod;
}

export interface OrganizationSquadIntelligence extends IntelligenceBlock {
    squadId: string;
    squadName: string;
}

export interface OrganizationIntelligence {
    organizationId: string;
    period: IntelligencePeriod;
    totals: IntelligenceBlock;
    squads: OrganizationSquadIntelligence[];
}

interface RawAggregates {
    ceremonies: number;
    participant_rows: number;
    unique_participants: number;
    actions_created: number;
    actions_completed: number;
}

const DAY_MS = 86_400_000;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDateStrict(value: string): Date | null {
    const match = DATE_RE.exec(value);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    const valid =
        date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
    return valid ? date : null;
}

function formatDate(date: Date): string {
    return date.toISOString().slice(0, 10);
}

function resolvePeriod(from?: string | null, to?: string | null): IntelligencePeriod & { fromIso: string; toExclusiveIso: string } {
    const now = new Date();
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

    let toDate = today;
    if (to) {
        const parsed = parseDateStrict(to);
        if (!parsed) throw new TenancyError('Parâmetro "to" inválido (use AAAA-MM-DD).', 400);
        toDate = parsed;
    }

    let fromDate: Date;
    if (from) {
        const parsed = parseDateStrict(from);
        if (!parsed) throw new TenancyError('Parâmetro "from" inválido (use AAAA-MM-DD).', 400);
        fromDate = parsed;
    } else {
        // Padrão sem período: últimos 90 dias até `to` (inclusive).
        fromDate = new Date(toDate.getTime() - 89 * DAY_MS);
    }

    if (fromDate > toDate) {
        throw new TenancyError('Período inválido: "from" é posterior a "to".', 400);
    }

    return {
        from: formatDate(fromDate),
        to: formatDate(toDate),
        fromIso: `${formatDate(fromDate)}T00:00:00.000Z`,
        toExclusiveIso: `${formatDate(new Date(toDate.getTime() + DAY_MS))}T00:00:00.000Z`,
    };
}

function round1(value: number): number {
    return Math.round(value * 10) / 10;
}

function toBlock(raw: RawAggregates, currentMembers: number): IntelligenceBlock {
    const averageRaw = raw.ceremonies > 0 ? raw.participant_rows / raw.ceremonies : 0;
    return {
        ceremoniesCompleted: raw.ceremonies,
        participation: {
            averageParticipants: round1(averageRaw),
            participationRate: currentMembers > 0 && raw.ceremonies > 0 ? round1((averageRaw / currentMembers) * 100) : 0,
            uniqueParticipants: raw.unique_participants,
            currentMembers,
        },
        actions: {
            created: raw.actions_created,
            completed: raw.actions_completed,
            completionRate: raw.actions_created > 0 ? round1((raw.actions_completed / raw.actions_created) * 100) : 0,
        },
    };
}

export async function getSquadIntelligence(
    input: {
        organizationId: string;
        squadId: string;
        actorUserId: string;
        from?: string | null;
        to?: string | null;
    },
    db?: string,
): Promise<SquadIntelligence> {
    const period = resolvePeriod(input.from, input.to);
    const { squad } = await requireSquadAdmin(input.actorUserId, input.organizationId, input.squadId, db);

    const raw = await queryOne<RawAggregates>(
        `WITH completed AS (
             SELECT id FROM salas
             WHERE organization_id = $1 AND squad_id = $2
               AND closed_at IS NOT NULL
               AND closed_at ~ '^\\d{4}-\\d{2}-\\d{2}T'
               AND closed_at::timestamptz >= $3::timestamptz
               AND closed_at::timestamptz < $4::timestamptz
         ),
         part AS (
             SELECT count(*)::int AS rows_count, count(DISTINCT p.email)::int AS unique_count
             FROM participantes p JOIN completed c ON c.id = p.sala_id
         ),
         acts AS (
             SELECT count(*)::int AS created, coalesce(sum(a.completed), 0)::int AS completed_count
             FROM plano_acao a JOIN completed c ON c.id = a.sala_id
         )
         SELECT (SELECT count(*)::int FROM completed) AS ceremonies,
                part.rows_count AS participant_rows,
                part.unique_count AS unique_participants,
                acts.created AS actions_created,
                acts.completed_count AS actions_completed
         FROM part, acts`,
        [input.organizationId, input.squadId, period.fromIso, period.toExclusiveIso],
        db,
    );
    const membersRow = await queryOne<{ n: number }>(
        'SELECT count(*)::int AS n FROM squad_members WHERE organization_id = $1 AND squad_id = $2 AND left_at IS NULL',
        [input.organizationId, input.squadId],
        db,
    );

    const aggregates: RawAggregates = raw ?? {
        ceremonies: 0,
        participant_rows: 0,
        unique_participants: 0,
        actions_created: 0,
        actions_completed: 0,
    };

    return {
        organizationId: input.organizationId,
        squadId: squad.id,
        squadName: squad.name,
        period: { from: period.from, to: period.to },
        ...toBlock(aggregates, membersRow?.n ?? 0),
    };
}

export async function getOrganizationIntelligence(
    input: {
        organizationId: string;
        actorUserId: string;
        from?: string | null;
        to?: string | null;
    },
    db?: string,
): Promise<OrganizationIntelligence> {
    const period = resolvePeriod(input.from, input.to);
    await requireOrganizationAdmin(input.actorUserId, input.organizationId, db);

    const rows = await queryAll<RawAggregates & { squad_id: string; squad_name: string }>(
        `WITH completed AS (
             SELECT id, squad_id FROM salas
             WHERE organization_id = $1
               AND closed_at IS NOT NULL
               AND closed_at ~ '^\\d{4}-\\d{2}-\\d{2}T'
               AND closed_at::timestamptz >= $2::timestamptz
               AND closed_at::timestamptz < $3::timestamptz
         ),
         cer AS (
             SELECT squad_id, count(*)::int AS n FROM completed GROUP BY squad_id
         ),
         part AS (
             SELECT c.squad_id, count(*)::int AS rows_count, count(DISTINCT p.email)::int AS unique_count
             FROM participantes p JOIN completed c ON c.id = p.sala_id
             GROUP BY c.squad_id
         ),
         acts AS (
             SELECT c.squad_id, count(*)::int AS created, coalesce(sum(a.completed), 0)::int AS completed_count
             FROM plano_acao a JOIN completed c ON c.id = a.sala_id
             GROUP BY c.squad_id
         )
         SELECT sq.id AS squad_id, sq.name AS squad_name,
                coalesce(cer.n, 0) AS ceremonies,
                coalesce(part.rows_count, 0) AS participant_rows,
                coalesce(part.unique_count, 0) AS unique_participants,
                coalesce(acts.created, 0) AS actions_created,
                coalesce(acts.completed_count, 0) AS actions_completed
         FROM squads sq
         LEFT JOIN cer ON cer.squad_id = sq.id
         LEFT JOIN part ON part.squad_id = sq.id
         LEFT JOIN acts ON acts.squad_id = sq.id
         WHERE sq.organization_id = $1 AND sq.status = 'active'
         ORDER BY sq.created_at ASC`,
        [input.organizationId, period.fromIso, period.toExclusiveIso],
        db,
    );

    const memberRows = await queryAll<{ squad_id: string; n: number }>(
        'SELECT squad_id, count(*)::int AS n FROM squad_members WHERE organization_id = $1 AND left_at IS NULL GROUP BY squad_id',
        [input.organizationId],
        db,
    );
    const membersBySquad = new Map(memberRows.map((row) => [row.squad_id, row.n]));

    const squads: OrganizationSquadIntelligence[] = rows.map((row) => ({
        squadId: row.squad_id,
        squadName: row.squad_name,
        ...toBlock(row, membersBySquad.get(row.squad_id) ?? 0),
    }));

    const totalsRaw: RawAggregates = rows.reduce<RawAggregates>(
        (acc, row) => ({
            ceremonies: acc.ceremonies + row.ceremonies,
            participant_rows: acc.participant_rows + row.participant_rows,
            // Únicos da organização = soma dos únicos por squad (mesmo e-mail em
            // squads distintas conta no breakdown de cada uma).
            unique_participants: acc.unique_participants + row.unique_participants,
            actions_created: acc.actions_created + row.actions_created,
            actions_completed: acc.actions_completed + row.actions_completed,
        }),
        { ceremonies: 0, participant_rows: 0, unique_participants: 0, actions_created: 0, actions_completed: 0 },
    );
    const totalMembers = squads.reduce((sum, squad) => sum + squad.participation.currentMembers, 0);

    return {
        organizationId: input.organizationId,
        period: { from: period.from, to: period.to },
        totals: toBlock(totalsRaw, totalMembers),
        squads,
    };
}
