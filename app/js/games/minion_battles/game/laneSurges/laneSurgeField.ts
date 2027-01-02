/**
 * Lane surges that lie on the floor by themselves. A `LaneSurge` with `lingerSec` (`abilities/CastBehaviours`) hands its
 * run over to this field the moment it starts, so whoever sent it is free to act while it goes on hitting. Owned by
 * `GameState`, saved with the battle; `tickLaneSurges` does the hitting. Everything here goes by world time.
 *
 * State only, on purpose: `GameState` loads this file, and the hitting loads the ability registry.
 */

import {
    laneSurgeLifeSeconds,
    laneSurgeSpan,
    type LaneSurgeLive,
    type LaneSurgeNumbers,
    type SurgeLane,
} from '../../abilities/CastBehaviours/laneSurgeLive';
import type { TeamId } from '../teams';

/** Plain JSON. */
export interface LyingLaneSurge extends LaneSurgeNumbers {
    casterId: string;
    /** It outlives its caster, so it has to know whose side it is on. */
    teamId: TeamId;
    abilityId: string;
    lanes: SurgeLane[];
    /** World time its front set off. */
    startedAt: number;
    /** How much of its time has worn stone down already (seconds). Missing: none. */
    wornSec?: number;
    /** Units it has hit at least once. */
    struckIds: string[];
    /** What it covers, as of the last tick. Null before its first one. */
    live: LaneSurgeLive | null;
}

export interface SerializedLaneSurges {
    surges: LyingLaneSurge[];
    /** World time of the last hit, by caster, ability and unit: surges of the same kind share it. */
    lastHitAt: Record<string, number>;
}

const hitKey = ({ casterId, abilityId }: LyingLaneSurge, unitId: string): string => `${casterId}:${abilityId}:${unitId}`;

export class LaneSurgeField {
    private surges: LyingLaneSurge[] = [];
    private lastHitAt: Record<string, number> = {};

    add(surge: LyingLaneSurge): void {
        this.surges.push(surge);
    }

    list(): readonly LyingLaneSurge[] {
        return this.surges;
    }

    isEmpty(): boolean {
        return this.surges.length === 0;
    }

    /** What each of them covers right now, for drawing. */
    listLive(): LaneSurgeLive[] {
        return this.surges.flatMap(({ live }) => live ?? []);
    }

    getLastHitAt(surge: LyingLaneSurge, unitId: string): number | undefined {
        return this.lastHitAt[hitKey(surge, unitId)];
    }

    recordHit(surge: LyingLaneSurge, unitId: string, gameTime: number): void {
        this.lastHitAt[hitKey(surge, unitId)] = gameTime;
        if (!surge.struckIds.includes(unitId)) surge.struckIds.push(unitId);
    }

    /** Lets go of those that have flowed away. */
    expire(gameTime: number): void {
        if (this.surges.length === 0) return;
        this.surges = this.surges.filter((surge) => gameTime - surge.startedAt < laneSurgeLifeSeconds(surge, lastDelayOf(surge.lanes)));
        if (this.surges.length === 0) this.lastHitAt = {};
    }

    toJSON(): SerializedLaneSurges {
        return structuredClone({ surges: this.surges, lastHitAt: this.lastHitAt });
    }

    static fromJSON(data: SerializedLaneSurges | undefined): LaneSurgeField {
        const field = new LaneSurgeField();
        if (data) ({ surges: field.surges, lastHitAt: field.lastHitAt } = structuredClone(data));
        return field;
    }
}

/** The longest `delaySec` of some lanes. */
export const lastDelayOf = (lanes: readonly SurgeLane[]): number => Math.max(0, ...lanes.map(({ delaySec = 0 }) => delaySec));

/** What a surge covers `age` seconds after it started. */
export function liveLanes(surge: Pick<LyingLaneSurge, 'lanes' | 'widthPx' | 'runOutSec' | 'lingerSec' | 'flowSec'>, age: number): LaneSurgeLive {
    return {
        lanes: surge.lanes.map(({ delaySec = 0, ...lane }) => ({ ...lane, ...laneSurgeSpan(surge, age - delaySec) })),
        widthPx: surge.widthPx,
    };
}
