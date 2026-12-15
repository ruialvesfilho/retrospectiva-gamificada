/**
 * Contexto de organização por request (Fase 1, platform-tenancy).
 *
 * Resolve a organização ativa pelo header `x-organization-id` (ou pelo
 * parâmetro `:organizationId` nas rotas administrativas) e valida o
 * membership do usuário autenticado. Sem membership — ou organização
 * inexistente — a resposta é um 403 genérico, sem confirmar existência.
 */
import type { NextFunction, Response } from 'express';
import type { AuthenticatedRequest } from './auth.ts';
import { resolveOrganizationContext } from './services/identityService.ts';

export async function requireOrganizationContext(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
): Promise<void> {
    if (!req.userId) {
        res.status(401).json({ error: 'Sessão sem usuário vinculado.' });
        return;
    }

    const fromParam = req.params?.organizationId;
    const fromHeader = req.headers['x-organization-id'];
    const organizationId =
        (typeof fromParam === 'string' && fromParam) ||
        (Array.isArray(fromHeader) ? fromHeader[0] : fromHeader) ||
        undefined;

    try {
        const context = await resolveOrganizationContext(req.userId, organizationId);
        if (!context) {
            res.status(403).json({ error: 'Organização não encontrada.' });
            return;
        }
        req.organizationId = context.organization.id;
        req.organizationRole = context.role;
        next();
    } catch {
        res.status(500).json({ error: 'Não foi possível validar a organização.' });
    }
}
