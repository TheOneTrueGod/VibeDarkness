import { Buff, type BuffSerialized } from './Buff';
import type { BuffHudDef } from './buffHudDef';

export const SHADOWLESS_BUFF_TYPE = 'shadowless';

/** It is over once this battle variable is more than `above`. */
export interface ShadowlessUntil {
    variable: string;
    above: number;
}

interface ShadowlessBuffSerialized extends BuffSerialized {
    damageMultiplier: number;
    until?: ShadowlessUntil;
}

/** Longer than any battle: it never runs out. What ends it is in `tornShadowOps.ts`. */
const NO_END_SECONDS = 1e9;
const HUD_COLOR = 0xd9ccff;

/**
 * This unit's shadow is gone (`game/units/components/tornShadow.ts`): what it deals is multiplied by
 * `damageMultiplier` (`abilities/damageModifiers.ts`). Put on and taken off by `game/tornShadows/tornShadowOps.ts`.
 */
export class ShadowlessBuff extends Buff {
    readonly _type = SHADOWLESS_BUFF_TYPE;
    readonly damageMultiplier: number;

    /** Set once the shadow was eaten, when its settings have a `weakUntilRises`. */
    readonly until: ShadowlessUntil | undefined;

    constructor(damageMultiplier: number, until?: ShadowlessUntil) {
        super({ value: NO_END_SECONDS, unit: 'seconds' });
        this.damageMultiplier = damageMultiplier;
        this.until = until;
    }

    /** It has no time to show, so the icon shows how much damage is left, in percent. */
    override get hudDef(): BuffHudDef {
        const percent = Math.round(this.damageMultiplier * 100);
        return {
            key: SHADOWLESS_BUFF_TYPE,
            polarity: 'debuff',
            icon: 'clock',
            backgroundColor: HUD_COLOR,
            label: 'Shadowless',
            description: `Your shadow is gone. You deal ${percent}% of your damage.`,
            count: percent,
        };
    }

    override toJSON(): ShadowlessBuffSerialized {
        return { ...super.toJSON(), damageMultiplier: this.damageMultiplier, ...(this.until ? { until: { ...this.until } } : {}) };
    }

    static fromJSON(data: BuffSerialized): ShadowlessBuff {
        const { damageMultiplier, until } = data as ShadowlessBuffSerialized;
        const buff = new ShadowlessBuff(damageMultiplier ?? 1, until && { ...until });
        buff.appliedAtTime = data.appliedAtTime ?? 0;
        buff.appliedAtRound = data.appliedAtRound ?? 1;
        return buff;
    }
}
