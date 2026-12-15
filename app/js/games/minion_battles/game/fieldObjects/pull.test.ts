import { describe, expect, it } from 'vitest';
import type { Unit } from '../units/Unit';
import { FieldObjectManager, type DroppedWeapon, type FieldObjectHost } from './FieldObjectManager';
import { pullDroppedWeapons, selectPulledWeapons, walkingHeading, type DroppedWeaponPullSpec } from './pull';
import type { TerrainManager } from '../../terrain/TerrainManager';

const OWNER = 'owner';

function token(id: string, x: number, y: number, ownerUnitId = OWNER): DroppedWeapon {
    return { id, x, y, kind: 'test', ownerUnitId, teamId: 'player', abilityId: 'test', spawnedAtGameTime: 0, facing: 0 };
}

function host(manager: FieldObjectManager, opts: { roll?: number; terrain?: Pick<TerrainManager, 'isPassable'> } = {}) {
    const h: FieldObjectHost & { state: { fieldObjects: FieldObjectManager } } = {
        gameTime: 3,
        units: [],
        addEffect: () => {},
        addProjectile: () => {},
        generateRandomInteger: (min) => opts.roll ?? min,
        terrainManager: (opts.terrain ?? null) as TerrainManager | null,
        state: { fieldObjects: manager },
    };
    return h;
}

/** A unit at (x, y). With a heading it is walking that way; without one it stands still. */
function unitAt(x: number, y: number, heading: { x: number; y: number } | null, radius = 0): Unit {
    return { id: OWNER, x, y, radius, lastMoveHeading: heading, movement: heading ? { path: [] } : null } as unknown as Unit;
}

const SPEC: DroppedWeaponPullSpec = { aimAhead: 100, aimScatter: 0, maxDistance: 100, nearest: 5 };

