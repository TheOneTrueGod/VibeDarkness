import React, { useMemo } from 'react';
import { TERRAIN_PROPERTIES, TerrainType } from '../../../../../games/minion_battles/terrain/TerrainType';
import {
    BRAMBLE_SLOW_EFFECT_TYPE,
    DARK_THORN_EFFECT_TYPE,
    FROZEN_FIELD_EFFECT_TYPE,
    MIASMA_EFFECT_TYPE,
    TERRAIN_EFFECT_DEFS,
} from '../../../../../games/minion_battles/game/terrainEffects/terrainEffectDefs';
import TerrainDetailsView from '../../../../../games/minion_battles/ui/components/terrainDetails/TerrainDetailsView';
import {
    buildTerrainDetails,
    type TerrainLayerRecordLike,
} from '../../../../../games/minion_battles/ui/components/terrainDetails/terrainDetailsModel';
import { controlBoolean, controlString, type StorybookControlValues, type StorybookEntry } from '../storybookTypes';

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

interface DetailsCase {
    label: string;
    terrain: TerrainType;
    ground: string;
    air: string;
}

const GALLERY: readonly DetailsCase[] = [
    { label: 'Thick Grass + Brambles', terrain: TerrainType.ThickGrass, ground: BRAMBLE_SLOW_EFFECT_TYPE, air: 'none' },
    { label: 'Shallow Water + Miasma', terrain: TerrainType.ShallowWater, ground: 'none', air: MIASMA_EFFECT_TYPE },
    { label: 'Flowers, both layers', terrain: TerrainType.Flowers, ground: FROZEN_FIELD_EFFECT_TYPE, air: MIASMA_EFFECT_TYPE },
    { label: 'Rock', terrain: TerrainType.Rock, ground: 'none', air: 'none' },
    { label: 'Deep Water', terrain: TerrainType.DeepWater, ground: 'none', air: 'none' },
    { label: 'Tangle', terrain: TerrainType.Tangle, ground: 'none', air: 'none' },
];

function CasePanel({ c, timed }: { c: DetailsCase; timed: boolean }) {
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
            },
            CENTRE,
            CENTRE,
        );
    }, [c.terrain, c.ground, c.air, timed]);
    return <TerrainDetailsView details={details} />;
}

function TerrainDetailsPreview({ values }: { values: StorybookControlValues }) {
    const timed = controlBoolean(values, 'timed');
    const chosen: DetailsCase = {
        label: 'Controls',
        terrain: Number(controlString(values, 'terrain')) as TerrainType,
        ground: controlString(values, 'ground'),
        air: controlString(values, 'air'),
    };
    const section = (label: string, body: React.ReactNode, key?: string) => (
        <section key={key} className="flex w-80 flex-col gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400">{label}</h3>
            {body}
        </section>
    );
    return (
        <div className="flex flex-wrap items-start gap-6">
            {section('From controls', <CasePanel c={chosen} timed={timed} />)}
            {section('Nothing selected', <TerrainDetailsView details={null} />)}
            {controlBoolean(values, 'gallery') &&
                GALLERY.map((c) => section(c.label, <CasePanel c={c} timed={timed} />, c.label))}
        </div>
    );
}

export const TERRAIN_DETAILS_STORY: StorybookEntry = {
    id: 'terrain-details',
    name: 'Terrain Details',
    description:
        "The battle screen's Terrain Details panel (320px, fixed height) for a selected tile: the tile drawn by the real terrain renderers with its neighbours, the generated description, and the Air and Ground layer rows. `terrain`, `ground` and `air` set the first panel; `timed=1` gives the layers seconds left; `gallery=0` hides the preset cases.",
    controls: [
        { kind: 'select', id: 'terrain', label: 'Terrain', options: TERRAIN_OPTIONS, defaultValue: String(TerrainType.ThickGrass) },
        { kind: 'select', id: 'ground', label: 'Ground', options: layerOptions('ground'), defaultValue: BRAMBLE_SLOW_EFFECT_TYPE },
        { kind: 'select', id: 'air', label: 'Air', options: layerOptions('air'), defaultValue: 'none' },
        { kind: 'toggle', id: 'timed', label: 'Timed layers', defaultValue: true },
        { kind: 'toggle', id: 'gallery', label: 'Preset cases', defaultValue: true },
    ],
    render: (values) => <TerrainDetailsPreview values={values} />,
};
