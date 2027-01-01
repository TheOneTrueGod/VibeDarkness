import { Buff, type BuffSerialized } from './Buff';
import type { BuffHudDef } from './buffHudDef';

export const SHADOWLESS_BUFF_TYPE = 'shadowless';

interface ShadowlessBuffSerialized extends BuffSerialized {
    damageMultiplier: number;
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

    constructor(damageMultiplier: number) {
        super({ value: NO_END_SECONDS, unit: 'seconds' });
        this.damageMultiplier = damageMultiplier;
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
        return { ...super.toJSON(), damageMultiplier: this.damageMultiplier };
    }

    static fromJSON(data: BuffSerialized): ShadowlessBuff {
        const { damageMultiplier } = data as ShadowlessBuffSerialized;
        const buff = new ShadowlessBuff(damageMultiplier ?? 1);
        buff.appliedAtTime = data.appliedAtTime ?? 0;
        buff.appliedAtRound = data.appliedAtRound ?? 1;
        return buff;
    }
}
