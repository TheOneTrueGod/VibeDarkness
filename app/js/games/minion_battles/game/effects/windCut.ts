/**
 * Wind cut - a large tapered wind blade that sweeps once round a caster, then fades. The Winddancer's melee
 * look (plan 0014: Gale arc, Cross cut, Cyclone spin), built as a reusable effect: the sweep is data
 * ({@link WindCutSweep}), the colours come from any theme's primary and secondary plus a gray, so another
 * tree can recolour it. Also holds the blade scatter ({@link createWindScatter}): where a wind blade's range
 * ends it thins into a few short lines and specks.
 *
 * Render-only: never serialized, never touches engine RNG. The painter is `effect_defs/windCutEffects.ts`.
 * Angles are degrees relative to `facing` (radians, world frame); positive degrees turn clockwise on screen.
 */
import { Effect } from './Effect';
import { BREEZE_LINE_PRESETS, createBreezeLine } from './breezeLines';
import { hashMoteSeed, moteRng } from './motes';
import { getThemeById } from '../../themes/abilityTheme';
import { WIND_GRAY } from '../../themes/abilityThemes';
import { cssHexToNumber } from '../../themes/colorUtils';

export const WIND_CUT_EFFECT_TYPE = 'WindCut';
export const WIND_SCATTER_EFFECT_TYPE = 'WindScatter';

/** Seconds the smear takes to fade once its head has finished the sweep. */
export const WIND_CUT_FADE_SEC = 0.3;
/** Seconds a blade scatter lives. */
export const WIND_SCATTER_SEC = 0.55;

export type WindCutSweep =
    | { kind: 'arc'; fromDeg: number; toDeg: number } // Gale arc (degrees relative to `facing`)
    | { kind: 'line'; fromDeg: number; lengthPx: number } // one stroke of a Cross cut, with its fading scar
    | { kind: 'spin'; fromDeg: number; turns: number }; // Cyclone spin

export interface WindCutColors {
    primary: number;
    secondary: number;
    gray: number;
}

export interface WindCutSpec {
    sweep: WindCutSweep;
    /**
     * Arc and spin: distance of the blade from the caster's centre. Line: distance of the stroke's middle
     * point ahead of the caster.
     */
    radiusPx: number;
    /** Widest part of the smear, in px. */
    widthPx: number;
    /** Seconds the head takes to finish the sweep. */
    durationSec: number;
    /** World heading (radians) the sweep angles are relative to. */
    facing: number;
    colors: WindCutColors;
    /** Seconds a thin scar of a line's path stays after the stroke (Cross cut). */
    scarSec?: number;
    /** Seconds to wait before the sweep starts (the second stroke of a Cross cut). */
    delaySec?: number;
}

export type WindCutPreset = Omit<WindCutSpec, 'facing' | 'colors'>;

/** A theme's wind cut colours: its primary and secondary, and the wind gray. */
export function windCutColors(themeId = 'winddancer'): WindCutColors {
    const theme = getThemeById(themeId);
    return { primary: theme.primaryNum, secondary: theme.secondaryNum, gray: cssHexToNumber(WIND_GRAY) };
}

/** Presets ported from the art's `MELEE_SWINGS`. Add `facing` and `colors` to use one. */
export const WIND_CUT_PRESETS = {
    /** Gale arc: a sweep across the front. `mirrored` runs it the other way (the second cast of a combo). */
    galeArc(radiusPx: number, sweepDeg = 156, mirrored = false): WindCutPreset {
        const half = sweepDeg / 2;
        return {
            sweep: mirrored ? { kind: 'arc', fromDeg: half, toDeg: -half } : { kind: 'arc', fromDeg: -half, toDeg: half },
            radiusPx,
            widthPx: 16,
            durationSec: 0.2,
        };
    },
    /** Cross cut: two quick diagonal strokes that leave an X; a stroke leaves a faint scar. */
    crossCut(radiusPx: number, lengthPx = 90): WindCutPreset[] {
        const stroke = (fromDeg: number, delaySec: number): WindCutPreset => ({
            sweep: { kind: 'line', fromDeg, lengthPx },
            radiusPx,
            widthPx: 8,
            durationSec: 0.13,
            scarSec: 0.5,
            delaySec,
        });
        return [stroke(-50, 0), stroke(50, 0.22)];
    },
    /** Cyclone spin: a full circle round the caster, `turns` times (each turn takes the same time). */
    cycloneSpin(radiusPx: number, turns = 1): WindCutPreset {
        return { sweep: { kind: 'spin', fromDeg: -90, turns }, radiusPx, widthPx: 14, durationSec: 0.38 * turns };
    },
} as const;

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 3;
const easeInOut = (u: number) => {
    const v = clamp01(u);
    return v < 0.5 ? 4 * v * v * v : 1 - (-2 * v + 2) ** 3 / 2;
};

