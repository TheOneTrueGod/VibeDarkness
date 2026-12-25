/** Who a hunting unit goes for: the nearest enemy, or chained ones first with `prefersPrey: 'chained'` on its def. */
import { afterEach, describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import '../../../../abilities/AbilityRegistry';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../../../testing/runner/SimulationRunner';
import { chainUnit } from '../../../chains/chainOps';
import type { GameEngine } from '../../../GameEngine';
import { createUnitFromSpawnConfig } from '../../index';
import { getUnitDefEntry } from '../../unit_defs/unitDef';

const DEF = getUnitDefEntry('dark_wolf')!;
let engine: GameEngine | null = null;
afterEach(() => {
    delete DEF.prefersPrey;
    engine?.destroy();
    engine = null;
});

/** Three heroes in a row, `chained` of them on a chain. Returns the index of the one the hunter picks. */
function huntedHero(chained: readonly number[]): number {
    const eng = buildTinyBattleEngine({ gridW: 30, gridH: 14, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engine = eng;
    const heroes = [400, 700, 1000].map((x, i) =>
        spawnTinyPlayerUnit(eng, { playerId: `tiny_p${i + 1}`, x, y: 240, abilities: [] }),
    );
    const stake = placeTargetDummy(eng, { x: 700, y: 480 }, 'stake');
    for (const i of chained) {
        chainUnit(eng, heroes[i]!, {
            anchorUnitId: stake.id,
            sourceUnitId: stake.id,
            abilityId: 'test_chain',
            lengthPx: 5000,
            startedAt: eng.gameTime,
            expiresAt: null,
        });
    }
    const hunter = createUnitFromSpawnConfig(
        {
            characterId: 'dark_wolf',
            name: 'Hunter',
            x: 200,
            y: 240,
            teamId: 'enemy',
            ownerId: 'ai',
            abilities: [],
            unitAITreeId: 'hunt',
        },
        eng.eventBus,
        eng,
    );
    eng.addUnit(hunter, 'initialGameSpawn');
    for (let i = 0; i < 3; i++) {
        resolveParallelOrderPause(eng);
        eng.stepSimulationFixedTicks(1);
    }
    return heroes.findIndex((h) => h.id === hunter.aiContext.targetUnitId);
}

describe('hunt target pick', () => {
    it('is the nearest enemy, chained or not, by default', () => {
        expect(huntedHero([1, 2])).toBe(0);
    });

    it('is the nearest chained enemy with prefersPrey', () => {
        DEF.prefersPrey = 'chained';
        expect(huntedHero([1, 2])).toBe(1);
    });

    it('is the nearest enemy with prefersPrey while nobody is chained', () => {
        DEF.prefersPrey = 'chained';
        expect(huntedHero([])).toBe(0);
    });
});
