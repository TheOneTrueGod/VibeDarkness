/**
 * Def-level render options for units (`UnitDefEntry.renderOptions`) and the pure functions that resolve them into
 * "what should be drawn right now". No Pixi in here: the painters (`GameRenderer/renderers/unitRenderOptionsVisual.ts`
 * and `UnitGroundMarkRenderer.ts`) read these results, so the rules are unit-testable and the renderer holds no
 * knowledge of any one boss.
 *
 * Each option is driven by state the unit already has:
 * - `plated`: a closed plated look while any of the unit's flat damage reductions is active (the Garden Heart Shell,
 *   but any armoured unit can opt in), and an open core look once none is.
 * - `burrow`: colours for the ground mask, hole and trail drawn while the unit is mid `burrow` phase transition
 *   (`getBurrowVisual`). Any unit that burrows is drawn sinking; this only restyles it, or leaves the marks out.
 * - `timerRing`: a thin ring just outside the body draining over a status window (`resolveTimerRing`); `source` names a
 *   registered status reader (`registerTimerRingSource`), e.g. `nodeRegrowth` for the Garden Heart's Bared window.
 * - `anchorChains`: taut chains from the unit to fixed points around it, one fewer for each point of a battle variable
 *   (`resolveAnchorChains`), e.g. a prisoner whose bonds break one by one.
 * - `castTint`: the unit takes a colour for the attack it is making or about to make (`castTint.ts`).
 * - `stepShield`: a shimmering film over the body while an `hpStep` trigger still has a cast to come
 *   (`resolveStepShield`), re-formed after each step, e.g. the Court Magician's Mirror Swap.
 * - fused bodies need no option: any unit with the `fusedBody` component gets a blast circle for its telegraph window
 *   (`resolveFusedBodyTelegraph`), coloured by `FusedBodyOptions.telegraphColor`.
 */

import type { Unit } from './Unit';
import { isFlatReductionActive } from './flatDamageReduction';
import { getUnitDefEntry } from './unit_defs/unitDef';
import { peekPhaseState } from './components/phaseComponent';
import { asTelegraphPayload } from '../../abilities/telegraphTracking';
import { AbilityPhase, type AbilityTimingInterval } from '../../abilities/abilityTimings';
import type { ActiveAbility } from '../types';
import { getBattleVariable } from '../battleVariables';
import { getCastElapsedAt, localNow } from '../time/actorClock';
import { getBurrowVisual, type BurrowHolder, type BurrowVisual } from './components/phaseBurrow';
import { peekBurrowHopState } from './components/burrowHop';
import { peekBurrowEmergeState } from './components/burrowEmerge';
import { peekRoundHopState } from './components/roundHop';
import { hpStepCount, hpStepTriggersOf, peekHpStepState } from './components/hpStepComponent';
import { getNodeRegrowthStatus } from './components/nodeRegrowth';
import { fusedBodyOptionsOf, getFusedBodyStatus } from './components/fusedBodyComponent';

export interface PlatedLookDef {
    /** Plate fill. */
    plateColor: number;
    /** Plate outline and seams. */
    seamColor: number;
    /** Glow along the closed seam, and the exposed core once open. */
    coreColor: number;
}

export interface BurrowLookDef {
    /** Churned earth: the lip round the hole and the trail. Default `DEFAULT_BURROW_DIRT_COLOR`. */
    dirtColor?: number;
    /** It leaves the floor whole: no hole, lip, mound or trail (a unit that sinks into its own shadow). */
    leavesNoMarks?: boolean;
}

/** What drives a timer ring. Add a name here and register its reader with `registerTimerRingSource`. */
export type TimerRingSource = 'nodeRegrowth';

export interface TimerRingDef {
    /** Registered status reader that supplies the fraction. */
    source: TimerRingSource;
    color: number;
    /** Stroke width in px. */
    width: number;
    alpha: number;
    /** Gap in px between the body edge and the ring. */
    offsetPx: number;
}

/**
 * A drawn plant body in place of the character sprite, so each kind has its own outline (artbook "silhouettes"):
 * - `turret`: a spiked base and a thorned barrel that turns to its AI target.
 * - `mortar`: a pod with an upright barrel. `gourd`: a two-lobed gourd whose holes glow open.
 * - `creeper`: tendrils curling out of the plates; open, a coiled thorny vine. `lily`: petals round a glowing core.
 * - `seed`: a cracked seed; its cracks glow while its fused-body blast is telegraphed.
 * - `flytrap`: a two-lobed fly-trap head with interlocking teeth that turns to its aim; its jaws open over its cast's
 *   windup, stay wide through the lunge and shut after.
 * The shell state comes from `plated` (closed while a flat reduction is active); its colours colour the plates.
 */
