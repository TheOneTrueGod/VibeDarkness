import '../../../abilities/AbilityRegistry';
import { describe, expect, it, vi } from 'vitest';
import { RockSlideAbility_0537 } from './0537Ability';
import { ImpactWallAbility_0538 } from '../0538_ImpactWall/0538Ability';
import { applyLockedAbilityModes } from '../../../storylines/BaseMissionDef';
import { getAvailableModes, resolveEffectiveMode } from '../../../abilities/resolveAbilityMode';
import { EARTH_SPELL_CIRCLE_EFFECT_TYPE } from '../../../game/effect_defs/spellCircleEffects';
import type { GameEngine } from '../../../game/GameEngine';
import { Unit } from '../../../game/units/Unit';
import type { Projectile } from '../../../game/projectiles/Projectile';
import { executeUnitAbility } from '../../../game/units/unitAbilityLifecycle';
import { TerrainType } from '../../../terrain/TerrainType';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { createTargetDummyAtWorld } from '../../../testing/fixtures/targetDummies';
import { initializeAbilityRuntimeForUnit } from '../../../abilities/abilityUses';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import {
    earthCoreRockSlideScenario,
    ROCK_SLIDE_SCENARIO_ROCK_TILE,
    ROCK_SLIDE_SCENARIO_LANDING_TILE,
} from '../../../testing/scenarios/abilities/earthCoreScenarios';
import {
    ROCK_SLIDE_AIM_START,
    ROCK_SLIDE_AIM_END,
    ROCK_SLIDE_PICK_END,
    ROCK_SLIDE_SPAWN_TIME,
    ROCK_SLIDE_LAUNCH_TIME,
    ROCK_SLIDE_CAST_TIME,
    ROCK_SLIDE_DAMAGE,
    IMPACT_WALL_DAMAGE,
    IMPACT_WALL_MAX_USES,
    IMPACT_WALL_ROCK_COST,
    ROCK_SLIDE_MAX_USES,
    ROCK_SLIDE_ROCK_COST,
    ROCK_SLIDE_TRAVEL_TILES,
    ROCK_SLIDE_SLIDE_END_TIME,
    STONE_WALL_LENGTH,
} from '../earthCoreConstants';
import { getUnitEffectiveSpeed } from '../../../game/units/unitAbilityQueries';
import { Rock } from '../../../resources/Rock';
import {
    isSlideSpawnTile,
    resolveRockTile,
    resolveSlideDirection,
} from './rockSlideHelpers';
import { snapAdjacentCardinalTile, tileCentre } from '../../../abilities/tileAreaHelpers';
import {
    buildTinyBattleEngine,
    placePlayerAndDummy,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';

const SPAWN_TILE = { col: 4, row: 5 };

/** Rock Slide costs rock: give the local player exactly one cast's worth. */
function stockRockSlideCost(engine: GameEngine): void {
    const rock = new Rock();
    engine.getLocalPlayerUnit()!.attachResource(rock, engine.eventBus);
    rock.add(ROCK_SLIDE_ROCK_COST);
}

function setup(): { engine: GameEngine; player: Unit; start: number } {
    const engine = earthCoreRockSlideScenario.buildEngine() as GameEngine;
    for (const order of earthCoreRockSlideScenario.getInitialOrders(engine)) {
        engine.state.orderMgr.applyOrder(order);
    }
    // The order starts the cast on the first stepped tick.
    engine.stepSimulationFixedTicks(1);
    const player = engine.getLocalPlayerUnit()!;
    const active = player.activeAbilities.find((a) => a.abilityId === '0537');
    expect(active).toBeTruthy();
    return { engine, player, start: active!.startTime };
}

function tick(engine: GameEngine): void {
    resolveParallelOrderPause(engine);
    engine.stepSimulationFixedTicks(1);
}

/** Step until the cast has run for `seconds`. */
function stepToElapsed(engine: GameEngine, start: number, seconds: number): void {
    let guard = 0;
    while (engine.gameTime - start < seconds && guard++ < 1000) tick(engine);
}

function liveProjectiles(engine: GameEngine) {
    return engine.projectiles.filter((p) => p.active);
}

function terrain(engine: GameEngine, col: number, row: number): TerrainType {
    return engine.terrainManager!.getEffectiveTerrainType(col, row);
}

/** A pixel pick at the centre of a tile, shaped like a player click. */
function pixelAt(col: number, row: number) {
    return {
        type: 'pixel' as const,
        position: { x: (col + 0.5) * CELL_SIZE, y: (row + 0.5) * CELL_SIZE },
    };
}

describe('Rock Slide (0537) timeline', () => {
    it('plays the steps in order and the caster stays put until the slide', () => {
        const { engine, player, start } = setup();
        const startPos = { x: player.x, y: player.y };
        const { col, row } = ROCK_SLIDE_SCENARIO_ROCK_TILE;

        stepToElapsed(engine, start, ROCK_SLIDE_AIM_START - 0.05);
        expect(terrain(engine, col, row)).toBe(TerrainType.Rock);
        expect(liveProjectiles(engine)).toHaveLength(0);

        stepToElapsed(engine, start, ROCK_SLIDE_AIM_START + 0.05);
        expect(terrain(engine, col, row)).toBe(TerrainType.Gravel);
        expect(liveProjectiles(engine)).toHaveLength(0);

        stepToElapsed(engine, start, ROCK_SLIDE_SPAWN_TIME + 0.05);
        const held = liveProjectiles(engine);
        expect(held).toHaveLength(1);
        expect(held[0]!.projectileType).toBe('rock_slide');
        expect(held[0]!.isHeld).toBe(true);
        expect(held[0]!.heldBy).toEqual({ unitId: player.id, abilityId: '0537' });
        expect(held[0]!.x).toBeCloseTo((SPAWN_TILE.col + 0.5) * CELL_SIZE);
        expect(held[0]!.y).toBeCloseTo((SPAWN_TILE.row + 0.5) * CELL_SIZE);
        expect(player.x).toBe(startPos.x);
        expect(player.y).toBe(startPos.y);

        stepToElapsed(engine, start, ROCK_SLIDE_LAUNCH_TIME + 0.05);
        const flying = liveProjectiles(engine)[0]!;
        expect(flying.isHeld).toBe(false);
        expect(flying.velocityX).toBeGreaterThan(0);
        expect(flying.x).toBeGreaterThan((SPAWN_TILE.col + 0.5) * CELL_SIZE);
        expect(flying.velocityY).toBe(0);
    });

    it('draws a light Earth spell circle in two parts: one landing as the rock breaks, one as it appears', () => {
        const { engine, player, start } = setup();
        stepToElapsed(engine, start, ROCK_SLIDE_SPAWN_TIME + 0.05);
        const circles = engine.state.effectManager.effects.filter(
            (e) => e.effectType === EARTH_SPELL_CIRCLE_EFFECT_TYPE && e.ownerActorId === player.id,
        );
        expect(circles).toHaveLength(2);
        const landsAfter = circles.map((e) => (e.effectData.castAt as number) * e.duration);
        expect(landsAfter[0]).toBeCloseTo(ROCK_SLIDE_AIM_START - ROCK_SLIDE_PICK_END, 2);
        expect(landsAfter[1]).toBeCloseTo(ROCK_SLIDE_SPAWN_TIME - ROCK_SLIDE_AIM_END, 2);
        for (const c of circles) expect(c.effectData.stoneCount).toBe(6);
    });

    it('costs rock to cast and banks none when the picked rock is destroyed', () => {
        expect(RockSlideAbility_0537.resourceCost).toEqual({ resourceId: 'rock', amount: ROCK_SLIDE_ROCK_COST });
        // The scenario stocks exactly the cost, so the cast has spent it all.
        const { engine, player, start } = setup();
        const rock = player.getResource('rock')!;
        const { col, row } = ROCK_SLIDE_SCENARIO_ROCK_TILE;
        expect(rock.current).toBe(0);

        stepToElapsed(engine, start, ROCK_SLIDE_AIM_START + 0.05);
        expect(terrain(engine, col, row)).toBe(TerrainType.Gravel);
        stepToElapsed(engine, start, ROCK_SLIDE_CAST_TIME + 0.2);
        expect(rock.current).toBe(0);
    });

    it('cannot be cast without enough rock', () => {
        const engine = earthCoreRockSlideScenario.buildEngine() as GameEngine;
        const player = engine.getLocalPlayerUnit()!;
        player.getResource('rock')!.spend(ROCK_SLIDE_ROCK_COST);
        for (const order of earthCoreRockSlideScenario.getInitialOrders(engine)) {
            engine.state.orderMgr.applyOrder(order);
        }
        engine.stepSimulationFixedTicks(2);
        expect(player.activeAbilities.some((a) => a.abilityId === '0537')).toBe(false);
        expect(terrain(engine, ROCK_SLIDE_SCENARIO_ROCK_TILE.col, ROCK_SLIDE_SCENARIO_ROCK_TILE.row)).toBe(TerrainType.Rock);
    });

    it('finishes after ~1.7s with the rock landed against the wall and the dummy hit once', () => {
        const { engine, start } = setup();
        stepToElapsed(engine, start, ROCK_SLIDE_CAST_TIME + 0.2);
        const dummy = engine.getUnit('target_dummy')!;
        expect(dummy.maxHp - dummy.hp).toBe(ROCK_SLIDE_DAMAGE);
        expect(terrain(engine, ROCK_SLIDE_SCENARIO_LANDING_TILE.col, ROCK_SLIDE_SCENARIO_LANDING_TILE.row)).toBe(TerrainType.Rock);
        expect(liveProjectiles(engine)).toHaveLength(0);
        expect(engine.getLocalPlayerUnit()!.activeAbilities.some((a) => a.abilityId === '0537')).toBe(false);
    });
});

describe('Rock Slide (0537) brick source', () => {
    it('picks brick without brick access, leaves it standing, and still launches the rock', () => {
        const engine = earthCoreRockSlideScenario.buildEngine() as GameEngine;
        const { col, row } = ROCK_SLIDE_SCENARIO_ROCK_TILE;
        engine.terrainManager!.grid.set(col, row, TerrainType.Brick);
        const player = engine.getLocalPlayerUnit()!;
        expect(engine.terrainManager!.canSourceAffectRockAt(col, row, player.id)).toBe(false);
        for (const order of earthCoreRockSlideScenario.getInitialOrders(engine)) {
            engine.state.orderMgr.applyOrder(order);
        }
        engine.stepSimulationFixedTicks(1);
        const start = player.activeAbilities.find((a) => a.abilityId === '0537')!.startTime;

        stepToElapsed(engine, start, ROCK_SLIDE_CAST_TIME + 0.2);

        expect(terrain(engine, col, row)).toBe(TerrainType.Brick);
        const dummy = engine.getUnit('target_dummy')!;
        expect(dummy.maxHp - dummy.hp).toBe(ROCK_SLIDE_DAMAGE);
        expect(terrain(engine, ROCK_SLIDE_SCENARIO_LANDING_TILE.col, ROCK_SLIDE_SCENARIO_LANDING_TILE.row)).toBe(TerrainType.Rock);
    });
});

describe('Rock Slide (0537) interrupts', () => {
    it('interrupted after the rock is destroyed (before the projectile): rock stays destroyed, nothing spawns', () => {
        const { engine, player, start } = setup();
        stepToElapsed(engine, start, ROCK_SLIDE_AIM_START + 0.1);
        engine.interruptUnitAndRefundAbilities(player);
        stepToElapsed(engine, start, ROCK_SLIDE_CAST_TIME);
        const { col, row } = ROCK_SLIDE_SCENARIO_ROCK_TILE;
        expect(terrain(engine, col, row)).toBe(TerrainType.Gravel);
        expect(engine.projectiles).toHaveLength(0);
        const dummy = engine.getUnit('target_dummy')!;
        expect(dummy.hp).toBe(dummy.maxHp);
    });

    it('interrupted after the projectile spawns but before it launches: tile becomes rock, projectile deleted and never moves', () => {
        const { engine, player, start } = setup();
        stepToElapsed(engine, start, ROCK_SLIDE_SPAWN_TIME + 0.05);
        expect(liveProjectiles(engine)).toHaveLength(1);
        expect(terrain(engine, SPAWN_TILE.col, SPAWN_TILE.row)).not.toBe(TerrainType.Rock);

        engine.interruptUnitAndRefundAbilities(player);
        expect(liveProjectiles(engine)).toHaveLength(0);
        expect(terrain(engine, SPAWN_TILE.col, SPAWN_TILE.row)).toBe(TerrainType.Rock);

        stepToElapsed(engine, start, ROCK_SLIDE_CAST_TIME + 0.3);
        expect(engine.projectiles.filter((p) => p.active)).toHaveLength(0);
        const dummy = engine.getUnit('target_dummy')!;
        expect(dummy.hp).toBe(dummy.maxHp);
    });

    it('interrupted after launch: the projectile still flies, hits and lands', () => {
        const { engine, player, start } = setup();
        stepToElapsed(engine, start, ROCK_SLIDE_LAUNCH_TIME + 0.05);
        engine.interruptUnitAndRefundAbilities(player);
        stepToElapsed(engine, start, ROCK_SLIDE_CAST_TIME + 0.3);
        const dummy = engine.getUnit('target_dummy')!;
        expect(dummy.maxHp - dummy.hp).toBe(ROCK_SLIDE_DAMAGE);
        expect(terrain(engine, ROCK_SLIDE_SCENARIO_LANDING_TILE.col, ROCK_SLIDE_SCENARIO_LANDING_TILE.row)).toBe(TerrainType.Rock);
    });

    it('interrupted during cooldown: the cast ends immediately instead of running out the cooldown', () => {
        const { engine, player, start } = setup();
        stepToElapsed(engine, start, 1.1);
        expect(player.activeAbilities.some((a) => a.abilityId === '0537')).toBe(true);
        engine.interruptUnitAndRefundAbilities(player);
        expect(player.activeAbilities.some((a) => a.abilityId === '0537')).toBe(false);
    });

    it('a same-id recast while the rock is held puts the rock back on the spawn tile and removes the projectile', () => {
        const { engine, player, start } = setup();
        stepToElapsed(engine, start, ROCK_SLIDE_SPAWN_TIME + 0.05);
        expect(liveProjectiles(engine)).toHaveLength(1);

        // The first cast used one use and its rock; top both up so the recast is legal.
        const runtime = player.abilityRuntime['0537'];
        if (runtime) runtime.currentUses = Math.max(runtime.currentUses, 1);
        player.getResource('rock')!.add(ROCK_SLIDE_ROCK_COST);
        executeUnitAbility(player, RockSlideAbility_0537, [], engine);

        expect(liveProjectiles(engine)).toHaveLength(0);
        expect(terrain(engine, SPAWN_TILE.col, SPAWN_TILE.row)).toBe(TerrainType.Rock);
    });
});

describe('Rock Slide (0537) interactive targeting', () => {
    it('pauses for the direction only after the picked rock is already rubble, then the punch resumes with the pick', () => {
        const engine = earthCoreRockSlideScenario.buildEngine() as GameEngine;
        const player = engine.getLocalPlayerUnit()!;
        const { col, row } = ROCK_SLIDE_SCENARIO_ROCK_TILE;

        executeUnitAbility(player, RockSlideAbility_0537, [], engine);
        const active = player.activeAbilities.find((a) => a.abilityId === '0537')!;
        // Interactive run: the rock is picked up front, the direction is not yet known.
        active.targetsByLabel = { Rock: pixelAt(col, row) };
        const start = active.startTime;

        let guard = 0;
        while (!engine.waitingForTargetInput && guard++ < 300) tick(engine);

        expect(engine.waitingForTargetInput?.label).toBe('Direction');
        expect(terrain(engine, col, row)).toBe(TerrainType.Gravel);
        expect(engine.gameTime - start).toBeGreaterThanOrEqual(ROCK_SLIDE_AIM_START - 1e-6);
        expect(engine.gameTime - start).toBeLessThan(ROCK_SLIDE_AIM_START + 0.05);

        // Answer the direction prompt the way the UI does, then the punch launches the held rock.
        engine.waitingForTargetInput = null;
        active.targetsByLabel = { Rock: pixelAt(col, row), Direction: pixelAt(SPAWN_TILE.col, SPAWN_TILE.row) };
        stepToElapsed(engine, start, ROCK_SLIDE_SPAWN_TIME + 0.05);
        const held = liveProjectiles(engine);
        expect(held).toHaveLength(1);
        expect(held[0]!.isHeld).toBe(true);
    });
});

describe('Rock Slide (0537) projectile hits', () => {
    function addDummy(engine: GameEngine, id: string, x: number, y: number): Unit {
        const dummy = createTargetDummyAtWorld(engine, x, y, { id });
        initializeAbilityRuntimeForUnit(dummy);
        engine.addUnit(dummy, 'initialGameSpawn');
        return dummy;
    }

    it('knocks units 45 degrees toward the side of the projectile they are on', () => {
        const { engine, start } = setup();
        const rowY = 5 * CELL_SIZE + CELL_SIZE / 2;
        const above = addDummy(engine, 'above', 5 * CELL_SIZE + 20, rowY - 8);
        const below = addDummy(engine, 'below', 6 * CELL_SIZE + 20, rowY + 8);
        const seen: Record<string, { x: number; y: number }> = {};
        let guard = 0;
        while (engine.gameTime - start < ROCK_SLIDE_CAST_TIME && guard++ < 400) {
            tick(engine);
            for (const u of [above, below]) {
                if (u.knockback && !seen[u.id]) seen[u.id] = { ...u.knockback.knockbackVector };
            }
        }
        const a = seen['above']!;
        const b = seen['below']!;
        expect(a).toBeTruthy();
        expect(b).toBeTruthy();
        // Travelling east: the unit above (smaller y) goes up-and-forward, the one below down-and-forward.
        expect(a.x).toBeGreaterThan(0);
        expect(a.y).toBeLessThan(0);
        expect(Math.abs(a.x)).toBeCloseTo(Math.abs(a.y), 3);
        expect(b.x).toBeGreaterThan(0);
        expect(b.y).toBeGreaterThan(0);
        expect(Math.abs(b.x)).toBeCloseTo(Math.abs(b.y), 3);
    });

    it('damages only the first 5 enemies but knocks back every enemy it touches', () => {
        const { engine, start } = setup();
        // The scenario dummy sits at tile 7; add six more in a column on tiles 5..8 so seven total are hit.
        const rowY = 5 * CELL_SIZE + CELL_SIZE / 2;
        const extras: Unit[] = [];
        for (let i = 0; i < 6; i++) {
            extras.push(addDummy(engine, `extra${i}`, (5 + (i % 4)) * CELL_SIZE + 5 + i, rowY + (i % 2 === 0 ? -6 : 6)));
        }
        const everyone = [engine.getUnit('target_dummy')!, ...extras];
        const knocked = new Set<string>();
        const hits: Array<{ targetUnitId: string; damage: number }> = [];
        engine.eventBus.on('projectile_hit', (d) => hits.push(d as { targetUnitId: string; damage: number }));
        let guard = 0;
        while (engine.gameTime - start < ROCK_SLIDE_CAST_TIME + 0.2 && guard++ < 500) {
            tick(engine);
            for (const u of everyone) if (u.knockback) knocked.add(u.id);
        }
        // Exactly five damaging hits (units may also take incidental knockback-collision damage).
        expect(hits).toHaveLength(5);
        for (const h of hits) expect(h.damage).toBe(ROCK_SLIDE_DAMAGE);
        expect(new Set(hits.map((h) => h.targetUnitId)).size).toBe(5);
        // ...but all seven units in the path were knocked back, including the two past the limit.
        expect(knocked.size).toBe(everyone.length);
    });
});

describe('Rock Slide (0537) terrain clearing', () => {
    it('scours ground effects on the spawn tile and along its path, but not beside it', () => {
        const { engine, start } = setup();
        const place = (id: string, col: number, row: number): void => {
            engine.terrainLayers.add({
                id,
                layer: 'ground',
                effectType: 'bramble_slow',
                placedAtGameTime: engine.gameTime,
                area: { type: 'cell', col, row },
                params: { slowMult: 0.5 },
            });
        };
        place('spawn', SPAWN_TILE.col, SPAWN_TILE.row);
        place('path-a', 6, 5);
        place('path-b', 7, 5);
        place('side', 6, 6);

        stepToElapsed(engine, start, ROCK_SLIDE_CAST_TIME + 0.2);

        const ground = (col: number, row: number) => engine.terrainLayers.getGroundEffectAt(col, row);
        expect(ground(SPAWN_TILE.col, SPAWN_TILE.row)).toBeNull();
        expect(ground(6, 5)).toBeNull();
        expect(ground(7, 5)).toBeNull();
        expect(ground(6, 6)?.id).toBe('side');
    });
});

describe('Rock Slide (0537) wall landing', () => {
    const DIRS = [
        { name: 'east', dc: 1, dr: 0 },
        { name: 'west', dc: -1, dr: 0 },
        { name: 'south', dc: 0, dr: 1 },
        { name: 'north', dc: 0, dr: -1 },
    ];
    const CASTER_TILE = { col: 10, row: 10 };
    const WALL_DISTANCE = 4;

    for (const dir of DIRS) {
        it(`punched ${dir.name} into a wall, it lands as rock on the tile in front of the wall`, () => {
            const engine = buildTinyBattleEngine({ gridW: 21, gridH: 21, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
            const grid = engine.terrainManager!.grid;
            const rock = { col: CASTER_TILE.col - 1, row: CASTER_TILE.row - 1 };
            grid.set(rock.col, rock.row, TerrainType.Rock);
            const wall = { col: CASTER_TILE.col + dir.dc * WALL_DISTANCE, row: CASTER_TILE.row + dir.dr * WALL_DISTANCE };
            // A wall line across the path, three tiles either side.
            for (let k = -3; k <= 3; k++) {
                grid.set(wall.col + (dir.dr !== 0 ? k : 0), wall.row + (dir.dc !== 0 ? k : 0), TerrainType.Rock);
            }
            placePlayerAndDummy(engine, {
                playerId: TINY_BATTLE_PLAYER_ID,
                playerWorld: tileCentre(CASTER_TILE),
                dummyWorld: tileCentre({ col: 1, row: 1 }),
                abilities: ['0537'],
            });
            stockRockSlideCost(engine);
            const player = engine.getLocalPlayerUnit()!;
            engine.state.orderMgr.applyOrder({
                unitId: player.id,
                abilityId: '0537',
                targets: [
                    pixelAt(rock.col, rock.row),
                    pixelAt(CASTER_TILE.col + dir.dc, CASTER_TILE.row + dir.dr),
                ],
                endTurn: true,
            });
            for (let i = 0; i < 240; i++) tick(engine);

            const inFront = { col: wall.col - dir.dc, row: wall.row - dir.dr };
            expect(liveProjectiles(engine)).toHaveLength(0);
            expect(terrain(engine, inFront.col, inFront.row)).toBe(TerrainType.Rock);
            // The tile before that is still open: the rock rested against the wall, not short of it.
            expect(terrain(engine, inFront.col - dir.dc, inFront.row - dir.dr)).not.toBe(TerrainType.Rock);
        });
    }
});

describe('Rock Slide (0537) water', () => {
    it.each([
        [TerrainType.ShallowWater, TerrainType.Gravel],
        [TerrainType.Water, TerrainType.Gravel],
        [TerrainType.DeepWater, TerrainType.ShallowWater],
    ])('slid into %s, the rock is lost and the first water tile becomes %s', (water, filled) => {
        const engine = buildTinyBattleEngine({ gridW: 21, gridH: 21, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
        const grid = engine.terrainManager!.grid;
        const casterTile = { col: 5, row: 10 };
        const rock = { col: casterTile.col - 1, row: casterTile.row - 1 };
        grid.set(rock.col, rock.row, TerrainType.Rock);
        // A 3-wide pond two tiles past the spawn tile (inside the 5-tile range).
        const firstWater = { col: casterTile.col + 3, row: casterTile.row };
        for (let c = 0; c < 3; c++) {
            for (let r = -1; r <= 1; r++) grid.set(firstWater.col + c, firstWater.row + r, water);
        }
        engine.terrainManager!.clearPathCache();
        placePlayerAndDummy(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            playerWorld: tileCentre(casterTile),
            dummyWorld: tileCentre({ col: 1, row: 1 }),
            abilities: ['0537'],
        });
        stockRockSlideCost(engine);
        const player = engine.getLocalPlayerUnit()!;
        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: '0537',
            targets: [pixelAt(rock.col, rock.row), pixelAt(casterTile.col + 1, casterTile.row)],
            endTurn: true,
        });
        for (let i = 0; i < 240; i++) tick(engine);

        expect(liveProjectiles(engine)).toHaveLength(0);
        expect(terrain(engine, firstWater.col, firstWater.row)).toBe(filled);
        expect(terrain(engine, firstWater.col + 1, firstWater.row)).toBe(water);
        // No rock anywhere along the path: it did not rest in front of the water.
        for (let c = casterTile.col + 1; c < firstWater.col; c++) {
            expect(terrain(engine, c, casterTile.row)).not.toBe(TerrainType.Rock);
        }
        engine.destroy();
    });
});

describe('Rock Slide (0537) pick validation', () => {
    const selectDefs = RockSlideAbility_0537.abilityTimings
        .map((t) => ('targetDef' in t ? t.targetDef : undefined))
        .filter((d) => d?.kind === 'select');
    const rockDef = selectDefs[0]!;
    const dirDef = selectDefs[1]!;
    if (rockDef.kind !== 'select' || dirDef.kind !== 'select') throw new Error('expected select defs');

    function world() {
        const engine = earthCoreRockSlideScenario.buildEngine() as GameEngine;
        return { engine, caster: engine.getLocalPlayerUnit()! };
    }

    it('declares the two interactive picks in order', () => {
        expect(rockDef.label).toBe('Rock');
        expect(dirDef.label).toBe('Direction');
    });

    it('rock pick: accepts rock tiles within 2, rejects empty ground', () => {
        const { engine, caster } = world();
        const ctx = (pick: ReturnType<typeof pixelAt>) => ({ caster, engine, pick, collectedTargets: {} });
        expect(rockDef.validatePick!(ctx(pixelAt(3, 3)))).toBe(true); // rock, 2 tiles up
        expect(rockDef.validatePick!(ctx(pixelAt(4, 5)))).toBe(false); // grass
    });

    it('rock pick: a player-made rock (floor layer) counts', () => {
        const { engine, caster } = world();
        engine.terrainManager!.createOrMarkRock(2, 5);
        expect(rockDef.validatePick!({ caster, engine, pick: pixelAt(2, 5), collectedTargets: {} })).toBe(true);
    });

    it('rock pick: far clicks clamp to within 2 tiles of the caster', () => {
        const tile = resolveRockTile({ x: 3.5 * CELL_SIZE, y: 5.5 * CELL_SIZE }, { x: 11.5 * CELL_SIZE, y: 5.5 * CELL_SIZE });
        expect(tile).toEqual({ col: 5, row: 5 });
    });

    it('direction pick: snaps to a cardinal neighbour and must not be rock', () => {
        const { engine, caster } = world();
        const ctx = (pick: ReturnType<typeof pixelAt>) => ({ caster, engine, pick, collectedTargets: {} });
        expect(dirDef.validatePick!(ctx(pixelAt(4, 5)))).toBe(true); // east, grass
        engine.terrainManager!.createOrMarkRock(4, 5);
        expect(dirDef.validatePick!(ctx(pixelAt(4, 5)))).toBe(false); // east now rock
        // A diagonal click snaps to the dominant axis (north here), which is still free.
        expect(resolveSlideDirection({ x: 3.5 * CELL_SIZE, y: 5.5 * CELL_SIZE }, { x: 4.4 * CELL_SIZE, y: 3.6 * CELL_SIZE }))
            .toMatchObject({ tile: { col: 3, row: 4 }, dirCol: 0, dirRow: -1 });
    });

    it('geometry helpers', () => {
        expect(snapAdjacentCardinalTile(100, 100, 100, 100)).toBeNull();
        const { engine } = world();
        const tm = engine.terrainManager!;
        expect(tm.isIntactRockAt(3, 3)).toBe(true);
        expect(tm.isIntactRockAt(-1, 3)).toBe(false);
        expect(isSlideSpawnTile(tm, { col: 4, row: 5 })).toBe(true);
        expect(isSlideSpawnTile(tm, { col: 3, row: 3 })).toBe(false);
    });
});

describe('Rock Slide (0537) range, damage and recovery tuning', () => {
    it('flies 5 tiles in the open, deals 12, and the cooldown ends shortly after it lands while the caster can move', () => {
        expect(ROCK_SLIDE_TRAVEL_TILES).toBe(5);
        expect(ROCK_SLIDE_DAMAGE).toBe(12);

        const engine = buildTinyBattleEngine({ gridW: 24, gridH: 21, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
        const casterTile = { col: 5, row: 10 };
        const rock = { col: casterTile.col - 1, row: casterTile.row - 1 };
        engine.terrainManager!.grid.set(rock.col, rock.row, TerrainType.Rock);
        placePlayerAndDummy(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            playerWorld: tileCentre(casterTile),
            dummyWorld: tileCentre({ col: casterTile.col + 3, row: casterTile.row }),
            abilities: ['0537'],
        });
        stockRockSlideCost(engine);
        const player = engine.getLocalPlayerUnit()!;
        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: '0537',
            targets: [pixelAt(rock.col, rock.row), pixelAt(casterTile.col + 1, casterTile.row)],
            endTurn: true,
        });
        engine.stepSimulationFixedTicks(1);
        const start = player.activeAbilities.find((a) => a.abilityId === '0537')!.startTime;

        let landedAt: number | null = null;
        let castEndedAt: number | null = null;
        let sawFullSpeedInCooldown = false;
        let guard = 0;
        while (castEndedAt === null && guard++ < 600) {
            tick(engine);
            const elapsed = engine.gameTime - start;
            const casting = player.activeAbilities.some((a) => a.abilityId === '0537');
            if (landedAt === null && elapsed > ROCK_SLIDE_LAUNCH_TIME && liveProjectiles(engine).length === 0) {
                landedAt = elapsed;
            }
            if (casting && elapsed > ROCK_SLIDE_SLIDE_END_TIME + 0.05) {
                if (getUnitEffectiveSpeed(player, engine.gameTime) === player.speed) sawFullSpeedInCooldown = true;
            }
            if (!casting) castEndedAt = elapsed;
        }

        // Spawn tile is next to the caster; the rock settles 5 tiles further on.
        const landing = { col: casterTile.col + 1 + ROCK_SLIDE_TRAVEL_TILES, row: casterTile.row };
        expect(terrain(engine, landing.col, landing.row)).toBe(TerrainType.Rock);
        expect(terrain(engine, landing.col + 1, landing.row)).not.toBe(TerrainType.Rock);

        const dummy = engine.getUnit('target_dummy')!;
        expect(dummy.maxHp - dummy.hp).toBe(12);

        // Recovery ends slightly after the full-range flight, not before it.
        expect(landedAt).not.toBeNull();
        expect(castEndedAt).not.toBeNull();
        expect(castEndedAt!).toBeGreaterThanOrEqual(landedAt!);
        expect(castEndedAt! - landedAt!).toBeLessThan(0.3);
        expect(castEndedAt!).toBeCloseTo(ROCK_SLIDE_CAST_TIME, 1);

        // The caster is free to move during the cooldown.
        expect(sawFullSpeedInCooldown).toBe(true);
        engine.destroy();
    });
});

describe('Impact Wall (0538)', () => {
    const IMPACT_ID = ImpactWallAbility_0538.id;

    function settleEngine() {
        const createOrMarkRock = vi.fn();
        const engine = {
            addEffect: () => {},
            terrainManager: { createOrMarkRock },
        };
        return { engine, createOrMarkRock };
    }

    function landed(col: number, row: number, velocityX: number, velocityY: number, water = false): Projectile {
        const { x, y } = tileCentre({ col, row });
        return {
            x,
            y,
            velocityX,
            velocityY,
            stoppedAtTerrain: water ? { col, row, terrainType: TerrainType.Water } : null,
        } as Projectile;
    }

    const caster = new Unit({
        x: 0, y: 0, hp: 100, speed: 100, teamId: 'player',
        ownerId: 'p1', characterId: 'player', name: 'c',
    });

    it('is its own card with its own cost and uses, and swaps to Rock Slide', () => {
        expect(ImpactWallAbility_0538.name).toBe('Impact Wall');
        expect(ImpactWallAbility_0538.resourceCost).toEqual({ resourceId: 'rock', amount: IMPACT_WALL_ROCK_COST });
        expect(ImpactWallAbility_0538.maxUses).toBe(IMPACT_WALL_MAX_USES);
        expect(RockSlideAbility_0537.resourceCost).toEqual({ resourceId: 'rock', amount: ROCK_SLIDE_ROCK_COST });
        expect(RockSlideAbility_0537.maxUses).toBe(ROCK_SLIDE_MAX_USES);
        const modes = ImpactWallAbility_0538.abilityModes!;
        expect(modes.defaultMode).toBe('wall');
        expect(modes.modeAbilityIds).toEqual({ slide: RockSlideAbility_0537.id });
        expect(modes.fallbackMode).toBe('slide');
        expect(modes.ownedCardModes).toEqual(['slide']);
        expect(RockSlideAbility_0537.abilityModes).toBeUndefined();
    });

    it('settles only the tile each rock stops on, for both cards', () => {
        for (const ability of [RockSlideAbility_0537, ImpactWallAbility_0538]) {
            const dry = settleEngine();
            ability.onProjectileExpired!(dry.engine, caster, landed(6, 5, 1, 0));
            expect(dry.createOrMarkRock.mock.calls).toEqual([[6, 5]]);

            const sunk = settleEngine();
            ability.onProjectileExpired!(sunk.engine, caster, landed(3, 4, 0, 1, true));
            expect(sunk.createOrMarkRock.mock.calls).toEqual([[3, 4]]);
        }
    });

    describe('in a live cast', () => {
        /**
         * The Rock Slide scenario with the Impact Wall card in the slot (Rock Slide owned, as after the
         * research replaced it). The scenario stocks one Rock Slide cost; `extraRock` tops it up.
         */
        function wallEngine(extraRock: number): { engine: GameEngine; player: Unit } {
            const engine = earthCoreRockSlideScenario.buildEngine() as GameEngine;
            const player = engine.getLocalPlayerUnit()!;
            player.abilities = [IMPACT_ID];
            initializeAbilityRuntimeForUnit(player);
            applyLockedAbilityModes(player, { abilityIds: [IMPACT_ID], replacedCardIds: [RockSlideAbility_0537.id] });
            if (extraRock > 0) player.getResource('rock')!.add(extraRock);
            return { engine, player };
        }

        /**
         * Orders the slot (the scenario's rock and direction picks) and returns the cast it started, with
         * each card's uses right after the order (the first stepped tick is round start, which refills them).
         */
        function castSlot(engine: GameEngine, player: Unit) {
            for (const order of earthCoreRockSlideScenario.getInitialOrders(engine)) {
                engine.state.orderMgr.applyOrder({ ...order, abilityId: IMPACT_ID });
            }
            const uses = (id: string) => player.abilityRuntime[id]?.currentUses;
            const usesAfterOrder = { slide: uses(RockSlideAbility_0537.id), wall: uses(IMPACT_ID) };
            engine.stepSimulationFixedTicks(1);
            return { active: player.activeAbilities[0], usesAfterOrder };
        }

        function walledSetup(extraRock = IMPACT_WALL_ROCK_COST - ROCK_SLIDE_ROCK_COST): { engine: GameEngine; player: Unit; start: number } {
            const { engine, player } = wallEngine(extraRock);
            const { active, usesAfterOrder } = castSlot(engine, player);
            expect(active?.abilityId).toBe(IMPACT_ID);
            // Its own uses, not Rock Slide's.
            expect(usesAfterOrder).toEqual({ slide: ROCK_SLIDE_MAX_USES, wall: IMPACT_WALL_MAX_USES - 1 });
            return { engine, player, start: active!.startTime };
        }

        it('has both modes when Rock Slide was owned', () => {
            const { player } = wallEngine(0);
            expect(getAvailableModes(player, ImpactWallAbility_0538)).toEqual(['slide', 'wall']);
        });

        it('falls back to Rock Slide (its own cost and uses) when the wall cannot be paid for', () => {
            const { engine, player } = wallEngine(0);
            expect(resolveEffectiveMode(player, ImpactWallAbility_0538, 'wall')).toBe('slide');
            const { active, usesAfterOrder } = castSlot(engine, player);
            expect(active?.abilityId).toBe(RockSlideAbility_0537.id);
            expect(player.getResource('rock')!.current).toBe(0);
            expect(usesAfterOrder).toEqual({ slide: ROCK_SLIDE_MAX_USES - 1, wall: IMPACT_WALL_MAX_USES });
            engine.destroy();
        });

        function addDummy(engine: GameEngine, id: string, x: number, y: number): Unit {
            const dummy = createTargetDummyAtWorld(engine, x, y, { id });
            initializeAbilityRuntimeForUnit(dummy);
            engine.addUnit(dummy, 'initialGameSpawn');
            return dummy;
        }

        it('costs its own rock', () => {
            const { engine, player } = walledSetup();
            expect(player.getResource('rock')!.current).toBe(0);
            engine.destroy();
        });

        it('holds three rocks side by side across the slide and releases them together', () => {
            const { engine, start } = walledSetup();
            stepToElapsed(engine, start, ROCK_SLIDE_SPAWN_TIME + 0.05);
            const held = liveProjectiles(engine);
            expect(held).toHaveLength(STONE_WALL_LENGTH);
            expect(held.every((p) => p.isHeld)).toBe(true);
            expect(held.map((p) => `${Math.floor(p.x / CELL_SIZE)},${Math.floor(p.y / CELL_SIZE)}`).sort())
                .toEqual(['4,4', '4,5', '4,6']);

            stepToElapsed(engine, start, ROCK_SLIDE_LAUNCH_TIME + 0.05);
            const flying = liveProjectiles(engine);
            expect(flying).toHaveLength(STONE_WALL_LENGTH);
            for (const p of flying) {
                expect(p.isHeld).toBe(false);
                expect(p.velocityX).toBeGreaterThan(0);
                expect(p.velocityY).toBe(0);
            }
        });

        it('every rock deals the Impact Wall hit, each enemy is hit once, and each rock rests where it stops', () => {
            const { engine, start } = walledSetup();
            const north = addDummy(engine, 'north_lane', 6 * CELL_SIZE + 20, 4 * CELL_SIZE + 20);
            const south = addDummy(engine, 'south_lane', 6 * CELL_SIZE + 20, 6 * CELL_SIZE + 20);
            // On the line between the centre and south lanes: both rocks overlap it.
            const between = addDummy(engine, 'between', 5 * CELL_SIZE + 20, 6 * CELL_SIZE);
            const hits: Array<{ targetUnitId: string; damage: number }> = [];
            engine.eventBus.on('projectile_hit', (d) => hits.push(d as { targetUnitId: string; damage: number }));

            stepToElapsed(engine, start, ROCK_SLIDE_CAST_TIME + 0.3);

            const hitsOn = (id: string) => hits.filter((h) => h.targetUnitId === id);
            for (const id of [north.id, south.id, between.id, 'target_dummy']) {
                expect(hitsOn(id)).toHaveLength(1);
                expect(hitsOn(id)[0]!.damage).toBe(IMPACT_WALL_DAMAGE);
            }
            // The centre rock stops against the wall; the side rocks fly their full range.
            expect(terrain(engine, ROCK_SLIDE_SCENARIO_LANDING_TILE.col, ROCK_SLIDE_SCENARIO_LANDING_TILE.row)).toBe(TerrainType.Rock);
            const sideRest = 4 + ROCK_SLIDE_TRAVEL_TILES;
            expect(terrain(engine, sideRest, 4)).toBe(TerrainType.Rock);
            expect(terrain(engine, sideRest, 6)).toBe(TerrainType.Rock);
            expect(liveProjectiles(engine)).toHaveLength(0);
        });

        it('skips a side rock whose start tile is not open ground', () => {
            const { engine, start } = walledSetup();
            engine.terrainManager!.grid.set(4, 4, TerrainType.Rock);
            stepToElapsed(engine, start, ROCK_SLIDE_SPAWN_TIME + 0.05);
            expect(liveProjectiles(engine).map((p) => Math.floor(p.y / CELL_SIZE)).sort()).toEqual([5, 6]);
        });
    });
});
