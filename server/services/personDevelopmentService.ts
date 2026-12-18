/**
 * Desenvolvimento individual da Pessoa (perfil) — Fase 1: Hard Skills.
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