export type PlantFormId = 'turret' | 'mortar' | 'gourd' | 'creeper' | 'lily' | 'seed' | 'flytrap';

export interface PlantFormDef {
    form: PlantFormId;
    /**
     * Art units behind the head's centre (opposite its aim) where the Stem vine ends; the head's stalk runs from there.
     * Unset: the vine ends at the unit's centre.
     */
    stemJoin?: number;
}

/** Taut chains holding the unit to points around it (render only: they block and hold nothing). */
export interface AnchorChainsDef {
    /** Chains while none is broken, spread evenly round the unit. */
    count: number;
    /** Distance from the unit's centre to each chain's far end. */
    radiusPx: number;
    /** Battle variable (`game/battleVariables.ts`) counting the chains that are gone. */
    brokenVariable: string;
}

/** Colours (0xRRGGBB) a unit is drawn in by the attack it is making or about to make, keyed by ability id. */
export interface CastTintDef {
    /** The unit's own casts, and orders queued for it. */
    own: Readonly<Record<string, number>>;
    /** Casts of its bound master that act through it. */
    master?: Readonly<Record<string, number>>;
}

/** A film over the body that shows an `hpStep` trigger is armed: its next step will cast. */
export interface StepShieldDef {
    /** Id of the unit's `hpStep` trigger. */
    triggerId: string;
    /** Film and rim. */
    color: number;
    /** Light moving across it. */
    glintColor: number;
}

export interface UnitRenderOptions {
    plated?: PlatedLookDef;
    burrow?: BurrowLookDef;
    timerRing?: TimerRingDef;
    plantForm?: PlantFormDef;
    anchorChains?: AnchorChainsDef;
    castTint?: CastTintDef;
    stepShield?: StepShieldDef;
}

/** Red used for a blast telegraph when the fused body does not set its own. */
export const DEFAULT_TELEGRAPH_COLOR = 0xdc2626;
export const DEFAULT_BURROW_DIRT_COLOR = 0x6b4a1f;
/** The burrow hole's shadow; fixed so every burrower reads the same. */
export const BURROW_HOLE_COLOR = 0x000000;

export function getUnitRenderOptions(characterId: string): UnitRenderOptions | undefined {
    return getUnitDefEntry(characterId as never)?.renderOptions;
}

// ---------------------------------------------------------------------------
// Plated look
// ---------------------------------------------------------------------------

export type PlatedState = 'closed' | 'open';

export interface PlatedLook {
    state: PlatedState;
    def: PlatedLookDef;
}

/** Closed while any of the unit's flat damage reductions is active (e.g. `hasLivingChildren`), open otherwise. */
export function resolvePlatedLook(unit: Unit): PlatedLook | null {
    const def = getUnitRenderOptions(unit.characterId)?.plated;
    if (!def) return null;
    const closed = unit.flatDamageReductions.some((r) => isFlatReductionActive(r, unit));
    return { state: closed ? 'closed' : 'open', def };
}

// ---------------------------------------------------------------------------
// Plant form
// ---------------------------------------------------------------------------

/** Where a plant's cast is, for its painter (`PlantFormLook.castPose`). */
export interface PlantCastPose {
    /** Id of the timing interval the cast is in now (e.g. 'lunge', 'latch'). */
    timingId: string;
    phase: 'windup' | 'active' | 'cooldown';
    /** 0-1: how far through the cast's windup (elapsed / end of the last Windup interval); 1 once past it. */
    windupProgress: number;
}

export interface PlantFormLook {
    form: PlantFormId;
    /** Where the unit's cast is, or null when the unit is not casting. */
    castPose: PlantCastPose | null;
    /** The form's `PlantFormDef.stemJoin` (art units behind the centre where the Stem vine ends), if it sets one. */
    stemJoin?: number;
    /** Shell open (no flat reduction active, or no `plated` option at all). */
    open: boolean;
    /** Plate colours: the `plated` option's, else null (the painter's Nightbloom defaults). */
    plated: PlatedLookDef | null;
    /** 0-1 through a fused-body telegraph (the seed about to burst), else null. */
    bursting: number | null;
}

/**
 * The resolved timing intervals of a running cast, or null when its ability is unknown. The painter supplies it
 * (`GameRenderer/renderers/unitRenderOptionsVisual.ts`, which looks the ability up), so this module stays free of the
 * ability registry.
 */
