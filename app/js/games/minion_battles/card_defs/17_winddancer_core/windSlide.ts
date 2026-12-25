/**
 * Wind Slide - the short slide that opens Wind Blade and Wind Slash. The cast's first pick is the
 * direction: the caster always dashes {@link WIND_SLIDE_BODY_LENGTHS} of its own body lengths that way
 * (terrain-aware; a closer pick does not shorten it), then the card's own beat plays from where it
 * stopped. A pick on the caster has no direction and means no slide.
 *
 * To give a card the slide:
 *  - make {@link windSlideInterval} its first timing and start the card's own timings at `WIND_SLIDE_DURATION`;
 *  - give the card's later beats their own `select` targetDef (so the slide pick never feeds them);
 *  - set its `renderTargetingPreviewSelectedTargets` to {@link createWindSlideTargetPreview}, which draws the
 *    slide indicator and hands later picks the slide's end as their origin.
 */

import type { IAbilityPreviewGraphics } from '../../abilities/Ability';
import { AbilityPhase, type AbilityTimingInterval } from '../../abilities/abilityTimings';
import { CastBehaviours } from '../../abilities/CastBehaviours';
import {
    drawTerrainAwareMovementLine,
    type RenderTargetingPreviewFn,
} from '../../abilities/previewHelpers';
import type { ResolvedTarget } from '../../game/types';
import { getCastElapsed } from '../../game/time/actorClock';
import type { Unit } from '../../game/units/Unit';
import { nullHitbox } from '../../hitboxes';
import { getThemeById } from '../../themes/abilityTheme';
import { WIND_SLIDE_BODY_LENGTHS, WIND_SLIDE_DURATION, bodyLengthPx } from './winddancerConstants';

export const WIND_SLIDE_LABEL = 'Slide to';
export const WIND_SLIDE_INTERVAL_ID = 'slide';
const WIND_SLIDE_COLLISION_STEP = 4;

type Point = { x: number; y: number };

/** Distance of one slide: 1.12 of the caster's body lengths, so it follows the caster's size. */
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
            .withConstantSpeed()
            .withTravelFullDistance(),
    };
}

/** The slide pick's position from the picks so far (the first one), or null before it is made. */
export function windSlidePick(currentTargets: readonly unknown[]): Point | null {
    const first = currentTargets[0] as { position?: Point } | undefined;
    return first?.position ?? null;
}

type SlideStop = { endX: number; endY: number; distance: number; dx: number; dy: number };

export interface WindSlideTargetPreviewOptions {
    /** The card's ability id: a cast of it already past the slide means the caster has slid (playahead). */
    abilityId: string;
    /** Extra drawing while the slide is being picked (e.g. Wind Slash's arc where the slide stops). */
    whileSliding?: (gr: IAbilityPreviewGraphics, caster: Unit, stop: SlideStop, gameState?: unknown) => void;
    /** The card's later picks, drawn from `origin` (where the caster stops once the slide is over). */
    afterSlide?: (
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        origin: Point,
        mouseWorld: Point,
        currentTargets: ResolvedTarget[],
        gameState?: unknown,
    ) => void;
}

/**
 * True when `caster` already has a cast of `abilityId` that is past its slide. That is where the
 * interactive targeting playahead pauses for a later pick: the slide has really happened, so the caster
 * already stands where it stopped.
 */
export function hasCastSlid(caster: Unit, abilityId: string, gameState?: unknown): boolean {
    const gameTime = (gameState as { gameTime?: number } | undefined)?.gameTime;
    if (typeof gameTime !== 'number') return false;
    const cast = caster.activeAbilities?.find((a) => a.abilityId === abilityId);
    return cast != null && getCastElapsed(caster, cast, { gameTime }) >= WIND_SLIDE_DURATION - 1e-6;
}

