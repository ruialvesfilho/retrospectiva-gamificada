/**
 * Identidade e tenancy da plataforma (Fase 1): usuários reutilizáveis,
 * organizações com papéis, convites por e-mail e squads.
 *
 * Acesso a dados assíncrono sobre PostgreSQL via `db/pool.ts`; o parâmetro
 * `db` opcional é a connection string (usado nos testes com bancos efêmeros).
 * Toda leitura/escrita é escopada por organização: IDs de outra organização
 * são tratados como inexistentes (isolamento entre tenants).
 */
import crypto from 'node:crypto';
import { execute, queryAll, queryOne, withTransaction } from '../db/pool.ts';

export type OrganizationRole = 'owner' | 'admin' | 'member';
export type SquadRole = 'lead' | 'member';

export class TenancyError extends Error {
    status: number;

    constructor(message: string, status = 400) {
        super(message);
        this.name = 'TenancyError';
        this.status = status;
    }
}

export interface UserRecord {
    id: string;
    email: string;
    name: string;
    avatar: string;
}

export interface OrganizationRecord {
    id: string;
    name: string;
    slug: string;
    allowed_email_domains: string[];
}

export interface MembershipRecord {
    id: string;
    organization_id: string;
    user_id: string;
    role: OrganizationRole;
}

export type SquadStatus = 'active' | 'archived';

export interface SquadRecord {
    id: string;
    organization_id: string;
    tribe_id: string | null;
    name: string;
    mission: string | null;
    status: SquadStatus;
    created_at: string;
    updated_at: string;
    // Papel do ator que listou as squads (preenchido apenas por listSquads).
    my_role?: SquadRole | null;
    // Ficha de pessoa ativa vinculada ao login do ator (apenas listSquads).
    has_linked_person?: boolean;
    // Ator pode criar retrospectiva nesta squad (apenas listSquads).
    can_create_room?: boolean;
}

const SQUAD_COLUMNS = 'id, organization_id, tribe_id, name, mission, status, created_at, updated_at';

export interface SquadMemberRecord {
    id: string;
    organization_id: string;
    squad_id: string;
    user_id: string;
    squad_role: SquadRole;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export interface NormalizedEmail {
    valid: boolean;
    normalizedEmail: string;
    domain: string;
    error?: string;
}

export function normalizeEmailAddress(raw: string): NormalizedEmail {
    const normalizedEmail = String(raw ?? '').trim().toLowerCase();
    if (!EMAIL_REGEX.test(normalizedEmail)) {
        return {
            valid: false,
            normalizedEmail,
            domain: '',
            error: 'Informe um endereço de e-mail válido.',
        };
    }
    return {
        valid: true,
        normalizedEmail,
        domain: normalizedEmail.slice(normalizedEmail.lastIndexOf('@') + 1),
    };
}

function normalizeAllowedDomain(entry: string): string {
    return entry.trim().toLowerCase().replace(/^@/, '');
}

export function isEmailDomainAllowed(email: string, allowedDomains: string[]): boolean {
    const normalized = allowedDomains.map(normalizeAllowedDomain).filter(Boolean);
    if (normalized.length === 0) return true;
    const domain = normalizeEmailAddress(email).domain;
    return normalized.includes(domain);
}

export function canAdminOrganization(role: OrganizationRole | null | undefined): boolean {
    return role === 'owner' || role === 'admin';
}

export function canAdminSquad(
    organizationRole: OrganizationRole | null | undefined,
    squadRole: SquadRole | null | undefined,
): boolean {
    return canAdminOrganization(organizationRole) || squadRole === 'lead';
}

function slugify(value: string): string {
    const base = value
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    return base || 'organizacao';
}

function hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
}

// ---------------------------------------------------------------------------
// Usuários e identidades
// ---------------------------------------------------------------------------

export async function getUserById(userId: string, db?: string): Promise<UserRecord | null> {
    return (await queryOne<UserRecord>(
        'SELECT id, email, name, avatar FROM users WHERE id = $1',
        [userId],
        db,
    )) ?? null;
}

export async function getUserByEmail(email: string, db?: string): Promise<UserRecord | null> {
    const { normalizedEmail } = normalizeEmailAddress(email);
    return (await queryOne<UserRecord>(
        'SELECT id, email, name, avatar FROM users WHERE email = $1',
        [normalizedEmail],
        db,
    )) ?? null;
}

export interface LoginIdentityInput {
    email: string;
    name?: string;
    avatar?: string;
    provider: string;
    subject: string;
}

/**
 * Conta reutilizável a partir do login: encontra ou cria o usuário pelo
 * e-mail verificado normalizado e vincula a identidade do provedor.
 */
export async function findOrCreateUserForLogin(
    input: LoginIdentityInput,
    db?: string,
): Promise<UserRecord> {
    const validation = normalizeEmailAddress(input.email);
    if (!validation.valid) {
        throw new TenancyError(validation.error ?? 'E-mail inválido.', 400);
    }
    const cleanName = String(input.name ?? '').trim().slice(0, 120);
    const cleanAvatar = String(input.avatar ?? '').trim().slice(0, 40);

    const user = await queryOne<UserRecord>(
        `INSERT INTO users (id, email, name, avatar)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (email) DO UPDATE SET
       name = CASE WHEN $3 <> '' THEN $3 ELSE users.name END,
       avatar = CASE WHEN $4 <> '' THEN $4 ELSE users.avatar END
     RETURNING id, email, name, avatar`,
        [
            `user_${crypto.randomUUID()}`,
            validation.normalizedEmail,
            cleanName || validation.normalizedEmail.split('@')[0],
            cleanAvatar || 'terminal',
        ],
        db,
    );
    if (!user) throw new TenancyError('Não foi possível resolver o usuário.', 500);

    if (input.subject) {
        await execute(
            `INSERT INTO auth_identities (id, user_id, provider, provider_subject)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (provider, provider_subject) DO NOTHING`,
            [`ident_${crypto.randomUUID()}`, user.id, input.provider, input.subject],
            db,
        );
    }
    return user;
}

export async function updateUserProfile(
    userId: string,
    input: { name?: string; avatar?: string },
    db?: string,
): Promise<UserRecord | null> {
    const cleanName = String(input.name ?? '').trim().slice(0, 120);
    const cleanAvatar = String(input.avatar ?? '').trim().slice(0, 40);
    return (await queryOne<UserRecord>(
        `UPDATE users SET
       name = CASE WHEN $2 <> '' THEN $2 ELSE name END,
       avatar = CASE WHEN $3 <> '' THEN $3 ELSE avatar END
     WHERE id = $1
     RETURNING id, email, name, avatar`,
        [userId, cleanName, cleanAvatar],
        db,
    )) ?? null;
}

// ---------------------------------------------------------------------------
// Organizações e memberships
// ---------------------------------------------------------------------------

