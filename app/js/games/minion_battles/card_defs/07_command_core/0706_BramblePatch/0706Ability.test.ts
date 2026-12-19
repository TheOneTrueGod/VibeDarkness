import { afterEach, describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import { getAbility } from '../../../abilities/AbilityRegistry';
import { getWindupMovementMultiplier } from '../../../abilities/windupMovement';
import { ensureAbilityRuntimeState } from '../../../abilities/abilityUses';
import { worldToTile } from '../../../abilities/tileAreaHelpers';
import { FIXED_DT, ROUND_DURATION } from '../../../game/gameConstants';
import type { GameEngine } from '../../../game/GameEngine';
import type { ResolvedTarget } from '../../../game/types';
import { executeUnitAbility } from '../../../game/units/unitAbilityLifecycle';
import { CORE_ITEM_IDS } from '../../../character_defs/items';
import { buildTinyBattleEngine, placePlayerFromLoadout, TINY_BATTLE_PLAYER_ID } from '../../../testing/harness/buildTinyBattleEngine';
import { EventBus } from '../../../game/EventBus';
import { TerrainLayerManager } from '../../../game/TerrainLayerManager';
import { Unit } from '../../../game/units/Unit';
import { DEFAULT_UNIT_RADIUS } from '../../../game/units/unit_defs/unitConstants';
import type { TeamId } from '../../../game/teams';
import {
    BRAMBLE_PATCH_DASH_DISTANCE,
    BRAMBLE_PATCH_DURATION_ROUNDS,
    BRAMBLE_PATCH_STRIKE_AT,
    BRAMBLE_PATCH_STRIKE_ID,
    BRAMBLE_PATCH_THORN_EFFECT_TYPE,
    BRAMBLE_PATCH_THORN_USES,
    BRAMBLE_PATCH_WINDUP,
    applyBramblePatchStrike,
} from './0706Ability';

function makePet(): Unit {
    return new Unit({
        id: 'pet',
        x: 200,
        y: 200,
        hp: 40,
        maxHp: 40,
        speed: 100,
        teamId: 'player' as TeamId,
        ownerId: 'p1',
        characterId: 'dog',
        name: 'Dog',
        radius: DEFAULT_UNIT_RADIUS,
        abilities: [BRAMBLE_PATCH_STRIKE_ID],
    });
}

describe('Bramble Patch strike 0706', () => {
    it('places bramble_slow thorns (lanternite nest style), not dark_thorn', () => {
        const pet = makePet();
        const terrainLayers = new TerrainLayerManager();
        const engine = {
            units: [pet],
            gameTime: 0,
            eventBus: new EventBus(),
            terrainLayers,
            lightLevelEnabled: false,
            globalLightLevel: 0,
            terrainManager: null,
            addEffect: () => {},
            getAllLightSources: () => [],
            generateRandomInteger: () => 0,
        };

        applyBramblePatchStrike(engine, pet);

        const effects = Array.from(terrainLayers.allEffects.values());
        expect(effects.length).toBeGreaterThan(0);
        expect(effects.every((e) => e.effectType === BRAMBLE_PATCH_THORN_EFFECT_TYPE)).toBe(true);
        expect(BRAMBLE_PATCH_THORN_EFFECT_TYPE).toBe('bramble_slow');
    });

    it('applies a full movement lock through the dash and the windup', () => {
        const ability = getAbility(BRAMBLE_PATCH_STRIKE_ID);
        expect(ability).toBeDefined();
        expect(BRAMBLE_PATCH_STRIKE_AT).toBeGreaterThan(BRAMBLE_PATCH_WINDUP);
        expect(getWindupMovementMultiplier(ability!, 0)).toBe(0);
        expect(getWindupMovementMultiplier(ability!, BRAMBLE_PATCH_STRIKE_AT - 0.01)).toBe(0);
        expect(getWindupMovementMultiplier(ability!, BRAMBLE_PATCH_STRIKE_AT)).toBe(1);
        expect(ability!.prefireTime).toBe(BRAMBLE_PATCH_STRIKE_AT);
    });

    function slam(pet: Unit) {
        const terrainLayers = new TerrainLayerManager();
        applyBramblePatchStrike({
            units: [pet],
            gameTime: 0,
            eventBus: new EventBus(),
            terrainLayers,
            lightLevelEnabled: false,
            globalLightLevel: 0,
            terrainManager: null,
            addEffect: () => {},
            getAllLightSources: () => [],
            generateRandomInteger: () => 0,
        }, pet);
        return Array.from(terrainLayers.allEffects.values());
    }

    it('covers a 3x3 square round the spirit, and 5x5 with Overgrowth', () => {
        expect(slam(makePet())).toHaveLength(9);
        const upgraded = makePet();
        upgraded.abilityModifiers = { [BRAMBLE_PATCH_STRIKE_ID]: { tileAreaRadiusFlat: 1 } };
        expect(slam(upgraded)).toHaveLength(25);
    });

    it(`gives each bramble ${BRAMBLE_PATCH_THORN_USES} uses`, () => {
        expect(slam(makePet()).every((e) => e.params.thornUses === BRAMBLE_PATCH_THORN_USES)).toBe(true);
    });
});

describe('Bramble Patch duration', () => {
    it(`brambles last ${BRAMBLE_PATCH_DURATION_ROUNDS} rounds`, () => {
        expect(BRAMBLE_PATCH_DURATION_ROUNDS).toBe(4);
        const terrainLayers = new TerrainLayerManager();
        applyBramblePatchStrike({
            units: [makePet()],
            gameTime: 0,
            eventBus: new EventBus(),
            terrainLayers,
            lightLevelEnabled: false,
            globalLightLevel: 0,
            terrainManager: null,
            addEffect: () => {},
            getAllLightSources: () => [],
            generateRandomInteger: () => 0,
        }, makePet());
        const effects = Array.from(terrainLayers.allEffects.values());
        expect(effects.length).toBeGreaterThan(0);
        for (const e of effects) {
            expect(e.expiresAtGameTime!).toBeGreaterThan((BRAMBLE_PATCH_DURATION_ROUNDS - 1) * ROUND_DURATION);
            // Each bramble may linger up to a second of jitter past the boundary (thinning out edge first).
            expect(e.expiresAtGameTime!).toBeLessThanOrEqual(BRAMBLE_PATCH_DURATION_ROUNDS * ROUND_DURATION + 1);
        }
    });
});

describe('Bramble Patch opening dash', () => {
    let engine: GameEngine | null = null;
    afterEach(() => {
        engine?.destroy();
        engine = null;
    });

    /** A unit casts the strike with `targets` in an open tiny battle; returns it after the slam lands. */
    function castStrike(targets: ResolvedTarget[]) {
        engine = buildTinyBattleEngine({ gridW: 20, gridH: 20, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
        const { player: caster } = placePlayerFromLoadout(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            world: { x: 220, y: 220 },
            equipment: [CORE_ITEM_IDS.BasicCore],
        });
        caster.abilities.push(BRAMBLE_PATCH_STRIKE_ID);
        ensureAbilityRuntimeState(caster, BRAMBLE_PATCH_STRIKE_ID);
        engine.waitingForOrders = null;
        engine.isPaused = false;
        const start = { x: caster.x, y: caster.y };
        executeUnitAbility(caster, getAbility(BRAMBLE_PATCH_STRIKE_ID)!, targets, engine);
        let thornsBeforeDashEnd = 0;
        for (let i = 0; i < Math.ceil((BRAMBLE_PATCH_STRIKE_AT + 0.1) / FIXED_DT); i++) {
            engine.waitingForOrders = null;
            (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
            if (i * FIXED_DT < BRAMBLE_PATCH_STRIKE_AT - 0.05) thornsBeforeDashEnd = brambles(engine).length;
        }
        return { caster, start, thorns: brambles(engine), thornsBeforeDashEnd };
    }

    function brambles(e: GameEngine) {
        return Array.from(e.terrainLayers.allEffects.values()).filter((t) => t.effectType === BRAMBLE_PATCH_THORN_EFFECT_TYPE);
    }

    function cellsOf(thorns: ReturnType<typeof brambles>): string[] {
        return thorns.map((t) => (t.area.type === 'cell' ? `${t.area.col},${t.area.row}` : '')).sort();
    }

    function squareAround(at: { x: number; y: number }): string[] {
        const { col, row } = worldToTile(at.x, at.y);
        const out: string[] = [];
        for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) out.push(`${col + dc},${row + dr}`);
        return out.sort();
    }

    it('dashes to the picked point, then slams the square round where it landed', () => {
        const aim = { x: 280, y: 220 };
        const { caster, thorns, thornsBeforeDashEnd } = castStrike([{ type: 'pixel', position: aim }]);
        expect(caster.x).toBeCloseTo(aim.x, 0);
        expect(caster.y).toBeCloseTo(aim.y, 0);
        expect(thornsBeforeDashEnd).toBe(0);
        expect(cellsOf(thorns)).toEqual(squareAround(aim));
    });

    it(`dashes at most ${BRAMBLE_PATCH_DASH_DISTANCE}px toward a far pick`, () => {
        const { caster, start } = castStrike([{ type: 'pixel', position: { x: 600, y: 220 } }]);
        expect(Math.hypot(caster.x - start.x, caster.y - start.y)).toBeCloseTo(BRAMBLE_PATCH_DASH_DISTANCE, 0);
    });

    it('stays put and slams where it stands without a pick', () => {
        const { caster, start, thorns } = castStrike([]);
        expect(caster.x).toBeCloseTo(start.x, 5);
        expect(caster.y).toBeCloseTo(start.y, 5);
        expect(cellsOf(thorns)).toEqual(squareAround(start));
    });
});
