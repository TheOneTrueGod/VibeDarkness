import { describe, expect, it } from 'vitest';
// The registry first: it loads the ability modules in the order their imports need.
import { getAbility } from '../../abilities/AbilityRegistry';
import { SpellCircleBehaviour } from '../../abilities/CastBehaviours/SpellCircleBehaviour';
import { AbilityPhase, type AbilityTimingInterval } from '../../abilities/abilityTimings';
import { SPELL_CIRCLE_STYLE_GRAVITY } from '../../game/spellCircles/spellCircles';
import { EASE_BURDENS_PREFIRE_TIME, GRAVITY_SPELL_CIRCLE_MAX_INTENSITY } from './gravityConstants';

/** Every Gravity core ability (group 09). */
const GRAVITY_ABILITIES = ['0901', '0902', '0903', '0904', '0905', '0906'].map((id) => getAbility(id)!);

function windupCircle(ability: (typeof GRAVITY_ABILITIES)[number]): SpellCircleBehaviour | undefined {
    const windup = (ability.abilityTimings as AbilityTimingInterval[]).find((t) => t.abilityPhase === AbilityPhase.Windup);
    const entry = windup?.castBehaviours?.find((e) => e.behaviour instanceof SpellCircleBehaviour);
    return entry?.behaviour as SpellCircleBehaviour | undefined;
}

describe('Gravity spell circles', () => {
    it('every Gravity ability draws the vortex over its windup, between none and the cap', () => {
        for (const ability of GRAVITY_ABILITIES) {
            const circle = windupCircle(ability);
            expect(circle, ability.id).toBeDefined();
            expect(circle!.config.style).toBe(SPELL_CIRCLE_STYLE_GRAVITY);
            expect(circle!.config.intensity, ability.id).toBeGreaterThan(0);
            // Today's abilities stay under the cap so stronger ones have room to look heavier.
            expect(circle!.config.intensity, ability.id).toBeLessThan(GRAVITY_SPELL_CIRCLE_MAX_INTENSITY);
        }
    });

    it('Ease Burdens keeps its circle through the mid-charge pick, landing with the haste', () => {
        const ease = GRAVITY_ABILITIES.find((a) => a.id === '0906')!;
        expect(windupCircle(ease)!.config.castSeconds).toBe(EASE_BURDENS_PREFIRE_TIME);
    });
});
