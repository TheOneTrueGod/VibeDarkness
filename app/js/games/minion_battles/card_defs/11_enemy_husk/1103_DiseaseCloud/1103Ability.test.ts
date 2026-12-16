/**
 * Husk Disease Cloud: three lobs fired in a V (target, plus one either side landing behind it). Each landing
 * leaves a 2x2 patch of miasma and deals no damage. Windup and in-flight
 * previews telegraph the arcs and the exact gas tiles (Thornbinder Bramble pattern).
 */
import { describe, expect, it } from 'vitest';
import { EventBus } from '../../../game/EventBus';
import { TerrainLayerManager } from '../../../game/TerrainLayerManager';
import { Unit } from '../../../game/units/Unit';
import type { EngineContext } from '../../../game/EngineContext';
import type { AbilityEngineContext } from '../../../abilities/AbilityEngineContext';
import type { CastBehaviourSetupContext } from '../../../abilities/castBehaviourTypes';
import type { IAbilityPreviewGraphics } from '../../../abilities/Ability';
import type { ActiveAbility } from '../../../game/types';
import { Projectile } from '../../../game/projectiles/Projectile';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { MIASMA_EFFECT_TYPE } from '../../../game/terrainEffects/terrainEffectDefs';
import { ENEMY_HUSK } from '../../../constants/enemyConstants';
import { resolveVSpread } from '../../../abilities/projectileLine';
import { getEffectiveCastBehaviours, isAbilityTimingInterval } from '../../../abilities/abilityTimings';
import { getWindupMovementMultiplier, WINDUP_MOVEMENT_MULTIPLIERS } from '../../../abilities/windupMovement';
import { worldToTile } from '../../../abilities/tileAreaHelpers';
import '../../../abilities/AbilityRegistry';
import {
    consumeAbilityUse,
    getAbilityUseConfig,
    initializeAbilityRuntimeForUnit,
    QUARTER_ROUND_CHARGES_PER_ROUND,
} from '../../../abilities/abilityUses';
import { FIXED_DT, ROUND_DURATION } from '../../../game/gameConstants';
import type { GameEngine } from '../../../game/GameEngine';
import { createUnitFromSpawnConfig } from '../../../game/units/index';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../../testing/harness/buildTinyBattleEngine';
import {
    DISEASE_CLOUD_ABILITY_ID,
    DISEASE_CLOUD_ANGLE_RAD,
    DISEASE_CLOUD_BEHIND_DISTANCE,
    DISEASE_CLOUD_COOLDOWN_SEC,
    DISEASE_CLOUD_DURATION_SEC,
    DISEASE_CLOUD_PROJECTILE_COUNT,
    DISEASE_CLOUD_WINDUP_SEC,
    DiseaseCloudAbility,
    resolveDiseaseCloudImpactCells,
    resolveDiseaseCloudLandings,
} from './1103Ability';

function makeGraphicsRecorder(): IAbilityPreviewGraphics & {
    circles: { x: number; y: number; radius: number }[];
    lineToCalls: number;
    filledTiles: Set<string>;
} {
    const circles: { x: number; y: number; radius: number }[] = [];
    const filledTiles = new Set<string>();
    let lineToCalls = 0;
    let lastMove = { x: 0, y: 0 };
    return {
        circles,
        filledTiles,
        get lineToCalls() { return lineToCalls; },
        clear: () => {},
        moveTo: (x, y) => { lastMove = { x, y }; },
        lineTo: () => { lineToCalls += 1; },
        circle: (x, y, radius) => { circles.push({ x, y, radius }); },
        fill: () => { filledTiles.add(`${Math.round(lastMove.x / CELL_SIZE)},${Math.round(lastMove.y / CELL_SIZE)}`); },
        stroke: () => {},
    };
}

function keysOf(cells: { col: number; row: number }[]): Set<string> {
    return new Set(cells.map((c) => `${c.col},${c.row}`));
}

/** Heading-only speed for reconstructing landings in the in-flight preview test. */
const PROJECTILE_SPEED_FOR_TEST = 180;

function makeUnit(id: string, teamId: 'enemy' | 'player', x: number, y: number): Unit {
    return new Unit({
        id,
        x,
        y,
        hp: 50,
        maxHp: 50,
        speed: 40,
        teamId,
        ownerId: teamId === 'enemy' ? 'ai' : 'p1',
        characterId: teamId === 'enemy' ? 'husk' : 'warrior',
        name: id,
        abilities: teamId === 'enemy' ? [...ENEMY_HUSK.abilities] : [],
        radius: 16,
    });
}

