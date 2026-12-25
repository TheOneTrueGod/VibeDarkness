/**
 * The bell: the Jailor walks to the middle of the yard and tolls, and most of the floor is struck at once. The floor
 * is cut into three (`YARD_SECTIONS`) and into rings round the middle; a toll strikes two thirds whole and every
 * other ring of the last one, always with the ring at his feet, so there is one third to run to and a ring in it to
 * stand in. `defineBell` builds The Bell (one toll, 1908) and Twice Round (two, 1909).
 *
 * What a cast shows, in order: he walks, the thirds and rings glow with nothing marked, then all of a toll is marked
 * at once and lands when its window closes. A second toll is marked the moment the first one lands, in a third the
 * heroes can walk to from where that one left them.
 *
 * Which floor is safe changes with every toll of the battle and is kept in two battle variables, so it carries on
 * from one cast to the next: the other rings each time, and never the same third twice in a row.
 */

import type { AbilityStatic, ActivePreviewEngineContext, IAbilityPreviewGraphics } from '../../abilities/Ability';
import { AbilityPhase, type AbilityTimingInterval } from '../../abilities/abilityTimings';
import { CastBehaviours } from '../../abilities/CastBehaviours';
import {
    renderShapeStrikeTelegraph,
    type ShapeStrikeResult,
} from '../../abilities/CastBehaviours/ShapeStrikeBehaviour';
import type { CastBehaviourTickContext } from '../../abilities/castBehaviourTypes';
import { defineAbility } from '../../abilities/defineAbility';
import {
    clipToRect,
    rayThroughRect,
    strikeShapeOutline,
    strikeShapesTouch,
    type Point,
    type StrikeShape,
    type WorldRect,
} from '../../abilities/strikeShapes';
import { sliceShape } from '../../game/arenas/areaSections';
import { getClosingArea } from '../../game/arenas/closingAreaView';
import { getBattleVariable, setBattleVariable } from '../../game/battleVariables';
import { BELL_TOLL_EFFECT_TYPE } from '../../game/effect_defs/jailorEffects';
import { Effect } from '../../game/effects/Effect';
import { getActorTempo, getCastElapsedAt } from '../../game/time/actorClock';
import type { ActiveAbility } from '../../game/types';
import { UNIT_SIZE_MAP } from '../../game/units/unit_defs/unitConstants';
import type { Unit } from '../../game/units/Unit';
import type { CardDef } from '../types';
import {
    JAILOR_BELL,
    JAILOR_BELL_VARIABLE,
    JAILOR_BIG_DAMAGE,
    JAILOR_IRON,
    JAILOR_STEEL,
    YARD_SECTIONS,
} from './jailorConstants';
import {
    bigStrike,
    landBigStrike,
    livingHeroes,
    SCRIPTED_CAST,
    walkToYardMiddle,
    YARD_REACH_PX,
    yardMiddle,
} from './jailorStrikes';

/** Which rings of the safe third are left alone: the second and fourth from the middle, or the third and fifth. */
export type BellRings = 'near' | 'far';

/** One toll: the third with safe floor in it, and which of its rings are safe. */
export interface BellToll {
    third: number;
    rings: BellRings;
}

/** The last toll's safe third, counted from 1 (0 = no toll yet). */
export const JAILOR_BELL_THIRD_VARIABLE = 'jailor_bell_third';
/** The last toll's safe rings: 1 near, 2 far (0 = no toll yet). */
export const JAILOR_BELL_RINGS_VARIABLE = 'jailor_bell_rings';
const RINGS_BY_VALUE: readonly BellRings[] = ['near', 'far'];

const HERO_RADIUS_PX = UNIT_SIZE_MAP.Medium;
/** Safe floor is looked over in steps of this many px, starting this far clear of the marked floor. */
const SPOT_STEP_PX = 12;
const SPOT_CLEARANCE_PX = 1;
/** Draw with a wide span: the engine generator's low bits repeat, so a small range would cycle (see abilityRotation). */
const RNG_SPAN = 0x40000000;

const TOLL_EFFECT_SEC = 1.1;
/** How bright the lines and rings are once they have come up, and while a toll is marked. */
const LINES_ALPHA = 0.55;
const LINES_ALPHA_MARKED = 0.25;

// --- What a toll strikes ------------------------------------------------------------

function isSafeRing(ring: number, rings: BellRings): boolean {
    return ring > 0 && ring % 2 === (rings === 'near' ? 1 : 0);
}

