import { describe, expect, it } from 'vitest';
import type { Effect } from '../../effects/Effect';
import type { Projectile } from '../Projectile';
import { singularityDef } from './singularityDef';
import { LENSED_ORB_SPECKS_EFFECT_TYPE } from '../../effect_defs/lensedOrbSpecks';
import { LENSED_ORB_LOOK } from './lensedOrb';

describe('singularityDef.onExpire', () => {
    it('leaves the specks behind at the orb, fading over speckFadeSeconds', () => {
        const proj = { x: 120, y: -40, radius: 22, gravityWell: { reachBeyondRadius: 40 } } as unknown as Projectile;
        const effects: Effect[] = [];
        singularityDef.onExpire?.(proj, { addEffect: (e) => effects.push(e) });
        expect(effects).toHaveLength(1);
        const [e] = effects;
        expect(e.effectType).toBe(LENSED_ORB_SPECKS_EFFECT_TYPE);
        expect([e.x, e.y]).toEqual([120, -40]);
        expect(e.duration).toBe(LENSED_ORB_LOOK.speckFadeSeconds);
        expect(e.effectData).toMatchObject({ radius: 22, pullRadius: 62 });
    });
});
