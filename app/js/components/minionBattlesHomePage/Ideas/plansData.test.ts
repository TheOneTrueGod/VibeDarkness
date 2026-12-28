import { describe, expect, it } from 'vitest';
import {
    buildPlans,
    DEFAULT_PLAN_FILTERS,
    filterPlanSections,
    groupPlanSections,
    parsePlanDoc,
    parsePlanMarkdown,
    planItems,
    planSections,
    PLANS,
} from './plansData';

describe('parsePlanMarkdown', () => {
    it('splits headings, paragraphs, nested lists and rules', () => {
        const blocks = parsePlanMarkdown('## P0\n\nLine one\nline two\n\n- A\n  - A1\n- B\n\n---\n');
        expect(blocks).toEqual([
            { type: 'heading', level: 2, text: 'P0' },
            { type: 'paragraph', text: 'Line one line two' },
            {
                type: 'list',
                items: [
                    { text: 'A', children: [{ text: 'A1', children: [] }] },
                    { text: 'B', children: [] },
                ],
            },
            { type: 'rule' },
        ]);
    });

    it('joins an indented continuation line onto the previous bullet', () => {
        const [list] = parsePlanMarkdown('- First half\n  second half\n- Next');
        expect(list).toEqual({
            type: 'list',
            items: [
                { text: 'First half second half', children: [] },
                { text: 'Next', children: [] },
            ],
        });
    });
});

describe('decision cards', () => {
    it('parses the question and the quoted body, ending at the first non-quote line', () => {
        const blocks = parsePlanMarkdown('> [!DECISION] Keep it?\n> Some context.\n>\n> - Option A\nAfter');
        expect(blocks).toEqual([
            {
                type: 'decision',
                question: 'Keep it?',
                blocks: [
                    { type: 'paragraph', text: 'Some context.' },
                    { type: 'list', items: [{ text: 'Option A', children: [] }] },
                ],
            },
            { type: 'paragraph', text: 'After' },
        ]);
    });
});

describe('palette cards', () => {
    it('reads the name, the two colours, and the note, and stops at the first plain line', () => {
        const blocks = parsePlanMarkdown(
            '> [!PALETTE] Quench\n> primary: #4f6d8c Blue-steel\n> secondary: #e7e5e4 Bone edge\n>\n> Hot metal, then water.\nAfter',
        );
        expect(blocks).toEqual([
            {
                type: 'palette',
                name: 'Quench',
                primary: { hex: '#4f6d8c', label: 'Blue-steel' },
                secondary: { hex: '#e7e5e4', label: 'Bone edge' },
                blocks: [{ type: 'paragraph', text: 'Hot metal, then water.' }],
                variant: 'armory',
            },
            { type: 'paragraph', text: 'After' },
        ]);
    });

    it('marks [!FX_PALETTE] cards as the fx variant', () => {
        const [block] = parsePlanMarkdown('> [!FX_PALETTE] Verdant\n> primary: #166534 Moss\n> secondary: #bbf7d0 Mint');
        expect(block).toMatchObject({ type: 'palette', name: 'Verdant', variant: 'fx', primary: { hex: '#166534' } });
    });
});

describe('fx studio blocks', () => {
    it('reads the title and the note, and stops at the first plain line', () => {
        expect(parsePlanMarkdown('> [!FX_STUDIO] Particle studio\n> Pick a palette.\nAfter')).toEqual([
            { type: 'fxStudio', title: 'Particle studio', blocks: [{ type: 'paragraph', text: 'Pick a palette.' }] },
            { type: 'paragraph', text: 'After' },
        ]);
    });

    it('reads styles / subject / art option lines out of the note', () => {
        const [block] = parsePlanMarkdown(
            '> [!FX_STUDIO] Ice studio\n> styles: frost, droplets\n> subject: mage\n> art: water-bar, fx:frost:unit\n> Pick one.',
        );
        expect(block).toEqual({
            type: 'fxStudio',
            title: 'Ice studio',
            blocks: [{ type: 'paragraph', text: 'Pick one.' }],
            fx: { styles: ['frost', 'droplets'], subject: 'mage', art: ['water-bar', 'fx:frost:unit'] },
        });
        const [garden] = parsePlanMarkdown('> [!FX_STUDIO] Garden\n> styles: none\n> palette: Nightbloom\n> art: gh-opening');
        expect(garden).toMatchObject({ fx: { styles: ['none'], palette: 'Nightbloom', art: ['gh-opening'] } });
        const [staged] = parsePlanMarkdown('> [!FX_STUDIO] Gravity\n> stage: grav-vortex-light, grav-vortex-heavy\n> In game.');
        expect(staged).toMatchObject({ fx: { stage: ['grav-vortex-light', 'grav-vortex-heavy'] } });
    });

    it('reads a 0..1 intensity line, clamping it and ignoring junk', () => {
        const read = (line: string) => (parsePlanMarkdown(`> [!FX_STUDIO] Light
> ${line}`)[0] as { fx?: { intensity?: number } }).fx?.intensity;
        expect(read('intensity: 0.3')).toBe(0.3);
        expect(read('intensity: 4')).toBe(1);
        expect(read('intensity: bright')).toBeUndefined();
    });

    it('reads option lines on [!FX_PALETTE] cards but not on armory cards', () => {
        const [fx] = parsePlanMarkdown('> [!FX_PALETTE] Glacier\n> primary: #0369a1 A\n> secondary: #e0f2fe B\n> art: water-core');
        expect(fx).toMatchObject({ fx: { art: ['water-core'] }, blocks: [] });
        const [armory] = parsePlanMarkdown('> [!PALETTE] Quench\n> primary: #4f6d8c A\n> secondary: #e7e5e4 B\n> art: x');
        expect(armory).not.toHaveProperty('fx');
    });
});

