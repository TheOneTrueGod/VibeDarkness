import { describe, expect, it } from 'vitest';
import { parseTooltipLine } from '../abilities/tooltipLineSegments';
import { diffInlineLines, diffInlineText, inlineDiffHasChanges, type InlineDiffLine } from './inlineTextDiff';

/** Compact rendering: `[-x]` removed, `[+x]` added, adjacent same-op tokens merged. */
function show(lines: InlineDiffLine[]): string[] {
    return lines.map((line) => {
        let out = '';
        let open: string | null = null;
        for (const t of line.tokens) {
            const mark = t.op === 'removed' ? '-' : t.op === 'added' ? '+' : null;
            if (mark !== open) {
                if (open) out += ']';
                if (mark) out += `[${mark}`;
                open = mark;
            }
            out += t.text;
        }
        if (open) out += ']';
        return out;
    });
}

describe('diffInlineText', () => {
    it('strikes the old number and adds the new one in place', () => {
        expect(show(diffInlineText('Deals 2 damage 3 times', 'Deals 3 damage 5 times'))).toEqual([
            'Deals [-2][+3] damage [-3][+5] times',
        ]);
    });

    it('joins changes separated by a single space', () => {
        expect(show(diffInlineText('Hits 1 enemy', 'Hits all enemies'))).toEqual(['Hits [-1 enemy][+all enemies]']);
    });

    it('reports no change for equal text', () => {
        const lines = diffInlineText('All Damage +20%', 'All Damage +20%');
        expect(inlineDiffHasChanges(lines)).toBe(false);
        expect(show(lines)).toEqual(['All Damage +20%']);
    });

    it('diffs inside a percentage', () => {
        expect(show(diffInlineText('All Damage +20%', 'All Damage +30%'))).toEqual(['All Damage +[-20][+30]%']);
    });
});

describe('diffInlineLines', () => {
    it('keeps unchanged lines whole and adds new lines', () => {
        const before = ['Deals {8} damage.'].map(parseTooltipLine);
        const after = ['Deals {8} damage.', 'Applies {Rend}.'].map(parseTooltipLine);
        const lines = diffInlineLines(before, after);
        expect(lines.map((l) => l.kind)).toEqual(['same', 'added']);
    });

    it('keeps a dynamic value styled as dynamic', () => {
        const lines = diffInlineLines([parseTooltipLine('Deals {8} damage.')], [parseTooltipLine('Deals {12} damage.')]);
        expect(show(lines)).toEqual(['Deals [-8][+12] damage.']);
        const added = lines[0].tokens.find((t) => t.op === 'added');
        expect(added?.dynamic).toBe(true);
    });

    it('replaces a line that shares too few words when several lines changed', () => {
        const lines = diffInlineLines(
            ['Push enemies away.', 'Deals {8} damage.'].map(parseTooltipLine),
            ['Heal every ally nearby.', 'Deals {9} damage.'].map(parseTooltipLine),
        );
        expect(lines.map((l) => l.kind)).toEqual(['removed', 'added', 'changed']);
    });
});
