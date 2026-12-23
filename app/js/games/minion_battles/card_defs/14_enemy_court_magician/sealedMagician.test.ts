/**
 * The sealed Court Magician and the crystals that act without him, on a full engine tick: he keeps crystals alive and
 * cannot be hit or moved, Crystal Burst (1408) fires one crystal's ring, and Crystal Glide (1409) carries one crystal
 * to a spot and strikes only what its landing reaches.
 */
import { describe, expect, it } from 'vitest';
import { GameEngine } from '../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../game/GameObject';
import { setBattleVariable } from '../../game/battleVariables';
import { Projectile } from '../../game/projectiles/Projectile';
import type { SerializedGameState } from '../../game/types';
import { createUnitFromSpawnConfig } from '../../game/units';
import type { Unit } from '../../game/units/Unit';
import { executeUnitAbility } from '../../game/units/unitAbilityLifecycle';
import { resolveAnchorChains } from '../../game/units/unitRenderOptions';
import { grantAbilityUses } from '../../abilities/abilityUses';
import { getAbility } from '../../abilities/AbilityRegistry';
import type { IAbilityPreviewGraphics } from '../../abilities/Ability';
import {
    ENEMY_COURT_CRYSTAL,
    ENEMY_COURT_MAGICIAN_SEALED,
    SEALED_MAGICIAN_BROKEN_VARIABLE,
} from '../../constants/enemyConstants';
import { knockbackCtxFromEngine, tryApplyKnockbackByTier } from '../../crowdControl/knockbackKeywords';
import { CircleHitbox } from '../../hitboxes';
import { CELL_SIZE, TerrainGrid } from '../../terrain/TerrainGrid';
import { TerrainManager } from '../../terrain/TerrainManager';
import { TerrainType } from '../../terrain/TerrainType';
import { resolveParallelOrderPause } from '../../testing/runner/SimulationRunner';
import { CARD_DEF_MAP } from '../index';
import { SHARD_NOVA_RING_COUNT } from './1402_ShardNova/1402Ability';
import { CRYSTAL_BURST_WINDUP_SEC } from './1408_CrystalBurst/1408Ability';
import {
    CRYSTAL_GLIDE_LAND_SEC,
    CRYSTAL_GLIDE_WARNING_SEC,
    readCrystalGlidePayload,
    setCrystalGlideStrike,
    type CrystalGlideStrike,
} from './1409_CrystalGlide/1409Ability';
import {
    COURT_CRYSTAL_ID,
    CRYSTAL_BURST_ABILITY_ID,
    CRYSTAL_GLIDE_ABILITY_ID,
    CRYSTAL_LANDING_DAMAGE,
    crystalLandingStrikeRadius,
} from './courtMagicianConstants';

const GRID = 30;
const PLAYER_ID = 'p1';
const TICKS_PER_SEC = 60;

const centre = (cell: number) => (cell + 0.5) * CELL_SIZE;

function setupEngine(cells: Array<[number, number, TerrainType]> = []): GameEngine {
    resetGameObjectIdCounter(1);
    const grid = new TerrainGrid(GRID, GRID, CELL_SIZE, TerrainType.Grass);
    for (const [col, row, type] of cells) grid.set(col, row, type);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: PLAYER_ID, randomSeed: 1, terrainManager: new TerrainManager(grid), aiControllerId: null });
    engine.setMissionLightConfig(false, 0);
    return engine;
}

function addUnit(engine: GameEngine, config: Parameters<typeof createUnitFromSpawnConfig>[0]): Unit {
    const u = createUnitFromSpawnConfig(config, engine.eventBus, engine);
    engine.addUnit(u, 'initialGameSpawn');
    return u;
}

const addSealed = (engine: GameEngine, col: number, row: number) =>
    addUnit(engine, { ...ENEMY_COURT_MAGICIAN_SEALED, x: centre(col), y: centre(row), ownerId: 'ai' });

const addCrystal = (engine: GameEngine, col: number, row: number) =>
    addUnit(engine, { ...ENEMY_COURT_CRYSTAL, x: centre(col), y: centre(row), ownerId: 'ai' });

/** Every battle needs one: with no living hero it is lost and stops ticking. */
const addPlayer = (engine: GameEngine, x: number, y: number) =>
    addUnit(engine, { characterId: 'player', name: 'P', x, y, teamId: 'player', ownerId: PLAYER_ID, abilities: ['0104'] });