/** Rings (by index) of the safe third as sectors, from `ringEdgesPx`. */
function ringSectors(centre: Point, toll: BellToll, safe: boolean): StrikeShape[] {
    const edges = JAILOR_BELL.ringEdgesPx;
    const spans: [number, number][] = [];
    for (let ring = 0; ring + 1 < edges.length; ring++) {
        if (isSafeRing(ring, toll.rings) !== safe) continue;
        const last = spans[spans.length - 1];
        // Neighbours are one piece: no line down the middle of struck floor.
        if (last && last[1] === edges[ring]) last[1] = edges[ring + 1]!;
        else spans.push([edges[ring]!, edges[ring + 1]!]);
    }
    return spans.map(([r0, r1]) => sliceShape(YARD_SECTIONS, centre, toll.third, r0, r1));
}

/** Everything a toll strikes. */
export function bellShapes(centre: Point, toll: BellToll): StrikeShape[] {
    const reach = Math.max(...JAILOR_BELL.ringEdgesPx);
    const others = Array.from({ length: YARD_SECTIONS.slices }, (_, third) => third).filter((t) => t !== toll.third);
    return [
        ...others.map((third) => sliceShape(YARD_SECTIONS, centre, third, 0, reach)),
        ...ringSectors(centre, toll, false),
    ];
}

/** The floor a toll leaves alone. */
export function bellSafeShapes(centre: Point, toll: BellToll): StrikeShape[] {
    return ringSectors(centre, toll, true);
}

/** Spots on `floor` where a hero can stand through the toll, a step apart, all over its safe floor. */
export function bellSafeSpots(
    centre: Point,
    toll: BellToll,
    floor: WorldRect,
    isOpen: (x: number, y: number) => boolean = () => true,
): Point[] {
    const struck = bellShapes(centre, toll);
    const margin = HERO_RADIUS_PX * JAILOR_BELL.bodyShare + SPOT_CLEARANCE_PX;
    const spots: Point[] = [];
    for (const safe of bellSafeShapes(centre, toll)) {
        if (safe.kind !== 'sector') continue;
        for (let r = safe.r0 + margin; r <= safe.r1 - margin; r += SPOT_STEP_PX) {
            for (let a = safe.from; a <= safe.to; a += SPOT_STEP_PX / r) {
                const spot = { x: centre.x + Math.cos(a) * r, y: centre.y + Math.sin(a) * r };
                if (!fitsInside(floor, spot, HERO_RADIUS_PX) || !isOpen(spot.x, spot.y)) continue;
                if (strikeShapesTouch(struck, { ...spot, radius: HERO_RADIUS_PX }, JAILOR_BELL.bodyShare)) continue;
                spots.push(spot);
            }
        }
    }
    return spots;
}

function fitsInside(rect: WorldRect, at: Point, pad: number): boolean {
    return at.x >= rect.x + pad && at.x <= rect.x + rect.w - pad && at.y >= rect.y + pad && at.y <= rect.y + rect.h - pad;
}

// --- Which floor is safe ------------------------------------------------------------

/** The toll marked last, or null before the first one of the battle. */
export function lastBellToll(host: unknown): BellToll | null {
    const third = getBattleVariable(host, JAILOR_BELL_THIRD_VARIABLE);
    const rings = RINGS_BY_VALUE[getBattleVariable(host, JAILOR_BELL_RINGS_VARIABLE) - 1];
    return third > 0 && rings ? { third: third - 1, rings } : null;
}

function otherRings(last: BellToll | null): BellRings {
    return last?.rings === 'near' ? 'far' : 'near';
}

/** The furthest any of the heroes has to walk (world seconds) to the nearest of the spots. */
export function longestWalkSec(heroes: readonly { x: number; y: number; speed: number }[], spots: readonly Point[]): number {
    return Math.max(0, ...heroes.map((hero) => {
        const px = Math.min(...spots.map((s) => Math.hypot(s.x - hero.x, s.y - hero.y)));
        return px / Math.max(1, hero.speed);
    }));
}

/**
 * The safe third of a toll: any but the last one that every hero can still walk to in `seconds` from
 * where they stand, or when there is none, the one with the shortest walk. From one end of the yard to the other is
 * further than the warning lasts, so a third picked blind would sometimes only be reached with a dash.
 */
export function pickBellThird(
    last: BellToll | null,
    seconds: number,
    walkSecTo: (third: number) => number,
    /** Uniform in [0, 1). */
    random: () => number,
): number {
    const walks = Array.from({ length: YARD_SECTIONS.slices }, (_, third) => ({ third, sec: walkSecTo(third) }))
        .filter(({ third }) => third !== last?.third);
    const inTime = walks.filter(({ sec }) => sec <= seconds);
    if (inTime.length > 0) return inTime[Math.floor(random() * inTime.length)]!.third;
    return walks.reduce((best, walk) => (walk.sec < best.sec ? walk : best)).third;
}

