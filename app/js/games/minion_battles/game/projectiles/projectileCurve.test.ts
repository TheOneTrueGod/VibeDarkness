/**
 * Curved projectile paths: the pure solver (`solveCurveToPoint` / `sampleCurve`), `Projectile.turnRate`
 * integration and serialization, and `ProjectileLaunch().withCurveToAim`.
 */
import { describe, it, expect } from 'vitest';
// Load the registry first (see behaviours.test.ts: avoids the CastBehaviours import cycle).
import '../../abilities/AbilityRegistry';
import { ProjectileLaunchBehaviour } from '../../abilities/CastBehaviours/ProjectileLaunchBehaviour';
import type { CastBehaviourSetupContext } from '../../abilities/castBehaviourTypes';
import type { AbilityEngineContext } from '../../abilities/AbilityEngineContext';
import type { ResolvedTarget } from '../types';
import type { Unit } from '../units/Unit';
import { Projectile } from './Projectile';
import { curveLaunchAngleDeg, launchAngleForArcLength, launchAngleFromStops, retreatAim, sampleCurve, solveCurveToPoint, type Point } from './projectileCurve';
import { FIXED_DT } from '../gameConstants';

const deg = (d: number) => (d * Math.PI) / 180;
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

const FROM: Point = { x: 100, y: 200 };
const TO: Point = { x: 300, y: 260 };
const SPEED = 480;

function makeCurvedProjectile(launchAngleDeg: number, maxDistance: number): {
    proj: Projectile;
    sol: ReturnType<typeof solveCurveToPoint>;
} {
    const sol = solveCurveToPoint(FROM, TO, deg(launchAngleDeg), SPEED);
    const proj = new Projectile({
        x: FROM.x,
        y: FROM.y,
        velocityX: sol.dirX * SPEED,
        velocityY: sol.dirY * SPEED,
        turnRate: sol.turnRate,
        damage: 4,
        sourceTeamId: 'player',
        sourceUnitId: 'caster_1',
        sourceAbilityId: 'test_curve',
        maxDistance,
    });
    return { proj, sol };
}

describe('solveCurveToPoint', () => {
    it.each([28, -28, 60, -60, 90, 5])('the arc at %s° passes within 1 px of the aim at arcLength', (angle) => {
        const sol = solveCurveToPoint(FROM, TO, deg(angle), SPEED);
        expect(sol.turnRate).not.toBe(0);
        expect(dist(sampleCurve(FROM, sol, SPEED, sol.arcLength), TO)).toBeLessThan(1);
        // The arc is longer than the straight line.
        expect(sol.arcLength).toBeGreaterThan(dist(FROM, TO));
    });

    it('leaves the launch angle off the line: positive is counter-clockwise on screen (towards -y)', () => {
        const sol = solveCurveToPoint({ x: 0, y: 0 }, { x: 100, y: 0 }, deg(30), SPEED);
        expect(sol.dirX).toBeCloseTo(Math.cos(deg(30)));
        expect(sol.dirY).toBeCloseTo(-Math.sin(deg(30)));
        // Turn rate has the opposite sign, so the path bends back onto the line.
        expect(sol.turnRate).toBeLessThan(0);
        const mid = sampleCurve({ x: 0, y: 0 }, sol, SPEED, sol.arcLength / 2);
        expect(mid.x).toBeCloseTo(50);
        expect(mid.y).toBeLessThan(0);
    });

    it.each([90, -90, 40])('a %s° loop returns within 1 px of the launch point at loopLength', (angle) => {
        const sol = solveCurveToPoint(FROM, TO, deg(angle), SPEED);
        expect(dist(sampleCurve(FROM, sol, SPEED, sol.loopLength), FROM)).toBeLessThan(1);
    });

    it('a 90° loop has the throw line as its diameter', () => {
        const sol = solveCurveToPoint(FROM, TO, deg(90), SPEED);
        expect(sol.loopLength).toBeCloseTo(Math.PI * dist(FROM, TO));
        expect(sol.arcLength).toBeCloseTo(sol.loopLength / 2);
    });

    it('a zero launch angle is a straight line to the aim', () => {
        const sol = solveCurveToPoint(FROM, TO, 0, SPEED);
        expect(sol.turnRate).toBe(0);
        expect(sol.arcLength).toBeCloseTo(dist(FROM, TO));
        expect(dist(sampleCurve(FROM, sol, SPEED, sol.arcLength), TO)).toBeLessThan(1e-6);
    });
});

