/**
 * The mirror familiar and the study's rune puzzle in plan 0018 (The Wizard's Tower missions). The two belong
 * together: each hit on a familiar shouts one rune of the study's answer.
 */
import React from 'react';
import type { PlanDiagramDef } from './types';
import { Arrow, DG, Txt } from './diagramKit';
import { along, Beats, ease, lerp, Loop, ramp, type Pt } from './diagramLoop';
import { BEATS_X, FIELD, FieldView, Flash, Hero, Magician, ProgressRing, SCENE_SIZE, Seal, Tag, TILE, WallLight, WT } from './wizardsTowerKit';

const GLASS = '#a5f3fc';

// ---- Runes ----

/** Line art for runes 1-8, in a box from -8 to 8. */
const GLYPHS: Record<number, string> = {
    1: 'M0 -8V8M0 -8L6 -2M0 0L6 6',
    2: 'M-5 8V-8L5 0L-5 3',
    3: 'M-6 -8L6 8M6 -8L-6 8M-6 0H6',
    4: 'M0 -8L6 0L0 8L-6 0Z',
    5: 'M-5 -8V8M5 -8V8M-5 -3L5 3',
    6: 'M0 8V-8M-6 -3L0 -8L6 -3',
    7: 'M-5 8V-8L0 -2L5 -8V8',
    8: 'M-5 -8L5 -3L-5 3L5 8',
};

function Glyph({ x, y, rune, scale = 1, color = WT.orchid, opacity }: Pt & { rune: number; scale?: number; color?: string; opacity?: number }) {
    return (
        <path
            d={GLYPHS[rune]}
            transform={`translate(${x} ${y}) scale(${scale})`}
            fill="none"
            stroke={color}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={opacity}
        />
    );
}

/** A rune in the study floor: `seen` 0..1 is how readable it is, `lit` once it has been activated. */
function RuneStone({ x, y, rune, seen = 1, lit = false }: Pt & { rune: number; seen?: number; lit?: boolean }) {
    return (
        <g>
            <circle cx={x} cy={y} r={15} fill={lit ? WT.orchid : '#2a2636'} fillOpacity={lit ? 0.3 : 1} stroke={lit ? WT.orchid : '#4b4560'} strokeWidth={lit ? 2.4 : 1.4} />
            <Glyph x={x} y={y} rune={rune} color={lit ? '#fdf4ff' : WT.orchid} opacity={seen} />
        </g>
    );
}

/** The example answer, as a loop. */
const ANSWER = [5, 2, 7, 3];

// ---- The mirror familiar ----

/** A raven gone wrong. `reflection` draws the slightly transparent copy; `hp` shows its health pips. */
function Familiar({ x, y, flip = false, reflection = false, hp }: Pt & { flip?: boolean; reflection?: boolean; hp?: number }) {
    const line = reflection ? GLASS : WT.orchid;
    return (
        <g transform={`translate(${x} ${y}) scale(1.3)`} opacity={reflection ? 0.6 : 1}>
            <g
                transform={flip ? 'scale(-1 1)' : undefined}
                fill={reflection ? '#1d3a4a' : '#160a24'}
                stroke={line}
                strokeWidth={1.5}
                strokeLinejoin="round"
            >
                <path d="M-6 3L-20 9L-15 3L-21 1Z" />
                <path d="M-8 4Q-7 -8 4 -8Q11 -8 10 -1Q8 9 -2 9Q-7 9 -8 4Z" />
                <path d="M-6 0L-12 -17L-5 -12L-3 -19L1 -10L4 -14L5 -3Z" />
                <path d="M9 -5L19 -1L9 1Z" />
            </g>
            <circle cx={flip ? -6 : 6} cy={-3.5} r={1.7} fill={line} />
            {hp !== undefined &&
                [0, 1, 2, 3].map((i) => <rect key={i} x={-15 + i * 8} y={15} width={6} height={4} rx={1} fill={i < hp ? DG.enemy : DG.border} />)}
        </g>
    );
}