function makeEngine(units: Unit[], rng = 0) {
    const projectiles: Projectile[] = [];
    const engine = {
        gameTime: 3,
        units,
        projectiles,
        terrainLayers: new TerrainLayerManager(),
        terrainManager: null,
        eventBus: new EventBus(),
        addEffect: () => {},
        addProjectile: (p: Projectile) => projectiles.push(p),
        getUnit: (id: string) => units.find((u) => u.id === id),
        generateRandomInteger: (min: number) => min + rng,
    };
    return { engine, projectiles };
}

function launch(husk: Unit, aim: { x: number; y: number }, engine: unknown): void {
    const interval = DiseaseCloudAbility.abilityTimings!.find((t) => 'id' in t && t.id === 'launch')!;
    const entry = getEffectiveCastBehaviours(interval as never)![0];
    const target = { type: 'pixel' as const, position: aim };
    entry.behaviour.onSetup!({
        caster: husk,
        abilityId: DISEASE_CLOUD_ABILITY_ID,
        target,
        allTargets: [target],
        castPayload: undefined,
        behaviourPayload: undefined,
        setBehaviourPayload: () => {},
        engine: engine as AbilityEngineContext,
    } as CastBehaviourSetupContext);
}

/** Where a straight-flying projectile comes to rest. */
function landingOf(p: Projectile): { x: number; y: number } {
    const speed = Math.hypot(p.velocityX, p.velocityY);
    return {
        x: p.x + (p.velocityX / speed) * p.maxDistance,
        y: p.y + (p.velocityY / speed) * p.maxDistance,
    };
}

describe('resolveVSpread', () => {
    it('lands one shot on the aim and one each side ending behind it', () => {
        const pts = resolveVSpread({ x: 0, y: 0 }, { x: 200, y: 0 }, {
            angleRad: Math.PI / 6,
            behindDistance: 100,
        });
        expect(pts).toHaveLength(3);
        const [left, centre, right] = pts;
        expect(centre).toEqual({ x: 200, y: 0 });
        // Outer shots are 300px out, fanned 30 degrees either way: further than the target, mirrored in y.
        expect(Math.hypot(left!.x, left!.y)).toBeCloseTo(300);
        expect(left!.x).toBeGreaterThan(200);
        expect(left!.y).toBeLessThan(0);
        expect(right!.x).toBeCloseTo(left!.x);
        expect(right!.y).toBeCloseTo(-left!.y);
    });

    it('drops landings inside minDistance', () => {
        const pts = resolveVSpread({ x: 0, y: 0 }, { x: 10, y: 0 }, {
            angleRad: 0.3,
            behindDistance: 10,
            minDistance: 15,
        });
        expect(pts).toHaveLength(2);
    });
});

