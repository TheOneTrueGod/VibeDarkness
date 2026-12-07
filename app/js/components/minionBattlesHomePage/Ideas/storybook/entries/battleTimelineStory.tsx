import React, { useMemo } from 'react';
import BattleTimeline from '../../../../../games/minion_battles/ui/components/BattleTimeline';
import type { GameEngine } from '../../../../../games/minion_battles/game/GameEngine';
import { createUnitFromSpawnConfig } from '../../../../../games/minion_battles/game/units/index';
import { initializeAbilityRuntimeForUnit } from '../../../../../games/minion_battles/abilities/abilityUses';
import { buildTinyBattleEngine } from '../../../../../games/minion_battles/testing/harness/buildTinyBattleEngine';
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

/**
 * A battle with `sick` freshly spawned wolves (summoning sickness bars) and `casting` wolves mid-bite
 * (attack bars), their casts staggered so the bars overlap in time and the lane scatter shows.
 */
function buildTimelineEngine(sick: number, casting: number): GameEngine {
    const engine = buildTinyBattleEngine({ gridW: 10, gridH: 10, localPlayerId: LOCAL_PLAYER_ID });
    const spawnWolf = (index: number, spawnSource: 'darknessSpawn' | 'initialGameSpawn') => {
        const unit = createUnitFromSpawnConfig(
            {
                id: `wolf_${index}`,
                characterId: 'dark_wolf',
                name: 'Wolf',
                x: 40 + index * 30,
                y: 200,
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
    for (let i = 0; i < sick; i++) {
        // Spawned mid-battle, so the real addUnit path gives it summoning sickness.
        spawnWolf(i, 'darknessSpawn');
    }
    for (let i = 0; i < casting; i++) {
        const unit = spawnWolf(sick + i, 'initialGameSpawn');
        unit.activeAbilities.push({
            abilityId: WOLF_BITE_ABILITY_ID,
            startTime: unit.localTime - i * CAST_STAGGER_SECONDS,
            targets: [],
        });
    }
    return engine;
}

function BattleTimelinePreview({ sick, casting, layout }: { sick: number; casting: number; layout: 'rail' | 'strip' }) {
    const engine = useMemo(() => buildTimelineEngine(sick, casting), [sick, casting]);
    const timeline = (
        <BattleTimeline engine={engine} players={{}} localPlayerId={LOCAL_PLAYER_ID} layout={layout} />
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
        'BattleTimeline Enemies row: freshly spawned wolves show a thin blue summoning sickness bar, wolves mid-bite a red attack bar, each enemy at its own height. E.g. ?sick=4&casting=0 shows only spawns, ?layout=strip the full-width bar.',
    controls: [
        { kind: 'range', id: 'sick', label: 'Spawned (sick)', min: 0, max: 8, defaultValue: 3 },
        { kind: 'range', id: 'casting', label: 'Attacking', min: 0, max: 8, defaultValue: 3 },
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
            layout={controlString(values, 'layout') === 'strip' ? 'strip' : 'rail'}
        />
    ),
};
