import { formatItemId } from './ideasData';

/** One `- ` bullet in a plan, with any indented sub-bullets. */
export interface PlanListItem {
    text: string;
    children: PlanListItem[];
}

/** One colour in a `> [!PALETTE]` card. `label` is the words after the hex. */
export interface PlanPaletteColor {
    hex: string;
    label: string;
}

/** A block-level element of a plan body. Inline `**bold**` / `` `code` `` stays in `text`. */
export type PlanBlock =
    /** `done` is set when the heading starts with `[x]` (the marker is stripped from `text`). */
    | { type: 'heading'; level: number; text: string; done?: true; section?: true }
    | { type: 'paragraph'; text: string }
    | { type: 'list'; items: PlanListItem[] }
    | { type: 'rule' }
    /** A decision the user must make (`> [!DECISION] question`, then `>` lines for the body). */
    | { type: 'decision'; question: string; blocks: PlanBlock[] }
    /**
     * A primary/secondary colour pair (`> [!PALETTE] name`, then `primary:` / `secondary:` lines).
     * Other `>` lines are the note.
     */
    | {
          type: 'palette';
          name: string;
          primary: PlanPaletteColor;
          secondary: PlanPaletteColor;
          blocks: PlanBlock[];
          /**
           * What the card previews. `armory` (`> [!PALETTE]`): tree badge, Charge and core icon. `fx`
           * (`> [!FX_PALETTE]`): particle effects in a ring, a projectile trail and off a unit.
           */
          variant: PlanPaletteVariant;
          /** `styles:` / `subject:` / `art:` lines of an `fx` card (see {@link PlanFxOptions}). */
          fx?: PlanFxOptions;
      }
    /**
     * `> [!FX_STUDIO] title`: an interactive grid that applies the plan's `[!FX_PALETTE]` cards to every
     * particle style. Any following `>` lines are its note.
     */
    | { type: 'fxStudio'; title: string; blocks: PlanBlock[]; fx?: PlanFxOptions }
    /**
     * `> [!DIAGRAM] id`: a registered diagram from `planDiagrams/` (an SVG flow, timeline or mock-up). Any
     * following `>` lines are its caption.
     */
    | { type: 'diagram'; id: string; blocks: PlanBlock[] }
    /**
     * `> [!DETAILS] summary`: technical detail that starts collapsed under a one-line summary. The `>` lines
     * are the body; nest other cards in it with `> >`.
     */
    | { type: 'details'; summary: string; blocks: PlanBlock[] }
    /** `> [!LIKED] summary`: something the user said they like, kept for the next step. The `>` lines are the body. */
    | { type: 'liked'; summary: string; blocks: PlanBlock[] };

export type PlanPaletteVariant = 'armory' | 'fx';

/**
 * Optional option lines inside a `[!FX_PALETTE]` or `[!FX_STUDIO]` body, so one plan can preview its own
 * tree instead of the defaults:
 * - `styles: frost, droplets`: which particle styles the studio shows (default: all).
 * - `subject: mage`: what stands in the "Off a unit" scenes (default: the spirit dog).
 * - `palette: Nightbloom`: the palette the studio starts on (default: the plan's first palette).
 * - `art: water-bar, water-core, fx:frost:unit`: art pieces (`fxArt/`) shown on the card, or as a row above
 *   the studio grid. `fx:<style>:<context>` is a plain particle scene.
 * - `stage: grav-vortex-light`: in-game previews (`fxStages/`) the studio draws on the real battle renderers,
 *   top-down at zoom 2.0 and 0.5 beside real units, in the studio's colours.
 * - `intensity: 0.3`: where the studio's intensity slider starts (0..1), for art pieces that read it. An
 *   `art:` id may pin its own value with an `@` suffix: `light-halo@0.9`.
 */
export interface PlanFxOptions {
    styles?: string[];
    subject?: string;
    palette?: string;
    art?: string[];
    stage?: string[];
    intensity?: number;
}

