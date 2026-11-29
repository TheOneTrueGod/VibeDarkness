import { describe, expect, it } from 'vitest';
import { WINDDANCER_THEME } from '../../themes/abilityThemes';
import { resolveAbilityTheme } from '../../themes/abilityTheme';
import { CIRCLE_LAYER_STACKS, circleFrame, circlePalette, circleShapes, getCircleLayer, type CircleFrameInput, type CircleShape } from './layeredCircle';
import { SPELL_CIRCLE_STYLE_WINDDANCER, getSpellCircleStyle } from './spellCircles';

const theme = resolveAbilityTheme(WINDDANCER_THEME);
const PALETTE = circlePalette(theme.primaryNum, theme.secondaryNum);
const BASE: CircleFrameInput = { time: 1.3, charge: 0.6, linger: 0, intensity: 0.5, radius: 62, casterRadius: 20 };
const frame = (o: Partial<CircleFrameInput> = {}) => circleFrame({ ...BASE, ...o });

function coords(s: CircleShape): number[] {
    switch (s.kind) {
        case 'strip':
            return [...s.left, ...s.right, s.alpha];
        case 'line':
            return [s.x1, s.y1, s.x2, s.y2, s.width, s.alpha];
        case 'soft':
        case 'ring':
        case 'disc':
            return [s.x, s.y, s.r, s.alpha];
    }
}

const count = (ids: readonly string[], f: ReturnType<typeof frame>) => {
    const s = circleShapes(ids, f, PALETTE);
    return s.ground.length + s.glow.length + s.over.length;
};

describe('Eye of the storm layers', () => {
    const IDS = ['windWall', 'windMotes', 'windPulse'];

    it('registers the three layers with their names', () => {
        expect(IDS.map((id) => getCircleLayer(id)?.name)).toEqual(['Cyclone wall', 'Orbiting motes', 'Pressure pulse']);
    });

    for (const id of IDS) {
        it(`${id} draws finite shapes at intensity 0, 0.5 and 1, charging and after the cast`, () => {
            for (const intensity of [0, 0.5, 1]) {
                for (const phase of [{ charge: 0.6, linger: 0 }, { charge: 1, linger: 0.5 }]) {
                    const s = circleShapes([id], frame({ intensity, castTime: 1.1, ...phase }), PALETTE);
                    const all = [...s.ground, ...s.glow, ...s.over];
                    expect(all.length, `${id} at ${intensity}`).toBeGreaterThan(0);
                    for (const shape of all) for (const n of coords(shape)) expect(Number.isFinite(n)).toBe(true);
                }
            }
        });
    }

    it('the stack draws more shapes at intensity 1 than at 0', () => {
        expect(count(CIRCLE_LAYER_STACKS.eyeOfTheStorm, frame({ intensity: 1 }))).toBeGreaterThan(count(CIRCLE_LAYER_STACKS.eyeOfTheStorm, frame({ intensity: 0 })));
    });

    it('the winddancer style resolves to the eyeOfTheStorm layers', () => {
        const style = getSpellCircleStyle(SPELL_CIRCLE_STYLE_WINDDANCER);
        expect(style?.data?.layers).toEqual(CIRCLE_LAYER_STACKS.eyeOfTheStorm);
        expect(style?.data?.primaryColor).toBe(theme.primaryNum);
    });
});
