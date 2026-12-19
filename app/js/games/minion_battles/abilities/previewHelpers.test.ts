import { describe, expect, it, vi } from 'vitest';
import {
    resolveTerrainAwareMovementDisplacement,
    createPetSourcedMovementPreview,
    drawTerrainAwareMovementLine,
    chargeTimingRectProgress,
    drawChargeCapsuleTimingTelegraph,
} from './previewHelpers';
import type { IAbilityPreviewGraphics } from './Ability';
import type { Unit } from '../game/units/Unit';

describe('resolveTerrainAwareMovementDisplacement', () => {
    it('moves up to maxDistance on open terrain', () => {
        const result = resolveTerrainAwareMovementDisplacement(0, 0, 200, 0, 120);
        expect(result.distance).toBe(120);
        expect(result.dx).toBe(120);
        expect(result.dy).toBe(0);
    });

    it('stops at impassable terrain before maxDistance', () => {
        const terrainManager = {
            isPassable: (x: number, _y: number) => x < 80,
        };
        const gameState = { terrainManager };
        const result = resolveTerrainAwareMovementDisplacement(0, 0, 200, 0, 120, gameState, 4);
        // Last safe step at x=76 (d=76, next probe at 80 is blocked).
        expect(result.distance).toBeLessThan(120);
        expect(result.distance).toBeGreaterThanOrEqual(72);
        expect(result.dx).toBe(result.distance);
    });

    it('matches straight-line clamp when no terrain manager is present', () => {
        const toward = { x: 50, y: 50 };
        const dist = Math.hypot(toward.x, toward.y);
        const max = 30;
        const result = resolveTerrainAwareMovementDisplacement(0, 0, toward.x, toward.y, max);
        expect(result.distance).toBe(max);
        expect(result.dx / result.distance).toBeCloseTo(toward.x / dist, 5);
        expect(result.dy / result.distance).toBeCloseTo(toward.y / dist, 5);
    });
});

describe('createPetSourcedMovementPreview', () => {
    it('draws from the nearest pet, not the caster', () => {
        const strokes: unknown[] = [];
        const gr = {
            clear: vi.fn(),
            moveTo: vi.fn(),
            lineTo: vi.fn(),
            circle: vi.fn(),
            stroke: vi.fn((style: unknown) => { strokes.push(style); }),
        } as unknown as IAbilityPreviewGraphics;

        const caster = { id: 'player1', x: 0, y: 0, teamId: 'player', ownerId: 'p1' } as Unit;
        const nearPet = {
            id: 'dog1',
            x: 10,
            y: 0,
            teamId: 'player',
            ownerId: 'p1',
            components: new Map([['pet', { state: { ownerUnitId: 'player1', unitIds: [], defId: undefined }, options: undefined }]]),
            radius: 12,
            isAlive: () => true,
        } as unknown as Unit;
        const farPet = {
            id: 'dog2',
            x: 10,
            y: 200,
            teamId: 'player',
            ownerId: 'p1',
            components: new Map([['pet', { state: { ownerUnitId: 'player1', unitIds: [], defId: undefined }, options: undefined }]]),
            radius: 12,
            isAlive: () => true,
        } as unknown as Unit;

        const preview = createPetSourcedMovementPreview(
            { abilitySource: { type: 'pet', selector: 'nearest' } },
            { maxDistance: 120, collisionStep: 4 },
        );
        preview(gr, caster, [], { x: 200, y: 0 }, [nearPet, farPet]);

        expect(gr.moveTo).toHaveBeenCalledWith(10, 0);
        expect(gr.lineTo).toHaveBeenCalledWith(130, 0);
    });

    it('draws fizzle when no living pets', () => {
        const gr = {
            clear: vi.fn(),
            moveTo: vi.fn(),
            lineTo: vi.fn(),
            circle: vi.fn(),
            stroke: vi.fn(),
        } as unknown as IAbilityPreviewGraphics;

        const caster = { x: 5, y: 5, teamId: 'player', ownerId: 'p1' } as Unit;
        const preview = createPetSourcedMovementPreview(
            { abilitySource: { type: 'pet', selector: 'nearest' } },
            { maxDistance: 120 },
        );
        preview(gr, caster, [], { x: 50, y: 50 }, []);

        expect(gr.moveTo).toHaveBeenCalledWith(-3, -3);
        expect(gr.lineTo).toHaveBeenCalledWith(13, 13);
    });
});