/** Longest stretch of a spin the smear covers at once, in degrees per turn. */
const SPIN_MAX_SPAN_DEG = 300;

/**
 * Share of `widthPx` an arc or spin smear sits outside its centreline (the painter's outer edge).
 * A line stroke uses {@link WIND_CUT_LINE_OUTER_BIAS}.
 */
export const WIND_CUT_ARC_OUTER_BIAS = 0.3;
/** Share of `widthPx` a line stroke sits outside its path. */
export const WIND_CUT_LINE_OUTER_BIAS = 0.5;

/** Distance from the caster's centre to the outside of a cut's smear. */
export function windCutOuterRadius(spec: Pick<WindCutSpec, 'radiusPx' | 'widthPx' | 'sweep'>): number {
    const outBias = spec.sweep.kind === 'line' ? WIND_CUT_LINE_OUTER_BIAS : WIND_CUT_ARC_OUTER_BIAS;
    return spec.radiusPx + spec.widthPx * outBias;
}

export interface WindCutPose {
    /** Degrees (relative to facing) of the leading end of the smear. */
    headDeg: number;
    /** Degrees of the trailing end. */
    tailDeg: number;
    /** Head and tail along the path, 0..1 (what a line stroke uses). */
    headU: number;
    tailU: number;
    /** Opacity of the smear (0..1). */
    alpha: number;
    /** Opacity of a line's scar (0..1); 0 for arcs and spins. */
    scarAlpha: number;
}

function sweepSpanDeg(sweep: WindCutSweep): number {
    if (sweep.kind === 'arc') return sweep.toDeg - sweep.fromDeg;
    if (sweep.kind === 'spin') return 360 * sweep.turns;
    return 0;
}

/** Total seconds a cut takes from its start to nothing showing (excluding `delaySec`). */
export function windCutTotalSec(spec: Pick<WindCutSpec, 'durationSec' | 'scarSec'>): number {
    return spec.durationSec + Math.max(WIND_CUT_FADE_SEC, spec.scarSec ?? 0);
}

/** Pure pose of a cut `elapsed` seconds after it starts (not counting `delaySec`). */
export function windCutPose(spec: WindCutSpec, elapsed: number): WindCutPose {
    const { sweep } = spec;
    const p = elapsed / spec.durationSec;
    if (p < 0) return { headDeg: sweep.fromDeg, tailDeg: sweep.fromDeg, headU: 0, tailU: 0, alpha: 0, scarAlpha: 0 };
    const headU = easeOut(Math.min(p, 1));
    let tailU = easeInOut((p - 0.2) / 1.15);
    const span = sweepSpanDeg(sweep);
    if (sweep.kind !== 'line' && span !== 0) {
        const maxSpan = sweep.kind === 'spin' ? Math.min(Math.abs(span), SPIN_MAX_SPAN_DEG * sweep.turns) : Math.abs(span) * 0.96;
        tailU = Math.max(tailU, headU - maxSpan / Math.abs(span));
    }
    const alpha = p <= 1 ? 1 : Math.max(0, 1 - (elapsed - spec.durationSec) / WIND_CUT_FADE_SEC);
    const scarAge = elapsed - spec.durationSec;
    const scarAlpha = sweep.kind === 'line' && spec.scarSec && scarAge >= 0 && scarAge < spec.scarSec ? 1 - scarAge / spec.scarSec : 0;
    return {
        headDeg: sweep.fromDeg + span * headU,
        tailDeg: sweep.fromDeg + span * tailU,
        headU,
        tailU,
        alpha,
        scarAlpha,
    };
}

/**
 * World angle (radians) of the cut's head `elapsed` seconds after it starts, unbounded (a two-turn spin
 * runs through 4 pi). Arcs and spins only; the sim uses it so a blade's gameplay follows its drawn head.
 */
export function windCutHeadAngle(spec: WindCutSpec, elapsed: number): number {
    return spec.facing + (windCutPose(spec, elapsed).headDeg * Math.PI) / 180;
}

/** World angle (radians) of the cut's trailing edge, unbounded, matching {@link windCutHeadAngle}. */
export function windCutTailAngle(spec: WindCutSpec, elapsed: number): number {
    return spec.facing + (windCutPose(spec, elapsed).tailDeg * Math.PI) / 180;
}

