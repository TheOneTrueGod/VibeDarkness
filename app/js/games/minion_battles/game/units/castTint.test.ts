/** Cast tint on the Court Magician and his crystals: which attack colours a crystal, and until when. */
import { afterEach, describe, expect, it } from 'vitest';
// First: loading the magician's constants before the ability registry is an import cycle.
import { GameEngine } from '../GameEngine';
import {
    CRYSTAL_VOLLEY_ABILITY_ID,
    REARRANGE_ABILITY_ID,
    SHARD_NOVA_ABILITY_ID,
} from '../../card_defs/14_enemy_court_magician/courtMagicianConstants';
import { CRYSTAL_VOLLEY_COUNT } from '../../card_defs/14_enemy_court_magician/1403_CrystalVolley/1403Ability';
import { getAbility } from '../../abilities/AbilityRegistry';
import {
    COURT_CRYSTAL_ATTACK_COLORS,
    ENEMY_COURT_CRYSTAL,
    ENEMY_COURT_MAGICIAN,
} from '../../constants/enemyConstants';
import { CELL_SIZE, TerrainGrid } from '../../terrain/TerrainGrid';
import { TerrainManager } from '../../terrain/TerrainManager';
import { TerrainType } from '../../terrain/TerrainType';
import { resolveParallelOrderPause } from '../../testing/runner/SimulationRunner';
import { createUnitFromSpawnConfig } from './index';
import { resolveCastTint } from './castTint';
import type { Unit } from './Unit';
import { executeUnitAbility } from './unitAbilityLifecycle';

const at = (cell: number) => (cell + 0.5) * CELL_SIZE;
const CRYSTALS = CRYSTAL_VOLLEY_COUNT + 2;

let engine: GameEngine;
afterEach(() => engine.destroy());

function add(config: Parameters<typeof createUnitFromSpawnConfig>[0]): Unit {
    const unit = createUnitFromSpawnConfig(config, engine.eventBus, engine);
    engine.addUnit(unit, 'initialGameSpawn');
    return unit;
}

function setup(): { cast(abilityId: string): void; tints(): (number | null)[] } {
    engine = new GameEngine();
    engine.prepareForNewGame({
        localPlayerId: 'p1',
        randomSeed: 1,
        terrainManager: new TerrainManager(new TerrainGrid(30, 30, CELL_SIZE, TerrainType.Grass)),
        aiControllerId: null,
    });
    engine.setMissionLightConfig(false, 0);
    const mage = add({ ...ENEMY_COURT_MAGICIAN, x: at(5), y: at(15), ownerId: 'ai', unitAITreeId: 'none' });
    const crystals = Array.from({ length: CRYSTALS }, (_, i) =>
        add({ ...ENEMY_COURT_CRYSTAL, x: at(8 + i), y: at(8), ownerId: 'ai', unitAITreeId: 'none' }),
    );
    const hero = add({ characterId: 'player', name: 'P', x: at(20), y: at(20), teamId: 'player', ownerId: 'p1', abilities: ['0104'] });
    return {
        cast: (abilityId) =>
            executeUnitAbility(mage, getAbility(abilityId)!, [{ type: 'pixel', position: { x: hero.x, y: hero.y } }], engine),
        tints: () => crystals.map((c) => resolveCastTint(c, engine)),
    };
}

function stepSeconds(seconds: number): void {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
}

describe('cast tint', () => {
    it.each([
        ['Shard Nova', SHARD_NOVA_ABILITY_ID, COURT_CRYSTAL_ATTACK_COLORS.nova],
        ['Rearrange', REARRANGE_ABILITY_ID, COURT_CRYSTAL_ATTACK_COLORS.glide],
    ])("%s colours every crystal from the magician's windup until it is done", (_, abilityId, color) => {
        const { cast, tints } = setup();
        expect(tints()).toEqual(Array(CRYSTALS).fill(null));
        cast(abilityId);
        stepSeconds(0.1);
        expect(tints()).toEqual(Array(CRYSTALS).fill(color));
        stepSeconds(2.5);
        expect(tints()).toEqual(Array(CRYSTALS).fill(null));
    });

    it('Crystal Volley colours only the crystals it sends, also those still waiting their turn', () => {
        const { cast, tints } = setup();
        cast(CRYSTAL_VOLLEY_ABILITY_ID);
        stepSeconds(0.6);
        expect(tints().filter((t) => t === COURT_CRYSTAL_ATTACK_COLORS.ram)).toHaveLength(CRYSTAL_VOLLEY_COUNT);
        expect(tints().filter((t) => t === null)).toHaveLength(CRYSTALS - CRYSTAL_VOLLEY_COUNT);
        stepSeconds(6);
        expect(tints()).toEqual(Array(CRYSTALS).fill(null));
    });
});