describe('Projectile turnRate', () => {
    it('lands on sampleCurve whether moved in 1 big step or 10 small ones', () => {
        const total = 0.3;
        const big = makeCurvedProjectile(28, 10_000);
        const small = makeCurvedProjectile(28, 10_000);
        big.proj.update(total, {});
        for (let i = 0; i < 10; i++) small.proj.update(total / 10, {});

        const expected = sampleCurve(FROM, big.sol, SPEED, SPEED * total);
        expect(dist(big.proj, expected)).toBeLessThan(0.5);
        expect(dist(small.proj, expected)).toBeLessThan(0.5);
        // Distance counts the arc flown, not the chord.
        expect(big.proj.distanceTraveled).toBeCloseTo(SPEED * total, 3);
        expect(small.proj.distanceTraveled).toBeCloseTo(SPEED * total, 3);
        // The velocity turns with the path and keeps its speed.
        expect(Math.hypot(big.proj.velocityX, big.proj.velocityY)).toBeCloseTo(SPEED);
        expect(big.proj.velocityX).toBeCloseTo(small.proj.velocityX, 6);
        expect(big.proj.velocityY).toBeCloseTo(small.proj.velocityY, 6);
    });

    it('stops on the aim point when its range is the arc length', () => {
        const { proj, sol } = makeCurvedProjectile(-28, 0);
        proj.maxDistance = sol.arcLength;
        for (let i = 0; i < 600 && proj.active; i++) proj.update(FIXED_DT, {});
        expect(proj.active).toBe(false);
        expect(dist(proj, TO)).toBeLessThan(1);
    });

    it('a straight projectile (turnRate 0) moves exactly as before', () => {
        const proj = new Projectile({
            x: 0, y: 0, velocityX: 300, velocityY: 400, damage: 1,
            sourceTeamId: 'player', sourceUnitId: 'caster_1', sourceAbilityId: 'test_curve', maxDistance: 10_000,
        });
        proj.update(0.1, {});
        expect(proj.turnRate).toBe(0);
        expect(proj.x).toBe(0 + 300 * 0.1);
        expect(proj.y).toBe(0 + 400 * 0.1);
        expect(proj.velocityX).toBe(300);
        expect(proj.velocityY).toBe(400);
    });

    it('round-trips turnRate through toJSON / fromJSON and keeps flying the same arc', () => {
        const { proj, sol } = makeCurvedProjectile(60, 10_000);
        proj.update(0.1, {});
        const restored = Projectile.fromJSON(JSON.parse(JSON.stringify(proj.toJSON())));
        expect(restored.turnRate).toBe(proj.turnRate);
        restored.update(0.1, {});
        expect(dist(restored, sampleCurve(FROM, sol, SPEED, SPEED * 0.2))).toBeLessThan(0.5);
    });

    it('omits turnRate from JSON for straight shots, and restores it as 0', () => {
        const proj = new Projectile({
            x: 0, y: 0, velocityX: 100, velocityY: 0, damage: 1,
            sourceTeamId: 'player', sourceUnitId: 'caster_1', sourceAbilityId: 'test_curve', maxDistance: 100,
        });
        const json = proj.toJSON();
        expect('turnRate' in json).toBe(false);
        expect(Projectile.fromJSON(json).turnRate).toBe(0);
    });
});

describe('launchAngleForArcLength', () => {
    it('solves the angle whose arc over the chord has the given length', () => {
        for (const chord of [60, 120, 200]) {
            const a = launchAngleForArcLength(chord, 230, 0, deg(170));
            const sol = solveCurveToPoint({ x: 0, y: 0 }, { x: chord, y: 0 }, a, SPEED);
            expect(sol.arcLength).toBeCloseTo(230, 3);
        }
    });

    it('is wider for a shorter chord, and clamps to the min and max', () => {
        expect(launchAngleForArcLength(60, 230, 0, deg(170))).toBeGreaterThan(launchAngleForArcLength(200, 230, 0, deg(170)));
        expect(launchAngleForArcLength(229, 230, deg(28), deg(135))).toBe(deg(28));
        expect(launchAngleForArcLength(10, 230, deg(28), deg(135))).toBeCloseTo(deg(135));
    });

    it('curveLaunchAngleDeg keeps the sign and leaves a fixed curve alone', () => {
        expect(curveLaunchAngleDeg({ launchAngleDeg: -28, arcLengthPx: 230 }, 80)).toBeLessThan(-28);
        expect(curveLaunchAngleDeg({ launchAngleDeg: 28 }, 80)).toBe(28);
    });
});