export async function getOrganization(
    organizationId: string,
    db?: string,
): Promise<OrganizationRecord | null> {
    return (await queryOne<OrganizationRecord>(
        'SELECT id, name, slug, allowed_email_domains FROM organizations WHERE id = $1 AND archived_at IS NULL',
        [organizationId],
        db,
    )) ?? null;
}

export async function getMembership(
    userId: string,
    organizationId: string,
    db?: string,
): Promise<MembershipRecord | null> {
    return (await queryOne<MembershipRecord>(
        'SELECT id, organization_id, user_id, role FROM organization_memberships WHERE user_id = $1 AND organization_id = $2 AND left_at IS NULL',
        [userId, organizationId],
        db,
    )) ?? null;
}

export interface OrganizationContext {
    organization: OrganizationRecord;
    role: OrganizationRole;
}

/**
 * Resolve o contexto ativo a partir do `x-organization-id`: retorna null
 * quando a organização não existe ou o usuário não é membro (genérico,
 * sem vazar existência entre tenants).
 */
export async function resolveOrganizationContext(
    userId: string,
    organizationId: string | undefined | null,
    db?: string,
): Promise<OrganizationContext | null> {
    if (!userId || !organizationId) return null;
    const membership = await getMembership(userId, organizationId, db);
    if (!membership) return null;
    const organization = await getOrganization(organizationId, db);
    if (!organization) return null;
    return { organization, role: membership.role };
}

export async function listOrganizationsForUser(
    userId: string,
    db?: string,
): Promise<Array<OrganizationRecord & { role: OrganizationRole }>> {
    return queryAll<OrganizationRecord & { role: OrganizationRole }>(
        `SELECT o.id, o.name, o.slug, o.allowed_email_domains, m.role
     FROM organizations o
     JOIN organization_memberships m ON m.organization_id = o.id
     WHERE m.user_id = $1 AND m.left_at IS NULL AND o.archived_at IS NULL
     ORDER BY o.created_at ASC`,
        [userId],
        db,
    );
}

export interface CreateOrganizationInput {
    name: string;
    creatorUserId: string;
    allowedEmailDomains?: string[];
}

/** Cria a organização atribuindo `owner` ao criador. */
export async function createOrganizationWithOwner(
    input: CreateOrganizationInput,
    db?: string,
): Promise<OrganizationRecord> {
    const cleanName = String(input.name ?? '').trim().slice(0, 120);
    if (!cleanName) throw new TenancyError('Informe o nome da organização.', 400);
    const creator = await getUserById(input.creatorUserId, db);
    if (!creator) throw new TenancyError('Usuário não encontrado.', 404);

    const allowed = (input.allowedEmailDomains ?? [])
        .map(normalizeAllowedDomain)
        .filter(Boolean);
    const baseSlug = slugify(cleanName);

    for (let attempt = 0; attempt < 20; attempt += 1) {
        const slug = attempt === 0 ? baseSlug : `${baseSlug}-${attempt + 1}`;
        const orgId = `org_${crypto.randomUUID()}`;
        try {
            return await withTransaction(async (client) => {
                const inserted = await client.query<OrganizationRecord>(
                    'INSERT INTO organizations (id, name, slug, allowed_email_domains) VALUES ($1, $2, $3, $4) RETURNING id, name, slug, allowed_email_domains',
                    [orgId, cleanName, slug, allowed],
                );
                await client.query(
                    'INSERT INTO organization_memberships (id, organization_id, user_id, role) VALUES ($1, $2, $3, $4)',
                    [`memb_org_${crypto.randomUUID()}`, orgId, input.creatorUserId, 'owner'],
                );
                return inserted.rows[0];
            }, db);
        } catch (err) {
            const code = (err as { code?: string }).code;
            if (code === '23505' && attempt < 19) continue;
            throw err;
        }
    }
    throw new TenancyError('Não foi possível criar a organização.', 500);
}

// ---------------------------------------------------------------------------
// Convites
// ---------------------------------------------------------------------------

export interface InvitationRecord {
    id: string;
    organization_id: string;
    squad_id: string | null;
    email: string;
    organization_role: OrganizationRole;
    squad_role: SquadRole | null;
    expires_at: string;
    accepted_at: string | null;
}

export interface CreateInvitationInput {
    organizationId: string;
    email: string;
    organizationRole?: OrganizationRole;
    squadId?: string | null;
    squadRole?: SquadRole | null;
    createdByUserId: string;
}

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Cria um convite de uso único (token de alta entropia; apenas o hash é
 * persistido). DECISÃO da Fase 1: ainda não há provedor de envio de e-mail;
 * o token é devolvido uma única vez na resposta da API para distribuição
 * manual/temporária — o provedor definitivo entra em change própria.
 */
export async function createInvitation(
    input: CreateInvitationInput,
    db?: string,
): Promise<{ invitation: InvitationRecord; token: string }> {
    const context = await resolveOrganizationContext(input.createdByUserId, input.organizationId, db);
    if (!context) throw new TenancyError('Organização não encontrada.', 404);
    if (!canAdminOrganization(context.role)) {
        throw new TenancyError('Apenas owner/admin pode convidar pessoas.', 403);
    }

    const validation = normalizeEmailAddress(input.email);
    if (!validation.valid) throw new TenancyError(validation.error ?? 'E-mail inválido.', 400);
    if (!isEmailDomainAllowed(validation.normalizedEmail, context.organization.allowed_email_domains)) {
        throw new TenancyError('O domínio deste e-mail não é permitido nesta organização.', 400);
    }

    if (input.squadId) {
        const squad = await getSquad(input.organizationId, input.squadId, db);
        if (!squad || squad.status === 'archived') {
            throw new TenancyError('Squad não encontrada.', 404);
        }
    }

    const token = crypto.randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + INVITE_TTL_MS).toISOString();
    const invitation = await queryOne<InvitationRecord>(
        `INSERT INTO invitations (id, organization_id, squad_id, email, organization_role, squad_role, token_hash, expires_at, created_by_user_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id, organization_id, squad_id, email, organization_role, squad_role, expires_at, accepted_at`,
        [
            `inv_${crypto.randomUUID()}`,
            input.organizationId,
            input.squadId ?? null,
            validation.normalizedEmail,
            input.organizationRole ?? 'member',
            input.squadRole ?? null,
            hashToken(token),
            expiresAt,
            input.createdByUserId,
        ],
        db,
    );
    if (!invitation) throw new TenancyError('Não foi possível criar o convite.', 500);
    return { invitation, token };
}

export interface AcceptInvitationResult {
    organizationId: string;
    squadId: string | null;
}

