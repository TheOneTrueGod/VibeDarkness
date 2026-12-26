/** Rounds director on full engine ticks, with a husk on the `boundFixture` tree as the one who walks. */
import { afterEach, describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import '../../../abilities/AbilityRegistry';
import { ENEMY_HUSK } from '../../../constants/enemyConstants';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import { TerrainType } from '../../../terrain/TerrainType';
import { getBattleVariable, setBattleVariable } from '../../battleVariables';
import { cellCentre } from '../../boardPieces/boardView';
import { GameEngine } from '../../GameEngine';
import type { Unit } from '../../units/Unit';
import { spawnScaledEnemy } from '../../units/spawning/spawnScaledEnemy';
import { ROUNDS_DIRECTOR, type RoundsDirectorConfig, type RoundsState } from './roundsDirector';

const TICKS_PER_SEC = 60;
const ID = 'warder';
const PATH = [
    { col: 3, row: 3 },
    { col: 7, row: 3 },
    { col: 7, row: 6 },
    { col: 3, row: 6 },
];
const BELL = { col: 11.5, row: 4.5 };
const GATE = { col: 11, row: 8 };
const PREPARE = 1;
const STAY = 1;
/** Long enough to walk anywhere on the floor used here. */
const WALK = 20;

const RING: RoundsDirectorConfig['errands'][number] = {
    id: 'ring',
    due: { kind: 'variable', variable: 'call' },
    at: BELL,
    prepareSec: PREPARE,
    raise: 'rung',
    staySec: STAY,
};
const OPEN: RoundsDirectorConfig['errands'][number] = {
    id: 'open',
    due: { kind: 'variable', variable: 'atGate' },
    at: GATE,
    raise: 'opened',
};

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

function setup(config: Partial<RoundsDirectorConfig> = {}, { withWalker = true } = {}): GameEngine {
    const engine = buildTinyBattleEngine({ gridW: 30, gridH: 14, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    const hero = spawnTinyPlayerUnit(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        ...cellCentre({ col: 28, row: 12 }),
        abilities: [],
    });
    hero.maxHp = 1e6;
    hero.hp = hero.maxHp;
    if (withWalker) {
        spawnScaledEnemy(engine, { ...ENEMY_HUSK, unitAITreeId: 'boundFixture' }, cellCentre(PATH[0]!));
    }
    engine.directorManager.add({
        type: 'rounds',
        id: ID,
        characterId: ENEMY_HUSK.characterId,
        path: PATH,
        errands: [RING, OPEN],
        ...config,
    });
    return engine;
}

const stateOf = (engine: GameEngine): RoundsState => engine.directorManager.getState(ID, ROUNDS_DIRECTOR)!;
const walker = (engine: GameEngine): Unit => engine.units.find((u) => u.characterId === ENEMY_HUSK.characterId)!;
const read = (engine: GameEngine, variable: string): number => getBattleVariable(engine, variable);
const isAt = (engine: GameEngine, cell: { col: number; row: number }): boolean => {
    const { x, y } = cellCentre(cell);
    return Math.hypot(walker(engine).x - x, walker(engine).y - y) <= 2;
};

function step(engine: GameEngine, seconds: number, eachTick?: () => void): void {
    for (let i = 0; i < Math.round(seconds * TICKS_PER_SEC); i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
        eachTick?.();
    }
}

/** Step until `done`, and say how long that took. */
function until(engine: GameEngine, done: () => boolean, most = WALK): number {
    for (let tick = 0; tick <= most * TICKS_PER_SEC; tick++) {
        if (done()) return tick / TICKS_PER_SEC;
        step(engine, 1 / TICKS_PER_SEC);
    }
    throw new Error('it never happened');
}

function restore(from: GameEngine): GameEngine {
    const json = JSON.parse(JSON.stringify(from.toJSON()));
    const restored = GameEngine.fromJSON(json, TINY_BATTLE_PLAYER_ID, from.terrainManager!, {
        inferMissingOrderPause: false,
    });
    engines.push(restored);
    expect(restored.directorManager.toJSON()).toEqual(from.directorManager.toJSON());
    return restored;
}

describe('rounds: the round', () => {
    it('walks its path cell by cell and closes it, facing the way it goes', () => {
        const engine = setup();
        for (const cell of [PATH[1]!, PATH[2]!, PATH[3]!, PATH[0]!, PATH[1]!]) {
            until(engine, () => isAt(engine, cell));
        }
        step(engine, 0.3);
        // Leaving the second corner it heads down.
        expect(walker(engine).lastMoveHeading!.y).toBeGreaterThan(0.9);
    });

    it('takes the way round a wall', () => {
        const engine = setup();
        for (let row = 0; row < 8; row++) engine.terrainManager!.replaceFloorTile(9, row, TerrainType.Rock);
        setBattleVariable(engine, 'call', 1);
        until(engine, () => read(engine, 'rung') === 1, WALK * 2);
        expect(isAt(engine, BELL)).toBe(true);
    });

    it('stands still in a Time Stop', () => {
        const engine = setup();
        step(engine, 0.5);
        engine.timeManager.startTimeStop({ durationTickSeconds: 2 }, engine.gameTick);
        step(engine, 0.1);
        const { x, y } = walker(engine);
        step(engine, 1);
        expect([walker(engine).x, walker(engine).y]).toEqual([x, y]);
    });

    it('does nothing without its unit, or once it is dead', () => {
        const none = setup({}, { withWalker: false });
        setBattleVariable(none, 'call', 1);
        step(none, 1);
        expect(read(none, 'rung')).toBe(0);

        const engine = setup();
        // It cannot be hurt until it has risen.
        until(engine, () => {
            walker(engine).takeDamage(1e6, null, engine.eventBus);
            return !walker(engine).isAlive();
        });
        setBattleVariable(engine, 'call', 1);
        step(engine, WALK);
        expect(read(engine, 'rung')).toBe(0);
        expect(stateOf(engine).errandId).toBeNull();
    });
});

describe('rounds: errands', () => {
    it('goes, prepares, raises once, stays and goes back to where it left the round', () => {
        const engine = setup();
        until(engine, () => isAt(engine, PATH[1]!));
        const leg = stateOf(engine).leg;
        setBattleVariable(engine, 'call', 1);
        until(engine, () => stateOf(engine).phase === 'preparing');
        expect(isAt(engine, BELL)).toBe(true);
        expect(read(engine, 'rung')).toBe(0);
        expect(until(engine, () => read(engine, 'rung') === 1)).toBeCloseTo(PREPARE, 1);
        expect(until(engine, () => stateOf(engine).phase === 'round')).toBeCloseTo(STAY, 1);
        until(engine, () => isAt(engine, PATH[leg]!));
        step(engine, WALK);
        expect(read(engine, 'rung')).toBe(1);
    });

    it('stays as long as its variable is set', () => {
        const engine = setup({ errands: [{ ...RING, stayWhileVariable: 'dark' }] });
        setBattleVariable(engine, 'call', 1);
        until(engine, () => read(engine, 'rung') === 1);
        setBattleVariable(engine, 'dark', 1);
        step(engine, STAY * 4);
        expect(stateOf(engine).phase).toBe('staying');
        expect(isAt(engine, BELL)).toBe(true);
        setBattleVariable(engine, 'dark', 0);
        step(engine, 0.1);
        expect(stateOf(engine).phase).toBe('round');
    });

    it('runs a clock errand after its first delay and then its interval after it was done', () => {
        const every = 5;
        const first = 2;
        const engine = setup({
            errands: [{ ...RING, due: { kind: 'clock', everySeconds: every, firstDelaySeconds: first } }],
        });
        expect(until(engine, () => stateOf(engine).phase === 'going')).toBeCloseTo(first, 1);
        until(engine, () => stateOf(engine).phase === 'round' && read(engine, 'rung') === 1);
        expect(until(engine, () => stateOf(engine).phase === 'going')).toBeCloseTo(every, 1);
    });

    it('keeps a rise that comes during the errand', () => {
        const engine = setup();
        setBattleVariable(engine, 'call', 1);
        step(engine, 0.5);
        setBattleVariable(engine, 'call', 2);
        until(engine, () => read(engine, 'rung') === 2, WALK * 2);
    });

    it('runs the first of two due at once, then the other', () => {
        const engine = setup();
        setBattleVariable(engine, 'atGate', 1);
        setBattleVariable(engine, 'call', 1);
        until(engine, () => read(engine, 'rung') === 1);
        expect(read(engine, 'opened')).toBe(0);
        until(engine, () => read(engine, 'opened') === 1);
        expect(isAt(engine, GATE)).toBe(true);
    });

    it('waits for its start variable, and does not count earlier rises', () => {
        const engine = setup({ errands: [{ ...RING, startVariable: 'go' }] });
        setBattleVariable(engine, 'call', 1);
        step(engine, 1);
        setBattleVariable(engine, 'go', 1);
        step(engine, 1);
        expect(stateOf(engine).errandId).toBeNull();
        setBattleVariable(engine, 'call', 2);
        until(engine, () => read(engine, 'rung') === 1);
    });

    it('turns back when stopped on the way, and never goes again', () => {
        const engine = setup({ errands: [{ ...RING, stopWhenVariable: 'over' }] });
        setBattleVariable(engine, 'call', 1);
        step(engine, 1);
        setBattleVariable(engine, 'over', 1);
        step(engine, 0.1);
        expect(stateOf(engine).phase).toBe('round');
        setBattleVariable(engine, 'over', 0);
        setBattleVariable(engine, 'call', 2);
        step(engine, WALK);
        expect(read(engine, 'rung')).toBe(0);
    });

    it('plays on the same from a checkpoint in every phase', () => {
        const straight = setup({ errands: [{ ...RING, stayWhileVariable: 'dark' }] });
        let restored = setup({ errands: [{ ...RING, stayWhileVariable: 'dark' }] });
        const both = (act: (engine: GameEngine) => void): void => {
            act(straight);
            act(restored);
        };
        const check = (phase: RoundsState['phase']): void => {
            expect(stateOf(straight).phase).toBe(phase);
            restored = restore(restored);
        };
        both((e) => step(e, 0.5));
        check('round');
        both((e) => setBattleVariable(e, 'call', 1));
        both((e) => step(e, 0.5));
        check('going');
        both((e) => until(e, () => stateOf(e).phase === 'preparing'));
        check('preparing');
        both((e) => until(e, () => stateOf(e).phase === 'staying'));
        both((e) => setBattleVariable(e, 'dark', 1));
        both((e) => step(e, STAY * 2));
        check('staying');
        both((e) => setBattleVariable(e, 'dark', 0));
        both((e) => step(e, 3));

        check('round');
        expect(stateOf(restored)).toEqual(stateOf(straight));
        expect(read(restored, 'rung')).toBe(1);
        expect(walker(restored).x).toBeCloseTo(walker(straight).x, 0);
        expect(walker(restored).y).toBeCloseTo(walker(straight).y, 0);
    });
});
