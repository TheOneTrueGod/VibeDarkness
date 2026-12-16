/**
 * Replay an archived lobby's battle from what the server saved for it (`GET /api/admin/lobbies/:id/replay`):
 * the tick-0 state and the full order log. The viewer starts straight in the battle (no story or mission
 * prep, since those ran before tick 0) and plays to the last tick the lobby reached. Where the order log has
 * a hole (an order the live client dropped), it resumes from the next saved host snapshot.
 */
import type { AdminLobbyReplay } from '../../../LobbyClient';
import { MISSION_MAP } from '../storylines';
import type { IBaseMissionDef } from '../storylines/BaseMissionDef';
import { Replay } from './Replay';

export type ArchivedLobbyReplayPlayer = AdminLobbyReplay['players'][number];

export interface ArchivedLobbyReplay {
    replay: Replay;
    mission: IBaseMissionDef;
    players: ArchivedLobbyReplayPlayer[];
    /** Whose view the replay opens on: the host, else the first player. */
    viewerPlayerId: string;
    /** Tick the replay plays to (the lobby's last recorded tick), or null when unknown. */
    endTick: number | null;
}

export type BuildArchivedLobbyReplayResult =
    | { ok: true; value: ArchivedLobbyReplay }
    | { ok: false; error: string };

/** Host first, then the first listed player, then the first player who picked a character. */
export function defaultReplayViewerId(data: Pick<AdminLobbyReplay, 'players' | 'initialState'>): string {
    const host = data.players.find((p) => p.isHost);
    if (host) return host.id;
    if (data.players[0]) return data.players[0].id;
    const raw = data.initialState as unknown as Record<string, unknown>;
    const selections = (raw.characterSelections ?? raw.character_selections) as Record<string, unknown> | undefined;
    return Object.keys(selections ?? {})[0] ?? '1';
}

export function buildArchivedLobbyReplay(
    data: AdminLobbyReplay,
    opts?: { missions?: Record<string, IBaseMissionDef> },
): BuildArchivedLobbyReplayResult {
    const missions = opts?.missions ?? MISSION_MAP;
    const mission = missions[data.missionId];
    if (!mission) {
        return { ok: false, error: `Unknown mission "${data.missionId}": it may have been renamed or removed.` };
    }
    const viewerPlayerId = defaultReplayViewerId(data);
    const replay = new Replay({
        initialState: data.initialState,
        orders: data.orders,
        mission,
        localPlayerId: viewerPlayerId,
        untilTick: data.endTick ?? undefined,
        checkpoints: data.checkpoints ?? [],
    });
    return { ok: true, value: { replay, mission, players: data.players, viewerPlayerId, endTick: data.endTick } };
}
