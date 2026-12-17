import assert from 'node:assert/strict';
import test from 'node:test';
import { RETRO_THEMES, STAGES } from './retroThemes.ts';
import type { ThemeId } from './retroTypes.ts';
import { computeThemeHookMetrics, getThemeStageDefinition } from './retroLogic.ts';

const THEME_IDS: ThemeId[] = [
    'deploy',
    'rpg',
    'f1',
    'classic',
    'cidade_livre',
    'reino_cogumelo',
];

test('every ThemeId has exactly one configuration and vice versa', () => {
    const keys = Object.keys(RETRO_THEMES) as ThemeId[];
    assert.deepEqual(keys.sort(), [...THEME_IDS].sort());
    for (const id of THEME_IDS) {
        assert.ok(RETRO_THEMES[id], `missing config for ${id}`);
        assert.equal(RETRO_THEMES[id].id, id, `config id mismatch for ${id}`);
    }
});

test('every theme declares a banner, alt text and 2-4 columns with unique ids', () => {
    for (const id of THEME_IDS) {
        const theme = RETRO_THEMES[id];
        assert.ok(theme.bannerImage.trim().length > 0, `${id} bannerImage empty`);
        assert.ok(theme.bannerAlt.trim().length > 0, `${id} bannerAlt empty`);
        assert.ok(
            theme.columns.length >= 2 && theme.columns.length <= 4,
            `${id} has ${theme.columns.length} columns, expected 2 to 4`,
        );
        const ids = theme.columns.map((c) => c.id);
        assert.equal(new Set(ids).size, ids.length, `${id} has duplicate column ids`);
        for (const col of theme.columns) {
            assert.ok(col.id.trim().length > 0, `${id} has a column with empty id`);
            assert.ok(col.title.trim().length > 0, `${id}/${col.id} empty title`);
        }
    }
});

test('classic theme has exactly three columns and no action_plan column', () => {
    const classic = RETRO_THEMES.classic;
    assert.equal(classic.columns.length, 3, 'classic must have exactly 3 columns');
    const ids = classic.columns.map((c) => c.id);
    assert.deepEqual(ids, ['went_well', 'improve', 'expectations']);
    assert.equal(
        ids.includes('action_plan'),
        false,
        'classic must not expose the action_plan column',
    );
});

test('getThemeStageDefinition always returns 6 stages with global durations', () => {
    for (const id of THEME_IDS) {
        for (const stage of STAGES) {
            const resolved = getThemeStageDefinition(id, stage.number);
            assert.equal(resolved.number, stage.number);
            assert.equal(
                resolved.durationMin,
                stage.durationMin,
                `${id} stage ${stage.number} changed duration`,
            );
            assert.ok(resolved.shortTitle.trim().length > 0);
            assert.ok(resolved.title.trim().length > 0);
            assert.ok(resolved.facilitationTip.trim().length > 0);
        }
    }
});

test('themes without stageOverrides keep the global labels', () => {
    assert.equal(getThemeStageDefinition('deploy', 1).shortTitle, 'Check-in');
    assert.equal(getThemeStageDefinition('classic', 5).shortTitle, 'Ações');
});

test('themes with stageOverrides expose their own vocabulary', () => {
    assert.equal(getThemeStageDefinition('cidade_livre', 1).shortTitle, 'Esconderijo');
    assert.equal(getThemeStageDefinition('cidade_livre', 5).shortTitle, 'O Assalto');
    assert.equal(getThemeStageDefinition('cidade_livre', 6).shortTitle, 'Fuga Limpa');
    assert.equal(getThemeStageDefinition('reino_cogumelo', 1).shortTitle, 'Mundo 1-1');
    assert.equal(getThemeStageDefinition('reino_cogumelo', 3).shortTitle, 'Blocos "?"');
    assert.equal(getThemeStageDefinition('reino_cogumelo', 6).shortTitle, 'Bandeira Final');
});

test('computeThemeHookMetrics returns null for themes without a hook', () => {
    for (const id of ['deploy', 'rpg', 'f1', 'classic'] as ThemeId[]) {
        assert.equal(
            computeThemeHookMetrics({ themeId: id, cards: [], actions: [], kudos: [] }),
            null,
        );
    }
});

function card(columnId: string) {
    return {
        id: `c-${Math.random()}`,
        roomId: 'r',
        columnId,
        content: 'x',
        authorEmail: 'a@b.com',
        authorName: 'A',
        createdAt: new Date().toISOString(),
        voteCount: 0,
        clusterId: null,
    } as never;
}

function action(completed: boolean) {
    return {
        id: `a-${Math.random()}`,
        roomId: 'r',
        title: 't',
        completed,
        assignees: [],
        dueDate: '',
        acceptanceCriteria: '',
        linkedCardId: null,
        linkedClusterId: null,
        topicLabel: null,
        createdAt: new Date().toISOString(),
    } as never;
}

function kudo() {
    return {
        id: `k-${Math.random()}`,
        roomId: 'r',
        fromEmail: 'a@b.com',
        fromName: 'A',
        toEmail: 'c@d.com',
        toName: 'C',
        badge: '🚀',
        message: 'm',
        createdAt: new Date().toISOString(),
    } as never;
}

test('Cidade Livre wanted level rises with blockers and clamps at 5 stars', () => {
    const blockers = Array.from({ length: 7 }, () => card('crashes_escapes'));
    const high = computeThemeHookMetrics({
        themeId: 'cidade_livre',
        cards: blockers,
        actions: [],
        kudos: [],
    });
    assert.equal(high?.kind, 'cidade_livre');
    if (high?.kind === 'cidade_livre') {
        assert.equal(high.wantedStars, 5);
        assert.equal(high.tone, 'danger');
        assert.equal(high.blockerCount, 7);
    }

    const clean = computeThemeHookMetrics({
        themeId: 'cidade_livre',
        cards: [card('crashes_escapes'), card('crashes_escapes')],
        actions: [action(true), action(true)],
        kudos: [],
    });
    if (clean?.kind === 'cidade_livre') {
        assert.equal(clean.wantedStars, 0);
        assert.equal(clean.tone, 'clean');
    }
});

test('Reino Cogumelo lives drop with shells, rise with kudos and floor at zero', () => {
    const danger = computeThemeHookMetrics({
        themeId: 'reino_cogumelo',
        cards: [
            card('koopa_shell'),
            card('koopa_shell'),
            card('koopa_shell'),
            card('koopa_shell'),
        ],
        actions: [],
        kudos: [],
    });
    assert.equal(danger?.kind, 'reino_cogumelo');
    if (danger?.kind === 'reino_cogumelo') {
        assert.equal(danger.remainingLives, 0);
        assert.equal(danger.tone, 'danger');
    }

    const happy = computeThemeHookMetrics({
        themeId: 'reino_cogumelo',
        cards: [card('koopa_shell'), card('coins_collected')],
        actions: [],
        kudos: [kudo(), kudo()],
    });
    if (happy?.kind === 'reino_cogumelo') {
        assert.equal(happy.remainingLives, 4);
        assert.equal(happy.oneUps, 2);
        assert.equal(happy.coinsCount, 1);
        assert.equal(happy.tone, 'clean');
    }
});