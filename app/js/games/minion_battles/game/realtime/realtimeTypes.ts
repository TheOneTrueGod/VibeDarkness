/** Real time mode: the plain data a player's input is made of, and what the mode saves. No network or UI imports. */
import type { AdminCommandPayload } from '../admin/adminCommandTypes';
import type { ResolvedTarget } from '../types';

export type SteerAxis = -1 | 0 | 1;

export interface SteerDirection {
    x: SteerAxis;
    y: SteerAxis;
}

export type RealtimeInput =
    /** `dir: null` = keys released. */
    | { kind: 'steer'; unitId: string; dir: SteerDirection | null }
    | { kind: 'moveTo'; unitId: string; at: { x: number; y: number }; targetUnitId?: string }
    | {
          kind: 'cast';
          unitId: string;
          abilityId: string;
          abilityMode?: string;
          targets: ResolvedTarget[];
          targetsByLabel?: Record<string, ResolvedTarget>;
      }
    /** Drops a buffered cast. */
    | { kind: 'cancelCast'; unitId: string }
    | { kind: 'admin'; payload: AdminCommandPayload };

export interface StampedRealtimeInput {
    tick: number;
    playerId: string;
    seq: number;
    input: RealtimeInput;
}

export interface SerializedRealTimeState {
    bufferedCasts: { unitId: string; expiresAtTick: number; cast: Extract<RealtimeInput, { kind: 'cast' }> }[];
    comboWindows: { unitId: string; castKey: string; tagFilter?: string[]; closesAtElapsed: number }[];
}
