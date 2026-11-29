/**
 * SummoningSicknessBuff - a freshly spawned enemy cannot start casts for a moment, but still walks and chases.
 *
 * Uses the generic {@link Buff.blocksAbilities} flag (read through `Unit.canStartAbilities()`), not
 * `blocksActing`, so movement is untouched. Applied by `applySummoningSickness` from `GameEngine.addUnit`;
 * the buff serializes like any other, so checkpoints restore it without re-applying.
 */

import { Buff, type BuffSerialized } from './Buff';

export const SUMMONING_SICKNESS_BUFF_TYPE = 'summoning_sickness';

/** Timeline / tooltip name. */
export const SUMMONING_SICKNESS_LABEL = 'Summoning sickness';

export class SummoningSicknessBuff extends Buff {
    readonly _type = SUMMONING_SICKNESS_BUFF_TYPE;
    override readonly blocksAbilities = true;

    constructor(durationSeconds: number) {
        super({ value: durationSeconds, unit: 'seconds' });
    }

    static fromJSON(data: BuffSerialized): SummoningSicknessBuff {
        const buff = new SummoningSicknessBuff(data.durationValue);
        buff.appliedAtTime = data.appliedAtTime ?? 0;
        buff.appliedAtRound = data.appliedAtRound ?? 1;
        return buff;
    }
}
