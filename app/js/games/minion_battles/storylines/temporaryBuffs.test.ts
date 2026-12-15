import { describe, expect, it } from 'vitest';
import { GameEngine } from '../game/GameEngine';
import { resetGameObjectIdCounter } from '../game/GameObject';
import { PLAYER_CHARACTER_ID } from '../game/units/unit_defs/unitDef';
import { PassiveStatKey } from '../../../researchTrees/types';
import { CAVE_RESPITE } from './WorldOfDarkness/missions/004_cave_respite';
import { finalizeQuestPrepLoadout, grantTemporaryBuffs, startQuestRun } from './questRun';
import { SCAVENGE_THE_PLAINS } from './WorldOfDarkness/quests/scavenge_the_plains';
import { temporaryBuffsFromParty, type TemporaryBuff } from './temporaryBuffs';
import type { StoryChoiceOptionRow } from './storyTypes';

const attack = (add: number) => ({ [PassiveStatKey.Attack]: { add } });

function spawnPlayer(buffs: TemporaryBuff[] | undefined) {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 1 });
    CAVE_RESPITE.initializeGameState(engine, {
        playerUnits: [{ playerId: 'p1', name: 'P1', portraitId: 'warrior' }],
        localPlayerId: 'p1',
        eventBus: engine.eventBus,
        equippedItemsByPlayer: { p1: ['004'] },
        playerTemporaryBuffsByPlayer: buffs ? { p1: buffs } : undefined,
    });
    const player = engine.units.find((u) => u.characterId === PLAYER_CHARACTER_ID)!;
    engine.destroy();
    return player;
}

describe('temporary buffs', () => {
    it('raise max health and damage in later battles, and stack', () => {
        const plain = spawnPlayer(undefined);
        const buffed = spawnPlayer([
            { sourceId: 'a', passiveBonus: { [PassiveStatKey.MaxHealth]: { add: 10 } } },
            { sourceId: 'b', passiveBonus: attack(2) },
            { sourceId: 'c', passiveBonus: attack(1) },
        ]);
        expect(buffed.maxHp).toBe(plain.maxHp + 10);
        expect(buffed.hp).toBe(plain.hp + 10);
        expect(buffed.getDamageModifier().multiplier).toBeCloseTo(plain.getDamageModifier().multiplier + 0.3);
    });

    it('accumulate on the quest run', () => {
        const run = finalizeQuestPrepLoadout({
            run: startQuestRun({ questDef: SCAVENGE_THE_PLAINS, character: { id: 'c1', equipment: [] }, runSeed: 1 }),
            equipment: [],
            selectedAbilityIds: [],
            partyRoster: [],
        });
        const once = grantTemporaryBuffs(run, [{ sourceId: 'a', passiveBonus: attack(1) }]);
        const twice = grantTemporaryBuffs(once, [{ sourceId: 'a', passiveBonus: attack(1) }]);
        expect(twice.questCharacter.temporaryBuffs).toHaveLength(2);
    });

    it('come from other players picks only', () => {
        const options: StoryChoiceOptionRow[] = [
            {
                id: 'extract',
                label: 'x',
                action: { type: 'grant_resources' },
                temporaryBuff: { self: attack(2), others: attack(1) },
            },
        ];
        const choices = { p1: { c: 'extract' }, p2: { c: 'extract' } };
        expect(temporaryBuffsFromParty('p1', 'c', options, ['p1', 'p2'], choices)).toEqual([
            { sourceId: 'c:extract', passiveBonus: attack(1) },
        ]);
    });
});
