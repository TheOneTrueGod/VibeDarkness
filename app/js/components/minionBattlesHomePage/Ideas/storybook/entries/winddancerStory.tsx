import { useEffect, useId, useState, type ReactElement, type ReactNode } from 'react';
import type { FxBackground } from '../../ParticleFxPreview';
import { ART_BACKGROUNDS } from '../../fxArt/types';
import { CircleShapesSvg } from '../../fxArt/circleShapesSvg';
import { CIRCLE_LAYER_STACKS, circleFrame, circlePalette, circleShapes } from '../../../../../games/minion_battles/game/spellCircles/layeredCircle';
import { VORTEX_PLAYER_SHARE } from '../../../../../games/minion_battles/game/spellCircles/gravityVortex';
import { fxColors, type FxColors } from '../../fxColors';
import {
    WIND_CAST_SECONDS,
    WIND_CHOSEN,
    WIND_CIRCLE_COMBOS,
    WIND_CIRCLE_LAYERS,
    WIND_LOOP_SECONDS,
    WIND_MELEES,
    WIND_PALETTES,
    WIND_PARTICLES,
    WIND_PROJECTILES,
    WIND_SCENE_SIZES,
    WindCircle,
    WindLoadoutScene,
    WindMeleeScene,
    WindParticleScene,
    WindProjectileScene,
    parseWindList,
    type WindCircleLayerId,
    type WindMeleeId,
    type WindOption,
    type WindParticleId,
    type WindPalette,
    type WindProjectileId,
} from '../../fxArt/winddancerArt';
import { controlBoolean, controlNumber, controlString, type StorybookControlValues, type StorybookEntry, type StorybookSetValue } from '../storybookTypes';

const ALL = 'all';
const CHOSEN_PALETTE = WIND_PALETTES.find((p) => p.name === WIND_CHOSEN.palette) ?? WIND_PALETTES[0];
const CHOSEN_COMBO = WIND_CIRCLE_COMBOS.find((c) => c.id === WIND_CHOSEN.combo);
const TRAIL_MIXER = 'mixer';
/** Intensities the circle stack is also drawn at, side by side, so the whole scale reads at a glance. */
const STRIP = [0, 0.25, 0.5, 0.75, 1];

interface Look {
    colors: FxColors;
    background: FxBackground;
    intensity: number;
    /** Seconds into the loop to freeze at, or undefined to play. */
    at?: number;
}

/** One figure: an SVG of the given viewBox size drawn `width` wide, with a name and caption beneath. */
function WindTile({
    width,
    size,
    label,
    caption,
    action,
    selected,
    children,
}: {
    width: number;
    size: readonly [number, number];
    label?: string;
    caption?: string;
    action?: ReactNode;
    /** Chosen in the plan: ringed, with a Selected badge. */
    selected?: boolean;
    children: ReactNode;
}) {
    return (
        <figure data-classname="WindTile" data-selected={selected ? 'true' : undefined} className="flex flex-col gap-1" style={{ width }}>
            <svg
                className={`block rounded ${selected ? 'ring-2 ring-primary' : ''}`}
                width={width}
                height={(width * size[1]) / size[0]}
                viewBox={`0 0 ${size[0]} ${size[1]}`}
                role="img"
                aria-label={label ?? caption ?? 'Winddancer art'}
            >
                {children}
            </svg>
            <figcaption className="text-[11px] text-muted leading-snug">
                {selected && (
                    <>
                        <SelectedBadge />{' '}
                    </>
                )}
                {label && <span className="font-semibold text-gray-300">{label}</span>}
                {label && caption && ' · '}
                {caption}
            </figcaption>
            {action}
        </figure>
    );
}

function SelectedBadge() {
    return <span className="rounded bg-primary/20 px-1.5 py-0.5 text-[11px] font-semibold text-primary">Selected</span>;
}

function UseButton({ label, onClick }: { label: string; onClick: () => void }) {
    return (
        <button type="button" onClick={onClick} className="self-start rounded border border-border-custom px-1.5 py-0.5 text-[10px] font-semibold text-gray-300 hover:text-white">
            {label}
        </button>
    );
}

function ToggleRow<Id extends string>({
    title,
    options,
    picked,
    onToggle,
}: {
    title: string;
    options: readonly WindOption<Id>[];
    picked: readonly Id[];
    onToggle: (id: Id) => void;
}) {
    return (
        <div className="flex flex-wrap items-center gap-2">
            <span className="w-28 text-xs font-semibold text-gray-300">{title}</span>
            {options.map((o) => {
                const on = picked.includes(o.id);
                return (
                    <button
                        key={o.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => onToggle(o.id)}
                        className={`rounded border px-2 py-0.5 text-xs font-semibold transition-colors ${
                            on ? 'border-primary bg-primary text-secondary' : 'border-border-custom text-gray-300 hover:text-white'
                        }`}
                    >
                        {o.name}
                    </button>
                );
            })}
        </div>
    );
}

