import { FxArtTile, FxStyleSheet, type FxBackground } from '../../ParticleFxPreview';
import { GRAVITY_PALETTES } from '../../fxArt/gravityArt';
import { SINGULARITY_LOOK_OPTIONS } from '../../fxArt/singularityArt';
import { FxStageTile } from '../../fxStages';
import { controlString, type StorybookControlValues, type StorybookEntry } from '../storybookTypes';

const ALL = 'all';
/** Starfall: the spell circle's chosen pair, so it leads. */
const PALETTES = [...GRAVITY_PALETTES].sort((a, b) => (a.name === 'Starfall' ? -1 : b.name === 'Starfall' ? 1 : 0));

function render(values: StorybookControlValues) {
    const lookFilter = controlString(values, 'look');
    const palette = PALETTES.find((p) => p.name === controlString(values, 'palette')) ?? PALETTES[0];
    const background = controlString(values, 'background') as FxBackground;
    const looks = SINGULARITY_LOOK_OPTIONS.filter((o) => lookFilter === ALL || o.id === lookFilter);
    return (
        <div className="flex flex-col gap-4">
            <FxStyleSheet />
            <p className="text-xs text-muted">
                Singularity (0907) artbook (plan 0015): the micro black hole in four looks, each playing the whole cast at battle scale in the {palette.name} palette.
            </p>
            <div className="flex flex-wrap items-start gap-4">
                {looks.map((o) => (
                    <FxArtTile key={o.id} id={`singularity-${o.id}`} palette={palette} background={background} scale={1.5} />
                ))}
            </div>
            {(lookFilter === ALL || lookFilter === 'orb') && (
                <div className="flex flex-wrap items-start gap-4">
                    <FxStageTile id="singularity-orb-ingame" palette={palette} ground={background} />
                    <FxStageTile id="singularity-orb-preaimed" palette={palette} ground={background} />
                </div>
            )}
        </div>
    );
}

/** Singularity (0907): four looks for the micro black hole projectile. */
export const SINGULARITY_STORY: StorybookEntry = {
    id: 'singularity',
    name: 'Singularity',
    description: 'Singularity artbook: four looks for the Gravity micro black hole projectile.',
    controls: [
        {
            kind: 'select',
            id: 'look',
            label: 'Look',
            options: [{ value: ALL, label: 'All' }, ...SINGULARITY_LOOK_OPTIONS.map((o) => ({ value: o.id, label: o.name }))],
            defaultValue: ALL,
        },
        {
            kind: 'select',
            id: 'palette',
            label: 'Palette',
            options: PALETTES.map((p) => ({ value: p.name, label: p.name })),
            defaultValue: PALETTES[0].name,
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
    ],
    render,
};
