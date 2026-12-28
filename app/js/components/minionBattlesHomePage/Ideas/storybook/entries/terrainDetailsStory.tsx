import React, { useMemo } from 'react';
import { TERRAIN_PROPERTIES, TerrainType } from '../../../../../games/minion_battles/terrain/TerrainType';
import {
    BRAMBLE_SLOW_EFFECT_TYPE,
    DARK_THORN_EFFECT_TYPE,
    FROZEN_FIELD_EFFECT_TYPE,
    MIASMA_EFFECT_TYPE,
    TERRAIN_EFFECT_DEFS,
} from '../../../../../games/minion_battles/game/terrainEffects/terrainEffectDefs';
import { LIGHT_TYPES, type LightType } from '../../../../../games/minion_battles/game/lighting/lightTypes';
import TerrainDetailsView, {
    TERRAIN_DETAILS_HEIGHT_PX,
} from '../../../../../games/minion_battles/ui/components/terrainDetails/TerrainDetailsView';
import type { SpecialTile } from '../../../../../games/minion_battles/game/specialTiles/SpecialTile';
import type { SpecialTilePlacement } from '../../../../../games/minion_battles/storylines/types';
import {
    APPLE_TILE_DEFAULTS,
    CORRUPTED_CRYSTAL_TILE_DEFAULTS,
    WALL_CRYSTAL_TILE_DEFAULTS,
} from '../../../../../games/minion_battles/storylines/specialTileDefs';
import {
    CRYSTAL_TILE_DEFAULTS,
    DARK_CRYSTAL_TILE_DEFAULTS,
} from '../../../../../games/minion_battles/storylines/WorldOfDarkness/MapSegments/50_50_crystal_cave';
import {
    buildTerrainDetails,
    type TerrainLayerRecordLike,
} from '../../../../../games/minion_battles/ui/components/terrainDetails/terrainDetailsModel';
import { controlBoolean, controlNumber, controlString, type StorybookControlValues, type StorybookEntry } from '../storybookTypes';

/** Story clock: timed layers show this many seconds left. */
const STORY_TIME = 100;
const STORY_LAYER_SECONDS = 4;

/** Ring around the inspected (centre) cell, so its preview draws real edges and corners. */
const NEIGHBOURS: readonly (readonly TerrainType[])[] = [
    [TerrainType.Grass, TerrainType.Grass, TerrainType.Dirt, TerrainType.Dirt, TerrainType.Grass],
    [TerrainType.Grass, TerrainType.Grass, TerrainType.Dirt, TerrainType.Rock, TerrainType.Grass],
    [TerrainType.Grass, TerrainType.Grass, TerrainType.Grass, TerrainType.Gravel, TerrainType.Grass],
    [TerrainType.ShallowWater, TerrainType.Grass, TerrainType.Grass, TerrainType.Grass, TerrainType.Grass],
    [TerrainType.Water, TerrainType.ShallowWater, TerrainType.Grass, TerrainType.Grass, TerrainType.Grass],
];
const CENTRE = 2;

const TERRAIN_OPTIONS = (Object.keys(TERRAIN_PROPERTIES).map(Number) as TerrainType[]).map((t) => ({
    value: String(t),
    label: TERRAIN_PROPERTIES[t].name,
}));

function layerOptions(layer: 'ground' | 'air') {
    return [
        { value: 'none', label: 'None' },
        ...Object.values(TERRAIN_EFFECT_DEFS)
            .filter((d) => d.layer === layer)
            .map((d) => ({ value: d.effectType, label: d.displayName })),
    ];
}

/** Sample params a placing ability would write, so the generated text has something to read. */
const SAMPLE_PARAMS: Record<string, Record<string, unknown>> = {
    [BRAMBLE_SLOW_EFFECT_TYPE]: { slowMult: 0.52 },
    [DARK_THORN_EFFECT_TYPE]: { slowMult: 0.7 },
    [FROZEN_FIELD_EFFECT_TYPE]: { damage: 6 },
};

