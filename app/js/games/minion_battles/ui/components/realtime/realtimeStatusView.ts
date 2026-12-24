/** Real time mode: the words and buttons the status plaque shows for a `RealtimeStatus`. */
import type { PlayerState } from '../../../../../types';
import type { RealtimeStatus } from '../../../game/realtimenet/realtimeNetTypes';

export type RealtimeStatusPlayers = Readonly<Record<string, Pick<PlayerState, 'name' | 'isHost'>>>;

export interface RealtimeStatusView {
    /** Plaque colour. */
    tone: 'running' | 'paused' | 'waiting';
    message: string;
    /** One "Continue without <name>" button per player the battle can go on without. */
    continueButtons: { playerId: string; label: string }[];
    pauseButton: { label: 'Pause' | 'Resume'; enabled: boolean };
    /** World speed, e.g. "50%". */
    speedLabel: string;
}

function playerName(players: RealtimeStatusPlayers, playerId: string): string {
    return players[playerId]?.name || 'a player';
}

/** "Sam", "Sam and Ann", "Sam, Ann and Bo". */
function nameList(names: readonly string[]): string {
    if (names.length <= 1) return names[0] ?? '';
    return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

type StatusText = Pick<RealtimeStatusView, 'tone' | 'message' | 'continueButtons'>;

function statusText(status: RealtimeStatus, players: RealtimeStatusPlayers, localPlayerId: string): StatusText {
    const text = (tone: RealtimeStatusView['tone'], message: string): StatusText => ({ tone, message, continueButtons: [] });
    const others = status.waitingFor.filter((id) => id !== localPlayerId);
    const names = (ids: readonly string[]) => nameList(ids.map((id) => playerName(players, id)));
    const waitingOn = (message: string): StatusText => ({
        tone: 'waiting',
        message,
        continueButtons: others.map((playerId) => ({ playerId, label: `Continue without ${playerName(players, playerId)}` })),
    });

    switch (status.phase) {
        case 'starting':
        case 'waiting':
            // A joiner can't go on without the host, so there is no button for this one.
            if (!players[localPlayerId]?.isHost && others.some((id) => players[id]?.isHost)) {
                return text('waiting', 'No direct connection to the host. Your network may be blocking it.');
            }
            if (others.length > 0) {
                return waitingOn(
                    status.phase === 'starting'
                        ? `Waiting for ${names(others)} to join`
                        : `Waiting for ${names(others)} to reconnect`,
                );
            }
            if (status.phase === 'starting') return text('waiting', 'Getting ready…');
            return text('waiting', status.waitingFor.length > 0 ? 'Catching up with the others…' : 'Waiting…');
        case 'briefing':
            // No way around it: the battle starts when every player is ready.
            if (status.waitingFor.includes(localPlayerId)) return text('waiting', "Click Start when you're ready");
            return text('waiting', `Waiting for ${names(others)} to click Start`);
        case 'resyncing':
            return text('waiting', 'Getting back in sync…');
        case 'paused': {
            if (status.pausedBy === null) return text('paused', 'Paused. Press Space to resume.');
            const who = status.pausedBy === localPlayerId ? 'You paused the battle' : `Paused by ${names([status.pausedBy])}`;
            return text('paused', `${who}. Press Space to resume.`);
        }
        case 'running':
            if (status.absent.includes(localPlayerId)) return text('running', 'The others are playing without you.');
            if (status.absent.length > 0) return text('running', `Playing without ${names(status.absent)}.`);
            return text('running', 'Press Space to pause');
    }
}

export function realtimeStatusView(
    status: RealtimeStatus,
    players: RealtimeStatusPlayers,
    localPlayerId: string,
    basePace: number,
): RealtimeStatusView {
    return {
        ...statusText(status, players, localPlayerId),
        pauseButton: {
            label: status.phase === 'paused' ? 'Resume' : 'Pause',
            enabled: status.phase === 'running' || status.phase === 'paused',
        },
        speedLabel: `${Math.round(basePace * 100)}%`,
    };
}
