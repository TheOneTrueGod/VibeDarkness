import { useRef, type ReactNode } from 'react';
import { EffectStage, makeStageUnit as makeUnit } from '../../effectStage/EffectStage';
import { EventBus } from '../../../../../games/minion_battles/game/EventBus';
import type { EngineContext } from '../../../../../games/minion_battles/game/EngineContext';
import { DarknessLevel } from '../../../../../games/minion_battles/game/darknessLevels';
import { syncDarknessNeedles } from '../../../../../games/minion_battles/game/GameRenderer/renderers/darknessNeedleVisual';
import {
    DARKNESS_CORRUPTION_LOOKS,
    type DarknessCorruptionLook,
} from '../../../../../games/minion_battles/game/units/darknessCorruptionLook';
import { createDamageTakenEffect } from '../../../../../games/minion_battles/game/createDamageTakenEffect';
import type { Effect } from '../../../../../games/minion_battles/game/effects/Effect';
import {
    createSpellCircleEffect,
    listSpellCircleStyles,
} from '../../../../../games/minion_battles/game/spellCircles/spellCircles';
import {
    controlBoolean,
    controlString,
    type StorybookControlValues,
    type StorybookEntry,
    type StorybookSetValue,
} from '../storybookTypes';

type LookId = keyof typeof DARKNESS_CORRUPTION_LOOKS;
const LOOK_IDS = Object.keys(DARKNESS_CORRUPTION_LOOKS) as LookId[];
const SPELL_CIRCLE_STYLE_IDS = listSpellCircleStyles().map((s) => s.id);

interface DarknessProps {
    look: DarknessCorruptionLook;
    paused: boolean;
    /** Ring fill (0-1) held while paused. */
    fill: number;
}

/** The real corruption tick on one player in full darkness; while paused the ring holds at `fill`. */
function DarknessCorruptionPreview(props: DarknessProps) {
    const propsRef = useRef(props);
    propsRef.current = props;
    return (
        <EffectStage
            isPaused={() => propsRef.current.paused}
            makeScene={() => {
                const hero = makeUnit('hero', 'player', 'p1', 'player');
                const eventBus = new EventBus();
                const engine = { getLightLevelAt: () => DarknessLevel.FULL_DARKNESS, eventBus } as unknown as EngineContext;
                const effects: Effect[] = [];
                eventBus.on('damage_taken', (ev) =>
                    createDamageTakenEffect(
                        {
                            addEffect: (fx) => effects.push(fx),
                            generateRandomInteger: (a, b) => a + Math.floor(Math.random() * (b - a + 1)),
                            getUnit: (id) => (id === hero.id ? hero : undefined),
                        },
                        ev,
                    ),
                );
                return {
                    hero,
                    effects,
                    tick(dt, paused) {
                        if (paused) {
                            hero.corruptionProgress = propsRef.current.fill;
                            hero.darknessStrikeElapsed = null;
                            return;
                        }
                        hero.tickDarknessCorruption(dt, engine);
                        hero.hp = hero.maxHp;
                    },
                    decorateHero(visual, wallSeconds) {
                        syncDarknessNeedles(visual, hero, wallSeconds, propsRef.current.look);
                    },
                };
            }}
        />
    );
}

interface SpellCircleProps {
    style: string;
    /** Seconds from the circle appearing to the cast landing. */
    castSeconds: number;
    /** 0..1, for styles that read it (Gravity, Light). */
    intensity: number;
    paused: boolean;
}

/** Pause between one circle finishing and the next starting. */
const SPELL_CIRCLE_GAP_SECONDS = 0.5;

/** A spell circle on a casting player, started again each time it finishes. Holds while paused, as in battle. */
function SpellCirclePreview(props: SpellCircleProps) {
    const propsRef = useRef(props);
    propsRef.current = props;
    return (
        <EffectStage
            isPaused={() => propsRef.current.paused}
            makeScene={() => {
                const hero = makeUnit('hero', 'player', 'p1', 'player');
                const effects: Effect[] = [];
                let gap = 0;
                return {
                    hero,
                    effects,
                    tick(dt, paused) {
                        if (paused || effects.length > 0) return;
                        gap -= dt;
                        if (gap > 0) return;
                        gap = SPELL_CIRCLE_GAP_SECONDS;
                        const { style, castSeconds, intensity } = propsRef.current;
                        const circle = createSpellCircleEffect(hero, { style, intensity }, { castSeconds, abilityId: 'storybook' });
                        if (circle) effects.push(circle);
                    },
                };
            }}
        />
    );
}

const INPUT_CLASS =
    'rounded border border-border-custom bg-dark-900 px-2 py-1 text-sm text-white focus:border-primary focus:outline-none';
const LABEL_CLASS = 'flex items-center gap-2 text-xs text-muted';

const DEFAULT_LOOK: LookId = 'rupture';
const DEFAULT_FILL_PERCENT = 60;
const DEFAULT_WINDUP_SECONDS = 1;
const DEFAULT_CIRCLE_INTENSITY = 0.3;

