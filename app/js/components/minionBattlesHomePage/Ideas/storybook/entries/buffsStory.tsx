import React from 'react';
import {
    TIME_DILATION_FOCAL_HUD_DESCRIPTION,
    TIME_DILATION_HUD_DESCRIPTION,
    TIME_DILATION_PRESETS,
    TIME_DILATION_RATE_TOKEN,
    tempoAsPercent,
} from '../../../../../games/minion_battles/buffs/TimeDilationBuff';
import { SHIELD_THEME_HUD } from '../../../../../games/minion_battles/buffs/ShieldBuff';
import { GRAVITY_SHIELD_MAX_HITS } from '../../../../../games/minion_battles/card_defs/09_gravity_core/gravityConstants';
import { GRAVITY_VIOLET } from '../../../../../games/minion_battles/game/effect_defs/aoeEffects';
import {
    MIASMA_CLOUD_SLOW_SEC,
    MIASMA_GRAB_SLOW_SEC,
    MIASMA_SLOW_AURA_COLOR,
    MIASMA_SLOW_TEMPO,
} from '../../../../../games/minion_battles/game/terrainEffects/terrainEffectDefs';
import { numberToCssHex } from '../../../../../games/minion_battles/themes/colorUtils';
import { BuffIcon } from '../../../../../games/minion_battles/ui/components/buffs/BuffIcon';
import { BuffIconRow } from '../../../../../games/minion_battles/ui/components/buffs/BuffIconRow';
import {
    BUFF_DURATION_WHOLE_SECONDS_ABOVE,
    buffIconForeground,
    formatBuffDuration,
    type BuffHudIconModel,
} from '../../../../../games/minion_battles/ui/components/buffs/buffHud';
import { HealthSegmentBar } from '../../../../../games/minion_battles/ui/components/resources/HealthSegmentBar';
import { controlBoolean, controlNumber, type StorybookControlValues, type StorybookEntry } from '../storybookTypes';

/** A remaining time the icon shows to a tenth of a second. */
const TENTH_SECOND = 0.3;

/** Width of the portrait column the HP bar and its buff row sit in. */
const HP_COLUMN_PX = 100;

const SLOW_FILL = numberToCssHex(MIASMA_SLOW_AURA_COLOR);
const HASTE_FILL = numberToCssHex(GRAVITY_VIOLET);

export function clockIcon(key: string, polarity: BuffHudIconModel['polarity'], seconds: number): BuffHudIconModel {
    const debuff = polarity === 'debuff';
    const fill = debuff ? MIASMA_SLOW_AURA_COLOR : GRAVITY_VIOLET;
    const template = debuff ? TIME_DILATION_HUD_DESCRIPTION : TIME_DILATION_FOCAL_HUD_DESCRIPTION;
    const tempo = debuff ? MIASMA_SLOW_TEMPO : TIME_DILATION_PRESETS.focalHaste2x.tempo;
    return {
        key,
        polarity,
        backgroundColor: debuff ? SLOW_FILL : HASTE_FILL,
        icon: 'clock',
        remainingSeconds: seconds,
        label: debuff ? 'Slowed' : 'Hasted',
        description: template.replace(TIME_DILATION_RATE_TOKEN, String(tempoAsPercent(tempo))),
        foreground: buffIconForeground(fill),
    };
}

/** Gravity Shield's pair: the timed shield, then its absorbs-left counter. */
export function gravityShieldIcons(seconds: number, hits: number): BuffHudIconModel[] {
    const hud = SHIELD_THEME_HUD.gravity!;
    const counter = hud.hitsCounter!;
    const base = { polarity: hud.polarity, icon: hud.icon, remainingSeconds: seconds };
    return [
        {
            ...base,
            key: 'gravity-shield',
            backgroundColor: numberToCssHex(hud.backgroundColor),
            label: hud.label,
            description: hud.description,
            foreground: buffIconForeground(hud.backgroundColor),
        },
        {
            ...base,
            key: 'gravity-shield:hits',
            backgroundColor: numberToCssHex(counter.backgroundColor),
            label: counter.label,
            description: counter.description,
            foreground: buffIconForeground(counter.backgroundColor),
            count: hits,
        },
    ];
}

/** Newest first. The first is a slow; later ones alternate so both borders show. */
function demoIcons(count: number, seconds: number): BuffHudIconModel[] {
    return Array.from({ length: count }, (_, i) =>
        clockIcon(`demo-${i}`, i % 2 === 0 ? 'debuff' : 'buff', seconds),
    );
}

