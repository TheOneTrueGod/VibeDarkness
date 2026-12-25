import { Buff, type BuffSerialized } from './Buff';
import { EXPOSED_DAMAGE_MULTIPLIER, EXPOSED_DURATION_INCREASES_FROM_CC } from '../crowdControl/ccConstants';

export const EXPOSED_BUFF_TYPE = 'exposed';

interface ExposedBuffSerialized extends BuffSerialized {
    exposedResistance: number;
    maxExposedDuration: number;
    /** Only when it is not EXPOSED_DAMAGE_MULTIPLIER. */
    damageMultiplier?: number;
}

export interface ExposedBuffOptions {
    /** What hits on the unit are multiplied by. Default EXPOSED_DAMAGE_MULTIPLIER. */
    damageMultiplier?: number;
}

/**
 * Unit cannot move or act, and takes extra damage (`damageMultiplier`). Immune to further hard CC while active.
 * Absorbed hard CCs extend the remaining duration up to (maxExposedDuration − exposedResistance).
 */
export class ExposedBuff extends Buff {
    readonly _type = EXPOSED_BUFF_TYPE;
    exposedResistance: number = 0;
    maxExposedDuration: number;
    readonly damageMultiplier: number;

    constructor(durationSeconds: number, options: ExposedBuffOptions = {}) {
        super({ value: durationSeconds, unit: 'seconds' });
        this.maxExposedDuration = durationSeconds;
        this.damageMultiplier = options.damageMultiplier ?? EXPOSED_DAMAGE_MULTIPLIER;
    }

    /**
     * Extend the exposed window by ccDuration, subject to the resistance cap.
     * Resistance always increases; the actual extension is capped so the timer never decreases.
     * No-ops when EXPOSED_DURATION_INCREASES_FROM_CC is false.
     */
    extendDuration(ccDuration: number, gameTime: number): void {
        if (!EXPOSED_DURATION_INCREASES_FROM_CC) return;
        const remaining = this.duration.value - (gameTime - this.appliedAtTime);
        // Compute extension with OLD resistance so the first CC can always extend a fresh exposure.
        const cap = this.maxExposedDuration - this.exposedResistance;
        const extension = Math.max(0, Math.min(remaining + ccDuration, cap) - remaining);
        this.duration.value += extension;
        this.exposedResistance += ccDuration;
    }

    override toJSON(): ExposedBuffSerialized {
        return {
            ...super.toJSON(),
            exposedResistance: this.exposedResistance,
            maxExposedDuration: this.maxExposedDuration,
            ...(this.damageMultiplier !== EXPOSED_DAMAGE_MULTIPLIER ? { damageMultiplier: this.damageMultiplier } : {}),
        };
    }

    static fromSerialized(data: BuffSerialized): ExposedBuff {
        const d = data as ExposedBuffSerialized;
        const buff = new ExposedBuff(d.maxExposedDuration ?? data.durationValue, { damageMultiplier: d.damageMultiplier });
        buff.duration.value = data.durationValue;
        buff.appliedAtTime = data.appliedAtTime ?? 0;
        buff.appliedAtRound = data.appliedAtRound ?? 1;
        buff.exposedResistance = d.exposedResistance ?? 0;
        return buff;
    }
}

/** What hits on `unit` are multiplied by for being Exposed (the strongest, if it is Exposed twice over); 1 when it is not. */
export function exposedDamageMultiplier(unit: { buffs: readonly Buff[] }): number {
    let strongest: number | undefined;
    for (const buff of unit.buffs) {
        if (buff._type !== EXPOSED_BUFF_TYPE) continue;
        const { damageMultiplier } = buff as ExposedBuff;
        if (strongest === undefined || damageMultiplier > strongest) strongest = damageMultiplier;
    }
    return strongest ?? 1;
}
