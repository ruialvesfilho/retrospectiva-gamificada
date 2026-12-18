/**
 * Rotas de organizações, convites e squads (Fase 1).
 * Convites: ainda sem provedor de e-mail — o token é devolvido uma única
 * vez na resposta de criação (decisão registrada em identityService).
 */
import { Router, type Response } from 'express';
import { type AuthenticatedRequest, requireAuth } from '../auth.ts';
import { requireOrganizationContext } from '../tenancyContext.ts';
import {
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
    listOrganizationMembers,
    listOrganizationsForUser,
    listPersons,
    listSquadMembers,
    listSquads,
    listTribes,
    removeOrganizationMember,
    removeSquadMember,
    renameOrganization,
    renameTribe,
    TenancyError,
    updatePerson,
    updateSquad,
    type OrganizationRole,
    type PersonStatus,
    type Seniority,
    type SquadRole,
} from '../services/identityService.ts';
import {
    createPersonSkill,
    deletePersonSkill,
    listPersonSkills,
    createPersonPoint,
    deletePersonPoint,
    listPersonPoints,
    updatePersonPoint,
    updatePersonSkill,
} from '../services/personDevelopmentService.ts';
import { sendInvitationEmail } from '../services/mailService.ts';
import { getOrganizationIntelligence, getSquadIntelligence } from '../services/intelligenceService.ts';

export const organizationRouter = Router();

function handleError(res: Response, err: unknown, fallback: string): void {
    if (err instanceof TenancyError) {
        res.status(err.status).json({ error: err.message });
        return;
    }
    console.error('Erro em /api/organizations:', err);
    res.status(500).json({ error: fallback });
}

function asOrganizationRole(value: unknown): OrganizationRole | undefined {
    return value === 'owner' || value === 'admin' || value === 'member' ? value : undefined;
}

function asSquadRole(value: unknown): SquadRole | undefined {
    return value === 'lead' || value === 'member' ? value : undefined;
}

organizationRouter.post('/', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
        const { name, allowedEmailDomains } = (req.body ?? {}) as {
            name?: string;
            allowedEmailDomains?: string[];
        };
        const organization = await createOrganizationWithOwner({
            name: String(name ?? ''),
            creatorUserId: req.userId!,
            allowedEmailDomains: Array.isArray(allowedEmailDomains)
                ? allowedEmailDomains.map((d) => String(d))
                : undefined,
        });
        res.status(201).json({ organization, role: 'owner' });
    } catch (err) {
        handleError(res, err, 'Não foi possível criar a organização.');
    }
});

organizationRouter.get('/', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
        const organizations = await listOrganizationsForUser(req.userId!);
        res.json({ organizations });
    } catch (err) {
        handleError(res, err, 'Não foi possível listar as organizações.');
    }
});

organizationRouter.post('/invitations/accept', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
        const { token } = (req.body ?? {}) as { token?: string };
        const result = await acceptInvitation({
            token: String(token ?? ''),
            userId: req.userId!,
            userEmail: req.user!.email,
        });
        res.json(result);
    } catch (err) {
        handleError(res, err, 'Não foi possível aceitar o convite.');
    }
});

organizationRouter.post(
    '/:organizationId/invitations',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const { email, organizationRole, squadId, squadRole } = (req.body ?? {}) as {
                email?: string;
                organizationRole?: unknown;
                squadId?: string | null;
                squadRole?: unknown;
            };
            const { invitation, token } = await createInvitation({
                organizationId: req.organizationId!,
                email: String(email ?? ''),
                organizationRole: asOrganizationRole(organizationRole),
                squadId: squadId ?? null,
                squadRole: asSquadRole(squadRole),
                createdByUserId: req.userId!,
            });
            // E-mail é best-effort: falha ou ausência de configuração mantém
            // o link manual válido (o token continua na resposta para a UI).
            const mail = await sendInvitationEmail({ to: invitation.email, token });
            res.status(201).json({ invitation, token, emailDelivered: mail.delivered });
        } catch (err) {
            handleError(res, err, 'Não foi possível criar o convite.');
        }
    },
);

organizationRouter.post(
    '/:organizationId/squads',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const { name, tribeId, mission } = (req.body ?? {}) as {
                name?: string;
                tribeId?: string | null;
                mission?: string | null;
            };
            const squad = await createSquad({
                organizationId: req.organizationId!,
                name: String(name ?? ''),
                actorUserId: req.userId!,
                tribeId: tribeId ?? null,
                mission: mission ?? null,
            });
            res.status(201).json({ squad });
        } catch (err) {
            handleError(res, err, 'Não foi possível criar a squad.');
        }
    },
);

