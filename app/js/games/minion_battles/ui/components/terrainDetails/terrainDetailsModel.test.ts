import { describe, expect, it } from 'vitest';
import { TerrainType } from '../../../terrain/TerrainType';
import { TerrainLayerManager } from '../../../game/TerrainLayerManager';
import { BRAMBLE_SLOW_EFFECT_TYPE, MIASMA_EFFECT_TYPE } from '../../../game/terrainEffects/terrainEffectDefs';
import {
    DEFAULT_LIGHT_TYPE,
    LIGHT_TYPE_DISPLAY,
    LIGHT_TYPES,
    type LightType,
} from '../../../game/lighting/lightTypes';
import type { SpecialTile } from '../../../game/specialTiles/SpecialTile';
import {
    buildTerrainDetails,
    HIDDEN_TERRAIN_NAME,
    LIGHT_BAR_FULL_LEVEL,
    MAX_TERRAIN_OBJECT_HINTS,
    type TerrainDetailsSource,
} from './terrainDetailsModel';

function crystal(id: string, over: Partial<SpecialTile> = {}): SpecialTile {
    return { id, defId: 'WallCrystal', col: 0, row: 0, hp: 1, maxHp: 1, dormant: true, ...over };
}

function source(overrides: Partial<TerrainDetailsSource> = {}): TerrainDetailsSource {
    return {
        getTypeAt: (c) => (c === 1 ? TerrainType.ThickGrass : TerrainType.Grass),
        gameTime: 10,
        ...overrides,
    };
}

describe('buildTerrainDetails with a live TerrainLayerManager', () => {
    it('lists every placed effect on its layer with the def-driven description', () => {
        const layers = new TerrainLayerManager();
        const base = { placedAtGameTime: 0, ownerUnitId: 'u', teamId: 'enemy' as const, params: {} };
        layers.add({ ...base, id: 'm', layer: 'air', effectType: MIASMA_EFFECT_TYPE, expiresAtGameTime: 4, area: { type: 'cell', col: 3, row: 2 } });
        layers.add({ ...base, id: 'b', layer: 'ground', effectType: BRAMBLE_SLOW_EFFECT_TYPE, area: { type: 'cell', col: 3, row: 2 } });
        const d = buildTerrainDetails(
            source({
                getAirEffectAt: (c, r) => layers.getAirEffectAt(c, r),
                getGroundEffectAt: (c, r) => layers.getGroundEffectAt(c, r),
                gameTime: 1,
            }),
            3,
            2,
        );
        expect(d.air?.name).toBe('Miasma');
        expect(d.air?.description).toMatch(/Slows/);
        expect(d.air?.remainingSec).toBe(3);
        expect(d.ground?.name).toBe('Brambles');
    });
});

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

    it('leaves light null when the source has no lighting', () => {
        expect(buildTerrainDetails(source(), 0, 0).light).toBeNull();
        expect(buildTerrainDetails(source({ getLightAt: () => null }), 0, 0).light).toBeNull();
    });

    it('fills the bar linearly from 0 light (empty) to LIGHT_BAR_FULL_LEVEL (full)', () => {
        const level = (light: number) => buildTerrainDetails(source({ getLightAt: () => light }), 0, 0).light?.level;
        expect(level(0)).toBe(0);
        expect(level(LIGHT_BAR_FULL_LEVEL / 2)).toBeCloseTo(0.5);
        expect(level(LIGHT_BAR_FULL_LEVEL)).toBe(1);
    });

    it('clamps the light level to 0..1 and defaults untyped light to the ordinary sun', () => {
        const bright = buildTerrainDetails(source({ getLightAt: () => LIGHT_BAR_FULL_LEVEL * 2 }), 0, 0).light;
        expect(bright?.level).toBe(1);
        expect(bright?.type).toBeNull();
        expect(bright?.iconId).toBe('sun');
        expect(bright?.special).toBe(false);
        expect(buildTerrainDetails(source({ getLightAt: () => -0.4 }), 0, 0).light?.level).toBe(0);
    });

    it('uses the dominant light type display def, special types with their own icon', () => {
        const fire = buildTerrainDetails(
            source({ getLightAt: () => LIGHT_BAR_FULL_LEVEL / 2, getDominantLightType: () => 'FireLight' }),
            0,
            0,
        ).light;
        expect(fire).toMatchObject({ level: 0.5, type: 'FireLight', iconId: 'sun', special: false });
        const day = buildTerrainDetails(
            source({ getLightAt: () => 0.8, getDominantLightType: () => 'DayLight' }),
            0,
            0,
        ).light;
        expect(day?.special).toBe(true);
        expect(day?.iconId).not.toBe('sun');
        expect(day?.label).toBe(LIGHT_TYPE_DISPLAY.DayLight.label);
    });

    it('changes signature when the light level or type changes', () => {
        const at = (level: number, type: LightType | null) =>
            buildTerrainDetails(source({ getLightAt: () => level, getDominantLightType: () => type }), 0, 0).signature;
        expect(at(2.5, 'FireLight')).toBe(at(2.5, 'FireLight'));
        expect(at(3, 'FireLight')).not.toBe(at(2.5, 'FireLight'));
        expect(at(2.5, 'DarkLight')).not.toBe(at(2.5, 'FireLight'));
    });

    it('hides a tile in full darkness outside the team vision, but keeps its objects', () => {
        const dark = (visible: boolean, light = 0) =>
            buildTerrainDetails(
                source({
                    getLightAt: () => light,
                    isTileVisible: () => visible,
                    getAirEffectAt: () => ({ effectType: MIASMA_EFFECT_TYPE }),
                    getSpecialTilesAt: () => [crystal('c1')],
                }),
                1,
                0,
            );
        const hidden = dark(false);
        expect(hidden.hidden).toBe(true);
        expect(hidden.name).toBe(HIDDEN_TERRAIN_NAME);
        expect(hidden.description).toBe('');
        expect(hidden.air).toBeNull();
        expect(hidden.objects).toHaveLength(1);
        expect(dark(true).hidden).toBe(false);
        expect(dark(false, 1).hidden).toBe(false);
        expect(dark(true).name).toBe('Thick Grass');
    });

    it('never hides tiles when lighting is off', () => {
        const d = buildTerrainDetails(source({ isTileVisible: () => false }), 1, 0);
        expect(d.hidden).toBe(false);
    });
});