function PaletteRow({ palette, setValue }: { palette: WindPalette; setValue: StorybookSetValue }) {
    return (
        <div data-classname="WindPaletteRow" className="flex flex-wrap gap-2">
            {WIND_PALETTES.map((p) => (
                <button
                    key={p.name}
                    type="button"
                    aria-pressed={p.name === palette.name}
                    onClick={() => setValue('palette', p.name)}
                    className={`flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-semibold transition-colors ${
                        p.name === palette.name ? 'border-primary text-white' : 'border-border-custom text-gray-300 hover:text-white'
                    }`}
                >
                    <span className="inline-block h-3 w-3 rounded-full" style={{ background: p.primary }} />
                    <span className="inline-block h-3 w-3 rounded-full" style={{ background: p.secondary }} />
                    {p.name}
                    {p.name === WIND_CHOSEN.palette && <span className="text-[10px] text-primary">(selected)</span>}
                </button>
            ))}
        </div>
    );
}

interface Picks {
    proj: WindProjectileId;
    melee: WindMeleeId;
    layers: WindCircleLayerId[];
    fx: WindParticleId[];
}

/** The look the plan settled on: every kept projectile with every kept cut, in the chosen palette, circle and particles. */
/** Seconds the cast lingers after it lands, as in the art loop. */
const BUILT_LINGER_SECONDS = 0.8;
const BUILT_CIRCLE_RADIUS = 62;
const hexNum = (hex: string) => parseInt(hex.slice(1), 16);

/** Seconds since mount, from an animation-frame loop; frozen at `frozen` when that is given. */
function useBuiltClock(frozen: number | undefined): number {
    const [t, setT] = useState(0);
    useEffect(() => {
        if (frozen !== undefined) return;
        const start = performance.now();
        let raf = requestAnimationFrame(function loop(now) {
            setT((now - start) / 1000);
            raf = requestAnimationFrame(loop);
        });
        return () => cancelAnimationFrame(raf);
    }, [frozen]);
    return frozen ?? t;
}

/**
 * The real Eye of the storm layers (`game/spellCircles/windCircleLayers.ts`), the same shapes the battle
 * painter draws, looped like the art: charge, cast, linger, gap. A `0 0 180 180` viewBox, like `WindCircle`.
 */
function BuiltWindCircle({ colors, background, intensity, at }: { colors: FxColors; background: FxBackground; intensity: number; at?: number }): ReactElement {
    const uid = useId().replace(/:/g, '');
    const clock = useBuiltClock(at);
    const u = clock % WIND_LOOP_SECONDS;
    const charging = u < WIND_CAST_SECONDS;
    const lingering = !charging && u < WIND_CAST_SECONDS + BUILT_LINGER_SECONDS;
    if (!charging && !lingering) return <rect width={180} height={180} fill={ART_BACKGROUNDS[background]} />;
    const frame = circleFrame({
        time: clock,
        castTime: clock - (u - WIND_CAST_SECONDS),
        charge: charging ? u / WIND_CAST_SECONDS : 1,
        linger: charging ? 0 : (u - WIND_CAST_SECONDS) / BUILT_LINGER_SECONDS,
        intensity,
        radius: BUILT_CIRCLE_RADIUS,
        casterRadius: BUILT_CIRCLE_RADIUS * VORTEX_PLAYER_SHARE,
    });
    const shapes = circleShapes(CIRCLE_LAYER_STACKS.eyeOfTheStorm, frame, circlePalette(hexNum(colors.primary), hexNum(colors.secondary)));
    const cr = frame.casterRadius;
    return (
        <g>
            <rect width={180} height={180} fill={ART_BACKGROUNDS[background]} />
            <g transform="translate(90 90)">
                <CircleShapesSvg shapes={shapes.ground} uid={`${uid}a`} />
                <circle r={cr} fill="#334155" stroke="#94a3b8" strokeWidth={1} />
                <circle r={cr * 0.35} cy={-cr * 0.45} fill="#64748b" />
                <CircleShapesSvg shapes={shapes.glow} uid={`${uid}b`} />
                <CircleShapesSvg shapes={shapes.over} uid={`${uid}c`} />
            </g>
        </g>
    );
}

