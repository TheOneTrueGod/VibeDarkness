/**
 * NpcControlRegistry control overrides: admin take-over / restore and serialization.
 */
import { describe, it, expect } from 'vitest';
import { GameEngine } from '../GameEngine';
import { resetGameObjectIdCounter } from '../GameObject';
import { Unit } from '../units/Unit';

const PLAYER_ID = 'p1';

function makeBareEngine(): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: PLAYER_ID, randomSeed: 1 });
    return engine;
}

function makeUnit(id: string, ownerId: string, teamId: 'player' | 'enemy'): Unit {
    return new Unit({
        id,
        x: 100,
        y: 100,
        hp: 50,
        speed: 40,
        teamId,
        ownerId,
        characterId: 'alpha_wolf',
        name: id,
        abilities: [],
    });
}

describe('NpcControlRegistry control overrides', () => {
    it('takes an AI enemy, makes it a parallel waiter, and restores it to ai', () => {
        const engine = makeBareEngine();
        const enemy = makeUnit('enemy_1', 'ai', 'enemy');
        engine.addUnit(enemy, 'initialGameSpawn');
        expect(engine.state.orderMgr.collectParallelWaiters()).toEqual([]);

        engine.npcControl.takeControl(enemy, PLAYER_ID);
        expect(enemy.ownerId).toBe(PLAYER_ID);
        expect(engine.npcControl.getControlOverride('enemy_1')).toEqual({ previousOwnerId: 'ai' });
        expect(engine.state.orderMgr.collectParallelWaiters().map((w) => w.unitId)).toEqual(['enemy_1']);

        expect(engine.npcControl.restoreControl(enemy)).toBe(true);
        expect(enemy.ownerId).toBe('ai');
        expect(engine.npcControl.getControlOverride('enemy_1')).toBeUndefined();
        expect(engine.state.orderMgr.collectParallelWaiters()).toEqual([]);
        engine.destroy();
    });

    it("restores another player's hero to that player", () => {
        const engine = makeBareEngine();
        const hero = makeUnit('hero_1', 'p2', 'player');
        engine.addUnit(hero, 'initialGameSpawn');

        engine.npcControl.takeControl(hero, PLAYER_ID);
        expect(hero.ownerId).toBe(PLAYER_ID);

        expect(engine.npcControl.restoreControl(hero)).toBe(true);
        expect(hero.ownerId).toBe('p2');
        engine.destroy();
    });

    it('restoreControl returns false when there is no override', () => {
        const engine = makeBareEngine();
        const enemy = makeUnit('enemy_1', 'ai', 'enemy');
        engine.addUnit(enemy, 'initialGameSpawn');
        expect(engine.npcControl.restoreControl(enemy)).toBe(false);
        expect(enemy.ownerId).toBe('ai');
        engine.destroy();
    });

    it('a second take keeps the first previous owner', () => {
        const engine = makeBareEngine();
        const hero = makeUnit('hero_1', 'p2', 'player');
        engine.addUnit(hero, 'initialGameSpawn');

        engine.npcControl.takeControl(hero, PLAYER_ID);
        engine.npcControl.takeControl(hero, 'p3');
        expect(hero.ownerId).toBe('p3');
        expect(engine.npcControl.getControlOverride('hero_1')).toEqual({ previousOwnerId: 'p2' });

        engine.npcControl.restoreControl(hero);
        expect(hero.ownerId).toBe('p2');
        engine.destroy();
    });

    it('round-trips overrides through toJSON/fromJSON and omits the key when empty', () => {
        const engine = makeBareEngine();
        const enemy = makeUnit('enemy_1', 'ai', 'enemy');
        engine.addUnit(enemy, 'initialGameSpawn');
        expect(engine.toJSON().controlOverrides).toBeUndefined();

        engine.npcControl.takeControl(enemy, PLAYER_ID);
        const json = engine.toJSON();
        expect(json.controlOverrides).toEqual({ enemy_1: { previousOwnerId: 'ai' } });

        const restored = GameEngine.fromJSON(json, PLAYER_ID, null);
        expect(restored.npcControl.getControlOverride('enemy_1')).toEqual({ previousOwnerId: 'ai' });
        const restoredEnemy = restored.getUnit('enemy_1')!;
        expect(restoredEnemy.ownerId).toBe(PLAYER_ID);
        expect(restored.npcControl.restoreControl(restoredEnemy)).toBe(true);
        expect(restoredEnemy.ownerId).toBe('ai');
        restored.destroy();
        engine.destroy();
    });
});
