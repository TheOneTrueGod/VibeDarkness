import React, { useMemo } from 'react';
import BattleTimeline from '../../../../../games/minion_battles/ui/components/BattleTimeline';
import type { Unit } from '../../../../../games/minion_battles/game/units/Unit';
import type { GameEngine } from '../../../../../games/minion_battles/game/GameEngine';
import { createUnitFromSpawnConfig } from '../../../../../games/minion_battles/game/units/index';
import { initializeAbilityRuntimeForUnit } from '../../../../../games/minion_battles/abilities/abilityUses';
import { buildTinyBattleEngine, spawnTinyPlayerUnit } from '../../../../../games/minion_battles/testing/harness/buildTinyBattleEngine';
import { TerrainType } from '../../../../../games/minion_battles/terrain/TerrainType';
import { controlNumber, controlString, type StorybookEntry } from '../storybookTypes';

const LOCAL_PLAYER_ID = 'storybook_p1';

/** The wolf's bite: a short windup and strike, so several overlap inside the 2s window. */
const WOLF_BITE_ABILITY_ID = '0003';

/** Seconds between one casting wolf's cast start and the next one's, so their bars are spread along the track. */
const CAST_STAGGER_SECONDS = 0.15;

const LAYOUTS = [
    { value: 'rail', label: 'Rail (battle sidebar)' },
    { value: 'strip', label: 'Strip (below the canvas)' },
] as const;

/** Column of the rock wall that blocks sight: wolves behind it are heard (close) or hidden (far). */
const WALL_COL = 6;
/** Wolves behind the wall within the player's hearing range (6 tiles), so they show as "?". */
const SENSED_COL = 7;
/** Wolves well past hearing range, so they are left off the timeline. */
const HIDDEN_COL = 16;

/**
 * A battle with `sick` freshly spawned wolves (summoning sickness bars) and `casting` wolves mid-bite
 * (attack bars), their casts staggered so the bars overlap in time and the lane scatter shows. With `sensed` or
 * `hidden` above 0 the light system is on and a wall splits the map: `sensed` casting wolves behind it are only
 * heard (shown as "?"), `hidden` ones further back are not perceived at all (not on the timeline).
 */
function buildTimelineEngine(sick: number, casting: number, sensed: number, hidden: number): GameEngine {
    const engine = buildTinyBattleEngine({ gridW: 24, gridH: 10, localPlayerId: LOCAL_PLAYER_ID });
    if (sensed > 0 || hidden > 0) {
        for (let row = 0; row < 10; row++) engine.terrainManager?.grid.set(WALL_COL, row, TerrainType.Rock);
        engine.setMissionLightConfig(true, 10);
    }
    spawnTinyPlayerUnit(engine, { playerId: LOCAL_PLAYER_ID, x: 100, y: 200, abilities: [] });
    const spawnWolf = (index: number, spawnSource: 'darknessSpawn' | 'initialGameSpawn', col = 2 + (index % 3)) => {
        const unit = createUnitFromSpawnConfig(
            {
                id: `wolf_${index}`,
                characterId: 'dark_wolf',
                name: 'Wolf',
                x: (col + 0.5) * 40,
                y: 40 + (index % 8) * 40,
                teamId: 'enemy',
                ownerId: 'ai',
                abilities: [WOLF_BITE_ABILITY_ID],
            },
            engine.eventBus,
            engine,
        );
        initializeAbilityRuntimeForUnit(unit);
        engine.addUnit(unit, spawnSource);
        return unit;
    };
    const startCast = (unit: Unit, i: number) =>
        unit.activeAbilities.push({
            abilityId: WOLF_BITE_ABILITY_ID,
            startTime: unit.localTime - i * CAST_STAGGER_SECONDS,
            targets: [],
        });
    for (let i = 0; i < sick; i++) {
        // Spawned mid-battle, so the real addUnit path gives it summoning sickness.
        spawnWolf(i, 'darknessSpawn');
    }
    for (let i = 0; i < casting; i++) {
        startCast(spawnWolf(sick + i, 'initialGameSpawn'), i);
    }
    for (let i = 0; i < sensed; i++) {
        startCast(spawnWolf(sick + casting + i, 'initialGameSpawn', SENSED_COL), i);
    }
    for (let i = 0; i < hidden; i++) {
        startCast(spawnWolf(sick + casting + sensed + i, 'initialGameSpawn', HIDDEN_COL), i);
    }
    return engine;
}