/** Aceita o convite exigindo login com o e-mail convidado. */
export async function acceptInvitation(
    input: { token: string; userId: string; userEmail: string },
    db?: string,
): Promise<AcceptInvitationResult> {
    const tokenHash = hashToken(String(input.token ?? ''));
    const invitation = await queryOne<InvitationRecord & { token_hash: string; accepted_by_user_id: string | null }>(
        'SELECT id, organization_id, squad_id, email, organization_role, squad_role, expires_at, accepted_at, token_hash, accepted_by_user_id FROM invitations WHERE token_hash = $1',
        [tokenHash],
        db,
    );
    if (!invitation) throw new TenancyError('Convite inválido.', 400);
    if (invitation.accepted_at) throw new TenancyError('Este convite já foi utilizado.', 400);
    if (new Date(invitation.expires_at).getTime() <= Date.now()) {
        throw new TenancyError('Este convite expirou.', 400);
    }

    const user = await getUserById(input.userId, db);
    if (!user) throw new TenancyError('Usuário não encontrado.', 404);
    const userEmail = normalizeEmailAddress(input.userEmail).normalizedEmail || user.email;
    if (userEmail !== invitation.email) {
        throw new TenancyError('Este convite foi enviado para outro e-mail.', 403);
    }

    const organization = await getOrganization(invitation.organization_id, db);
    if (!organization) throw new TenancyError('Convite inválido.', 400);
    if (!isEmailDomainAllowed(userEmail, organization.allowed_email_domains)) {
        throw new TenancyError('O domínio deste e-mail não é permitido nesta organização.', 400);
    }

    await withTransaction(async (client) => {
        await client.query(
            `INSERT INTO organization_memberships (id, organization_id, user_id, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (organization_id, user_id) DO UPDATE SET
         left_at = NULL,
         role = CASE WHEN organization_memberships.left_at IS NOT NULL THEN EXCLUDED.role ELSE organization_memberships.role END`,
            [`memb_org_${crypto.randomUUID()}`, invitation.organization_id, user.id, invitation.organization_role],
        );
        if (invitation.squad_id) {
            await client.query(
                `INSERT INTO squad_members (id, organization_id, squad_id, user_id, squad_role)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (squad_id, user_id) DO UPDATE SET
           left_at = NULL,
           squad_role = CASE WHEN squad_members.left_at IS NOT NULL THEN EXCLUDED.squad_role ELSE squad_members.squad_role END`,
                [
                    `memb_squad_${crypto.randomUUID()}`,
                    invitation.organization_id,
                    invitation.squad_id,
                    user.id,
                    invitation.squad_role ?? 'member',
                ],
            );
        }
        await client.query(
            'UPDATE invitations SET accepted_at = now(), accepted_by_user_id = $1 WHERE id = $2',
            [user.id, invitation.id],
        );
    }, db);

    return { organizationId: invitation.organization_id, squadId: invitation.squad_id };
}

// ---------------------------------------------------------------------------
// Squads
// ---------------------------------------------------------------------------

export async function getSquad(
    organizationId: string,
    squadId: string,
    db?: string,
): Promise<SquadRecord | null> {
    return (await queryOne<SquadRecord>(
        'SELECT id, organization_id, tribe_id, name, mission, status, created_at, updated_at FROM squads WHERE id = $1 AND organization_id = $2',
        [squadId, organizationId],
        db,
    )) ?? null;
}

export async function getSquadRole(
    organizationId: string,
    squadId: string,
    userId: string,
    db?: string,
): Promise<SquadRole | null> {
    const row = await queryOne<{ squad_role: SquadRole }>(
        'SELECT squad_role FROM squad_members WHERE organization_id = $1 AND squad_id = $2 AND user_id = $3 AND left_at IS NULL',
        [organizationId, squadId, userId],
        db,
    );
    return row?.squad_role ?? null;
}

export async function requireOrganizationAdmin(
    userId: string,
    organizationId: string,
    db?: string,
): Promise<OrganizationContext> {
    const context = await resolveOrganizationContext(userId, organizationId, db);
    if (!context) throw new TenancyError('Organização não encontrada.', 404);
    if (!canAdminOrganization(context.role)) {
        throw new TenancyError('Apenas owner/admin pode executar esta ação.', 403);
    }
    return context;
}

export async function requireSquadAdmin(
    userId: string,
    organizationId: string,
    squadId: string,
    db?: string,
): Promise<{ context: OrganizationContext; squad: SquadRecord }> {
    const context = await resolveOrganizationContext(userId, organizationId, db);
    if (!context) throw new TenancyError('Organização não encontrada.', 404);
    const squad = await getSquad(organizationId, squadId, db);
    if (!squad) throw new TenancyError('Squad não encontrada.', 404);
    const squadRole = await getSquadRole(organizationId, squadId, userId, db);
    if (!canAdminSquad(context.role, squadRole)) {
        throw new TenancyError('Sem permissão para administrar esta squad.', 403);
    }
    return { context, squad };
}

/**
 * Acesso de leitura/uso a uma squad (ex.: criar e participar de
 * retrospectivas): owner/admin da organização enxergam todas; os demais
 * precisam de vínculo ativo em `squad_members` (lead ou member).
 */
export async function canAccessSquad(
    userId: string,
    organizationId: string,
    squadId: string,
    db?: string,
): Promise<boolean> {
    const context = await resolveOrganizationContext(userId, organizationId, db);
    if (!context) return false;
    if (canAdminOrganization(context.role)) return true;
    const squadRole = await getSquadRole(organizationId, squadId, userId, db);
    return squadRole !== null;
}

/**
 * Squads acessíveis ao usuário na organização para uso operacional
 * (retrospectivas). Retorna `null` quando o usuário administra a
 * organização (todas as squads); caso contrário, apenas as squads com
 * vínculo ativo — possivelmente nenhuma.
 */
export async function listAccessibleSquadIds(
    userId: string,
    organizationId: string,
    db?: string,
): Promise<string[] | null> {
    const context = await resolveOrganizationContext(userId, organizationId, db);
    if (!context) return [];
    if (canAdminOrganization(context.role)) return null;
    const rows = await queryAll<{ squad_id: string }>(
        'SELECT squad_id FROM squad_members WHERE organization_id = $1 AND user_id = $2 AND left_at IS NULL',
        [organizationId, userId],
        db,
    );
    return rows.map((row) => row.squad_id);
}

/** Squad de entrada automática no primeiro login por domínio (nome exacto). */
export const AUTO_JOIN_SQUAD_NAME = 'Tribo Comercial';

/** Existe ficha de pessoa ativa vinculada ao login do usuário na organização? */
export async function hasLinkedActivePerson(
    userId: string,
    organizationId: string,
    db?: string,
): Promise<boolean> {
    const row = await queryOne<{ found: boolean }>(
        `SELECT EXISTS (SELECT 1 FROM persons
                        WHERE user_id = $1 AND organization_id = $2 AND status = 'active') AS found`,
        [userId, organizationId],
        db,
    );
    return row?.found ?? false;
}

/**
 * Pode criar sala de retrospectiva na squad? Owner/admin da organização
 * mantêm o poder em qualquer squad; os demais precisam ser lead da squad
 * E ter ficha de pessoa ativa vinculada ao login. Participar (member)
 * continua dependendo apenas do vínculo ativo em squad_members.
 */
