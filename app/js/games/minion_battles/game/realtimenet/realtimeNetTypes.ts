/** Real time mode: the messages between host and joiners, and the net interface the page uses. */
import type { AdminCommand } from '../admin/adminCommandTypes';
import type { RealtimeInput, StampedRealtimeInput } from '../realtime/realtimeTypes';

export const REALTIME_EVENT = 'battle_realtime';

export type RealtimeRebaseReason = 'start' | 'join' | 'desync' | 'gap' | 'admin';

/**
 * `epoch` is a number that only grows (`max(previous + 1, Date.now())`), so a reloaded host still
 * outranks its old epoch. A message with an older epoch is ignored.
 */
export type RealtimeMessage =
    /** joiner -> host: linked, needs the battle */
    | { kind: 'rt-hello' }
    /** joiner -> host */
    | { kind: 'rt-input'; seq: number; input: RealtimeInput }
    /** host -> all */
    | {
          kind: 'rt-ticks';
          epoch: number;
          from: number;
          through: number;
          inputs: StampedRealtimeInput[];
          fingerprint?: { tick: number; fp: string };
      }
    /** joiner -> host */
    | { kind: 'rt-set-paused'; paused: boolean }
    /** joiner -> host */
    | { kind: 'rt-continue-without'; playerId: string }
    /** joiner -> host, repeated. `briefed`: see {@link RealtimeNet.markBriefed}. */
    | { kind: 'rt-status'; epoch: number; simulatedTick: number; briefed: boolean }
    /** joiner -> host */
    | { kind: 'rt-rebase-request'; epoch: number; reason: RealtimeRebaseReason }
    /** host -> all */
    | { kind: 'rt-rebase'; epoch: number; tick: number }
    /** joiner -> host */
    | { kind: 'rt-ready'; epoch: number }
    /** host -> all */
    | { kind: 'rt-state'; epoch: number; status: RealtimeStatus };

export interface RealtimeStatus {
    /** `briefing`: everyone is here, but the first tick waits until every player closed their mission briefing. */
    phase: 'starting' | 'briefing' | 'running' | 'paused' | 'waiting' | 'resyncing';
    /** Player who pressed pause; null when not paused by a player. */
    pausedBy: string | null;
    /** Players the battle is waiting for (no link, not ready, too far behind, or still reading the briefing). */
    waitingFor: string[];
    /** Players the group chose to continue without. */
    absent: string[];
}

/** What the page and the input controller may use. The rollback version would implement the same interface. */
export interface RealtimeNet {
    start(): Promise<void>;
    stop(): void;
    sendInput(input: RealtimeInput): void;
    /**
     * The local player has nothing left to read (the objectives card) before the battle starts. The first tick waits
     * for this from every player. Never taken back.
     */
    markBriefed(): void;
    togglePause(): void;
    continueWithout(playerId: string): void;
    issueAdminCommand(command: AdminCommand): string | null;
    getStatus(): RealtimeStatus;
    subscribe(listener: () => void): () => void;
    handleMessage(fromPlayerId: string, message: RealtimeMessage): void;
}
