import { describe, expect, it } from 'vitest';
import { Buff } from '../../../buffs/Buff';
import { StunnedBuff } from '../../../buffs/StunnedBuff';
import {
    TIME_DILATION_FOCAL_HUD_DESCRIPTION,
    TIME_DILATION_HUD_DESCRIPTION,
    TIME_DILATION_PRESETS,
    TIME_DILATION_RATE_TOKEN,
    TimeDilationBuff,
    TIME_DILATION_BUFF_TYPE,
    tempoAsPercent,
} from '../../../buffs/TimeDilationBuff';
import { GRAVITY_VIOLET } from '../../../game/effect_defs/aoeEffects';
import {
    MIASMA_CLOUD_SLOW_SEC,
    MIASMA_GRAB_SLOW_SEC,
    MIASMA_SLOW_AURA_COLOR,
    MIASMA_SLOW_SOURCE_ID,
    MIASMA_SLOW_TEMPO,
} from '../../../game/terrainEffects/terrainEffectDefs';
import { numberToCssHex } from '../../../themes/colorUtils';
import {
    BUFF_DURATION_WHOLE_SECONDS_ABOVE,
    BUFF_ICON_GAP_PX,
    BUFF_ICON_MIN_VISIBLE_PX,
    BUFF_ICON_SIZE_PX,
    buffHudIcons,
    buffIconForeground,
    buffIconStackMargin,
    buffRemainingSeconds,
    formatBuffDuration,
    type BuffHudNow,
} from './buffHud';

const NOW: BuffHudNow = { gameTime: 0, roundNumber: 1, ownerLocalTime: 0 };

function described(template: string, tempo: number): string {
    return template.replace(TIME_DILATION_RATE_TOKEN, String(tempoAsPercent(tempo)));
}

/** A seconds buff whose duration runs on the holder's clock. Not a HUD icon. */
class OwnerClockBuff extends Buff {
    readonly _type = 'owner_clock_probe';
    override readonly clock = 'owner' as const;

    constructor(durationSeconds: number) {
        super({ value: durationSeconds, unit: 'seconds' });
    }
}

function miasmaSlow(durationSeconds: number, appliedAtTime = 0, sourceId = MIASMA_SLOW_SOURCE_ID): TimeDilationBuff {
    const buff = new TimeDilationBuff({
        sourceId,
        tempo: MIASMA_SLOW_TEMPO,
        durationSeconds,
        auraColor: MIASMA_SLOW_AURA_COLOR,
    });
    buff.appliedAtTime = appliedAtTime;
    return buff;
}

describe('formatBuffDuration', () => {
    it('shows tenths at or below 2 seconds, and drops a trailing zero', () => {
        expect(formatBuffDuration(0.3)).toBe('0.3s');
        expect(formatBuffDuration(1)).toBe('1s');
        expect(formatBuffDuration(BUFF_DURATION_WHOLE_SECONDS_ABOVE)).toBe('2s');
        expect(formatBuffDuration(1.25)).toBe('1.3s');
    });

    it('shows the nearest whole second above 2', () => {
        expect(formatBuffDuration(BUFF_DURATION_WHOLE_SECONDS_ABOVE + 0.04)).toBe('2s');
        expect(formatBuffDuration(BUFF_DURATION_WHOLE_SECONDS_ABOVE + 0.6)).toBe('3s');
        expect(formatBuffDuration(MIASMA_GRAB_SLOW_SEC)).toBe('5s');
    });

    it('clamps a missing or negative reading to 0s', () => {
        expect(formatBuffDuration(0)).toBe('0s');
        expect(formatBuffDuration(-1)).toBe('0s');
        expect(formatBuffDuration(Number.NaN)).toBe('0s');
    });
});

