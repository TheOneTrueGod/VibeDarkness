import './AbilityRegistry';
import { describe, expect, it } from 'vitest';
import {
    ACTIVE_FRAME_LOCK_LONG_CASTER_SECONDS,
    auditActiveFrameLockAbility,
    buildActiveFrameLockAudit,
} from './activeFrameLockAudit';
import { ROCK_SPIKE_AIM_END, ROCK_SPIKE_SLIDE_END_TIME } from '../card_defs/05_earth_core/earthCoreConstants';

describe('buildActiveFrameLockAudit', () => {
    it('has one row per ability id', () => {
        const rows = buildActiveFrameLockAudit();
        expect(rows.length).toBeGreaterThan(0);
        const ids = rows.map((r) => r.abilityId);
        expect(new Set(ids).size).toBe(ids.length);
    });

    it('Rock Spike (0537) row matches its lock window', () => {
        const row = buildActiveFrameLockAudit().find((r) => r.abilityId === '0537');
        expect(row).toBeDefined();
        expect(row!.openAt).toBe(ROCK_SPIKE_AIM_END);
        expect(row!.casterUntil).toBe(ROCK_SPIKE_SLIDE_END_TIME);
        expect(row!.casterSeconds).toBeCloseTo(ROCK_SPIKE_SLIDE_END_TIME - ROCK_SPIKE_AIM_END, 9);
        expect(row!.waitForChildren).toBe(true);
        expect(row!.source).toBe('default');
        expect(row!.flag).toBe(row!.casterSeconds > ACTIVE_FRAME_LOCK_LONG_CASTER_SECONDS ? 'long' : null);
    });

    it('flags rows consistently with their numbers', () => {
        for (const row of buildActiveFrameLockAudit()) {
            if (row.openAt === null) {
                expect(row.flag).toBe('none');
                expect(row.casterSeconds).toBe(0);
            } else {
                expect(row.flag).toBe(row.casterSeconds > ACTIVE_FRAME_LOCK_LONG_CASTER_SECONDS ? 'long' : null);
            }
        }
    });

    it('returns null for an unknown ability', () => {
        expect(auditActiveFrameLockAbility('no_such_ability')).toBeNull();
    });
});
