/** Light path director, ticked by hand on a real engine: its phases, the crush, its light, the quickening and saving. */
import { afterEach, describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import '../../../abilities/AbilityRegistry';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import { SPARK_FLIGHT_EFFECT_TYPE } from '../../effects/sparkFlight';
import { getLightPaths, type LightPathView } from '../../arenas/lightPathView';
import { getBattleVariable, setBattleVariable } from '../../battleVariables';
import type { GameEngine } from '../../GameEngine';
import type { GridCell } from '../../../terrain/playerMovePath';
import type { Unit } from '../../units/Unit';
import type { LightPathDirectorConfig, LightPathPhase } from './lightPathDirector';

const DT = 0.1;
const ID = 'lamp';
/** The hook at (200, 200) px, then right to (400, 200) where it sticks, then down to (400, 400). */
const CONFIG: LightPathDirectorConfig = {
    type: 'lightPath',
    id: ID,
    light: { amount: 6, radius: 2.5, lightType: 'FireLight' },
    look: 'chandelier',
    swing: { hook: { col: 5, row: 5 }, reachPx: { x: 40, y: 80 }, periodSec: 4 },
    fall: { whenVariable: 'down', warnSec: 1, fallSec: 0.5, crushRadiusPx: 50, damage: 5, abilityId: '2191', waitSec: 1 },
    roll: [
        { to: { col: 10, row: 5 }, pxPerSec: 100, waitSec: 1 },
        { to: { col: 10, row: 10 }, pxPerSec: 200 },
    ],
    quickens: { radiusPx: 60, speed: 1.25 },
    fallenVariable: 'fallen',
    arrivedVariable: 'arrived',
    goalPips: { at: { col: 10, row: 9 }, variable: 'pulses', of: 3 },
};
const AWAY = { x: 40, y: 600 };

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

function setup(battleRules?: { realTime: boolean }, config = CONFIG): GameEngine {
    const engine = buildTinyBattleEngine({ gridW: 16, gridH: 16, localPlayerId: TINY_BATTLE_PLAYER_ID, battleRules });
    engines.push(engine);
    engine.directorManager.add(config);
    return engine;
}

function hero(engine: GameEngine, at: { x: number; y: number }): Unit {
    return spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, ...at, abilities: [] });
}

const view = (engine: GameEngine): LightPathView => getLightPaths(engine)[0]!;
const tick = (engine: GameEngine): void => engine.directorManager.tick(DT);
const save = (engine: GameEngine): void =>
    engine.directorManager.restoreFromJSON(JSON.parse(JSON.stringify(engine.directorManager.toJSON())));

/** Tick until it is in `phase`; returns the ticks that took. */
function runUntil(engine: GameEngine, phase: LightPathPhase): number {
    for (let ticks = 0; ticks < 200; ticks++) {
        if (view(engine).phase === phase) return ticks;
        tick(engine);
    }
    throw new Error(`never reached ${phase}`);
}

