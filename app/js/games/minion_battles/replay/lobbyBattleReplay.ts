/**
 * Replay of a battle in the player's own lobby, from what the server saved for it: the tick-0 state and the
 * order log. Any lobby member can load it (the Lobby Archive has its own manager-only endpoint).
 *
 * Used by the in-battle Replay button (`useBattleReplay`) and the end screens' Watch Replay button
 * (`useEndScreenReplay`).
 */
import type { LobbyClient } from '../../../LobbyClient';
import { MISSION_MAP } from '../storylines';
import type { IBaseMissionDef } from '../storylines/BaseMissionDef';
import type { LoadReplayResult, ReplayPlayer } from './loadedReplay';
import { Replay } from './Replay';

/** Which recorded battle to replay, and up to where. */
export interface LobbyBattleRecording {
    lobbyId: string;
    gameId: string;
    missionId: string;
    /** Whose view the replay opens on (vision, camera follow). */
    viewerPlayerId: string;
    /** Tick to play to: the live battle's tick when the replay was asked for, or the tick the battle ended on. */
    endTick: number;
}

export function isSameRecording(a: LobbyBattleRecording | null, b: LobbyBattleRecording | null): boolean {
    if (a == null || b == null) return a === b;
    return (
        a.lobbyId === b.lobbyId &&
        a.gameId === b.gameId &&
        a.missionId === b.missionId &&
        a.viewerPlayerId === b.viewerPlayerId &&
        a.endTick === b.endTick
    );
}

/** Rejects when a request fails; `ok: false` when there is nothing to replay. */
export async function loadLobbyBattleReplay(
    client: Pick<LobbyClient, 'getBattleInitialState' | 'getBattleOrdersRange'>,
    recording: LobbyBattleRecording,
    opts?: { players?: readonly ReplayPlayer[]; missions?: Record<string, IBaseMissionDef> },
): Promise<LoadReplayResult> {
    const { lobbyId, gameId, missionId, viewerPlayerId, endTick } = recording;
    const mission = (opts?.missions ?? MISSION_MAP)[missionId];
    if (!mission) return { ok: false, error: `Unknown mission "${missionId}"` };
    const [initial, range] = await Promise.all([
        client.getBattleInitialState(lobbyId, gameId, viewerPlayerId),
        client.getBattleOrdersRange(lobbyId, gameId, { playerId: viewerPlayerId, sinceTick: 0 }),
    ]);
    if (initial == null) return { ok: false, error: 'This battle has no saved starting state' };
    const replay = new Replay({
        initialState: initial.state,
        orders: range.orders,
        mission,
        localPlayerId: viewerPlayerId,
        untilTick: endTick,
    });
    return { ok: true, value: { replay, mission, players: opts?.players ?? [], viewerPlayerId, endTick } };
}