describe('ProjectileLaunch withCurveToAim', () => {
    const caster = { id: 'caster_1', teamId: 'player', x: 0, y: 0, radius: 10 } as unknown as Unit;

    function launch(configure: (b: ProjectileLaunchBehaviour) => ProjectileLaunchBehaviour, aim: Point): Projectile {
        const target = { type: 'pixel', position: aim } as ResolvedTarget;
        const projectiles: Projectile[] = [];
        const engine = {
            projectiles,
            addProjectile: (p: Projectile) => { p.id = 'proj_1'; projectiles.push(p); },
            getUnit: () => undefined,
            units: [],
            generateRandomInteger: () => 0,
        } as unknown as AbilityEngineContext;
        const ctx: CastBehaviourSetupContext = {
            caster, abilityId: 'test_curve', target, allTargets: [target], castPayload: {},
            behaviourPayload: undefined, setBehaviourPayload: () => {}, engine,
        };
        configure(new ProjectileLaunchBehaviour().withSpeed(SPEED).withRadius(6)).onSetup(ctx);
        expect(projectiles).toHaveLength(1);
        return projectiles[0]!;
    }

    it("'toAim' sets turnRate and a range of arc length + overshoot, through the clamped aim", () => {
        const p = launch((b) => b.withMaxRange(200).withCurveToAim({ launchAngleDeg: 28, overshootPx: 30 }), { x: 400, y: 0 });
        const sol = solveCurveToPoint({ x: 0, y: 0 }, { x: 200, y: 0 }, deg(28), SPEED);
        expect(p.turnRate).toBeCloseTo(sol.turnRate);
        expect(p.maxDistance).toBeCloseTo(sol.arcLength + 30);
        expect(p.velocityX / SPEED).toBeCloseTo(sol.dirX);
        expect(p.velocityY / SPEED).toBeCloseTo(sol.dirY);
        expect(p.velocityY).toBeLessThan(0);
    });

    it("'loop' flies one circle less the projectile radius", () => {
        const p = launch((b) => b.withMaxRange(160).withCurveToAim({ launchAngleDeg: 90, travel: 'loop' }), { x: 0, y: 120 });
        expect(p.maxDistance).toBeCloseTo(Math.PI * 120 - 6);
        // Aiming +y, 90° counter-clockwise on screen leaves towards +x.
        expect(p.velocityX).toBeCloseTo(SPEED);
        expect(p.velocityY).toBeCloseTo(0);
    });

    it('with arcLengthPx, a closer aim opens wider and flies the same path length to the aim', () => {
        const curve = { launchAngleDeg: 28, overshootPx: 30, arcLengthPx: 230, maxLaunchAngleDeg: 135 };
        const far = launch((b) => b.withMaxRange(220).withCurveToAim(curve), { x: 210, y: 0 });
        const near = launch((b) => b.withMaxRange(220).withCurveToAim(curve), { x: 90, y: 0 });
        expect(far.maxDistance).toBeCloseTo(230 + 30, 3);
        expect(near.maxDistance).toBeCloseTo(230 + 30, 3);
        // The close throw leaves much further off the line, on the same side (counter-clockwise: -y).
        const leaveAngle = (p: Projectile) => Math.abs(Math.atan2(p.velocityY, p.velocityX));
        expect(leaveAngle(near)).toBeGreaterThan(leaveAngle(far) + deg(30));
        expect(near.velocityY).toBeLessThan(0);
        // And it still passes through the aim.
        const sol = solveCurveToPoint({ x: 0, y: 0 }, { x: 90, y: 0 }, deg(curveLaunchAngleDeg(curve, 90)), SPEED);
        expect(dist(sampleCurve({ x: 0, y: 0 }, sol, SPEED, sol.arcLength), { x: 90, y: 0 })).toBeLessThan(1);
    });

    it('meetShortOfAimPx solves the arc through a point short of the aim and keeps the aim angle', () => {
        const aim = { x: 200, y: 0 };
        const short = 20;
        const meet = retreatAim({ x: 0, y: 0 }, aim, short);
        expect(meet.x).toBeCloseTo(180);
        const p = launch(
            (b) => b.withMaxRange(220).withCurveToAim({ launchAngleDeg: 28, overshootPx: 30, meetShortOfAimPx: short }),
            aim,
        );
        const sol = solveCurveToPoint({ x: 0, y: 0 }, meet, deg(28), SPEED);
        expect(p.turnRate).toBeCloseTo(sol.turnRate);
        expect(p.maxDistance).toBeCloseTo(sol.arcLength + 30);
        // A closer aim shortens the pull when the shortfall is a fraction of the distance.
        expect(retreatAim({ x: 0, y: 0 }, { x: 100, y: 0 }, 20).x).toBeCloseTo(80);
    });

    it('without withCurveToAim the launch stays straight', () => {
        const p = launch((b) => b.withMaxRange(200), { x: 100, y: 0 });
        expect(p.turnRate).toBe(0);
        expect(p.maxDistance).toBeCloseTo(100);
    });
});

describe('launch angle by distance (launchAngleByChord)', () => {
    const stops = [
        { chordPx: 40, deg: 135 },
        { chordPx: 70, deg: 90 },
        { chordPx: 220, deg: 28 },
    ];

    it('is linear between stops and flat past the ends', () => {
        expect(launchAngleFromStops(stops, 10)).toBe(135);
        expect(launchAngleFromStops(stops, 55)).toBeCloseTo(112.5);
        expect(launchAngleFromStops(stops, 70)).toBe(90);
        expect(launchAngleFromStops(stops, 145)).toBeCloseTo(59);
        expect(launchAngleFromStops(stops, 400)).toBe(28);
    });

    it('wins over arcLengthPx and takes its side from launchAngleDeg', () => {
        const curve = { launchAngleDeg: -28, arcLengthPx: 999, launchAngleByChord: stops };
        expect(curveLaunchAngleDeg(curve, 70)).toBe(-90);
    });
});
