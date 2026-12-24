/**
 * What `ReplayScreen` plays: a built {@link Replay} with the mission and players around it.
 *
 * Each source of recorded battles has a loader that ends in a {@link LoadReplayResult}: the lobby a player
 * is in (`lobbyBattleReplay.ts`) and the Lobby Archive (`archivedLobbyReplay.ts`).
 */
import type { PlayerState } from '../../../types';
import type { IBaseMissionDef } from '../storylines/BaseMissionDef';
import type { Replay } from './Replay';

export type ReplayPlayer = Pick<PlayerState, 'id' | 'name' | 'color' | 'isHost'>;

export interface LoadedReplay {
    /** Owned by whoever loaded it: dispose it when the replay leaves the screen. */
    replay: Replay;
    mission: IBaseMissionDef;
    /** Players whose view can be picked. */
    players: readonly ReplayPlayer[];
    /** Whose view the replay opens on. */
    viewerPlayerId: string;
    /** Tick the replay plays to, or null when unknown. */
    endTick: number | null;
}

export type LoadReplayResult = { ok: true; value: LoadedReplay } | { ok: false; error: string };
