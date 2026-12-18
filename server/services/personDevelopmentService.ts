/**
 * Desenvolvimento individual da Pessoa (perfil) — Skills (Fases 1-2) e Pontos +/− (Fase 3).
 *
 * O perfil pertence à ficha de Pessoa e só pode ser lido/gerido pelo líder
 * da squad da ficha ou por owner/admin da organização. A autorização é
 * verificada no servidor em todas as operações, a partir da squad atual
 * da ficha (`persons.squad_id`): mover a ficha transfere quem pode geri-la.
 */
import crypto from 'node:crypto';
import { queryAll, queryOne } from '../db/pool.ts';
import {
    requireSquadAdmin,
    TenancyError,
    type PersonRecord,
} from './identityService.ts';

export type PersonSkillKind = 'hard' | 'soft';
export type PersonSkillLevel = 1 | 2 | 3;

export interface PersonSkillRecord {
    id: string;
    organization_id: string;
    person_id: string;
    kind: PersonSkillKind;
    name: string;
    level: PersonSkillLevel;
    created_at: string;
    updated_at: string;
}

const PERSON_COLUMNS =
    'id, organization_id, squad_id, user_id, name, email, badge_id, job_title, seniority, primary_stack, hire_date::text AS hire_date, status, created_at, updated_at';
const SKILL_COLUMNS = 'id, organization_id, person_id, kind, name, level, created_at, updated_at';

function normalizeKind(value: unknown): PersonSkillKind {
    const clean = String(value ?? 'hard').trim().toLowerCase();
    if (clean === 'hard' || clean === 'soft') return clean;
    throw new TenancyError('Tipo de competência inválido.', 400);
}

function normalizeLevel(value: unknown): PersonSkillLevel {
    const num = typeof value === 'number' ? value : Number(value);
    if (num === 1 || num === 2 || num === 3) return num;
    throw new TenancyError('Nível inválido: informe 1 (Básico), 2 (Intermediário) ou 3 (Avançado).', 400);
}

function normalizeSkillName(value: unknown): string {
    const clean = String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);
    if (!clean) throw new TenancyError('Informe o nome da competência.', 400);
    return clean;
}

function translateSkillUniqueViolation(err: unknown): never {
    const code = (err as { code?: string } | null)?.code;
    if (code === '23505') {
        throw new TenancyError('Você já cadastrou uma competência com esse nome para esta pessoa.', 409);
    }
    throw err;
}

/**
 * Resolve a ficha na organização e exige permissão de gestão do perfil:
 * owner/admin da organização ou líder ativo da squad da ficha.
 * Ficha inexistente (ou de outra organização) responde 404, sem vazar
 * existência entre tenants.
 */
export async function assertCanManagePerson(
    organizationId: string,
    personId: string,
    actorUserId: string,
    db?: string,
): Promise<PersonRecord> {
    const person = await queryOne<PersonRecord>(
        `SELECT ${PERSON_COLUMNS} FROM persons WHERE id = $1 AND organization_id = $2`,
        [personId, organizationId],
        db,
    );
    if (!person) throw new TenancyError('Pessoa não encontrada.', 404);
    await requireSquadAdmin(actorUserId, organizationId, person.squad_id, db);
    return person;
}

export async function listPersonSkills(
    organizationId: string,
    personId: string,
    actorUserId: string,
    kind: PersonSkillKind = 'hard',
    db?: string,
): Promise<PersonSkillRecord[]> {
    await assertCanManagePerson(organizationId, personId, actorUserId, db);
    return queryAll<PersonSkillRecord>(
        `SELECT ${SKILL_COLUMNS} FROM person_skills
         WHERE organization_id = $1 AND person_id = $2 AND kind = $3
         ORDER BY lower(name) ASC`,
        [organizationId, personId, normalizeKind(kind)],
        db,
    );
}

export interface CreatePersonSkillInput {
    organizationId: string;
    personId: string;
    actorUserId: string;
    kind?: PersonSkillKind;
    name: string;
    level: number;
}