/** The floor inside the bars, where they will stop if they are moving. Without a yard, as far as the bell reaches. */
function bellFloor(engine: unknown, centre: Point): WorldRect {
    const yard = getClosingArea(engine);
    if (yard) return yard.closingTo ?? yard.rect;
    const reach = Math.max(...JAILOR_BELL.ringEdgesPx);
    return { x: centre.x - reach, y: centre.y - reach, w: reach * 2, h: reach * 2 };
}

/** Decide the next toll as its window opens; its strike and drawing read it back with `lastBellToll`. */
function markToll({ caster, engine }: CastBehaviourTickContext, windupSec: number): void {
    const last = lastBellToll(engine);
    const rings = otherRings(last);
    const centre = yardMiddle(engine, caster);
    const floor = bellFloor(engine, centre);
    // As fast as they walk right now: one in the slow third, or on slow ground, needs longer to get anywhere.
    const heroes = livingHeroes(engine, caster).map((h) => ({
        x: h.x,
        y: h.y,
        speed: h.speed * getActorTempo(h) * (engine.terrainManager?.getSpeedMultiplier(h.x, h.y) ?? 1),
    }));
    const isOpen = (x: number, y: number) => engine.terrainManager?.isPassable(x, y) ?? true;
    const third = pickBellThird(
        last,
        windupSec - JAILOR_BELL.spareSec,
        (t) => longestWalkSec(heroes, bellSafeSpots(centre, { third: t, rings }, floor, isOpen)),
        () => engine.generateRandomInteger(0, RNG_SPAN - 1) / RNG_SPAN,
    );
    setBattleVariable(engine, JAILOR_BELL_THIRD_VARIABLE, third + 1);
    setBattleVariable(engine, JAILOR_BELL_RINGS_VARIABLE, RINGS_BY_VALUE.indexOf(rings) + 1);
}

// --- Landing ------------------------------------------------------------------------

function landToll(ctx: CastBehaviourTickContext, result: ShapeStrikeResult, isLastToll: boolean): void {
    const { caster, engine } = ctx;
    landBigStrike(ctx, result);
    const centre = yardMiddle(engine, caster);
    engine.addEffect(new Effect({
        x: centre.x,
        y: centre.y,
        duration: TOLL_EFFECT_SEC,
        effectType: BELL_TOLL_EFFECT_TYPE,
        effectRadius: bellFloor(engine, centre).w / 2,
    }));
    if (isLastToll) setBattleVariable(engine, JAILOR_BELL_VARIABLE, getBattleVariable(engine, JAILOR_BELL_VARIABLE) + 1);
}

// --- Drawing ------------------------------------------------------------------------

/** The lines between the thirds and the edges of the rings, inside the bars. */
function drawFloorLines(gr: IAbilityPreviewGraphics, centre: Point, floor: WorldRect, alpha: number): void {
    for (let i = 0; i < YARD_SECTIONS.slices; i++) {
        const a = YARD_SECTIONS.turn + (i * Math.PI * 2) / YARD_SECTIONS.slices;
        const out = rayThroughRect(floor, centre, Math.cos(a), Math.sin(a));
        if (!out) continue;
        gr.moveTo(centre.x, centre.y);
        gr.lineTo(centre.x + Math.cos(a) * out.exit, centre.y + Math.sin(a) * out.exit);
    }
    gr.stroke({ color: JAILOR_IRON, width: 2.5, alpha });
    for (const r of JAILOR_BELL.ringEdgesPx) {
        if (r <= 0) continue;
        let inside = false;
        for (const p of strikeShapeOutline({ kind: 'circle', x: centre.x, y: centre.y, r })) {
            const wasInside = inside;
            inside = fitsInside(floor, p, 0);
            if (!inside) continue;
            if (wasInside) gr.lineTo(p.x, p.y);
            else gr.moveTo(p.x, p.y);
        }
    }
    gr.stroke({ color: JAILOR_IRON, width: 1.5, alpha });
}

/** A thin pale line round the safe floor: stand here. Left out where the bars leave no room for a hero. */
function drawSafeFloor(gr: IAbilityPreviewGraphics, centre: Point, floor: WorldRect, toll: BellToll): void {
    const standable: WorldRect = {
        x: floor.x + HERO_RADIUS_PX,
        y: floor.y + HERO_RADIUS_PX,
        w: floor.w - HERO_RADIUS_PX * 2,
        h: floor.h - HERO_RADIUS_PX * 2,
    };
    for (const shape of bellSafeShapes(centre, toll)) {
        if (shape.kind !== 'sector') continue;
        const outline = strikeShapeOutline(shape);
        const depth = Math.max(0, ...clipToRect(outline, standable).map((p) => Math.hypot(p.x - centre.x, p.y - centre.y)));
        if (depth < shape.r0 + HERO_RADIUS_PX * JAILOR_BELL.bodyShare) continue;
        const [first, ...rest] = clipToRect(outline, floor);
        if (!first) continue;
        gr.moveTo(first.x, first.y);
        for (const p of [...rest, first]) gr.lineTo(p.x, p.y);
    }
    gr.stroke({ color: JAILOR_STEEL, width: 1.5, alpha: 0.9 });
}

