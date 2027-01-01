/**
 * Phases that follow the mission: the `battle_variable_at_least` condition, and the burrow to a place in front of the
 * dark edge (`AHEAD_OF_DARK_RULE`), which waits under the ground until the edge has come near enough.
 */
import { afterEach, describe, expect, it } from 'vitest';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import { setBattleVariable } from '../../battleVariables';
import { GameEngine } from '../../GameEngine';
import { createUnitFromSpawnConfig } from '../index';
import type { Unit } from '../Unit';
import { getUnitDefEntry } from '../unit_defs/unitDef';
import { UnitTag } from '../unitTag';
import { getBurrowVisual } from './phaseBurrow';
import { peekPhaseState } from './phaseComponent';
import { AHEAD_OF_DARK_RULE, burrowPreset, type PhaseCondition, type UnitPhaseDef } from './phaseDef';

const ROOM = 'test_room';
const DEF = getUnitDefEntry('dark_wolf')!;
const engines: GameEngine[] = [];
afterEach(() => {
    delete DEF.attackScript;
    delete DEF.phases;
    delete DEF.intangible;
    for (const engine of engines.splice(0)) engine.destroy();
});

function fight(phases: UnitPhaseDef[], unitTags: UnitTag[] = []): { engine: GameEngine; boss: Unit } {
    DEF.phases = phases;
    DEF.attackScript = {
        stalkStopPx: 130,
        phases: [
            { loop: [{ stalk: 100 }] },
            { loop: [{ stalk: 100 }], aheadOfDark: { minPx: 62, maxPx: 150, stopShortPx: 105, settlePx: 38 } },
        ],
    };
    const engine = buildTinyBattleEngine({ gridW: 30, gridH: 24, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, x: 820, y: 700, abilities: [] });
    const boss = createUnitFromSpawnConfig(
        {
            characterId: 'dark_wolf',
            name: 'Boss',
            hp: 100,
            x: 600,
            y: 200,
            teamId: 'enemy',
            ownerId: 'ai',
            abilities: [],
            unitAITreeId: 'scriptedBoss',
            unitTags,
        },
        engine.eventBus,
        engine,
    );
    engine.addUnit(boss, 'initialGameSpawn');
    return { engine, boss };
}

