import { describe, expect, it } from 'vitest';
import { buildMeleeSelectOrderTargets, resolveCommittedSelectAim } from './targeting';
import type { ResolvedTarget } from '../game/types';

describe('resolveCommittedSelectAim', () => {
    const click = { x: 100, y: 50 };
    const lockedUnit = { x: 140, y: 90 };
    const engine = { getUnit: (id: string) => (id === 'u1' ? lockedUnit : null) };
    const orderTargets = buildMeleeSelectOrderTargets(
        { type: 'unit', unitId: 'u1' },
        [{ unitId: 'u1' }, { unitId: 'u2' }],
        click,
        3,
    );

    it('an aimAtClick step is drawn at the click, not on its first lock-on', () => {
        expect(resolveCommittedSelectAim({ aimAtClick: true }, orderTargets[0]!, orderTargets, engine)).toEqual(click);
    });

    it('a default step follows its lock-on', () => {
        expect(resolveCommittedSelectAim({}, orderTargets[0]!, orderTargets, engine)).toEqual(lockedUnit);
    });

    it('an aimAtClick ground pick is drawn at its point', () => {
        const pixel: ResolvedTarget = { type: 'pixel', position: { x: 7, y: 9 } };
        expect(resolveCommittedSelectAim({ aimAtClick: true }, pixel, [pixel], engine)).toEqual({ x: 7, y: 9 });
    });
});