/** The first `count` wolves on the timeline, in this order: attacking, then spawned, then sensed. */
function highlightedWolfIds(count: number, sick: number, casting: number, sensed: number): ReadonlySet<string> {
    const ids: string[] = [];
    for (let i = 0; i < casting; i++) ids.push(`wolf_${sick + i}`);
    for (let i = 0; i < sick; i++) ids.push(`wolf_${i}`);
    for (let i = 0; i < sensed; i++) ids.push(`wolf_${sick + casting + i}`);
    return new Set(ids.slice(0, count));
}

function BattleTimelinePreview({
    sick,
    casting,
    sensed,
    hidden,
    highlight,
    layout,
}: {
    sick: number;
    casting: number;
    sensed: number;
    hidden: number;
    highlight: number;
    layout: 'rail' | 'strip';
}) {
    const engine = useMemo(() => buildTimelineEngine(sick, casting, sensed, hidden), [sick, casting, sensed, hidden]);
    const highlightedUnitIds = useMemo(
        () => highlightedWolfIds(highlight, sick, casting, sensed),
        [highlight, sick, casting, sensed],
    );
    const timeline = (
        <BattleTimeline
            engine={engine}
            players={{}}
            localPlayerId={LOCAL_PLAYER_ID}
            highlightedUnitIds={highlightedUnitIds}
            layout={layout}
        />
    );
    if (layout === 'rail') {
        return <div className="h-[320px] w-[300px] overflow-hidden rounded-md border border-dark-700">{timeline}</div>;
    }
    return <div className="w-full max-w-3xl overflow-hidden rounded-md border border-dark-700">{timeline}</div>;
}

/**
 * The battle `BattleTimeline`'s Enemies row: summoning sickness (thin blue) and attack (red) bars, each enemy on
 * its own height so enemies acting together do not stack on one line.
 */
export const BATTLE_TIMELINE_STORY: StorybookEntry = {
    id: 'battle-timeline',
    name: 'Battle Timeline',
    description:
        'BattleTimeline Enemies row: freshly spawned wolves show a thin blue summoning sickness bar, wolves mid-bite a red attack bar, each enemy at its own height. Heard-only wolves show as "?" and unperceived wolves are left off. E.g. ?sensed=2&hidden=3 shows those cases, ?sensed=0&hidden=0 has no fog, ?sick=4&casting=0 shows only spawns, ?highlight=2 marks two wolves as the targeting preview would (attacking ones first), ?layout=strip the full-width bar.',
    controls: [
        { kind: 'range', id: 'sick', label: 'Spawned (sick)', min: 0, max: 8, defaultValue: 3 },
        { kind: 'range', id: 'casting', label: 'Attacking', min: 0, max: 8, defaultValue: 3 },
        { kind: 'range', id: 'sensed', label: 'Sensed only (?)', min: 0, max: 8, defaultValue: 0 },
        { kind: 'range', id: 'hidden', label: 'Hidden (not shown)', min: 0, max: 8, defaultValue: 0 },
        { kind: 'range', id: 'highlight', label: 'Targeted (highlighted)', min: 0, max: 8, defaultValue: 0 },
        {
            kind: 'select',
            id: 'layout',
            label: 'Layout',
            options: LAYOUTS.map((l) => ({ value: l.value, label: l.label })),
            defaultValue: 'rail',
        },
    ],
    render: (values) => (
        <BattleTimelinePreview
            sick={controlNumber(values, 'sick')}
            casting={controlNumber(values, 'casting')}
            sensed={controlNumber(values, 'sensed')}
            hidden={controlNumber(values, 'hidden')}
            highlight={controlNumber(values, 'highlight')}
            layout={controlString(values, 'layout') === 'strip' ? 'strip' : 'rail'}
        />
    ),
};