export async function canCreateRoomInSquad(
    userId: string,
    organizationId: string,
    squadId: string,
    db?: string,
): Promise<boolean> {
    const context = await resolveOrganizationContext(userId, organizationId, db);
    if (!context) return false;
    if (canAdminOrganization(context.role)) return true;
    const squadRole = await getSquadRole(organizationId, squadId, userId, db);
    if (squadRole !== 'lead') return false;
    return hasLinkedActivePerson(userId, organizationId, db);
}

export async function createSquad(
    input: {
        organizationId: string;
        name: string;
        actorUserId: string;
        tribeId?: string | null;
        mission?: string | null;
    },
    db?: string,
): Promise<SquadRecord> {
    await requireOrganizationAdmin(input.actorUserId, input.organizationId, db);
    const cleanName = String(input.name ?? '').trim().slice(0, 120);
    if (!cleanName) throw new TenancyError('Informe o nome da squad.', 400);
    const tribeId = input.tribeId ? String(input.tribeId) : null;
    if (tribeId) {
        const tribe = await getTribe(input.organizationId, tribeId, db);
        if (!tribe || tribe.status === 'archived') {
            throw new TenancyError('Tribo não encontrada.', 400);
        }
    }
    const mission = input.mission ? String(input.mission).trim().slice(0, 500) || null : null;
    const squad = await queryOne<SquadRecord>(
        `INSERT INTO squads (id, organization_id, tribe_id, name, mission) VALUES ($1, $2, $3, $4, $5) RETURNING ${SQUAD_COLUMNS}`,
        [`squad_${crypto.randomUUID()}`, input.organizationId, tribeId, cleanName, mission],
        db,
    );
    if (!squad) throw new TenancyError('Não foi possível criar a squad.', 500);
    return squad;
}

export async function listSquads(
    organizationId: string,
    userId: string,
    options: { includeArchived?: boolean } = {},
    db?: string,
): Promise<SquadRecord[]> {
    const context = await resolveOrganizationContext(userId, organizationId, db);
    if (!context) throw new TenancyError('Organização não encontrada.', 404);
    const rows = await queryAll<SquadRecord>(
        `SELECT s.id, s.organization_id, s.tribe_id, s.name, s.mission, s.status, s.created_at, s.updated_at,
                sm.squad_role AS my_role,
                EXISTS (SELECT 1 FROM persons p
                        WHERE p.user_id = $2 AND p.organization_id = s.organization_id AND p.status = 'active') AS has_linked_person
         FROM squads s
         LEFT JOIN squad_members sm
           ON sm.squad_id = s.id AND sm.organization_id = s.organization_id
          AND sm.user_id = $2 AND sm.left_at IS NULL
         WHERE s.organization_id = $1 ${options.includeArchived ? '' : "AND s.status = 'active'"}
         ORDER BY s.created_at ASC`,
        [organizationId, userId],
        db,
    );
    const orgAdmin = canAdminOrganization(context.role);
    return rows.map((row) => ({
        ...row,
        can_create_room: orgAdmin || (row.my_role === 'lead' && row.has_linked_person === true),
    }));
}

export async function renameSquad(
    input: { organizationId: string; squadId: string; name: string; actorUserId: string },
    db?: string,
): Promise<SquadRecord> {
    await requireSquadAdmin(input.actorUserId, input.organizationId, input.squadId, db);
    const cleanName = String(input.name ?? '').trim().slice(0, 120);
    if (!cleanName) throw new TenancyError('Informe o nome da squad.', 400);
    const squad = await queryOne<SquadRecord>(
        'UPDATE squads SET name = $1, updated_at = now() WHERE id = $2 AND organization_id = $3 RETURNING id, organization_id, tribe_id, name, mission, status, created_at, updated_at',
        [cleanName, input.squadId, input.organizationId],
        db,
    );
    if (!squad) throw new TenancyError('Squad não encontrada.', 404);
    return squad;
}

/** Arquivar preserva a squad e todo o histórico (salas, participantes). */
export async function archiveSquad(
    input: { organizationId: string; squadId: string; actorUserId: string },
    db?: string,
): Promise<SquadRecord> {
    await requireSquadAdmin(input.actorUserId, input.organizationId, input.squadId, db);
    const squad = await queryOne<SquadRecord>(
        "UPDATE squads SET status = 'archived', updated_at = now() WHERE id = $1 AND organization_id = $2 RETURNING id, organization_id, tribe_id, name, mission, status, created_at, updated_at",
        [input.squadId, input.organizationId],
        db,
    );
    if (!squad) throw new TenancyError('Squad não encontrada.', 404);
    return squad;
}

export interface AddSquadMemberInput {
    organizationId: string;
    squadId: string;
    actorUserId: string;
    targetUserId?: string;
    targetEmail?: string;
    squadRole?: SquadRole;
}

/**
 * Adiciona um usuário já membro da organização à squad. Quem ainda não é
 * membro deve entrar por convite (com `squadId`), nunca por cadastro direto.
 */
export async function addSquadMember(
    input: AddSquadMemberInput,
    db?: string,
): Promise<SquadMemberRecord> {
    await requireSquadAdmin(input.actorUserId, input.organizationId, input.squadId, db);

    let targetUserId = input.targetUserId;
    if (!targetUserId && input.targetEmail) {
        const target = await getUserByEmail(input.targetEmail, db);
        targetUserId = target?.id;
    }
    if (!targetUserId) {
        throw new TenancyError('Usuário não encontrado. Convide-o para a organização primeiro.', 404);
    }
    const targetMembership = await getMembership(targetUserId, input.organizationId, db);
    if (!targetMembership) {
        throw new TenancyError('Este usuário não pertence à organização. Convide-o primeiro.', 400);
    }
    const existing = await getSquadRole(input.organizationId, input.squadId, targetUserId, db);
    if (existing) throw new TenancyError('Este usuário já é membro da squad.', 400);

    const member = await queryOne<SquadMemberRecord>(
        `INSERT INTO squad_members (id, organization_id, squad_id, user_id, squad_role)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (squad_id, user_id) DO UPDATE SET left_at = NULL, squad_role = EXCLUDED.squad_role
     RETURNING id, organization_id, squad_id, user_id, squad_role`,
        [
            `memb_squad_${crypto.randomUUID()}`,
            input.organizationId,
            input.squadId,
            targetUserId,
            input.squadRole ?? 'member',
        ],
        db,
    );
    if (!member) throw new TenancyError('Não foi possível adicionar o membro.', 500);
    return member;
}

/** A saída preserva o histórico de participação (apenas marca `left_at`). */
export async function removeSquadMember(
    input: { organizationId: string; squadId: string; actorUserId: string; targetUserId: string },
    db?: string,
): Promise<void> {
    const { context } = await requireSquadAdmin(
        input.actorUserId,
        input.organizationId,
        input.squadId,
        db,
    );
    const targetRole = await getSquadRole(input.organizationId, input.squadId, input.targetUserId, db);
    if (!targetRole) throw new TenancyError('Membro não encontrado.', 404);
    if (targetRole === 'lead' && !canAdminOrganization(context.role)) {
        throw new TenancyError('Apenas owner/admin pode remover um lead.', 403);
    }
    if (input.actorUserId === input.targetUserId && targetRole === 'lead' && context.role !== 'owner') {
        throw new TenancyError('Um lead só pode sair com a administração da organização.', 403);
    }
    await execute(
        'UPDATE squad_members SET left_at = now() WHERE organization_id = $1 AND squad_id = $2 AND user_id = $3 AND left_at IS NULL',
        [input.organizationId, input.squadId, input.targetUserId],
        db,
    );
}

