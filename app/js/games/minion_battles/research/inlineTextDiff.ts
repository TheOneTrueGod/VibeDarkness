/**
 * Word-level inline diff of two texts, for the research preview's "inline" style: one description in which
 * removed words are marked and the added words follow them ("Deals [2 → 3] damage [3 → 5] times").
 *
 * Texts are lines of styled segments (an ability tooltip's static / dynamic spans), so unchanged words keep
 * their look. Lines are matched first (identical lines stay whole); a changed line is word-diffed against
 * the line it replaced (when one line replaced one line, or they share enough words), otherwise the old line
 * is marked removed and the new one added.
 */

import type { TooltipLineSegment } from '../abilities/tooltipLineSegments';

export type InlineDiffOp = 'same' | 'removed' | 'added';

/** One word, number, space run or punctuation mark of a diffed line, with the look of the segment it came from. */
export interface InlineDiffToken {
    text: string;
    op: InlineDiffOp;
    dynamic: boolean;
    color?: string;
}

/** A diffed line: `same` and `changed` lines mix ops, `removed` / `added` lines are wholly that op. */
export interface InlineDiffLine {
    kind: 'same' | 'changed' | 'removed' | 'added';
    tokens: InlineDiffToken[];
}

/** Share of a line's words (not spaces) two lines need in common to be diffed word by word rather than replaced. */
const MIN_LINE_SIMILARITY = 0.34;