/** A `state` control value as a number in `[min, max]`, or `fallback` when blank or not a number. */
function stateNumber(values: StorybookControlValues, id: string, fallback: number, min: number, max: number): number {
    const raw = controlString(values, id).trim();
    const n = Number(raw);
    return raw === '' || !Number.isFinite(n) ? fallback : Math.min(max, Math.max(min, n));
}

/** One effect on the Effects page: a titled card with the effect's own controls on its title row. */
function EffectCard({ title, description, controls, children }: { title: string; description: string; controls?: ReactNode; children: ReactNode }) {
    return (
        <section className="flex flex-col gap-3 rounded-lg border border-border-custom bg-dark-900/40 p-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <h3 className="text-base font-semibold text-white">{title}</h3>
                {controls}
            </div>
            <p className="text-sm text-muted">{description}</p>
            {children}
        </section>
    );
}

function DarknessCard({ values, setValue }: { values: StorybookControlValues; setValue: StorybookSetValue }) {
    const raw = controlString(values, 'look') as LookId;
    const lookId: LookId = LOOK_IDS.includes(raw) ? raw : DEFAULT_LOOK;
    const fill = stateNumber(values, 'fill', DEFAULT_FILL_PERCENT, 0, 100);
    return (
        <EffectCard
            title="Darkness damage"
            description="The needle ring, ground pool and hit on a player in full darkness. Fill sets where the ring holds while paused."
            controls={
                <>
                    <label className={LABEL_CLASS}>
                        Look
                        <select value={lookId} onChange={(e) => setValue('look', e.target.value)} className={INPUT_CLASS}>
                            {LOOK_IDS.map((id) => (
                                <option key={id} value={id}>
                                    {id}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label className={LABEL_CLASS}>
                        Fill while paused
                        <input
                            type="range"
                            min={0}
                            max={100}
                            step={5}
                            value={fill}
                            onChange={(e) => setValue('fill', e.target.value)}
                            className="accent-primary"
                        />
                        <span className="font-mono text-white">{fill}%</span>
                    </label>
                </>
            }
        >
            <DarknessCorruptionPreview
                look={DARKNESS_CORRUPTION_LOOKS[lookId]}
                paused={controlBoolean(values, 'paused')}
                fill={fill / 100}
            />
        </EffectCard>
    );
}

function SpellCirclesCard({ values, setValue }: { values: StorybookControlValues; setValue: StorybookSetValue }) {
    const windup = stateNumber(values, 'windup', DEFAULT_WINDUP_SECONDS, 0.3, 2);
    const intensity = stateNumber(values, 'intensity', DEFAULT_CIRCLE_INTENSITY, 0, 1);
    const paused = controlBoolean(values, 'paused');
    return (
        <EffectCard
            title="Spell circles"
            description="Every registered spell circle style on a casting player, from the circle appearing to the cast landing and its linger, then again. Intensity runs from 0 (the faintest everyday cast) to 1 (the strongest) for styles that read it (gravity, light). Paused holds them, as at a pause plane in battle."
            controls={
                <>
                <label className={LABEL_CLASS}>
                    Windup
                    <input
                        type="range"
                        min={0.3}
                        max={2}
                        step={0.1}
                        value={windup}
                        onChange={(e) => setValue('windup', e.target.value)}
                        className="accent-primary"
                    />
                    <span className="font-mono text-white">{windup.toFixed(1)}s</span>
                </label>
                <label className={LABEL_CLASS}>
                    Intensity
                    <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={intensity}
                        onChange={(e) => setValue('intensity', e.target.value)}
                        className="accent-primary"
                        aria-label="Spell circle intensity"
                    />
                    <span className="font-mono text-white">{intensity.toFixed(2)}</span>
                </label>
                </>
            }
        >
            <div className="flex flex-col gap-4">
                {SPELL_CIRCLE_STYLE_IDS.map((style) => (
                    <div key={style} className="flex flex-col gap-1">
                        <span className="font-mono text-xs text-muted">{style}</span>
                        <SpellCirclePreview style={style} castSeconds={windup} intensity={intensity} paused={paused} />
                    </div>
                ))}
            </div>
        </EffectCard>
    );
}

/**
 * The Effects page: one card per effect, each with its own controls on its title row. Only Paused is in the
 * bottom panel; the per-card values are `state` controls, so a link still reopens the page the same way.
 * Add an effect as another card built on `EffectStage`.
 */
export const EFFECTS_STORY: StorybookEntry = {
    id: 'effects',
    name: 'Effects',
    description: 'In-battle visual effects on the real renderers, at the closest and farthest zoom.',
    controls: [
        { kind: 'toggle', id: 'paused', label: 'Paused', defaultValue: false },
        { kind: 'state', id: 'look', defaultValue: DEFAULT_LOOK },
        { kind: 'state', id: 'fill', defaultValue: String(DEFAULT_FILL_PERCENT) },
        { kind: 'state', id: 'windup', defaultValue: String(DEFAULT_WINDUP_SECONDS) },
        { kind: 'state', id: 'intensity', defaultValue: String(DEFAULT_CIRCLE_INTENSITY) },
    ],
    render: (values, setValue) => (
        <div className="flex flex-col gap-4">
            <DarknessCard values={values} setValue={setValue} />
            <SpellCirclesCard values={values} setValue={setValue} />
        </div>
    ),
};
