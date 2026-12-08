import { describe, expect, it } from 'vitest';
import { TerrainType } from '../../../terrain/TerrainType';
import { BRAMBLE_SLOW_EFFECT_TYPE, MIASMA_EFFECT_TYPE } from '../../../game/terrainEffects/terrainEffectDefs';
import { buildTerrainDetails, type TerrainDetailsSource } from './terrainDetailsModel';

function source(overrides: Partial<TerrainDetailsSource> = {}): TerrainDetailsSource {
    return {
        getTypeAt: (c) => (c === 1 ? TerrainType.ThickGrass : TerrainType.Grass),
        gameTime: 10,
        ...overrides,
    };
}

describe('buildTerrainDetails', () => {
    it('describes the terrain and leaves empty layers null', () => {
        const d = buildTerrainDetails(source(), 1, 0);
        expect(d.name).toBe('Thick Grass');
        expect(d.description).toContain('25% slower');
        expect(d.air).toBeNull();
        expect(d.ground).toBeNull();
    });

    it('fills layer rows with name, icon and seconds left', () => {
        const d = buildTerrainDetails(
            source({
                getGroundEffectAt: () => ({ effectType: BRAMBLE_SLOW_EFFECT_TYPE, params: { slowMult: 0.5 }, expiresAtGameTime: 13.2 }),
                getAirEffectAt: () => ({ effectType: MIASMA_EFFECT_TYPE, params: {} }),
            }),
            1,
            0,
        );
        expect(d.ground?.name).toBe('Brambles');
        expect(d.ground?.remainingSec).toBeCloseTo(3.2);
        expect(d.ground?.iconSvg).toContain('<svg');
        expect(d.air?.name).toBe('Miasma');
        expect(d.air?.remainingSec).toBeUndefined();
    });

    it('changes signature when a neighbour or layer changes', () => {
        const base = buildTerrainDetails(source(), 0, 0).signature;
        const neighbour = buildTerrainDetails(
            source({ getTypeAt: (c) => (c === 2 ? TerrainType.Rock : TerrainType.Grass) }),
            0,
            0,
        ).signature;
        const layered = buildTerrainDetails(
            source({ getAirEffectAt: () => ({ effectType: MIASMA_EFFECT_TYPE }) }),
            0,
            0,
        ).signature;
        expect(neighbour).not.toBe(base);
        expect(layered).not.toBe(base);
        expect(buildTerrainDetails(source(), 0, 0).signature).toBe(base);
    });
});