function FamiliarDiagram() {
    const wizard = { x: 40, y: 132 };
    const left = { x: 190, y: 90 };
    const right = { x: 380, y: 176 };
    const hits = [3, 5, 7, 9];
    // The cycle can be entered anywhere: this one starts from the second rune.
    const shouts = [2, 7, 3, 5];
    const swapDelay = 0.35;
    const dead = hits[3];
    return (
        <Loop seconds={12} still={5.6}>
            {(t) => {
                const taken = hits.filter((h) => t >= h).length;
                const swaps = hits.slice(0, 3).filter((h) => t >= h + swapDelay).length;
                const out = ease(t, 0.6, 1.9);
                const spot = (p: Pt) => ({ x: lerp(wizard.x, p.x, out), y: lerp(wizard.y, p.y, out) });
                const body = spot(swaps % 2 ? right : left);
                const glass = spot(swaps % 2 ? left : right);
                const alive = t < dead;
                const appear = ramp(t, 0.6, 1);
                return (
                    <g>
                        <FieldView>
                            <circle cx={wizard.x} cy={wizard.y} r={46} fill={WT.violet} fillOpacity={0.25} stroke={WT.seal} strokeWidth={2} />
                            <Flash {...wizard} r={48} k={ramp(t, 0.3, 1)} />
                            <Magician {...wizard} presence={0.4} />
                            {alive && (
                                <g opacity={appear}>
                                    <line x1={body.x} y1={body.y} x2={glass.x} y2={glass.y} stroke={GLASS} strokeOpacity={0.35} strokeWidth={1.3} strokeDasharray="3 5" />
                                    <Familiar {...glass} reflection flip={swaps % 2 === 0} />
                                    <Familiar {...body} hp={4 - taken} flip={swaps % 2 === 1} />
                                </g>
                            )}
                            {hits.map((h, i) => {
                                const at = i % 2 ? right : left;
                                const other = i % 2 ? left : right;
                                const k = ramp(t, h, h + 1.7);
                                const rise = 1 - (1 - k) ** 3;
                                return (
                                    <g key={h}>
                                        <Flash {...at} r={26} k={ramp(t, h, h + 0.35)} color="#fde68a" />
                                        {i < 3 && <Flash {...at} r={34} k={ramp(t, h + swapDelay, h + swapDelay + 0.45)} color={GLASS} />}
                                        {i < 3 && <Flash {...other} r={34} k={ramp(t, h + swapDelay, h + swapDelay + 0.45)} color={GLASS} />}
                                        {i === 3 && <Flash {...at} r={44} k={ramp(t, h, h + 0.7)} />}
                                        {i === 3 && <Flash {...other} r={44} k={ramp(t, h, h + 0.7)} color={GLASS} />}
                                        {k > 0 && k < 1 && <Glyph x={at.x} y={at.y - 30 - 20 * rise} rune={shouts[i]} scale={1.5} color="#fdf4ff" opacity={k < 0.65 ? 1 : 1 - (k - 0.65) / 0.35} />}
                                    </g>
                                );
                            })}
                            <Hero {...along(t, [[0, 150, 190], [2.4, 156, 112]])} />
                            <Hero {...along(t, [[0, 440, 90], [3.6, 440, 90], [4.7, 414, 158]])} color={WT.heroB} letter="B" />
                        </FieldView>
                        <Beats
                            t={t}
                            x={BEATS_X}
                            y={30}
                            color={GLASS}
                            size={11.5}
                            beats={[
                                [0, 'It climbs out of the sealed wizard,', 'with a see-through copy of itself.'],
                                [3, 'Any hit does 1 damage. It shouts a', 'rune and trades places with the copy.'],
                                [5, 'Attacks pass through the copy, so', 'post someone beside each of them.'],
                                [9, 'Four hits, four runes, and it dies.'],
                            ]}
                        />
                        <Txt x={BEATS_X + 11} y={196} size={11.5} color={DG.muted}>
                            Heard so far:
                        </Txt>
                        {shouts.map((rune, i) => (
                            <g key={rune}>
                                <rect x={BEATS_X + 11 + i * 40} y={206} width={34} height={34} rx={6} fill={DG.panel} stroke={i < taken ? WT.orchid : DG.border} strokeWidth={1.4} />
                                {i < taken && <Glyph x={BEATS_X + 28 + i * 40} y={223} rune={rune} />}
                            </g>
                        ))}
                    </g>
                );
            }}
        </Loop>
    );
}

