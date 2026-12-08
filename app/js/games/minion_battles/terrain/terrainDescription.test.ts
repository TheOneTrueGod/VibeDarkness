import { afterEach, describe, expect, it } from 'vitest';
import { TERRAIN_PROPERTIES, TerrainType } from './TerrainType';
import { describeSpeedChange, describeTerrain, describeTerrainEffect, terrainEffectDisplayName } from './terrainDescription';
import {
    BRAMBLE_SLOW_EFFECT_TYPE,
    FROZEN_FIELD_EFFECT_TYPE,
    MIASMA_EFFECT_TYPE,
    TERRAIN_EFFECT_DEFS,
    THORN_HITS_TAKEN_PARAM,
    THORN_USES_PARAM,
    type TerrainEffectDef,
} from '../game/terrainEffects/terrainEffectDefs';

describe('describeSpeedChange', () => {
    it('turns a multiplier into a percent slower or faster', () => {
        expect(describeSpeedChange(0.75)).toBe('25% slower');
        expect(describeSpeedChange(1.5)).toBe('50% faster');
        expect(describeSpeedChange(1)).toBeNull();
    });
});

describe('describeTerrain', () => {
    const thick = TERRAIN_PROPERTIES[TerrainType.ThickGrass];
    const original = thick.description;
    afterEach(() => {
        thick.description = original;
    });

    it('describes a slow terrain by its speed multiplier', () => {
        expect(describeTerrain(TerrainType.ThickGrass)).toContain('25% slower');
        expect(describeTerrain(TerrainType.ThickGrass)).toContain('Thick Grass');
    });

    it('lets a def description override the generated text', () => {
        thick.description = 'Custom words.';
        expect(describeTerrain(TerrainType.ThickGrass)).toBe('Custom words.');
    });

    it('says walls block movement and water drowns', () => {
        expect(describeTerrain(TerrainType.Rock)).toMatch(/Blocks movement/);
        expect(describeTerrain(TerrainType.DeepWater)).toMatch(/20 damage/);
    });

    it('gives every terrain type some text', () => {
        for (const type of Object.keys(TERRAIN_PROPERTIES).map(Number) as TerrainType[]) {
            expect(describeTerrain(type).length).toBeGreaterThan(0);
        }
    });
});

describe('describeTerrainEffect', () => {
    it('gives every effect def a display name', () => {
        for (const def of Object.values(TERRAIN_EFFECT_DEFS)) {
            expect(def.displayName.length).toBeGreaterThan(0);
            expect(terrainEffectDisplayName(def.effectType)).toBe(def.displayName);
        }
        expect(terrainEffectDisplayName('some_new_effect')).toBe('Some New Effect');
    });

    it('reads the slow from params and the thorn uses left', () => {
        const text = describeTerrainEffect({
            effectType: BRAMBLE_SLOW_EFFECT_TYPE,
            params: { slowMult: 0.5, [THORN_USES_PARAM]: 5, [THORN_HITS_TAKEN_PARAM]: 2 },
        });
        expect(text).toContain('50% slower');
        expect(text).toContain('3 of 5');
    });

    it('uses the record damage for standing damage and names the time slow', () => {
        expect(describeTerrainEffect({ effectType: FROZEN_FIELD_EFFECT_TYPE, params: { damage: 9 } })).toContain('9 damage');
        expect(describeTerrainEffect({ effectType: MIASMA_EFFECT_TYPE })).toContain('20% slower');
    });

    it('lets a def description override the generated text', () => {
        const def = TERRAIN_EFFECT_DEFS[MIASMA_EFFECT_TYPE] as TerrainEffectDef;
        def.description = 'Override.';
        try {
            expect(describeTerrainEffect({ effectType: MIASMA_EFFECT_TYPE })).toBe('Override.');
        } finally {
            delete def.description;
        }
    });
});