function ChosenCard({ look }: { look: Look }) {
    const chosenLook: Look = { ...look, colors: fxColors(CHOSEN_PALETTE) };
    const name = (options: readonly WindOption<string>[], id: string) => options.find((o) => o.id === id)?.name ?? id;
    return (
        <section data-classname="WindChosenCard" className="flex flex-col gap-3 rounded-md border border-primary/60 bg-surface-light px-4 py-3">
            <div className="flex flex-wrap items-center gap-3">
                <h4 className="text-sm font-semibold text-white">Selected look</h4>
                <SelectedBadge />
                <span className="flex items-center gap-1.5 text-xs text-gray-300">
                    <span className="inline-block h-3 w-3 rounded-full" style={{ background: CHOSEN_PALETTE.primary }} />
                    <span className="inline-block h-3 w-3 rounded-full" style={{ background: CHOSEN_PALETTE.secondary }} />
                    {CHOSEN_PALETTE.name} ({CHOSEN_PALETTE.primary} / {CHOSEN_PALETTE.secondary})
                </span>
            </div>
            <p className="text-xs text-muted">
                The picks from plan 0014: the {CHOSEN_PALETTE.name} palette, {WIND_CHOSEN.projectiles.map((id) => name(WIND_PROJECTILES, id)).join(' and ')} for projectiles, every melee cut (
                {WIND_CHOSEN.melees.map((id) => name(WIND_MELEES, id)).join(', ')}), the {CHOSEN_COMBO?.name ?? WIND_CHOSEN.combo} circle and{' '}
                {WIND_CHOSEN.particles.map((id) => name(WIND_PARTICLES, id).toLowerCase()).join(', ')} for movement. Each loadout pairs one kept projectile with one kept cut. The palette control
                does not recolour this card.
            </p>
            <div className="flex flex-wrap items-start gap-4">
                {WIND_CHOSEN.projectiles.flatMap((proj) =>
                    WIND_CHOSEN.melees.map((melee) => (
                        <WindTile key={`${proj}-${melee}`} width={300} size={WIND_SCENE_SIZES.loadout} label={`${name(WIND_PROJECTILES, proj)} + ${name(WIND_MELEES, melee)}`}>
                            <WindLoadoutScene {...chosenLook} projectile={proj} melee={melee} layers={WIND_CHOSEN.layers} particles={WIND_CHOSEN.particles} />
                        </WindTile>
                    )),
                )}
            </div>
            <div className="flex flex-wrap items-start gap-2">
                {STRIP.map((value) => (
                    <WindTile key={value} width={120} size={WIND_SCENE_SIZES.circle} caption={`${CHOSEN_COMBO?.name ?? 'Circle'} at ${value}`}>
                        <WindCircle {...chosenLook} intensity={value} layers={WIND_CHOSEN.layers} />
                    </WindTile>
                ))}
            </div>
            <div className="flex flex-wrap items-start gap-2">
                {STRIP.map((value) => (
                    <WindTile key={value} width={120} size={WIND_SCENE_SIZES.circle} caption={`In game: ${CHOSEN_COMBO?.name ?? 'Circle'} at ${value}`}>
                        <BuiltWindCircle colors={chosenLook.colors} background={chosenLook.background} intensity={value} at={chosenLook.at} />
                    </WindTile>
                ))}
            </div>
            <div className="flex flex-wrap items-start gap-2">
                <WindTile width={200} size={WIND_SCENE_SIZES.particles} caption={WIND_CHOSEN.particles.map((id) => name(WIND_PARTICLES, id)).join(', ')}>
                    <WindParticleScene {...chosenLook} particles={WIND_CHOSEN.particles} />
                </WindTile>
            </div>
        </section>
    );
}