describe('Husk Disease Cloud (1103)', () => {
    it('is on the Husk spawn template', () => {
        expect(ENEMY_HUSK.abilities).toContain(DISEASE_CLOUD_ABILITY_ID);
    });

    it('recovers in half a second and is heavily slowed only until the globs launch', () => {
        const cooldown = DiseaseCloudAbility.abilityTimings!.filter(isAbilityTimingInterval).find((t) => t.id === 'cooldown')!;
        expect(cooldown.end - cooldown.start).toBe(DISEASE_CLOUD_COOLDOWN_SEC);
        expect(DiseaseCloudAbility.windupMovement).toBe('heavy');
        const launchAt = DiseaseCloudAbility.prefireTime;
        expect(getWindupMovementMultiplier(DiseaseCloudAbility, launchAt - 0.01)).toBe(
            WINDUP_MOVEMENT_MULTIPLIERS.heavy,
        );
        // The penalty ends when the globs leave. The gas they leave behind does not slow the Husk.
        expect(getWindupMovementMultiplier(DiseaseCloudAbility, launchAt)).toBe(WINDUP_MOVEMENT_MULTIPLIERS.swift);
        expect(getWindupMovementMultiplier(DiseaseCloudAbility, launchAt + DISEASE_CLOUD_DURATION_SEC)).toBe(
            WINDUP_MOVEMENT_MULTIPLIERS.swift,
        );
    });

    it('fires three projectiles in a V: one at the target, two landing behind it either side', () => {
        const husk = makeUnit('husk1', 'enemy', CELL_SIZE * 5.5, CELL_SIZE * 5.5);
        const { engine, projectiles } = makeEngine([husk]);
        const aim = { x: husk.x + CELL_SIZE * 5, y: husk.y };
        launch(husk, aim, engine);

        expect(projectiles).toHaveLength(DISEASE_CLOUD_PROJECTILE_COUNT);
        const [left, centre, right] = projectiles.map(landingOf);
        const aimDist = Math.hypot(aim.x - husk.x, aim.y - husk.y);
        expect(centre!.x).toBeCloseTo(aim.x);
        expect(centre!.y).toBeCloseTo(aim.y);
        for (const outer of [left!, right!]) {
            expect(Math.hypot(outer.x - husk.x, outer.y - husk.y)).toBeCloseTo(
                aimDist + DISEASE_CLOUD_BEHIND_DISTANCE,
            );
            // Behind the target (further along the aim direction) and off to the side.
            expect(outer.x).toBeGreaterThan(aim.x);
        }
        expect(left!.y).toBeLessThan(aim.y);
        expect(right!.y).toBeGreaterThan(aim.y);
        expect(Math.atan2(right!.y - husk.y, right!.x - husk.x)).toBeCloseTo(DISEASE_CLOUD_ANGLE_RAD);
    });

    it('on landing leaves a 2x2 miasma patch around the nearest grid corner and deals no damage', () => {
        const husk = makeUnit('husk1', 'enemy', CELL_SIZE * 2.5, CELL_SIZE * 2.5);
        const victim = makeUnit('p1', 'player', CELL_SIZE * 10.5, CELL_SIZE * 10.5);
        const bystander = makeUnit('p2', 'player', CELL_SIZE * 13.5, CELL_SIZE * 10.5);
        const ally = makeUnit('husk2', 'enemy', CELL_SIZE * 11.5, CELL_SIZE * 9.5);
        const { engine } = makeEngine([husk, victim, bystander, ally]);

        // Nearest grid corner is (11, 11): the patch is cols 10-11, rows 10-11.
        const projectile = new Projectile({
            x: CELL_SIZE * 10.8,
            y: CELL_SIZE * 10.7,
            velocityX: 0,
            velocityY: 0,
            damage: 0,
            sourceTeamId: 'enemy',
            sourceUnitId: husk.id,
            sourceAbilityId: DISEASE_CLOUD_ABILITY_ID,
            maxDistance: 0,
        });
        DiseaseCloudAbility.onProjectileExpired!(engine as unknown as EngineContext, husk, projectile);

        expect(victim.hp).toBe(50);
        expect(bystander.hp).toBe(50);
        expect(ally.hp).toBe(50);

        expect(engine.terrainLayers.allEffects.size).toBe(4);
        for (let row = 10; row <= 11; row++) {
            for (let col = 10; col <= 11; col++) {
                const rec = engine.terrainLayers.getAirEffectAt(col, row);
                expect(rec?.effectType).toBe(MIASMA_EFFECT_TYPE);
                expect(rec?.ownerUnitId).toBe('husk1');
                expect(rec?.expiresAtGameTime).toBe(3 + DISEASE_CLOUD_DURATION_SEC);
            }
        }
    });
});

describe('Husk Disease Cloud renderActivePreview (pre-launch windup)', () => {
    it('draws arcs and the exact gas tiles during windup, and nothing once launched', () => {
        const husk = makeUnit('husk1', 'enemy', CELL_SIZE * 5.5, CELL_SIZE * 5.5);
        const aim = { x: husk.x + CELL_SIZE * 5, y: husk.y };
        const activeAbility: ActiveAbility = {
            abilityId: DISEASE_CLOUD_ABILITY_ID,
            startTime: 0,
            targets: [{ type: 'pixel', position: aim }],
        };
        const landings = resolveDiseaseCloudLandings({ x: husk.x, y: husk.y }, aim);
        const expectedTiles = keysOf(landings.flatMap(resolveDiseaseCloudImpactCells));

        const duringWindup = makeGraphicsRecorder();
        DiseaseCloudAbility.renderActivePreview!(
            duringWindup,
            husk,
            activeAbility,
            DISEASE_CLOUD_WINDUP_SEC / 2,
        );
        expect(duringWindup.lineToCalls).toBeGreaterThan(0);
        expect(duringWindup.circles.length).toBe(0);
        expect(duringWindup.filledTiles).toEqual(expectedTiles);

        const afterLaunch = makeGraphicsRecorder();
        DiseaseCloudAbility.renderActivePreview!(
            afterLaunch,
            husk,
            activeAbility,
            DISEASE_CLOUD_WINDUP_SEC + 0.01,
        );
        expect(afterLaunch.lineToCalls).toBe(0);
        expect(afterLaunch.filledTiles.size).toBe(0);
    });
});

