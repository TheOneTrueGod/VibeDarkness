import { describe, expect, it } from 'vitest';
import type { RealtimeInput } from '../realtime/realtimeTypes';
import { parseRealtimeInput, parseRealtimeMessage, realtimeInputSlot, toWireInput } from './realtimeMessages';
import { REALTIME_EVENT, type RealtimeMessage } from './realtimeNetTypes';

const target = { type: 'unit', unitId: 'e1', position: { x: 4, y: 5 }, stepLockOnUnitIds: ['e2'] } as const;
const inputs: RealtimeInput[] = [
    { kind: 'steer', unitId: 'u1', dir: { x: -1, y: 0 } },
    { kind: 'steer', unitId: 'u1', dir: null },
    { kind: 'moveTo', unitId: 'u1', at: { x: 10.5, y: 20 } },
    { kind: 'moveTo', unitId: 'u1', at: { x: 10.5, y: 20 }, targetUnitId: 'e1' },
    { kind: 'cast', unitId: 'u1', abilityId: '0101', targets: [] },
    {
        kind: 'cast',
        unitId: 'u1',
        abilityId: '0101',
        abilityMode: 'alt',
        targets: [{ ...target, stepLockOnUnitIds: ['e2'] }],
        targetsByLabel: { first: { type: 'pixel', position: { x: 1, y: 2 } } },
    },
    { kind: 'cancelCast', unitId: 'u1' },
    { kind: 'admin', payload: { commandId: 'adm_1', issuerPlayerId: 'p1', command: { kind: 'healUnit', unitId: 'u1' } } },
];
const status = { phase: 'waiting', pausedBy: null, waitingFor: ['p2'], absent: ['p3'] } as const;
const messages: RealtimeMessage[] = [
    { kind: 'rt-hello' },
    ...inputs.map((input, i): RealtimeMessage => ({ kind: 'rt-input', seq: i, input })),
    { kind: 'rt-ticks', epoch: 7, from: 10, through: 11, inputs: [] },
    {
        kind: 'rt-ticks',
        epoch: 7,
        from: 10,
        through: 11,
        inputs: inputs.map((input, seq) => ({ tick: 11, playerId: 'p1', seq, input })),
        fingerprint: { tick: 9, fp: 'ab12' },
    },
    { kind: 'rt-set-paused', paused: true },
    { kind: 'rt-continue-without', playerId: 'p2' },
    { kind: 'rt-status', epoch: 7, simulatedTick: 12, briefed: true },
    { kind: 'rt-rebase-request', epoch: 7, reason: 'desync' },
    { kind: 'rt-rebase', epoch: 8, tick: 12 },
    { kind: 'rt-ready', epoch: 8 },
    { kind: 'rt-state', epoch: 8, status: { ...status, waitingFor: ['p2'], absent: ['p3'] } },
];