export async function createPersonSkill(
    input: CreatePersonSkillInput,
    db?: string,
): Promise<PersonSkillRecord> {
    await assertCanManagePerson(input.organizationId, input.personId, input.actorUserId, db);
    let skill: PersonSkillRecord | undefined;
    try {
        skill = await queryOne<PersonSkillRecord>(
            `INSERT INTO person_skills (id, organization_id, person_id, kind, name, level)
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${SKILL_COLUMNS}`,
            [
                `skill_${crypto.randomUUID()}`,
                input.organizationId,
                input.personId,
                normalizeKind(input.kind),
                normalizeSkillName(input.name),
                normalizeLevel(input.level),
            ],
            db,
        );
    } catch (err) {
        translateSkillUniqueViolation(err);
    }
    if (!skill) throw new TenancyError('Não foi possível cadastrar a competência.', 500);
    return skill;
}

export interface UpdatePersonSkillInput {
    organizationId: string;
    personId: string;
    skillId: string;
    actorUserId: string;
    kind?: PersonSkillKind;
    name?: string;
    level?: number;
}

export async function updatePersonSkill(
    input: UpdatePersonSkillInput,
    db?: string,
): Promise<PersonSkillRecord> {
    await assertCanManagePerson(input.organizationId, input.personId, input.actorUserId, db);
    const kind = normalizeKind(input.kind);
    const existing = await queryOne<PersonSkillRecord>(
        `SELECT ${SKILL_COLUMNS} FROM person_skills
         WHERE id = $1 AND organization_id = $2 AND person_id = $3 AND kind = $4`,
        [input.skillId, input.organizationId, input.personId, kind],
        db,
    );
    if (!existing) throw new TenancyError('Competência não encontrada.', 404);

    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [input.skillId, input.organizationId, input.personId, kind];
    const push = (column: string, value: unknown) => {
        params.push(value);
        sets.push(`${column} = $${params.length}`);
    };
    if (input.name !== undefined) push('name', normalizeSkillName(input.name));
    if (input.level !== undefined) push('level', normalizeLevel(input.level));

    let skill: PersonSkillRecord | undefined;
    try {
        skill = await queryOne<PersonSkillRecord>(
            `UPDATE person_skills SET ${sets.join(', ')}
             WHERE id = $1 AND organization_id = $2 AND person_id = $3 AND kind = $4
             RETURNING ${SKILL_COLUMNS}`,
            params,
            db,
        );
    } catch (err) {
        translateSkillUniqueViolation(err);
    }
    if (!skill) throw new TenancyError('Competência não encontrada.', 404);
    return skill;
}

export async function deletePersonSkill(
    organizationId: string,
    personId: string,
    skillId: string,
    actorUserId: string,
    kind: PersonSkillKind = 'hard',
    db?: string,
): Promise<void> {
    await assertCanManagePerson(organizationId, personId, actorUserId, db);
    const deleted = await queryOne<{ id: string }>(
        `DELETE FROM person_skills
         WHERE id = $1 AND organization_id = $2 AND person_id = $3 AND kind = $4
         RETURNING id`,
        [skillId, organizationId, personId, normalizeKind(kind)],
        db,
    );
    if (!deleted) throw new TenancyError('Competência não encontrada.', 404);
}

// --- Pontos +/− (Fase 3): pontos fortes e áreas de atenção ---------------------

export type PersonPointKind = 'strength' | 'attention';

export interface PersonPointRecord {
    id: string;
    organization_id: string;
    person_id: string;
    kind: PersonPointKind;
    title: string;
    created_at: string;
    updated_at: string;
}

const POINT_COLUMNS = 'id, organization_id, person_id, kind, title, created_at, updated_at';

function normalizePointKind(value: unknown): PersonPointKind {
    const clean = String(value ?? 'strength').trim().toLowerCase();
    if (clean === 'strength' || clean === 'attention') return clean;
    throw new TenancyError('Tipo de ponto inválido: informe strength (ponto forte) ou attention (área de atenção).', 400);
}

function normalizePointTitle(value: unknown): string {
    const clean = String(value ?? '').trim().replace(/\s+/g, ' ').slice(0, 80);
    if (!clean) throw new TenancyError('Informe o título do ponto.', 400);
    return clean;
}

function translatePointUniqueViolation(err: unknown): never {
    const code = (err as { code?: string } | null)?.code;
    if (code === '23505') {
        throw new TenancyError('Você já cadastrou um ponto com esse nome para esta pessoa neste tipo.', 409);
    }
    throw err;
}