organizationRouter.get(
    '/:organizationId/squads',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const squads = await listSquads(req.organizationId!, req.userId!, {
                includeArchived: req.query.includeArchived === 'true',
            });
            res.json({ squads });
        } catch (err) {
            handleError(res, err, 'Não foi possível listar as squads.');
        }
    },
);

organizationRouter.patch(
    '/:organizationId/squads/:squadId',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const { name, tribeId, mission } = (req.body ?? {}) as {
                name?: string;
                tribeId?: string | null;
                mission?: string | null;
            };
            const squad = await updateSquad({
                organizationId: req.organizationId!,
                squadId: String(req.params.squadId),
                actorUserId: req.userId!,
                name,
                tribeId,
                mission,
            });
            res.json({ squad });
        } catch (err) {
            handleError(res, err, 'Não foi possível renomear a squad.');
        }
    },
);

organizationRouter.post(
    '/:organizationId/squads/:squadId/archive',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const squad = await archiveSquad({
                organizationId: req.organizationId!,
                squadId: String(req.params.squadId),
                actorUserId: req.userId!,
            });
            res.json({ squad });
        } catch (err) {
            handleError(res, err, 'Não foi possível arquivar a squad.');
        }
    },
);

organizationRouter.post(
    '/:organizationId/squads/:squadId/members',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const { email, userId: targetUserId, squadRole } = (req.body ?? {}) as {
                email?: string;
                userId?: string;
                squadRole?: unknown;
            };
            const member = await addSquadMember({
                organizationId: req.organizationId!,
                squadId: String(req.params.squadId),
                actorUserId: req.userId!,
                targetUserId: targetUserId ? String(targetUserId) : undefined,
                targetEmail: email ? String(email) : undefined,
                squadRole: asSquadRole(squadRole),
            });
            res.status(201).json({ member });
        } catch (err) {
            handleError(res, err, 'Não foi possível adicionar o membro.');
        }
    },
);

organizationRouter.delete(
    '/:organizationId/squads/:squadId/members/:targetUserId',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            await removeSquadMember({
                organizationId: req.organizationId!,
                squadId: String(req.params.squadId),
                actorUserId: req.userId!,
                targetUserId: String(req.params.targetUserId),
            });
            res.status(204).end();
        } catch (err) {
            handleError(res, err, 'Não foi possível remover o membro.');
        }
    },
);

// ---------------------------------------------------------------------------
// Fase 2: tribos, pessoas, membros da organização e rename da organização
// ---------------------------------------------------------------------------

organizationRouter.patch(
    '/:organizationId',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const { name } = (req.body ?? {}) as { name?: string };
            const organization = await renameOrganization({
                organizationId: req.organizationId!,
                name: String(name ?? ''),
                actorUserId: req.userId!,
            });
            res.json({ organization });
        } catch (err) {
            handleError(res, err, 'Não foi possível renomear a organização.');
        }
    },
);

organizationRouter.post(
    '/:organizationId/tribes',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const { name } = (req.body ?? {}) as { name?: string };
            const tribe = await createTribe({
                organizationId: req.organizationId!,
                name: String(name ?? ''),
                actorUserId: req.userId!,
            });
            res.status(201).json({ tribe });
        } catch (err) {
            handleError(res, err, 'Não foi possível criar a tribo.');
        }
    },
);

organizationRouter.get(
    '/:organizationId/tribes',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const tribes = await listTribes(req.organizationId!, req.userId!, {
                includeArchived: req.query.includeArchived === 'true',
            });
            res.json({ tribes });
        } catch (err) {
            handleError(res, err, 'Não foi possível listar as tribos.');
        }
    },
);

organizationRouter.patch(
    '/:organizationId/tribes/:tribeId',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const { name } = (req.body ?? {}) as { name?: string };
            const tribe = await renameTribe({
                organizationId: req.organizationId!,
                tribeId: String(req.params.tribeId),
                name: String(name ?? ''),
                actorUserId: req.userId!,
            });
            res.json({ tribe });
        } catch (err) {
            handleError(res, err, 'Não foi possível renomear a tribo.');
        }
    },
);

organizationRouter.post(
    '/:organizationId/tribes/:tribeId/archive',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const tribe = await archiveTribe({
                organizationId: req.organizationId!,
                tribeId: String(req.params.tribeId),
                actorUserId: req.userId!,
            });
            res.json({ tribe });
        } catch (err) {
            handleError(res, err, 'Não foi possível arquivar a tribo.');
        }
    },
);

organizationRouter.get(
    '/:organizationId/members',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const members = await listOrganizationMembers(req.organizationId!, req.userId!);
            res.json({ members });
        } catch (err) {
            handleError(res, err, 'Não foi possível listar os membros.');
        }
    },
);

