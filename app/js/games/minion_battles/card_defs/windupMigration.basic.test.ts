import { describe, expect, it } from 'vitest';
import { getAbility } from '../abilities/AbilityRegistry';
import { getAbilityTooltipLines } from '../abilities/abilityTooltipLines';
import { SWIFT_KEYWORD_TOOLTIP_LINE, WINDUP_MOVEMENT_MULTIPLIERS } from '../abilities/windupMovement';
import { Unit } from '../game/units/Unit';
import { getUnitEffectiveSpeed } from '../game/units/unitAbilityQueries';

const SPEED = 100;

function speedMultiplierAt(abilityId: string, castElapsed: number): number {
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
        abilities: [abilityId],
    });
    unit.activeAbilities = [{ abilityId, startTime: 0, targets: [] } as never];
    return getUnitEffectiveSpeed(unit, castElapsed) / SPEED;
}

describe('basic weapon windup movement presets', () => {
    it.each([
        ['0101', 'Dodge', 'swift'],
        ['0203', 'Pistol', 'swift'],
        ['0120', 'Punch', 'stopped'],
        ['0103', 'Swing Stick', 'stopped'],
        ['throw_rock', 'Throw Rock', 'light'],
        ['throw_charged_rock', 'Throw Charged Rock', 'light'],
    ] as const)('%s (%s) moves at the %s preset mid-windup', (id, _name, preset) => {
        const ability = getAbility(id);
        const windupEnd = ability?.prefireTime ?? 0;
        expect(windupEnd).toBeGreaterThan(0);
        expect(speedMultiplierAt(id, windupEnd * 0.5)).toBeCloseTo(WINDUP_MOVEMENT_MULTIPLIERS[preset]);
    });

    it('a swift weapon shows the Swift keyword and a stopped one does not', () => {
        expect(getAbilityTooltipLines(getAbility('0203')!)).toContain(SWIFT_KEYWORD_TOOLTIP_LINE);
        expect(getAbilityTooltipLines(getAbility('0120')!)).not.toContain(SWIFT_KEYWORD_TOOLTIP_LINE);
    });
});