describe('lightPath director', () => {
    it('swings round its hook until the variable rises', () => {
        const engine = setup();
        expect(view(engine)).toMatchObject({ phase: 'swing', x: 200, y: 200, crush: null });
        for (let i = 0; i < 10; i++) tick(engine);
        // A quarter of the period: at the top of the eight.
        expect(view(engine).x).toBeCloseTo(200);
        expect(view(engine).y).toBeCloseTo(120);
        expect(view(engine).phase).toBe('swing');
    });

    it('moves its hook on with the dark edge, and no further than told', () => {
        const withDark = { edgeFromPx: 40, edgeToPx: 140, to: { col: 10, row: 5 }, reachPx: { x: 0, y: 0 } };
        const engine = setup(undefined, { ...CONFIG, swing: { ...CONFIG.swing, withDark } });
        const at = (atPx: number): LightPathView => {
            engine.setDarkEdge({ axis: 'x', atPx });
            tick(engine);
            return view(engine);
        };
        expect(at(20).hook).toEqual({ x: 200, y: 200 });
        expect(at(90).hook).toEqual({ x: 300, y: 200 });
        save(engine);
        expect(view(engine).hook).toEqual({ x: 300, y: 200 });
        // There, with no reach left, it hangs still.
        expect(at(500)).toMatchObject({ x: 400, y: 200, hook: { x: 400, y: 200 } });
        // Once it is coming down the dark no longer moves it.
        setBattleVariable(engine, 'down', 1);
        tick(engine);
        expect(at(20)).toMatchObject({ phase: 'warn', x: 400, hook: { x: 400 } });
    });

    it('goes through its phases in order and sets its variables', () => {
        const engine = setup();
        setBattleVariable(engine, 'down', 1);
        const phases: LightPathPhase[] = [view(engine).phase];
        for (let i = 0; i < 100; i++) {
            tick(engine);
            const { phase } = view(engine);
            if (phase !== phases[phases.length - 1]) phases.push(phase);
            if (phase === 'fall') expect(getBattleVariable(engine, 'fallen')).toBe(0);
            if (phase !== 'arrived') expect(getBattleVariable(engine, 'arrived')).toBe(0);
        }
        expect(phases).toEqual(['swing', 'warn', 'fall', 'wait', 'roll', 'stuck', 'roll', 'arrived']);
        expect(getBattleVariable(engine, 'fallen')).toBe(1);
        expect(getBattleVariable(engine, 'arrived')).toBe(1);
        expect(view(engine)).toMatchObject({ x: 400, y: 400 });
    });

    it('warns half as long again in real time', () => {
        for (const [realTime, ticks] of [[false, 10], [true, 15]] as const) {
            const engine = setup({ realTime });
            setBattleVariable(engine, 'down', 1);
            runUntil(engine, 'warn');
            expect(runUntil(engine, 'fall')).toBe(ticks);
        }
    });

    it('falls where it was when the variable rose, and hurts whoever is under it once', () => {
        const engine = setup();
        for (let i = 0; i < 5; i++) tick(engine);
        setBattleVariable(engine, 'down', 1);
        tick(engine);
        const spot = view(engine).crush!;
        expect(spot.radiusPx).toBe(50);
        const under = hero(engine, { x: spot.x, y: spot.y });
        const clear = hero(engine, AWAY);
        const [underHp, clearHp] = [under.hp, clear.hp];
        runUntil(engine, 'wait');
        expect(view(engine)).toMatchObject({ x: spot.x, y: spot.y, crush: null });
        runUntil(engine, 'arrived');
        expect(under.hp).toBe(underHp - 5);
        expect(clear.hp).toBe(clearHp);
    });

    it('waits at its last point until it is broken, and is gone then', () => {
        const engine = setup(undefined, { ...CONFIG, liftsDark: true, shatters: { whenVariable: 'broken' } });
        const there: GridCell = { col: 10, row: 10 };
        setBattleVariable(engine, 'down', 1);
        runUntil(engine, 'arrived');
        engine.addPitchDark([there], 1000);
        tick(engine);
        expect(view(engine).phase).toBe('arrived');
        expect(engine.isPitchDark(there.col, there.row)).toBe(false);
        const near = hero(engine, { x: 400, y: 400 });
        tick(engine);
        const quick = near.speed;

        setBattleVariable(engine, 'broken', 1);
        tick(engine);
        tick(engine);
        expect(view(engine).phase).toBe('shattered');
        const shines = () => engine.lightSources.some((ls) => ls.id === `${ID}:light` && ls.active);
        expect(shines()).toBe(false);
        expect(engine.isPitchDark(there.col, there.row)).toBe(true);
        expect(near.speed).toBeLessThan(quick);
        save(engine);
        tick(engine);
        expect(view(engine).phase).toBe('shattered');
        expect(shines()).toBe(false);
    });

    it('sends sparks out for every blow, which arrive later, and all that are left as it breaks', () => {
        const to = [1, 2, 3, 4].map((col) => [{ col, row: 2 }]);
        to[3]!.push({ col: 6, row: 2 });
        const sparks = { countVariable: 'blows', to, flySec: 0.5, landedVariable: 'landed' };
        const engine = setup(undefined, { ...CONFIG, shatters: { whenVariable: 'broken' }, sparks });
        const landed = () => getBattleVariable(engine, 'landed');
        const flights = () => engine.effects.filter((e) => e.effectType === SPARK_FLIGHT_EFFECT_TYPE).length;
        setBattleVariable(engine, 'down', 1);
        runUntil(engine, 'arrived');
        expect(flights()).toBe(0);

        setBattleVariable(engine, 'blows', 2);
        tick(engine);
        expect(flights()).toBe(2);
        expect(landed()).toBe(0);
        save(engine);
        for (let i = 0; i < 6; i++) tick(engine);
        expect(landed()).toBe(2);

        setBattleVariable(engine, 'broken', 1);
        for (let i = 0; i < 20; i++) tick(engine);
        // One flight to each place, one landing for each entry of the list.
        expect(flights()).toBe(5);
        expect(landed()).toBe(4);
    });

    it('carries one light with it', () => {
        const engine = setup();
        setBattleVariable(engine, 'down', 1);
        for (let i = 0; i < 100; i++) {
            tick(engine);
            const lights = engine.lightSources.filter((ls) => ls.id === `${ID}:light`);
            expect(lights).toHaveLength(1);
            expect(lights[0]).toMatchObject({ x: view(engine).x, y: view(engine).y, active: true, lightAmount: 6 });
        }
    });

    it('lifts dark off the floor while its light is over it, until it has arrived, if it is told to', () => {
        /** At the top of its swing, and so only reached on the way. */
        const TOP: GridCell = { col: 5, row: 1 };
        const FAR: GridCell = { col: 2, row: 14 };
        const GOAL: GridCell = { col: 10, row: 10 };
        /** On its way once it rolls. */
        const AHEAD: GridCell = { col: 9, row: 5 };
        const isDark = (engine: GameEngine, { col, row }: GridCell) => engine.isPitchDark(col, row);
        for (const liftsDark of [true, false]) {
            const engine = setup(undefined, { ...CONFIG, liftsDark });
            engine.addPitchDark([TOP, FAR, AHEAD], 1000);
            tick(engine);
            expect(isDark(engine, TOP)).toBe(true);
            for (let i = 0; i < 10; i++) tick(engine);
            expect(isDark(engine, TOP)).toBe(!liftsDark);
            save(engine);
            expect(isDark(engine, TOP)).toBe(!liftsDark);
            expect(isDark(engine, FAR)).toBe(true);
            setBattleVariable(engine, 'down', 1);
            runUntil(engine, 'roll');
            expect(isDark(engine, AHEAD)).toBe(true);
            runUntil(engine, 'stuck');
            expect(isDark(engine, AHEAD)).toBe(!liftsDark);
            // It has moved on from both. Once it is there, dark that falls round it is dark.
            runUntil(engine, 'arrived');
            for (const cell of [TOP, AHEAD]) expect(isDark(engine, cell)).toBe(true);
            engine.addPitchDark([GOAL], 1000);
            tick(engine);
            expect(isDark(engine, GOAL)).toBe(true);
            expect(isDark(engine, FAR)).toBe(true);
        }
    });

    it('quickens a hero near it, once, and no longer outside', () => {
        const engine = setup();
        const near = hero(engine, { x: 200, y: 200 });
        const far = hero(engine, AWAY);
        const speed = near.speed;
        tick(engine);
        tick(engine);
        expect(near.speed).toBe(speed * 1.25);
        expect(far.speed).toBe(speed);
        save(engine);
        tick(engine);
        expect(near.speed).toBe(speed * 1.25);
        Object.assign(near, AWAY);
        tick(engine);
        expect(near.speed).toBe(speed);
    });

    it('heals a hero for the time they spend in its light, and nobody outside', () => {
        const engine = setup(undefined, { ...CONFIG, swing: { ...CONFIG.swing, reachPx: { x: 0, y: 0 } }, heals: { health: 1, everySec: 1 } });
        const near = hero(engine, { x: 260, y: 200 });
        const far = hero(engine, AWAY);
        for (const unit of [near, far]) unit.hp = unit.maxHp - 5;
        const healed = (unit: Unit) => unit.hp - (unit.maxHp - 5);
        const wait = (sec: number): void => { for (let i = 0; i < Math.round(sec / DT); i++) tick(engine); };
        wait(0.5);
        save(engine);
        expect(healed(near)).toBe(0);
        // Out of it no time passes for them, and none is lost.
        const spot = { x: near.x, y: near.y };
        Object.assign(near, AWAY);
        wait(2);
        expect(healed(near)).toBe(0);
        Object.assign(near, spot);
        wait(0.5);
        expect(healed(near)).toBe(1);
        wait(2);
        expect([healed(near), healed(far)]).toEqual([3, 0]);
        // Never above full.
        wait(5);
        expect(near.hp).toBe(near.maxHp);
    });

    it('shows the goal pips once it has arrived', () => {
        const engine = setup();
        setBattleVariable(engine, 'pulses', 2);
        setBattleVariable(engine, 'down', 1);
        expect(view(engine).goalPips).toBeNull();
        runUntil(engine, 'arrived');
        expect(view(engine).goalPips).toEqual({ x: 400, y: 360, lit: 2, of: 3 });
    });

    it('carries on the same after being saved in every phase', () => {
        const plain = setup();
        const saved = setup();
        for (const engine of [plain, saved]) setBattleVariable(engine, 'down', 1);
        for (let i = 0; i < 100; i++) {
            tick(plain);
            tick(saved);
            save(saved);
            expect(view(saved)).toEqual(view(plain));
        }
        expect(view(saved).phase).toBe('arrived');
    });
});
