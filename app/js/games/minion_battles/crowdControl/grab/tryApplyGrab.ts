/**
 * Canonical apply path for the grab CC. A grab is hard CC (`'GRAB'`): it goes through the shared CC armour
 * gate (CC immune, juggernaut, iFrames, Exposed, resist, armour), so armoured bosses absorb it like a stun.
 * On landing the held unit's casts are interrupted (which also cancels a block), it is pinned on the grabber,
 * the grabber gets {@link GrabbingBuff}, the def's hold visuals are scheduled and `unit_grabbed` is emitted.
 *
 * Grabs cannot chain: a unit that is held, holding, or grab-immune (just released) cannot be grabbed.
 * Structures and units immune to forced movement cannot be grabbed either.
 */
import type { Unit } from '../../game/units/Unit';
import type { EngineContext } from '../../game/EngineContext';
import type { EventBus } from '../../game/EventBus';
import { Effect } from '../../game/effects/Effect';
import { GrabbedBuff, GrabbingBuff } from '../../buffs/GrabBuffs';
import { GRABBED_BUFF_TYPE, GRABBING_BUFF_TYPE, GRAB_IMMUNE_BUFF_TYPE } from '../../buffs/grabBuffTypes';
import { isGridBound, isImmuneToForcedMovement, isImmuneToHardCc } from '../../game/units/unitTag';
import { applyCcThroughArmourGate } from '../hardCcGate';
import { GRAB_CONVERGE_PUFF_EFFECT_TYPE, UNIT_FLASH_EFFECT_TYPE, type GrabDef } from './grabTypes';
import { findGrabbedBuff } from './grabRuntime';

export type GrabAttemptResult =
    | { outcome: 'grabbed'; holdSeconds: number }
    /** The unit cannot be grabbed right now (held, holding, just released, structure). No CC, no armour. */
    | { outcome: 'immune' }
    /** The CC gate stopped it (armour, Exposed, juggernaut, iFrames, CC immune) or an armour break landed instead. */
    | { outcome: 'absorbed' }
    | { outcome: 'no_potency' };

/** Grabber's buff outlasts the hold by this much; the held unit's buff decides when the grab ends. */
const GRABBING_BUFF_SAFETY_SEC = 1;
/** The last puffs arrive this long before the flash starts (or before the release, with no flash). */
const CONVERGE_ARRIVE_LEAD_SEC = 0.05;
/** How long the flash lingers after the release. */
const FLASH_TAIL_SEC = 0.15;

/** True when `unit` cannot be grabbed right now, before the CC gate (see {@link GrabAttemptResult} `'immune'`). */
export function isGrabImmune(unit: Unit): boolean {
    return (
        unit.hasBuff(GRABBED_BUFF_TYPE)
        || unit.hasBuff(GRABBING_BUFF_TYPE)
        || unit.hasBuff(GRAB_IMMUNE_BUFF_TYPE)
        || isImmuneToForcedMovement(unit)
        || isGridBound(unit)
    );
}

/**
 * True when no grab can ever take hold of `unit`, as opposed to {@link isGrabImmune}, which also covers units that
 * cannot be grabbed for the moment.
 */
export function isUngrabbable(unit: Unit): boolean {
    return isImmuneToForcedMovement(unit) || isGridBound(unit) || isImmuneToHardCc(unit);
}