describe('parseRealtimeMessage', () => {
    it.each(messages.map((message) => [message.kind, message] as const))('reads back %s', (_kind, message) => {
        const wire = JSON.parse(JSON.stringify({ type: REALTIME_EVENT, transient: true, ...message }));
        expect(parseRealtimeMessage(wire)).toStrictEqual(message);
    });

    it('rejects malformed messages', () => {
        const ticks = { kind: 'rt-ticks', epoch: 7, from: 10, through: 11, inputs: [] };
        const stamped = { tick: 10, playerId: 'p1', seq: 1, input: { kind: 'cancelCast', unitId: 'u1' } };
        const state = { kind: 'rt-state', epoch: 7, status };
        const malformed: Record<string, unknown>[] = [
            {},
            { kind: 'rt-unknown' },
            { kind: 'rt-input', input: inputs[0] },
            { kind: 'rt-input', seq: 1.5, input: inputs[0] },
            { kind: 'rt-input', seq: 1, input: { kind: 'dance', unitId: 'u1' } },
            { ...ticks, epoch: undefined },
            { ...ticks, from: 12 },
            { ...ticks, inputs: 'none' },
            { ...ticks, inputs: [{ ...stamped, tick: 12 }] },
            { ...ticks, inputs: [{ ...stamped, playerId: '' }] },
            { ...ticks, inputs: [stamped, { ...stamped, input: null }] },
            { ...ticks, fingerprint: null },
            { ...ticks, fingerprint: { tick: 9, fp: 5 } },
            { kind: 'rt-set-paused', paused: 'yes' },
            { kind: 'rt-continue-without' },
            { kind: 'rt-status', epoch: 7, simulatedTick: -1, briefed: true },
            { kind: 'rt-status', epoch: 7, simulatedTick: 12 },
            { kind: 'rt-rebase-request', epoch: 7, reason: 'bored' },
            { kind: 'rt-rebase', epoch: 7 },
            { kind: 'rt-ready', epoch: '7' },
            { ...state, status: { ...status, phase: 'asleep' } },
            { ...state, status: { ...status, pausedBy: undefined } },
            { ...state, status: { ...status, waitingFor: [1] } },
            { ...state, status: { ...status, absent: null } },
        ];
        for (const event of malformed) expect(parseRealtimeMessage(event), JSON.stringify(event)).toBeNull();
    });
});

describe('parseRealtimeInput', () => {
    it('rejects malformed inputs', () => {
        const cast = { kind: 'cast', unitId: 'u1', abilityId: '0101', targets: [] };
        const malformed: unknown[] = [
            null,
            [],
            { kind: 'steer', dir: null },
            { kind: 'steer', unitId: 'u1' },
            { kind: 'steer', unitId: 'u1', dir: { x: 2, y: 0 } },
            { kind: 'steer', unitId: 'u1', dir: { x: 0.7, y: 0.7 } },
            { kind: 'moveTo', unitId: 'u1' },
            { kind: 'moveTo', unitId: 'u1', at: { x: null, y: 0 } },
            { kind: 'moveTo', unitId: 'u1', at: { x: 1, y: 0 }, targetUnitId: 5 },
            { ...cast, abilityId: '' },
            { ...cast, abilityMode: 3 },
            { ...cast, targets: undefined },
            { ...cast, targets: [{ type: 'moon' }] },
            { ...cast, targets: [{ type: 'pixel', position: { x: 1 } }] },
            { ...cast, targets: [{ type: 'unit', unitId: 5 }] },
            { ...cast, targetsByLabel: [target] },
            { ...cast, targetsByLabel: { first: null } },
            { kind: 'admin', payload: { commandId: 'adm_1', issuerPlayerId: 'p1', command: { kind: 'healUnit' } } },
        ];
        for (const input of malformed) expect(parseRealtimeInput(input), JSON.stringify(input)).toBeNull();
    });
});

describe('toWireInput', () => {
    it('gives the value a joiner would receive', () => {
        const wire = toWireInput({ kind: 'moveTo', unitId: 'u1', at: { x: -0, y: 3 }, targetUnitId: undefined });
        expect(wire).toStrictEqual({ kind: 'moveTo', unitId: 'u1', at: { x: 0, y: 3 } });
        expect(toWireInput({ kind: 'moveTo', unitId: 'u1', at: { x: NaN, y: 3 } })).toBeNull();
    });
});

describe('realtimeInputSlot', () => {
    it('shares a slot between inputs of one unit that replace each other', () => {
        const slot = (kind: 'steer' | 'cancelCast', unitId: string): string | null =>
            realtimeInputSlot(kind === 'steer' ? { kind, unitId, dir: null } : { kind, unitId });
        expect(slot('cancelCast', 'u1')).toBe(realtimeInputSlot(inputs[4]));
        expect(slot('steer', 'u1')).toBe(realtimeInputSlot(inputs[0]));
        expect(slot('steer', 'u1')).not.toBe(slot('steer', 'u2'));
        expect(slot('steer', 'u1')).not.toBe(slot('cancelCast', 'u1'));
        expect(realtimeInputSlot(inputs[7])).toBeNull();
    });
});
