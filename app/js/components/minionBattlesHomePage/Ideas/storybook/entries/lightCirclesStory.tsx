import type { ReactElement } from 'react';
import type { FxBackground } from '../../ParticleFxPreview';
import { fxColors, type FxPalette } from '../../fxColors';
import {
    LIGHT_CAST_SECONDS,
    LIGHT_COMBOS,
    LIGHT_LAYERS,
    LIGHT_LOOP_SECONDS,
    LIGHT_PALETTES,
    LightCircle,
    parseLightMix,
    type LightLayerId,
} from '../../fxArt/lightArt';
import { controlBoolean, controlNumber, controlString, type StorybookControlValues, type StorybookEntry, type StorybookSetValue } from '../storybookTypes';

const ALL = 'all';
const DEFAULT_MIX = 'halo,ring,gather';
/** Intensities the mix is also drawn at, side by side, so the whole scale reads at a glance. */
const STRIP = [0, 0.25, 0.5, 0.75, 1];

interface TileLook {
    palette: FxPalette;
    background: FxBackground;
    /** Seconds into the loop to freeze at, or undefined to play. */
    at?: number;
}

function LightTile({ layers, intensity, width, look, label, caption }: { layers: readonly LightLayerId[]; intensity: number; width: number; look: TileLook; label?: string; caption?: string }) {
    return (
        <figure className="flex flex-col gap-1" style={{ width }}>
            <svg className="block rounded" width={width} height={width} viewBox="0 0 180 180" role="img" aria-label={`Light circle: ${layers.join(', ') || 'no layers'} at intensity ${intensity}`}>
                <LightCircle layers={layers} colors={fxColors(look.palette)} background={look.background} intensity={intensity} at={look.at} />
            </svg>
            <figcaption className="text-[11px] text-muted leading-snug">
                {label && <span className="font-semibold text-gray-300">{label}</span>}
                {label && caption && ' · '}
                {caption}
            </figcaption>
        </figure>
    );
}

function MixCard({ layers, setValue, look, intensity }: { layers: LightLayerId[]; setValue: StorybookSetValue; look: TileLook; intensity: number }) {
    const toggle = (id: LightLayerId) => {
        const next = layers.includes(id) ? layers.filter((l) => l !== id) : [...layers, id];
        setValue('mix', LIGHT_LAYERS.filter((l) => next.includes(l.id)).map((l) => l.id).join(','));
    };
    return (
        <section data-classname="LightMixCard" className="flex flex-col gap-3 rounded-md border border-border-custom bg-surface-light px-4 py-3">
            <h4 className="text-sm font-semibold text-white">Mix layers</h4>
            <div className="flex flex-wrap gap-2">
                {LIGHT_LAYERS.map((l) => {
                    const on = layers.includes(l.id);
                    return (
                        <button
                            key={l.id}
                            type="button"
                            aria-pressed={on}
                            onClick={() => toggle(l.id)}
                            className={`rounded border px-2 py-0.5 text-xs font-semibold transition-colors ${
                                on ? 'border-primary bg-primary text-secondary' : 'border-border-custom text-gray-300 hover:text-white'
                            }`}
                        >
                            {l.name}
                            {l.dark && <span className="ml-1 opacity-70">(dark)</span>}
                        </button>
                    );
                })}
            </div>
            <div className="flex flex-wrap items-start gap-4">
                <LightTile layers={layers} intensity={intensity} width={320} look={look} caption={`At intensity ${intensity.toFixed(2)} (the slider)`} />
                <div className="flex flex-wrap gap-2">
                    {STRIP.map((value) => (
                        <LightTile key={value} layers={layers} intensity={value} width={120} look={look} caption={`intensity ${value}`} />
                    ))}
                </div>
            </div>
        </section>
    );
}