// ---------------------------------------------------------------------------
// Tribos (Fase 2): agrupamento entre organização e squads
// ---------------------------------------------------------------------------

export type TribeStatus = 'active' | 'archived';

export interface TribeRecord {
    id: string;
    organization_id: string;
    name: string;
    status: TribeStatus;
    created_at: string;
    updated_at: string;
}

const TRIBE_COLUMNS = 'id, organization_id, name, status, created_at, updated_at';

export async function getTribe(
    organizationId: string,
    tribeId: string,
    db?: string,
): Promise<TribeRecord | null> {
    return (await queryOne<TribeRecord>(
        `SELECT ${TRIBE_COLUMNS} FROM tribes WHERE id = $1 AND organization_id = $2`,
        [tribeId, organizationId],
        db,
    )) ?? null;
}

export async function createTribe(
    input: { organizationId: string; name: string; actorUserId: string },
    db?: string,
): Promise<TribeRecord> {
    await requireOrganizationAdmin(input.actorUserId, input.organizationId, db);
    const cleanName = String(input.name ?? '').trim().slice(0, 120);
    if (!cleanName) throw new TenancyError('Informe o nome da tribo.', 400);
    const tribe = await queryOne<TribeRecord>(
        `INSERT INTO tribes (id, organization_id, name) VALUES ($1, $2, $3) RETURNING ${TRIBE_COLUMNS}`,
        [`tribe_${crypto.randomUUID()}`, input.organizationId, cleanName],
        db,
    );
    if (!tribe) throw new TenancyError('Não foi possível criar a tribo.', 500);
    return tribe;
}

export async function listTribes(
    organizationId: string,
    userId: string,
    options: { includeArchived?: boolean } = {},
    db?: string,
): Promise<TribeRecord[]> {
    const context = await resolveOrganizationContext(userId, organizationId, db);
    if (!context) throw new TenancyError('Organização não encontrada.', 404);
    return queryAll<TribeRecord>(
        `SELECT ${TRIBE_COLUMNS} FROM tribes WHERE organization_id = $1 ${options.includeArchived ? '' : "AND status = 'active'"} ORDER BY created_at ASC`,
        [organizationId],
        db,
    );
}

export async function renameTribe(
    input: { organizationId: string; tribeId: string; name: string; actorUserId: string },
    db?: string,
): Promise<TribeRecord> {
    await requireOrganizationAdmin(input.actorUserId, input.organizationId, db);
    const cleanName = String(input.name ?? '').trim().slice(0, 120);
    if (!cleanName) throw new TenancyError('Informe o nome da tribo.', 400);
    const tribe = await queryOne<TribeRecord>(
        `UPDATE tribes SET name = $1, updated_at = now() WHERE id = $2 AND organization_id = $3 RETURNING ${TRIBE_COLUMNS}`,
        [cleanName, input.tribeId, input.organizationId],
        db,
    );
    if (!tribe) throw new TenancyError('Tribo não encontrada.', 404);
    return tribe;
}

/** Arquivar a tribo preserva suas squads (ficam sem tribo) e o histórico. */
export async function archiveTribe(
    input: { organizationId: string; tribeId: string; actorUserId: string },
    db?: string,
): Promise<TribeRecord> {
    await requireOrganizationAdmin(input.actorUserId, input.organizationId, db);
    return withTransaction(async (client) => {
        const updated = await client.query<TribeRecord>(
            `UPDATE tribes SET status = 'archived', updated_at = now() WHERE id = $1 AND organization_id = $2 RETURNING ${TRIBE_COLUMNS}`,
            [input.tribeId, input.organizationId],
        );
        if (updated.rows.length === 0) {
            throw new TenancyError('Tribo não encontrada.', 404);
        }
        await client.query(
            'UPDATE squads SET tribe_id = NULL, updated_at = now() WHERE tribe_id = $1 AND organization_id = $2',
            [input.tribeId, input.organizationId],
        );
        return updated.rows[0];
    }, db);
}

export interface UpdateSquadInput {
    organizationId: string;
    squadId: string;
    actorUserId: string;
    name?: string;
    tribeId?: string | null;
    mission?: string | null;
}

/** Atualização parcial da squad (nome, tribo, missão) para o PATCH existente. */
export async function updateSquad(
    input: UpdateSquadInput,
    db?: string,
): Promise<SquadRecord> {
    await requireSquadAdmin(input.actorUserId, input.organizationId, input.squadId, db);
    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [input.squadId, input.organizationId];
    if (input.name !== undefined) {
        const cleanName = String(input.name ?? '').trim().slice(0, 120);
        if (!cleanName) throw new TenancyError('Informe o nome da squad.', 400);
        params.push(cleanName);
        sets.push(`name = $${params.length}`);
    }
    if (input.tribeId !== undefined) {
        const tribeId = input.tribeId ? String(input.tribeId) : null;
        if (tribeId) {
            const tribe = await getTribe(input.organizationId, tribeId, db);
            if (!tribe || tribe.status === 'archived') {
                throw new TenancyError('Tribo não encontrada.', 400);
            }
        }
        params.push(tribeId);
        sets.push(`tribe_id = $${params.length}`);
    }
    if (input.mission !== undefined) {
        const mission = input.mission ? String(input.mission).trim().slice(0, 500) || null : null;
        params.push(mission);
        sets.push(`mission = $${params.length}`);
    }
    const squad = await queryOne<SquadRecord>(
        `UPDATE squads SET ${sets.join(', ')} WHERE id = $1 AND organization_id = $2 RETURNING ${SQUAD_COLUMNS}`,
        params,
        db,
    );
    if (!squad) throw new TenancyError('Squad não encontrada.', 404);
    return squad;
}

// ---------------------------------------------------------------------------
// Pessoas (Fase 2): cadastro de funcionário por squad, distinto da conta
// ---------------------------------------------------------------------------

export type PersonStatus = 'active' | 'on_leave' | 'terminated';
export type Seniority = 'junior' | 'mid' | 'senior' | 'staff';

export interface PersonRecord {
    id: string;
    organization_id: string;
    squad_id: string;
    user_id: string | null;
    name: string;
    email: string;
    badge_id: string | null;
    job_title: string | null;
    seniority: Seniority | null;
    primary_stack: string | null;
    hire_date: string | null;
    status: PersonStatus;
    created_at: string;
    updated_at: string;
}

const PERSON_COLUMNS =
    'id, organization_id, squad_id, user_id, name, email, badge_id, job_title, seniority, primary_stack, hire_date::text AS hire_date, status, created_at, updated_at';

