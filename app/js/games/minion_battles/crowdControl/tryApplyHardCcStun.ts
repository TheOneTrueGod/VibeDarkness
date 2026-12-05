import { StunnedBuff } from '../buffs/StunnedBuff';
import type { Unit } from '../game/units/Unit';
import type { EventBus } from '../game/EventBus';
import {
    applyCcThroughArmourGate,
    type HardCcStunAttemptOutcome,
    type HardCcStunAttemptResult,
} from './hardCcGate';

export type { HardCcStunAttemptOutcome, HardCcStunAttemptResult };

/**
 * What a stun needs from the engine. `GameEngine` satisfies it; pass the engine itself so the
 * landing can interrupt the target.
 */
export interface HardCcStunEngineCtx {
    gameTime: number;
    roundNumber?: number;
    /** Receives 'boss_exposed_cc_suppressed' when an Exposed unit absorbs the stun. */
    eventBus?: unknown;
    /** Interrupts the stunned unit's casts. Every stun that lands (or breaks armour) calls it. */
    interruptUnitAndRefundAbilities?(unit: Unit): void;
}

export interface HardCcStunOptions {
    /** Armour charges spent (default 1). */
    ccCharges?: number;
    /** Active iFrames block the stun like juggernaut (default true). */
    respectIFrames?: boolean;
}

/**
 * Apply a STUN hard CC with duration resist and hard CC armour gate + chain stacking.
 * A stun that lands, or that breaks armour into Exposed, always interrupts the target's casts
 * (through `engine.interruptUnitAndRefundAbilities`), so callers never interrupt separately.
 * Juggernaut windows, active iFrames (unless `respectIFrames` is false), CcImmune and absorbing
 * armour stop the stun, and with it the interrupt.
 * The gate itself lives in {@link applyCcThroughArmourGate} (shared with Stagger).
 */
export function tryApplyHardCcStun(
    target: Unit,
    baseSeconds: number,
    engine: HardCcStunEngineCtx,
    opts: HardCcStunOptions = {},
): HardCcStunAttemptResult {
    return applyCcThroughArmourGate(target, {
        ccType: 'STUN',
        baseSeconds,
        gameTime: engine.gameTime,
        roundNumber: engine.roundNumber ?? 1,
        eventBus: engine.eventBus as EventBus | undefined,
        armourCharges: opts.ccCharges ?? 1,
        respectIFrames: opts.respectIFrames !== false,
        buildBuff: (d) => new StunnedBuff(d),
        onApplied: () => engine.interruptUnitAndRefundAbilities?.(target),
    });
}