/** Words (with apostrophes / hyphens inside), numbers (with decimals), space runs, then any single other character. */
const TOKEN_RE = /[\p{L}][\p{L}'’-]*|\d+(?:\.\d+)?|\s+|./gu;

type StyledToken = Omit<InlineDiffToken, 'op'>;

function tokenizeLine(segments: readonly TooltipLineSegment[]): StyledToken[] {
    const out: StyledToken[] = [];
    for (const seg of segments) {
        for (const text of seg.text.match(TOKEN_RE) ?? []) {
            out.push({ text, dynamic: seg.dynamic, ...(seg.color ? { color: seg.color } : {}) });
        }
    }
    return out;
}

function lineText(segments: readonly TooltipLineSegment[]): string {
    return segments.map((s) => s.text).join('');
}

function isSpace(text: string): boolean {
    return /^\s+$/.test(text);
}

/** Longest-common-subsequence edit script over `a` and `b` (equal by `key`), in reading order. */
function lcsOps<T>(a: readonly T[], b: readonly T[], key: (x: T) => string): { op: InlineDiffOp; a?: T; b?: T }[] {
    const n = a.length;
    const m = b.length;
    // dp[i][j]: LCS length of a[i..] and b[j..].
    const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) {
        for (let j = m - 1; j >= 0; j--) {
            dp[i][j] = key(a[i]) === key(b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
    }
    const ops: { op: InlineDiffOp; a?: T; b?: T }[] = [];
    let i = 0;
    let j = 0;
    while (i < n && j < m) {
        if (key(a[i]) === key(b[j])) {
            ops.push({ op: 'same', a: a[i], b: b[j] });
            i++;
            j++;
        } else if (dp[i + 1][j] >= dp[i][j + 1]) {
            ops.push({ op: 'removed', a: a[i++] });
        } else {
            ops.push({ op: 'added', b: b[j++] });
        }
    }
    while (i < n) ops.push({ op: 'removed', a: a[i++] });
    while (j < m) ops.push({ op: 'added', b: b[j++] });
    return ops;
}

/**
 * Word diff of two token lists. A lone space between two changes joins them ("[1 enemy → all enemies]", not
 * "[1 → all] [enemy → enemies]"), and inside each change the removed words come before the added ones.
 */
function diffTokens(before: readonly StyledToken[], after: readonly StyledToken[]): InlineDiffToken[] {
    const raw = lcsOps(before, after, (t) => t.text);
    const flat: InlineDiffToken[] = [];
    raw.forEach((o, idx) => {
        const isChange = (k: number) => raw[k] !== undefined && raw[k].op !== 'same';
        if (o.op === 'same' && isSpace(o.b!.text) && isChange(idx - 1) && isChange(idx + 1)) {
            flat.push({ ...o.a!, op: 'removed' }, { ...o.b!, op: 'added' });
        } else if (o.op === 'same') {
            flat.push({ ...o.b!, op: 'same' });
        } else {
            flat.push({ ...(o.op === 'removed' ? o.a! : o.b!), op: o.op });
        }
    });
    const out: InlineDiffToken[] = [];
    let removed: InlineDiffToken[] = [];
    let added: InlineDiffToken[] = [];
    const flush = () => {
        out.push(...removed, ...added);
        removed = [];
        added = [];
    };
    for (const t of flat) {
        if (t.op === 'removed') removed.push(t);
        else if (t.op === 'added') added.push(t);
        else {
            flush();
            out.push(t);
        }
    }
    flush();
    return out;
}

/** Share of words two lines have in common (0 to 1), by the longer line's word count. */
function wordSimilarity(a: readonly StyledToken[], b: readonly StyledToken[]): number {
    const words = (ts: readonly StyledToken[]) => ts.filter((t) => !isSpace(t.text));
    const wa = words(a);
    const wb = words(b);
    const longest = Math.max(wa.length, wb.length);
    if (longest === 0) return 1;
    const common = lcsOps(wa, wb, (t) => t.text).filter((o) => o.op === 'same').length;
    return common / longest;
}

function wholeLine(tokens: readonly StyledToken[], kind: 'same' | 'removed' | 'added'): InlineDiffLine {
    return { kind, tokens: tokens.map((t) => ({ ...t, op: kind })) };
}

/** Diffs two multi-line texts. Lines are lists of styled segments, as `parseTooltipLine` returns. */
export function diffInlineLines(
    beforeLines: readonly (readonly TooltipLineSegment[])[],
    afterLines: readonly (readonly TooltipLineSegment[])[],
): InlineDiffLine[] {
    const lineOps = lcsOps(beforeLines, afterLines, lineText);
    const out: InlineDiffLine[] = [];
    let removed: (readonly TooltipLineSegment[])[] = [];
    let added: (readonly TooltipLineSegment[])[] = [];
    const flush = () => {
        // Pair the run's old and new lines in order; a pair that shares too few words is a replacement.
        const pairs = Math.max(removed.length, added.length);
        const leftoverRemoved: InlineDiffLine[] = [];
        for (let k = 0; k < pairs; k++) {
            const a = removed[k] ? tokenizeLine(removed[k]) : null;
            const b = added[k] ? tokenizeLine(added[k]) : null;
            // A lone old line and its lone replacement are always diffed word by word.
            const oneForOne = removed.length === 1 && added.length === 1;
            if (a && b && (oneForOne || wordSimilarity(a, b) >= MIN_LINE_SIMILARITY)) {
                out.push(...leftoverRemoved.splice(0), { kind: 'changed', tokens: diffTokens(a, b) });
            } else {
                if (a) leftoverRemoved.push(wholeLine(a, 'removed'));
                if (b) out.push(...leftoverRemoved.splice(0), wholeLine(b, 'added'));
            }
        }
        out.push(...leftoverRemoved);
        removed = [];
        added = [];
    };
    for (const o of lineOps) {
        if (o.op === 'removed') removed.push(o.a!);
        else if (o.op === 'added') added.push(o.b!);
        else {
            flush();
            out.push(wholeLine(tokenizeLine(o.b!), 'same'));
        }
    }
    flush();
    return out;
}

/** Diffs two plain strings as one line each. */
export function diffInlineText(before: string, after: string): InlineDiffLine[] {
    return diffInlineLines(
        before === '' ? [] : [[{ text: before, dynamic: false }]],
        after === '' ? [] : [[{ text: after, dynamic: false }]],
    );
}

/** True when the diff changes anything. */
export function inlineDiffHasChanges(lines: readonly InlineDiffLine[]): boolean {
    return lines.some((l) => l.kind !== 'same');
}
