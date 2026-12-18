import {
    doublePrecision,
    bigint,
    date,
    index,
    integer,
    pgTable,
    primaryKey,
    text,
    timestamp,
    uniqueIndex,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

/**
 * Schema PostgreSQL da plataforma (Fase 1 — fundação multi-tenant).
 *
 * Espelha as tabelas SQLite atuais (mesmos nomes de coluna sempre que
 * possível para minimizar a conversão dos serviços) e adiciona o núcleo de
 * tenancy: organizations -> squads -> pessoas (users) com memberships.
 * A fonte executável das migrations é gerada a partir deste arquivo via
 * drizzle-kit; o runtime usa `pg` com SQL parametrizado sobre estas tabelas.
 */

// ---------------------------------------------------------------------------
// Tenancy / identidade
// ---------------------------------------------------------------------------

export const organizations = pgTable('organizations', {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    allowedEmailDomains: text('allowed_email_domains').array().notNull().default(sql`'{}'::text[]`),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
});

export const users = pgTable('users', {
    id: text('id').primaryKey(),
    email: text('email').notNull().unique(),
    name: text('name').notNull(),
    avatar: text('avatar').notNull().default('terminal'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const authIdentities = pgTable(
    'auth_identities',
    {
        id: text('id').primaryKey(),
        userId: text('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        provider: text('provider').notNull(),
        providerSubject: text('provider_subject').notNull(),
        createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [uniqueIndex('auth_identities_provider_subject_unique').on(t.provider, t.providerSubject)],
);

export const organizationMemberships = pgTable(
    'organization_memberships',
    {
        id: text('id').primaryKey(),
        organizationId: text('organization_id')
            .notNull()
            .references(() => organizations.id, { onDelete: 'cascade' }),
        userId: text('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        role: text('role').notNull().default('member'), // owner | admin | member
        joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
        leftAt: timestamp('left_at', { withTimezone: true }),
    },
    (t) => [
        uniqueIndex('organization_memberships_org_user_unique').on(t.organizationId, t.userId),
        index('organization_memberships_user_idx').on(t.userId),
    ],
);

export const tribes = pgTable(
    'tribes',
    {
        id: text('id').primaryKey(),
        organizationId: text('organization_id')
            .notNull()
            .references(() => organizations.id, { onDelete: 'cascade' }),
        name: text('name').notNull(),
        status: text('status').notNull().default('active'), // active | archived
        createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [index('tribes_org_idx').on(t.organizationId)],
);

export const squads = pgTable(
    'squads',
    {
        id: text('id').primaryKey(),
        organizationId: text('organization_id')
            .notNull()
            .references(() => organizations.id, { onDelete: 'cascade' }),
        tribeId: text('tribe_id').references(() => tribes.id, { onDelete: 'set null' }),
        name: text('name').notNull(),
        mission: text('mission'),
        status: text('status').notNull().default('active'), // active | archived
        // Legado da Fase 1: substituído por `status` (backfill na migration 0002);
        // mantido nullable e sem uso no runtime até limpeza futura.
        archivedAt: timestamp('archived_at', { withTimezone: true }),
        createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [
        index('squads_org_idx').on(t.organizationId),
        index('squads_tribe_idx').on(t.tribeId),
    ],
);

export const squadMembers = pgTable(
    'squad_members',
    {
        id: text('id').primaryKey(),
        organizationId: text('organization_id')
            .notNull()
            .references(() => organizations.id, { onDelete: 'cascade' }),
        squadId: text('squad_id')
            .notNull()
            .references(() => squads.id, { onDelete: 'cascade' }),
        userId: text('user_id')
            .notNull()
            .references(() => users.id, { onDelete: 'cascade' }),
        squadRole: text('squad_role').notNull().default('member'), // lead | member
        joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
        leftAt: timestamp('left_at', { withTimezone: true }),
    },
    (t) => [
        uniqueIndex('squad_members_squad_user_unique').on(t.squadId, t.userId),
        index('squad_members_user_idx').on(t.userId),
    ],
);

export const persons = pgTable(
    'persons',
    {
        id: text('id').primaryKey(),
        organizationId: text('organization_id')
            .notNull()
            .references(() => organizations.id, { onDelete: 'cascade' }),
        squadId: text('squad_id')
            .notNull()
            .references(() => squads.id, { onDelete: 'cascade' }),
        userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
        name: text('name').notNull(),
        email: text('email').notNull(),
        badgeId: text('badge_id'),
        jobTitle: text('job_title'),
        seniority: text('seniority'), // junior | mid | senior | staff
        primaryStack: text('primary_stack'),
        hireDate: date('hire_date'),
        status: text('status').notNull().default('active'), // active | on_leave | terminated
        createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [
        index('persons_org_squad_idx').on(t.organizationId, t.squadId),
        uniqueIndex('persons_org_email_unique').on(t.organizationId, t.email),
        uniqueIndex('persons_org_badge_unique').on(t.organizationId, t.badgeId).where(sql`badge_id IS NOT NULL`),
        uniqueIndex('persons_user_unique').on(t.userId).where(sql`user_id IS NOT NULL`),
    ],
);


export const personSkills = pgTable(
    'person_skills',
    {
        id: text('id').primaryKey(),
        organizationId: text('organization_id')
            .notNull()
            .references(() => organizations.id, { onDelete: 'cascade' }),
        personId: text('person_id')
            .notNull()
            .references(() => persons.id, { onDelete: 'cascade' }),
        kind: text('kind').notNull().default('hard'), // hard | soft
        name: text('name').notNull(),
        level: integer('level').notNull(), // 1 | 2 | 3
        createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [
        index('person_skills_person_idx').on(t.organizationId, t.personId, t.kind),
        uniqueIndex('person_skills_unique_name_idx').on(t.organizationId, t.personId, t.kind, sql`lower(${t.name})`),
    ],
);

export const personPoints = pgTable(
    'person_points',
    {
        id: text('id').primaryKey(),
        organizationId: text('organization_id')
            .notNull()
            .references(() => organizations.id, { onDelete: 'cascade' }),
        personId: text('person_id')
            .notNull()
            .references(() => persons.id, { onDelete: 'cascade' }),
        kind: text('kind').notNull().default('strength'), // strength | attention
        title: text('title').notNull(),
        createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
        updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [
        index('person_points_person_idx').on(t.organizationId, t.personId, t.kind),
        uniqueIndex('person_points_unique_title_idx').on(t.organizationId, t.personId, t.kind, sql`lower(${t.title})`),
    ],
);

export const invitations = pgTable(
    'invitations',
    {
        id: text('id').primaryKey(),
        organizationId: text('organization_id')
            .notNull()
            .references(() => organizations.id, { onDelete: 'cascade' }),
        squadId: text('squad_id').references(() => squads.id, { onDelete: 'cascade' }),
        email: text('email').notNull(),
        organizationRole: text('organization_role').notNull().default('member'),
        squadRole: text('squad_role'),
        tokenHash: text('token_hash').notNull(),
        expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
        acceptedAt: timestamp('accepted_at', { withTimezone: true }),
        acceptedByUserId: text('accepted_by_user_id').references(() => users.id),
        createdByUserId: text('created_by_user_id')
            .notNull()
            .references(() => users.id),
        createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    },
    (t) => [
        uniqueIndex('invitations_token_hash_unique').on(t.tokenHash),
        index('invitations_org_email_idx').on(t.organizationId, t.email),
    ],
);

// ---------------------------------------------------------------------------
// Retrospectiva (espelho do modelo SQLite atual + vínculo tenancy)
// ---------------------------------------------------------------------------

export const salas = pgTable(
    'salas',
    {
        id: text('id').primaryKey(),
        // NOT NULL desde a Fase 1/6: backfill da migração legada + criação via API sempre vinculam.
        organizationId: text('organization_id').notNull(),
        squadId: text('squad_id').notNull(),
        name: text('name').notNull(),
        theme: text('theme').notNull().default('deploy'),
        stage: integer('stage').notNull().default(1),
        facilitatorEmail: text('facilitator_email').notNull(),
        facilitatorUserId: text('facilitator_user_id').notNull(),
        previousRoomId: text('previous_room_id'),
        streakMultiplier: doublePrecision('streak_multiplier').notNull().default(1),
        streakReason: text('streak_reason').notNull().default('Sem sprint anterior vinculada'),
        maxVotesPerUser: integer('max_votes_per_user').notNull().default(3),
        prepMinutes: integer('prep_minutes').notNull().default(15),
        executionMinutes: integer('execution_minutes').notNull().default(60),
        timerRemainingSec: integer('timer_remaining_sec').notNull().default(3600),
        timerRunning: integer('timer_running').notNull().default(0),
        timerUpdatedAt: bigint('timer_updated_at', { mode: 'number' }).notNull().default(0),
        timerStartedAt: bigint('timer_started_at', { mode: 'number' }),
        stageStartedAt: bigint('stage_started_at', { mode: 'number' }),
        topicTimerTitle: text('topic_timer_title'),
        topicTimerRemainingSec: integer('topic_timer_remaining_sec').notNull().default(480),
        topicTimerRunning: integer('topic_timer_running').notNull().default(0),
        topicTimerUpdatedAt: bigint('topic_timer_updated_at', { mode: 'number' }).notNull().default(0),
        activeTopicCardId: text('active_topic_card_id'),
        activeTopicClusterId: text('active_topic_cluster_id'),
        bossHp: integer('boss_hp').notNull().default(100),
        bossMaxHp: integer('boss_max_hp').notNull().default(100),
        bossDefeated: integer('boss_defeated').notNull().default(0),
        powerUpDamage: integer('power_up_damage').notNull().default(0),
        xpEarned: integer('xp_earned').notNull().default(0),
        alertSoundEnabled: integer('alert_sound_enabled').notNull().default(1),
        alertThresholdsJson: text('alert_thresholds_json'),
        stageBudgetAlertsEnabled: integer('stage_budget_alerts_enabled').notNull().default(1),
        stageBudgetAlertStage: integer('stage_budget_alert_stage').notNull().default(0),
        timerAlertLevel: integer('timer_alert_level').notNull().default(0),
        topicAlertLevel: integer('topic_alert_level').notNull().default(0),
        closedAt: text('closed_at'),
        createdAt: text('created_at').notNull(),
    },
    (t) => [
        index('salas_org_squad_created_idx').on(t.organizationId, t.squadId, t.createdAt),
        index('salas_facilitator_user_idx').on(t.facilitatorUserId),
    ],
);

export const participantes = pgTable(
    'participantes',
    {
        id: text('id').primaryKey(),
        salaId: text('sala_id')
            .notNull()
            .references(() => salas.id, { onDelete: 'cascade' }),
        userId: text('user_id'),
        email: text('email').notNull(),
        name: text('name').notNull(),
        avatar: text('avatar').notNull().default('terminal'),
        connected: integer('connected').notNull().default(0),
        status: text('status').notNull().default('idle'),
        battery: integer('battery').notNull().default(80),
        commitMessage: text('commit_message').notNull().default(''),
        clusterMovesCount: integer('cluster_moves_count').notNull().default(0),
        joinedAt: text('joined_at').notNull(),
    },
    (t) => [
        uniqueIndex('participantes_sala_email_unique').on(t.salaId, t.email),
        index('participantes_sala_idx').on(t.salaId),
        index('participantes_user_idx').on(t.userId),
    ],
);

export const kudos = pgTable('kudos', {
    id: text('id').primaryKey(),
    salaId: text('sala_id')
        .notNull()
        .references(() => salas.id, { onDelete: 'cascade' }),
    fromEmail: text('from_email').notNull(),
    fromName: text('from_name').notNull(),
    toEmail: text('to_email').notNull(),
    toName: text('to_name').notNull(),
    badge: text('badge').notNull(),
    message: text('message').notNull(),
    createdAt: text('created_at').notNull(),
});

export const clusters = pgTable('clusters', {
    id: text('id').primaryKey(),
    salaId: text('sala_id')
        .notNull()
        .references(() => salas.id, { onDelete: 'cascade' }),
    columnId: text('column_id').notNull(),
    title: text('title').notNull(),
    position: integer('position').notNull().default(0),
    createdBy: text('created_by').notNull(),
    createdAt: text('created_at').notNull(),
});

export const cards = pgTable(
    'cards',
    {
        id: text('id').primaryKey(),
        salaId: text('sala_id')
            .notNull()
            .references(() => salas.id, { onDelete: 'cascade' }),
        columnId: text('column_id').notNull(),
        clusterId: text('cluster_id').references(() => clusters.id, { onDelete: 'set null' }),
        content: text('content').notNull(),
        authorEmail: text('author_email').notNull(),
        authorUserId: text('author_user_id'),
        authorName: text('author_name').notNull(),
        authorAvatar: text('author_avatar').notNull().default('terminal'),
        position: integer('position').notNull().default(0),
        createdAt: text('created_at').notNull(),
    },
    (t) => [index('cards_sala_idx').on(t.salaId)],
);

export const votos = pgTable(
    'votos',
    {
        id: text('id').primaryKey(),
        salaId: text('sala_id')
            .notNull()
            .references(() => salas.id, { onDelete: 'cascade' }),
        targetType: text('target_type').notNull().default('card'),
        targetId: text('target_id').notNull(),
        participanteEmail: text('participante_email').notNull(),
        createdAt: text('created_at').notNull(),
    },
    (t) => [
        uniqueIndex('votos_target_participant_unique').on(t.targetType, t.targetId, t.participanteEmail),
        index('votos_sala_email_idx').on(t.salaId, t.participanteEmail),
        index('votos_sala_target_idx').on(t.salaId, t.targetType, t.targetId),
    ],
);

export const planoAcao = pgTable(
    'plano_acao',
    {
        id: text('id').primaryKey(),
        salaId: text('sala_id')
            .notNull()
            .references(() => salas.id, { onDelete: 'cascade' }),
        linkedCardId: text('linked_card_id'),
        linkedClusterId: text('linked_cluster_id'),
        topicLabel: text('topic_label'),
        title: text('title').notNull(),
        acceptanceCriteria: text('acceptance_criteria').notNull().default(''),
        dueDate: text('due_date').notNull().default(''),
        assigneesJson: text('assignees_json').notNull().default('[]'),
        completed: integer('completed').notNull().default(0),
        createdBy: text('created_by').notNull(),
        createdAt: text('created_at').notNull(),
    },
    (t) => [index('plano_acao_sala_idx').on(t.salaId)],
);

export const rotiVotos = pgTable(
    'roti_votos',
    {
        id: text('id').primaryKey(),
        salaId: text('sala_id')
            .notNull()
            .references(() => salas.id, { onDelete: 'cascade' }),
        participanteEmail: text('participante_email').notNull(),
        score: integer('score').notNull(),
        comment: text('comment').notNull().default(''),
        createdAt: text('created_at').notNull(),
    },
    (t) => [
        uniqueIndex('roti_votos_sala_participant_unique').on(t.salaId, t.participanteEmail),
    ],
);

export const powerUps = pgTable('power_ups', {
    id: text('id').primaryKey(),
    salaId: text('sala_id')
        .notNull()
        .references(() => salas.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    triggeredBy: text('triggered_by').notNull(),
    effect: text('effect').notNull(),
    createdAt: bigint('created_at', { mode: 'number' }).notNull(),
});

// Garante que o importador de migrations reconheça explicitamente as chaves
// compostos futuros sem alterar o SQL inicial.
export const _schemaTables = {
    organizations,
    users,
    authIdentities,
    organizationMemberships,
    squads,
    squadMembers,
    invitations,
    salas,
    participantes,
    kudos,
    clusters,
    cards,
    votos,
    planoAcao,
    rotiVotos,
    powerUps,
    primaryKey,
};