const SENIORITIES: Seniority[] = ['junior', 'mid', 'senior', 'staff'];
const PERSON_STATUSES: PersonStatus[] = ['active', 'on_leave', 'terminated'];

function normalizeSeniority(value: unknown): Seniority | null {
    if (value === null || value === undefined || value === '') return null;
    const clean = String(value).trim().toLowerCase();
    if ((SENIORITIES as string[]).includes(clean)) return clean as Seniority;
    throw new TenancyError('Senioridade inválida.', 400);
}

function normalizePersonStatus(value: unknown): PersonStatus {
    if (value === null || value === undefined || value === '') return 'active';
    const clean = String(value).trim().toLowerCase();
    if ((PERSON_STATUSES as string[]).includes(clean)) return clean as PersonStatus;
    throw new TenancyError('Status da pessoa inválido.', 400);
}

function cleanOptionalText(value: unknown, maxLength: number): string | null {
    const clean = String(value ?? '').trim().slice(0, maxLength);
    return clean || null;
}

function normalizeHireDate(value: unknown): string | null {
    if (value === null || value === undefined || value === '') return null;
    const clean = String(value).trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
        throw new TenancyError('Data de contratação inválida. Use AAAA-MM-DD.', 400);
    }
    return clean;
}

function translatePersonUniqueViolation(err: unknown): never {
    if ((err as { code?: string }).code === '23505') {
        throw new TenancyError(
            'Já existe uma pessoa com este e-mail, crachá ou conta vinculada nesta organização.',
            409,
        );
    }
    throw err;
}

export interface CreatePersonInput {
    organizationId: string;
    squadId: string;
    actorUserId: string;
    name: string;
    email: string;
    userId?: string | null;
    badgeId?: string | null;
    jobTitle?: string | null;
    seniority?: Seniority | null;
    primaryStack?: string | null;
    hireDate?: string | null;
    status?: PersonStatus;
}

export async function createPerson(
    input: CreatePersonInput,
    db?: string,
): Promise<PersonRecord> {
    const { squad } = await requireSquadAdmin(
        input.actorUserId,
        input.organizationId,
        input.squadId,
        db,
    );
    if (squad.status === 'archived') throw new TenancyError('Squad não encontrada.', 404);
    const cleanName = String(input.name ?? '').trim().slice(0, 120);
    if (!cleanName) throw new TenancyError('Informe o nome da pessoa.', 400);
    const validation = normalizeEmailAddress(String(input.email ?? ''));
    if (!validation.valid) throw new TenancyError(validation.error ?? 'E-mail inválido.', 400);
    const userId = input.userId ? String(input.userId) : null;
    if (userId && !(await getUserById(userId, db))) {
        throw new TenancyError('Conta de usuário não encontrada para vínculo.', 404);
    }
    let person: PersonRecord | undefined;
    try {
        person = await queryOne<PersonRecord>(
            `INSERT INTO persons (id, organization_id, squad_id, user_id, name, email, badge_id, job_title, seniority, primary_stack, hire_date, status)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING ${PERSON_COLUMNS}`,
            [
                `person_${crypto.randomUUID()}`,
                input.organizationId,
                input.squadId,
                userId,
                cleanName,
                validation.normalizedEmail,
                cleanOptionalText(input.badgeId, 60),
                cleanOptionalText(input.jobTitle, 120),
                normalizeSeniority(input.seniority),
                cleanOptionalText(input.primaryStack, 120),
                normalizeHireDate(input.hireDate),
                normalizePersonStatus(input.status),
            ],
            db,
        );
    } catch (err) {
        translatePersonUniqueViolation(err);
    }
    if (!person) throw new TenancyError('Não foi possível cadastrar a pessoa.', 500);
    return person;
}

export async function listPersons(
    organizationId: string,
    squadId: string,
    actorUserId: string,
    db?: string,
): Promise<PersonRecord[]> {
    const context = await resolveOrganizationContext(actorUserId, organizationId, db);
    if (!context) throw new TenancyError('Organização não encontrada.', 404);
    const squad = await getSquad(organizationId, squadId, db);
    if (!squad) throw new TenancyError('Squad não encontrada.', 404);
    return queryAll<PersonRecord>(
        `SELECT ${PERSON_COLUMNS} FROM persons WHERE organization_id = $1 AND squad_id = $2 ORDER BY name ASC`,
        [organizationId, squadId],
        db,
    );
}

export interface UpdatePersonInput extends Omit<CreatePersonInput, 'name' | 'email'> {
    personId: string;
    name?: string;
    email?: string;
}

export async function updatePerson(
    input: UpdatePersonInput,
    db?: string,
): Promise<PersonRecord> {
    const existing = await queryOne<PersonRecord>(
        `SELECT ${PERSON_COLUMNS} FROM persons WHERE id = $1 AND organization_id = $2`,
        [input.personId, input.organizationId],
        db,
    );
    if (!existing) throw new TenancyError('Pessoa não encontrada.', 404);
    await requireSquadAdmin(
        input.actorUserId,
        input.organizationId,
        existing.squad_id,
        db,
    );

    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [input.personId, input.organizationId];
    const push = (column: string, value: unknown) => {
        params.push(value);
        sets.push(`${column} = $${params.length}`);
    };
    if (input.name !== undefined) {
        const cleanName = String(input.name ?? '').trim().slice(0, 120);
        if (!cleanName) throw new TenancyError('Informe o nome da pessoa.', 400);
        push('name', cleanName);
    }
    if (input.email !== undefined) {
        const validation = normalizeEmailAddress(String(input.email ?? ''));
        if (!validation.valid) throw new TenancyError(validation.error ?? 'E-mail inválido.', 400);
        push('email', validation.normalizedEmail);
    }
    if (input.userId !== undefined) {
        const userId = input.userId ? String(input.userId) : null;
        if (userId && !(await getUserById(userId, db))) {
            throw new TenancyError('Conta de usuário não encontrada para vínculo.', 404);
        }
        push('user_id', userId);
    }
    if (input.badgeId !== undefined) push('badge_id', cleanOptionalText(input.badgeId, 60));
    if (input.jobTitle !== undefined) push('job_title', cleanOptionalText(input.jobTitle, 120));
    if (input.seniority !== undefined) push('seniority', normalizeSeniority(input.seniority));
    if (input.primaryStack !== undefined) {
        push('primary_stack', cleanOptionalText(input.primaryStack, 120));
    }
    if (input.hireDate !== undefined) push('hire_date', normalizeHireDate(input.hireDate));
    if (input.status !== undefined) push('status', normalizePersonStatus(input.status));

    let person: PersonRecord | undefined;
    try {
        person = await queryOne<PersonRecord>(
            `UPDATE persons SET ${sets.join(', ')} WHERE id = $1 AND organization_id = $2 RETURNING ${PERSON_COLUMNS}`,
            params,
            db,
        );
    } catch (err) {
        translatePersonUniqueViolation(err);
    }
    if (!person) throw new TenancyError('Pessoa não encontrada.', 404);
    return person;
}