function layerRecord(effectType: string, timed: boolean): TerrainLayerRecordLike | null {
    if (effectType === 'none') return null;
    return {
        effectType,
        params: SAMPLE_PARAMS[effectType] ?? {},
        expiresAtGameTime: timed ? STORY_TIME + STORY_LAYER_SECONDS : undefined,
    };
}

/** Special tiles the story can put on the inspected cell (what real missions place). */
const OBJECT_PRESETS: Record<string, { label: string; placement: Omit<SpecialTilePlacement, 'col' | 'row'>; tile?: Partial<SpecialTile> }> = {
    cave: { label: 'Cave crystal (DayLight)', placement: CRYSTAL_TILE_DEFAULTS },
    dim: { label: 'Wall crystal, dim (unattuned)', placement: WALL_CRYSTAL_TILE_DEFAULTS, tile: { dormant: true } },
    dimProgress: {
        label: 'Wall crystal, dim, 40% attuned',
        placement: WALL_CRYSTAL_TILE_DEFAULTS,
        tile: { dormant: true, activationProgress: 0.4 },
    },
    lit: { label: 'Wall crystal, lit', placement: WALL_CRYSTAL_TILE_DEFAULTS, tile: { dormant: false } },
    corrupted: { label: 'Corrupted crystal', placement: CORRUPTED_CRYSTAL_TILE_DEFAULTS, tile: { dormant: true } },
    purified: { label: 'Corrupted crystal, purified', placement: CORRUPTED_CRYSTAL_TILE_DEFAULTS, tile: { dormant: false } },
    dark: { label: 'Dark crystal (DarkLight)', placement: DARK_CRYSTAL_TILE_DEFAULTS },
    apple: { label: 'Apple', placement: APPLE_TILE_DEFAULTS, tile: { dormant: true } },
    applePicking: {
        label: 'Apple, half picked',
        placement: APPLE_TILE_DEFAULTS,
        tile: { dormant: true, activationProgress: 0.5 },
    },
    campfire: {
        label: 'Campfire',
        placement: { defId: 'Campfire', emitsLight: { lightAmount: 5, radius: 4 } },
        tile: { hp: 60, maxHp: 100, destructible: true },
    },
};

const OBJECT_OPTIONS = [
    { value: 'none', label: 'None' },
    ...Object.entries(OBJECT_PRESETS).map(([value, p]) => ({ value, label: p.label })),
];

function objectTile(key: string, index: number): SpecialTile | null {
    const preset = OBJECT_PRESETS[key];
    if (!preset) return null;
    const { placement } = preset;
    return {
        id: `story_${key}_${index}`,
        defId: placement.defId,
        col: CENTRE,
        row: CENTRE,
        hp: 1,
        maxHp: 1,
        emitsLight: placement.emitsLight,
        ...preset.tile,
    };
}

/** Light-type control values: a `LightType`, `none` (ambient only) or `off` (mission lighting off). */
const LIGHT_TYPE_OPTIONS = [
    { value: 'none', label: 'Ambient (no type)' },
    ...LIGHT_TYPES.map((t) => ({ value: t, label: t })),
    { value: 'off', label: 'Lighting off' },
];

export interface DetailsCase {
    label: string;
    terrain: TerrainType;
    ground: string;
    air: string;
    /** Tile light (`engine.getLightAt`); the bar is full at `LIGHT_BAR_FULL_LEVEL` (5). */
    light: number;
    /** When true the tile is outside the team's vision (hidden if it also has no light). */
    unseen?: boolean;
    /** `LightType`, `none` or `off` (see {@link LIGHT_TYPE_OPTIONS}). */
    lightType: string;
    /** `OBJECT_PRESETS` keys on the cell. */
    objects?: readonly string[];
}

