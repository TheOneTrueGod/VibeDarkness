/**
 * ProjectileLaunch `withSpawnAtCasterEdge`: each projectile starts on the caster's rim along its own
 * flight direction (after the aim offset), and a non-full-range flight still ends at the aim point.
 */
import { describe, it, expect } from 'vitest';
// Load the registry first (see behaviours.test.ts: avoids the CastBehaviours import cycle).
import '../AbilityRegistry';
import { ProjectileLaunchBehaviour } from './ProjectileLaunchBehaviour';
import type { CastBehaviourSetupContext } from '../castBehaviourTypes';
import type { AbilityEngineContext } from '../AbilityEngineContext';
import type { Unit } from '../../game/units/Unit';
import type { ResolvedTarget } from '../../game/types';
import type { Projectile } from '../../game/projectiles/Projectile';

const caster = { id: 'caster_1', teamId: 'enemy', x: 0, y: 0, radius: 10 } as unknown as Unit;
const target = { type: 'pixel', position: { x: 200, y: 0 } } as ResolvedTarget;

function launch(build: (b: ProjectileLaunchBehaviour) => ProjectileLaunchBehaviour): Projectile {
    const projectiles: Projectile[] = [];
    const engine = {
        projectiles,
        addProjectile: (p: Projectile) => { p.id = 'proj_1'; projectiles.push(p); },
        getUnit: () => undefined,
        units: [],
    } as unknown as AbilityEngineContext;
    const ctx: CastBehaviourSetupContext = {
        caster, abilityId: 'test_ability', target, allTargets: [target], castPayload: {},
        behaviourPayload: undefined, setBehaviourPayload: () => {}, engine,
    };
    build(new ProjectileLaunchBehaviour().withSpeed(100).withMaxRange(500)).onSetup(ctx);
    expect(projectiles).toHaveLength(1);
    return projectiles[0]!;
}

describe('ProjectileLaunch withSpawnAtCasterEdge', () => {
    it('spawns at the centre by default', () => {
        const p = launch((b) => b);
        expect([p.x, p.y]).toEqual([0, 0]);
        expect(p.maxDistance).toBeCloseTo(200);
    });

    it('spawns on the rim toward the aim and still ends at the aim point', () => {
        const p = launch((b) => b.withSpawnAtCasterEdge());
        expect(p.x).toBeCloseTo(10);
        expect(p.y).toBeCloseTo(0);
        expect(p.maxDistance).toBeCloseTo(190);
    });

    it('follows the aim offset, so each thorn of a fan leaves the rim along its own lane', () => {
        const p = launch((b) => b.withAimOffset(90).withSpawnAtCasterEdge());
        expect(p.x).toBeCloseTo(0);
        expect(p.y).toBeCloseTo(10);
    });

    it('keeps the full range when travelling full range', () => {
        const p = launch((b) => b.withTravelFullRange().withSpawnAtCasterEdge(1.5));
        expect(p.x).toBeCloseTo(15);
        expect(p.maxDistance).toBeCloseTo(500);
    });
});
