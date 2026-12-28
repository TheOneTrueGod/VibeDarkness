import React, { useContext, useState } from 'react';
import { CARD_STYLES, getCardStyle, StyledCard, type CardStyleDef } from '../../bottomBar/islands/abilityCardStyles';
import { CORE_SKINS, CoreContext, getCoreSkin, LIGHT_CORE, type CoreSkin } from '../../bottomBar/islands/coreSkins';
import { getIslandChrome, IslandPanel, ISLAND_CHROMES, type IslandChromeDef } from '../../bottomBar/islands/islandChrome';
import { getHeroPlace, getIslandLayout, HERO_PLACES, ISLAND_LAYOUTS, PICKED_HERO_PLACE, type HeroPlace, type IslandLayoutDef } from '../../bottomBar/islands/islandLayouts';
import {
    DEFAULT_HERO,
    heroOf,
    ITEM_PRESETS,
    loadoutOf,
    mapWidthFor,
    MAX_BUFFS,
    MAX_CONSUMABLES,
    MAX_RESOURCES,
    MAX_UTILITIES,
    MAX_WEAPONS,
    TODAY_COUNTS,
    WEAPON_PRESETS,
    type HeroOptions,
    type Loadout,
    type LoadoutCounts,
    type LoadoutPreset,
    type TurnTone,
} from '../../bottomBar/islands/islandModel';
import { IslandScreen, type ScreenParts } from '../../bottomBar/islands/IslandScreen';
import { getResourceSpot, RESOURCE_SPOTS, type ResourceSpot } from '../../bottomBar/islands/ResourceStrip';
import { controlBoolean, controlNumber, controlString, type StorybookEntry } from '../storybookTypes';

const VIEWS = [
    { id: 'mix', label: 'Mix and match' },
    { id: 'cores', label: 'All cores' },
    { id: 'bars', label: 'One, two and three resources' },
    { id: 'layouts', label: 'All layouts, this frame' },
    { id: 'frames', label: 'All frames, this layout' },
    { id: 'cards', label: 'All cards, this layout' },
] as const;
type ViewId = (typeof VIEWS)[number]['id'];

const RESOURCE_COUNTS = [
    { count: 1, title: 'One resource', note: 'The left half' },
    { count: 2, title: 'Two resources', note: 'Half each. The second is Reflex, which comes with Reactions' },
    { count: 3, title: 'Three resources', note: 'A third each. No hero has three yet, so the last one is a stand-in' },
];

const MIX_H = 290;
const LIST_H = 230;
/** What was picked for the build: the mixer starts on it. */
const PICKED = { layout: 'dock', frame: 'lantern', card: 'hex' } as const;
/** The card with one use left and one coming back. */
const SWATCH_CARD_INDEX = 2;
/** Width the thumbnails are laid out at: every slot of every layout fits. */
const THUMB_LAYOUT_W = 1240;
const THUMB_SCALE = 0.14;

interface Setup {
    layout: IslandLayoutDef;
    chrome: IslandChromeDef;
    card: CardStyleDef;
    loadout: Loadout;
    core: CoreSkin;
    resourceSpot: ResourceSpot;
    heroPlace: HeroPlace;
    hero: HeroOptions;
    tone: TurnTone;
    windowPx: number;
    parts: ScreenParts;
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
    return (
        <button
            type="button"
            aria-pressed={on}
            onClick={onClick}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${on ? 'border-primary bg-primary/20 text-white' : 'border-border-custom text-gray-300 hover:border-gray-400 hover:text-white'}`}
        >
            {children}
        </button>
    );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-gray-400">{label}</span>
            <div className="flex flex-wrap items-center gap-2">{children}</div>
        </div>
    );
}

/** A picker tile. Not a button: what it previews has buttons of its own. */
function Swatch({ on, label, onPick, children }: { on: boolean; label: string; onPick: () => void; children: React.ReactNode }) {
    return (
        <div
            role="radio"
            aria-checked={on}
            aria-label={label}
            tabIndex={0}
            onClick={onPick}
            onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onPick();
                }
            }}
            className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-md border-2 p-2 ${on ? 'border-primary bg-primary/10' : 'border-transparent bg-black/20 hover:border-gray-500'}`}
        >
            {children}
            <span className={`text-xs font-semibold ${on ? 'text-white' : 'text-gray-300'}`}>{label}</span>
        </div>
    );
}

