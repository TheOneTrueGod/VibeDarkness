import { describe, expect, it } from 'vitest';
import '../abilities/AbilityRegistry';
import type { AbilityStatic } from '../abilities/Ability';
import { getAbilityTooltipLines } from '../abilities/abilityTooltipLines';
import { SWIFT_KEYWORD_TOOLTIP_LINE, WINDUP_MOVEMENT_MULTIPLIERS } from '../abilities/windupMovement';
import { Unit } from '../game/units/Unit';
import { getUnitEffectiveSpeed } from '../game/units/unitAbilityQueries';
import { GatherStoneAbility_0536 } from './05_earth_core/0536_GatherStone/0536Ability';
import { EarthernPunchAbility } from './05_earth_core/0524_EarthernPunch/0524Ability';
import { ForcePushAbility } from './09_gravity_core/0902_ForcePush/0902Ability';
import { CollapseAbility } from './09_gravity_core/0905_Collapse/0905Ability';
import { CreateSwordAbility } from './10_armory_core/1001_CreateSword/1001Ability';

const SPEED = 100;

function speedMidWindup(ability: AbilityStatic, castElapsed: number): number {
    const unit = new Unit({
        id: 'caster',
        x: 0,
        y: 0,
        hp: 100,
        maxHp: 100,
        speed: SPEED,
        teamId: 'player',
        ownerId: 'p1',
        characterId: 'player',
        name: 'Caster',
        abilities: [ability.id],
    });
    unit.activeAbilities = [{ abilityId: ability.id, startTime: 0, targets: [] } as never];
    return getUnitEffectiveSpeed(unit, castElapsed) / SPEED;
}

describe('windup movement migration: cores', () => {
    it('Gather Stone roots the caster during its windup', () => {
        expect(speedMidWindup(GatherStoneAbility_0536, 0.1)).toBe(WINDUP_MOVEMENT_MULTIPLIERS.stopped);
        expect(speedMidWindup(GatherStoneAbility_0536, (GatherStoneAbility_0536.prefireTime ?? 0) + 0.05)).toBe(1);
    });

    it('Force Push is heavy for the whole cast', () => {
        expect(speedMidWindup(ForcePushAbility, 0.1)).toBe(WINDUP_MOVEMENT_MULTIPLIERS.heavy);
        expect(speedMidWindup(ForcePushAbility, (ForcePushAbility.prefireTime ?? 0) + 0.3)).toBe(
            WINDUP_MOVEMENT_MULTIPLIERS.heavy,
        );
    });

    it('Create Sword is medium while it forms', () => {
        expect(speedMidWindup(CreateSwordAbility, 0.1)).toBe(WINDUP_MOVEMENT_MULTIPLIERS.medium);
    });

    it('Earthern Punch is swift and says so on the card', () => {
        expect(speedMidWindup(EarthernPunchAbility, 0.05)).toBe(1);
        expect(getAbilityTooltipLines(EarthernPunchAbility)).toContain(SWIFT_KEYWORD_TOOLTIP_LINE);
        expect(getAbilityTooltipLines(ForcePushAbility)).not.toContain(SWIFT_KEYWORD_TOOLTIP_LINE);
    });

    it('Collapse keeps full speed in the windup (its slow is the combo cooldown)', () => {
        expect(speedMidWindup(CollapseAbility, 0.05)).toBe(1);
    });
});
