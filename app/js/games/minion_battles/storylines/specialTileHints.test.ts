import { describe, expect, it } from 'vitest';
import type { SpecialTile } from '../game/specialTiles/SpecialTile';
import { specialTileLightEmission } from '../game/specialTiles/SpecialTile';
import { specialTileIconSvg } from '../game/specialTiles/specialTileLook';
import {
    DAYLIGHT_DAMAGE_INTERVAL_SECONDS,
    DAYLIGHT_DAMAGE_PER_INTENSITY,
    dayLightDamageForIntensity,
} from '../game/lighting/dayLightDamage';
import {
    CORRUPTED_CRYSTAL_TILE_DEFAULTS,
    SPECIAL_TILE_DEFS,
    WALL_CRYSTAL_TILE_DEFAULTS,
} from './specialTileDefs';
import {
    CRYSTAL_DAYLIGHT_AMOUNT,
    CRYSTAL_DAYLIGHT_RADIUS,
    CRYSTAL_TILE_DEFAULTS,
} from './WorldOfDarkness/MapSegments/50_50_crystal_cave';
import { describeSpecialTile, formatHintSeconds, SPECIAL_TILE_HINTS } from './specialTileHints';

function tile(over: Partial<SpecialTile> & Pick<SpecialTile, 'defId'>): SpecialTile {
    return { id: 't1', col: 0, row: 0, hp: 1, maxHp: 1, ...over };
}

const caveCrystal = (over: Partial<SpecialTile> = {}) =>
    tile({ defId: CRYSTAL_TILE_DEFAULTS.defId, emitsLight: CRYSTAL_TILE_DEFAULTS.emitsLight, ...over });
const wallCrystal = (over: Partial<SpecialTile> = {}) =>
    tile({ defId: WALL_CRYSTAL_TILE_DEFAULTS.defId, emitsLight: WALL_CRYSTAL_TILE_DEFAULTS.emitsLight, ...over });
const corrupted = (over: Partial<SpecialTile> = {}) => tile({ defId: CORRUPTED_CRYSTAL_TILE_DEFAULTS.defId, ...over });

describe('describeSpecialTile', () => {
    it('cave crystal: DayLight damage and cadence come from the damage constants and its light', () => {
        const hint = describeSpecialTile(caveCrystal())!;
        const damage = Math.floor(DAYLIGHT_DAMAGE_PER_INTENSITY * CRYSTAL_DAYLIGHT_AMOUNT);
        expect(hint.state).toBe('active');
        expect(hint.text).toContain(`${damage} damage`);
        expect(hint.text).toContain(`${formatHintSeconds(DAYLIGHT_DAMAGE_INTERVAL_SECONDS)} seconds`);
        expect(hint.text).toContain(`${CRYSTAL_DAYLIGHT_RADIUS} tiles`);
    });

    it('cave crystal: damage follows the tile emission (HP) and the world DayLight multiplier', () => {
        const hurt = caveCrystal({ hp: 1, maxHp: 4 });
        const expected = dayLightDamageForIntensity(specialTileLightEmission(hurt), 2);
        expect(expected).toBeGreaterThan(0);
        expect(describeSpecialTile(hurt, { dayLightDamageMultiplier: 2 })!.text).toContain(`${expected} damage`);
        expect(describeSpecialTile(caveCrystal(), { dayLightDamageMultiplier: 0 })!.text).not.toContain('damage');
    });

    it('wall crystal: dim and lit states pick different titles, text and icons', () => {
        const dim = describeSpecialTile(wallCrystal({ dormant: true }))!;
        const lit = describeSpecialTile(wallCrystal({ dormant: false }))!;
        expect(dim.state).toBe('dormant');
        expect(lit.state).toBe('active');
        expect(dim.name).not.toBe(lit.name);
        expect(dim.text).not.toBe(lit.text);
        expect(dim.image).not.toBe(lit.image);
        // Lit: its light reach comes from the tile's emitter.
        expect(lit.text).toContain(`${WALL_CRYSTAL_TILE_DEFAULTS.emitsLight!.radius} tiles`);
    });

    it('corrupted crystal: corrupted vs purified', () => {
        const dirty = describeSpecialTile(corrupted({ dormant: true }))!;
        const clean = describeSpecialTile(corrupted({ dormant: false }))!;
        expect(dirty.state).toBe('dormant');
        expect(clean.state).toBe('active');
        expect(clean.name).not.toBe(dirty.name);
        expect(clean.text).not.toBe(dirty.text);
        expect(clean.image).not.toBe(dirty.image);
    });

    it('a lightless emitter falls back to its def text', () => {
        const dark = describeSpecialTile(caveCrystal({ emitsLight: undefined }))!;
        expect(dark.text).not.toContain('tiles');
    });

    it('returns null for destroyed tiles and defs without a hint', () => {
        expect(describeSpecialTile(caveCrystal({ hp: 0 }))).toBeNull();
        expect(describeSpecialTile(tile({ defId: 'NoSuchDef' }))).toBeNull();
    });

    it('every hinted def is a real special tile def with an icon', () => {
        for (const defId of Object.keys(SPECIAL_TILE_HINTS)) {
            expect(SPECIAL_TILE_DEFS[defId]).toBeDefined();
            const hint = describeSpecialTile(tile({ defId }));
            expect(hint?.image).toBeTruthy();
        }
    });
});

describe('specialTileIconSvg', () => {
    it('draws dormant wall and corrupted crystals differently from active ones', () => {
        for (const defId of ['WallCrystal', 'CorruptedCrystal']) {
            expect(specialTileIconSvg(defId, 'dormant')).toContain('<svg');
            expect(specialTileIconSvg(defId, 'dormant')).not.toBe(specialTileIconSvg(defId, 'active'));
        }
    });
});
