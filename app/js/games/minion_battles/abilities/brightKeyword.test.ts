import { describe, expect, it } from 'vitest';
import { resetGameObjectIdCounter } from '../game/GameObject';
import { ROUND_DURATION } from '../game/gameConstants';
import { buildTinyBattleEngine, TINY_BATTLE_PLAYER_ID } from '../testing/harness/buildTinyBattleEngine';
import { BRIGHT_RADIUS, getBrightDef, spawnBrightLight } from './brightKeyword';

describe('Bright light levels', () => {
    it.each([1, 2, 3, 4])('Bright %i has brightness %i at radius 2', (magnitude) => {
        expect(getBrightDef(magnitude)).toEqual({ lightAmount: magnitude, radius: BRIGHT_RADIUS });
    });

    it('has no light below Bright 1', () => {
        expect(getBrightDef(0)).toBeNull();
    });

    it.each([1, 3])('Bright %i holds full for a round, fades over the next, then is gone', (magnitude) => {
        resetGameObjectIdCounter(1);
        const engine = buildTinyBattleEngine({
            gridW: 8,
            gridH: 8,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            grass: true,
        });
        const start = engine.gameTime;
        spawnBrightLight(engine, 100, 100, magnitude);
        const light = engine.lightSources[engine.lightSources.length - 1]!;
        const mgr = engine.state.lightSourceManager;
        const at = (seconds: number) => {
            engine.gameTime = start + seconds;
            mgr.processDecays();
        };

        // Round ends never step it down.
        mgr.handleRoundEnd(engine.roundNumber);
        expect(light.lightAmount).toBe(magnitude);

        at(ROUND_DURATION * 0.9);
        expect(light.lightAmount).toBe(magnitude);
        expect(light.active).toBe(true);

        at(ROUND_DURATION * 1.5);
        expect(light.lightAmount).toBeCloseTo(magnitude / 2);
        expect(light.radius).toBe(BRIGHT_RADIUS);
        expect(light.active).toBe(true);

        at(ROUND_DURATION * 2);
        expect(light.active).toBe(false);
        engine.destroy();
    });
});
