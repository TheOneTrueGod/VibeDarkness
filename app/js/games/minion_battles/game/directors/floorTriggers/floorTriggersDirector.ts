/**
 * Floor Triggers director: tiles that do something to, or because of, whoever steps on them.
 *
 * - **Stepping on it** is the middle of a body being over `area` while the trigger is ready. Anybody counts, hero or
 *   creature (`who` narrows it down), except structures, bodies nothing can touch and units out of play. Somebody in the
 *   air or in the untouchable part of a dodge passes over it.
 * - **Effects:** `cue` raises a battle variable by one (a volley of wall traps, a trigger, a gate); `chain` puts a chain
 *   on whoever stepped on it, held by a stake that comes up beside the tile.
 * - **Spent, then ready again** `resetSec` after it went off; a `chain` only starts that wait once its chain is off.
 *   Whoever is still standing on it when it is ready sets it off again.
 * - Works from the moment `startVariable` is 1 or more (at once without one) until `stopWhenVariable` is. World seconds.
 * - Drawn by `GameRenderer/renderers/TrapRenderer.ts` from this state alone.
 */

import type { TriggerUnitFilter } from '../../triggers/triggerTypes';
import type { CellArea } from '../gate/gateDirector';
import { defineDirectorType } from '../directorTypes';

export const FLOOR_TRIGGERS_DIRECTOR_TYPE = 'floorTriggers' as const;

/** A pale stone that sinks when it is stepped on, or an iron ring with a chain on it. */
export type FloorTriggerLook = 'plate' | 'ring';

export type FloorTriggerEffect =
    | { kind: 'cue'; variable: string }
    | {
          kind: 'chain';
          /** Whose picture and name the chain shows. */
          abilityId: string;
          lengthPx: number;
          holdSec: number;
          /** The unit it is tied to; its health is a number of hits, so the party size only picks which. */
          stake: { characterId: string; name: string; hpSolo: number; hpParty: number };
      };

export interface FloorTrigger {
    /** Unique within the director. */
    id: string;
    look: FloorTriggerLook;
    /** Mission-global cells. */
    area: CellArea;
    effect: FloorTriggerEffect;
    resetSec: number;
    who?: TriggerUnitFilter;
}

export interface FloorTriggersDirectorConfig {
    type: typeof FLOOR_TRIGGERS_DIRECTOR_TYPE;
    id: string;
    triggers: readonly FloorTrigger[];
    startVariable?: string;
    stopWhenVariable?: string;
}

export interface FloorTriggersState {
    config: FloorTriggersDirectorConfig;
    /**
     * By trigger id, only the ones that are spent. `wentOffAt` and `readyAt` are world time; `readyAt` is null while
     * its chain holds `chainedUnitId`.
     */
    spent: Record<string, { wentOffAt: number; readyAt: number | null; chainedUnitId?: string }>;
}

export const FLOOR_TRIGGERS_DIRECTOR = defineDirectorType<FloorTriggersDirectorConfig, FloorTriggersState>({
    id: FLOOR_TRIGGERS_DIRECTOR_TYPE,
    create: (config) => ({ config: structuredClone(config), spent: {} }),
    tick() {
        // Step 2 of docs/plans/prison-missions-2-3.md
    },
    toJSON: (state) => structuredClone(state) as unknown as Record<string, unknown>,
    fromJSON: (data) => structuredClone(data) as unknown as FloorTriggersState,
});