describe('buffHudIcons', () => {
    it('shows the miasma slow as a clock debuff on the gas colour, and ignores the holder clock', () => {
        const icons = buffHudIcons([miasmaSlow(MIASMA_GRAB_SLOW_SEC)], {
            ...NOW,
            ownerLocalTime: MIASMA_GRAB_SLOW_SEC,
        });
        expect(icons).toEqual([
            {
                key: `${TIME_DILATION_BUFF_TYPE}:${MIASMA_SLOW_SOURCE_ID}`,
                polarity: 'debuff',
                backgroundColor: numberToCssHex(MIASMA_SLOW_AURA_COLOR),
                icon: 'clock',
                remainingSeconds: MIASMA_GRAB_SLOW_SEC,
                label: 'Slowed',
                description: described(TIME_DILATION_HUD_DESCRIPTION, MIASMA_SLOW_TEMPO),
                foreground: 'dark',
            },
        ]);
        expect(buffIconForeground(MIASMA_SLOW_AURA_COLOR)).toBe('dark');
    });

    it('shows a haste as a buff on the violet aura', () => {
        const haste = TimeDilationBuff.fromPreset(TIME_DILATION_PRESETS.focalHaste2x, 'ease_burdens');
        haste.appliedAtTime = 0;
        const icons = buffHudIcons([haste], NOW);
        expect(icons).toHaveLength(1);
        expect(icons[0]).toMatchObject({
            polarity: 'buff',
            icon: 'clock',
            backgroundColor: numberToCssHex(GRAVITY_VIOLET),
            remainingSeconds: TIME_DILATION_PRESETS.focalHaste2x.durationSeconds,
            label: 'Hasted',
            description: described(TIME_DILATION_FOCAL_HUD_DESCRIPTION, TIME_DILATION_PRESETS.focalHaste2x.tempo),
            foreground: 'light',
        });
    });

    it('lists the newest slow first and skips buffs with no icon', () => {
        const older = miasmaSlow(MIASMA_GRAB_SLOW_SEC, 0, 'older_slow');
        const newer = miasmaSlow(MIASMA_CLOUD_SLOW_SEC, MIASMA_CLOUD_SLOW_SEC, 'newer_slow');
        const stun = new StunnedBuff(MIASMA_GRAB_SLOW_SEC);
        stun.appliedAtTime = 0;
        const icons = buffHudIcons([older, stun, newer], { ...NOW, gameTime: MIASMA_CLOUD_SLOW_SEC });
        expect(icons.map((icon) => icon.key)).toEqual([
            `${TIME_DILATION_BUFF_TYPE}:newer_slow`,
            `${TIME_DILATION_BUFF_TYPE}:older_slow`,
        ]);
        expect(icons[0]?.remainingSeconds).toBe(MIASMA_CLOUD_SLOW_SEC);
    });

    it('drops a slow once its world time has run out', () => {
        const icons = buffHudIcons([miasmaSlow(MIASMA_CLOUD_SLOW_SEC)], {
            ...NOW,
            gameTime: MIASMA_CLOUD_SLOW_SEC,
        });
        expect(icons).toEqual([]);
    });

    it('counts an owner-clock buff on local time, and does not give it an icon', () => {
        const lifted = new OwnerClockBuff(MIASMA_GRAB_SLOW_SEC);
        lifted.appliedAtTime = 0;
        const elapsed = MIASMA_CLOUD_SLOW_SEC;
        expect(buffRemainingSeconds(lifted, { ...NOW, ownerLocalTime: elapsed })).toBe(MIASMA_GRAB_SLOW_SEC - elapsed);
        expect(buffRemainingSeconds(lifted, { ...NOW, gameTime: elapsed })).toBe(MIASMA_GRAB_SLOW_SEC);
        expect(buffHudIcons([lifted], { ...NOW, ownerLocalTime: elapsed })).toEqual([]);
    });
});

describe('buffIconStackMargin', () => {
    it('is absent for a single icon and overlaps down to the visible sliver otherwise', () => {
        expect(buffIconStackMargin(1)).toBeUndefined();
        expect(buffIconStackMargin(3)).toBe(
            `max(${BUFF_ICON_MIN_VISIBLE_PX - BUFF_ICON_SIZE_PX}px, min(${BUFF_ICON_GAP_PX}px, calc((100% - 3 * ${BUFF_ICON_SIZE_PX}px) / 2)))`,
        );
    });
});
