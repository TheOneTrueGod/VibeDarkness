import { describe, expect, it } from 'vitest';
import type { RealtimeStatus } from '../../../game/realtimenet/realtimeNetTypes';
import { realtimeStatusView, type RealtimeStatusPlayers } from './realtimeStatusView';

const players: RealtimeStatusPlayers = {
    host: { name: 'Hana', isHost: true },
    me: { name: 'Max' },
    sam: { name: 'Sam' },
};

function view(status: Partial<RealtimeStatus>, localPlayerId = 'me', basePace = 0.5) {
    return realtimeStatusView(
        { phase: 'running', pausedBy: null, waitingFor: [], absent: [], ...status },
        players,
        localPlayerId,
        basePace,
    );
}

describe('realtimeStatusView', () => {
    it('offers Pause while running and Resume while paused', () => {
        expect(view({}).pauseButton).toEqual({ label: 'Pause', enabled: true });
        expect(view({ phase: 'paused', pausedBy: 'sam' }).pauseButton).toEqual({ label: 'Resume', enabled: true });
        expect(view({ phase: 'resyncing' }).pauseButton.enabled).toBe(false);
    });

    it('names who paused', () => {
        expect(view({ phase: 'paused', pausedBy: 'sam' }).message).toBe('Paused by Sam. Press Space to resume.');
        expect(view({ phase: 'paused', pausedBy: 'me' }).message).toBe('You paused the battle. Press Space to resume.');
    });

    it('offers to continue without each player being waited for, never yourself', () => {
        const waiting = view({ phase: 'waiting', waitingFor: ['sam', 'me'] });
        expect(waiting.message).toBe('Waiting for Sam to reconnect');
        expect(waiting.continueButtons).toEqual([{ playerId: 'sam', label: 'Continue without Sam' }]);
    });

    it('tells a joiner with no link to the host, with no way to continue without them', () => {
        const noHost = view({ phase: 'waiting', waitingFor: ['host'] });
        expect(noHost.message).toContain('No direct connection to the host');
        expect(noHost.continueButtons).toEqual([]);
        expect(view({ phase: 'waiting', waitingFor: ['sam'] }, 'host').continueButtons).toHaveLength(1);
    });

    it('during the briefing, names who still reads and offers no way around them', () => {
        const reading = view({ phase: 'briefing', waitingFor: ['host', 'sam'] });
        expect(reading.message).toBe('Waiting for Hana and Sam to click Start');
        expect(reading.continueButtons).toEqual([]);
        expect(reading.pauseButton.enabled).toBe(false);
        expect(view({ phase: 'briefing', waitingFor: ['me', 'sam'] }).message).toBe("Click Start when you're ready");
    });

    it('says who the battle goes on without', () => {
        expect(view({ absent: ['sam'] }).message).toBe('Playing without Sam.');
    });

    it('shows the world speed as a percentage', () => {
        expect(view({}, 'me', 0.75).speedLabel).toBe('75%');
    });
});