describe('drawTerrainAwareMovementLine', () => {
    it('returns endpoint coordinates', () => {
        const gr = {
            moveTo: vi.fn(),
            lineTo: vi.fn(),
            stroke: vi.fn(),
            circle: vi.fn(),
        } as unknown as IAbilityPreviewGraphics;

        const result = drawTerrainAwareMovementLine(gr, 0, 0, 100, 0, 40);
        expect(result.endX).toBe(40);
        expect(result.endY).toBe(0);
        expect(result.distance).toBe(40);
    });
});

describe('chargeTimingRectProgress', () => {
    it('without a tracking window keeps full width and only lengthens', () => {
        expect(chargeTimingRectProgress(0, 2)).toEqual({ lengthT: 0, widthT: 1 });
        expect(chargeTimingRectProgress(1, 2)).toEqual({ lengthT: 0.5, widthT: 1 });
        expect(chargeTimingRectProgress(3, 2)).toEqual({ lengthT: 1, widthT: 1 });
    });

    it('two stages: widens and lengthens while tracking, then only lengthens', () => {
        // Windup 1.5 s, tracking for the first 0.75 s (Husk Grasp).
        expect(chargeTimingRectProgress(0, 1.5, 0.75)).toEqual({ lengthT: 0, widthT: 0 });
        const midTracking = chargeTimingRectProgress(0.375, 1.5, 0.75);
        expect(midTracking.widthT).toBeCloseTo(0.5);
        expect(midTracking.lengthT).toBeCloseTo(0.25);
        // Width is full exactly when tracking ends; the length carries on with no jump.
        const atLock = chargeTimingRectProgress(0.75, 1.5, 0.75);
        expect(atLock.widthT).toBe(1);
        expect(atLock.lengthT).toBeCloseTo(0.5);
        const midLock = chargeTimingRectProgress(1.125, 1.5, 0.75);
        expect(midLock.widthT).toBe(1);
        expect(midLock.lengthT).toBeCloseTo(0.75);
        expect(chargeTimingRectProgress(1.5, 1.5, 0.75)).toEqual({ lengthT: 1, widthT: 1 });
    });

    it('clamps negative elapsed to nothing', () => {
        expect(chargeTimingRectProgress(-1, 1.5, 0.75)).toEqual({ lengthT: 0, widthT: 0 });
    });
});

describe('drawChargeCapsuleTimingTelegraph inner timing rectangle', () => {
    /** Draw a horizontal 100 px x 20 px capsule and return the inner (timing) rectangle's first moveTo + lineTos. */
    function innerRect(elapsed: number, trackingEnd?: number): { x: number; y: number }[] {
        const points: { x: number; y: number }[][] = [];
        const gr = {
            moveTo: vi.fn((x: number, y: number) => { points.push([{ x, y }]); }),
            lineTo: vi.fn((x: number, y: number) => { points[points.length - 1]!.push({ x, y }); }),
            fill: vi.fn(),
            stroke: vi.fn(),
        } as unknown as IAbilityPreviewGraphics;
        drawChargeCapsuleTimingTelegraph(gr, 0, 0, 100, 0, 20, elapsed, 1.5, 0xff0000, { trackingEnd });
        // Paths: fill, outer stroke, inner timing ring.
        expect(points).toHaveLength(3);
        return points[2]!;
    }
    const halfWidth = (pts: { y: number }[]): number => Math.max(...pts.map((p) => Math.abs(p.y)));
    const length = (pts: { x: number }[]): number => Math.max(...pts.map((p) => p.x));

    it('is full width at every point without a tracking window', () => {
        expect(halfWidth(innerRect(0.3))).toBeCloseTo(10);
        expect(length(innerRect(0.3))).toBeCloseTo(20);
    });

    it('is narrower while tracking and full width once tracking ends', () => {
        const tracking = innerRect(0.375, 0.75);
        expect(halfWidth(tracking)).toBeCloseTo(5);
        expect(length(tracking)).toBeCloseTo(25);
        const locked = innerRect(1.125, 0.75);
        expect(halfWidth(locked)).toBeCloseTo(10);
        expect(length(locked)).toBeCloseTo(75);
    });
});
