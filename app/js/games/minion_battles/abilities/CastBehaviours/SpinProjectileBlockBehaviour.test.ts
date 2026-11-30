import { describe, expect, it, vi } from 'vitest';
import { Projectile } from '../../game/projectiles/Projectile';
import type { Effect } from '../../game/effects/Effect';
import type { TeamId } from '../../game/teams';
import type { Unit } from '../../game/units/Unit';
import type { CastBehaviourTickContext } from '../castBehaviourTypes';
import { SpinProjectileBlockBehaviour, isAngleOnSweep } from './SpinProjectileBlockBehaviour';

const RADIUS = 50;
const caster = { id: 'caster', x: 0, y: 0, radius: 10, teamId: 'player' as TeamId } as Unit;

function projectileAt(angle: number, dist: number, team: TeamId = 'enemy'): Projectile {
    return new Projectile({
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist,
        velocityX: 0,
        velocityY: 0,
        damage: 1,
        sourceTeamId: team,
        sourceUnitId: 'shooter',
        sourceAbilityId: 'test_shot',
        maxDistance: 1000,
    });
}

/** One turn over a one-second window (head at `t * 2 pi`), in 30 ticks, stopping at `until` of the window. */
function spin(projectiles: Projectile[], until = 1): Effect[] {
    const steps = 30;
    const effects: Effect[] = [];
    const behaviour = new SpinProjectileBlockBehaviour({
        windowSec: 1,
        headAngleAt: (t) => t * Math.PI * 2,
        headRadius: () => RADIUS,
        headReachPx: 6,
        sparkColor: 0x00ff00,
    });
    const engine = {
        projectiles,
        addEffect: (fx: Effect) => effects.push(fx),
        gameTime: 0,
        roundNumber: 1,
        getUnit: () => undefined,
        generateRandomInteger: () => 0,
        eventBus: { emit: vi.fn() },
    };
    for (let i = 0; i < Math.round(steps * until); i++) {
        behaviour.onTick({
            engine,
            caster,
            windowProgress: (i + 1) / steps,
            prevWindowProgress: i / steps,
            isFirstTick: i === 0,
            isLastTick: i === steps - 1,
        } as unknown as CastBehaviourTickContext);
    }
    return effects;
}

describe('SpinProjectileBlock', () => {
    it('blocks every enemy projectile on the head path, wherever it is round the circle', () => {
        const onPath = [0.3, 2, 4, 5.9].map((a) => projectileAt(a, RADIUS));
        const effects = spin(onPath);
        expect(onPath.every((p) => !p.active)).toBe(true);
        expect(effects.filter((fx) => fx.effectType === 'CollisionClash')).toHaveLength(onPath.length);
    });

    it('leaves projectiles off the head path, and friendly ones on it', () => {
        const inside = projectileAt(1, RADIUS / 3);
        const outside = projectileAt(1, RADIUS * 2);
        const friendly = projectileAt(1, RADIUS, 'allied');
        const effects = spin([inside, outside, friendly]);
        expect([inside.active, outside.active, friendly.active]).toEqual([true, true, true]);
        expect(effects).toHaveLength(0);
    });

    it('only blocks where the head has reached so far', () => {
        // Half the window: the head has turned through 0..pi, so a projectile at 1.5 pi is still flying.
        const reached = projectileAt(Math.PI / 2, RADIUS);
        const ahead = projectileAt(Math.PI * 1.5, RADIUS);
        spin([reached, ahead], 0.5);
        expect(reached.active).toBe(false);
        expect(ahead.active).toBe(true);
    });
});

describe('isAngleOnSweep', () => {
    it('handles wrap-around and both directions', () => {
        expect(isAngleOnSweep(0.1, -0.2, 0.2, 0)).toBe(true);
        expect(isAngleOnSweep(Math.PI * 2 + 0.1, -0.2, 0.2, 0)).toBe(true);
        expect(isAngleOnSweep(0.1, 0.2, -0.2, 0)).toBe(true);
        expect(isAngleOnSweep(1, -0.2, 0.2, 0)).toBe(false);
        expect(isAngleOnSweep(1, 0, 0.5, 0.6)).toBe(true);
        expect(isAngleOnSweep(3, 0, 7, 0)).toBe(true);
    });
});
