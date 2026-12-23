import { describe, expect, it } from 'vitest';
import { Unit } from '../../game/units/Unit';
import { DEFAULT_UNIT_RADIUS } from '../../game/units/unit_defs/unitConstants';
import { getAbility } from '../../abilities/AbilityRegistry';
import { getAbilityDisabledReason, getDisabledReasonDisplay } from './abilityDisabledReason';
import { initializeAbilityRuntimeForUnit } from '../../abilities/abilityUses';
import { AbilityPhase, normalizeAbilityTimingsToIntervals } from '../../abilities/abilityTimings';
import { petStateOf } from '../../game/units/components/petComponent';
import { CAST_PRIORITY } from '../../game/units/castPriority';
import { FLING_THORN_ABILITY_ID } from '../../card_defs/07_command_core/0705_FlingThorn/0705Ability';
import { FLING_THORN_COMMAND_ID } from '../../card_defs/07_command_core/0714_FlingThornCommand/0714Ability';
import type { ActiveAbility } from '../../game/types';
import { EventBus } from '../../game/EventBus';
import { Kinship } from '../../resources/Kinship';

const CHARGE_RECOVERED_ABILITY_ID = '0114'; // Energy Blast: uses come back via Energy charges

function makePlayer(lightChargesPerRound: number): Unit {
    return new Unit({
        id: 'player',
        x: 0,
        y: 0,
        hp: 100,
        maxHp: 100,
        speed: 100,
        teamId: 'player',
        ownerId: 'p1',
        characterId: 'player',
        name: 'Player',
        abilities: [CHARGE_RECOVERED_ABILITY_ID],
        radius: DEFAULT_UNIT_RADIUS,
        roundStartRecoveryCharges: lightChargesPerRound > 0
            ? [{ chargeType: 'energyCharge', amount: lightChargesPerRound }]
            : [],
    });
}

function noUsesText(player: Unit): string {
    const reason = getAbilityDisabledReason({
        playerUnit: player,
        ability: getAbility(CHARGE_RECOVERED_ABILITY_ID)!,
        abilityId: CHARGE_RECOVERED_ABILITY_ID,
        currentUses: 0,
        isMyTurn: true,
        allUnits: [player],
    });
    expect(reason?.reason_id).toBe('no_uses_remaining');
    return getDisabledReasonDisplay(reason!).description;
}

describe('no uses remaining on a charge-recovered ability', () => {
    it('names the charge needed and the charges gained per round', () => {
        expect(noUsesText(makePlayer(1))).toBe('Requires 3 Energy charges. You gain 1 per round.');
    });

    it('reports zero per-round gain when no equipment grants the charge', () => {
        expect(noUsesText(makePlayer(0))).toBe('Requires 3 Energy charges. You gain 0 per round.');
    });
});

describe('no uses remaining on an ability that recovers over time', () => {
    it('says how long one use takes at the unit\'s own max uses', () => {
        const player = makePlayer(0);
        const id = '0103'; // Swing Stick: no cost, default recovery
        initializeAbilityRuntimeForUnit(player);
        player.abilityRuntime[id] = {
            currentUses: 0, maxUses: 4, recoveryChargesByType: {}, active: true, replacedAbilityId: null,
        };
        const reason = getAbilityDisabledReason({
            playerUnit: player, ability: getAbility(id)!, abilityId: id, currentUses: 0, isMyTurn: true, allUnits: [player],
        });
        expect(getDisabledReasonDisplay(reason!).description).toBe('A use recovers every 2.5s.');
    });
});

describe('requireFree pet-sourced abilities', () => {
    function scene(withPet = true) {
        const owner = makePlayer(0);
        // Command cards cost Kinship; a full bar keeps affordability out of these cases.
        const kinship = new Kinship();
        kinship.current = kinship.max;
        owner.attachResource(kinship, new EventBus());
        const units: Unit[] = [owner];
        let pet: Unit | null = null;
        if (withPet) {
            pet = new Unit({
                id: 'pet', x: 40, y: 0, hp: 100, maxHp: 100, speed: 100, teamId: 'player', ownerId: 'p1',
                characterId: 'dog', name: 'Spirit', radius: DEFAULT_UNIT_RADIUS,
            });
            petStateOf(pet).ownerUnitId = owner.id;
            petStateOf(pet).defId = 'dog';
            petStateOf(owner).unitIds.push(pet.id);
            units.push(pet);
        }
        return { owner, pet, units, engine: { gameTime: 0 } };
    }

    /** A commanded (Major) Fling Thorns cast on the pet, started at t=0. */
    function commandFlingThorns(pet: Unit): void {
        pet.activeAbilities.push({
            abilityId: FLING_THORN_ABILITY_ID, startTime: 0, targets: [], castBehaviourPayloads: {}, evadeFired: false,
            castPriority: CAST_PRIORITY.Major,
        } as unknown as ActiveAbility);
    }

    function reasonFor(owner: Unit, units: Unit[], engine: { gameTime: number }) {
        return getAbilityDisabledReason({
            playerUnit: owner,
            ability: getAbility(FLING_THORN_COMMAND_ID)!,
            abilityId: FLING_THORN_COMMAND_ID,
            currentUses: 1,
            isMyTurn: true,
            allUnits: units,
            engine,
        });
    }

    it('is disabled as no_free_spirit while the only spirit is busy', () => {
        const { owner, pet, units, engine } = scene();
        commandFlingThorns(pet!);
        const reason = reasonFor(owner, units, engine);
        expect(reason?.reason_id).toBe('no_free_spirit');
        expect(getDisabledReasonDisplay(reason!)).toEqual({
            title: 'Not Available',
            description: 'Requires an unoccupied spirit animal.',
        });
    });

    it('is enabled while the spirit is in a Major cooldown', () => {
        const { owner, pet, units, engine } = scene();
        commandFlingThorns(pet!);
        const cooldown = normalizeAbilityTimingsToIntervals(getAbility(FLING_THORN_ABILITY_ID)!.abilityTimings!)
            .find((t) => t.abilityPhase === AbilityPhase.Cooldown)!;
        engine.gameTime = cooldown.start + 0.01;
        expect(reasonFor(owner, units, engine)).toBeNull();
    });

    it('is still no_pet_source without a pet', () => {
        const { owner, units, engine } = scene(false);
        expect(reasonFor(owner, units, engine)?.reason_id).toBe('no_pet_source');
    });
});

describe('the ITS cast card while it is not the player turn', () => {
    const player = makePlayer(0);
    const reasonFor = (isTargetingThisAbility: boolean) => getAbilityDisabledReason({
        playerUnit: player,
        ability: getAbility(CHARGE_RECOVERED_ABILITY_ID)!,
        abilityId: CHARGE_RECOVERED_ABILITY_ID,
        currentUses: 1,
        isMyTurn: false,
        allUnits: [player],
        isTargetingThisAbility,
    })?.reason_id;

    it('reads selecting_target for the ability being targeted', () => {
        expect(reasonFor(true)).toBe('selecting_target');
    });

    it('keeps not_my_turn for other cards', () => {
        expect(reasonFor(false)).toBe('not_my_turn');
    });
});