export function tryApplyGrab(
    victim: Unit,
    grabber: Unit,
    def: GrabDef,
    sourceAbilityId: string,
    engine: EngineContext,
): GrabAttemptResult {
    if (victim.id === grabber.id || isGrabImmune(victim) || grabber.hasBuff(GRABBING_BUFF_TYPE)) {
        return { outcome: 'immune' };
    }

    const gate = applyCcThroughArmourGate(victim, {
        ccType: 'GRAB',
        baseSeconds: def.holdSeconds,
        gameTime: engine.gameTime,
        roundNumber: engine.roundNumber,
        eventBus: engine.eventBus as EventBus,
        armourCharges: 1,
        respectIFrames: true,
        buildBuff: (duration) => new GrabbedBuff(duration, grabber.id, def.id, sourceAbilityId),
        // Any landing (the grab, or an armour break into Exposed) interrupts: that also ends a block.
        onApplied: () => engine.interruptUnitAndRefundAbilities?.(victim),
    });
    if (gate.outcome !== 'applied') return { outcome: gate.outcome };

    const held = findGrabbedBuff(victim);
    if (!held || held.grabberId !== grabber.id) return { outcome: 'absorbed' };

    const holdSeconds = held.duration.value;
    victim.knockback = null;
    victim.nudge = null;
    victim.x = grabber.x;
    victim.y = grabber.y;
    grabber.addBuff(new GrabbingBuff(holdSeconds + GRABBING_BUFF_SAFETY_SEC, victim.id), engine.gameTime, engine.roundNumber);
    spawnGrabHoldVisuals(victim, grabber.id, def, holdSeconds, (fx) => engine.addEffect(fx));
    engine.eventBus.emit('unit_grabbed', {
        victimId: victim.id,
        grabberId: grabber.id,
        grabDefId: def.id,
        sourceAbilityId,
        holdSeconds,
    });
    return { outcome: 'grabbed', holdSeconds };
}

/**
 * Schedule the def's hold visuals on world time: puffs spawn on a ring and close in on the held unit, then a
 * flash starts `flash.leadSeconds` before the release. Placement is deterministic (no RNG): evenly spread angles
 * with a fixed per-puff wobble. Exported for previews (the Storybook Effects page).
 */
export function spawnGrabHoldVisuals(
    victim: Pick<Unit, 'id' | 'x' | 'y' | 'radius'>,
    grabberId: string,
    def: GrabDef,
    holdSeconds: number,
    addEffect: (effect: Effect) => void,
): void {
    const tag = { grabVictimId: victim.id, grabberId };
    const flashLead = def.flash ? Math.min(def.flash.leadSeconds, holdSeconds) : 0;
    const converge = def.converge;
    if (converge && converge.count > 0) {
        const arriveAt = Math.max(0.05, holdSeconds - flashLead - CONVERGE_ARRIVE_LEAD_SEC);
        const startRadius = victim.radius * converge.startRadiusFactor;
        for (let i = 0; i < converge.count; i++) {
            const wobble = fract(i * 0.618034);
            const angle = (i / converge.count) * Math.PI * 2 + wobble * 0.6;
            const radius = startRadius * (0.75 + 0.5 * wobble);
            // Staggered starts: later puffs travel faster, so all arrive together.
            const delay = arriveAt * 0.35 * fract(i * 0.381966);
            addEffect(new Effect({
                x: victim.x,
                y: victim.y,
                delay,
                duration: arriveAt - delay,
                effectType: GRAB_CONVERGE_PUFF_EFFECT_TYPE,
                timeDomain: 'world',
                effectData: {
                    ...tag,
                    unitId: victim.id,
                    offsetX: Math.cos(angle) * radius,
                    offsetY: Math.sin(angle) * radius,
                    sizePx: converge.sizePx * (0.8 + 0.4 * wobble),
                    color: converge.colors[i % converge.colors.length] ?? 0x6b7f3a,
                    phase: wobble,
                },
            }));
        }
    }
    if (def.flash) {
        addEffect(new Effect({
            x: victim.x,
            y: victim.y,
            delay: holdSeconds - flashLead,
            duration: flashLead + FLASH_TAIL_SEC,
            effectType: UNIT_FLASH_EFFECT_TYPE,
            timeDomain: 'world',
            effectData: { ...tag, unitId: victim.id, color: def.flash.color, radius: victim.radius },
        }));
    }
}

function fract(v: number): number {
    return v - Math.floor(v);
}
