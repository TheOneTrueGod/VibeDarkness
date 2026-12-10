/**
 * Generic projectile flight shaping: radius over flight (`projectileRadiusCurve.ts`) and the gravity
 * well (`projectileGravityWell.ts`), driven through `Projectile.advance` with a stub engine.
 */
import { describe, expect, it } from 'vitest';
import { Projectile } from './Projectile';
import { Unit } from '../units/Unit';
import { EventBus } from '../EventBus';
import { FIXED_DT } from '../gameConstants';
import type { EngineContext } from '../EngineContext';
import { decayingNudgeDistances, isInGravityWellReach, type ProjectileGravityWell } from './projectileGravityWell';
import { projectileFlightProgress, radiusAtFlightProgress } from './projectileRadiusCurve';

function makeUnit(id: string, x: number, y: number, teamId: 'enemy' | 'player' = 'enemy'): Unit {
    return new Unit({
        id,
        x,
        y,
        hp: 100,
        maxHp: 100,
        speed: 100,
        teamId,
        ownerId: teamId === 'enemy' ? 'ai' : 'p1',
        characterId: 'dark_wolf',
        name: id,
    });
}

function makeCtx(units: Unit[]): EngineContext {
    return {
        units,
        eventBus: new EventBus(),
        gameTime: 0,
        roundNumber: 1,
        terrainManager: null,
        getUnit: (id: string) => units.find((u) => u.id === id),
    } as unknown as EngineContext;
}

const WELL: ProjectileGravityWell = {
    reachBeyondRadius: 40,
    pulseIntervalSec: 0.25,
    nudgeDistances: [12, 8, 5, 3],
    nudgeDurationSec: 0.1,
};

function makeWellProjectile(overrides: Partial<ConstructorParameters<typeof Projectile>[0]> = {}): Projectile {
    const proj = new Projectile({
        id: 'well',
        x: 0,
        y: 0,
        velocityX: 0,
        velocityY: 0,
        damage: 5,
        sourceTeamId: 'player',
        sourceUnitId: 'caster',
        sourceAbilityId: 'well_test',
        maxDistance: 1000,
        gravityWell: WELL,
        ...overrides,
    });
    proj.radius = 20;
    return proj;
}

/** Steps `seconds` and returns the length of every nudge `unit` received, clearing each as it lands. */
function stepAndCollectNudges(proj: Projectile, ctx: EngineContext, unit: Unit, seconds: number): number[] {
    const out: number[] = [];
    const ticks = Math.round(seconds / FIXED_DT);
    for (let i = 0; i < ticks; i++) {
        ctx.gameTime += FIXED_DT;
        proj.advance(FIXED_DT, ctx);
        if (unit.nudge) {
            out.push(Math.hypot(unit.nudge.nudgeVector.x, unit.nudge.nudgeVector.y));
            unit.nudge = null;
        }
    }
    return out;
}

describe('projectile radius over flight', () => {
    it('interpolates linearly from start to end radius over travel progress', () => {
        const curve = { startRadius: 40, endRadius: 20 };
        expect(radiusAtFlightProgress(curve, 0)).toBe(40);
        expect(radiusAtFlightProgress(curve, 0.5)).toBe(30);
        expect(radiusAtFlightProgress(curve, 1)).toBe(20);
        expect(radiusAtFlightProgress(curve, 2)).toBe(20);
        expect(projectileFlightProgress({ distanceTraveled: 25, maxDistance: 100 })).toBe(0.25);
    });

    it('shrinks the hit radius as the projectile flies and survives a checkpoint', () => {
        const proj = new Projectile({
            x: 0,
            y: 0,
            velocityX: 100,
            velocityY: 0,
            damage: 0,
            sourceTeamId: 'player',
            sourceUnitId: 'caster',
            sourceAbilityId: 'curve_test',
            maxDistance: 100,
            radiusOverFlight: { startRadius: 40, endRadius: 20 },
        });
        expect(proj.radius).toBe(40);
        const ctx = makeCtx([]);
        for (let i = 0; i < Math.round(0.5 / FIXED_DT); i++) proj.advance(FIXED_DT, ctx);
        expect(proj.radius).toBeCloseTo(30, 1);

        const restored = Projectile.fromJSON(proj.toJSON());
        expect(restored.radiusOverFlight).toEqual({ startRadius: 40, endRadius: 20 });
        expect(restored.radius).toBeCloseTo(proj.radius, 6);

        for (let i = 0; i < Math.round(0.6 / FIXED_DT) && restored.active; i++) restored.advance(FIXED_DT, ctx);
        expect(restored.radius).toBeCloseTo(20, 6);
    });

    it('leaves projectiles without a curve at their own radius', () => {
        const proj = makeWellProjectile({ velocityX: 100, gravityWell: undefined });
        proj.advance(FIXED_DT, makeCtx([]));
        expect(proj.radius).toBe(20);
        expect(proj.toJSON().radiusOverFlight).toBeUndefined();
    });
});

