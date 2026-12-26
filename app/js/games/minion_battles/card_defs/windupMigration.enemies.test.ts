/**
 * Enemy abilities keep their windup movement feel through the preset system: a functional check on the
 * speed `getUnitEffectiveSpeed` gives mid-windup, not a list of every card.
 */
import { describe, expect, it } from 'vitest';
// Load the registry first so card modules initialise in their normal order.
import { getAbility } from '../abilities/AbilityRegistry';
import { getAbilityTooltipLines } from '../abilities/abilityTooltipLines';
import { SWIFT_KEYWORD_TOOLTIP_LINE, WINDUP_MOVEMENT_MULTIPLIERS } from '../abilities/windupMovement';
import { Unit } from '../game/units/Unit';
import { getUnitEffectiveSpeed } from '../game/units/unitAbilityQueries';
import './dark_animals/0003_DarkWolfBite/0003Ability';
import './0022_ThornbinderThornBurst/0022Ability';

const SPEED = 100;

function speedMultiplierAt(abilityId: string, castElapsed: number): number {
    const unit = new Unit({
        id: 'caster',
        x: 0,
        y: 0,
        hp: 100,
        maxHp: 100,
        speed: SPEED,
        teamId: 'enemy',
        ownerId: 'ai',
        characterId: 'enemy',
        name: 'Caster',
        abilities: [abilityId],
    });
    unit.activeAbilities = [{ abilityId, startTime: 0, targets: [] } as never];
    return getUnitEffectiveSpeed(unit, castElapsed) / SPEED;
}

describe('enemy windup movement presets', () => {
    it.each([
        ['0003', 'Dark Wolf Bite', 'stopped'],
        ['0022', 'Thorn Burst', 'swift'],
        ['1201', 'Warden Shackle', 'stopped'],
        ['1202', 'Warden Slam', 'stopped'],
        ['1203', 'Warden Chain Strip', 'stopped'],
        ['1204', 'Warden Chain Flick', 'swift'],
        ['1205', 'Warden Call', 'swift'],
    ] as const)('%s (%s) moves at the %s preset mid-windup', (id, _name, preset) => {
        const windupEnd = getAbility(id)?.prefireTime ?? 0;
        expect(windupEnd).toBeGreaterThan(0);
        expect(speedMultiplierAt(id, windupEnd * 0.5)).toBeCloseTo(WINDUP_MOVEMENT_MULTIPLIERS[preset]);
    });

    it('the Warden’s Slam stays planted through its recovery, the Wolf Bite is free after its windup', () => {
        const slam = getAbility('1202')!;
        expect(speedMultiplierAt('1202', (slam.prefireTime ?? 0) + 0.05)).toBe(0);
        const bite = getAbility('0003')!;
        expect(speedMultiplierAt('0003', (bite.prefireTime ?? 0) + 0.05)).toBe(1);
    });

    it('a swift enemy ability shows the Swift keyword and a stopped one does not', () => {
        expect(getAbilityTooltipLines(getAbility('0022')!)).toContain(SWIFT_KEYWORD_TOOLTIP_LINE);
        expect(getAbilityTooltipLines(getAbility('0003')!)).not.toContain(SWIFT_KEYWORD_TOOLTIP_LINE);
    });
});
