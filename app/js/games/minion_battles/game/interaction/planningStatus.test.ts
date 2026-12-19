import { describe, it, expect } from 'vitest';
import {
    buildOutboundPlanningStatus,
    hasPlanningStatusChanged,
    parsePlanningStatusPayload,
    type OutboundPlanningStatusInputs,
} from './planningStatus';

const ME = 'me';
const ALLY = 'ally';
const MY_UNIT = 'u-me';
const MY_SECOND_UNIT = 'u-me-2';
const ABILITY_ID = 'swing';

function inputs(overrides: Partial<OutboundPlanningStatusInputs> = {}): OutboundPlanningStatusInputs {
    return {
        waiters: [
            { unitId: MY_UNIT, ownerId: ME },
            { unitId: 'u-ally', ownerId: ALLY },
        ],
        playerId: ME,
        activeLocalWaiterUnitId: MY_UNIT,
        itsActive: false,
        itsUnitId: null,
        itsAbilityId: null,
        commitInFlight: false,
        selectedAbilityId: null,
        ...overrides,
    };
}

describe('buildOutboundPlanningStatus', () => {
    it('is null when no unit of mine is waiting', () => {
        expect(buildOutboundPlanningStatus(inputs({ waiters: [{ unitId: 'u-ally', ownerId: ALLY }] }))).toBeNull();
        expect(buildOutboundPlanningStatus(inputs({ waiters: null }))).toBeNull();
    });

    it('choosing, with the picked ability when there is one', () => {
        expect(buildOutboundPlanningStatus(inputs())).toEqual({ unitId: MY_UNIT, abilityId: null, phase: 'choosing' });
        expect(buildOutboundPlanningStatus(inputs({ selectedAbilityId: ABILITY_ID }))?.abilityId).toBe(ABILITY_ID);
    });

    it('previewing while an ITS preview runs', () => {
        expect(
            buildOutboundPlanningStatus(inputs({ itsActive: true, itsUnitId: MY_UNIT, itsAbilityId: ABILITY_ID })),
        ).toEqual({ unitId: MY_UNIT, abilityId: ABILITY_ID, phase: 'previewing' });
    });

    it('locked in the moment a commit is in flight, before the row lands', () => {
        const status = buildOutboundPlanningStatus(
            inputs({ itsActive: true, itsUnitId: MY_UNIT, itsAbilityId: ABILITY_ID, commitInFlight: true }),
        );
        expect(status?.phase).toBe('locked_in');
    });

    it('locked in once every local waiter has its row', () => {
        const status = buildOutboundPlanningStatus(
            inputs({
                waiters: [
                    { unitId: MY_UNIT, ownerId: ME },
                    { unitId: MY_SECOND_UNIT, ownerId: ME },
                ],
                activeLocalWaiterUnitId: null,
            }),
        );
        expect(status?.phase).toBe('locked_in');
    });
});

describe('hasPlanningStatusChanged', () => {
    const status = { unitId: MY_UNIT, abilityId: null, phase: 'choosing' as const };
    it('sends the first status and any change, not repeats', () => {
        expect(hasPlanningStatusChanged(null, { status, atTick: 10 })).toBe(true);
        expect(hasPlanningStatusChanged({ status, atTick: 10 }, { status: { ...status }, atTick: 10 })).toBe(false);
        expect(hasPlanningStatusChanged({ status, atTick: 10 }, { status, atTick: 20 })).toBe(true);
        expect(hasPlanningStatusChanged({ status, atTick: 10 }, { status: { ...status, phase: 'locked_in' }, atTick: 10 })).toBe(true);
        expect(hasPlanningStatusChanged({ status, atTick: 10 }, { status: null, atTick: null })).toBe(true);
        expect(hasPlanningStatusChanged({ status: null, atTick: null }, { status: null, atTick: null })).toBe(false);
    });
});

describe('parsePlanningStatusPayload', () => {
    it('reads a valid payload and rejects malformed ones', () => {
        expect(parsePlanningStatusPayload({ unitId: MY_UNIT, abilityId: ABILITY_ID, phase: 'previewing' })).toEqual({
            unitId: MY_UNIT,
            abilityId: ABILITY_ID,
            phase: 'previewing',
        });
        expect(parsePlanningStatusPayload(null)).toBeNull();
        expect(parsePlanningStatusPayload({ unitId: MY_UNIT, phase: 'dancing' })).toBeNull();
        expect(parsePlanningStatusPayload({ phase: 'choosing' })).toBeNull();
    });
});
