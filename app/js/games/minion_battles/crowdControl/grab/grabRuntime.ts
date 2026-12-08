/**
 * Grab runtime: validation and the position pin every tick, and the two ways a grab ends.
 *
 * - **Completed** (the held unit's {@link GrabbedBuff} expires): the def's release payload runs (damage, throw, slow).
 * - **Broken** (either side dies or leaves play, the grabber is hard-CC'd or displaced, the held unit is
 *   displaced by another force): both are freed, no payload, and the hold visuals are cut.
 *
 * Either way the held unit gets {@link GrabImmuneBuff} for `GRAB_IMMUNITY_TICKS` and `unit_grab_released` is
 * emitted. Both buffs are checked from both sides, so whichever unit ticks first in a tick notices a broken pair.
 * Buff classes are referenced by type only, so this module stays out of the buff import chain.
 */
import type { Unit } from '../../game/units/Unit';
import type { EngineContext } from '../../game/EngineContext';
import type { GrabbedBuff, GrabbingBuff } from '../../buffs/GrabBuffs';
import { GrabImmuneBuff } from '../../buffs/GrabImmuneBuff';
import { GRABBED_BUFF_TYPE, GRABBING_BUFF_TYPE } from '../../buffs/grabBuffTypes';
import { LIFTED_BUFF_TYPE } from '../../buffs/liftedBuffType';
import { FIXED_DT } from '../../game/gameConstants';
import { getModifiedAbilityDamage } from '../../abilities/damageModifiers';
import { KNOCKBACK_TOTAL_DISPLACEMENT_FACTOR } from '../knockbackKeywords';
import { GRAB_IMMUNITY_TICKS, getGrabDef, type GrabEndReason } from './grabTypes';
import { applyTimeSlow } from '../../buffs/TimeDilationBuff';


export function findGrabbedBuff(unit: Unit): GrabbedBuff | undefined {
    return unit.buffs.find((b) => b._type === GRABBED_BUFF_TYPE) as GrabbedBuff | undefined;
}

export function findGrabbingBuff(unit: Unit): GrabbingBuff | undefined {
    return unit.buffs.find((b) => b._type === GRABBING_BUFF_TYPE) as GrabbingBuff | undefined;
}

/** The unit `unit` is held by, or null. */
export function getGrabberId(unit: Unit): string | null {
    return findGrabbedBuff(unit)?.grabberId ?? null;
}

/** The unit `unit` is holding, or null. */
export function getGrabVictimId(unit: Unit): string | null {
    return findGrabbingBuff(unit)?.victimId ?? null;
}

/** The grab partner of `unit` (holder or held), or null when it is not in a grab. */
export function getGrabPartnerId(unit: Unit): string | null {
    return getGrabberId(unit) ?? getGrabVictimId(unit);
}

/**
 * Draw order for a grab pair sharing one position: the smaller unit (by radius) draws over the larger one;
 * on a tie the held unit draws on top. False for units not in a grab.
 */
export function isDrawnAboveGrabPartner(unit: Unit, engine: { getUnit(id: string): Unit | undefined }): boolean {
    const partnerId = getGrabPartnerId(unit);
    const partner = partnerId ? engine.getUnit(partnerId) : undefined;
    if (!partner) return false;
    if (unit.radius !== partner.radius) return unit.radius < partner.radius;
    return getGrabberId(unit) !== null;
}

/**
 * Hard-CC'd or moved by a force: a grabber in this state lets go. Its own {@link GrabbingBuff} does not count.
 * Hit pauses (hitstop) are not acting-blocking, so the contact freeze does not break the grab.
 */
function isGrabberDisabled(grabber: Unit): boolean {
    return (
        grabber.isInKnockback()
        || grabber.isInHoverFlight()
        || grabber.isInTerrainHazard()
        || grabber.hasBuff('stunned')
        || grabber.hasBuff('exposed')
        || grabber.hasBuff(LIFTED_BUFF_TYPE)
        || grabber.buffs.some((b) => b.blocksActing && b._type !== GRABBING_BUFF_TYPE)
    );
}

/** Moved by another force (knockback, carry, lift, hazard): the pin cannot hold it. */
function isVictimDisplaced(victim: Unit): boolean {
    return victim.isInKnockback() || victim.isInHoverFlight() || victim.hasBuff(LIFTED_BUFF_TYPE) || victim.isInTerrainHazard();
}

function isInPlay(unit: Unit | undefined): unit is Unit {
    return unit !== undefined && unit.active && unit.isAlive() && !unit.isUntargetable();
}

/** Why the pair is no longer valid, or null while it holds. */
function grabBreakReason(victim: Unit, buff: GrabbedBuff, engine: EngineContext): Exclude<GrabEndReason, 'completed'> | null {
    if (!isInPlay(victim)) return 'victimGone';
    const grabber = engine.getUnit(buff.grabberId);
    if (!isInPlay(grabber) || findGrabbingBuff(grabber)?.victimId !== victim.id) return 'grabberGone';
    if (isGrabberDisabled(grabber)) return 'grabberDisabled';
    if (isVictimDisplaced(victim)) return 'victimDisplaced';
    return null;
}

