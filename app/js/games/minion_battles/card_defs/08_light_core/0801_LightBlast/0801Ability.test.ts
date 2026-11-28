import { describe, expect, it } from 'vitest';
import { getBrightDef } from '../../../abilities/brightKeyword';
import { DEFAULT_LIGHT_TYPE } from '../../../game/lighting/lightTypes';
import {
    LIGHT_BLAST_ABILITY_ID,
    LIGHT_BLAST_BRIGHT_MAGNITUDE,
    LIGHT_BLAST_RADIUS,
    getLightBlastRadius,
} from './0801Constants';
import { LIGHT_INCREASED_RADIANCE_RANGE_MULT } from '../../../../../researchTrees/trees/light';

describe('Light Blast leftover light', () => {
    it('leaves a Bright 3 FireLight: brightness 3 at radius 2', () => {
        expect(LIGHT_BLAST_BRIGHT_MAGNITUDE).toBe(3);
        expect(getBrightDef(LIGHT_BLAST_BRIGHT_MAGNITUDE)).toEqual({ lightAmount: 3, radius: 2 });
        expect(DEFAULT_LIGHT_TYPE).toBe('FireLight');
    });
});

describe('Light Blast radius', () => {
    it('uses the base radius with no research', () => {
        expect(getLightBlastRadius()).toBe(LIGHT_BLAST_RADIUS);
    });

    it('multiplies radius by rangeMult', () => {
        expect(
            getLightBlastRadius({
                abilityModifiers: { [LIGHT_BLAST_ABILITY_ID]: { rangeMult: LIGHT_INCREASED_RADIANCE_RANGE_MULT } },
            }),
        ).toBe(LIGHT_BLAST_RADIUS * LIGHT_INCREASED_RADIANCE_RANGE_MULT);
    });
});