export type CastIntervalsLookup = (unit: Unit, active: ActiveAbility) => readonly AbilityTimingInterval[] | null;

function castPosePhase(phase: AbilityPhase, elapsed: number, windupEnd: number): PlantCastPose['phase'] {
    switch (phase) {
        case AbilityPhase.Windup:
            return 'windup';
        case AbilityPhase.Active:
            return 'active';
        case AbilityPhase.Cooldown:
        case AbilityPhase.CoopCooldown:
            return 'cooldown';
        default:
            // Waiting (an input gate): before the strike it reads as windup, after it as active.
            return elapsed < windupEnd ? 'windup' : 'active';
    }
}

/**
 * Where a cast is at `elapsed` seconds (its own clock) for a plant painter: the covering interval (earliest declared
 * wins, as on the timeline), its phase, and how far through the windup it is. Null before 0 or once past every
 * interval (the cast is over).
 */
export function resolvePlantCastPose(
    timings: readonly Pick<AbilityTimingInterval, 'id' | 'start' | 'end' | 'abilityPhase'>[],
    elapsed: number,
): PlantCastPose | null {
    if (elapsed < 0) return null;
    let covering: Pick<AbilityTimingInterval, 'id' | 'abilityPhase'> | null = null;
    let windupEnd = 0;
    for (const it of timings) {
        if (it.abilityPhase === AbilityPhase.Windup) windupEnd = Math.max(windupEnd, it.end);
        if (!covering && it.start <= elapsed && elapsed < it.end) covering = it;
    }
    if (!covering) return null;
    const windupProgress = windupEnd > 0 ? Math.min(1, elapsed / windupEnd) : 1;
    return { timingId: covering.id, phase: castPosePhase(covering.abilityPhase, elapsed, windupEnd), windupProgress };
}

/**
 * The cast pose of the unit's first running cast, or null when it is not casting. Elapsed is the unit's local clock
 * (`clock` gives world time for a unit whose local clock has not started; without it such a unit reads as not casting).
 */
function resolveUnitCastPose(unit: Unit, castIntervals: CastIntervalsLookup | undefined, clock: { gameTime: number } | undefined): PlantCastPose | null {
    const active = unit.activeAbilities[0];
    if (!active || !castIntervals) return null;
    if (!clock && !unit.localClockActive) return null;
    const intervals = castIntervals(unit, active);
    if (!intervals || intervals.length === 0) return null;
    const castNow = clock ? localNow(unit, clock.gameTime) : unit.localTime;
    return resolvePlantCastPose(intervals, getCastElapsedAt(active, castNow));
}

/**
 * What to paint for a unit with `renderOptions.plantForm`, or null without one. `castIntervals` resolves a running
 * cast's timings so `castPose` can be filled (omit it and `castPose` is null); `clock` is the engine's world time,
 * only needed before the unit's local clock has started.
 */
export function resolvePlantForm(unit: Unit, castIntervals?: CastIntervalsLookup, clock?: { gameTime: number }): PlantFormLook | null {
    const options = getUnitRenderOptions(unit.characterId);
    const def = options?.plantForm;
    if (!def) return null;
    const plated = resolvePlatedLook(unit);
    const telegraph = resolveFusedBodyTelegraph(unit);
    return {
        form: def.form,
        castPose: resolveUnitCastPose(unit, castIntervals, clock),
        ...(def.stemJoin !== undefined ? { stemJoin: def.stemJoin } : {}),
        open: plated ? plated.state === 'open' : true,
        plated: plated?.def ?? null,
        bursting: telegraph ? telegraph.fill : null,
    };
}

/**
 * Where an aiming form points (radians, 0 = +x, screen y down): at the target of a cast in progress that telegraphs
 * one (`castPayload.telegraphTarget*`), so the barrel lines up with its telegraph; else along a charge in progress
 * (`castPayload.chargeDirX/Y`, the `ChargeAttack` note), so a lunging head faces where it goes; else at the unit's AI
 * target when it has one alive; else null (keep the last aim). `getUnit` looks a unit up by id.
 */