describe('LIGHT_TYPE_DISPLAY', () => {
    it('gives every special light type its own icon, distinct from the default sun', () => {
        const special = LIGHT_TYPES.filter((t) => LIGHT_TYPE_DISPLAY[t].special);
        const icons = special.map((t) => LIGHT_TYPE_DISPLAY[t].iconId);
        expect(icons).not.toContain(LIGHT_TYPE_DISPLAY[DEFAULT_LIGHT_TYPE].iconId);
        expect(new Set(icons).size).toBe(icons.length);
    });
});

describe('buildTerrainDetails objects', () => {
    it('lists hinted special tiles on the cell, capped, skipping defs without a hint', () => {
        const tiles = [
            crystal('a'),
            { ...crystal('x'), defId: 'NoSuchDef' },
            crystal('b', { dormant: false, emitsLight: { lightAmount: 6, radius: 3 } }),
            crystal('c'),
        ];
        const d = buildTerrainDetails(source({ getSpecialTilesAt: () => tiles }), 0, 0);
        expect(d.objects).toHaveLength(MAX_TERRAIN_OBJECT_HINTS);
        expect(d.objects.map((o) => o.tileId)).toEqual(['a', 'b']);
        expect(d.objects.map((o) => o.state)).toEqual(['dormant', 'active']);
        expect(buildTerrainDetails(source(), 0, 0).objects).toEqual([]);
    });

    it('changes signature when an object changes state', () => {
        const at = (dormant: boolean) =>
            buildTerrainDetails(source({ getSpecialTilesAt: () => [crystal('a', { dormant, emitsLight: { lightAmount: 6, radius: 3 } })] }), 0, 0)
                .signature;
        expect(at(true)).toBe(at(true));
        expect(at(false)).not.toBe(at(true));
    });
});