describe('Husk Disease Cloud renderProjectilePreview (in-flight)', () => {
    it('telegraphs the 2x2 around the reconstructed landing, not the projectile position', () => {
        const originX = CELL_SIZE * 5.5;
        const originY = CELL_SIZE * 5.5;
        const maxDistance = CELL_SIZE * 5;
        const traveled = maxDistance / 2;
        const proj = new Projectile({
            x: originX + traveled,
            y: originY,
            velocityX: PROJECTILE_SPEED_FOR_TEST,
            velocityY: 0,
            damage: 0,
            sourceTeamId: 'enemy',
            sourceUnitId: 'husk1',
            sourceAbilityId: DISEASE_CLOUD_ABILITY_ID,
            maxDistance,
        });
        proj.distanceTraveled = traveled;

        const gr = makeGraphicsRecorder();
        DiseaseCloudAbility.renderProjectilePreview!(gr, proj, 0);

        const landing = { x: originX + maxDistance, y: originY };
        expect(gr.filledTiles).toEqual(keysOf(resolveDiseaseCloudImpactCells(landing)));
        const landingTile = worldToTile(landing.x, landing.y);
        expect(gr.filledTiles.has(`${landingTile.col},${landingTile.row}`)).toBe(true);
    });
});

describe('Husk Disease Cloud pacing', () => {
    const QUARTER = ROUND_DURATION / QUARTER_ROUND_CHARGES_PER_ROUND;

    function stepTo(engine: GameEngine, seconds: number): void {
        for (let guard = 0; engine.gameTime < seconds; guard++) {
            if (guard > 100_000) throw new Error(`engine stuck at t=${engine.gameTime}`);
            engine.waitingForOrders = null;
            engine.isPaused = false;
            (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
        }
    }

    function battleWithHusk(): { engine: GameEngine; husk: Unit } {
        const engine = buildTinyBattleEngine({ gridW: 6, gridH: 6, localPlayerId: TINY_BATTLE_PLAYER_ID });
        spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, x: 220, y: 220, abilities: [] });
        const husk = createUnitFromSpawnConfig(
            {
                id: 'husk',
                characterId: 'husk',
                name: 'Husk',
                x: 100,
                y: 100,
                teamId: 'enemy',
                ownerId: 'ai',
                abilities: [DISEASE_CLOUD_ABILITY_ID],
                unitAITreeId: 'static_test_no_ai',
                aiSettings: { minRange: 0, maxRange: 0 },
            },
            engine.eventBus,
            engine,
        );
        engine.addUnit(husk, 'initialGameSpawn');
        initializeAbilityRuntimeForUnit(husk);
        return { engine, husk };
    }

    const usesOf = (unit: Unit) => unit.abilityRuntime[DISEASE_CLOUD_ABILITY_ID]?.currentUses ?? 0;
    const spendAll = (unit: Unit) => {
        let spent = 0;
        while (consumeAbilityUse(unit, DISEASE_CLOUD_ABILITY_ID)) spent++;
        return spent;
    };

    it('does not refill at round start', () => {
        expect(getAbilityUseConfig(DISEASE_CLOUD_ABILITY_ID).refillsEachRound).toBe(false);
    });

    it('gets one use back per half round, not a full refill each round', () => {
        const { engine, husk } = battleWithHusk();
        stepTo(engine, FIXED_DT);
        expect(usesOf(husk)).toBe(DiseaseCloudAbility.maxUses);
        spendAll(husk);

        // Over each later round, exactly two uses come back, at most one per half round.
        for (let round = 0; round < 2; round++) {
            const start = round * ROUND_DURATION + QUARTER;
            stepTo(engine, start + 0.05);
            expect(spendAll(husk)).toBe(1);
            stepTo(engine, start + 2 * QUARTER - 0.05);
            expect(usesOf(husk)).toBe(0);
            stepTo(engine, start + 2 * QUARTER + 0.05);
            expect(spendAll(husk)).toBe(1);
            stepTo(engine, start + 4 * QUARTER - 0.05);
            expect(usesOf(husk)).toBe(0);
        }
    });
});