export function resolvePlantAim(
    unit: Unit,
    getUnit: (id: string) => { x: number; y: number; isAlive(): boolean } | undefined,
): number | null {
    // Mid cast with a telegraphed target: point where the shots will actually go.
    for (const active of unit.activeAbilities) {
        const payload = asTelegraphPayload(active.castPayload);
        if (!payload) continue;
        const dx = payload.telegraphTargetX - unit.x;
        const dy = payload.telegraphTargetY - unit.y;
        if (dx !== 0 || dy !== 0) return Math.atan2(dy, dx);
    }
    // Mid charge: face along the lunge.
    for (const active of unit.activeAbilities) {
        const note = active.castPayload as { chargeDirX?: unknown; chargeDirY?: unknown } | null | undefined;
        if (!note || typeof note !== 'object') continue;
        const { chargeDirX, chargeDirY } = note;
        if (typeof chargeDirX !== 'number' || typeof chargeDirY !== 'number') continue;
        if (chargeDirX !== 0 || chargeDirY !== 0) return Math.atan2(chargeDirY, chargeDirX);
    }
    const targetId = (unit.aiContext as { targetUnitId?: string } | undefined)?.targetUnitId;
    const target = targetId ? getUnit(targetId) : undefined;
    if (!target?.isAlive()) return null;
    const dx = target.x - unit.x;
    const dy = target.y - unit.y;
    if (dx === 0 && dy === 0) return null;
    return Math.atan2(dy, dx);
}

// ---------------------------------------------------------------------------
// Burrow
// ---------------------------------------------------------------------------

/** How far under the ground line a fully sunk unit is pushed, in unit radii. */
export const BURROW_SINK_RADII = 2.4;
/** World y of the ground line, relative to the unit centre, in unit radii. */
export const BURROW_GROUND_LINE_RADII = 0.95;

export interface BurrowRender {
    visual: BurrowVisual;
    dirtColor: number;
    /** No hole, lip, mound or trail (`BurrowLookDef.leavesNoMarks`). An eruption's warning still shows. */
    leavesNoMarks: boolean;
    /** Pixels to move the unit visual down. */
    sinkY: number;
    /** World y the unit visual is clipped below (the ground line). */
    groundLineY: number;
    /** The resprout eruption's blast circle, only while the unit is rising (`BurrowTransitionDef.eruption`). */
    eruption: FusedBodyTelegraph | null;
    /**
     * The pre-burrow tell (`BurrowTransitionDef.windup`), or null without one. `shakePx` is the sprite shake now
     * (building over the close stage, 0 after it); with a windup the hole is already open when the unit starts to sink.
     */
    windup: { shakePx: number } | null;
}

/** The burrow this unit is in, from a phase transition, a hop (`burrowHop`), an emergence or carried move (`burrowEmerge`) or a round hop (`roundHop`); undefined when none. */
function burrowHolderOf(unit: Unit): BurrowHolder | undefined {
    const phase = peekPhaseState(unit);
    if (phase?.burrow) return phase;
    const hop = peekBurrowHopState(unit);
    if (hop?.burrow) return hop;
    const emerge = peekBurrowEmergeState(unit);
    if (emerge?.burrow) return emerge;
    const roundHop = peekRoundHopState(unit);
    return roundHop?.burrow ? roundHop : undefined;
}

export function resolveBurrowRender(unit: Unit, tickTime: number): BurrowRender | null {
    const holder = burrowHolderOf(unit);
    const visual = getBurrowVisual(holder, tickTime);
    if (!visual) return null;
    const burrow = holder?.burrow;
    const eruption: FusedBodyTelegraph | null =
        burrow && burrow.eruptionRadiusPx !== undefined && (burrow.stage === 'rise' || (burrow.eruptionTelegraphFromTravel && burrow.stage === 'travel'))
            ? {
                  x: burrow.toX,
                  y: burrow.toY,
                  radiusPx: burrow.eruptionRadiusPx,
                  // The inner fill grows over the rise; while travelling only the rim marks the spot.
                  fill: burrow.stage === 'rise' ? visual.stageProgress : 0,
                  color: DEFAULT_TELEGRAPH_COLOR,
              }
            : null;
    const windup =
        burrow && burrow.windupShakePx !== undefined
            ? { shakePx: burrow.stage === 'close' ? burrow.windupShakePx * (0.35 + 0.65 * visual.stageProgress) : 0 }
            : null;
    const look = getUnitRenderOptions(unit.characterId)?.burrow;
    return {
        visual,
        eruption,
        windup,
        dirtColor: look?.dirtColor ?? DEFAULT_BURROW_DIRT_COLOR,
        leavesNoMarks: look?.leavesNoMarks === true,
        sinkY: visual.depth * unit.radius * BURROW_SINK_RADII,
        groundLineY: unit.y + unit.radius * BURROW_GROUND_LINE_RADII,
    };
}

// ---------------------------------------------------------------------------
// Fused body telegraph
// ---------------------------------------------------------------------------

