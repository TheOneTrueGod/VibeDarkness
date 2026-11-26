import { FxArtTile, FxStyleSheet, type FxBackground } from '../../ParticleFxPreview';
import { GRAVITY_CIRCLE_OPTIONS, GRAVITY_PALETTES } from '../../fxArt/gravityArt';
import { FxStageTile, getFxStage } from '../../fxStages';
import { controlString, type StorybookControlValues, type StorybookEntry } from '../storybookTypes';

const ALL = 'all';

function render(values: StorybookControlValues) {
    const optionFilter = controlString(values, 'option');
    const palette = GRAVITY_PALETTES.find((p) => p.name === controlString(values, 'palette')) ?? GRAVITY_PALETTES[0];
    const background = controlString(values, 'background') as FxBackground;
    const options = GRAVITY_CIRCLE_OPTIONS.filter((o) => optionFilter === ALL || o.id === optionFilter);
    return (
        <div className="flex flex-col gap-4">
            <FxStyleSheet />
            <p className="text-xs text-muted">
                Gravity spell-circle artbook (plan 0012): each option as a light cast and a heavy cast, in the {palette.name} palette. Vortex also has in-game previews on the real battle renderers.
            </p>
            {options.map((o) => (
                <section key={o.id} className="flex flex-col gap-2">
                    <h4 className="text-sm font-semibold text-white">{o.name}</h4>
                    <div className="flex flex-wrap items-start gap-4">
                        {(['light', 'heavy'] as const).map((w) => (
                            <FxArtTile key={w} id={`grav-${o.id}-${w}`} palette={palette} background={background} scale={1.5} />
                        ))}
                    </div>
                    {(['light', 'locus', 'heavy'] as const)
                        .map((w) => `grav-${o.id}-${w}`)
                        .filter((id) => getFxStage(id))
                        .map((id) => (
                            <FxStageTile key={`${id}-stage`} id={id} palette={palette} ground={background} />
                        ))}
                </section>
            ))}
        </div>
    );
}

/** The Gravity spell-circle look options: five particle effects, each light and heavy. */
export const GRAVITY_CIRCLES_STORY: StorybookEntry = {
    id: 'gravity-circles',
    name: 'Gravity Circles',
    description: 'Gravity spell-circle artbook: five particle-effect options, each as a light and a heavy cast.',
    controls: [
        {
            kind: 'select',
            id: 'option',
            label: 'Option',
            options: [{ value: ALL, label: 'All' }, ...GRAVITY_CIRCLE_OPTIONS.map((o) => ({ value: o.id, label: o.name }))],
            defaultValue: ALL,
        },
        {
            kind: 'select',
            id: 'palette',
            label: 'Palette',
            options: GRAVITY_PALETTES.map((p) => ({ value: p.name, label: p.name })),
            defaultValue: GRAVITY_PALETTES[0].name,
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