function render(values: StorybookControlValues, setValue: StorybookSetValue) {
    const filter = controlString(values, 'option');
    const palette = LIGHT_PALETTES.find((p) => p.name === controlString(values, 'palette')) ?? LIGHT_PALETTES[0];
    const look: TileLook = {
        palette,
        background: controlString(values, 'background') as FxBackground,
        at: controlBoolean(values, 'paused') ? controlNumber(values, 'at') : undefined,
    };
    const intensity = controlNumber(values, 'intensity');
    const show = (id: string) => filter === ALL || filter === id;
    const layerTiles = (dark: boolean) =>
        LIGHT_LAYERS.filter((l) => l.dark === dark && show(l.id)).map((l) => (
            <LightTile key={l.id} layers={[l.id]} intensity={intensity} width={208} look={look} label={l.name} caption={`0: ${l.low}; 1: ${l.high}`} />
        ));
    const comboTiles = LIGHT_COMBOS.filter((c) => show(`combo-${c.id}`)).map((c) => (
        <LightTile key={c.id} layers={c.layers} intensity={intensity} width={208} look={look} label={c.name} caption={c.caption} />
    ));
    const section = (title: string, tiles: ReactElement[]) =>
        tiles.length > 0 && (
            <section className="flex flex-col gap-2">
                <h4 className="text-sm font-semibold text-white">{title}</h4>
                <div className="flex flex-wrap items-start gap-4">{tiles}</div>
            </section>
        );
    return (
        <div className="flex flex-col gap-4">
            <p className="text-xs text-muted">
                Light spell-circle artbook (plan 0013): ten stackable layers, top-down round a player, in the {palette.name} palette. Each loop is the charge (held {LIGHT_CAST_SECONDS} s; 0.4 to 1.5 s in
                battle), the cast, the linger and a short gap. Intensity runs from 0 (the faintest everyday cast) to 1 (the strongest). Pause and scrub with Freeze and Time.
            </p>
            <MixCard layers={parseLightMix(controlString(values, 'mix'))} setValue={setValue} look={look} intensity={intensity} />
            {section('Baseline: plain light', layerTiles(false))}
            {section('With the dark behind it', layerTiles(true))}
            {section('Suggested combos', comboTiles)}
        </div>
    );
}

/** The Light spell-circle look options: ten stackable layers on a 0..1 intensity scale, plus a layer mixer. */
export const LIGHT_CIRCLES_STORY: StorybookEntry = {
    id: 'light-circles',
    name: 'Light Circles',
    description: 'Light spell-circle artbook: ten stackable layers on a 0 to 1 intensity scale, and a mixer to combine them.',
    controls: [
        {
            kind: 'select',
            id: 'option',
            label: 'Option',
            options: [
                { value: ALL, label: 'All' },
                ...LIGHT_LAYERS.map((l) => ({ value: l.id, label: l.name })),
                ...LIGHT_COMBOS.map((c) => ({ value: `combo-${c.id}`, label: `${c.name} (combo)` })),
            ],
            defaultValue: ALL,
        },
        { kind: 'range', id: 'intensity', label: 'Intensity', min: 0, max: 1, step: 0.05, defaultValue: 0.3 },
        {
            kind: 'select',
            id: 'palette',
            label: 'Palette',
            options: LIGHT_PALETTES.map((p) => ({ value: p.name, label: p.name })),
            defaultValue: LIGHT_PALETTES[0].name,
        },
        {
            kind: 'select',
            id: 'background',
            label: 'Background',
            options: [
                { value: 'dark', label: 'Darkness' },
                { value: 'ground', label: 'Lit ground' },
            ],
            defaultValue: 'dark',
        },
        { kind: 'toggle', id: 'paused', label: 'Freeze', defaultValue: false },
        { kind: 'range', id: 'at', label: 'Time', min: 0, max: Math.floor(LIGHT_LOOP_SECONDS * 20) / 20, step: 0.05, defaultValue: 1.8, unit: 's' },
        { kind: 'state', id: 'mix', defaultValue: DEFAULT_MIX },
    ],
    render,
};