export async function listPersonPoints(
    organizationId: string,
    personId: string,
    actorUserId: string,
    kind?: PersonPointKind,
    db?: string,
): Promise<PersonPointRecord[]> {
    await assertCanManagePerson(organizationId, personId, actorUserId, db);
    if (kind !== undefined && kind !== null && String(kind).trim() !== '') {
        return queryAll<PersonPointRecord>(
            `SELECT ${POINT_COLUMNS} FROM person_points
             WHERE organization_id = $1 AND person_id = $2 AND kind = $3
             ORDER BY lower(title) ASC`,
            [organizationId, personId, normalizePointKind(kind)],
            db,
        );
    }
    return queryAll<PersonPointRecord>(
        `SELECT ${POINT_COLUMNS} FROM person_points
         WHERE organization_id = $1 AND person_id = $2
         ORDER BY kind ASC, lower(title) ASC`,
        [organizationId, personId],
        db,
    );
}

export interface CreatePersonPointInput {
    organizationId: string;
    personId: string;
    actorUserId: string;
    kind?: PersonPointKind;
    title: string;
}

export async function createPersonPoint(
    input: CreatePersonPointInput,
    db?: string,
): Promise<PersonPointRecord> {
    await assertCanManagePerson(input.organizationId, input.personId, input.actorUserId, db);
    let point: PersonPointRecord | undefined;
    try {
        point = await queryOne<PersonPointRecord>(
            `INSERT INTO person_points (id, organization_id, person_id, kind, title)
             VALUES ($1, $2, $3, $4, $5) RETURNING ${POINT_COLUMNS}`,
            [
                `point_${crypto.randomUUID()}`,
                input.organizationId,
                input.personId,
                normalizePointKind(input.kind),
                normalizePointTitle(input.title),
            ],
            db,
        );
    } catch (err) {
        translatePointUniqueViolation(err);
    }
    if (!point) throw new TenancyError('Não foi possível cadastrar o ponto.', 500);
    return point;
}

export interface UpdatePersonPointInput {
    organizationId: string;
    personId: string;
    pointId: string;
    actorUserId: string;
    kind?: PersonPointKind;
    title?: string;
}

export async function updatePersonPoint(
    input: UpdatePersonPointInput,
    db?: string,
): Promise<PersonPointRecord> {
    await assertCanManagePerson(input.organizationId, input.personId, input.actorUserId, db);
    const existing = await queryOne<PersonPointRecord>(
        `SELECT ${POINT_COLUMNS} FROM person_points
         WHERE id = $1 AND organization_id = $2 AND person_id = $3`,
        [input.pointId, input.organizationId, input.personId],
        db,
    );
    if (!existing) throw new TenancyError('Ponto não encontrado.', 404);

    const sets: string[] = ['updated_at = now()'];
    const params: unknown[] = [input.pointId, input.organizationId, input.personId];
    const push = (column: string, value: unknown) => {
        params.push(value);
        sets.push(`${column} = $${params.length}`);
    };
    if (input.title !== undefined) push('title', normalizePointTitle(input.title));
    if (input.kind !== undefined) push('kind', normalizePointKind(input.kind));

    let point: PersonPointRecord | undefined;
    try {
        point = await queryOne<PersonPointRecord>(
            `UPDATE person_points SET ${sets.join(', ')}
             WHERE id = $1 AND organization_id = $2 AND person_id = $3
             RETURNING ${POINT_COLUMNS}`,
            params,
            db,
        );
    } catch (err) {
        translatePointUniqueViolation(err);
    }
    if (!point) throw new TenancyError('Ponto não encontrado.', 404);
    return point;
}

export async function deletePersonPoint(
    organizationId: string,
    personId: string,
    pointId: string,
    actorUserId: string,
    db?: string,
): Promise<void> {
    await assertCanManagePerson(organizationId, personId, actorUserId, db);
    const deleted = await queryOne<{ id: string }>(
        `DELETE FROM person_points
         WHERE id = $1 AND organization_id = $2 AND person_id = $3
         RETURNING id`,
        [pointId, organizationId, personId],
        db,
    );
    if (!deleted) throw new TenancyError('Ponto não encontrado.', 404);
}
