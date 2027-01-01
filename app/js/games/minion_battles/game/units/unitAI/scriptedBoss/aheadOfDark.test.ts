/**
 * A scripted boss that keeps its place in front of the dark edge (`AttackScriptPhase.aheadOfDark`), on a real engine:
 * where it stands, how it follows, how it gets out when the edge has overtaken it, walls, and a save on the way.
 */
import { afterEach, describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import { registerAbilityForTest } from '../../../../abilities/AbilityRegistry';
import { AbilityPhase } from '../../../../abilities/abilityTimings';
import { defineAbility } from '../../../../abilities/defineAbility';
import { TerrainType } from '../../../../terrain/TerrainType';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../../../testing/runner/SimulationRunner';
import { GameEngine } from '../../../GameEngine';
import { createUnitFromSpawnConfig } from '../../index';
import type { Unit } from '../../Unit';
import { getUnitDefEntry } from '../../unit_defs/unitDef';
import type { AheadOfDark, AttackScriptStep } from './attackScript';

const AIMED = 'test_ahead_of_dark_aimed';
const COLS = 30;
const ROWS = 24;
const STOP_PX = 130;
const BAND: AheadOfDark = { minPx: 62, maxPx: 150, stopShortPx: 105, settlePx: 38 };
const STALK: AttackScriptStep[] = [{ stalk: 100 }];

registerAbilityForTest(
    defineAbility({
        id: AIMED,
        name: AIMED,
        image: '',
        resourceCost: null,
        rechargeTurns: 0,
        prefireTime: 0.2,
        maxUses: 1,
        recoverySeconds: null,
        targets: [{ type: 'unit', label: 'Target' }],
        abilityTimings: [
            { id: 'windup', start: 0, end: 0.2, abilityPhase: AbilityPhase.Windup },
            { id: 'cooldown', start: 0.2, end: 0.3, abilityPhase: AbilityPhase.Cooldown },
        ],
        getTooltipText: () => [AIMED],
        getRange: () => ({ minRange: 0, maxRange: 1000 }),
    }),
);

/** Any enemy kind will do; it borrows the script for a test. */
const DEF = getUnitDefEntry('dark_wolf')!;
const engines: GameEngine[] = [];
afterEach(() => {
    delete DEF.attackScript;
    delete DEF.intangible;
    for (const engine of engines.splice(0)) engine.destroy();
});

interface Cast {
    targetId: string | undefined;
    time: number;
    from: { x: number; y: number };
}

function fight(opts: {
    boss: { x: number; y: number; speed?: number };
    hero: { x: number; y: number };
    /** Where the edge is at the start (it comes from the west); none: no dark edge. */
    edgePx?: number;
    loop?: AttackScriptStep[];
    /** `AheadOfDark.hurry`. */
    hurry?: number;
    /** `AheadOfDark.waitsAtPx`. */
    waitsAtPx?: number;
    intangible?: boolean;
}) {
    DEF.attackScript = { stalkStopPx: STOP_PX, phases: [{ loop: opts.loop ?? STALK, aheadOfDark: { ...BAND, hurry: opts.hurry, waitsAtPx: opts.waitsAtPx } }] };
    if (opts.intangible) DEF.intangible = true;
    const engine = buildTinyBattleEngine({ gridW: COLS, gridH: ROWS, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    const hero = spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, ...opts.hero, abilities: [] });
    const boss = createUnitFromSpawnConfig(
        {
            characterId: 'dark_wolf',
            name: 'Boss',
            hp: 1000,
            speed: 120,
            ...opts.boss,
            teamId: 'enemy',
            ownerId: 'ai',
            abilities: [],
            unitAITreeId: 'scriptedBoss',
        },
        engine.eventBus,
        engine,
    );
    engine.addUnit(boss, 'initialGameSpawn');
    if (opts.edgePx !== undefined) setEdge(engine, opts.edgePx);
    const casts: Cast[] = [];
    engine.eventBus.on('ability_used', ({ unitId, abilityId }) => {
        if (unitId !== boss.id) return;
        const active = boss.activeAbilities.find((a) => a.abilityId === abilityId);
        casts.push({ targetId: active?.targets[0]?.unitId, time: engine.gameTime, from: { x: boss.x, y: boss.y } });
    });
    return { engine, hero, boss, casts };
}

function setEdge(engine: GameEngine, atPx: number): void {
    engine.setDarkEdge({ axis: 'x', atPx });
}

/** Let world time pass; the hero passes whenever the turn based pause asks for an order. */
function run(engine: GameEngine, seconds: number, each?: () => void): void {
    const until = engine.gameTime + seconds - 1e-6;
    for (let i = 0; engine.gameTime < until; i++) {
        if (i > seconds * 60 * 4 + 60) throw new Error('the battle does not go on');
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
        each?.();
    }
}

/** Two solid columns (8 and 9: 320 to 400 px) across the map, but for the rows of a door. */
function buildWall(engine: GameEngine, doorRows: readonly number[]): void {
    const cells: { col: number; row: number }[] = [];
    for (let row = 0; row < ROWS; row++) {
        if (!doorRows.includes(row)) cells.push({ col: 8, row }, { col: 9, row });
    }
    engine.terrainManager!.reshapeTerrain(TerrainType.DeepWater, cells);
}

const expectAt = (unit: Unit, x: number, y: number): void => {
    expect(Math.abs(unit.x - x)).toBeLessThan(2);
    expect(Math.abs(unit.y - y)).toBeLessThan(2);
};

describe('his place in front of the dark', () => {
    it.each([
        ['no farther ahead than the band', { x: 900, y: 400 }, 100 + BAND.maxPx],
        ['short of the hero', { x: 300, y: 400 }, 300 - BAND.stopShortPx],
        ['no nearer to the dark than the band, however close the hero is to it', { x: 230, y: 400 }, 100 + BAND.minPx],
    ])('is across from the hero, %s', (_name, hero, x) => {
        const { engine, boss } = fight({ boss: { x: 250, y: 200 }, hero, edgePx: 100 });
        run(engine, 5);
        expectAt(boss, x, hero.y);
    });

    it('is anywhere within the settle distance: he sets off only when he is further out', () => {
        const { engine, boss, hero } = fight({ boss: { x: 250, y: 400 }, hero: { x: 900, y: 400 }, edgePx: 100 });
        run(engine, 1);
        hero.y += BAND.settlePx - 5;
        run(engine, 1);
        expect({ x: boss.x, y: boss.y }).toEqual({ x: 250, y: 400 });
        hero.y += 20;
        run(engine, 2);
        expectAt(boss, 250, hero.y);
    });

    it('moves with the edge, and he stays within his band all the way', () => {
        const { engine, boss } = fight({ boss: { x: 200, y: 240, speed: 46 }, hero: { x: 1100, y: 240 }, edgePx: 100 });
        run(engine, 15, () => {
            const edgePx = 100 + 30 * engine.gameTime;
            setEdge(engine, edgePx);
            expect(boss.x - edgePx).toBeGreaterThan(BAND.minPx);
            expect(boss.x - edgePx).toBeLessThan(BAND.maxPx + 2);
        });
        expect(boss.x).toBeGreaterThan(600);
    });

    it('is on floor he can walk to: past a wall when there is a door, on this side when there is none', () => {
        const spot = { boss: { x: 260, y: 240 }, hero: { x: 1000, y: 400 }, edgePx: 230 };
        for (const { doorRows, x } of [{ doorRows: [4, 5], x: 420 }, { doorRows: [], x: 300 }]) {
            const { engine, boss } = fight(spot);
            buildWall(engine, doorRows);
            run(engine, 8, () => expect(engine.terrainManager!.isPassable(boss.x, boss.y)).toBe(true));
            expect(Math.abs(boss.x - x)).toBeLessThan(2);
            expect(Math.abs(boss.y - spot.hero.y)).toBeLessThan(40);
        }
    });

    it('does not exist without a dark edge: he follows the hero as ever', () => {
        const { engine, boss, hero } = fight({ boss: { x: 200, y: 240 }, hero: { x: 700, y: 240 } });
        run(engine, 5);
        const gap = hero.x - boss.x;
        expect(gap).toBeLessThanOrEqual(STOP_PX);
        expect(gap).toBeGreaterThan(STOP_PX - 6);
    });
});

describe('overtaken by the edge', () => {
    it('he walks straight out before he casts again', () => {
        const { engine, casts, hero } = fight({
            boss: { x: 200, y: 240 },
            hero: { x: 700, y: 600 },
            edgePx: 240,
            loop: [{ cast: AIMED }],
        });
        run(engine, 2);
        expect(casts.length).toBeGreaterThan(1);
        expect(casts[0]!.from.x).toBeGreaterThanOrEqual(240);
        expect(casts[0]!.from.y).toBeCloseTo(240, 3);
        expect(casts[0]!.targetId).toBe(hero.id);
    });

    /** An edge much quicker than he is, for five seconds. After that it stands still. */
    const rush = (e: GameEngine) => () => setEdge(e, 200 + 120 * Math.min(e.gameTime, 5));
    const SLOW_BOSS = { boss: { x: 220, y: 240, speed: 46 }, hero: { x: 1150, y: 240 }, edgePx: 200 };

    it('he falls behind a dark that is quicker than he is, unless he can hurry', () => {
        const slow = fight(SLOW_BOSS);
        run(slow.engine, 5, rush(slow.engine));
        expect(800 - slow.boss.x).toBeGreaterThan(300);

        const quick = fight({ ...SLOW_BOSS, hurry: 3.5 });
        const follow = rush(quick.engine);
        run(quick.engine, 5, () => {
            follow();
            expect(quick.engine.getDarkEdge()!.atPx - quick.boss.x).toBeLessThan(60);
        });
        run(quick.engine, 2);
        expect(quick.boss.x).toBeGreaterThanOrEqual(800 + BAND.minPx - 2);
    });

    it('he is as slow as ever again once he is back in his place', () => {
        const { engine, boss, hero } = fight({ ...SLOW_BOSS, hurry: 3.5 });
        run(engine, 7, rush(engine));
        hero.y += 400;
        run(engine, 0.5);
        const y = boss.y;
        run(engine, 1);
        expect(boss.y - y).toBeGreaterThan(40);
        expect(boss.y - y).toBeLessThan(50);
    });

    it('he goes ahead to where he waits for the dark, past a wall, and moves on with it from there', () => {
        const { engine, boss } = fight({ ...SLOW_BOSS, hurry: 3.5, waitsAtPx: 620 });
        buildWall(engine, [4, 5]);
        run(engine, 4);
        expectAt(boss, 620, 240);
        run(engine, 2);
        expectAt(boss, 620, 240);
        setEdge(engine, 700);
        run(engine, 3);
        expect(boss.x).toBeGreaterThanOrEqual(700 + BAND.minPx - 2);
    });

    it('a battle saved while he hurries goes on exactly as if it had not been', () => {
        const { engine, boss } = fight({ ...SLOW_BOSS, hurry: 3.5 });
        run(engine, 2, rush(engine));
        expect(boss.walkIntent?.pace).toBe(3.5);
        const json = JSON.parse(JSON.stringify(engine.toJSON()));
        const restored = GameEngine.fromJSON(json, TINY_BATTLE_PLAYER_ID, engine.terrainManager, { inferMissingOrderPause: false });
        engines.push(restored);
        run(engine, 2, rush(engine));
        run(restored, 2, rush(restored));
        expect(restored.getUnit(boss.id)!.x).toBeCloseTo(boss.x, 3);
    });

    it('he casts all the same when he does not get out in time, or when there is no way out', () => {
        const slow = fight({
            boss: { x: 200, y: 240, speed: 10 },
            hero: { x: 900, y: 240 },
            edgePx: 400,
            loop: [{ cast: AIMED }],
        });
        run(slow.engine, 5);
        expect(slow.casts.length).toBeGreaterThan(0);
        expect(slow.casts[0]!.time).toBeGreaterThan(3.9);

        const allDark = fight({
            boss: { x: 200, y: 240 },
            hero: { x: 900, y: 240 },
            edgePx: 5000,
            loop: [{ cast: AIMED }],
        });
        run(allDark.engine, 1);
        expect(allDark.casts.length).toBeGreaterThan(1);
    });
});

it('a boss nobody can touch plays its script, aims and keeps its place like any other', () => {
    const { engine, boss, hero, casts } = fight({
        boss: { x: 300, y: 240 },
        hero: { x: 900, y: 400 },
        edgePx: 100,
        loop: [{ cast: AIMED }, { stalk: 2 }],
        intangible: true,
    });
    run(engine, 5);
    expect(casts.length).toBeGreaterThan(1);
    expect(new Set(casts.map((c) => c.targetId))).toEqual(new Set([hero.id]));
    expectAt(boss, 100 + BAND.maxPx, hero.y);
    expect(boss.takeDamage(50, hero.id, engine.eventBus)).toBe(0);
});

it('a battle saved while he follows the edge goes on exactly as if it had not been', () => {
    const { engine, boss } = fight({ boss: { x: 200, y: 240, speed: 46 }, hero: { x: 1100, y: 500 }, edgePx: 100 });
    const follow = (e: GameEngine) => () => setEdge(e, 100 + 30 * e.gameTime);
    run(engine, 2, follow(engine));
    const json = JSON.parse(JSON.stringify(engine.toJSON()));
    const restored = GameEngine.fromJSON(json, TINY_BATTLE_PLAYER_ID, engine.terrainManager, {
        inferMissingOrderPause: false,
    });
    engines.push(restored);
    expect(restored.getDarkEdge()).toEqual(engine.getDarkEdge());

    run(engine, 6, follow(engine));
    run(restored, 6, follow(restored));
    const again = restored.getUnit(boss.id)!;
    expect(boss.x).toBeGreaterThan(300);
    expect(again.x).toBeCloseTo(boss.x, 3);
    expect(again.y).toBeCloseTo(boss.y, 3);
});
