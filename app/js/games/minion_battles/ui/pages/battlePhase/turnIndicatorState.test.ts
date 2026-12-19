import { describe, it, expect } from 'vitest';
import {
    computeAwaitingServerAfterSubmit,
    computeTeammateStatusChips,
    computeTurnIndicatorProps,
    type PeerPlanningStatus,
} from './turnIndicatorState';
import type { OrderAtTick, WaitingForOrders } from '../../../game/types';
import type { PlayerState } from '../../../../../types';

function waiting(waiters: WaitingForOrders['waiters']): WaitingForOrders {
    return { waiters, atTick: 10 };
}

const ME = 'player-me';
const ALLY = 'player-ally';

const players: Record<string, PlayerState> = {
    [ME]: { id: ME, name: 'Me', color: 'red' },
    [ALLY]: { id: ALLY, name: 'Ally', color: 'blue' },
};

describe('computeTurnIndicatorProps', () => {
    it.each([
        {
            name: 'no waitingForOrders -> playing, no ally name',
            waitingForOrders: null,
            storyPauseActive: false,
            canUseOrderUi: false,
            playerId: ME,
            players,
            expected: { state: 'playing', allyName: undefined },
        },
        {
            name: 'storyPauseActive -> playing even with an ally waiter (allyName still resolved)',
            waitingForOrders: waiting([{ unitId: 'u1', ownerId: ME }, { unitId: 'u2', ownerId: ALLY }]),
            storyPauseActive: true,
            canUseOrderUi: false,
            playerId: ME,
            players,
            expected: { state: 'playing', allyName: 'Ally' },
        },
        {
            name: 'canUseOrderUi -> your_turn (allyName still resolved independently)',
            waitingForOrders: waiting([{ unitId: 'u1', ownerId: ME }, { unitId: 'u2', ownerId: ALLY }]),
            storyPauseActive: false,
            canUseOrderUi: true,
            playerId: ME,
            players,
            expected: { state: 'your_turn', allyName: 'Ally' },
        },
        {
            name: 'ally waiter, cannot act -> ally_turn with correct allyName',
            waitingForOrders: waiting([{ unitId: 'u2', ownerId: ALLY }]),
            storyPauseActive: false,
            canUseOrderUi: false,
            playerId: ME,
            players,
            expected: { state: 'ally_turn', allyName: 'Ally' },
        },
        {
            name: 'ally waiter with unknown player id -> allyName falls back to "Player"',
            waitingForOrders: waiting([{ unitId: 'u2', ownerId: 'unknown-player' }]),
            storyPauseActive: false,
            canUseOrderUi: false,
            playerId: ME,
            players,
            expected: { state: 'ally_turn', allyName: 'Player' },
        },
        {
            name: 'only own waiters and cannot act -> playing, no ally name',
            waitingForOrders: waiting([{ unitId: 'u1', ownerId: ME }]),
            storyPauseActive: false,
            canUseOrderUi: false,
            playerId: ME,
            players,
            expected: { state: 'playing', allyName: undefined },
        },
    ] as const)('$name', ({ waitingForOrders, storyPauseActive, canUseOrderUi, playerId, players, expected }) => {
        const result = computeTurnIndicatorProps({
            waitingForOrders,
            storyPauseActive,
            canUseOrderUi,
            playerId,
            players,
        });
        expect(result).toEqual(expected);
    });

    it('host persist-backlog hold keeps Your Turn while canUseOrderUi is false', () => {
        const result = computeTurnIndicatorProps({
            waitingForOrders: waiting([{ unitId: 'u1', ownerId: ME }]),
            storyPauseActive: false,
            canUseOrderUi: false,
            hostPersistBacklogBlocking: true,
            playerId: ME,
            players,
        });
        expect(result).toEqual({ state: 'your_turn', allyName: undefined });
    });
});

describe('computeAwaitingServerAfterSubmit', () => {
    it.each([
        { itsCommitInFlight: false, orderSubmitFailed: false, expected: false },
        { itsCommitInFlight: true, orderSubmitFailed: false, expected: true },
        // A submit failure drops the spinner even before the commit finishes.
        { itsCommitInFlight: true, orderSubmitFailed: true, expected: false },
        { itsCommitInFlight: false, orderSubmitFailed: true, expected: false },
    ])('commit in flight $itsCommitInFlight, failed $orderSubmitFailed -> $expected', ({ expected, ...args }) => {
        expect(computeAwaitingServerAfterSubmit(args)).toBe(expected);
    });
});

