import { describe, expect, it } from 'vitest';
// Load AbilityRegistry before ability modules so CastBehaviours finishes exporting first (circular imports).
import { getAbility } from '../../abilities/AbilityRegistry';
import type { IAbilityPreviewGraphics } from '../../abilities/Ability';
import type { ResolvedTarget } from '../../game/types';
import type { Unit } from '../../game/units/Unit';
import { createWindSlideTargetPreview, WIND_SLIDE_INTERVAL_ID, windSlidePx } from './windSlide';
import {
    WHIRLING_EDGE_ABILITY_ID,
    WIND_BLADE_ABILITY_ID,
    WIND_SLASH_ABILITY_ID,
    WIND_SLIDE_DURATION,
} from './winddancerConstants';

type Seg = { from: { x: number; y: number }; to: { x: number; y: number } };

function recorder(): { gr: IAbilityPreviewGraphics; lines: Seg[]; cleared: () => boolean } {
    const lines: Seg[] = [];
    let at = { x: 0, y: 0 };
    let wasCleared = false;
    const gr: IAbilityPreviewGraphics = {
        clear: () => {
            wasCleared = true;
        },
        moveTo: (x, y) => {
            at = { x, y };
        },
        lineTo: (x, y) => {
            lines.push({ from: at, to: { x, y } });
            at = { x, y };
        },
        circle: () => {},
        fill: () => {},
        stroke: () => {},
    };
    return { gr, lines, cleared: () => wasCleared };
}

const CASTER = { x: 100, y: 100, radius: 10 } as Unit;
const pixel = (x: number, y: number): ResolvedTarget => ({ type: 'pixel', position: { x, y } });

describe('Wind Slide targeting indicator', () => {
    it('draws the full slide even when the mouse is closer than the slide distance', () => {
        const { gr, lines } = recorder();
        const close = { x: 100 + windSlidePx(CASTER) / 4, y: 100 };
        createWindSlideTargetPreview({ abilityId: WIND_BLADE_ABILITY_ID })(gr, CASTER, [], close, []);
        expect(lines[0]).toEqual({ from: { x: 100, y: 100 }, to: { x: 100 + windSlidePx(CASTER), y: 100 } });
    });

    it('a close slide pick still ends a full slide away', () => {
        const { gr, lines } = recorder();
        let origin: { x: number; y: number } | null = null;
        const close = pixel(110, 100);
        createWindSlideTargetPreview({ abilityId: WIND_SLASH_ABILITY_ID, afterSlide: (_g, _c, o) => (origin = o) })(
            gr,
            CASTER,
            [close],
            { x: 0, y: 0 },
            [],
        );
        const end = { x: 100 + windSlidePx(CASTER), y: 100 };
        expect(lines[0]).toEqual({ from: { x: 100, y: 100 }, to: end });
        expect(origin).toEqual(end);
    });

    it('draws the slide from the caster toward the mouse, capped at the slide distance', () => {
        const { gr, lines, cleared } = recorder();
        createWindSlideTargetPreview({ abilityId: WIND_BLADE_ABILITY_ID })(gr, CASTER, [], { x: 400, y: 100 }, []);
        expect(lines[0]).toEqual({ from: { x: 100, y: 100 }, to: { x: 100 + windSlidePx(CASTER), y: 100 } });
        expect(cleared()).toBe(false);
    });

    it('keeps the chosen slide drawn and hands later picks its end as their origin', () => {
        const { gr, lines } = recorder();
        let origin: { x: number; y: number } | null = null;
        createWindSlideTargetPreview({ abilityId: WIND_BLADE_ABILITY_ID, afterSlide: (_g, _c, o) => (origin = o) })(
            gr,
            CASTER,
            [pixel(100, 400)],
            { x: 0, y: 0 },
            [],
        );
        const end = { x: 100, y: 100 + windSlidePx(CASTER) };
        expect(lines[0]).toEqual({ from: { x: 100, y: 100 }, to: end });
        expect(origin).toEqual(end);
    });

    it.each([WIND_BLADE_ABILITY_ID, WIND_SLASH_ABILITY_ID, WHIRLING_EDGE_ABILITY_ID])(
        'card %s: once its cast has slid (the playahead pause for the next pick), draws no second slide',
        (abilityId) => {
            // The playahead has run the slide: the caster stands where it stopped, mid-cast past the slide.
            const slid = {
                ...CASTER,
                localClockActive: false,
                activeAbilities: [{ abilityId, startTime: 0 }],
            } as unknown as Unit;
            const engine = { gameTime: WIND_SLIDE_DURATION + 0.1 };
            const { gr, lines } = recorder();
            getAbility(abilityId)!.renderTargetingPreviewSelectedTargets!(gr, slid, [pixel(400, 100)], { x: 100, y: 400 }, [], engine);
            // Nothing is drawn along the slide pick's direction (east) from the caster.
            const eastFromCaster = lines.filter((l) => l.from.x === 100 && l.from.y === 100 && l.to.x > 100 && l.to.y === 100);
            expect(eastFromCaster).toEqual([]);
        },
    );

    it('keeps the taken slide drawn once the cast has slid, from where it started to where it stopped', () => {
        const start = { x: 40, y: 100 };
        const stop = { x: CASTER.x, y: CASTER.y };
        const slid = {
            ...CASTER,
            localClockActive: false,
            activeAbilities: [{
                abilityId: WIND_BLADE_ABILITY_ID,
                startTime: 0,
                castBehaviourPayloads: {
                    [`${WIND_SLIDE_INTERVAL_ID}_0`]: {
                        startX: start.x,
                        startY: start.y,
                        endX: stop.x,
                        endY: stop.y,
                        totalDistance: stop.x - start.x,
                    },
                },
            }],
        } as unknown as Unit;
        const { gr, lines } = recorder();
        createWindSlideTargetPreview({ abilityId: WIND_BLADE_ABILITY_ID })(
            gr,
            slid,
            [pixel(400, 100)],
            { x: 100, y: 400 },
            [],
            { gameTime: WIND_SLIDE_DURATION + 0.1 },
        );
        expect(lines).toContainEqual({ from: start, to: stop });
        // The caster has already arrived, so the old pick must not start another slide past the stop.
        expect(lines.filter((l) => l.from.x === stop.x && l.to.x > stop.x)).toEqual([]);
    });

    it('later picks start from the caster once the cast has slid', () => {
        const slid = {
            ...CASTER,
            localClockActive: false,
            activeAbilities: [{ abilityId: WIND_BLADE_ABILITY_ID, startTime: 0 }],
        } as unknown as Unit;
        let origin: { x: number; y: number } | null = null;
        createWindSlideTargetPreview({ abilityId: WIND_BLADE_ABILITY_ID, afterSlide: (_g, _c, o) => (origin = o) })(
            recorder().gr,
            slid,
            [pixel(400, 100)],
            { x: 0, y: 0 },
            [],
            { gameTime: WIND_SLIDE_DURATION + 0.1 },
        );
        expect(origin).toEqual({ x: 100, y: 100 });
    });

    it.each([WIND_BLADE_ABILITY_ID, WIND_SLASH_ABILITY_ID, WHIRLING_EDGE_ABILITY_ID])(
        'card %s draws the slide indicator while its slide is picked',
        (abilityId) => {
            const { gr, lines } = recorder();
            // Timing-select cards only get the selected-targets hook called while targeting.
            getAbility(abilityId)!.renderTargetingPreviewSelectedTargets!(gr, CASTER, [], { x: 400, y: 100 }, []);
            expect(lines[0]?.from).toEqual({ x: 100, y: 100 });
        },
    );
});