function stepSeconds(engine: GameEngine, seconds: number): void {
    for (let i = 0; i < Math.round(seconds * TICKS_PER_SEC); i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
}

const livingCrystals = (engine: GameEngine) => engine.units.filter((u) => u.characterId === COURT_CRYSTAL_ID && u.isAlive());

function burst(engine: GameEngine, crystal: Unit): void {
    grantAbilityUses(crystal, CRYSTAL_BURST_ABILITY_ID, 1);
    executeUnitAbility(crystal, getAbility(CRYSTAL_BURST_ABILITY_ID)!, [], engine);
}

function glide(engine: GameEngine, crystal: Unit, to: { x: number; y: number }, strike?: Partial<CrystalGlideStrike>): void {
    grantAbilityUses(crystal, CRYSTAL_GLIDE_ABILITY_ID, 1);
    executeUnitAbility(crystal, getAbility(CRYSTAL_GLIDE_ABILITY_ID)!, [{ type: 'pixel', position: to }], engine);
    if (strike) expect(setCrystalGlideStrike(crystal, strike)).toBe(true);
}

/** Colours the crystal's running cast previews with right now. */
function previewColours(engine: GameEngine, crystal: Unit): Set<number> {
    const colours = new Set<number>();
    const note = (style?: unknown) => {
        const color = (style as { color?: number } | undefined)?.color;
        if (color !== undefined) colours.add(color);
    };
    const gr = { clear() {}, moveTo() {}, lineTo() {}, circle() {}, fill: note, stroke: note } as unknown as IAbilityPreviewGraphics;
    const active = crystal.activeAbilities[0]!;
    getAbility(active.abilityId)!.renderActivePreview!(gr, crystal, active, active.startTime + 0.2, engine);
    return colours;
}

describe('sealed magician', () => {
    it('keeps crystals alive with no other master, and they fade without him', () => {
        const engine = setupEngine();
        addSealed(engine, 15, 15);
        addCrystal(engine, 10, 10);
        addPlayer(engine, centre(3), centre(3));
        stepSeconds(engine, 2);
        expect(livingCrystals(engine)).toHaveLength(1);
        engine.destroy();

        const alone = setupEngine();
        addCrystal(alone, 10, 10);
        addPlayer(alone, centre(3), centre(3));
        stepSeconds(alone, 2);
        expect(livingCrystals(alone)).toHaveLength(0);
        alone.destroy();
    });

    it('cannot be hit or moved, even on ground nobody can walk on', () => {
        const engine = setupEngine([[15, 15, TerrainType.SealedFloor]]);
        const sealed = addSealed(engine, 15, 15);
        const player = addPlayer(engine, centre(10), centre(15));
        const start = { x: sealed.x, y: sealed.y };

        expect(CircleHitbox.getUnitsInHitbox(engine, player, sealed.x, sealed.y, 50)).not.toContain(sealed);
        sealed.takeDamage(50, player.id, engine.eventBus);
        const shot = new Projectile({
            x: sealed.x,
            y: sealed.y - 60,
            velocityX: 0,
            velocityY: 600,
            damage: 50,
            sourceTeamId: 'player',
            sourceUnitId: player.id,
            sourceAbilityId: 'test',
            maxDistance: 1000,
        });
        engine.addProjectile(shot);
        const source = { unitId: player.id, abilityId: 'test' };
        expect(
            tryApplyKnockbackByTier(sealed, 3, source, sealed.x - 10, sealed.y, knockbackCtxFromEngine(engine)).outcome,
        ).toBe('fully_resisted');

        stepSeconds(engine, 1);
        expect(shot.hitUnitIds.size).toBe(0);
        expect(sealed.hp).toBe(sealed.maxHp);
        expect({ x: sealed.x, y: sealed.y }).toEqual(start);
        engine.destroy();
    });

    it('loses one chain per point of the battle variable, and never goes below none', () => {
        const engine = setupEngine();
        const sealed = addSealed(engine, 15, 15);
        const all = resolveAnchorChains(sealed, engine)!;
        expect(all.length).toBeGreaterThan(1);
        setBattleVariable(engine, SEALED_MAGICIAN_BROKEN_VARIABLE, 1);
        // The rest stay where they were.
        expect(resolveAnchorChains(sealed, engine)).toEqual(all.slice(1));
        setBattleVariable(engine, SEALED_MAGICIAN_BROKEN_VARIABLE, all.length + 3);
        expect(resolveAnchorChains(sealed, engine)).toEqual([]);
        engine.destroy();
    });
});

describe('crystal abilities', () => {
    it('are registered, carried by the crystal and never open to AI picking', () => {
        const engine = setupEngine();
        const crystal = addCrystal(engine, 10, 10);
        for (const id of [CRYSTAL_BURST_ABILITY_ID, CRYSTAL_GLIDE_ABILITY_ID]) {
            expect(CARD_DEF_MAP.get(id), id).toBeDefined();
            expect(crystal.abilities).toContain(id);
            expect(getAbility(id)!.aiSettings!.canUse!(crystal, {} as never), id).toBe(false);
        }
        engine.destroy();
    });
});

describe('Crystal Burst', () => {
    it('fires one ring, from the crystal that cast it', () => {
        const engine = setupEngine();
        addSealed(engine, 15, 15);
        const crystal = addCrystal(engine, 10, 10);
        addCrystal(engine, 20, 20);
        addPlayer(engine, centre(3), centre(25));
        burst(engine, crystal);
        stepSeconds(engine, CRYSTAL_BURST_WINDUP_SEC - 0.1);
        expect(engine.projectiles).toHaveLength(0);
        stepSeconds(engine, 0.2);
        expect(engine.projectiles).toHaveLength(SHARD_NOVA_RING_COUNT);
        for (const p of engine.projectiles) {
            expect(p.sourceAbilityId).toBe(CRYSTAL_BURST_ABILITY_ID);
            expect(p.sourceUnitId).toBe(crystal.id);
            expect(Math.hypot(p.x - crystal.x, p.y - crystal.y)).toBeLessThan(CELL_SIZE);
        }
        engine.destroy();
    });
});

describe('Crystal Glide', () => {
    const landing = { x: centre(15), y: centre(15) };

    it('carries the crystal over rock to the spot and hurts only what the landing reaches', () => {
        const engine = setupEngine([[15, 12, TerrainType.Rock]]);
        addSealed(engine, 25, 25);
        const crystal = addCrystal(engine, 15, 9);
        const strikeRadiusPx = crystal.radius + 16;
        const near = addPlayer(engine, landing.x, landing.y);
        near.x = landing.x - (strikeRadiusPx + near.radius - 4);
        const far = addPlayer(engine, landing.x, landing.y);
        far.x = landing.x + (strikeRadiusPx + far.radius + 6);
        const start = { x: crystal.x, y: crystal.y };

        glide(engine, crystal, landing, { strikeRadiusPx });
        stepSeconds(engine, CRYSTAL_GLIDE_WARNING_SEC - 0.1);
        expect({ x: crystal.x, y: crystal.y }).toEqual(start);
        stepSeconds(engine, CRYSTAL_GLIDE_LAND_SEC - CRYSTAL_GLIDE_WARNING_SEC);
        expect(near.hp).toBe(near.maxHp);
        stepSeconds(engine, 0.2);

        expect(Math.hypot(crystal.x - landing.x, crystal.y - landing.y)).toBeLessThan(0.5);
        expect(engine.terrainManager!.isIntactRockAt(15, 12)).toBe(true);
        expect(near.maxHp - near.hp).toBe(CRYSTAL_LANDING_DAMAGE);
        expect(far.hp).toBe(far.maxHp);
        engine.destroy();
    });

    it("strikes with Rearrange's reach and damage unless told otherwise", () => {
        const engine = setupEngine();
        const crystal = addCrystal(engine, 15, 9);
        glide(engine, crystal, landing);
        const payload = readCrystalGlidePayload(crystal.activeAbilities[0]);
        expect(payload).toMatchObject({
            strikeRadiusPx: crystalLandingStrikeRadius(crystal.radius),
            damage: CRYSTAL_LANDING_DAMAGE,
        });
        engine.destroy();
    });

    it('with no damage, hurts nobody and shows no strike warning', () => {
        const engine = setupEngine();
        addSealed(engine, 25, 25);
        const crystal = addCrystal(engine, 15, 9);
        const other = addCrystal(engine, 20, 9);
        const player = addPlayer(engine, landing.x, landing.y);
        glide(engine, crystal, landing, { damage: 0 });
        glide(engine, other, { x: centre(20), y: centre(15) });
        const harmless = previewColours(engine, crystal);
        const harmful = previewColours(engine, other);
        expect([...harmful].filter((c) => !harmless.has(c))).toHaveLength(1);

        stepSeconds(engine, CRYSTAL_GLIDE_LAND_SEC + 0.1);
        expect(crystal.y).toBeGreaterThan(centre(14));
        expect(player.hp).toBe(player.maxHp);
        engine.destroy();
    });

    it('lands on the same spot after a save and restore in mid-air', () => {
        const engine = setupEngine();
        addSealed(engine, 25, 25);
        const crystal = addCrystal(engine, 15, 9);
        addPlayer(engine, centre(3), centre(3));
        glide(engine, crystal, landing, { damage: 0 });
        stepSeconds(engine, (CRYSTAL_GLIDE_WARNING_SEC + CRYSTAL_GLIDE_LAND_SEC) / 2);
        const json = JSON.parse(JSON.stringify(engine.toJSON())) as SerializedGameState;
        const restored = GameEngine.fromJSON(json, PLAYER_ID, engine.terrainManager);
        const copy = restored.getUnit(crystal.id)!;
        expect(readCrystalGlidePayload(copy.activeAbilities[0])).toEqual(readCrystalGlidePayload(crystal.activeAbilities[0]));
        for (const e of [engine, restored]) stepSeconds(e, 0.7);
        for (const c of [crystal, copy]) expect(Math.hypot(c.x - landing.x, c.y - landing.y)).toBeLessThan(0.5);
        engine.destroy();
        restored.destroy();
    });
});