describe('computeTeammateStatusChips', () => {
    const BATCH_TICK = 10;
    const PAUSE_START_MS = 1_000;
    const MY_UNIT = 'u-me';
    const ALLY_UNIT = 'u-ally';
    const ABILITY_ID = 'swing';
    const ABILITY_NAME = 'Swing Bat';
    const getAbilityName = (id: string) => (id === ABILITY_ID ? ABILITY_NAME : undefined);

    const bothWaiting = waiting([{ unitId: MY_UNIT, ownerId: ME }, { unitId: ALLY_UNIT, ownerId: ALLY }]);

    function confirmedRow(unitId: string, atTick = BATCH_TICK): OrderAtTick {
        return { gameTick: atTick, order: { unitId, abilityId: 'wait', targets: [], endTurn: true } };
    }

    function chips(opts: {
        waitingForOrders?: WaitingForOrders | null;
        pendingOrders?: OrderAtTick[];
        peerStatuses?: Record<string, PeerPlanningStatus>;
        players?: Record<string, PlayerState>;
        nowMs?: number;
    }) {
        return computeTeammateStatusChips({
            orderContext: {
                waitingForOrders: opts.waitingForOrders === undefined ? bothWaiting : opts.waitingForOrders,
                pendingOrders: opts.pendingOrders ?? [],
            },
            playerId: ME,
            players: opts.players ?? players,
            peerStatuses: opts.peerStatuses ?? {},
            pauseStartedAtMs: { [MY_UNIT]: PAUSE_START_MS, [ALLY_UNIT]: PAUSE_START_MS },
            nowMs: opts.nowMs ?? PAUSE_START_MS,
            getAbilityName,
        });
    }

    it('mesh down: a teammate with no row reads Thinking, counted from the local pause start', () => {
        const [chip] = chips({ nowMs: PAUSE_START_MS + 12_400 });
        expect(chip.playerId).toBe(ALLY);
        expect(chip.kind).toBe('thinking');
        expect(chip.thinkingSeconds).toBe(12);
    });

    it('mesh down: a teammate whose confirmed row is here reads Locked in', () => {
        const [chip] = chips({ pendingOrders: [confirmedRow(ALLY_UNIT)] });
        expect(chip.kind).toBe('locked_in');
    });

    it('a draft (non-confirmed) row does not lock a teammate in', () => {
        const draft: OrderAtTick = { gameTick: BATCH_TICK, order: { unitId: ALLY_UNIT, abilityId: ABILITY_ID, targets: [] } };
        expect(chips({ pendingOrders: [draft] })[0].kind).toBe('thinking');
    });

    it('teammate previewing shows the ability name from the registry', () => {
        const [chip] = chips({
            peerStatuses: {
                [ALLY]: { status: { unitId: ALLY_UNIT, abilityId: ABILITY_ID, phase: 'previewing' }, atTick: BATCH_TICK },
            },
        });
        expect(chip.kind).toBe('previewing');
        expect(chip.abilityName).toBe(ABILITY_NAME);
        expect(chip.label).toContain(ABILITY_NAME);
    });

    it('teammate choosing with an ability picked reads Planning', () => {
        const [chip] = chips({
            peerStatuses: {
                [ALLY]: { status: { unitId: ALLY_UNIT, abilityId: ABILITY_ID, phase: 'choosing' }, atTick: BATCH_TICK },
            },
        });
        expect(chip.kind).toBe('planning');
        expect(chip.abilityName).toBe(ABILITY_NAME);
    });

    it('teammate choosing with nothing picked reads Thinking', () => {
        const [chip] = chips({
            peerStatuses: { [ALLY]: { status: { unitId: ALLY_UNIT, abilityId: null, phase: 'choosing' }, atTick: BATCH_TICK } },
        });
        expect(chip.kind).toBe('thinking');
    });

    it('teammate locked in by the mesh only (row not here yet)', () => {
        const [chip] = chips({
            peerStatuses: { [ALLY]: { status: { unitId: ALLY_UNIT, abilityId: ABILITY_ID, phase: 'locked_in' }, atTick: BATCH_TICK } },
        });
        expect(chip.kind).toBe('locked_in');
    });

    it('teammate locked in by the order row only, even while the mesh still says previewing', () => {
        const [chip] = chips({
            pendingOrders: [confirmedRow(ALLY_UNIT)],
            peerStatuses: {
                [ALLY]: { status: { unitId: ALLY_UNIT, abilityId: ABILITY_ID, phase: 'previewing' }, atTick: BATCH_TICK },
            },
        });
        expect(chip.kind).toBe('locked_in');
    });

    it('ignores a status sent for an earlier pause', () => {
        const [chip] = chips({
            peerStatuses: {
                [ALLY]: { status: { unitId: ALLY_UNIT, abilityId: ABILITY_ID, phase: 'locked_in' }, atTick: BATCH_TICK - 5 },
            },
        });
        expect(chip.kind).toBe('thinking');
    });

    it('teammate with no waiting unit gets no chip', () => {
        expect(chips({ waitingForOrders: waiting([{ unitId: MY_UNIT, ownerId: ME }]) })).toEqual([]);
    });

    it('no pause, no chips', () => {
        expect(chips({ waitingForOrders: null })).toEqual([]);
    });

    it('solo game gets no chips', () => {
        expect(
            chips({
                waitingForOrders: waiting([{ unitId: MY_UNIT, ownerId: ME }]),
                players: { [ME]: players[ME] },
            }),
        ).toEqual([]);
    });

    it('a teammate with two waiters is locked in only once both are', () => {
        const SECOND_ALLY_UNIT = 'u-ally-2';
        const batch = waiting([
            { unitId: ALLY_UNIT, ownerId: ALLY },
            { unitId: SECOND_ALLY_UNIT, ownerId: ALLY },
        ]);
        expect(chips({ waitingForOrders: batch, pendingOrders: [confirmedRow(ALLY_UNIT)] })[0].kind).toBe('thinking');
        expect(
            chips({ waitingForOrders: batch, pendingOrders: [confirmedRow(ALLY_UNIT), confirmedRow(SECOND_ALLY_UNIT)] })[0]
                .kind,
        ).toBe('locked_in');
    });
});
