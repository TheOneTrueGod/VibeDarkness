import { describe, expect, it } from 'vitest';
import type { BattleOrder, ResolvedTarget, SerializedGameState } from '../types';
import { finalizePlaneSnapshot } from './itsOrderBuilders';

const PICK_A: ResolvedTarget = { type: 'unit', unitId: 'enemy_1' };
const PICK_B: ResolvedTarget = { type: 'unit', unitId: 'enemy_2' };

function makeOrder(extra: Partial<BattleOrder> = {}): BattleOrder {
    return { unitId: 'unit_1', abilityId: 'double_punch', targets: [], ...extra };
}

function makeSnapshot(opts: { withCast?: boolean; castTargetsByLabel?: Record<string, ResolvedTarget>; movement?: Record<string, unknown> } = {}): SerializedGameState {
    const withCast = opts.withCast ?? true;
    return {
        gameTime: 0,
        gameTick: 10,
        roundNumber: 0,
        snapshotIndex: 0,
        units: [
            {
                id: 'unit_1',
                activeAbilities: withCast
                    ? [{
                        abilityId: 'double_punch',
                        startTime: 0,
                        targets: [PICK_A],
                        ...(opts.castTargetsByLabel ? { targetsByLabel: opts.castTargetsByLabel } : {}),
                        ...(opts.movement ? { movementByLabel: opts.movement } : {}),
                    }]
                    : [],
            },
            { id: 'unit_2', activeAbilities: [] },
        ],
        projectiles: [],
        waitingForOrders: null,
        orders: [
            { gameTick: 5, order: makeOrder({ endTurn: false }) },
            { gameTick: 5, order: makeOrder({ unitId: 'unit_2', abilityId: 'wait' }) },
        ],
    } as SerializedGameState;
}

function castOf(s: SerializedGameState): Record<string, unknown> {
    const u = s.units.find((x) => x.id === 'unit_1')!;
    return (u.activeAbilities as Record<string, unknown>[])[0]!;
}

describe('finalizePlaneSnapshot', () => {
    it('replaces the caster order row at the mark tick', () => {
        const realOrder = makeOrder({ targets: [PICK_A], endTurn: true });
        const out = finalizePlaneSnapshot(makeSnapshot(), {
            unitId: 'unit_1', abilityId: 'double_punch', markAtTick: 5, realOrder, collected: {},
        });
        expect(out.orders![0]!.order).toEqual(realOrder);
        expect(out.orders![1]!.order.unitId).toBe('unit_2');
    });

    it('records a pick made after the plane in positional targets at its index', () => {
        const out = finalizePlaneSnapshot(makeSnapshot(), {
            unitId: 'unit_1', abilityId: 'double_punch', markAtTick: 5,
            realOrder: makeOrder({ targets: [PICK_A, PICK_B] }),
            collected: { first: PICK_A, second: PICK_B },
        });
        expect(castOf(out).targets).toEqual([PICK_A, PICK_B]);
    });

    it('does not overwrite an existing (downgraded) slot and adds no targetsByLabel', () => {
        const frozen: ResolvedTarget = { type: 'pixel', position: { x: 3, y: 4 } };
        const snap = makeSnapshot();
        castOf(snap).targets = [frozen];
        const out = finalizePlaneSnapshot(snap, {
            unitId: 'unit_1', abilityId: 'double_punch', markAtTick: 5,
            realOrder: makeOrder({ targets: [PICK_A, PICK_B] }),
            collected: { first: PICK_A, second: PICK_B },
        });
        expect(castOf(out).targets).toEqual([frozen, PICK_B]);
        expect('targetsByLabel' in castOf(out)).toBe(false);
    });

    it('leaves movement already on the cast unchanged', () => {
        const movement = { first: { movePath: [{ col: 1, row: 1 }] } };
        const out = finalizePlaneSnapshot(makeSnapshot({ movement }), {
            unitId: 'unit_1', abilityId: 'double_punch', markAtTick: 5, realOrder: makeOrder(),
            collected: {},
            movementByLabel: { first: { movePath: [{ col: 1, row: 1 }] } },
        });
        expect(castOf(out).movementByLabel).toEqual(movement);
    });

    it('writes movement collected after the plane', () => {
        const out = finalizePlaneSnapshot(makeSnapshot(), {
            unitId: 'unit_1', abilityId: 'double_punch', markAtTick: 5, realOrder: makeOrder(),
            collected: {},
            movementByLabel: { second: { movePath: [{ col: 2, row: 3 }] } },
        });
        expect(castOf(out).movementByLabel).toEqual({ second: { movePath: [{ col: 2, row: 3 }] } });
    });

    it('does not mutate the input snapshot', () => {
        const snap = makeSnapshot();
        const before = JSON.stringify(snap);
        const out = finalizePlaneSnapshot(snap, {
            unitId: 'unit_1', abilityId: 'double_punch', markAtTick: 5,
            realOrder: makeOrder({ endTurn: true, targets: [PICK_A, PICK_B] }), collected: { first: PICK_B },
            movementByLabel: { first: { movePath: [] } },
        });
        expect(JSON.stringify(snap)).toBe(before);
        expect(out).not.toBe(snap);
    });

    it('leaves a caster whose cast already ended alone', () => {
        const snap = makeSnapshot({ withCast: false });
        const out = finalizePlaneSnapshot(snap, {
            unitId: 'unit_1', abilityId: 'double_punch', markAtTick: 5, realOrder: makeOrder(),
            collected: { first: PICK_A },
        });
        expect(out.units).toEqual(snap.units);
    });
});
