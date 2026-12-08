import { describe, expect, it } from 'vitest';
import { GRAVITY_LOCUS_FIELD_COLORS, gravityLocusFieldFade } from './gravityLocusField';
import { GRAVITY_SPELL_CIRCLE_COLORS } from '../spellCircles/spellCircles';

describe('gravityLocusField', () => {
    it('paints in the Gravity spell circle palette', () => {
        expect(GRAVITY_LOCUS_FIELD_COLORS).toEqual(GRAVITY_SPELL_CIRCLE_COLORS);
    });

    it('fades in at the start and out at the end of the field', () => {
        expect(gravityLocusFieldFade(0, 0, 4)).toBe(0);
        expect(gravityLocusFieldFade(2, 0.5, 4)).toBe(1);
        expect(gravityLocusFieldFade(4, 1, 4)).toBe(0);
    });
});