function MixCard({ picks, setValue, look }: { picks: Picks; setValue: StorybookSetValue; look: Look }) {
    const toggleList = <Id extends string>(key: 'layers' | 'fx', options: readonly WindOption<Id>[], current: readonly Id[], id: Id) => {
        const next = current.includes(id) ? current.filter((v) => v !== id) : [...current, id];
        setValue(
            key,
            options
                .filter((o) => next.includes(o.id))
                .map((o) => o.id)
                .join(','),
        );
    };
    const [sw, sh] = WIND_SCENE_SIZES.loadout;
    return (
        <section data-classname="WindMixCard" className="flex flex-col gap-3 rounded-md border border-border-custom bg-surface-light px-4 py-3">
            <h4 className="text-sm font-semibold text-white">Mix a loadout</h4>
            <ToggleRow title="Projectile" options={WIND_PROJECTILES} picked={[picks.proj]} onToggle={(id) => setValue('proj', id)} />
            <ToggleRow title="Melee" options={WIND_MELEES} picked={[picks.melee]} onToggle={(id) => setValue('melee', id)} />
            <ToggleRow title="Circle layers" options={WIND_CIRCLE_LAYERS} picked={picks.layers} onToggle={(id) => toggleList('layers', WIND_CIRCLE_LAYERS, picks.layers, id)} />
            <ToggleRow title="Particle effects" options={WIND_PARTICLES} picked={picks.fx} onToggle={(id) => toggleList('fx', WIND_PARTICLES, picks.fx, id)} />
            <div className="flex flex-wrap items-start gap-4">
                <WindTile width={480} size={[sw, sh]} caption="The loadout: charge the circle, fire, dash in, cut">
                    <WindLoadoutScene {...look} projectile={picks.proj} melee={picks.melee} layers={picks.layers} particles={picks.fx} />
                </WindTile>
                <div className="flex flex-wrap gap-3" style={{ width: 420 }}>
                    <WindTile width={200} size={WIND_SCENE_SIZES.projectile} caption="Picked projectile">
                        <WindProjectileScene {...look} projectile={picks.proj} particles={picks.fx} />
                    </WindTile>
                    <WindTile width={200} size={WIND_SCENE_SIZES.melee} caption="Picked melee">
                        <WindMeleeScene {...look} melee={picks.melee} particles={picks.fx} />
                    </WindTile>
                    <WindTile width={200} size={WIND_SCENE_SIZES.circle} caption="Picked circle stack">
                        <WindCircle {...look} layers={picks.layers} />
                    </WindTile>
                    <WindTile width={200} size={WIND_SCENE_SIZES.particles} caption="Picked particle effects">
                        <WindParticleScene {...look} particles={picks.fx} />
                    </WindTile>
                </div>
            </div>
            <div className="flex flex-wrap gap-2">
                {STRIP.map((value) => (
                    <WindTile key={value} width={120} size={WIND_SCENE_SIZES.circle} caption={`intensity ${value}`}>
                        <WindCircle {...look} intensity={value} layers={picks.layers} />
                    </WindTile>
                ))}
            </div>
        </section>
    );
}

function render(values: StorybookControlValues, setValue: StorybookSetValue) {
    const section = controlString(values, 'section');
    const palette = WIND_PALETTES.find((p) => p.name === controlString(values, 'palette')) ?? WIND_PALETTES[0];
    const look: Look = {
        colors: fxColors(palette),
        background: controlString(values, 'background') as FxBackground,
        intensity: controlNumber(values, 'intensity'),
        at: controlBoolean(values, 'paused') ? controlNumber(values, 'at') : undefined,
    };
    const picks: Picks = {
        proj: parseWindList(controlString(values, 'proj'), WIND_PROJECTILES)[0] ?? WIND_PROJECTILES[0].id,
        melee: parseWindList(controlString(values, 'melee'), WIND_MELEES)[0] ?? WIND_MELEES[0].id,
        layers: parseWindList(controlString(values, 'layers'), WIND_CIRCLE_LAYERS),
        fx: parseWindList(controlString(values, 'fx'), WIND_PARTICLES),
    };
    const trailParticles = controlString(values, 'trail') === TRAIL_MIXER ? picks.fx : undefined;
    const show = (id: string) => section === ALL || section === id;
    const block = (id: string, title: string, tiles: ReactElement[]) =>
        show(id) && (
            <section className="flex flex-col gap-2">
                <h4 className="text-sm font-semibold text-white">{title}</h4>
                <div className="flex flex-wrap items-start gap-4">{tiles}</div>
            </section>
        );
    const projectileTiles = WIND_PROJECTILES.map((o) => (
        <WindTile key={o.id} selected={WIND_CHOSEN.projectiles.includes(o.id)} width={208} size={WIND_SCENE_SIZES.projectile} label={o.name} caption={o.caption} action={<UseButton label="Use in mixer" onClick={() => setValue('proj', o.id)} />}>
            <WindProjectileScene {...look} projectile={o.id} particles={trailParticles} />
        </WindTile>
    ));
    const meleeTiles = WIND_MELEES.map((o) => (
        <WindTile key={o.id} selected={WIND_CHOSEN.melees.includes(o.id)} width={208} size={WIND_SCENE_SIZES.melee} label={o.name} caption={o.caption} action={<UseButton label="Use in mixer" onClick={() => setValue('melee', o.id)} />}>
            <WindMeleeScene {...look} melee={o.id} particles={trailParticles} />
        </WindTile>
    ));
    const layerTiles = WIND_CIRCLE_LAYERS.map((o) => (
        <WindTile
            key={o.id}
            width={208}
            size={WIND_SCENE_SIZES.circle}
            label={o.name}
            caption={`${WIND_CHOSEN.layers.includes(o.id) ? 'In the selected stack. ' : ''}0: ${o.low}; 1: ${o.high}`}
        >
            <WindCircle {...look} layers={[o.id]} />
        </WindTile>
    ));
    const comboTiles = WIND_CIRCLE_COMBOS.map((c) => (
        <WindTile
            key={c.id}
            selected={c.id === WIND_CHOSEN.combo}
            width={208}
            size={WIND_SCENE_SIZES.circle}
            label={c.name}
            caption={c.caption}
            action={<UseButton label="Use in mixer" onClick={() => setValue('layers', c.layers.join(','))} />}
        >
            <WindCircle {...look} layers={c.layers} />
        </WindTile>
    ));
    const particleTiles = WIND_PARTICLES.map((o) => (
        <WindTile key={o.id} selected={WIND_CHOSEN.particles.includes(o.id)} width={208} size={WIND_SCENE_SIZES.particles} label={o.name} caption={o.caption}>
            <WindParticleScene {...look} particles={[o.id]} />
        </WindTile>
    ));
    return (
        <div className="flex flex-col gap-4">
            <p className="text-xs text-muted">
                Winddancer core look artbook (plan 0014), in the {palette.name} palette: projectiles, melee cuts, spell-circle layers and particle effects, each built to combine with the others.
                Every scene loops every {WIND_LOOP_SECONDS.toFixed(1)} s (a circle casts at {WIND_CAST_SECONDS} s). Intensity runs from 0 (the faintest everyday cast) to 1 (the strongest). Pause and
                scrub with Freeze and Time.
            </p>
            <PaletteRow palette={palette} setValue={setValue} />
            {show('chosen') && <ChosenCard look={look} />}
            {show('mixer') && <MixCard picks={picks} setValue={setValue} look={look} />}
            {block('projectiles', 'Projectiles', projectileTiles)}
            {block('melee', 'Melee', meleeTiles)}
            {block('circles', 'Spell circle layers', layerTiles)}
            {block('circles', 'Suggested combos', comboTiles)}
            {block('particles', 'Particle effects', particleTiles)}
        </div>
    );
}