// ---- The study's rune puzzle ----

const RUNES: readonly (Pt & { rune: number })[] = [
    { rune: 1, x: 62, y: 62 },
    { rune: 2, x: 170, y: 54 },
    { rune: 3, x: 306, y: 60 },
    { rune: 4, x: 438, y: 76 },
    { rune: 5, x: 186, y: 208 },
    { rune: 6, x: 66, y: 196 },
    { rune: 7, x: 322, y: 206 },
    { rune: 8, x: 440, y: 196 },
];
/** The wall crystal's own stand-near time. */
const HOLD_SEC = 2;

function StudyRunesDiagram() {
    const steps = [
        { rune: 2, from: 0.8 },
        { rune: 7, from: 3.2 },
        { rune: 3, from: 5.6 },
        { rune: 5, from: 8 },
    ];
    const doneAt = 8 + HOLD_SEC;
    const pool = { x: 246, y: 132 };
    return (
        <Loop seconds={12.5} still={6.6}>
            {(t) => (
                <g>
                    <FieldView>
                        <rect x={FIELD.x} y={FIELD.y} width={FIELD.w} height={FIELD.h} fill="#05060c" opacity={0.5} />
                        <ellipse cx={pool.x} cy={pool.y} rx={52} ry={38} fill="#1e3a5f" opacity={0.7} />
                        <WallLight x={438} y={24} lit={1} radius={3.4 * TILE} />
                        <Seal {...pool} r={20} broken={t >= doneAt} />
                        <Flash {...pool} r={110} k={ramp(t, doneAt, doneAt + 1)} color={WT.seal} />
                        {RUNES.map((r) => {
                            const step = steps.find((s) => s.rune === r.rune);
                            const lit = step !== undefined && t >= step.from + HOLD_SEC;
                            const holding = step !== undefined && t >= step.from && !lit;
                            return (
                                <g key={r.rune}>
                                    <RuneStone {...r} seen={r.rune === 4 ? 0.12 : 1} lit={lit} />
                                    {holding && <ProgressRing x={r.x} y={r.y} r={1.5 * TILE} k={ramp(t, step.from, step.from + HOLD_SEC)} color={WT.orchid} />}
                                </g>
                            );
                        })}
                        <Tag x={438} y={104} text="hidden by light" color={WT.light} />
                        <Hero {...along(t, [[0, 120, 96], [0.7, 146, 72], [2.9, 146, 72], [5.4, 282, 78]])} />
                        <Hero {...along(t, [[0, 380, 160], [2.9, 346, 188], [5.3, 346, 188], [7.8, 210, 190]])} color={WT.heroB} letter="B" />
                    </FieldView>
                    <Beats
                        t={t}
                        x={BEATS_X}
                        y={30}
                        color={WT.orchid}
                        size={11.5}
                        beats={[
                            [0, 'Eight runes, readable only in the', 'dark. Stand by one for 2 s to wake it.'],
                            [3.2, 'Wake the four you heard, in the', 'order you heard them.'],
                            [5.6, 'Two heroes can take turns, so the', 'next one is already in place.'],
                            [doneAt, 'Right order: the seal breaks.', 'Wrong: all four go dark.'],
                        ]}
                    />
                    <Txt x={BEATS_X + 11} y={196} size={11.5} color={DG.muted}>
                        Woken, in order:
                    </Txt>
                    {steps.map((s, i) => (
                        <g key={s.rune}>
                            <rect x={BEATS_X + 11 + i * 40} y={206} width={34} height={34} rx={6} fill={DG.panel} stroke={t >= s.from + HOLD_SEC ? WT.orchid : DG.border} strokeWidth={1.4} />
                            {t >= s.from + HOLD_SEC && <Glyph x={BEATS_X + 28 + i * 40} y={223} rune={s.rune} />}
                        </g>
                    ))}
                </g>
            )}
        </Loop>
    );
}