organizationRouter.patch(
    '/:organizationId/members/:targetUserId',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const { role } = (req.body ?? {}) as { role?: string };
            const member = await changeOrganizationMemberRole({
                organizationId: req.organizationId!,
                targetUserId: String(req.params.targetUserId),
                role: role === 'admin' ? 'admin' : 'member',
                actorUserId: req.userId!,
            });
            res.json({ member });
        } catch (err) {
            handleError(res, err, 'Não foi possível alterar o papel do membro.');
        }
    },
);

organizationRouter.delete(
    '/:organizationId/members/:targetUserId',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            await removeOrganizationMember({
                organizationId: req.organizationId!,
                targetUserId: String(req.params.targetUserId),
                actorUserId: req.userId!,
            });
            res.status(204).end();
        } catch (err) {
            handleError(res, err, 'Não foi possível remover o membro.');
        }
    },
);

organizationRouter.get(
    '/:organizationId/squads/:squadId/members',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const members = await listSquadMembers(
                req.organizationId!,
                String(req.params.squadId),
                req.userId!,
            );
            res.json({ members });
        } catch (err) {
            handleError(res, err, 'Não foi possível listar os membros da squad.');
        }
    },
);

interface PersonBody {
    name?: string;
    email?: string;
    userId?: string | null;
    badgeId?: string | null;
    jobTitle?: string | null;
    seniority?: Seniority | null;
    primaryStack?: string | null;
    hireDate?: string | null;
    status?: PersonStatus;
}

organizationRouter.post(
    '/:organizationId/squads/:squadId/persons',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const body = (req.body ?? {}) as PersonBody;
            const person = await createPerson({
                organizationId: req.organizationId!,
                squadId: String(req.params.squadId),
                actorUserId: req.userId!,
                name: String(body.name ?? ''),
                email: String(body.email ?? ''),
                userId: body.userId ?? null,
                badgeId: body.badgeId ?? null,
                jobTitle: body.jobTitle ?? null,
                seniority: body.seniority ?? null,
                primaryStack: body.primaryStack ?? null,
                hireDate: body.hireDate ?? null,
                status: body.status,
            });
            res.status(201).json({ person });
        } catch (err) {
            handleError(res, err, 'Não foi possível cadastrar a pessoa.');
        }
    },
);

organizationRouter.get(
    '/:organizationId/squads/:squadId/persons',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const persons = await listPersons(
                req.organizationId!,
                String(req.params.squadId),
                req.userId!,
            );
            res.json({ persons });
        } catch (err) {
            handleError(res, err, 'Não foi possível listar as pessoas da squad.');
        }
    },
);

organizationRouter.patch(
    '/:organizationId/squads/:squadId/persons/:personId',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const body = (req.body ?? {}) as PersonBody;
            const person = await updatePerson({
                organizationId: req.organizationId!,
                squadId: String(req.params.squadId),
                actorUserId: req.userId!,
                personId: String(req.params.personId),
                name: body.name,
                email: body.email,
                userId: body.userId,
                badgeId: body.badgeId,
                jobTitle: body.jobTitle,
                seniority: body.seniority,
                primaryStack: body.primaryStack,
                hireDate: body.hireDate,
                status: body.status,
            });
            res.json({ person });
        } catch (err) {
            handleError(res, err, 'Não foi possível atualizar a pessoa.');
        }
    },
);

organizationRouter.delete(
    '/:organizationId/squads/:squadId/persons/:personId',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            await deletePerson({
                organizationId: req.organizationId!,
                squadId: String(req.params.squadId),
                actorUserId: req.userId!,
                personId: String(req.params.personId),
            });
            res.status(204).end();
        } catch (err) {
            handleError(res, err, 'Não foi possível excluir a pessoa.');
        }
    },
);

interface SkillBody {
    name?: string;
    level?: number;
    kind?: string;
}

function skillKindFromQuery(value: unknown): 'hard' | 'soft' {
    return (typeof value === 'string' && value ? value : 'hard') as 'hard' | 'soft';
}

interface PointBody {
    title?: string;
    kind?: string;
}

function pointKindFromValue(value: unknown): 'strength' | 'attention' {
    return (typeof value === 'string' && value ? value : 'strength') as 'strength' | 'attention';
}

organizationRouter.get(
    '/:organizationId/persons/:personId/skills',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const skills = await listPersonSkills(
                req.organizationId!,
                String(req.params.personId),
                req.userId!,
                skillKindFromQuery(req.query.kind),
            );
            res.json({ skills });
        } catch (err) {
            handleError(res, err, 'Não foi possível listar as competências da pessoa.');
        }
    },
);