/**
 * Exclui somente a ficha de Pessoa (Fase 3). Conta de login, membership da
 * organização e acessos a squads são preservados — quem tinha acesso volta a
 * aparecer como "sem cadastro de pessoa". Guarda equivalente à edição.
 */
export async function deletePerson(
    input: { organizationId: string; squadId: string; actorUserId: string; personId: string },
    db?: string,
): Promise<void> {
    const existing = await queryOne<PersonRecord>(
        `SELECT ${PERSON_COLUMNS} FROM persons WHERE id = $1 AND organization_id = $2 AND squad_id = $3`,
        [input.personId, input.organizationId, input.squadId],
        db,
    );
    if (!existing) throw new TenancyError('Pessoa não encontrada.', 404);
    await requireSquadAdmin(input.actorUserId, input.organizationId, existing.squad_id, db);
    const deleted = await queryOne<{ id: string }>(
        'DELETE FROM persons WHERE id = $1 AND organization_id = $2 AND squad_id = $3 RETURNING id',
        [input.personId, input.organizationId, input.squadId],
        db,
    );
    if (!deleted) throw new TenancyError('Pessoa não encontrada.', 404);
}

// ---------------------------------------------------------------------------
// Administração de membros da organização (Fase 2) e rename da organização
// ---------------------------------------------------------------------------

export interface OrganizationMemberRecord {
    id: string;
    user_id: string;
    email: string;
    name: string;
    avatar: string;
    role: OrganizationRole;
    joined_at: string;
    // Cargo/senioridade da ficha de Pessoa vinculada à conta, quando houver.
    job_title: string | null;
    seniority: Seniority | null;
}

export async function listOrganizationMembers(
    organizationId: string,
    actorUserId: string,
    db?: string,
): Promise<OrganizationMemberRecord[]> {
    await requireOrganizationAdmin(actorUserId, organizationId, db);
    return queryAll<OrganizationMemberRecord>(
        `SELECT m.id, m.user_id, u.email, u.name, u.avatar, m.role, m.joined_at,
                p.job_title, p.seniority
         FROM organization_memberships m
         JOIN users u ON u.id = m.user_id
         LEFT JOIN persons p ON p.user_id = m.user_id AND p.organization_id = m.organization_id
         WHERE m.organization_id = $1 AND m.left_at IS NULL
         ORDER BY u.name ASC`,
        [organizationId],
        db,
    );
}

async function countOrganizationOwners(
    organizationId: string,
    db?: string,
): Promise<number> {
    const row = await queryOne<{ c: number }>(
        `SELECT count(*)::int AS c FROM organization_memberships
         WHERE organization_id = $1 AND role = 'owner' AND left_at IS NULL`,
        [organizationId],
        db,
    );
    return row?.c ?? 0;
}

export async function changeOrganizationMemberRole(
    input: {
        organizationId: string;
        targetUserId: string;
        role: 'admin' | 'member';
        actorUserId: string;
    },
    db?: string,
): Promise<OrganizationMemberRecord> {
    await requireOrganizationAdmin(input.actorUserId, input.organizationId, db);
    if (input.role !== 'admin' && input.role !== 'member') {
        throw new TenancyError('Papel inválido. Use admin ou member.', 400);
    }
    const membership = await getMembership(input.targetUserId, input.organizationId, db);
    if (!membership) throw new TenancyError('Membro não encontrado.', 404);
    if (membership.role === 'owner') {
        throw new TenancyError('O papel de owner não pode ser alterado por este endpoint.', 400);
    }
    await execute(
        'UPDATE organization_memberships SET role = $1 WHERE organization_id = $2 AND user_id = $3 AND left_at IS NULL',
        [input.role, input.organizationId, input.targetUserId],
        db,
    );
    const updated = await queryOne<OrganizationMemberRecord>(
        `SELECT m.id, m.user_id, u.email, u.name, u.avatar, m.role, m.joined_at
         FROM organization_memberships m
         JOIN users u ON u.id = m.user_id
         WHERE m.organization_id = $1 AND m.user_id = $2 AND m.left_at IS NULL`,
        [input.organizationId, input.targetUserId],
        db,
    );
    if (!updated) throw new TenancyError('Membro não encontrado.', 404);
    return updated;
}

export async function removeOrganizationMember(
    input: { organizationId: string; targetUserId: string; actorUserId: string },
    db?: string,
): Promise<void> {
    await requireOrganizationAdmin(input.actorUserId, input.organizationId, db);
    const membership = await getMembership(input.targetUserId, input.organizationId, db);
    if (!membership) throw new TenancyError('Membro não encontrado.', 404);
    if (
        membership.role === 'owner' &&
        (await countOrganizationOwners(input.organizationId, db)) <= 1
    ) {
        throw new TenancyError('A organização precisa de pelo menos um owner.', 400);
    }
    await withTransaction(async (client) => {
        await client.query(
            'UPDATE organization_memberships SET left_at = now() WHERE organization_id = $1 AND user_id = $2 AND left_at IS NULL',
            [input.organizationId, input.targetUserId],
        );
        await client.query(
            'UPDATE squad_members SET left_at = now() WHERE organization_id = $1 AND user_id = $2 AND left_at IS NULL',
            [input.organizationId, input.targetUserId],
        );
    }, db);
}

export interface SquadMemberAdminRecord extends SquadMemberRecord {
    name: string;
    email: string;
    avatar: string;
    // Cargo/senioridade da ficha de Pessoa vinculada à conta em qualquer squad
    // da organização (a ficha tem uma squad principal; o acesso, não).
    job_title: string | null;
    seniority: Seniority | null;
    primary_stack: string | null;
    // Squad da ficha vinculada (pode ser outra squad — a ficha é única na
    // organização; o acesso à squad listada é independente dela).
    person_squad_id: string | null;
    person_squad_name: string | null;
}

export async function listSquadMembers(
    organizationId: string,
    squadId: string,
    actorUserId: string,
    db?: string,
): Promise<SquadMemberAdminRecord[]> {
    const context = await resolveOrganizationContext(actorUserId, organizationId, db);
    if (!context) throw new TenancyError('Organização não encontrada.', 404);
    const squad = await getSquad(organizationId, squadId, db);
    if (!squad) throw new TenancyError('Squad não encontrada.', 404);
    return queryAll<SquadMemberAdminRecord>(
        `SELECT sm.id, sm.organization_id, sm.squad_id, sm.user_id, sm.squad_role,
                u.name, u.email, u.avatar, p.job_title, p.seniority, p.primary_stack,
                p.squad_id AS person_squad_id, psq.name AS person_squad_name
         FROM squad_members sm
         JOIN users u ON u.id = sm.user_id
         LEFT JOIN persons p ON p.user_id = sm.user_id AND p.organization_id = sm.organization_id
         LEFT JOIN squads psq ON psq.id = p.squad_id
         WHERE sm.organization_id = $1 AND sm.squad_id = $2 AND sm.left_at IS NULL
         ORDER BY u.name ASC`,
        [organizationId, squadId],
        db,
    );
}

