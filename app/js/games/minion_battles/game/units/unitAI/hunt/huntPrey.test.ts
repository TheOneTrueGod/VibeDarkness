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
import { chainUnit, releaseChain } from '../../../chains/chainOps';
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

interface Hunt {
    chain(hero: number): void;
    free(hero: number): void;
    /** A moment later: index of the hero the hunter is after. */
    hunted(): number;
}

/** A hunter and three heroes in a row, `chained` of them on a chain from the start. */
function startHunt(chained: readonly number[] = []): Hunt {
    const eng = buildTinyBattleEngine({ gridW: 30, gridH: 14, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engine = eng;
    const heroes = [400, 700, 1000].map((x, i) =>
        spawnTinyPlayerUnit(eng, { playerId: `tiny_p${i + 1}`, x, y: 240, abilities: [] }),
    );
    const stake = placeTargetDummy(eng, { x: 700, y: 480 }, 'stake');
    const chain = (i: number): void =>
        chainUnit(eng, heroes[i]!, {
            anchorUnitId: stake.id,
            sourceUnitId: stake.id,
            abilityId: 'test_chain',
            lengthPx: 5000,
            startedAt: eng.gameTime,
            expiresAt: null,
        });
    chained.forEach(chain);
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
    return {
        chain,
        free: (i) => releaseChain(eng, heroes[i]!),
        hunted: () => {
            for (let i = 0; i < 3; i++) {
                resolveParallelOrderPause(eng);
                eng.stepSimulationFixedTicks(1);
            }
            return heroes.findIndex((h) => h.id === hunter.aiContext.targetUnitId);
        },
    };
}

describe('hunt target pick', () => {
    it('is the nearest enemy, chained or not, by default', () => {
        expect(startHunt([1, 2]).hunted()).toBe(0);
    });

    it('is the nearest chained enemy with prefersPrey', () => {
        DEF.prefersPrey = 'chained';
        expect(startHunt([1, 2]).hunted()).toBe(1);
    });

    it('is the nearest enemy with prefersPrey while nobody is chained', () => {
        DEF.prefersPrey = 'chained';
        expect(startHunt().hunted()).toBe(0);
    });
});

describe('hunt target switch', () => {
    it('never happens by default: a hunter stays on its first target', () => {
        const hunt = startHunt();
        expect(hunt.hunted()).toBe(0);
        hunt.chain(1);
        expect(hunt.hunted()).toBe(0);
    });

    it('goes to whoever is chained with prefersPrey, and stays there', () => {
        DEF.prefersPrey = 'chained';
        const hunt = startHunt();
        expect(hunt.hunted()).toBe(0);
        hunt.chain(2);
        expect(hunt.hunted()).toBe(2);
        // A nearer one on a chain is no better than the one it is after.
        hunt.chain(1);
        expect(hunt.hunted()).toBe(2);
        // Free again, but nobody else is chained either.
        hunt.free(1);
        hunt.free(2);
        expect(hunt.hunted()).toBe(2);
        hunt.chain(0);
        expect(hunt.hunted()).toBe(0);
    });
});