describe('diagram and details blocks', () => {
    it('reads a diagram id and its caption, stopping at the first plain line', () => {
        const blocks = parsePlanMarkdown('> [!DIAGRAM] order-path\n> Orders take **one** hop.\nAfter');
        expect(blocks).toEqual([
            { type: 'diagram', id: 'order-path', blocks: [{ type: 'paragraph', text: 'Orders take **one** hop.' }] },
            { type: 'paragraph', text: 'After' },
        ]);
    });

    it('reads a details summary and body, with cards nested by a second >', () => {
        const blocks = parsePlanMarkdown('> [!DETAILS] Files\n> - `BattleNet.ts`\n>\n> > [!DIAGRAM] flow\n> > Caption');
        expect(blocks).toEqual([
            {
                type: 'details',
                summary: 'Files',
                blocks: [
                    { type: 'list', items: [{ text: '`BattleNet.ts`', children: [] }] },
                    { type: 'diagram', id: 'flow', blocks: [{ type: 'paragraph', text: 'Caption' }] },
                ],
            },
        ]);
    });

    it('reads a liked card as its own block', () => {
        const blocks = parsePlanMarkdown('> [!LIKED] The hero tile\n> - Health below\nAfter');
        expect(blocks).toEqual([
            { type: 'liked', summary: 'The hero tile', blocks: [{ type: 'list', items: [{ text: 'Health below', children: [] }] }] },
            { type: 'paragraph', text: 'After' },
        ]);
    });

    it('ends a details block when another card starts', () => {
        const blocks = parsePlanMarkdown('> [!DETAILS] A\n> body\n> [!DECISION] Q?\n> why');
        expect(blocks.map((b) => b.type)).toEqual(['details', 'decision']);
    });
});

describe('plan items', () => {
    it('strips a leading [x] from headings and marks them done', () => {
        expect(parsePlanMarkdown('### [x] P0.2 Done thing\n### P0.3 Open thing')).toEqual([
            { type: 'heading', level: 3, text: 'P0.2 Done thing', done: true },
            { type: 'heading', level: 3, text: 'P0.3 Open thing' },
        ]);
    });

    it('groups ## sections and ### items, reading each item size from its Complexity line', () => {
        const sections = groupPlanSections(
            parsePlanMarkdown(
                'Intro\n\n## P0\n\n### [x] A\n\n**Complexity:** Low\n\n### B\n\n**Complexity:** Large (migration)\n\n- b\n\n### C\n\nNo size\n\n---\n\nOutro',
            ),
        );
        expect(sections).toEqual([
            { kind: 'block', block: { type: 'paragraph', text: 'Intro' } },
            {
                kind: 'group',
                title: 'P0',
                children: [
                    { kind: 'item', title: 'A', done: true, size: 'sm', blocks: [{ type: 'paragraph', text: '**Complexity:** Low' }] },
                    {
                        kind: 'item',
                        title: 'B',
                        done: false,
                        size: 'lg',
                        blocks: [
                            { type: 'paragraph', text: '**Complexity:** Large (migration)' },
                            { type: 'list', items: [{ text: 'b', children: [] }] },
                        ],
                    },
                    { kind: 'item', title: 'C', done: false, size: null, blocks: [{ type: 'paragraph', text: 'No size' }] },
                ],
            },
            { kind: 'block', block: { type: 'rule' } },
            { kind: 'block', block: { type: 'paragraph', text: 'Outro' } },
        ]);
    });
});

