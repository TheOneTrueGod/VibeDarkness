import { describe, expect, it } from 'vitest';
import { parseBattleOrderMeshMessage } from './useBattleOrderMessages';

const order = { unitId: 'u1', endTurn: true };
const row = { atTick: 10, playerId: 'p1', idHash: 'h1', order, finalized: true };

describe('parseBattleOrderMeshMessage', () => {
    it('accepts battle-order', () => {
        const ev = { kind: 'battle-order', atTick: 10, idHash: 'h1', order, finalized: false };
        expect(parseBattleOrderMeshMessage(ev)).toEqual(ev);
    });

    it('accepts battle-order-result with and without reason', () => {
        const ok = { kind: 'battle-order-result', idHash: 'h1', atTick: 10, accepted: true };
        expect(parseBattleOrderMeshMessage(ok)).toEqual(ok);
        const no = { ...ok, accepted: false, reason: 'not_waiter' };
        expect(parseBattleOrderMeshMessage(no)).toEqual(no);
    });

    it('accepts battle-batch-closed, including a null fingerprint', () => {
        const ev = { kind: 'battle-batch-closed', atTick: 10, rows: [row], fingerprintTick: 9, fingerprint: 'abc' };
        expect(parseBattleOrderMeshMessage(ev)).toEqual(ev);
        const nul = { ...ev, rows: [], fingerprint: null };
        expect(parseBattleOrderMeshMessage(nul)).toEqual(nul);
    });

    it('rejects malformed messages', () => {
        const base = { kind: 'battle-order', atTick: 10, idHash: 'h1', order, finalized: false };
        expect(parseBattleOrderMeshMessage({ ...base, atTick: NaN })).toBeNull();
        expect(parseBattleOrderMeshMessage({ ...base, atTick: undefined })).toBeNull();
        expect(parseBattleOrderMeshMessage({ ...base, idHash: '' })).toBeNull();
        expect(parseBattleOrderMeshMessage({ ...base, order: { endTurn: true } })).toBeNull();
        expect(parseBattleOrderMeshMessage({ ...base, order: null })).toBeNull();
        expect(parseBattleOrderMeshMessage({ ...base, finalized: 'yes' })).toBeNull();
        expect(parseBattleOrderMeshMessage({ ...base, kind: 'other' })).toBeNull();
        const res = { kind: 'battle-order-result', idHash: 'h1', atTick: 10, accepted: false };
        expect(parseBattleOrderMeshMessage({ ...res, reason: 'nope' })).toBeNull();
        expect(parseBattleOrderMeshMessage({ ...res, accepted: 'no' })).toBeNull();
        const closed = { kind: 'battle-batch-closed', atTick: 10, rows: [row], fingerprintTick: 9, fingerprint: null };
        expect(parseBattleOrderMeshMessage({ ...closed, rows: 'x' })).toBeNull();
        expect(parseBattleOrderMeshMessage({ ...closed, rows: [{ ...row, idHash: 5 }] })).toBeNull();
        expect(parseBattleOrderMeshMessage({ ...closed, fingerprintTick: NaN })).toBeNull();
        expect(parseBattleOrderMeshMessage({ ...closed, fingerprint: 5 })).toBeNull();
    });
});
