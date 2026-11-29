/**
 * "This unit cannot act until X, because Y": the battle timeline's controlled bar. Read-only; derived from
 * buffs and the engine-controlled flag each frame, nothing is stored.
 *
 * Sources, latest end wins:
 * - Hard-CC buffs with a known end: stunned, lifted, Exposed, and any `blocksActing` buff (Staggered, Grabbed).
 * - Holding a grab: ends when the held unit's {@link GrabbedBuff} does (the holder's own buff is a safety net).
 * - Engine control (`unit.controlled` + `controlledUntilTime`: slingshot, burrow).
 */
import type { Unit } from './Unit';
import type { Buff } from '../../buffs/Buff';
import { localNow } from '../time/actorClock';
import { LIFTED_BUFF_TYPE } from '../../buffs/liftedBuffType';
import { GRABBED_BUFF_TYPE, GRABBING_BUFF_TYPE } from '../../buffs/grabBuffTypes';

export interface UnitControlState {
    /** World time the unit can act again. */
    until: number;
    /** Short timeline label, e.g. `Grabbed`. */
    label: string;
}

const LABELS: Record<string, string> = {
    stunned: 'Stunned',
    staggered: 'Staggered',
    exposed: 'Exposed',
    [LIFTED_BUFF_TYPE]: 'Lifted',
    [GRABBED_BUFF_TYPE]: 'Grabbed',
    [GRABBING_BUFF_TYPE]: 'Grabbing',
};

const HARD_CC_TYPES = new Set(['stunned', 'exposed', LIFTED_BUFF_TYPE]);

/** World time a seconds-based buff ends (owner-clock buffs converted from the holder's local time). */
function buffEndTime(unit: Unit, buff: Buff, gameTime: number): number | null {
    if (buff.duration.unit !== 'seconds') return null;
    const now = buff.clock === 'owner' ? localNow(unit, gameTime) : gameTime;
    return gameTime + (buff.appliedAtTime + buff.duration.value - now);
}

function heldVictimEnd(unit: Unit, buff: Buff, gameTime: number, getUnit: (id: string) => Unit | undefined): number | null {
    const victimId = (buff as Buff & { victimId?: string }).victimId;
    const victim = victimId ? getUnit(victimId) : undefined;
    const held = victim?.buffs.find((b) => b._type === GRABBED_BUFF_TYPE);
    return victim && held ? buffEndTime(victim, held, gameTime) : null;
}

/** Why and until when `unit` cannot act, or null when nothing with a known end is stopping it. */
export function getUnitControlState(
    unit: Unit,
    engine: { gameTime: number; getUnit(id: string): Unit | undefined },
): UnitControlState | null {
    const gameTime = engine.gameTime;
    let best: UnitControlState | null = null;
    const consider = (until: number | null, label: string) => {
        if (until === null || until <= gameTime) return;
        if (!best || until > best.until) best = { until, label };
    };

    for (const buff of unit.buffs) {
        if (buff._type === GRABBING_BUFF_TYPE) {
            consider(heldVictimEnd(unit, buff, gameTime, (id) => engine.getUnit(id)), LABELS[buff._type]!);
        } else if (buff.blocksActing || HARD_CC_TYPES.has(buff._type)) {
            consider(buffEndTime(unit, buff, gameTime), LABELS[buff._type] ?? 'Controlled');
        }
    }
    if (unit.controlled && unit.controlledUntilTime != null) consider(unit.controlledUntilTime, 'Controlled');
    return best;
}