function LayoutThumb({ layout, setup }: { layout: IslandLayoutDef; setup: Setup }) {
    return (
        <div className="pointer-events-none relative overflow-hidden" style={{ width: THUMB_LAYOUT_W * THUMB_SCALE, height: 34 }} inert>
            <div className="absolute bottom-0 left-0 origin-bottom-left" style={{ width: THUMB_LAYOUT_W, transform: `scale(${THUMB_SCALE})` }}>
                <layout.Render loadout={setup.loadout} hero={heroOf({ ...setup.hero, core: setup.core })} tone={setup.tone} chrome={setup.chrome} card={setup.card} resourceSpot={setup.resourceSpot} heroPlace={setup.heroPlace} />
            </div>
        </div>
    );
}

function FitNote({ needs, windowPx }: { needs: number | null; windowPx: number }) {
    if (needs === null) return null;
    const fits = needs <= windowPx;
    return (
        <span className={fits ? 'text-emerald-300' : 'text-red-300'}>
            {fits ? `Fits. Needs a ${needs} px window or wider, whatever the slots hold.` : `Too wide by ${needs - windowPx} px. Needs a ${needs} px window.`}
        </span>
    );
}

function Screen({ setup, height }: { setup: Setup; height: number }) {
    const [needs, setNeeds] = useState<number | null>(null);
    return (
        <CoreContext.Provider value={setup.core}>
            <div className="flex flex-col gap-1.5">
                <IslandScreen {...setup} hero={heroOf({ ...setup.hero, core: setup.core })} height={height} onMinWindow={setNeeds} />
                <p className="text-xs text-gray-400"><FitNote needs={needs} windowPx={setup.windowPx} /></p>
            </div>
        </CoreContext.Provider>
    );
}

/** The core's theme colours, as the game has them. */
function CoreColors({ core }: { core: CoreSkin }) {
    const { primary, secondary, source } = core.theme;
    const swatch = (color: string, label: string) => (
        <span className="flex items-center gap-1"><span className="h-3 w-3 rounded-sm border border-white/30" style={{ backgroundColor: color }} />{label} {color}</span>
    );
    return <span className="inline-flex items-center gap-3">{swatch(primary, 'Primary')}{source.secondary ? swatch(secondary, 'Secondary') : 'No secondary'}</span>;
}

/** Says so when a dropdown has nothing to change in what is picked. */
function SetupNotes({ setup }: { setup: Setup }) {
    const notes = [
        ...(setup.chrome.id !== 'lantern' && setup.core !== LIGHT_CORE ? ['Only Lantern Light takes the core\'s colours.'] : []),
        ...(setup.layout.id !== 'dock' ? ['Only One Dock can move the resource bar and the hero.'] : []),
    ];
    return notes.length > 0 ? <p className="text-xs text-amber-300">{notes.join(' ')}</p> : null;
}

/** A preset is on when every count it sets matches. */
function presetOn(preset: LoadoutPreset, counts: LoadoutCounts): boolean {
    return (Object.keys(preset.counts) as (keyof LoadoutCounts)[]).every((k) => preset.counts[k] === counts[k]);
}

function MixAndMatch({ setup, counts, onSet }: { setup: Setup; counts: LoadoutCounts; onSet: (patch: Record<string, string | number>) => void }) {
    const { hand } = useContext(CoreContext);
    const presets = (list: readonly LoadoutPreset[]) =>
        list.map((p) => <Chip key={p.id} on={presetOn(p, counts)} onClick={() => onSet({ ...p.counts })}>{p.label}</Chip>);
    return (
        <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-x-8 gap-y-3">
                <Group label="Weapons">{presets(WEAPON_PRESETS)}</Group>
                <Group label="Items">{presets(ITEM_PRESETS)}</Group>
            </div>
            {/* Stays in view while you go through the pickers under it. */}
            <div className="sticky -top-4 z-10 flex flex-col gap-1 bg-surface py-2">
                <h4 className="text-sm font-semibold text-gray-100">
                    {setup.core.name}: {setup.layout.code} {setup.layout.name} in {setup.chrome.name}, with {setup.card.name} abilities
                </h4>
                <p className="text-xs text-gray-400"><CoreColors core={setup.core} /></p>
                <SetupNotes setup={setup} />
                <Screen setup={setup} height={MIX_H} />
                <p className="text-xs text-gray-400">
                    Click the ground: the Terrain tab opens. Then use any card or item: the log&apos;s tab counts the new lines.
                </p>
            </div>
            <Group label="Layout">
                {ISLAND_LAYOUTS.map((l) => (
                    <Swatch key={l.id} on={l.id === setup.layout.id} label={`${l.code} ${l.name}`} onPick={() => onSet({ layout: l.id })}>
                        <LayoutThumb layout={l} setup={setup} />
                    </Swatch>
                ))}
            </Group>
            <Group label="Ability card">
                {CARD_STYLES.map((c) => (
                    <Swatch key={c.id} on={c.id === setup.card.id} label={c.name} onPick={() => onSet({ card: c.id })}>
                        <div className="flex h-[92px] items-center"><StyledCard style={c} sample={hand[SWATCH_CARD_INDEX]!} /></div>
                    </Swatch>
                ))}
            </Group>
            <Group label="Frame">
                {ISLAND_CHROMES.map((c) => (
                    <Swatch key={c.id} on={c.id === setup.chrome.id} label={c.name} onPick={() => onSet({ frame: c.id })}>
                        <div className="bg-[#22402b] p-3"><IslandPanel chrome={c} tone={setup.tone}><div className="h-9 w-[70px]" /></IslandPanel></div>
                    </Swatch>
                ))}
            </Group>
        </div>
    );
}