/** The Winddancer core look artbook: projectiles, melee cuts, spell-circle layers and particle effects, plus a loadout mixer. */
export const WINDDANCER_STORY: StorybookEntry = {
    id: 'winddancer',
    name: 'Winddancer',
    description:
        'Winddancer core look artbook (plan 0014): the selected look (Highland, Eye of the storm, breeze lines) as loadouts, then every option with the selected ones marked, and a mixer to combine them.',
    controls: [
        {
            kind: 'select',
            id: 'section',
            label: 'Section',
            options: [
                { value: ALL, label: 'All' },
                { value: 'chosen', label: 'Selected look' },
                { value: 'mixer', label: 'Mixer' },
                { value: 'projectiles', label: 'Projectiles' },
                { value: 'melee', label: 'Melee' },
                { value: 'circles', label: 'Circles' },
                { value: 'particles', label: 'Particles' },
            ],
            defaultValue: ALL,
        },
        { kind: 'select', id: 'palette', label: 'Palette', options: WIND_PALETTES.map((p) => ({ value: p.name, label: p.name })), defaultValue: CHOSEN_PALETTE.name },
        { kind: 'range', id: 'intensity', label: 'Intensity', min: 0, max: 1, step: 0.05, defaultValue: 0.3 },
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
        {
            kind: 'select',
            id: 'trail',
            label: 'Trail particles',
            options: [
                { value: 'default', label: "Each option's own" },
                { value: TRAIL_MIXER, label: "The mixer's picks" },
            ],
            defaultValue: TRAIL_MIXER,
        },
        { kind: 'toggle', id: 'paused', label: 'Freeze', defaultValue: false },
        { kind: 'range', id: 'at', label: 'Time', min: 0, max: Math.floor(WIND_LOOP_SECONDS * 20) / 20, step: 0.05, defaultValue: 1.8, unit: 's' },
        { kind: 'state', id: 'proj', defaultValue: WIND_CHOSEN.projectiles[0] },
        { kind: 'state', id: 'melee', defaultValue: WIND_CHOSEN.melees[0] },
        { kind: 'state', id: 'layers', defaultValue: WIND_CHOSEN.layers.join(',') },
        { kind: 'state', id: 'fx', defaultValue: WIND_CHOSEN.particles.join(',') },
    ],
    render,
};
