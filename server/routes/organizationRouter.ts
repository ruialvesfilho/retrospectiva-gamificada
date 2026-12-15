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
    createInvitation,
    createOrganizationWithOwner,
    createSquad,
    listOrganizationsForUser,
    listSquads,
    removeSquadMember,
    renameSquad,
    TenancyError,
    type OrganizationRole,
    type SquadRole,
} from '../services/identityService.ts';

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
            res.status(201).json({ invitation, token });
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
            const { name } = (req.body ?? {}) as { name?: string };
            const squad = await createSquad({
                organizationId: req.organizationId!,
                name: String(name ?? ''),
                actorUserId: req.userId!,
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
            const { name } = (req.body ?? {}) as { name?: string };
            const squad = await renameSquad({
                organizationId: req.organizationId!,
                squadId: String(req.params.squadId),
                name: String(name ?? ''),
                actorUserId: req.userId!,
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
