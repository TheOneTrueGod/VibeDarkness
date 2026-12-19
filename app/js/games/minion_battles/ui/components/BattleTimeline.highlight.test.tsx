import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import BattleTimeline from './BattleTimeline';
import { buildTinyBattleEngine, spawnTinyPlayerUnit } from '../../testing/harness/buildTinyBattleEngine';
import { Unit } from '../../game/units/Unit';

function buildEngine() {
    const engine = buildTinyBattleEngine({ gridW: 16, gridH: 10, localPlayerId: 'p1' });
    spawnTinyPlayerUnit(engine, { playerId: 'p1', x: 100, y: 200, abilities: [] });
    const addWolf = (id: string, casting: boolean) => {
        const wolf = new Unit({
            id, x: 300, y: 200, hp: 10, maxHp: 10, speed: 100, teamId: 'enemy', ownerId: 'ai', characterId: 'dark_wolf', name: id,
            abilities: ['0003'],
        });
        engine.addUnit(wolf, 'initialGameSpawn');
        if (casting) wolf.activeAbilities.push({ abilityId: '0003', startTime: wolf.localTime, targets: [] });
    };
    addWolf('biting', true);
    addWolf('biting_too', true);
    addWolf('idle', false);
    return engine;
}

function highlightedLanes(layout: 'rail' | 'strip', ids: string[]): string[] {
    const html = renderToStaticMarkup(
        <BattleTimeline
            engine={buildEngine()}
            players={{}}
            localPlayerId="p1"
            layout={layout}
            highlightedUnitIds={new Set(ids)}
        />,
    );
    return [...html.matchAll(/data-testid="timeline-enemy-highlight" data-unit-id="([^"]*)"/g)].map((m) => m[1]!);
}

describe.each(['rail', 'strip'] as const)('BattleTimeline highlighted enemies (%s)', (layout) => {
    it('marks only the highlighted enemies, and none once the set is empty', () => {
        expect(highlightedLanes(layout, ['biting'])).toEqual(['biting']);
        expect(highlightedLanes(layout, [])).toEqual([]);
    });

    it('adds no lane for an enemy with nothing on the timeline', () => {
        expect(highlightedLanes(layout, ['idle'])).toEqual([]);
    });
});
