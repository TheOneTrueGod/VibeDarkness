import { describe, expect, it } from 'vitest';
import { resourceIconSvgMarkup } from './resourceIconSvg';

describe('resourceIconSvgMarkup', () => {
    it("draws the resource's badge as standalone SVG in its colour", () => {
        const svg = resourceIconSvgMarkup('rock', 64);
        expect(svg).toMatch(/^<svg[^>]*xmlns="http:\/\/www.w3.org\/2000\/svg"/);
        expect(svg).toContain('width="64"');
        expect(svg).toContain('<circle');
        expect(svg).toContain('<path');
        expect(svg?.toLowerCase()).toContain('#92400e');
    });

    it('is null for an unknown resource', () => {
        expect(resourceIconSvgMarkup('not_a_resource')).toBeNull();
    });
});
