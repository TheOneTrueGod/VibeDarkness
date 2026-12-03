/**
 * TimeDilationBuff - generic tempo buff. Carries a {@link TimeModifier}; the engine does the rest
 * (`getActorTempo` speeds the holder's local clock, focal modifiers slow the world). Ability code only
 * applies the buff - see `game/time/AGENTS.md`.
 *
 * Duration is in WORLD seconds (default `clock: 'world'`), so a slowed holder's local clock does not
 * stretch it. Stacking: tempo modifiers from different sources multiply; re-applying from the SAME
 * `sourceId` refreshes (use {@link applyTimeDilationBuff}). Pass `'longerDuration'` to keep an existing
 * buff from that source when its duration is longer than the one being applied.
 */

import { Buff, type BuffSerialized } from './Buff';
import type { TimeModifier } from '../game/time/TimeModifier';
import type { Unit } from '../game/units/Unit';
import type { EventBus } from '../game/EventBus';
import { BUFF_PARTICLE_AURA_PRESETS, type BuffParticleAuraDef } from '../game/effects/buffParticleAura';
import { GRAVITY_VIOLET } from '../game/effect_defs/aoeEffects';
import type { BuffHudDef } from './buffHudDef';

export const TIME_DILATION_BUFF_TYPE = 'time_dilation';

/** Placeholder in {@link TIME_DILATION_HUD_DESCRIPTION} for the tempo as a whole percent. */
export const TIME_DILATION_RATE_TOKEN = '{rate}';

/** Tooltip for a plain tempo change. `{rate}` is 80 when time runs at four-fifths speed. */
export const TIME_DILATION_HUD_DESCRIPTION = `Time runs at ${TIME_DILATION_RATE_TOKEN}%.`;

/** Tooltip when the buff is focal: the holder's clock changes and the world slows to match. */
export const TIME_DILATION_FOCAL_HUD_DESCRIPTION =
    `Time runs at ${TIME_DILATION_RATE_TOKEN}%, and the world slows to match.`;

export const TIME_DILATION_SLOW_LABEL = 'Slowed';
export const TIME_DILATION_HASTE_LABEL = 'Hasted';

/** Tempo as a whole percent. `0.8` → `80`. */
export function tempoAsPercent(tempo: number): number {
    return Math.round(tempo * 100);
}

function fillTimeDilationDescription(template: string, tempo: number): string {
    return template.replace(TIME_DILATION_RATE_TOKEN, String(tempoAsPercent(tempo)));
}

/** Configuration for a time dilation buff. */
export interface TimeDilationConfig {
    /** Stacking key: the same source re-applying refreshes instead of stacking. */
    sourceId: string;
    /** Local-time rate multiplier for the holder (2 = twice as fast, 0.5 = half speed). */
    tempo: number;
    /** Focal: also slows the world so the holder looks normal speed. `worldPace` overrides `1 / tempo`. */
    focal?: { worldPace?: number };
    /** World seconds. Counts down on `gameTime`, not the holder's local time. */
    durationSeconds: number;
    /** Tempo-aura colour. Omit for the violet haste aura. */
    auraColor?: number;
}

export type TimeDilationPreset = Omit<TimeDilationConfig, 'sourceId'>;

/** Reusable presets; pass a `sourceId` when instantiating. */
export const TIME_DILATION_PRESETS = {
    /** Tempo 2, focal (world pace 0.5), 3 world seconds. Ease Burdens. */
    focalHaste2x: { tempo: 2, focal: {}, durationSeconds: 3 },
} as const satisfies Record<string, TimeDilationPreset>;

interface TimeDilationBuffSerialized extends BuffSerialized {
    sourceId: string;
    tempo: number;
    focal?: { worldPace?: number };
    auraColor?: number;
}

/** How a re-apply treats a buff already on the unit from the same source. */
export type TimeDilationReplace = 'refresh' | 'longerDuration';

export class TimeDilationBuff extends Buff {
    readonly _type = TIME_DILATION_BUFF_TYPE;
    override readonly timeModifier: TimeModifier;
    override readonly particleAura: BuffParticleAuraDef;
    /** Set when the aura is not the default violet, so a reload keeps the colour. */
    readonly auraColor?: number;

    constructor(config: TimeDilationConfig) {
        super({ value: config.durationSeconds, unit: 'seconds' });
        this.timeModifier = {
            sourceId: config.sourceId,
            tempo: config.tempo,
            ...(config.focal ? { focal: { ...config.focal } } : {}),
        };
        this.auraColor = config.auraColor;
        this.particleAura = BUFF_PARTICLE_AURA_PRESETS.tempo(config.auraColor ?? GRAVITY_VIOLET);
    }

