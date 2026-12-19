/**
 * ChargeAttack windup telegraph growth (`telegraphGrowth`): the default `'length'` timing rectangle is full width from
 * the start, while `'trackThenLength'` widens it during the tracking window and then only lengthens it. Also pins that
 * the tracking enemy charges (Husk Grasp, Snap Bite) opt in.
 */
import { describe, it, expect, vi } from 'vitest';
import '../../game/GameEngine';
import type { IAbilityPreviewGraphics } from '../Ability';
import type { ActiveAbility } from '../../game/types';
import type { Unit } from '../../game/units/Unit';
import { trackingWindowEnd } from '../abilityTimings';
import { chargeCapsuleTelegraphWidth } from '../previewHelpers';
import { ChargeAttack, type ChargeAttackConfig, type ChargeNote } from './ChargeAttack';
import { HuskGraspAbility } from '../../card_defs/11_enemy_husk/1101_HuskGrasp/1101Ability';
import { SnapBiteAbility_1610 } from '../../card_defs/16_enemy_garden_heart/1610_SnapBite/1610Ability';

const BASE: ChargeAttackConfig = {
    id: 'test_charge_telegraph',
    name: 'Test Charge',
    image: '',
    damage: 1,
    windupTime: 2,
    lungeDuration: 0.5,
    cooldownDuration: 1,
    baseMaxRange: 100,
    aiMaxRange: 100,
    capsuleRadiusMultiplier: 1,
    trackingFraction: 0.5,
    preview: { color: 0xff0000, width: 0 },
    effectType: 'bite',
    effectDuration: 0.2,
    tooltipText: 'Test',
};

const CASTER_RADIUS = 10;

/**
 * Render the active preview at `elapsed` cast seconds for a caster at the origin charging along +x, and return the
 * inner timing rectangle's half-width across the charge (the third path drawn: fill, outer border, timing ring).
 */
function innerHalfWidthAt(ability: ChargeAttack, elapsed: number): number {
    const paths: { x: number; y: number }[][] = [];
    const gr = {
        moveTo: vi.fn((x: number, y: number) => { paths.push([{ x, y }]); }),
        lineTo: vi.fn((x: number, y: number) => { paths[paths.length - 1]!.push({ x, y }); }),
        fill: vi.fn(),
        stroke: vi.fn(),
    } as unknown as IAbilityPreviewGraphics;
    const caster = { x: 0, y: 0, radius: CASTER_RADIUS, abilityNote: null } as unknown as Unit;
    const note: ChargeNote = {
        targetId: '',
        targetX: 100,
        targetY: 0,
        lungeStartX: 0,
        lungeStartY: 0,
        chargeDirX: 1,
        chargeDirY: 0,
        hitTargetIds: [],
    };
    const active = { startTime: 0, castPayload: note } as unknown as ActiveAbility;
    ability.renderActivePreview(gr, caster, active, elapsed);
    expect(paths).toHaveLength(3);
    return Math.max(...paths[2]!.map((p) => Math.abs(p.y)));
}

describe('ChargeAttack telegraphGrowth', () => {
    it("'length' (default) draws the timing rectangle full width while tracking", () => {
        const ability = new ChargeAttack(BASE);
        const fullHalf = chargeCapsuleTelegraphWidth(CASTER_RADIUS) / 2;
        expect(innerHalfWidthAt(ability, 0.5)).toBeCloseTo(fullHalf);
    });

    it("'trackThenLength' widens the timing rectangle over the tracking window, then holds full width", () => {
        const ability = new ChargeAttack({ ...BASE, telegraphGrowth: 'trackThenLength' });
        const fullHalf = chargeCapsuleTelegraphWidth(CASTER_RADIUS) / 2;
        // Tracking window: [0, 1). Halfway through it, half width.
        expect(innerHalfWidthAt(ability, 0.5)).toBeCloseTo(fullHalf * 0.5);
        expect(innerHalfWidthAt(ability, 1)).toBeCloseTo(fullHalf);
        expect(innerHalfWidthAt(ability, 1.5)).toBeCloseTo(fullHalf);
    });

    it('tracking enemy charges opt in: narrower mid-tracking than once the aim locks', () => {
        for (const ability of [HuskGraspAbility, SnapBiteAbility_1610]) {
            const trackEnd = trackingWindowEnd(ability.abilityTimings);
            expect(trackEnd).toBeGreaterThan(0);
            const tracking = innerHalfWidthAt(ability, trackEnd / 2);
            const locked = innerHalfWidthAt(ability, (trackEnd + ability.prefireTime) / 2);
            expect(tracking).toBeCloseTo(locked / 2);
        }
    });
});