describe('projectile gravity well', () => {
    it('builds decaying nudge lists', () => {
        expect(decayingNudgeDistances(16, 3, 0.5)).toEqual([16, 8, 4]);
    });

    it('measures reach edge to edge', () => {
        const proj = { x: 0, y: 0, radius: 20 };
        expect(isInGravityWellReach(proj, WELL, { x: 70, y: 0, radius: 10 })).toBe(true);
        expect(isInGravityWellReach(proj, WELL, { x: 71, y: 0, radius: 10 })).toBe(false);
    });

    it('nudges a unit toward the centre once per pulse, weaker each time, at most once per listed distance', () => {
        // Edge to edge 20 px: in reach, not touching (so no damage hit).
        const enemy = makeUnit('enemy', 20 + enemyRadius() + 20, 0);
        const ctx = makeCtx([enemy]);
        const proj = makeWellProjectile();

        const nudges = stepAndCollectNudges(proj, ctx, enemy, 2);
        expect(nudges).toEqual(WELL.nudgeDistances);
        expect(proj.gravityWell?.nudgeCounts.enemy).toBe(WELL.nudgeDistances.length);
        expect(proj.gravityWell?.lastNudgeAt).not.toBeNull();
    });

    it('with releaseOnHit, never nudges a unit the projectile has hit', () => {
        const enemy = makeUnit('enemy', 20 + enemyRadius() + 20, 0);
        const ctx = makeCtx([enemy]);
        const proj = makeWellProjectile({ gravityWell: { ...WELL, releaseOnHit: true } });
        proj.hitUnitIds.add(enemy.id);
        expect(stepAndCollectNudges(proj, ctx, enemy, 2)).toEqual([]);
        expect(proj.gravityWell?.nudgeCounts.enemy).toBeUndefined();
    });

    it('keeps releaseOnHit across a checkpoint', () => {
        const proj = makeWellProjectile({ gravityWell: { ...WELL, releaseOnHit: true } });
        const restored = Projectile.fromJSON(JSON.parse(JSON.stringify(proj.toJSON())));
        expect(restored.gravityWell?.releaseOnHit).toBe(true);
    });

    it('deals pulseDamage on each pulse that reaches a unit, up to one per listed distance', () => {
        const enemy = makeUnit('enemy', 20 + enemyRadius() + 20, 0);
        const hp0 = enemy.hp;
        const ctx = makeCtx([enemy]);
        const proj = makeWellProjectile({ gravityWell: { ...WELL, pulseDamage: 1 } });
        expect(stepAndCollectNudges(proj, ctx, enemy, 2)).toEqual([12, 8, 5, 3]);
        expect(hp0 - enemy.hp).toBe(WELL.nudgeDistances.length);
        expect(proj.gravityWell?.nudgeCounts.enemy).toBe(WELL.nudgeDistances.length);
    });

    it('with releaseOnHit and pulseDamage, still damages a hit unit on its remaining pulses without pulling it', () => {
        const enemy = makeUnit('enemy', 20 + enemyRadius() + 20, 0);
        const hp0 = enemy.hp;
        const ctx = makeCtx([enemy]);
        // Pierces, so the manual hit below does not end its flight.
        const proj = makeWellProjectile({ gravityWell: { ...WELL, pulseDamage: 1, releaseOnHit: true }, hitPolicy: { damagingHits: 5, overflow: 'stop' } });
        expect(stepAndCollectNudges(proj, ctx, enemy, 0.3)).toEqual([12, 8]);
        proj.hitUnitIds.add(enemy.id);
        expect(stepAndCollectNudges(proj, ctx, enemy, 2)).toEqual([]);
        expect(hp0 - enemy.hp).toBe(WELL.nudgeDistances.length);
        expect(proj.gravityWell?.nudgeCounts.enemy).toBe(WELL.nudgeDistances.length);
    });

    it('keeps pulseDamage across a checkpoint', () => {
        const proj = makeWellProjectile({ gravityWell: { ...WELL, pulseDamage: 1 } });
        const restored = Projectile.fromJSON(JSON.parse(JSON.stringify(proj.toJSON())));
        expect(restored.gravityWell?.pulseDamage).toBe(1);
    });

    it('with maxTargetsPerPulse, each pulse reaches only the nearest units', () => {
        const near = makeUnit('near', 0, 20 + enemyRadius() + 5);
        const mid = makeUnit('mid', 20 + enemyRadius() + 15, 0);
        const far = makeUnit('far', -(20 + enemyRadius() + 30), 0);
        const ctx = makeCtx([far, mid, near]);
        const proj = makeWellProjectile({ gravityWell: { ...WELL, maxTargetsPerPulse: 2 } });
        proj.advance(FIXED_DT, ctx);
        expect(proj.gravityWell?.nudgeCounts).toEqual({ near: 1, mid: 1 });
        expect(far.nudge).toBeNull();
    });

    it('keeps maxTargetsPerPulse across a checkpoint', () => {
        const proj = makeWellProjectile({ gravityWell: { ...WELL, maxTargetsPerPulse: 5 } });
        const restored = Projectile.fromJSON(JSON.parse(JSON.stringify(proj.toJSON())));
        expect(restored.gravityWell?.maxTargetsPerPulse).toBe(5);
    });

    it('pulls toward the centre', () => {
        const enemy = makeUnit('enemy', 0, 20 + enemyRadius() + 20);
        const ctx = makeCtx([enemy]);
        const proj = makeWellProjectile();
        proj.advance(FIXED_DT, ctx);
        expect(enemy.nudge?.nudgeVector.x).toBeCloseTo(0, 6);
        expect(enemy.nudge?.nudgeVector.y).toBeCloseTo(-WELL.nudgeDistances[0]!, 6);
    });

    it('ignores units out of reach and units it may not hit', () => {
        const far = makeUnit('far', 200, 0);
        const ally = makeUnit('ally', 50, 0, 'player');
        const ctx = makeCtx([far, ally]);
        const proj = makeWellProjectile();
        for (let i = 0; i < 60; i++) proj.advance(FIXED_DT, ctx);
        expect(far.nudge).toBeNull();
        expect(ally.nudge).toBeNull();
        expect(proj.gravityWell?.nudgeCounts).toEqual({});
        expect(proj.gravityWell?.pulses).toBeGreaterThan(1);
        expect(proj.gravityWell?.lastNudgeAt).toBeNull();
    });

    it('keeps per-unit nudge counts across a checkpoint', () => {
        const enemy = makeUnit('enemy', 20 + enemyRadius() + 20, 0);
        const ctx = makeCtx([enemy]);
        const proj = makeWellProjectile();
        expect(stepAndCollectNudges(proj, ctx, enemy, 0.3)).toEqual([12, 8]);

        const restored = Projectile.fromJSON(proj.toJSON());
        expect(restored.gravityWell?.nudgeCounts).toEqual({ enemy: 2 });
        expect(restored.gravityWell?.pulses).toBe(proj.gravityWell?.pulses);
        expect(stepAndCollectNudges(restored, ctx, enemy, 1)).toEqual([5, 3]);
    });
});

function enemyRadius(): number {
    return makeUnit('probe', 0, 0).radius;
}