/**
 * The targeting indicator for a card that opens with the Wind Slide. Wire it as the card's
 * `renderTargetingPreviewSelectedTargets` (cards whose picks come from timing `select` targetDefs never
 * get `renderTargetingPreview` called). While the slide is being picked it draws the full slide distance
 * toward the mouse (a closer aim does not shorten it); after that it keeps the chosen slide drawn and hands the later picks to `afterSlide`, from
 * the slide's end. When the cast has already slid (the playahead paused for a later pick,
 * {@link hasCastSlid}), the slide that was taken stays drawn, from where it started to where the caster
 * stopped, and the later picks start from the caster. It never clears `gr`, so it draws on top of a later
 * pick's own hitbox preview.
 */
export function createWindSlideTargetPreview(options: WindSlideTargetPreviewOptions): RenderTargetingPreviewFn {
    return (gr, caster, currentTargets, mouseWorld, _units, gameState) => {
        const pick = windSlidePick(currentTargets);
        if (pick && hasCastSlid(caster, options.abilityId, gameState)) {
            drawTakenSlide(gr, caster, options.abilityId);
            options.afterSlide?.(gr, caster, { x: caster.x, y: caster.y }, mouseWorld, currentTargets, gameState);
            return;
        }
        if (!pick) {
            const stop = drawWindSlidePreview(gr, caster, mouseWorld, gameState);
            options.whileSliding?.(gr, caster, stop, gameState);
            return;
        }
        const stop = drawWindSlidePreview(gr, caster, pick, gameState);
        options.afterSlide?.(gr, caster, { x: stop.endX, y: stop.endY }, mouseWorld, currentTargets, gameState);
    };
}

/** Payload key of the slide dash (`${interval.id}_${bIdx}` for the slide interval's only behaviour). */
const SLIDE_PAYLOAD_KEY = `${WIND_SLIDE_INTERVAL_ID}_0`;

type TakenSlide = { startX: number; startY: number; endX: number; endY: number; totalDistance: number };

/** The dash the live cast already ran, or null before it has a recorded start. */
function takenSlide(caster: Unit, abilityId: string): TakenSlide | null {
    const cast = caster.activeAbilities?.find((a) => a.abilityId === abilityId);
    const raw = cast?.castBehaviourPayloads?.[SLIDE_PAYLOAD_KEY];
    if (!raw || typeof raw !== 'object') return null;
    const payload = raw as Partial<TakenSlide>;
    if (
        typeof payload.startX !== 'number' || typeof payload.startY !== 'number'
        || typeof payload.endX !== 'number' || typeof payload.endY !== 'number'
        || typeof payload.totalDistance !== 'number' || payload.totalDistance <= 0
    ) return null;
    return payload as TakenSlide;
}

/**
 * The slide that already happened, drawn from its start to where it stopped. Drawing from the caster
 * toward the old pick would start a second slide, because the playahead has already moved the caster.
 */
function drawTakenSlide(gr: IAbilityPreviewGraphics, caster: Unit, abilityId: string): void {
    const slide = takenSlide(caster, abilityId);
    if (!slide) return;
    const color = getThemeById('winddancer').primaryNum;
    gr.moveTo(slide.startX, slide.startY);
    gr.lineTo(slide.endX, slide.endY);
    gr.stroke({ color, width: 3, alpha: 0.8 });
    gr.circle(slide.endX, slide.endY, caster.radius);
    gr.stroke({ color, width: 2, alpha: 0.8 });
}

/** The slide path toward the mouse (stopped by terrain and by a chain on the caster), with a ring where the caster stops. Returns the stop. */
export function drawWindSlidePreview(
    gr: IAbilityPreviewGraphics,
    caster: Unit,
    mouseWorld: Point,
    gameState?: unknown,
): SlideStop {
    const color = getThemeById('winddancer').primaryNum;
    return drawTerrainAwareMovementLine(gr, caster.x, caster.y, mouseWorld.x, mouseWorld.y, windSlidePx(caster), {
        gameState,
        collisionStep: WIND_SLIDE_COLLISION_STEP,
        travelFullDistance: true,
        mover: caster,
        style: { lineStroke: { color, width: 3, alpha: 0.8 } },
        endpointRadius: caster.radius,
    });
}