export const GALLERY: readonly DetailsCase[] = [
    { label: 'Brambles, firelight 3', terrain: TerrainType.ThickGrass, ground: BRAMBLE_SLOW_EFFECT_TYPE, air: 'none', light: 3, lightType: 'FireLight' },
    { label: 'Miasma, dark light 1.5', terrain: TerrainType.ShallowWater, ground: 'none', air: MIASMA_EFFECT_TYPE, light: 1.5, lightType: 'DarkLight' },
    { label: 'Both layers, daylight 8', terrain: TerrainType.Flowers, ground: FROZEN_FIELD_EFFECT_TYPE, air: MIASMA_EFFECT_TYPE, light: 8, lightType: 'DayLight' },
    { label: 'Empty, lantern light 4', terrain: TerrainType.Rock, ground: 'none', air: 'none', light: 4, lightType: 'LanternLight' },
    { label: 'Pitch dark but in vision', terrain: TerrainType.DeepWater, ground: 'none', air: 'none', light: 0, lightType: 'none' },
    { label: 'Pitch dark, unseen (hidden)', terrain: TerrainType.ThickGrass, ground: BRAMBLE_SLOW_EFFECT_TYPE, air: 'none', light: 0, lightType: 'none', unseen: true },
    { label: 'Hidden, dim wall crystal', terrain: TerrainType.Rock, ground: 'none', air: 'none', light: 0, lightType: 'none', unseen: true, objects: ['dim'] },
    { label: 'Empty, lighting off', terrain: TerrainType.Tangle, ground: 'none', air: 'none', light: 0, lightType: 'off' },
    { label: 'Cave crystal, daylight 5', terrain: TerrainType.Rock, ground: 'none', air: 'none', light: 5, lightType: 'DayLight', objects: ['cave'] },
    { label: 'Dim wall crystal, light 0.5', terrain: TerrainType.Rock, ground: 'none', air: 'none', light: 0.5, lightType: 'none', objects: ['dim'] },
    { label: 'Lit wall crystal, firelight 5', terrain: TerrainType.Rock, ground: 'none', air: 'none', light: 5, lightType: 'FireLight', objects: ['lit'] },
    { label: 'Corrupted + campfire, both layers', terrain: TerrainType.Dirt, ground: FROZEN_FIELD_EFFECT_TYPE, air: MIASMA_EFFECT_TYPE, light: 2.5, lightType: 'FireLight', objects: ['corrupted', 'campfire'] },
];

interface CasePanelProps {
    c: DetailsCase;
    timed: boolean;
    isAdmin: boolean;
    hideHeader?: boolean;
}

export function CasePanel({ c, timed, isAdmin, hideHeader }: CasePanelProps) {
    const details = useMemo(() => {
        const rows = NEIGHBOURS.map((r, ri) => r.map((t, ci) => (ri === CENTRE && ci === CENTRE ? c.terrain : t)));
        return buildTerrainDetails(
            {
                getTypeAt: (col, row) => rows[row]?.[col] ?? TerrainType.Rock,
                gridWidth: rows[0].length,
                gridHeight: rows.length,
                getGroundEffectAt: () => layerRecord(c.ground, timed),
                getAirEffectAt: () => layerRecord(c.air, timed),
                gameTime: STORY_TIME,
                getLightAt: () => (c.lightType === 'off' ? null : c.light),
                isTileVisible: () => !c.unseen,
                getDominantLightType: () =>
                    c.lightType === 'off' || c.lightType === 'none' ? null : (c.lightType as LightType),
                getSpecialTilesAt: (col, row) =>
                    col === CENTRE && row === CENTRE
                        ? (c.objects ?? []).map(objectTile).filter((t): t is SpecialTile => t !== null)
                        : [],
            },
            CENTRE,
            CENTRE,
        );
    }, [c.terrain, c.ground, c.air, c.light, c.lightType, c.unseen, c.objects, timed]);
    return <TerrainDetailsView details={details} isAdmin={isAdmin} hideHeader={hideHeader} />;
}

