/**
 * Draws an {@link InlineDiffLine} list (from `research/inlineTextDiff.ts`): unchanged words in their own look
 * (amber for dynamic values, like `AbilityTooltip`), removed words in red, then a white arrow, then added words in green.
 */

import React from 'react';
import type { InlineDiffLine, InlineDiffToken } from '../../research/inlineTextDiff';

const REMOVED_CLASS = 'text-rose-400 no-underline';
const ADDED_CLASS = 'text-emerald-400 font-semibold';

/** The white arrow between removed words (red) and the words that replace them ("2 → 3"). */
export function DiffArrow() {
    return <span className="mx-[0.25em] font-normal text-white no-underline" aria-hidden>→</span>;
}

interface Run {
    op: InlineDiffToken['op'];
    tokens: InlineDiffToken[];
}

/** Groups adjacent tokens with the same op so each change is one span (one colour run, one arrow). */
function runsOf(tokens: readonly InlineDiffToken[]): Run[] {
    const runs: Run[] = [];
    for (const t of tokens) {
        const last = runs[runs.length - 1];
        if (last && last.op === t.op) last.tokens.push(t);
        else runs.push({ op: t.op, tokens: [t] });
    }
    return runs;
}

function SameToken({ token, staticClassName }: { token: InlineDiffToken; staticClassName: string }) {
    if (token.color) return <span style={{ color: token.color }}>{token.text}</span>;
    return <span className={token.dynamic ? 'text-amber-300' : staticClassName}>{token.text}</span>;
}

export function InlineDiffLineView({
    line,
    staticClassName = 'text-gray-200',
}: {
    line: InlineDiffLine;
    staticClassName?: string;
}) {
    const runs = runsOf(line.tokens);
    return (
        <div data-diff={line.kind}>
            {runs.map((run, i) => {
                const text = run.tokens.map((t) => t.text).join('');
                if (run.op === 'removed') {
                    return <del key={i} className={REMOVED_CLASS}>{text}</del>;
                }
                if (run.op === 'added') {
                    // An arrow after the removed words it replaces: "2 → 3".
                    const afterRemoved = runs[i - 1]?.op === 'removed';
                    return (
                        <React.Fragment key={i}>
                            {afterRemoved && <DiffArrow />}
                            <ins className={`${ADDED_CLASS} no-underline`}>{text}</ins>
                        </React.Fragment>
                    );
                }
                return run.tokens.map((t, j) => <SameToken key={`${i}-${j}`} token={t} staticClassName={staticClassName} />);
            })}
        </div>
    );
}

/** One diffed text, a line per `div`. */
export default function InlineDiffText({
    lines,
    className = '',
    staticClassName,
}: {
    lines: readonly InlineDiffLine[];
    className?: string;
    staticClassName?: string;
}) {
    return (
        <div data-classname="InlineDiffText" className={className}>
            {lines.map((line, i) => (
                <InlineDiffLineView key={i} line={line} staticClassName={staticClassName} />
            ))}
        </div>
    );
}
