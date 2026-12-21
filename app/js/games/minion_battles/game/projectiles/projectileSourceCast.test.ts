import { describe, it, expect } from 'vitest';
import { Projectile } from './Projectile';
import { ProjectileManager } from '../managers/ProjectileManager';
import { castKeyOf } from '../../abilities/activeFrameLockTypes';
import type { EngineContext } from '../EngineContext';

type FakeCast = { abilityId: string; startTime: number; castTick?: number };

function makeManager(activeFrameLock: boolean | undefined, casts: FakeCast[]): ProjectileManager {
    const unit = { id: 'u1', activeAbilities: casts };
    const ctx = {
        gameTime: 0,
        battleRules: activeFrameLock === undefined ? undefined : { activeFrameLock },
        getUnit: (id: string) => (id === 'u1' ? unit : undefined),
    } as unknown as EngineContext;
    return new ProjectileManager(ctx);
}

function makeProjectile(unitId = 'u1', abilityId = 'a1'): Projectile {
    return new Projectile({
        x: 0,
        y: 0,
        velocityX: 10,
        velocityY: 0,
        damage: 1,
        sourceTeamId: 'player' as never,
        sourceUnitId: unitId,
        sourceAbilityId: abilityId,
        maxDistance: 100,
    });
}

describe('Projectile sourceCastId', () => {
    it('is stamped with the cast key when the rule is on', () => {
        const cast = { abilityId: 'a1', startTime: 1.5, castTick: 30 };
        const mgr = makeManager(true, [cast]);
        const proj = makeProjectile();
        mgr.addProjectile(proj);
        expect(proj.sourceCastId).toBe(castKeyOf('u1', cast));
    });

    it('is not stamped when the rule is off or absent, and JSON omits it', () => {
        for (const rule of [false, undefined]) {
            const mgr = makeManager(rule, [{ abilityId: 'a1', startTime: 1, castTick: 5 }]);
            const proj = makeProjectile();
            mgr.addProjectile(proj);
            expect(proj.sourceCastId).toBeUndefined();
            expect('sourceCastId' in proj.toJSON()).toBe(false);
        }
    });

    it('is left unset when no matching cast exists', () => {
        const mgr = makeManager(true, [{ abilityId: 'other', startTime: 1, castTick: 5 }]);
        const proj = makeProjectile();
        mgr.addProjectile(proj);
        expect(proj.sourceCastId).toBeUndefined();
        const orphan = makeProjectile('ghost');
        mgr.addProjectile(orphan);
        expect(orphan.sourceCastId).toBeUndefined();
    });

    it('keeps an already-set id', () => {
        const mgr = makeManager(true, [{ abilityId: 'a1', startTime: 1, castTick: 5 }]);
        const proj = new Projectile({ ...{ x: 0, y: 0, velocityX: 1, velocityY: 0, damage: 1, sourceTeamId: 'player' as never, sourceUnitId: 'u1', sourceAbilityId: 'a1', maxDistance: 10 }, sourceCastId: 'preset' });
        mgr.addProjectile(proj);
        expect(proj.sourceCastId).toBe('preset');
    });

    it('survives toJSON / fromJSON', () => {
        const mgr = makeManager(true, [{ abilityId: 'a1', startTime: 1, castTick: 5 }]);
        const proj = makeProjectile();
        mgr.addProjectile(proj);
        const restored = Projectile.fromJSON(proj.toJSON());
        expect(restored.sourceCastId).toBe(proj.sourceCastId);
    });

    it('gives two casts of the same ability different keys, picking the latest cast', () => {
        const first: FakeCast = { abilityId: 'a1', startTime: 1, castTick: 10 };
        const second: FakeCast = { abilityId: 'a1', startTime: 3, castTick: 60 };
        const a = makeProjectile();
        makeManager(true, [first]).addProjectile(a);
        const b = makeProjectile();
        makeManager(true, [first, second]).addProjectile(b);
        expect(a.sourceCastId).not.toBe(b.sourceCastId);
        expect(b.sourceCastId).toBe(castKeyOf('u1', second));
    });
});
