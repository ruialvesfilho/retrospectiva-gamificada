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

export interface SquadRecord {
    id: string;
    organization_id: string;
    name: string;
    created_at: string;
    archived_at: string | null;
}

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
        if (!squad || squad.archived_at) {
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
        'SELECT id, organization_id, name, created_at, archived_at FROM squads WHERE id = $1 AND organization_id = $2',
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

async function requireOrganizationAdmin(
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

async function requireSquadAdmin(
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

export async function createSquad(
    input: { organizationId: string; name: string; actorUserId: string },
    db?: string,
): Promise<SquadRecord> {
    await requireOrganizationAdmin(input.actorUserId, input.organizationId, db);
    const cleanName = String(input.name ?? '').trim().slice(0, 120);
    if (!cleanName) throw new TenancyError('Informe o nome da squad.', 400);
    const squad = await queryOne<SquadRecord>(
        'INSERT INTO squads (id, organization_id, name) VALUES ($1, $2, $3) RETURNING id, organization_id, name, created_at, archived_at',
        [`squad_${crypto.randomUUID()}`, input.organizationId, cleanName],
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
    return queryAll<SquadRecord>(
        `SELECT id, organization_id, name, created_at, archived_at FROM squads
     WHERE organization_id = $1 ${options.includeArchived ? '' : 'AND archived_at IS NULL'}
     ORDER BY created_at ASC`,
        [organizationId],
        db,
    );
}

export async function renameSquad(
    input: { organizationId: string; squadId: string; name: string; actorUserId: string },
    db?: string,
): Promise<SquadRecord> {
    await requireSquadAdmin(input.actorUserId, input.organizationId, input.squadId, db);
    const cleanName = String(input.name ?? '').trim().slice(0, 120);
    if (!cleanName) throw new TenancyError('Informe o nome da squad.', 400);
    const squad = await queryOne<SquadRecord>(
        'UPDATE squads SET name = $1 WHERE id = $2 AND organization_id = $3 RETURNING id, organization_id, name, created_at, archived_at',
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
        'UPDATE squads SET archived_at = now() WHERE id = $1 AND organization_id = $2 RETURNING id, organization_id, name, created_at, archived_at',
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
        'SELECT id, organization_id, name, created_at, archived_at FROM squads WHERE organization_id = $1 AND archived_at IS NULL ORDER BY created_at ASC LIMIT 1',
        [organization!.id],
        db,
    );
    if (!squad) {
        squad = (await queryOne<SquadRecord>(
            'INSERT INTO squads (id, organization_id, name) VALUES ($1, $2, $3) RETURNING id, organization_id, name, created_at, archived_at',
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

    return { organizationId: organization!.id, squadId: squad!.id };
}
