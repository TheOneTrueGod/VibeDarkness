/**
 * Grab CC buffs. A grab is a pair: {@link GrabbedBuff} on the held unit and {@link GrabbingBuff} on the holder.
 * Both block acting; the held unit's body is pinned to the holder (`bodyHeld`). The buffs only carry state;
 * validation, the per-tick position pin and the release payload live in `crowdControl/grab/grabRuntime.ts`.
 * Both run on the world clock.
 */
import { Buff, type BuffExpireContext, type BuffSerialized } from './Buff';
import type { Unit } from '../game/units/Unit';
import type { EngineContext } from '../game/EngineContext';
import { GRABBED_BUFF_TYPE, GRABBING_BUFF_TYPE } from './grabBuffTypes';
import { breakGrab, completeGrab, tickGrabbedUnit, tickGrabbingUnit } from '../crowdControl/grab/grabRuntime';

interface GrabbedBuffSerialized extends BuffSerialized {
    grabberId: string;
    grabDefId: string;
    sourceAbilityId: string;
}

/** On the held unit: cannot act or move; pinned to the grabber every tick; release payload on expiry. */
export class GrabbedBuff extends Buff {
    readonly _type = GRABBED_BUFF_TYPE;
    override readonly blocksActing = true;
    override readonly bodyHeld = true;

    constructor(
        durationSeconds: number,
        readonly grabberId: string,
        readonly grabDefId: string,
        readonly sourceAbilityId: string,
    ) {
        super({ value: durationSeconds, unit: 'seconds' });
    }

    override onGameTick(unit: Unit, engine: EngineContext): void {
        tickGrabbedUnit(unit, this, engine);
    }

    override onBeforeExpire(unit: Unit, ctx: BuffExpireContext): void {
        // Already released this tick (broken in onGameTick): nothing to pay out.
        if (!ctx.engine || !unit.buffs.includes(this)) return;
        completeGrab(unit, this, ctx.engine);
    }

    override toJSON(): GrabbedBuffSerialized {
        return {
            ...super.toJSON(),
            grabberId: this.grabberId,
            grabDefId: this.grabDefId,
            sourceAbilityId: this.sourceAbilityId,
        };
    }

    static fromSerialized(data: BuffSerialized): GrabbedBuff {
        const d = data as GrabbedBuffSerialized;
        const buff = new GrabbedBuff(data.durationValue, d.grabberId, d.grabDefId, d.sourceAbilityId);
        buff.appliedAtTime = data.appliedAtTime ?? 0;
        buff.appliedAtRound = data.appliedAtRound ?? 1;
        return buff;
    }
}

interface GrabbingBuffSerialized extends BuffSerialized {
    victimId: string;
}

/**
 * On the holder: cannot act or move while it holds. Removed when the grab ends. Its own duration is only a
 * safety net: it outlasts the hold, so the victim's {@link GrabbedBuff} always decides how the grab ends.
 */
export class GrabbingBuff extends Buff {
    readonly _type = GRABBING_BUFF_TYPE;
    override readonly blocksActing = true;

    constructor(durationSeconds: number, readonly victimId: string) {
        super({ value: durationSeconds, unit: 'seconds' });
    }

    override onGameTick(unit: Unit, engine: EngineContext): void {
        tickGrabbingUnit(unit, this, engine);
    }

    override onBeforeExpire(unit: Unit, ctx: BuffExpireContext): void {
        if (!ctx.engine || !unit.buffs.includes(this)) return;
        const victim = ctx.engine.getUnit(this.victimId);
        if (victim) breakGrab(victim, ctx.engine, 'expired');
        unit.buffs = unit.buffs.filter((b) => b !== this);
    }

    override toJSON(): GrabbingBuffSerialized {
        return { ...super.toJSON(), victimId: this.victimId };
    }

    static fromSerialized(data: BuffSerialized): GrabbingBuff {
        const d = data as GrabbingBuffSerialized;
        const buff = new GrabbingBuff(data.durationValue, d.victimId);
        buff.appliedAtTime = data.appliedAtTime ?? 0;
        buff.appliedAtRound = data.appliedAtRound ?? 1;
        return buff;
    }
}
