import { describe, expect, it } from 'vitest';
import { TruncatedConeHitboxSpec } from '../hitboxes/TruncatedConeHitbox';
import { circleOverlapsCone, pointInCone } from '../abilities/coneGeometry';
import type { Unit } from '../game/units/Unit';

function makeUnit(id: string, x: number, y: number, teamId: string): Unit {
    return {
        id,
        x,
        y,
        teamId,
        isAlive: () => true,
        isUntargetable: () => false,
        isInvincible: () => false,
    } as Unit;
}

describe('TruncatedConeHitboxSpec', () => {
    const outerR = 100;
    const halfArc = Math.PI / 4;
    const originX = 40;
    const hitbox = new TruncatedConeHitboxSpec(
        outerR,
        halfArc,
        () => 0,
        3,
        () => ({ x: originX, y: 0 }),
    );
    const caster = makeUnit('player', 0, 0, 'player');

    it('uses resolveOrigin as the cone apex', () => {
        const geom = hitbox.getGeometry(caster, 200, 0);
        expect(geom.originX).toBe(originX);
        expect(geom.originY).toBe(0);
        expect(geom.maxR).toBe(outerR);
        expect(geom.minR).toBe(0);
    });

    it('includes units in the forward wedge from the origin', () => {
        const units = [makeUnit('mid', 90, 0, 'enemy')];
        const hits = hitbox.resolveHits({ units } as never, caster as Unit, 200, 0);
        expect(hits.map((u) => u.id)).toEqual(['mid']);
    });

    it('uses resolveMaxR when provided', () => {
        const scaledOuter = outerR * 2;
        const scaled = new TruncatedConeHitboxSpec(
            outerR,
            halfArc,
            () => 0,
            3,
            () => ({ x: originX, y: 0 }),
            undefined,
            () => scaledOuter,
        );
        const geom = scaled.getGeometry(caster, 200, 0);
        expect(geom.maxR).toBe(scaledOuter);
    });

    it('excludes units outside the arc', () => {
        const units = [makeUnit('side', 90, 90, 'enemy')];
        const hits = hitbox.resolveHits({ units } as never, caster as Unit, 200, 0);
        expect(hits).toHaveLength(0);
        const geom = hitbox.getGeometry(caster, 200, 0);
        expect(pointInCone(
            geom.originX,
            geom.originY,
            90,
            90,
            geom.dirX,
            geom.dirY,
            geom.minR,
            geom.maxR,
            geom.halfArcRad,
        )).toBe(false);
    });
});

const CASTER = { id: 'caster', x: 0, y: 0, radius: 10, teamId: 'player', isAlive: () => true } as unknown as Unit;

function bodyUnit(id: string, x: number, y: number, radius = 10): Unit {
    return { id, x, y, radius, teamId: 'enemy', isAlive: () => true, isUntargetable: () => false, isInvincible: () => false } as unknown as Unit;
}

/** A 90 degree cone (45 either side) aimed east, reaching 60 px from the caster's centre. */
const CONE = new TruncatedConeHitboxSpec(60, Math.PI / 4, () => 0, 8);

function hitIdsAgainst(units: Unit[]): string[] {
    return CONE.resolveTargets(CASTER, { x: 100, y: 0 }, units).map((u) => u.id).sort();
}

describe('TruncatedConeHitboxSpec hits any unit whose body overlaps the cone', () => {
    it('hits a unit whose centre is past the far arc but whose body reaches into it', () => {
        expect(hitIdsAgainst([bodyUnit('far_edge', 66, 0)])).toEqual(['far_edge']);
        expect(hitIdsAgainst([bodyUnit('too_far', 75, 0)])).toEqual([]);
    });

    it('hits a unit whose centre is outside the side edge but whose body crosses it', () => {
        // 50 degrees off the aim at 40 px: the centre is outside the 45 degree edge, its body is not.
        const a = (50 * Math.PI) / 180;
        expect(hitIdsAgainst([bodyUnit('side_edge', Math.cos(a) * 40, Math.sin(a) * 40)])).toEqual(['side_edge']);
        // Far off to the side: no overlap.
        const b = (80 * Math.PI) / 180;
        expect(hitIdsAgainst([bodyUnit('beside', Math.cos(b) * 40, Math.sin(b) * 40)])).toEqual([]);
    });

    it('does not hit a unit behind the caster', () => {
        expect(hitIdsAgainst([bodyUnit('behind', -30, 0)])).toEqual([]);
    });
});

describe('circleOverlapsCone', () => {
    it('is exact near the side edge: a body just touching the edge line counts, one just clear does not', () => {
        // Edge at +45 degrees; a point 30 px along it, pushed out perpendicular by d.
        const along = 30;
        const ex = Math.cos(Math.PI / 4) * along;
        const ey = Math.sin(Math.PI / 4) * along;
        const nx = -Math.sin(Math.PI / 4);
        const ny = Math.cos(Math.PI / 4);
        const at = (d: number) => [ex + nx * d, ey + ny * d] as const;
        const [inX, inY] = at(9.5);
        const [outX, outY] = at(10.5);
        expect(circleOverlapsCone(0, 0, inX, inY, 10, 1, 0, 0, 60, Math.PI / 4)).toBe(true);
        expect(circleOverlapsCone(0, 0, outX, outY, 10, 1, 0, 0, 60, Math.PI / 4)).toBe(false);
    });
});