export async function renameOrganization(
    input: { organizationId: string; name: string; actorUserId: string },
    db?: string,
): Promise<OrganizationRecord> {
    await requireOrganizationAdmin(input.actorUserId, input.organizationId, db);
    const cleanName = String(input.name ?? '').trim().slice(0, 120);
    if (!cleanName) throw new TenancyError('Informe o nome da organização.', 400);
    const organization = await queryOne<OrganizationRecord>(
        'UPDATE organizations SET name = $1 WHERE id = $2 AND archived_at IS NULL RETURNING id, name, slug, allowed_email_domains',
        [cleanName, input.organizationId],
        db,
    );
    if (!organization) throw new TenancyError('Organização não encontrada.', 404);
    return organization;
}

// ---------------------------------------------------------------------------
// Entrada por domínio declarado (Fase 2)
// ---------------------------------------------------------------------------

/**
 * Concede membership `member` nas organizações ativas que declaram o domínio
 * do e-mail verificado do usuário e vincula como `member` à squad padrão de
 * entrada (AUTO_JOIN_SQUAD_NAME), quando ela existe ativa — o vínculo dá
 * participação em salas da squad, mas a criação de salas segue restrita a
 * líderes com pessoa vinculada (ver canCreateRoomInSquad). Idempotente;
 * quem já é membro (qualquer papel) ou já foi removido (left_at) não é
 * alterado. Retorna os IDs das organizações recém-concedidas.
 */
export async function ensureDomainOrganizationMemberships(
    userId: string,
    db?: string,
): Promise<string[]> {
    const user = await getUserById(userId, db);
    if (!user) return [];
    const domain = normalizeEmailAddress(user.email).domain;
    if (!domain) return [];
    const organizations = await queryAll<{ id: string }>(
        'SELECT id FROM organizations WHERE archived_at IS NULL AND $1 = ANY(allowed_email_domains)',
        [domain],
        db,
    );
    const joined: string[] = [];
    for (const organization of organizations) {
        const inserted = await queryOne<{ id: string }>(
            `INSERT INTO organization_memberships (id, organization_id, user_id, role)
             VALUES ($1, $2, $3, 'member')
             ON CONFLICT (organization_id, user_id) DO NOTHING
             RETURNING id`,
            [`memb_org_${crypto.randomUUID()}`, organization.id, userId],
            db,
        );
        if (inserted) joined.push(organization.id);
    }
    // Auto-vínculo de entrada: member na squad padrão de cada organização do
    // domínio (idempotente; não promove lead existente nem revive quem saiu).
    for (const organization of organizations) {
        const squad = await queryOne<{ id: string }>(
            `SELECT id FROM squads
             WHERE organization_id = $1 AND name = $2 AND status = 'active'
             ORDER BY created_at ASC LIMIT 1`,
            [organization.id, AUTO_JOIN_SQUAD_NAME],
            db,
        );
        if (squad) {
            await execute(
                `INSERT INTO squad_members (id, organization_id, squad_id, user_id, squad_role)
                 VALUES ($1, $2, $3, $4, 'member')
                 ON CONFLICT (squad_id, user_id) DO NOTHING`,
                [`memb_squad_${crypto.randomUUID()}`, organization.id, squad.id, userId],
                db,
            );
        }
    }
    return joined;
}

// ---------------------------------------------------------------------------
// Bootstrap de desenvolvimento (mock)
// ---------------------------------------------------------------------------

const DEV_BOOTSTRAP_SLUG = 'dev-bootstrap';

/**
 * Garante organização + squad padrão reutilizáveis para o usuário do mock de
 * desenvolvimento. Idempotente: chamadas repetidas retornam os mesmos IDs.
 */
export async function ensureDevBootstrap(
    userId: string,
    db?: string,
): Promise<{ organizationId: string; squadId: string }> {
    let organization = await queryOne<OrganizationRecord>(
        'SELECT id, name, slug, allowed_email_domains FROM organizations WHERE slug = $1 AND archived_at IS NULL',
        [DEV_BOOTSTRAP_SLUG],
        db,
    );
    if (!organization) {
        organization = (await queryOne<OrganizationRecord>(
            'INSERT INTO organizations (id, name, slug, allowed_email_domains) VALUES ($1, $2, $3, $4) RETURNING id, name, slug, allowed_email_domains',
            [`org_${crypto.randomUUID()}`, 'Organização de desenvolvimento', DEV_BOOTSTRAP_SLUG, []],
            db,
        ))!;
        await execute(
            'INSERT INTO organization_memberships (id, organization_id, user_id, role) VALUES ($1, $2, $3, $4) ON CONFLICT (organization_id, user_id) DO NOTHING',
            [`memb_org_${crypto.randomUUID()}`, organization!.id, userId, 'owner'],
            db,
        );
    } else {
        await execute(
            'INSERT INTO organization_memberships (id, organization_id, user_id, role) VALUES ($1, $2, $3, $4) ON CONFLICT (organization_id, user_id) DO NOTHING',
            [`memb_org_${crypto.randomUUID()}`, organization.id, userId, 'member'],
            db,
        );
    }

    let squad = await queryOne<SquadRecord>(
        "SELECT id, organization_id, tribe_id, name, mission, status, created_at, updated_at FROM squads WHERE organization_id = $1 AND status = 'active' ORDER BY created_at ASC LIMIT 1",
        [organization!.id],
        db,
    );
    if (!squad) {
        squad = (await queryOne<SquadRecord>(
            'INSERT INTO squads (id, organization_id, name) VALUES ($1, $2, $3) RETURNING id, organization_id, tribe_id, name, mission, status, created_at, updated_at',
            [`squad_${crypto.randomUUID()}`, organization!.id, 'Squad geral'],
            db,
        ))!;
    }

    await execute(
        `INSERT INTO squad_members (id, organization_id, squad_id, user_id, squad_role)
     VALUES ($1, $2, $3, $4, 'lead')
     ON CONFLICT (squad_id, user_id) DO NOTHING`,
        [`memb_squad_${crypto.randomUUID()}`, organization.id, squad!.id, userId],
        db,
    );

    // Dev (mock): ficha de pessoa ativa vinculada ao login, para exercitar
    // localmente a mesma regra de criação de salas da produção
    // (lead + pessoa vinculada).
    const devUser = await getUserById(userId, db);
    if (devUser) {
        await execute(
            `INSERT INTO persons (id, organization_id, squad_id, user_id, name, email, job_title, status)
             VALUES ($1, $2, $3, $4, $5, $6, 'Mock dev', 'active')
             ON CONFLICT (organization_id, email) DO NOTHING`,
            [`person_${crypto.randomUUID()}`, organization.id, squad!.id, userId, devUser.name, devUser.email],
            db,
        );
    }

    return { organizationId: organization!.id, squadId: squad!.id };
}
