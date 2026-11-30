/**
 * Wind Slide - the short slide that opens Wind Blade, Wind Slash and Whirling Edge. The cast's first pick is
 * where to slide: the caster dashes {@link WIND_SLIDE_BODY_LENGTHS} of its own body lengths toward it
 * (terrain-aware, at constant speed, so a short pick arrives early), then the card's own beat plays from
 * where it stopped. A pick on the caster means no slide.
 *
 * To give a card the slide:
 *  - make {@link windSlideInterval} its first timing and start the card's own timings at `WIND_SLIDE_DURATION`;
 *  - give the card's later beats their own `select` targetDef (so the slide pick never feeds them);
 *  - in its targeting preview, draw {@link drawWindSlidePreview} for the first pick, and draw later picks from
 *    {@link windSlideEnd} (where the caster will be once the slide is over).
 */

import type { IAbilityPreviewGraphics } from '../../abilities/Ability';
import { AbilityPhase, type AbilityTimingInterval } from '../../abilities/abilityTimings';
import { CastBehaviours } from '../../abilities/CastBehaviours';
import {
    drawTerrainAwareMovementLine,
    resolveTerrainAwareMovementDisplacement,
} from '../../abilities/previewHelpers';
import { nullHitbox } from '../../hitboxes';
import { getThemeById } from '../../themes/abilityTheme';
import { WIND_SLIDE_BODY_LENGTHS, WIND_SLIDE_DURATION, bodyLengthPx } from './winddancerConstants';

export const WIND_SLIDE_LABEL = 'Slide to';
export const WIND_SLIDE_INTERVAL_ID = 'slide';
const WIND_SLIDE_COLLISION_STEP = 4;

type Point = { x: number; y: number };
type Caster = Point & { radius: number };

/** Distance of one slide: two of the caster's body lengths, so it follows the caster's size. */
export function windSlidePx(caster: { radius: number }): number {
    return WIND_SLIDE_BODY_LENGTHS * bodyLengthPx(caster);
}

/** The slide timing: the cast's first pick, and a constant-speed dash toward it over `WIND_SLIDE_DURATION`. */
export function windSlideInterval(): AbilityTimingInterval {
    return {
        id: WIND_SLIDE_INTERVAL_ID,
        start: 0,
        end: WIND_SLIDE_DURATION,
        abilityPhase: AbilityPhase.Active,
        timelineLabel: 'Slide',
        targetDef: { kind: 'select', label: WIND_SLIDE_LABEL, hitbox: nullHitbox, filter: 'any', allowMiss: true },
        behaviour: CastBehaviours.Dash()
            .withMaxDistanceFn(windSlidePx)
            .withCollisionStep(WIND_SLIDE_COLLISION_STEP)
            .withConstantSpeed(),
    };
}

/** The slide pick's position from the picks so far (the first one), or null before it is made. */
export function windSlidePick(currentTargets: readonly unknown[]): Point | null {
    const first = currentTargets[0] as { position?: Point } | undefined;
    return first?.position ?? null;
}

/** Where the caster stops when it slides toward `toward` (terrain-aware, same maths as the dash). */
export function windSlideEnd(caster: Caster, toward: Point, gameState?: unknown): Point {
    const { dx, dy } = resolveTerrainAwareMovementDisplacement(
        caster.x,
        caster.y,
        toward.x,
        toward.y,
        windSlidePx(caster),
        gameState,
        WIND_SLIDE_COLLISION_STEP,
    );
    return { x: caster.x + dx, y: caster.y + dy };
}

/**
 * Where a later pick's preview should start: the end of the slide once it is picked, else the caster.
 */
export function windSlideOrigin(caster: Caster, currentTargets: readonly unknown[], gameState?: unknown): Point {
    const pick = windSlidePick(currentTargets);
    return pick ? windSlideEnd(caster, pick, gameState) : { x: caster.x, y: caster.y };
}

/** The slide path toward the mouse (terrain-aware), with a ring where the caster stops. Returns the stop. */
export function drawWindSlidePreview(
    gr: IAbilityPreviewGraphics,
    caster: Caster,
    mouseWorld: Point,
    gameState?: unknown,
): { endX: number; endY: number; distance: number; dx: number; dy: number } {
    const color = getThemeById('winddancer').primaryNum;
    return drawTerrainAwareMovementLine(gr, caster.x, caster.y, mouseWorld.x, mouseWorld.y, windSlidePx(caster), {
        gameState,
        collisionStep: WIND_SLIDE_COLLISION_STEP,
        style: { lineStroke: { color, width: 3, alpha: 0.8 } },
        endpointRadius: caster.radius,
    });
}
