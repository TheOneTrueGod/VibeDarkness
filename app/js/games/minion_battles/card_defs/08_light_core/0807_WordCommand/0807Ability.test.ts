/**
 * Word: Command (0807): the cast's target must be a Lanternite Nest; the cast tops the caster up to three bound
 * Lanternites (pets of def `lanternite`), each in a 20 health Shield of Light with two Lanternite Strikes a round.
 */
import { describe, expect, it } from 'vitest';
import '../../../abilities/AbilityRegistry';
import { getAbility } from '../../../abilities/AbilityRegistry';
import { filterSelectTargetCandidates, getInteractiveTargetDefsFromTimings } from '../../../abilities/targeting';
import { isSelectTargetDef, type SelectTargetDef } from '../../../abilities/timingTargetDef';
import type { CastBehaviourTickContext } from '../../../abilities/castBehaviourTypes';
import type { AbilityTimingInterval } from '../../../abilities/abilityTimings';
import { SHIELD_BUFF_TYPE, type ShieldBuff } from '../../../buffs/ShieldBuff';
import { createUnitFromSpawnConfig } from '../../../game/units/index';
import { peekPetState } from '../../../game/units/components/petComponent';
import { isPetRevivable } from '../../../game/units/petHelpers';
import type { Unit } from '../../../game/units/Unit';
import { BOUND_LANTERNITE_STRIKES_PER_ROUND } from '../../../game/units/pet_defs/petDef';
import { LANTERNITE_STRIKE_ID } from '../../0010_LanterniteStrike/0010Constants';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../../testing/harness/buildTinyBattleEngine';
import { createTargetDummyAtWorld } from '../../../testing/fixtures/targetDummies';
import type { GameEngine } from '../../../game/GameEngine';
import { WordCommandAbility } from './0807Ability';
import {
    WORD_COMMAND_ABILITY_ID,
    WORD_COMMAND_NEST_CHARACTER_ID,
    WORD_COMMAND_PET_COUNT,
    WORD_COMMAND_PET_DEF_ID,
    WORD_COMMAND_RANGE,
    WORD_COMMAND_SHIELD_HP,
} from './0807Constants';

function setup(): { engine: GameEngine; player: Unit; nest: Unit } {
    const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    const player = spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, x: 100, y: 200, abilities: [WORD_COMMAND_ABILITY_ID] });
    const nest = createUnitFromSpawnConfig(
        {
            id: 'nest',
            characterId: WORD_COMMAND_NEST_CHARACTER_ID,
            name: 'Nest',
            x: 300,
            y: 200,
            teamId: 'nature',
            ownerId: 'ai',
            abilities: [],
            unitAITreeId: 'static_test_no_ai',
            aiSettings: { minRange: 0, maxRange: 0 },
        },
        engine.eventBus,
        engine,
    );
    engine.addUnit(nest, 'initialGameSpawn');
    return { engine, player, nest };
}

function selectDef(): SelectTargetDef {
    const def = getInteractiveTargetDefsFromTimings(getAbility(WORD_COMMAND_ABILITY_ID)!)[0]!;
    if (!isSelectTargetDef(def)) throw new Error('expected a select');
    return def;
}

/** Run the bind behaviour (the active window's instant) on `nest`. */
function bind(engine: GameEngine, player: Unit, nest: Unit): void {
    const active = WordCommandAbility.abilityTimings.find((t) => (t as AbilityTimingInterval).id === 'active') as AbilityTimingInterval;
    const target = { type: 'unit' as const, unitId: nest.id };
    active.behaviour!.onTick?.({
        caster: player, abilityId: WORD_COMMAND_ABILITY_ID, target, allTargets: [target], castPayload: {},
        behaviourPayload: undefined, setBehaviourPayload: () => {}, engine,
        windowProgress: 0, prevWindowProgress: 0, isFirstTick: true, isLastTick: true,
    } as unknown as CastBehaviourTickContext);
}

function boundLanternites(engine: GameEngine, owner: Unit): Unit[] {
    return engine.units.filter((u) => {
        const s = peekPetState(u);
        return u.isAlive() && s?.ownerUnitId === owner.id && s.defId === WORD_COMMAND_PET_DEF_ID;
    });
}

describe('Word: Command 0807', () => {
    it('only a Lanternite Nest in reach can be the target', () => {
        const { engine, player, nest } = setup();
        const dummy = createTargetDummyAtWorld(engine, 200, 200);
        engine.addUnit(dummy, 'initialGameSpawn');
        const def = selectDef();
        expect(def.requireCharacterIds).toEqual([WORD_COMMAND_NEST_CHARACTER_ID]);
        expect(filterSelectTargetCandidates(engine.units, player, def.filter, def.includeSelf, def).map((u) => u.id)).toEqual([nest.id]);
        expect(def.allowMiss).toBe(false);
        expect(WordCommandAbility.getRange!(player)).toEqual({ minRange: 0, maxRange: WORD_COMMAND_RANGE });
    });

    it('binds three shielded Lanternites, and a recast only replaces the fallen', () => {
        const { engine, player, nest } = setup();
        bind(engine, player, nest);
        const first = boundLanternites(engine, player);
        expect(first).toHaveLength(WORD_COMMAND_PET_COUNT);
        for (const pet of first) {
            expect(pet.teamId).toBe(player.teamId);
            expect(pet.isUntargetable()).toBe(false);
            const shield = pet.buffs.find((b) => b._type === SHIELD_BUFF_TYPE) as ShieldBuff | undefined;
            expect(shield?.theme).toBe('light');
            expect(shield?.remainingHp).toBe(WORD_COMMAND_SHIELD_HP);
            expect(pet.abilityRuntime[LANTERNITE_STRIKE_ID]?.maxUses).toBe(BOUND_LANTERNITE_STRIKES_PER_ROUND);
            expect(isPetRevivable(pet)).toBe(false);
        }

        // Full: nothing new.
        bind(engine, player, nest);
        expect(boundLanternites(engine, player)).toHaveLength(WORD_COMMAND_PET_COUNT);

        // One falls: the recast brings exactly one back.
        const fallen = first[1]!;
        fallen.takeDamage(10_000, null, engine.eventBus);
        expect(boundLanternites(engine, player)).toHaveLength(WORD_COMMAND_PET_COUNT - 1);
        const before = new Set(engine.units.map((u) => u.id));
        bind(engine, player, nest);
        const after = boundLanternites(engine, player);
        expect(after).toHaveLength(WORD_COMMAND_PET_COUNT);
        expect(after.filter((u) => !before.has(u.id))).toHaveLength(1);
    });
});
