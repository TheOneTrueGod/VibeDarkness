import { describe, expect, it } from 'vitest';
import { computeItemPassiveBonuses } from './itemPassiveBonuses';
import { CORE_ITEM_IDS } from './index';
import { EARTH_CORE_MOVEMENT_ADD } from './core/019_core_earth';
import { PassiveStatKey } from '../../../../researchTrees/types';
import { computePassiveBonuses } from '../../../../researchTrees/passiveBonuses';
import { TRAINING_NODE_EARTHEN_STRIDE, TRAINING_TREE_ID, trainingTree } from '../../../../researchTrees/trees/training';
import { GameEngine } from '../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../game/GameObject';
import { DARK_AWAKENING } from '../../storylines/WorldOfDarkness/missions/001_dark_awakening';
import { TerrainGrid, CELL_SIZE } from '../../terrain/TerrainGrid';
import { TerrainManager } from '../../terrain/TerrainManager';
import { TerrainType } from '../../terrain/TerrainType';
import { PLAYER_CHARACTER_ID } from '../../game/units/unit_defs/unitDef';
import { MOVEMENT_BASE_MAX, MOVEMENT_BASE_RECOVERY_PER_ROUND } from '../../resources/Movement';

function startHero(equipment: string[], research: Record<string, string[]> = {}) {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({
        localPlayerId: 'p1',
        randomSeed: 1,
        terrainManager: new TerrainManager(new TerrainGrid(12, 12, CELL_SIZE, TerrainType.Grass)),
    });
    DARK_AWAKENING.initializeGameState(engine, {
        playerUnits: [{ playerId: 'p1', name: 'P1', portraitId: 'warrior' }],
        localPlayerId: 'p1',
        eventBus: engine.eventBus,
        equippedItemsByPlayer: { p1: equipment },
        playerResearchTreesByPlayer: { p1: research },
    });
    const hero = engine.units.find((u) => u.characterId === PLAYER_CHARACTER_ID && u.isPlayerControlled())!;
    return { engine, hero };
}

describe('item passive bonuses', () => {
    it('Earth Core grants +1 max movement and +1 movement per round', () => {
        const bag = computeItemPassiveBonuses([CORE_ITEM_IDS.EarthCore]);
        expect(bag[PassiveStatKey.MaxMovementPoints]?.add).toBe(EARTH_CORE_MOVEMENT_ADD);
        expect(bag[PassiveStatKey.MovementRegenPerRound]?.add).toBe(EARTH_CORE_MOVEMENT_ADD);
    });

    it('items without a passive add nothing', () => {
        expect(computeItemPassiveBonuses([CORE_ITEM_IDS.BasicCore])).toEqual({});
    });

    it('an Earth Core hero starts a mission with the extra movement', () => {
        const { engine, hero } = startHero([CORE_ITEM_IDS.EarthCore]);
        expect(hero.getMaxMovement()).toBe(MOVEMENT_BASE_MAX + EARTH_CORE_MOVEMENT_ADD);
        expect(hero.getMovementRecoveryPerRound()).toBe(MOVEMENT_BASE_RECOVERY_PER_ROUND + EARTH_CORE_MOVEMENT_ADD);
        engine.destroy();
    });

    it('a hero without the Earth Core keeps base movement', () => {
        const { engine, hero } = startHero([CORE_ITEM_IDS.BasicCore]);
        expect(hero.getMaxMovement()).toBe(MOVEMENT_BASE_MAX);
        engine.destroy();
    });
});

describe('Earthen Stride (retired)', () => {
    it('is disabled and grants no movement, so owners do not stack it with the Earth Core', () => {
        const node = trainingTree.nodes.find((n) => n.id === TRAINING_NODE_EARTHEN_STRIDE);
        expect(node?.disabled).toBe(true);
        const bag = computePassiveBonuses({ [TRAINING_TREE_ID]: [TRAINING_NODE_EARTHEN_STRIDE] });
        expect(bag[PassiveStatKey.MaxMovementPoints]).toBeUndefined();
        expect(bag[PassiveStatKey.MovementRegenPerRound]).toBeUndefined();
    });

    it('an Earth Core hero who owns Earthen Stride still gets only +1', () => {
        const { engine, hero } = startHero([CORE_ITEM_IDS.EarthCore], {
            [TRAINING_TREE_ID]: [TRAINING_NODE_EARTHEN_STRIDE],
        });
        expect(hero.getMaxMovement()).toBe(MOVEMENT_BASE_MAX + EARTH_CORE_MOVEMENT_ADD);
        engine.destroy();
    });
});