describe('sections', () => {
    it('lists only the ## headings marked {section}, without the marker', () => {
        const markdown = [
            '# T',
            '## Summary {section}',
            'Text',
            '## P0: Must do',
            '### Item',
            '## The Garden: boss {section}',
        ].join('\n\n');
        const doc = parsePlanDoc('0009', 'x', '2026-01-02', markdown);
        expect(planSections(doc)).toEqual([
            { title: 'Summary', anchor: 'plan-0009-section-summary' },
            { title: 'The Garden: boss', anchor: 'plan-0009-section-the-garden-boss' },
        ]);
    });

    it('leaves plans without markers with no sections', () => {
        expect(planSections(parsePlanDoc('0001', 'x', '2026-01-02', '# T\n\n## P0\n\n### Item'))).toEqual([]);
    });
});

describe('filterPlanSections', () => {
    const sections = groupPlanSections(
        parsePlanMarkdown(
            [
                '## P0',
                '### [x] Done small',
                '**Complexity:** Low',
                '### Open medium',
                '**Complexity:** Medium',
                '## P1',
                '### [x] Only item, done',
                '**Complexity:** Large',
                '## Suggested order',
                '- First',
            ].join('\n\n'),
        ),
    );
    const titles = (out: ReturnType<typeof filterPlanSections>) =>
        planItems(out.sections).map((i) => i.title);

    it('shows everything by default', () => {
        const out = filterPlanSections(sections, DEFAULT_PLAN_FILTERS);
        expect(out.hiddenCount).toBe(0);
        expect(titles(out)).toEqual(['Done small', 'Open medium', 'Only item, done']);
    });

    it('hides done items and drops a group left with no items, but keeps item-less groups', () => {
        const out = filterPlanSections(sections, { hideDone: true, hiddenSizes: [] });
        expect(out.hiddenCount).toBe(2);
        expect(titles(out)).toEqual(['Open medium']);
        expect(out.sections.map((s) => (s.kind === 'group' ? s.title : s.kind))).toEqual(['P0', 'Suggested order']);
    });

    it('hides items by size', () => {
        const out = filterPlanSections(sections, { hideDone: false, hiddenSizes: ['sm', 'lg'] });
        expect(titles(out)).toEqual(['Open medium']);
    });
});

describe('parsePlanDoc', () => {
    it('takes the title from the first H1 and drops it from the body', () => {
        const plan = parsePlanDoc('0001', 'x', '2026-01-02', '# My Plan\n\nBody');
        expect(plan.title).toBe('My Plan');
        expect(plan.blocks).toEqual([{ type: 'paragraph', text: 'Body' }]);
    });
});

describe('buildPlans', () => {
    it('reads the id and date from the file name, newest first, skipping files without both', () => {
        const plans = buildPlans({
            '/docs/ideas/plans/0001_2026-01-01_old.md': '# Old',
            '/docs/ideas/plans/2_2026-03-01_new.md': '# New',
            '/docs/ideas/plans/notes.md': '# Notes',
            '/docs/ideas/plans/2026-02-01_no-id.md': '# No id',
        });
        expect(plans.map((p) => [p.id, p.slug, p.date])).toEqual([
            ['0002', 'new', '2026-03-01'],
            ['0001', 'old', '2026-01-01'],
        ]);
    });

    it('loads the docs/ideas/plans folder', () => {
        expect(PLANS.map((p) => p.title)).toContain('Chapter 3 Preparations');
    });

    it('only links to plans that exist', () => {
        const raws = import.meta.glob('/docs/ideas/plans/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
        const ids = new Set(PLANS.map((p) => p.id));
        const missing = Object.values(raws).flatMap((text) =>
            [...text.matchAll(/\]\(plan:(\d+)\)/g)].map((m) => m[1]).filter((id) => !ids.has(id)),
        );
        expect(missing).toEqual([]);
    });

    it('loads the armory colour themes as five palette cards', () => {
        const plan = PLANS.find((p) => p.id === '0002');
        expect(plan?.title).toBe('Armory Core colour themes');
        const group = plan?.sections.find((s) => s.kind === 'group' && s.title.startsWith('P0'));
        expect(group?.kind).toBe('group');
        if (group?.kind !== 'group') return;
        const names = group.children.flatMap((child) =>
            child.kind === 'block' && child.block.type === 'palette' ? [child.block.name] : [],
        );
        expect(names).toEqual(['Shipped steel', 'Quench', 'Spark', 'Brass', 'Left behind']);
    });
});