// --- The ability ----------------------------------------------------------------------

const SHOW_START = JAILOR_BELL.walkSec;
const TOLLS_START = SHOW_START + JAILOR_BELL.showSec;

function buildTimings(windups: readonly number[]): AbilityTimingInterval[] {
    const timings: AbilityTimingInterval[] = [
        {
            id: 'walk',
            start: 0,
            end: SHOW_START,
            abilityPhase: AbilityPhase.Windup,
            timelineLabel: 'Walks to the bell',
            behaviour: walkToYardMiddle(),
        },
        { id: 'show', start: SHOW_START, end: TOLLS_START, abilityPhase: AbilityPhase.Windup, timelineLabel: 'The floor lights up' },
    ];
    let start = TOLLS_START;
    windups.forEach((windupSec, index) => {
        const end = start + windupSec;
        const strike = bigStrike(({ engine, caster }) => {
            const toll = lastBellToll(engine);
            return toll ? bellShapes(yardMiddle(engine, caster), toll) : [];
        }).withOnLand((ctx, result) => landToll(ctx, result, index === windups.length - 1));
        timings.push({
            id: `toll${index + 1}`,
            start,
            end,
            // Active, so the strike is not taken for the tail of the cast (see ShapeStrikeBehaviour).
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            timelineDanger: 'end',
            timelineLabel: index === 0 ? 'The bell tolls' : 'And again',
            castBehaviours: [
                // Before the strike: it asks which toll this is as the same window opens.
                { timingStart: 'start', behaviour: CastBehaviours.Instant((ctx) => markToll(ctx, windupSec)) },
                { timingStart: 'start', timingEnd: 'end', behaviour: strike },
            ],
        });
        start = end;
    });
    timings.push({
        id: 'cooldown',
        start,
        end: start + JAILOR_BELL.recoverSec,
        abilityPhase: AbilityPhase.Cooldown,
    });
    return timings;
}

export interface BellDef {
    id: string;
    name: string;
    image: string;
    tolls: 1 | 2;
}

export function defineBell({ id, name, image, tolls }: BellDef): { ability: AbilityStatic; card: CardDef } {
    const timings = buildTimings([JAILOR_BELL.windupSec, JAILOR_BELL.secondWindupSec].slice(0, tolls));
    const cooldownStart = timings[timings.length - 1]!.start;
    const castEnd = cooldownStart + JAILOR_BELL.recoverSec;

    function renderBell(
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        active: ActiveAbility,
        gameTime: number,
        engine?: ActivePreviewEngineContext,
    ): void {
        const elapsed = getCastElapsedAt(active, gameTime);
        if (elapsed < SHOW_START || elapsed >= cooldownStart) return;
        const centre = yardMiddle(engine, caster);
        const floor = getClosingArea(engine)?.rect ?? bellFloor(engine, centre);
        const marked = elapsed >= TOLLS_START;
        const comeUp = (elapsed - SHOW_START) / JAILOR_BELL.showSec;
        drawFloorLines(gr, centre, floor, marked ? LINES_ALPHA_MARKED : LINES_ALPHA * comeUp);
        if (!marked) return;
        renderShapeStrikeTelegraph(gr, caster, active, gameTime, engine);
        const toll = lastBellToll(engine);
        if (toll) drawSafeFloor(gr, centre, floor, toll);
    }

    const ability = defineAbility({
        id,
        name,
        image,
        resourceCost: null,
        rechargeTurns: 0,
        maxUses: 1,
        prefireTime: TOLLS_START + JAILOR_BELL.windupSec,
        abilityTimings: timings,
        targets: [],
        // He stands at the bell from the first step to the end; the walk there is the cast's own.
        windupMovement: 'stopped',
        windupMovementUntil: castEnd,
        aiSettings: SCRIPTED_CAST,
        getRange: () => ({ minRange: 0, maxRange: YARD_REACH_PX }),
        getDamage: () => JAILOR_BIG_DAMAGE,
        renderActivePreview: renderBell,
        getTooltipText: () => [
            `Tolls the yard bell${tolls > 1 ? ' twice' : ''}: {${JAILOR_BIG_DAMAGE}} damage everywhere but on the outlined floor.`,
            tolls > 1
                ? 'The second toll comes straight after the first and leaves floor in another third alone.'
                : 'The outlined floor is in another third of the yard each time.',
        ],
    });
    return { ability, card: { abilityId: id } };
}