describe('pullDroppedWeapons', () => {
    it('picks the nearest N of the owner\'s tokens, then the farthest M of those', () => {
        const weapons = [
            token('d40', -40, 0),
            token('d60', -60, 0),
            token('d80', -80, 0),
            token('d100', -100, 0),
            token('d120', -120, 0),
            token('d300', -300, 0),
            token('other', -10, 0, 'someone else'),
        ];
        const ids = (picked: DroppedWeapon[]) => picked.map((weapon) => weapon.id);
        expect(ids(selectPulledWeapons(weapons, OWNER, 0, 0, { nearest: 5 }))).toEqual(['d40', 'd60', 'd80', 'd100', 'd120']);
        expect(ids(selectPulledWeapons(weapons, OWNER, 0, 0, { nearest: 5, farthest: 2 }))).toEqual(['d120', 'd100']);
        expect(ids(selectPulledWeapons(weapons.slice(0, 1), OWNER, 0, 0, { nearest: 5, farthest: 2 }))).toEqual(['d40']);
    });

    it('moves each token at most maxDistance toward the point ahead of the way the unit walks, and records the slide', () => {
        const manager = new FieldObjectManager();
        manager.droppedWeapons = [token('far', -200, 0), token('near', 130, 0)];
        const moved = pullDroppedWeapons(host(manager), unitAt(0, 0, { x: 1, y: 0 }), SPEC);
        expect(moved.map((weapon) => weapon.id).sort()).toEqual(['far', 'near']);
        const far = manager.droppedWeapons.find((weapon) => weapon.id === 'far')!;
        const near = manager.droppedWeapons.find((weapon) => weapon.id === 'near')!;
        // 300px from the aim point (100, 0): capped at 100.
        expect(far.x).toBeCloseTo(-100);
        expect(far.slide).toEqual({ fromX: -200, fromY: 0, startedAtGameTime: 3, duration: expect.any(Number) });
        // 30px from the aim point: lands on it.
        expect(near.x).toBeCloseTo(100);
        expect(near.y).toBeCloseTo(0);
    });

    it('scatters each aim within the error radius and stops short of impassable ground', () => {
        const manager = new FieldObjectManager();
        manager.droppedWeapons = [token('a', 100, 0)];
        // Max rolls: angle ~2π, full radius. Starting on the aim point, the token ends on the scatter circle.
        pullDroppedWeapons(host(manager, { roll: 10000 }), unitAt(0, 0, { x: 1, y: 0 }), { ...SPEC, aimScatter: 30 });
        const a = manager.droppedWeapons[0]!;
        expect(Math.hypot(a.x - 100, a.y)).toBeCloseTo(30, 0);

        const walled = new FieldObjectManager();
        walled.droppedWeapons = [token('b', -200, 0)];
        const terrain = { isPassable: (x: number) => x < -150 };
        pullDroppedWeapons(host(walled, { terrain }), unitAt(0, 0, { x: 1, y: 0 }), SPEC);
        const b = walled.droppedWeapons[0]!;
        expect(b.x).toBeLessThan(-150);
        expect(b.x).toBeGreaterThan(-200);
    });

    it('pulls onto the ring around a unit that stands still, even if it walked before', () => {
        expect(walkingHeading(unitAt(0, 0, null))).toBeNull();
        const standing = { ...unitAt(0, 0, null), lastMoveHeading: { x: 1, y: 0 } } as Unit;
        const manager = new FieldObjectManager();
        manager.droppedWeapons = [token('north', 0, -300), token('close', 0, 40)];
        pullDroppedWeapons(host(manager), standing, SPEC);
        const [north, close] = manager.droppedWeapons;
        // 200px outside the ring: 100px straight in.
        expect(north!.x).toBeCloseTo(0);
        expect(north!.y).toBeCloseTo(-200);
        // Inside the ring: pushed out onto it.
        expect(close!.y).toBeCloseTo(100);
    });

    it('draws tokens into the standing band, measured from the unit\'s edge, and leaves ones already in it', () => {
        const manager = new FieldObjectManager();
        manager.droppedWeapons = [token('far', 0, -200), token('inside', 0, 5), token('in band', 35, 0)];
        const band = { ...SPEC, maxDistance: 500, aimScatter: 30, standingBand: { min: 10, max: 30 } };
        const moved = pullDroppedWeapons(host(manager, { roll: 10000 }), unitAt(0, 0, null, 15), band);
        expect(moved.map((weapon) => weapon.id).sort()).toEqual(['far', 'inside']);
        const [far, inside, inBand] = manager.droppedWeapons;
        // Scatter does not apply to the band: exact edges at radius + max and radius + min.
        expect(far!.x).toBeCloseTo(0);
        expect(far!.y).toBeCloseTo(-45);
        expect(inside!.y).toBeCloseTo(25);
        expect(inBand!.x).toBe(35);
    });

    it('aims a walking unit past its edge', () => {
        const manager = new FieldObjectManager();
        manager.droppedWeapons = [token('a', -40, 0)];
        pullDroppedWeapons(host(manager), unitAt(0, 0, { x: 1, y: 0 }, 15), { ...SPEC, aimAhead: 20 });
        expect(manager.droppedWeapons[0]!.x).toBeCloseTo(35);
    });

    it('aims at the caller\'s point when one is given', () => {
        const manager = new FieldObjectManager();
        manager.droppedWeapons = [token('a', 0, 0)];
        pullDroppedWeapons(host(manager), unitAt(500, 500, { x: 1, y: 0 }), SPEC, { x: 0, y: 60 });
        expect(manager.droppedWeapons[0]!.y).toBeCloseTo(60);
        expect(manager.droppedWeapons[0]!.x).toBeCloseTo(0);
    });

    it('keeps the slide through save and load', () => {
        const manager = new FieldObjectManager();
        manager.droppedWeapons = [token('a', -200, 0)];
        pullDroppedWeapons(host(manager), unitAt(0, 0, { x: 1, y: 0 }), SPEC);
        const restored = new FieldObjectManager();
        restored.restoreFromJSON(manager.toJSON());
        expect(restored.droppedWeapons[0]).toEqual(manager.droppedWeapons[0]);
        expect(restored.droppedWeapons[0]!.slide).not.toBe(manager.droppedWeapons[0]!.slide);
    });
});