function run(engine: GameEngine, seconds: number): void {
    const until = engine.gameTime + seconds - 1e-6;
    for (let i = 0; engine.gameTime < until; i++) {
        if (i > seconds * 60 * 4 + 60) throw new Error('the battle does not go on');
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
}

const inRoom = (value: number): PhaseCondition => ({ kind: 'battle_variable_at_least', variable: ROOM, value });
const phasesEntered = (unit: Unit): number => peekPhaseState(unit)!.index;

describe('battle_variable_at_least', () => {
    it('enters a phase at full health, and never goes back', () => {
        const { engine, boss } = fight([
            { id: 'two', enterWhen: inRoom(2) },
            { id: 'three', enterWhen: inRoom(3) },
        ]);
        run(engine, 0.2);
        expect(phasesEntered(boss)).toBe(0);
        setBattleVariable(engine, ROOM, 2);
        run(engine, 0.1);
        expect(boss.hp).toBe(boss.maxHp);
        expect(phasesEntered(boss)).toBe(1);
        setBattleVariable(engine, ROOM, 0);
        run(engine, 0.1);
        expect(phasesEntered(boss)).toBe(1);
        setBattleVariable(engine, ROOM, 3);
        run(engine, 0.1);
        expect(phasesEntered(boss)).toBe(2);
    });

    it('works inside all and any', () => {
        const late: PhaseCondition = { kind: 'elapsed_seconds', seconds: 1 };
        const { engine, boss } = fight([
            { id: 'both', enterWhen: { kind: 'all', conditions: [inRoom(2), late] } },
            { id: 'either', enterWhen: { kind: 'any', conditions: [inRoom(3), { kind: 'elapsed_seconds', seconds: 1000 }] } },
        ]);
        setBattleVariable(engine, ROOM, 2);
        run(engine, 0.5);
        expect(phasesEntered(boss)).toBe(0);
        run(engine, 1);
        expect(phasesEntered(boss)).toBe(1);
        setBattleVariable(engine, ROOM, 3);
        run(engine, 0.1);
        expect(phasesEntered(boss)).toBe(2);
    });
});

describe('a burrow to his place in front of the dark', () => {
    /** Across from the hero (820, 700) and near the edge once that is at 360. */
    const RISES_AT = { x: 800, y: 500 };
    const NEXT_ROOM: UnitPhaseDef = {
        id: 'next_room',
        enterWhen: inRoom(2),
        transition: burrowPreset({
            closeSeconds: 0,
            sinkSeconds: 0.3,
            travelSeconds: 0.5,
            riseSeconds: 0.3,
            sproutPoints: [{ x: 400, y: 500 }, RISES_AT, { x: 800, y: 860 }],
            pointRule: AHEAD_OF_DARK_RULE,
        }),
    };
    const setEdge = (engine: GameEngine, atPx: number): void => engine.setDarkEdge({ axis: 'y', atPx });

    /** Into the next room while the edge is still far from it. He has long sunk and waits. */
    function goUnder(unitTags?: UnitTag[]): { engine: GameEngine; boss: Unit } {
        const f = fight([NEXT_ROOM], unitTags);
        setEdge(f.engine, 100);
        setBattleVariable(f.engine, ROOM, 2);
        run(f.engine, 3);
        return f;
    }

    it('waits under until the edge is near the new room, then comes up across from the hero', () => {
        const { engine, boss } = goUnder();
        const state = peekPhaseState(boss)!;
        const sankAt = { x: state.burrow!.fromX, y: state.burrow!.fromY };
        expect(getBurrowVisual(state, engine.tickTime)).toMatchObject({ depth: 1 });
        expect({ x: boss.x, y: boss.y }).toEqual(sankAt);
        expect(boss.canAct()).toBe(false);
        // The transition itself is 1.1 seconds: it lasts as long as he waits.
        expect(boss.isIntangible()).toBe(true);

        setEdge(engine, 360);
        run(engine, 0.6);
        expect(state.burrow!.stage).toBe('rise');
        expect(boss.isIntangible()).toBe(true);
        run(engine, 0.6);
        expect(state.burrow).toBeNull();
        expect(state.transition).toBeNull();
        expect({ x: boss.x, y: boss.y }).toEqual(RISES_AT);
        expect(boss.canAct()).toBe(true);
        expect(boss.isIntangible()).toBe(false);
    });

    it.each(['def', 'tag'] as const)('leaves a boss untouchable whose %s says so', (by) => {
        if (by === 'def') DEF.intangible = true;
        const { engine, boss } = goUnder(by === 'tag' ? [UnitTag.Intangible] : []);
        setEdge(engine, 360);
        run(engine, 1.5);
        expect(peekPhaseState(boss)!.transition).toBeNull();
        expect({ x: boss.x, y: boss.y }).toEqual(RISES_AT);
        expect(boss.isIntangible()).toBe(true);
    });

    it('goes on after a save while he waits', () => {
        const { engine, boss } = goUnder();
        const json = JSON.parse(JSON.stringify(engine.toJSON()));
        const restored = GameEngine.fromJSON(json, TINY_BATTLE_PLAYER_ID, engine.terrainManager, {
            inferMissingOrderPause: false,
        });
        engines.push(restored);
        const again = restored.getUnit(boss.id)!;
        run(restored, 1);
        expect(peekPhaseState(again)!.burrow).not.toBeNull();
        setEdge(restored, 360);
        run(restored, 1.5);
        expect(peekPhaseState(again)!.burrow).toBeNull();
        expect({ x: again.x, y: again.y }).toEqual(RISES_AT);
        expect(again.isIntangible()).toBe(false);
    });
});
