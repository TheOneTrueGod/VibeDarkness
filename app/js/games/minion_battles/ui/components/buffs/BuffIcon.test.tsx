import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TIME_DILATION_BUFF_TYPE, TIME_DILATION_FOCAL_HUD_DESCRIPTION, TIME_DILATION_HUD_DESCRIPTION, TIME_DILATION_PRESETS, TIME_DILATION_RATE_TOKEN, tempoAsPercent } from '../../../buffs/TimeDilationBuff';
import { GRAVITY_VIOLET } from '../../../game/effect_defs/aoeEffects';
import { MIASMA_SLOW_AURA_COLOR, MIASMA_SLOW_SOURCE_ID, MIASMA_SLOW_TEMPO } from '../../../game/terrainEffects/terrainEffectDefs';
import { numberToCssHex } from '../../../themes/colorUtils';
import { TestIds } from '../../../../../testing/testIds';
import { BuffIcon } from './BuffIcon';
import { BuffIconRow } from './BuffIconRow';
import { BUFF_ICON_SIZE_PX, formatBuffDuration, type BuffHudIconModel } from './buffHud';

/** A remaining time the icon shows to a tenth of a second. */
const TENTH_SECOND = 0.3;

const SLOW_DESCRIPTION = TIME_DILATION_HUD_DESCRIPTION.replace(
    TIME_DILATION_RATE_TOKEN,
    String(tempoAsPercent(MIASMA_SLOW_TEMPO)),
);

const SLOW: BuffHudIconModel = {
    key: `${TIME_DILATION_BUFF_TYPE}:${MIASMA_SLOW_SOURCE_ID}`,
    polarity: 'debuff',
    backgroundColor: numberToCssHex(MIASMA_SLOW_AURA_COLOR),
    icon: 'clock',
    remainingSeconds: TENTH_SECOND,
    label: 'Slowed',
    description: SLOW_DESCRIPTION,
    foreground: 'dark',
};

const HASTE: BuffHudIconModel = {
    ...SLOW,
    key: `${TIME_DILATION_BUFF_TYPE}:ease_burdens`,
    polarity: 'buff',
    backgroundColor: numberToCssHex(GRAVITY_VIOLET),
    remainingSeconds: TIME_DILATION_PRESETS.focalHaste2x.durationSeconds,
    label: 'Hasted',
    description: TIME_DILATION_FOCAL_HUD_DESCRIPTION.replace(
        TIME_DILATION_RATE_TOKEN,
        String(tempoAsPercent(TIME_DILATION_PRESETS.focalHaste2x.tempo)),
    ),
    foreground: 'light',
};

describe('BuffIcon', () => {
    it('draws a debuff clock with a red border and tenth-second text', () => {
        const html = renderToStaticMarkup(<BuffIcon icon={SLOW} />);
        expect(html).toContain('data-classname="BuffIcon"');
        expect(html).toContain(`data-testid="${TestIds.buffIcon}"`);
        expect(html).toContain('data-polarity="debuff"');
        expect(html).toContain('border-red-500');
        expect(html).toContain(`aria-label="Slowed, ${formatBuffDuration(TENTH_SECOND)}. ${SLOW_DESCRIPTION}"`);
        expect(html).toContain(`>${formatBuffDuration(TENTH_SECOND)}<`);
        expect(html).toContain('text-black');
        expect(html).toContain(`width:${BUFF_ICON_SIZE_PX}px`);
    });

    it('rings a buff in green', () => {
        const html = renderToStaticMarkup(<BuffIcon icon={HASTE} />);
        expect(html).toContain('border-green-500');
        expect(html).toContain(`aria-label="Hasted, ${formatBuffDuration(HASTE.remainingSeconds)}. ${HASTE.description}"`);
        expect(html).toContain('text-white');
        expect(html).not.toContain('text-black');
    });
});

describe('BuffIconRow', () => {
    it('packs to the right, newest first, and overlaps by pulling later icons toward that edge', () => {
        const html = renderToStaticMarkup(<BuffIconRow align="end" icons={[SLOW, HASTE]} />);
        expect(html).toContain('data-align="end"');
        expect(html).toContain('flex-row-reverse');
        expect(html.indexOf(`data-buff-key="${SLOW.key}"`)).toBeLessThan(html.indexOf(`data-buff-key="${HASTE.key}"`));
        expect(html).toContain('margin-inline-end:');
        expect(html).not.toContain('margin-inline-start:');
    });

    it('packs to the left under the HP bar', () => {
        const html = renderToStaticMarkup(<BuffIconRow align="start" icons={[SLOW, HASTE]} />);
        expect(html).toContain('data-align="start"');
        expect(html).not.toContain('flex-row-reverse');
        expect(html).toContain('margin-inline-start:');
    });

    it('renders nothing when the unit has no shown buffs', () => {
        expect(renderToStaticMarkup(<BuffIconRow align="end" icons={[]} />)).toBe('');
    });
});