function Listed({ title, note, picked, onPick, children }: { title: string; note: React.ReactNode; picked: boolean; onPick: () => void; children: React.ReactNode }) {
    return (
        <section className="flex flex-col gap-1.5">
            <div className="flex items-center gap-3">
                <h4 className="text-sm font-semibold text-gray-100">{title}</h4>
                <span className="text-xs text-gray-400">{note}</span>
                <Chip on={picked} onClick={onPick}>{picked ? 'In the mixer' : 'Use in the mixer'}</Chip>
            </div>
            {children}
        </section>
    );
}

/** Plan 0019: six layouts grown from Floating Islands, eight frames, eight ability cards, every core, and a mixer for them. */
export const ISLAND_BAR_STORY: StorybookEntry = {
    id: 'island-bar',
    name: 'Island Bar Mixer',
    description:
        'The battle\'s new bottom bar, for every core. It starts on what was picked: One Dock, Lantern Light and Hex Rune. Proposals only, nothing here is in the game. The controls below pick the core, where its resource bar and the hero go, and the rest. The core sets the frame\'s colours, the resource and the sample abilities. E.g. ?core=storm&hero=inside, ?view=cores, ?view=bars, ?layout=crest&frame=iron&card=fullart&weapons=3&utilities=2&consumables=4.',
    planId: '0019',
    controls: [
        { kind: 'state', id: 'view', defaultValue: 'mix' },
        { kind: 'select', id: 'core', label: 'Core', options: CORE_SKINS.map((c) => ({ value: c.id, label: c.name })), defaultValue: LIGHT_CORE.id },
        { kind: 'select', id: 'resourcebar', label: 'Resource bar', options: RESOURCE_SPOTS.map((s) => ({ value: s.id, label: s.name })), defaultValue: RESOURCE_SPOTS[0]!.id },
        { kind: 'select', id: 'hero', label: 'Hero', options: HERO_PLACES.map((p) => ({ value: p.id, label: p.name })), defaultValue: PICKED_HERO_PLACE },
        { kind: 'select', id: 'layout', label: 'Layout', options: ISLAND_LAYOUTS.map((l) => ({ value: l.id, label: `${l.code} ${l.name}` })), defaultValue: PICKED.layout },
        { kind: 'select', id: 'frame', label: 'Frame', options: ISLAND_CHROMES.map((c, i) => ({ value: c.id, label: `${i + 1}. ${c.name}` })), defaultValue: PICKED.frame },
        { kind: 'select', id: 'card', label: 'Ability card', options: CARD_STYLES.map((c, i) => ({ value: c.id, label: `${i + 1}. ${c.name}` })), defaultValue: PICKED.card },
        { kind: 'range', id: 'weapons', label: 'Weapons', min: 1, max: MAX_WEAPONS, defaultValue: TODAY_COUNTS.weapons },
        { kind: 'range', id: 'utilities', label: 'Utility items', min: 0, max: MAX_UTILITIES, defaultValue: TODAY_COUNTS.utilities },
        { kind: 'range', id: 'consumables', label: 'Consumables', min: 0, max: MAX_CONSUMABLES, defaultValue: TODAY_COUNTS.consumables },
        { kind: 'range', id: 'hp', label: 'Health', min: 0, max: 100, defaultValue: DEFAULT_HERO.hpPercent, unit: '%' },
        { kind: 'range', id: 'buffs', label: 'Buffs', min: 0, max: MAX_BUFFS, defaultValue: DEFAULT_HERO.buffCount },
        { kind: 'range', id: 'resources', label: 'Resources', min: 0, max: MAX_RESOURCES, defaultValue: DEFAULT_HERO.resourceCount },
        { kind: 'toggle', id: 'hurt', label: 'Shield and injury', defaultValue: false },
        { kind: 'toggle', id: 'waiting', label: 'Not your turn', defaultValue: false },
        {
            kind: 'select',
            id: 'window',
            label: 'Window width',
            options: [1280, 1366, 1440, 1536, 1600].map((px) => ({ value: String(px), label: px === 1600 ? '1600 px or wider' : `${px} px` })),
            defaultValue: '1536',
        },
        {
            kind: 'select',
            id: 'parts',
            label: 'Show',
            options: [
                { value: 'right', label: 'Battlefield and right column' },
                { value: 'all', label: 'Whole screen' },
                { value: 'map', label: 'Battlefield only' },
            ],
            defaultValue: 'right',
        },
    ],
    render: (values, setValue, setValues) => {
        const view = VIEWS.find((v) => v.id === controlString(values, 'view'))?.id ?? ('mix' as ViewId);
        const counts: LoadoutCounts = {
            weapons: controlNumber(values, 'weapons'),
            utilities: controlNumber(values, 'utilities'),
            consumables: controlNumber(values, 'consumables'),
        };
        const hurt = controlBoolean(values, 'hurt');
        const setup: Setup = {
            layout: getIslandLayout(controlString(values, 'layout')),
            chrome: getIslandChrome(controlString(values, 'frame')),
            card: getCardStyle(controlString(values, 'card')),
            loadout: loadoutOf(counts),
            core: getCoreSkin(controlString(values, 'core')),
            resourceSpot: getResourceSpot(controlString(values, 'resourcebar')),
            heroPlace: getHeroPlace(controlString(values, 'hero')),
            hero: {
                hpPercent: controlNumber(values, 'hp'),
                buffCount: controlNumber(values, 'buffs'),
                resourceCount: controlNumber(values, 'resources'),
                ...(hurt ? { shield: 12, injury: 14 } : {}),
            },
            tone: controlBoolean(values, 'waiting') ? 'waiting' : 'yours',
            windowPx: Number(controlString(values, 'window')),
            parts: controlString(values, 'parts') as ScreenParts,
        };
        return (
            <CoreContext.Provider value={setup.core}>
                <div className="flex flex-col gap-4" style={{ minWidth: mapWidthFor(setup.windowPx) }}>
                    <div className="flex gap-2" role="group" aria-label="View">
                        {VIEWS.map((v) => <Chip key={v.id} on={v.id === view} onClick={() => setValue('view', v.id)}>{v.label}</Chip>)}
                    </div>
                    {view === 'mix' && <MixAndMatch setup={setup} counts={counts} onSet={setValues} />}
                    {view === 'cores' &&
                        CORE_SKINS.map((c) => (
                            <Listed key={c.id} title={c.name} note={<CoreColors core={c} />} picked={c === setup.core} onPick={() => setValues({ core: c.id, view: 'mix' })}>
                                <Screen setup={{ ...setup, core: c }} height={LIST_H} />
                            </Listed>
                        ))}
                    {view === 'bars' &&
                        RESOURCE_COUNTS.map(({ count, title, note }) => (
                            <Listed key={count} title={title} note={note} picked={count === setup.hero.resourceCount} onPick={() => setValues({ resources: count, view: 'mix' })}>
                                <Screen setup={{ ...setup, hero: { ...setup.hero, resourceCount: count } }} height={LIST_H} />
                            </Listed>
                        ))}
                    {view === 'layouts' &&
                        ISLAND_LAYOUTS.map((l) => (
                            <Listed key={l.id} title={`${l.code} ${l.name}`} note={l.idea} picked={l.id === setup.layout.id} onPick={() => setValues({ layout: l.id, view: 'mix' })}>
                                <Screen setup={{ ...setup, layout: l }} height={LIST_H} />
                            </Listed>
                        ))}
                    {view === 'cards' &&
                        CARD_STYLES.map((c, i) => (
                            <Listed key={c.id} title={`${i + 1}. ${c.name}`} note={`${c.look}. ${c.risk}`} picked={c.id === setup.card.id} onPick={() => setValues({ card: c.id, view: 'mix' })}>
                                <Screen setup={{ ...setup, card: c }} height={LIST_H} />
                            </Listed>
                        ))}
                    {view === 'frames' &&
                        ISLAND_CHROMES.map((c) => (
                            <Listed key={c.id} title={c.name} note={`${c.look}. ${c.risk}`} picked={c.id === setup.chrome.id} onPick={() => setValues({ frame: c.id, view: 'mix' })}>
                                <Screen setup={{ ...setup, chrome: c }} height={LIST_H} />
                            </Listed>
                        ))}
                </div>
            </CoreContext.Provider>
        );
    },
};
