/**
 * GrabImmuneBuff: a released unit cannot be grabbed again for a few ticks (`GRAB_IMMUNITY_TICKS`), so two
 * grabbers cannot chain-hold it. World clock. Applied by `crowdControl/grab/grabRuntime.ts` whenever a grab ends.
 */
import { Buff, type BuffSerialized } from './Buff';
import { GRAB_IMMUNE_BUFF_TYPE } from './grabBuffTypes';

export class GrabImmuneBuff extends Buff {
    readonly _type = GRAB_IMMUNE_BUFF_TYPE;

    constructor(durationSeconds: number) {
        super({ value: durationSeconds, unit: 'seconds' });
    }

    static fromJSON(data: BuffSerialized): GrabImmuneBuff {
        const buff = new GrabImmuneBuff(data.durationValue);
        buff.appliedAtTime = data.appliedAtTime ?? 0;
        buff.appliedAtRound = data.appliedAtRound ?? 1;
        return buff;
    }
}