function TerrainDetailsPreview({ values }: { values: StorybookControlValues }) {
    const timed = controlBoolean(values, 'timed');
    const isAdmin = controlBoolean(values, 'admin');
    const chosen: DetailsCase = {
        label: 'Controls',
        terrain: Number(controlString(values, 'terrain')) as TerrainType,
        ground: controlString(values, 'ground'),
        air: controlString(values, 'air'),
        light: controlNumber(values, 'light'),
        unseen: controlBoolean(values, 'unseen'),
        lightType: controlString(values, 'lightType'),
        objects: [controlString(values, 'object'), controlString(values, 'object2')],
    };
    const section = (label: string, body: React.ReactNode, key?: string) => (
        <section key={key} className="flex w-80 flex-col gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400">{label}</h3>
            {/* The right column's width at the panel's smallest height, plus the 1px top border. */}
            <div
                className="flex w-80 flex-col overflow-hidden border-l border-r border-t border-border-custom bg-dark-900/80"
                style={{ height: TERRAIN_DETAILS_HEIGHT_PX + 1 }}
                data-testid="terrain-details-slot"
            >
                {body}
            </div>
        </section>
    );
    return (
        <div className="flex flex-wrap items-start gap-6">
            {section('From controls', <CasePanel c={chosen} timed={timed} isAdmin={isAdmin} />)}
            {section('Nothing selected', <TerrainDetailsView details={null} isAdmin={isAdmin} />)}
            {controlBoolean(values, 'gallery') &&
                GALLERY.map((c) => section(c.label, <CasePanel c={c} timed={timed} isAdmin={isAdmin} />, c.label))}
        </div>
    );
}

export const TERRAIN_DETAILS_STORY: StorybookEntry = {
    id: 'terrain-details',
    name: 'Terrain Details',
    description:
        "The battle screen's Terrain Details panel, at its smallest full size (320 x 237px) for a selected tile: the tile drawn by the real terrain renderers with its neighbours, the name and generated description beside it, the special tiles on it inline below (title right-aligned by its icon, a second one scrolls), the Air and Ground layer rows (muted icon when empty), and the tile light bar (sun or the special light type's icon, moon on the right). `terrain`, `ground`, `air`, `light` (tile light; the bar is empty at 0 and full at 5), `lightType` and `unseen` (outside team vision; with 0 light the tile shows as ?????) set the first panel; `admin=1` shows \"col, row\" left of the bar; `object` / `object2` put special tiles on the cell (cave, dim, dimProgress, lit, corrupted, purified, dark, campfire); `timed=1` gives the layers seconds left; `gallery=0` hides the preset cases.",
    controls: [
        { kind: 'select', id: 'terrain', label: 'Terrain', options: TERRAIN_OPTIONS, defaultValue: String(TerrainType.ThickGrass) },
        { kind: 'select', id: 'ground', label: 'Ground', options: layerOptions('ground'), defaultValue: BRAMBLE_SLOW_EFFECT_TYPE },
        { kind: 'select', id: 'air', label: 'Air', options: layerOptions('air'), defaultValue: 'none' },
        { kind: 'range', id: 'light', label: 'Light', min: 0, max: 8, step: 0.5, defaultValue: 3 },
        { kind: 'toggle', id: 'unseen', label: 'Outside team vision', defaultValue: false },
        { kind: 'select', id: 'lightType', label: 'Light type', options: LIGHT_TYPE_OPTIONS, defaultValue: 'FireLight' },
        { kind: 'select', id: 'object', label: 'Object', options: OBJECT_OPTIONS, defaultValue: 'none' },
        { kind: 'select', id: 'object2', label: 'Second object', options: OBJECT_OPTIONS, defaultValue: 'none' },
        { kind: 'toggle', id: 'admin', label: 'Admin (col, row)', defaultValue: false },
        { kind: 'toggle', id: 'timed', label: 'Timed layers', defaultValue: true },
        { kind: 'toggle', id: 'gallery', label: 'Preset cases', defaultValue: true },
    ],
    render: (values) => <TerrainDetailsPreview values={values} />,
};