export interface FusedBodyTelegraph {
    x: number;
    y: number;
    radiusPx: number;
    /** 0-1 through the telegraph window; the inner fill grows to the burst edge as it reaches 1. */
    fill: number;
    color: number;
}

/** The red blast circle for a fused body inside its telegraph window, else null (also null once it has resolved). */
export function resolveFusedBodyTelegraph(unit: Unit): FusedBodyTelegraph | null {
    const status = getFusedBodyStatus(unit);
    if (!status || !status.telegraphing || !unit.isAlive()) return null;
    const color = fusedBodyOptionsOf(unit)?.telegraphColor ?? DEFAULT_TELEGRAPH_COLOR;
    const fill = status.telegraphSeconds > 0 ? Math.min(1, status.elapsedInTelegraph / status.telegraphSeconds) : 1;
    return { x: status.area.x, y: status.area.y, radiusPx: status.area.radiusPx, fill, color };
}

// ---------------------------------------------------------------------------
// Timer ring
// ---------------------------------------------------------------------------

/** Reads a timer's state at world time `time`: the draining fraction (1 to 0) while active, null when hidden. */
export type TimerRingReader = (unit: Unit, time: number) => number | null;

const timerRingSources = new Map<TimerRingSource, TimerRingReader>();

export function registerTimerRingSource(source: TimerRingSource, reader: TimerRingReader): void {
    timerRingSources.set(source, reader);
}

registerTimerRingSource('nodeRegrowth', (unit, time) => {
    const status = getNodeRegrowthStatus(unit, time);
    return status.open ? status.fraction : null;
});

export interface TimerRing {
    /** 1 when the timer just started, draining to 0. */
    fraction: number;
    color: number;
    width: number;
    alpha: number;
    offsetPx: number;
}

/** The ring to draw for `unit` at world time `time`, or null when it has no `timerRing` option or its timer is idle. */
export function resolveTimerRing(unit: Unit, time: number): TimerRing | null {
    const def = getUnitRenderOptions(unit.characterId)?.timerRing;
    if (!def) return null;
    const fraction = timerRingSources.get(def.source)?.(unit, time);
    if (fraction == null) return null;
    return { fraction, color: def.color, width: def.width, alpha: def.alpha, offsetPx: def.offsetPx };
}

// ---------------------------------------------------------------------------
// Anchor chains
// ---------------------------------------------------------------------------

export interface AnchorChain {
    /** Unit vector from the unit's centre to the chain's anchor. */
    dirX: number;
    dirY: number;
    /** Distance from the unit's centre to the anchor. */
    lengthPx: number;
}

/**
 * The chains still holding `unit`, or null when it has no `anchorChains` option. They run clockwise from the top,
 * starting half a step in (four chains sit on the diagonals: north-east, south-east, south-west, north-west), and break
 * in that order. `battle` is anything that carries the battle's variables (the engine).
 */
export function resolveAnchorChains(unit: Unit, battle: unknown): AnchorChain[] | null {
    const def = getUnitRenderOptions(unit.characterId)?.anchorChains;
    if (!def) return null;
    const broken = Math.max(0, Math.floor(getBattleVariable(battle, def.brokenVariable)));
    const chains: AnchorChain[] = [];
    for (let i = broken; i < def.count; i++) {
        const angle = ((i + 0.5) / def.count) * Math.PI * 2 - Math.PI / 2;
        chains.push({ dirX: Math.cos(angle), dirY: Math.sin(angle), lengthPx: def.radiusPx });
    }
    return chains;
}

// ---------------------------------------------------------------------------
// Step shield
// ---------------------------------------------------------------------------

export interface StepShield {
    def: StepShieldDef;
    /** HP steps taken so far; the shield forms again when this grows. */
    steps: number;
    /** A step was taken but its cast is still held back (`deferWhileCasting`). */
    castPending: boolean;
}

/** The shield of `unit`, or null when it has no `stepShield` option or its trigger has no cast left to come. */
export function resolveStepShield(unit: Unit): StepShield | null {
    const def = getUnitRenderOptions(unit.characterId)?.stepShield;
    if (!def) return null;
    const trigger = hpStepTriggersOf(unit).find((t) => t.id === def.triggerId);
    if (!trigger) return null;
    const state = peekHpStepState(unit);
    const steps = state?.reached[def.triggerId] ?? 0;
    const castPending = state?.pending.includes(def.triggerId) ?? false;
    if (!castPending && steps >= hpStepCount(trigger)) return null;
    return { def, steps, castPending };
}
