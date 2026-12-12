import { describe, expect, it } from 'vitest';
import { GameEngine } from '../game/GameEngine';
import { resetGameObjectIdCounter } from '../game/GameObject';
import { PLAYER_CHARACTER_ID } from '../game/units/unit_defs/unitDef';
import { DEFAULT_CHARACTER_MAX_HUNGER } from '../character_defs/characterHunger';
import { DARK_AWAKENING } from './WorldOfDarkness/missions/001_dark_awakening';
import { CAVE_RESPITE } from './WorldOfDarkness/missions/004_cave_respite';
import { PLAYER_BASE_HP, PLAYER_FOOD_HP } from '../character_defs/hungerHealth';
import type { BaseMissionDef } from './BaseMissionDef';

/**
 * Spawn the player with a given signed hunger delta and return the unit. Defaults to Cave Respite, which
 * uses the character's own food (missions 1-3 start everyone at 0% food).
 */
function spawnPlayerWithHungerDelta(hungerDelta: number, mission: BaseMissionDef = CAVE_RESPITE) {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 1 });
    mission.initializeGameState(engine, {
        playerUnits: [{ playerId: 'p1', name: 'P1', portraitId: 'warrior' }],
        localPlayerId: 'p1',
        eventBus: engine.eventBus,
        equippedItemsByPlayer: { p1: ['004'] },
        playerHungerDeltaByPlayer: { p1: hungerDelta },
    });
    const player = engine.units.find((u) => u.characterId === PLAYER_CHARACTER_ID);
    expect(player).toBeDefined();
    return { engine, player: player! };
}

describe('fight-start hunger', () => {
    it('starts a well-fed player at full max health', () => {
        const { engine, player } = spawnPlayerWithHungerDelta(0);
        expect(player.hungerPenalty).toBe(0);
        expect(player.hp).toBe(player.maxHp);
        engine.destroy();
    });

    it('keeps the food bonus with any food at all', () => {
        const { engine, player } = spawnPlayerWithHungerDelta(-(DEFAULT_CHARACTER_MAX_HUNGER - 1));
        expect(player.hungerPenalty).toBe(0);
        engine.destroy();
    });

    it('loses the food bonus at 0 hunger, even when the delta overshoots', () => {
        const { engine, player } = spawnPlayerWithHungerDelta(-(DEFAULT_CHARACTER_MAX_HUNGER + 40));
        expect(player.hungerPenalty).toBe(PLAYER_FOOD_HP);
        expect(player.maxHp).toBe(PLAYER_BASE_HP);
        expect(player.hp).toBe(player.maxHp);
        expect(player.getEffectiveMaxHp()).toBe(player.maxHp);
        engine.destroy();
    });

    it('early missions start everyone without food', () => {
        // Well fed going in makes no difference: the mission sets the starting food.
        const { engine, player } = spawnPlayerWithHungerDelta(0, DARK_AWAKENING);
        expect(player.hungerPenalty).toBe(PLAYER_FOOD_HP);
        expect(player.maxHp).toBe(PLAYER_BASE_HP);
        engine.destroy();
    });
});