/** A point on the cut's path, relative to the caster, in the world frame, at `u` (0..1) along it. */
export function windCutPoint(spec: WindCutSpec, u: number): { x: number; y: number } {
    const { sweep } = spec;
    if (sweep.kind === 'line') {
        const dir = spec.facing + (sweep.fromDeg * Math.PI) / 180;
        const cx = Math.cos(spec.facing) * spec.radiusPx;
        const cy = Math.sin(spec.facing) * spec.radiusPx;
        const along = (u - 0.5) * sweep.lengthPx;
        return { x: cx + Math.cos(dir) * along, y: cy + Math.sin(dir) * along };
    }
    const a = spec.facing + ((sweep.fromDeg + sweepSpanDeg(sweep) * u) * Math.PI) / 180;
    return { x: Math.cos(a) * spec.radiusPx, y: Math.sin(a) * spec.radiusPx };
}

/**
 * One wind cut centred on (x, y) (the caster). With `followUnitId` the painter keeps it on that unit as the
 * unit moves (a cut that starts with a slide). With `ownerUnitId` it runs on that unit's clock and holds
 * at a pause. The effect lives for the whole sweep, fade and scar.
 */
export function createWindCut(
    x: number,
    y: number,
    spec: WindCutSpec,
    opts?: {
        followUnitId?: string;
        /**
         * Run the cut on this unit's clock and hold it while the simulation is halted, so its head stays
         * where the gameplay is (a cut whose head blocks projectiles). Default: wall time, keeps playing.
         */
        ownerUnitId?: string;
    },
): Effect {
    const data: Record<string, unknown> = { spec: { ...spec, colors: { ...spec.colors } } };
    if (opts?.followUnitId) data.followUnitId = opts.followUnitId;
    return new Effect({
        x,
        y,
        duration: windCutTotalSec(spec),
        delay: spec.delaySec && spec.delaySec > 0 ? spec.delaySec : undefined,
        effectType: WIND_CUT_EFFECT_TYPE,
        ...(opts?.ownerUnitId
            ? { timeDomain: 'owner' as const, ownerActorId: opts.ownerUnitId, pauseBehaviour: 'hold' as const }
            : { pauseBehaviour: 'continue' as const }),
        effectData: data,
    });
}

/**
 * Breeze lines a cut sheds along its leading edge, as delayed effects timed to the head. The caller spawns
 * them with the cut. `rand` is hash-seeded by the caller (see `motes.ts`).
 */
export function createWindCutBreeze(x: number, y: number, spec: WindCutSpec, rand: () => number, count = 10): Effect[] {
    const style = BREEZE_LINE_PRESETS.winddancer();
    const out: Effect[] = [];
    for (let i = 0; i < count; i++) {
        const elapsed = ((i + 0.5) / count) * spec.durationSec;
        const headU = windCutPose(spec, elapsed).headU;
        const head = windCutPoint(spec, headU);
        const ahead = windCutPoint(spec, Math.min(1, headU + 0.02));
        const heading = Math.atan2(ahead.y - head.y, ahead.x - head.x);
        const line = createBreezeLine(x + head.x, y + head.y, heading, style, rand);
        line.delay = (spec.delaySec ?? 0) + elapsed;
        out.push(line);
    }
    return out;
}

/** One piece of a blade scatter. `dx/dy` is the offset it drifts to by the end of its life. */
export interface WindScatterPiece {
    kind: 'curl' | 'speck';
    dx: number;
    dy: number;
    /** Curl radius or speck radius, px. */
    size: number;
    /** Curl start angle (radians). */
    a0: number;
    color: number;
}

export interface WindScatterData {
    pieces: WindScatterPiece[];
}

/**
 * The break-up of a blade at the end of its range: a few small open curls and specks spread out round the
 * heading and fade. Ported from the art's `windBurst`.
 */
export function createWindScatter(x: number, y: number, heading: number, colors: WindCutColors): Effect {
    const rand = moteRng(hashMoteSeed(`windScatter:${Math.round(x)}:${Math.round(y)}:${heading.toFixed(2)}`));
    const pieces: WindScatterPiece[] = [];
    for (let i = 0; i < 10; i++) {
        const a = heading + (rand() - 0.5) * 2.4;
        const dist = 6 + 18 * rand();
        const curl = i < 4;
        const pick = rand();
        pieces.push({
            kind: curl ? 'curl' : 'speck',
            dx: Math.cos(a) * dist,
            dy: Math.sin(a) * dist,
            size: curl ? 2.5 + 2.5 * rand() : 0.7 + rand(),
            a0: rand() * Math.PI * 2,
            color: curl ? (i % 2 ? colors.gray : colors.primary) : pick < 0.4 ? colors.primary : pick < 0.7 ? colors.gray : colors.secondary,
        });
    }
    const data: WindScatterData = { pieces };
    return new Effect({
        x,
        y,
        duration: WIND_SCATTER_SEC,
        effectType: WIND_SCATTER_EFFECT_TYPE,
        pauseBehaviour: 'continue',
        effectData: { ...data },
    });
}
