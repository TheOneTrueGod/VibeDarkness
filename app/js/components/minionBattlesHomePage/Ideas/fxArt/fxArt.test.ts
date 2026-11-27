import { describe, expect, it } from 'vitest';
import { FX_ART_IDS, getFxArt } from './index';
import { parseArtId } from '../ParticleFxPreview';
import { LIGHT_LAYERS, parseLightMix } from './lightArt';
import { PLANS, type PlanBlock } from '../plansData';
import { FX_STAGE_IDS } from '../fxStages';

/** Every `art:` (or `stage:`) id named anywhere in a plan's blocks. */
function artIds(blocks: PlanBlock[], key: 'art' | 'stage' = 'art'): string[] {
    return blocks.flatMap((b) => {
        const own = 'fx' in b && b.fx?.[key] ? b.fx[key] : [];
        const nested = 'blocks' in b && Array.isArray(b.blocks) ? artIds(b.blocks, key) : [];
        return [...own, ...nested];
    });
}

describe('fx art registry', () => {
    it('has unique ids', () => {
        expect(new Set(FX_ART_IDS).size).toBe(FX_ART_IDS.length);
    });

    it('knows every art piece a plan names (an @ suffix pins intensity)', () => {
        const missing = PLANS.flatMap((plan) =>
            artIds(plan.blocks)
                .filter((raw) => !raw.startsWith('fx:'))
                .filter((raw) => !getFxArt(parseArtId(raw).id))
                .map((raw) => `${plan.id}: ${raw}`),
        );
        expect(missing).toEqual([]);
    });

    it('knows every in-game stage a plan names', () => {
        const known = new Set(FX_STAGE_IDS);
        const missing = PLANS.flatMap((plan) => artIds(plan.blocks, 'stage').filter((id) => !known.has(id)).map((id) => `${plan.id}: ${id}`));
        expect(missing).toEqual([]);
    });
});

describe('parseArtId', () => {
    it('splits a pinned intensity off and clamps it', () => {
        expect(parseArtId('light-halo@0.8')).toEqual({ id: 'light-halo', intensity: 0.8 });
        expect(parseArtId('light-halo@3')).toEqual({ id: 'light-halo', intensity: 1 });
        expect(parseArtId('grav-vortex-light')).toEqual({ id: 'grav-vortex-light' });
    });
});

describe('light layers', () => {
    it('reads a mix list in plan order, dropping unknown ids', () => {
        expect(parseLightMix('gather, halo,nope,eclipse')).toEqual(['halo', 'gather', 'eclipse']);
        expect(parseLightMix('')).toEqual([]);
    });

    it('marks every layer piece as reading intensity', () => {
        for (const layer of LIGHT_LAYERS) expect(getFxArt(`light-${layer.id}`)?.intensity).toBe(true);
    });
});
