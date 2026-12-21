import { describe, expect, it } from 'vitest';
import { GameEngine } from './GameEngine';
import { DEFAULT_BATTLE_RULES, parseBattleRules } from './battleRules';
import { buildTinyBattleEngine } from '../testing/harness/buildTinyBattleEngine';
import type { SerializedGameState } from './types';

function build(battleRules?: { activeFrameLock?: boolean }): GameEngine {
    return buildTinyBattleEngine({ gridW: 6, gridH: 6, localPlayerId: 'p1', battleRules });
}

function roundTrip(engine: GameEngine): GameEngine {
    const json = JSON.parse(JSON.stringify(engine.toJSON())) as SerializedGameState;
    return GameEngine.fromJSON(json, 'p1', engine.terrainManager);
}

describe('battle rules latch', () => {
    it('defaults to off and omits the field from saved JSON', () => {
        const engine = build();
        expect(engine.battleRules).toEqual(DEFAULT_BATTLE_RULES);
        expect('battleRules' in engine.toJSON()).toBe(false);
        expect(roundTrip(engine).battleRules.activeFrameLock).toBe(false);
    });

    it('writes non-default rules and restores them on fromJSON', () => {
        const engine = build({ activeFrameLock: true });
        expect(engine.battleRules.activeFrameLock).toBe(true);
        expect(engine.toJSON().battleRules).toEqual({ activeFrameLock: true });
        expect(roundTrip(engine).battleRules.activeFrameLock).toBe(true);
    });

    it('prepareForNewGame resets the rules to the default', () => {
        const engine = build({ activeFrameLock: true });
        engine.prepareForNewGame({
            localPlayerId: 'p1',
            randomSeed: 1,
            terrainManager: engine.terrainManager!,
            aiControllerId: null,
        });
        expect(engine.battleRules.activeFrameLock).toBe(false);
    });

    it('parses the game payload field, tolerating missing or mistyped values', () => {
        expect(parseBattleRules({ activeFrameLock: true }).activeFrameLock).toBe(true);
        expect(parseBattleRules(undefined)).toEqual(DEFAULT_BATTLE_RULES);
        expect(parseBattleRules({ activeFrameLock: 'yes' })).toEqual(DEFAULT_BATTLE_RULES);
    });
});
