import { describe, it, expect } from 'vitest';
import {
    ADMIN_COMMAND_ABILITY_ID,
    ADMIN_COMMAND_KIND_CODES,
    adminCommandOf,
    buildAdminCommandOrder,
    isAdminCommandOrder,
    newAdminCommandId,
    type AdminCommand,
    type AdminCommandPayload,
} from './adminCommandTypes';
import { buildReactionClaimOrder } from '../reactions/claimOrder';

const at = { x: 100, y: 200 };
const character = {
    characterId: 'c1',
    name: 'Hero',
    portraitId: 'p1',
    equippedItemIds: ['sword'],
    researchTrees: { a: ['n1'] },
    researchNodeLevels: { a: { n1: 2 } },
    knowledgeKeys: ['reactions'],
};

const commands: AdminCommand[] = [
    { kind: 'joinCharacter', character, at },
    { kind: 'spawnUnitDef', characterId: 'boss', teamId: 'enemy', at, control: 'issuer' },
    { kind: 'takeControl', unitId: 'u1' },
    { kind: 'releaseControl', unitId: 'u1' },
    { kind: 'healUnit', unitId: 'u1' },
    { kind: 'killUnit', unitId: 'u1' },
    { kind: 'moveUnit', unitId: 'u1', at },
    { kind: 'setWorldModifierDisabled', modifierId: 'm1', disabled: true },
    { kind: 'addWorldModifier', presetId: 'rainyStorm' },
];

function payloadOf(command: AdminCommand): AdminCommandPayload {
    return { commandId: 'adm_p1_abc_1', issuerPlayerId: 'p1', command };
}

describe('adminCommandTypes', () => {
    it('covers every kind with a unique code', () => {
        const codes = Object.values(ADMIN_COMMAND_KIND_CODES);
        expect(new Set(codes).size).toBe(codes.length);
        expect(new Set(commands.map((c) => c.kind)).size).toBe(codes.length);
    });

    it.each(commands.map((c) => [c.kind, c] as const))('round-trips %s', (_kind, command) => {
        const payload = payloadOf(command);
        const order = buildAdminCommandOrder(payload);
        expect(order.unitId).toBe('admin:adm_p1_abc_1');
        expect(order.abilityId).toBe(ADMIN_COMMAND_ABILITY_ID);
        const parsed = adminCommandOf(JSON.parse(JSON.stringify(order)));
        expect(parsed).toEqual({
            ...payload,
            command: command.kind === 'joinCharacter' ? { ...command } : command,
        });
        expect(isAdminCommandOrder(order)).toBe(true);
    });

    it('normalizes PHP-style empty arrays to objects', () => {
        const order = buildAdminCommandOrder(
            payloadOf({
                kind: 'joinCharacter',
                character: {
                    ...character,
                    researchTrees: [] as unknown as Record<string, string[]>,
                    researchNodeLevels: [] as unknown as Record<string, Record<string, number>>,
                },
                at,
            }),
        );
        const parsed = adminCommandOf(order);
        expect(parsed?.command.kind).toBe('joinCharacter');
        if (parsed?.command.kind !== 'joinCharacter') return;
        expect(parsed.command.character.researchTrees).toEqual({});
        expect(Array.isArray(parsed.command.character.researchTrees)).toBe(false);
        expect(parsed.command.character.researchNodeLevels).toEqual({});
    });

    it('returns a deep copy', () => {
        const order = buildAdminCommandOrder(payloadOf({ kind: 'joinCharacter', character, at }));
        const parsed = adminCommandOf(order);
        if (parsed?.command.kind !== 'joinCharacter') throw new Error('bad parse');
        parsed.command.character.equippedItemIds.push('x');
        expect(character.equippedItemIds).toEqual(['sword']);
    });

    it('returns null for malformed payloads', () => {
        const ok = payloadOf({ kind: 'killUnit', unitId: 'u1' });
        expect(adminCommandOf({ adminCommand: { ...ok, command: { kind: 'nope' } } })).toBeNull();
        expect(adminCommandOf({ adminCommand: { ...ok, command: { kind: 'killUnit' } } })).toBeNull();
        expect(adminCommandOf({ adminCommand: { ...ok, commandId: 'bad id!' } })).toBeNull();
        expect(adminCommandOf({ adminCommand: { ...ok, issuerPlayerId: '' } })).toBeNull();
        expect(
            adminCommandOf({ adminCommand: { ...ok, command: { kind: 'moveUnit', unitId: 'u', at: { x: 'a', y: 1 } } } }),
        ).toBeNull();
        expect(
            adminCommandOf({ adminCommand: { ...ok, command: { kind: 'addWorldModifier', presetId: 'unknown' } } }),
        ).toBeNull();
    });

    it('isAdminCommandOrder is false for ordinary orders and reaction claims', () => {
        expect(isAdminCommandOrder({ unitId: 'u1', abilityId: 'wait', targets: [], endTurn: true })).toBe(false);
        expect(isAdminCommandOrder(buildReactionClaimOrder('plane1', 'u1') as unknown as Record<string, unknown>)).toBe(
            false,
        );
    });

    it('newAdminCommandId yields ids matching the pattern', () => {
        const id = newAdminCommandId('player 7!', 1700000000000, 3);
        expect(id).toMatch(/^[A-Za-z0-9_-]{1,80}$/);
    });
});
