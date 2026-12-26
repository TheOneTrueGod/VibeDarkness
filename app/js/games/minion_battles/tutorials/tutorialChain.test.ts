import { describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import '../abilities/AbilityRegistry';
import { KNOWLEDGE_TUTORIAL_CHAINS } from '../../../accountKnowledge';
import { chainUnit, releaseChain } from '../game/chains/chainOps';
import { WORLD_OF_DARKNESS_TUTORIALS } from '../storylines/WorldOfDarkness/tutorials';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../testing/harness/buildTinyBattleEngine';
import { isLocalUnitChained } from './tutorialChain';
import { findTriggeredTutorial } from './tutorialLogic';

function battle() {
    const engine = buildTinyBattleEngine({ gridW: 20, gridH: 14, localPlayerId: TINY_BATTLE_PLAYER_ID });
    const hero = spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, x: 300, y: 220, abilities: [] });
    const stake = placeTargetDummy(engine, { x: 220, y: 220 }, 'stake');
    const other = placeTargetDummy(engine, { x: 220, y: 400 }, 'other');
    const chain = (unit: typeof hero) =>
        chainUnit(engine, unit, {
            anchorUnitId: stake.id,
            sourceUnitId: other.id,
            abilityId: 'test_chain',
            lengthPx: 200,
            startedAt: engine.gameTime,
            expiresAt: null,
        });
    return { engine, hero, stake, other, chain };
}

describe('isLocalUnitChained', () => {
    it('is true only while a chain holds the local player', () => {
        const { engine, hero, chain } = battle();
        expect(isLocalUnitChained(engine)).toBe(false);
        chain(hero);
        expect(isLocalUnitChained(engine)).toBe(true);
        releaseChain(engine, hero);
        expect(isLocalUnitChained(engine)).toBe(false);
    });

    it('ignores a chain on another unit, and one whose stake is broken', () => {
        const { engine, hero, stake, other, chain } = battle();
        chain(other);
        expect(isLocalUnitChained(engine)).toBe(false);
        chain(hero);
        stake.hp = 0;
        expect(isLocalUnitChained(engine)).toBe(false);
    });
});

describe('localUnitChained trigger', () => {
    const inMission = { missionId: 'any', gameTimeSeconds: 100 };

    it('starts the chain tutorial in any mission, holding the game, once per account', () => {
        const found = findTriggeredTutorial(WORLD_OF_DARKNESS_TUTORIALS, {}, { ...inMission, localUnitChained: true });
        expect(found?.def.knowledgeKey).toBe(KNOWLEDGE_TUTORIAL_CHAINS);
        expect(found?.def.pauseGame).toBe(true);

        const done = { [KNOWLEDGE_TUTORIAL_CHAINS]: { tutorials: { [found!.def.id]: { step: 0, done: true } } } };
        expect(
            findTriggeredTutorial(WORLD_OF_DARKNESS_TUTORIALS, done, { ...inMission, localUnitChained: true }),
        ).toBeNull();
    });

    it('does not start without a chain', () => {
        expect(findTriggeredTutorial(WORLD_OF_DARKNESS_TUTORIALS, {}, inMission)).toBeNull();
    });
});