/** Held unit's per-tick upkeep: break the grab if the pair is no longer valid, else pin it to the grabber. */
export function tickGrabbedUnit(victim: Unit, buff: GrabbedBuff, engine: EngineContext): void {
    const reason = grabBreakReason(victim, buff, engine);
    if (reason) {
        breakGrab(victim, engine, reason);
        return;
    }
    const grabber = engine.getUnit(buff.grabberId)!;
    victim.x = grabber.x;
    victim.y = grabber.y;
}

/** Holder's per-tick upkeep: drop a stale buff, or break the grab when the pair is no longer valid. */
export function tickGrabbingUnit(grabber: Unit, buff: GrabbingBuff, engine: EngineContext): void {
    const victim = engine.getUnit(buff.victimId);
    const victimBuff = victim ? findGrabbedBuff(victim) : undefined;
    if (!victim || !victimBuff || victimBuff.grabberId !== grabber.id) {
        grabber.buffs = grabber.buffs.filter((b) => b !== buff);
        return;
    }
    const reason = grabBreakReason(victim, victimBuff, engine);
    if (reason) breakGrab(victim, engine, reason);
}

/** End `victim`'s grab without the release payload. No-op when it is not held. */
export function breakGrab(victim: Unit, engine: EngineContext, reason: Exclude<GrabEndReason, 'completed'>): void {
    const buff = findGrabbedBuff(victim);
    if (!buff) return;
    cutGrabVisuals(victim.id, buff.grabberId, engine);
    endGrab(victim, buff, engine, reason);
}

/** The hold ran its full length: free both units, then run the def's release payload. */
export function completeGrab(victim: Unit, buff: GrabbedBuff, engine: EngineContext): void {
    const grabber = engine.getUnit(buff.grabberId);
    endGrab(victim, buff, engine, 'completed');
    const def = getGrabDef(buff.grabDefId);
    if (!def || !victim.isAlive()) return;

    const { release } = def;
    if (release.damage > 0) {
        const damage = getModifiedAbilityDamage(grabber, release.damage);
        victim.takeDamage(damage, buff.grabberId, engine.eventBus, {
            source: { kind: 'ability', abilityId: buff.sourceAbilityId },
        });
    }
    if (release.slow && victim.isAlive()) {
        applyTimeSlow(victim, release.slow, engine.gameTime, engine.roundNumber, engine.eventBus);
    }
    if (release.throw && victim.isAlive()) {
        const angle = (engine.generateRandomInteger(0, 359) * Math.PI) / 180;
        const magnitude = release.throw.distancePx / KNOCKBACK_TOTAL_DISPLACEMENT_FACTOR;
        victim.applyKnockback(
            {
                knockbackVector: { x: Math.cos(angle) * magnitude, y: Math.sin(angle) * magnitude },
                knockbackAirTime: release.throw.airTime,
                knockbackSlideTime: release.throw.slideTime,
                knockbackSource: { unitId: buff.grabberId, abilityId: buff.sourceAbilityId },
                iFramesWhileAirborne: release.throw.iFramesUntilLanded ?? true,
            },
            engine.eventBus,
        );
    }
}

function endGrab(victim: Unit, buff: GrabbedBuff, engine: EngineContext, reason: GrabEndReason): void {
    victim.buffs = victim.buffs.filter((b) => b !== buff);
    const grabber = engine.getUnit(buff.grabberId);
    if (grabber) {
        grabber.buffs = grabber.buffs.filter((b) => !(b._type === GRABBING_BUFF_TYPE && (b as GrabbingBuff).victimId === victim.id));
    }
    // Half a tick short of N ticks: summed `+= dt` world time drifts below N * dt, which would add a tick.
    // Expires in the upkeep of the Nth tick after release, so grab checks on ticks 1..N are blocked.
    victim.addBuff(new GrabImmuneBuff((GRAB_IMMUNITY_TICKS - 0.5) * FIXED_DT), engine.gameTime, engine.roundNumber);
    engine.eventBus.emit('unit_grab_released', {
        victimId: victim.id,
        grabberId: buff.grabberId,
        grabDefId: buff.grabDefId,
        sourceAbilityId: buff.sourceAbilityId,
        reason,
    });
}

/** Hold visuals carry `grabVictimId` / `grabberId` in their effectData so a broken grab can cut them. */
function cutGrabVisuals(victimId: string, grabberId: string, engine: EngineContext): void {
    for (const effect of engine.effects) {
        if (effect.effectData.grabVictimId === victimId && effect.effectData.grabberId === grabberId) {
            effect.active = false;
        }
    }
}