export interface PlanDoc {
    /** Permanent 4-digit id from the file's numeric prefix, e.g. `0001`. Used in URLs. */
    id: string;
    /** File slug after the date, e.g. `chapter-3-preparations`. */
    slug: string;
    /** `YYYY-MM-DD` from the file name. */
    date: string;
    title: string;
    blocks: PlanBlock[];
    /** `blocks` arranged into `##` groups and `###` items. */
    sections: PlanSection[];
}

const HEADING_RE = /^(#{1,6})\s+(.*)$/;
const BULLET_RE = /^(\s*)[-*]\s+(.*)$/;
const RULE_RE = /^\s*(-{3,}|\*{3,})\s*$/;
const DECISION_RE = /^>\s?\[!DECISION\]\s*(.*)$/i;
const PALETTE_RE = /^>\s?\[!(FX_)?PALETTE\]\s*(.*)$/i;
const FX_STUDIO_RE = /^>\s?\[!FX_STUDIO\]\s*(.*)$/i;
/** `[!DIAGRAM]`, `[!DETAILS]` and `[!LIKED]`: a head line, then `>` lines parsed as plan blocks. */
const QUOTED_BLOCK_RE = /^>\s?\[!(DIAGRAM|DETAILS|LIKED)\]\s*(.*)$/i;
const PALETTE_COLOR_RE = /^(primary|secondary):\s*(#[0-9a-fA-F]{6})\s*(.*)$/i;
const QUOTE_RE = /^>\s?(.*)$/;
const FX_OPTION_RE = /^(styles|subject|palette|art|stage|intensity):\s*(.+)$/i;
const DONE_RE = /^\[x\]\s+(.*)$/i;
/** A heading ending in `{section}` is listed under its plan in the Plans sidebar (see {@link planSections}). */
const SECTION_RE = /^(.*?)\s*\{section\}$/;
const FILE_RE = /(?:^|\/)(\d+)_(\d{4}-\d{2}-\d{2})_([^/]+)\.md$/;

/** Splits `styles:` / `subject:` / `art:` lines out of an fx block body; the rest is the note. */
function takeFxOptions(lines: string[]): { fx?: PlanFxOptions; body: string[] } {
    const fx: PlanFxOptions = {};
    const body: string[] = [];
    for (const raw of lines) {
        const option = FX_OPTION_RE.exec(raw.trim());
        if (!option) {
            body.push(raw);
            continue;
        }
        const key = option[1].toLowerCase() as keyof PlanFxOptions;
        if (key === 'subject' || key === 'palette') fx[key] = option[2].trim();
        else if (key === 'intensity') {
            const value = Number(option[2].trim());
            if (Number.isFinite(value)) fx.intensity = Math.max(0, Math.min(1, value));
        } else fx[key] = option[2].split(',').map((v) => v.trim()).filter((v) => v !== '');
    }
    return Object.keys(fx).length > 0 ? { fx, body } : { body };
}

/**
 * Parses a plan body into blocks: `#` headings, paragraphs (consecutive lines joined), nested `-`
 * bullets (indent to nest; an indented non-bullet line continues the previous bullet), `---` rules,
 * `> [!DECISION]` cards, `> [!PALETTE]` cards, and `> [!DIAGRAM]` / `> [!DETAILS]` / `> [!LIKED]` blocks (the following
 * `>` lines are the card body).
 */
export function parsePlanMarkdown(markdown: string): PlanBlock[] {
    const blocks: PlanBlock[] = [];
    let paragraph: string[] = [];
    let list: { items: PlanListItem[]; stack: { indent: number; item: PlanListItem }[] } | null = null;
    let decision: { question: string; lines: string[] } | null = null;
    let palette: { name: string; variant: PlanPaletteVariant; lines: string[] } | null = null;
    let studio: { title: string; lines: string[] } | null = null;
    let quoted: { kind: 'diagram' | 'details' | 'liked'; head: string; lines: string[] } | null = null;

    const flushParagraph = () => {
        if (paragraph.length > 0) blocks.push({ type: 'paragraph', text: paragraph.join(' ') });
        paragraph = [];
    };
    const flushList = () => {
        if (list) blocks.push({ type: 'list', items: list.items });
        list = null;
    };
    const flushDecision = () => {
        if (decision) {
            blocks.push({ type: 'decision', question: decision.question, blocks: parsePlanMarkdown(decision.lines.join('\n')) });
        }
        decision = null;
    };
    const flushPalette = () => {
        if (!palette) return;
        const missing: PlanPaletteColor = { hex: '', label: '' };
        let primary: PlanPaletteColor = missing;
        let secondary: PlanPaletteColor = missing;
        const options = palette.variant === 'fx' ? takeFxOptions(palette.lines) : { body: palette.lines };
        const body: string[] = [];
        for (const raw of options.body) {
            const color = PALETTE_COLOR_RE.exec(raw.trim());
            if (color) {
                const slot: PlanPaletteColor = { hex: color[2], label: color[3].trim() };
                if (color[1].toLowerCase() === 'primary') primary = slot;
                else secondary = slot;
                continue;
            }
            body.push(raw);
        }
        blocks.push({
            type: 'palette',
            name: palette.name,
            primary,
            secondary,
            blocks: parsePlanMarkdown(body.join('\n')),
            variant: palette.variant,
            ...(options.fx ? { fx: options.fx } : {}),
        });
        palette = null;
    };
    const flushStudio = () => {
        if (studio) {
            const { fx, body } = takeFxOptions(studio.lines);
            blocks.push({ type: 'fxStudio', title: studio.title, blocks: parsePlanMarkdown(body.join('\n')), ...(fx ? { fx } : {}) });
        }
        studio = null;
    };
    const flushQuoted = () => {
        if (quoted) {
            const body = parsePlanMarkdown(quoted.lines.join('\n'));
            blocks.push(
                quoted.kind === 'diagram'
                    ? { type: 'diagram', id: quoted.head, blocks: body }
                    : { type: quoted.kind, summary: quoted.head, blocks: body },
            );
        }
        quoted = null;
    };

    for (const line of markdown.split(/\r?\n/)) {
        const paletteStart = PALETTE_RE.exec(line);
        const decisionStart = DECISION_RE.exec(line);
        const studioStart = FX_STUDIO_RE.exec(line);
        const quotedStart = QUOTED_BLOCK_RE.exec(line);
        if (paletteStart || decisionStart || studioStart || quotedStart) {
            flushParagraph();
            flushList();
            flushDecision();
            flushPalette();
            flushStudio();
            flushQuoted();
            if (paletteStart) {
                palette = { name: paletteStart[2].trim(), variant: paletteStart[1] ? 'fx' : 'armory', lines: [] };
            }
            if (decisionStart) decision = { question: decisionStart[1].trim(), lines: [] };
            if (studioStart) studio = { title: studioStart[1].trim(), lines: [] };
            if (quotedStart) {
                const kind = quotedStart[1].toLowerCase() as 'diagram' | 'details' | 'liked';
                quoted = { kind, head: quotedStart[2].trim(), lines: [] };
            }
            continue;
        }
        if (quoted) {
            const quote = QUOTE_RE.exec(line);
            if (quote) {
                quoted.lines.push(quote[1]);
                continue;
            }
            flushQuoted();
        }
        if (studio) {
            const quote = QUOTE_RE.exec(line);
            if (quote) {
                studio.lines.push(quote[1]);
                continue;
            }
            flushStudio();
        }
        if (palette) {
            const quote = QUOTE_RE.exec(line);
            if (quote) {
                palette.lines.push(quote[1]);
                continue;
            }
            flushPalette();
        }
        if (decision) {
            const quote = QUOTE_RE.exec(line);
            if (quote) {
                decision.lines.push(quote[1]);
                continue;
            }
            flushDecision();
        }
        if (line.trim() === '') {
            flushParagraph();
            flushList();
            continue;
        }
        if (RULE_RE.test(line)) {
            flushParagraph();
            flushList();
            blocks.push({ type: 'rule' });
            continue;
        }
        const heading = HEADING_RE.exec(line);
        if (heading) {
            flushParagraph();
            flushList();
            const marked = SECTION_RE.exec(heading[2].trim());
            const text = marked ? marked[1] : heading[2].trim();
            const done = DONE_RE.exec(text);
            const level = heading[1].length;
            blocks.push({
                type: 'heading',
                level,
                text: done ? done[1] : text,
                ...(done ? { done: true as const } : {}),
                ...(marked ? { section: true as const } : {}),
            });
            continue;
        }
        const bullet = BULLET_RE.exec(line);
        if (bullet) {
            flushParagraph();
            list ??= { items: [], stack: [] };
            const indent = bullet[1].length;
            while (list.stack.length > 0 && list.stack[list.stack.length - 1].indent >= indent) list.stack.pop();
            const item: PlanListItem = { text: bullet[2].trim(), children: [] };
            const parent = list.stack[list.stack.length - 1];
            (parent ? parent.item.children : list.items).push(item);
            list.stack.push({ indent, item });
            continue;
        }
        if (list && /^\s+/.test(line) && list.stack.length > 0) {
            const last = list.stack[list.stack.length - 1].item;
            last.text = `${last.text} ${line.trim()}`;
            continue;
        }
        flushList();
        paragraph.push(line.trim());
    }
    flushParagraph();
    flushList();
    flushDecision();
    flushPalette();
    flushStudio();
    flushQuoted();
    return blocks;
}

/** T-shirt size of a plan item, from its `**Complexity:** Low | Medium | Large` line. */
export type PlanSize = 'sm' | 'md' | 'lg';

export const PLAN_SIZES: readonly PlanSize[] = ['sm', 'md', 'lg'];

export const PLAN_SIZE_LABELS: Record<PlanSize, string> = { sm: 'Sm', md: 'Md', lg: 'Lg' };

const COMPLEXITY_TO_SIZE: Record<string, PlanSize> = { low: 'sm', medium: 'md', large: 'lg' };
const COMPLEXITY_RE = /^\*\*Complexity:\*\*\s*(Low|Medium|Large)\b/i;

/** A `###` item: its heading, `[x]` state, size (null when it has no Complexity line) and body blocks. */
export interface PlanItem {
    kind: 'item';
    title: string;
    done: boolean;
    size: PlanSize | null;
    blocks: PlanBlock[];
}

/** A `##` section (e.g. a priority) with the items and loose blocks under it. */
export interface PlanGroup {
    kind: 'group';
    title: string;
    /** Set when the heading ends in `{section}`: the group is listed under its plan in the sidebar. */
    section?: true;
    children: (PlanItem | PlanLooseBlock)[];
}

export interface PlanLooseBlock {
    kind: 'block';
    block: PlanBlock;
}

/** Top-level piece of a plan body. */
export type PlanSection = PlanLooseBlock | PlanItem | PlanGroup;

function sizeFromBlocks(blocks: PlanBlock[]): PlanSize | null {
    for (const block of blocks) {
        if (block.type !== 'paragraph') continue;
        const match = COMPLEXITY_RE.exec(block.text);
        if (match) return COMPLEXITY_TO_SIZE[match[1].toLowerCase()];
    }
    return null;
}

/**
 * Builds the plan tree: each `##` heading groups what follows up to the next `#`/`##` heading or `---`
 * rule, and each `###` heading becomes an item holding the blocks up to the next heading of level 3 or
 * above or a rule. Anything outside a group or item stays a loose block.
 */
export function groupPlanSections(blocks: PlanBlock[]): PlanSection[] {
    const sections: PlanSection[] = [];
    let group: PlanGroup | null = null;
    let item: PlanItem | null = null;
    const add = (section: PlanItem | PlanLooseBlock) => (group ? group.children.push(section) : sections.push(section));

    for (const block of blocks) {
        const isRule = block.type === 'rule';
        const level = block.type === 'heading' ? block.level : null;
        if (isRule || (level != null && level <= 3)) item = null;
        if (isRule || (level != null && level <= 2)) group = null;

        if (block.type === 'heading' && block.level === 2) {
            group = { kind: 'group', title: block.text, children: [], ...(block.section ? { section: true as const } : {}) };
            sections.push(group);
        } else if (block.type === 'heading' && block.level === 3) {
            item = { kind: 'item', title: block.text, done: block.done === true, size: null, blocks: [] };
            add(item);
        } else if (item) {
            item.blocks.push(block);
        } else {
            add({ kind: 'block', block });
        }
    }
    for (const section of sections) {
        const items = section.kind === 'group' ? section.children : [section];
        for (const child of items) if (child.kind === 'item') child.size = sizeFromBlocks(child.blocks);
    }
    return sections;
}

/** Which plan items to hide. Items without a size are only hidden by `hideDone`. */
export interface PlanFilters {
    hideDone: boolean;
    hiddenSizes: readonly PlanSize[];
}

export const DEFAULT_PLAN_FILTERS: PlanFilters = { hideDone: false, hiddenSizes: [] };

export function isPlanItemVisible(item: PlanItem, filters: PlanFilters): boolean {
    if (filters.hideDone && item.done) return false;
    return item.size == null || !filters.hiddenSizes.includes(item.size);
}

/**
 * Applies the filters. A group whose items are all hidden is dropped (heading included); groups with no
 * items at all (e.g. "Suggested order") always stay. Returns how many items were hidden.
 */
export function filterPlanSections(
    sections: PlanSection[],
    filters: PlanFilters,
): { sections: PlanSection[]; hiddenCount: number } {
    let hiddenCount = 0;
    const keep = <T extends PlanSection>(section: T): boolean => {
        if (section.kind !== 'item' || isPlanItemVisible(section, filters)) return true;
        hiddenCount++;
        return false;
    };
    const out: PlanSection[] = [];
    for (const section of sections) {
        if (section.kind !== 'group') {
            if (keep(section)) out.push(section);
            continue;
        }
        const hadItems = section.children.some((c) => c.kind === 'item');
        const children = section.children.filter(keep);
        if (hadItems && !children.some((c) => c.kind === 'item')) continue;
        out.push({ ...section, children });
    }
    return { sections: out, hiddenCount };
}

/** The groups a plan marks as sections (`## Title {section}`), in order, for the sidebar's jump list. */
export function planSections(plan: Pick<PlanDoc, 'id' | 'sections'>): { title: string; anchor: string }[] {
    return plan.sections.flatMap((s) => (s.kind === 'group' && s.section ? [{ title: s.title, anchor: planSectionAnchor(plan.id, s.title) }] : []));
}

/** DOM id of a section's heading, so the sidebar can scroll to it. */
export function planSectionAnchor(planId: string, title: string): string {
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    return `plan-${planId}-section-${slug}`;
}

/** Every item in the plan, in order. */
export function planItems(sections: PlanSection[]): PlanItem[] {
    return sections.flatMap((s) => (s.kind === 'group' ? s.children : [s])).filter((s): s is PlanItem => s.kind === 'item');
}

/** Parses one plan file. The first `# Heading` is the title and is not repeated in the blocks. */
export function parsePlanDoc(id: string, slug: string, date: string, markdown: string): PlanDoc {
    const blocks = parsePlanMarkdown(markdown);
    const titleIndex = blocks.findIndex((b) => b.type === 'heading' && b.level === 1);
    const titleBlock = blocks[titleIndex];
    const title = titleBlock?.type === 'heading' ? titleBlock.text : slug;
    if (titleIndex >= 0) blocks.splice(titleIndex, 1);
    return { id, slug, date, title, blocks, sections: groupPlanSections(blocks) };
}

/** Builds plans from `{ path: markdown }` (files named `NNNN_YYYY-MM-DD_slug.md`), newest first. */
export function buildPlans(files: Record<string, string>): PlanDoc[] {
    return Object.keys(files)
        .filter((path) => FILE_RE.test(path))
        .map((path) => {
            const [, prefix, date, slug] = FILE_RE.exec(path)!;
            return parsePlanDoc(formatItemId(prefix), slug, date, files[path]);
        })
        .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

const PLAN_FILES = import.meta.glob('/docs/ideas/plans/*.md', {
    query: '?raw',
    import: 'default',
    eager: true,
}) as Record<string, string>;

export const PLANS: PlanDoc[] = buildPlans(PLAN_FILES);
