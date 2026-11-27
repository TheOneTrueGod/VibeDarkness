import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FxArtTile, FxStudio } from './ParticleFxPreview';

describe('FxStudio intensity slider', () => {
    it('shows a slider, starting at the plan value, when an art piece reads intensity', () => {
        const html = renderToStaticMarkup(<FxStudio title="Light" options={{ styles: ['none'], art: ['light-halo'], intensity: 0.6 }} />);
        expect(html).toContain('aria-label="Spell intensity"');
        expect(html).toMatch(/value="0\.6"/);
    });

    it('has no slider when no art piece reads intensity', () => {
        const html = renderToStaticMarkup(<FxStudio title="Gravity" options={{ styles: ['none'], art: ['grav-orrery-light'] }} />);
        expect(html).not.toContain('Spell intensity');
    });
});

describe('FxArtTile', () => {
    it('names a pinned intensity in the caption', () => {
        const html = renderToStaticMarkup(<FxArtTile id="light-halo@0.8" palette={{ name: 'Gold', primary: '#eab308', secondary: '#fff7d6' }} />);
        expect(html).toContain('intensity 0.8');
        expect(html).not.toContain('Unknown art');
    });
});