    /** Build from a preset (e.g. `TIME_DILATION_PRESETS.focalHaste2x`). */
    static fromPreset(preset: TimeDilationPreset, sourceId: string): TimeDilationBuff {
        return new TimeDilationBuff({ ...preset, sourceId });
    }

    get sourceId(): string {
        return this.timeModifier.sourceId;
    }

    override get hudDef(): BuffHudDef | undefined {
        return timeDilationHudDef(this);
    }

    override toJSON(): TimeDilationBuffSerialized {
        return {
            ...super.toJSON(),
            sourceId: this.timeModifier.sourceId,
            tempo: this.timeModifier.tempo,
            ...(this.timeModifier.focal ? { focal: { ...this.timeModifier.focal } } : {}),
            ...(this.auraColor !== undefined ? { auraColor: this.auraColor } : {}),
        };
    }

    static fromJSON(data: BuffSerialized): TimeDilationBuff {
        const d = data as TimeDilationBuffSerialized;
        const buff = new TimeDilationBuff({
            sourceId: d.sourceId,
            tempo: d.tempo,
            focal: d.focal,
            durationSeconds: d.durationValue,
            auraColor: d.auraColor,
        });
        buff.appliedAtTime = d.appliedAtTime ?? 0;
        buff.appliedAtRound = d.appliedAtRound ?? 1;
        return buff;
    }
}

/** Sidebar icon and tooltip for this tempo. A tempo of 1 changes nothing and has no icon. */
export function timeDilationHudDef(buff: TimeDilationBuff): BuffHudDef | undefined {
    const tempo = buff.timeModifier.tempo;
    if (tempo === 1) return undefined;
    const slowed = tempo < 1;
    return {
        key: `${TIME_DILATION_BUFF_TYPE}:${buff.sourceId}`,
        polarity: slowed ? 'debuff' : 'buff',
        icon: 'clock',
        backgroundColor: buff.auraColor ?? GRAVITY_VIOLET,
        label: slowed ? TIME_DILATION_SLOW_LABEL : TIME_DILATION_HASTE_LABEL,
        description: fillTimeDilationDescription(
            buff.timeModifier.focal ? TIME_DILATION_FOCAL_HUD_DESCRIPTION : TIME_DILATION_HUD_DESCRIPTION,
            tempo,
        ),
    };
}

/**
 * Apply a time dilation buff from its source. `'refresh'` (default) replaces any buff from that source.
 * `'longerDuration'` leaves a still-running buff in place when its duration is longer than the new one,
 * and refreshes when the new duration is equal or longer. Different sources still multiply.
 */
export function applyTimeDilationBuff(
    unit: Unit,
    buff: TimeDilationBuff,
    gameTime: number,
    roundNumber: number,
    eventBus?: EventBus,
    replace: TimeDilationReplace = 'refresh',
): void {
    if (replace === 'longerDuration') {
        const existing = unit.buffs.find(
            (b) => b._type === TIME_DILATION_BUFF_TYPE && (b as TimeDilationBuff).sourceId === buff.sourceId,
        );
        if (
            existing
            && existing.duration.unit === 'seconds'
            && buff.duration.unit === 'seconds'
            && existing.duration.value > buff.duration.value
            && !existing.isExpired(gameTime, roundNumber)
        ) {
            return;
        }
    }
    unit.buffs = unit.buffs.filter(
        (b) => !(b._type === TIME_DILATION_BUFF_TYPE && (b as TimeDilationBuff).sourceId === buff.sourceId),
    );
    unit.addBuff(buff, gameTime, roundNumber, eventBus);
}

/** A world-time tempo debuff described by data (a terrain cloud or a grab release). */
export interface TimeSlowSpec {
    sourceId: string;
    tempo: number;
    durationSec: number;
    auraColor?: number;
}

/** Apply {@link TimeSlowSpec}. The same source does not stack; the longer duration wins. */
export function applyTimeSlow(
    unit: Unit,
    spec: TimeSlowSpec,
    gameTime: number,
    roundNumber: number,
    eventBus?: EventBus,
): void {
    applyTimeDilationBuff(
        unit,
        new TimeDilationBuff({
            sourceId: spec.sourceId,
            tempo: spec.tempo,
            durationSeconds: spec.durationSec,
            auraColor: spec.auraColor,
        }),
        gameTime,
        roundNumber,
        eventBus,
        'longerDuration',
    );
}
