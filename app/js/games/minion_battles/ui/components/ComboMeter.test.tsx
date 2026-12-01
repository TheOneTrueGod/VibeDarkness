import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ComboMeterBadge } from './ComboMeter';

const endCombo = (disabled: boolean) => ({ onEndCombo: () => {}, disabled, title: 'End Combo' });

describe('ComboMeterBadge', () => {
    it('shows the count and an enabled End Combo button at a combo pause', () => {
        const html = renderToStaticMarkup(<ComboMeterBadge count={3} endCombo={endCombo(false)} />);
        expect(html).toMatch(/COMBO: (<!-- -->)?003/);
        expect(html).toMatch(/<button[^>]*>End Combo<\/button>/);
        expect(html).not.toContain('disabled=""');
    });

    it('disables End Combo while the game is playing', () => {
        const html = renderToStaticMarkup(<ComboMeterBadge count={3} endCombo={endCombo(true)} />);
        expect(html).toMatch(/<button[^>]*disabled=""[^>]*>End Combo<\/button>/);
    });

    it('has no button without an End Combo action', () => {
        expect(renderToStaticMarkup(<ComboMeterBadge count={2} />)).not.toContain('<button');
    });
});
