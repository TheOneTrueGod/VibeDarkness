import { describe, expect, it } from 'vitest';
import { parseAdminCommandMessage } from './useAdminCommandMessages';

describe('parseAdminCommandMessage', () => {
    it('parses a valid request', () => {
        const msg = parseAdminCommandMessage({
            kind: 'admin-command-request',
            commandId: 'adm_p1_abc_1',
            command: { kind: 'killUnit', unitId: 'u1' },
        });
        expect(msg).toEqual({
            kind: 'admin-command-request',
            commandId: 'adm_p1_abc_1',
            command: { kind: 'killUnit', unitId: 'u1' },
        });
    });

    it('parses a valid result, with and without atTick', () => {
        expect(
            parseAdminCommandMessage({ kind: 'admin-command-result', commandId: 'c1', accepted: true, atTick: 40 }),
        ).toEqual({ kind: 'admin-command-result', commandId: 'c1', accepted: true, atTick: 40 });
        expect(
            parseAdminCommandMessage({
                kind: 'admin-command-result',
                commandId: 'c1',
                accepted: false,
                atTick: null,
                reason: 'record_failed',
            }),
        ).toEqual({ kind: 'admin-command-result', commandId: 'c1', accepted: false, atTick: null, reason: 'record_failed' });
    });

    it('rejects a bad commandId', () => {
        expect(
            parseAdminCommandMessage({
                kind: 'admin-command-request',
                commandId: 'bad id!',
                command: { kind: 'killUnit', unitId: 'u1' },
            }),
        ).toBeNull();
        expect(
            parseAdminCommandMessage({ kind: 'admin-command-result', commandId: 5, accepted: true, atTick: 1 }),
        ).toBeNull();
    });

    it('rejects an unknown kind and malformed commands', () => {
        expect(parseAdminCommandMessage({ kind: 'nope', commandId: 'c1' })).toBeNull();
        expect(
            parseAdminCommandMessage({ kind: 'admin-command-request', commandId: 'c1', command: { kind: 'explode' } }),
        ).toBeNull();
        expect(
            parseAdminCommandMessage({ kind: 'admin-command-request', commandId: 'c1', command: { kind: 'killUnit' } }),
        ).toBeNull();
        expect(parseAdminCommandMessage({ kind: 'admin-command-request', commandId: 'c1' })).toBeNull();
        expect(
            parseAdminCommandMessage({ kind: 'admin-command-result', commandId: 'c1', accepted: 'yes', atTick: 1 }),
        ).toBeNull();
    });
});