// ---- Any starting point works ----

function RuneCycleDiagram() {
    const c = { x: 140, y: 122 };
    const spot = (i: number, r = 66): Pt => {
        const a = (i * Math.PI) / 2 - Math.PI / 2;
        return { x: c.x + Math.cos(a) * r, y: c.y + Math.sin(a) * r };
    };
    return (
        <Loop seconds={12} still={1.5}>
            {(t) => {
                const start = Math.floor(t / 3) % 4;
                const count = Math.min(4, Math.floor((t % 3) / 0.5) + 1);
                return (
                    <g>
                        {ANSWER.map((rune, i) => {
                            const order = (i - start + 4) % 4;
                            const on = order < count;
                            const a = spot(i);
                            const b = spot(i + 1);
                            const dx = b.x - a.x;
                            const dy = b.y - a.y;
                            return (
                                <g key={rune}>
                                    <Arrow x1={a.x + dx * 0.3} y1={a.y + dy * 0.3} x2={a.x + dx * 0.72} y2={a.y + dy * 0.72} color={DG.muted} width={2} />
                                    <circle cx={a.x} cy={a.y} r={22} fill={DG.panel} stroke={on ? WT.orchid : DG.border} strokeWidth={order === 0 ? 3.5 : 2} />
                                    <Glyph {...a} rune={rune} color={on ? '#fdf4ff' : WT.orchid} opacity={on ? 1 : 0.5} />
                                </g>
                            );
                        })}
                        <Txt x={c.x} y={c.y + 4} anchor="middle" size={12} color={DG.muted}>
                            one loop
                        </Txt>
                        {[0, 1, 2, 3].map((s) => {
                            const y = 14 + s * 42;
                            const on = s === start;
                            const order = [0, 1, 2, 3].map((i) => ANSWER[(s + i) % 4]);
                            return (
                                <g key={s} opacity={on ? 1 : 0.6}>
                                    <rect x={300} y={y} width={440} height={36} rx={7} fill={DG.panel} stroke={on ? WT.orchid : DG.border} strokeWidth={1.4} />
                                    {order.map((rune, i) => (
                                        <Glyph key={rune} x={326 + i * 38} y={y + 18} rune={rune} />
                                    ))}
                                    <Txt x={478} y={y + 22} size={13} weight={600}>
                                        {order.join(' ')}
                                    </Txt>
                                    <Txt x={724} y={y + 22} anchor="end" size={12.5} color={DG.mesh}>
                                        breaks the seal
                                    </Txt>
                                </g>
                            );
                        })}
                        <rect x={300} y={190} width={440} height={36} rx={7} fill={DG.panel} stroke={DG.border} strokeWidth={1.4} />
                        {[5, 7, 2, 3].map((rune, i) => (
                            <Glyph key={rune} x={326 + i * 38} y={208} rune={rune} color={DG.muted} />
                        ))}
                        <Txt x={478} y={212} size={13} weight={600} color={DG.muted}>
                            5 7 2 3
                        </Txt>
                        <Txt x={724} y={212} anchor="end" size={12.5} color={DG.danger}>
                            right runes, wrong order
                        </Txt>
                    </g>
                );
            }}
        </Loop>
    );
}

export const WIZARDS_TOWER_RUNE_DIAGRAMS: PlanDiagramDef[] = [
    { id: 'wt-runes', title: "Wizard's study: wake four runes in order", size: SCENE_SIZE, Render: StudyRunesDiagram },
    { id: 'wt-rune-cycle', title: 'The answer is a loop: start anywhere', size: [760, 240], Render: RuneCycleDiagram },
    { id: 'wt-familiar', title: 'The mirror familiar', size: SCENE_SIZE, Render: FamiliarDiagram },
];