organizationRouter.post(
    '/:organizationId/persons/:personId/skills',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const body = (req.body ?? {}) as SkillBody;
            const skill = await createPersonSkill({
                organizationId: req.organizationId!,
                personId: String(req.params.personId),
                actorUserId: req.userId!,
                kind: skillKindFromQuery(body.kind),
                name: String(body.name ?? ''),
                level: Number(body.level),
            });
            res.status(201).json({ skill });
        } catch (err) {
            handleError(res, err, 'Não foi possível cadastrar a competência.');
        }
    },
);

organizationRouter.patch(
    '/:organizationId/persons/:personId/skills/:skillId',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const body = (req.body ?? {}) as SkillBody;
            const skill = await updatePersonSkill({
                organizationId: req.organizationId!,
                personId: String(req.params.personId),
                skillId: String(req.params.skillId),
                actorUserId: req.userId!,
                kind: skillKindFromQuery(body.kind),
                name: body.name,
                level: body.level !== undefined ? Number(body.level) : undefined,
            });
            res.json({ skill });
        } catch (err) {
            handleError(res, err, 'Não foi possível atualizar a competência.');
        }
    },
);

organizationRouter.delete(
    '/:organizationId/persons/:personId/skills/:skillId',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            await deletePersonSkill(
                req.organizationId!,
                String(req.params.personId),
                String(req.params.skillId),
                req.userId!,
                skillKindFromQuery(req.query.kind),
            );
            res.status(204).end();
        } catch (err) {
            handleError(res, err, 'Não foi possível remover a competência.');
        }
    },
);

organizationRouter.get(
    '/:organizationId/persons/:personId/points',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const kind = typeof req.query.kind === 'string' && req.query.kind
                ? (req.query.kind as 'strength' | 'attention')
                : undefined;
            const points = await listPersonPoints(
                req.organizationId!,
                String(req.params.personId),
                req.userId!,
                kind,
            );
            res.json({ points });
        } catch (err) {
            handleError(res, err, 'Não foi possível listar os pontos da pessoa.');
        }
    },
);

organizationRouter.post(
    '/:organizationId/persons/:personId/points',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const body = (req.body ?? {}) as PointBody;
            const point = await createPersonPoint({
                organizationId: req.organizationId!,
                personId: String(req.params.personId),
                actorUserId: req.userId!,
                kind: pointKindFromValue(body.kind),
                title: String(body.title ?? ''),
            });
            res.status(201).json({ point });
        } catch (err) {
            handleError(res, err, 'Não foi possível cadastrar o ponto.');
        }
    },
);

organizationRouter.patch(
    '/:organizationId/persons/:personId/points/:pointId',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const body = (req.body ?? {}) as PointBody;
            const point = await updatePersonPoint({
                organizationId: req.organizationId!,
                personId: String(req.params.personId),
                pointId: String(req.params.pointId),
                actorUserId: req.userId!,
                kind: body.kind !== undefined ? pointKindFromValue(body.kind) : undefined,
                title: body.title,
            });
            res.json({ point });
        } catch (err) {
            handleError(res, err, 'Não foi possível atualizar o ponto.');
        }
    },
);

organizationRouter.delete(
    '/:organizationId/persons/:personId/points/:pointId',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            await deletePersonPoint(
                req.organizationId!,
                String(req.params.personId),
                String(req.params.pointId),
                req.userId!,
            );
            res.status(204).end();
        } catch (err) {
            handleError(res, err, 'Não foi possível remover o ponto.');
        }
    },
);

organizationRouter.get(
    '/:organizationId/intelligence',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const intelligence = await getOrganizationIntelligence({
                organizationId: req.organizationId!,
                actorUserId: req.userId!,
                from: typeof req.query.from === 'string' ? req.query.from : undefined,
                to: typeof req.query.to === 'string' ? req.query.to : undefined,
            });
            res.json({ intelligence });
        } catch (err) {
            handleError(res, err, 'Não foi possível carregar os indicadores da organização.');
        }
    },
);

organizationRouter.get(
    '/:organizationId/squads/:squadId/intelligence',
    requireAuth,
    requireOrganizationContext,
    async (req: AuthenticatedRequest, res) => {
        try {
            const intelligence = await getSquadIntelligence({
                organizationId: req.organizationId!,
                squadId: String(req.params.squadId),
                actorUserId: req.userId!,
                from: typeof req.query.from === 'string' ? req.query.from : undefined,
                to: typeof req.query.to === 'string' ? req.query.to : undefined,
            });
            res.json({ intelligence });
        } catch (err) {
            handleError(res, err, 'Não foi possível carregar os indicadores da squad.');
        }
    },
);