const SAMPLE_SECONDS = [
    MIASMA_GRAB_SLOW_SEC,
    BUFF_DURATION_WHOLE_SECONDS_ABOVE,
    MIASMA_CLOUD_SLOW_SEC,
    TENTH_SECOND,
] as const;

function DurationSamples({ pin }: { pin: boolean }) {
    return (
        <div className="flex flex-wrap items-end gap-3">
            {SAMPLE_SECONDS.map((seconds, index) => (
                <div key={seconds} className="flex flex-col items-center gap-1">
                    <BuffIcon icon={clockIcon(`sample-${seconds}`, 'debuff', seconds)} tooltipOpen={pin && index === 0} />
                    <span className="text-[10px] text-gray-400">{formatBuffDuration(seconds)}</span>
                </div>
            ))}
            <div className="flex flex-col items-center gap-1">
                <BuffIcon
                    icon={clockIcon('sample-haste', 'buff', TIME_DILATION_PRESETS.focalHaste2x.durationSeconds)}
                />
                <span className="text-[10px] text-gray-400">haste</span>
            </div>
        </div>
    );
}

function NameplateStrip({ icons, width }: { icons: readonly BuffHudIconModel[]; width: number }) {
    return (
        <div className="flex items-center gap-2 rounded-md border border-dark-700 bg-dark-900/80 px-2 py-1" style={{ width }}>
            <div className="h-7 w-7 shrink-0 rounded-sm bg-dark-700" />
            <span className="shrink-0 text-xs font-medium text-gray-100">Windy</span>
            <div className="min-w-0 flex-1">
                <BuffIconRow align="end" icons={icons} />
            </div>
        </div>
    );
}

function HpBarStrip({ icons }: { icons: readonly BuffHudIconModel[] }) {
    return (
        <div className="flex flex-col gap-1" style={{ width: HP_COLUMN_PX }}>
            <HealthSegmentBar hp={25} maxHp={29} />
            <BuffIconRow align="start" icons={icons} />
        </div>
    );
}

function BuffsPreview({ values }: { values: StorybookControlValues }) {
    const icons = demoIcons(controlNumber(values, 'count'), controlNumber(values, 'seconds'));
    return (
        <div className="flex flex-col gap-6 text-gray-200">
            <section className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400">Durations</h3>
                <DurationSamples pin={controlBoolean(values, 'pin')} />
            </section>
            <section className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400">
                    Gravity Shield and its absorbs-left counter
                </h3>
                <div className="flex items-end gap-1">
                    {gravityShieldIcons(controlNumber(values, 'seconds'), controlNumber(values, 'hits')).map((icon) => (
                        <BuffIcon key={icon.key} icon={icon} tooltipOpen={controlBoolean(values, 'pinCounter') && icon.count !== undefined} />
                    ))}
                </div>
            </section>
            <section className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400">
                    Nameplate, right to left
                </h3>
                <NameplateStrip icons={icons} width={controlNumber(values, 'width')} />
            </section>
            <section className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400">
                    Under the HP bar, left to right
                </h3>
                <HpBarStrip icons={icons} />
            </section>
        </div>
    );
}

export const BUFFS_STORY: StorybookEntry = {
    id: 'buffs',
    name: 'Buffs',
    description:
        'BuffIcon: a clock, a red debuff ring or a green buff ring, the time left, and a tooltip from the buff def (the slow says how fast time runs). The nameplate row packs right to left and overlaps when Width is tight; the row under the HP bar packs left to right. A Gravity Shield pair shows the counter indicator (absorbs left in place of the time). E.g. ?count=6&seconds=0.3&width=140&pin=1&hits=1&pinCounter=1.',
    controls: [
        { kind: 'range', id: 'count', label: 'Icons', min: 1, max: 8, defaultValue: 4 },
        { kind: 'range', id: 'seconds', label: 'Seconds left', min: 0.1, max: 8, step: 0.1, defaultValue: TENTH_SECOND },
        { kind: 'range', id: 'width', label: 'Nameplate width', min: 80, max: 280, defaultValue: 160, unit: 'px' },
        { kind: 'toggle', id: 'pin', label: 'Pin the first tooltip', defaultValue: false },
        { kind: 'range', id: 'hits', label: 'Shield absorbs left', min: 0, max: 6, defaultValue: GRAVITY_SHIELD_MAX_HITS },
        { kind: 'toggle', id: 'pinCounter', label: 'Pin the counter tooltip', defaultValue: false },
    ],
    render: (values) => <BuffsPreview values={values} />,
};
