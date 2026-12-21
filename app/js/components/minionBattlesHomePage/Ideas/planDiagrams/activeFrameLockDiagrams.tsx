/**
 * Diagrams for plan 0017 (Active Frame Time Lock): what the lock does to a Rock Slide turn, how its window is
 * read from an ability's timings, how close casts share a lock, and how the mode is kept apart from the base
 * engine. Player A (teal) casts; Player B (violet) is a teammate; red is enemies; green rings mark actors that
 * move during a lock, grey dashed rings actors frozen by it.
 */
import React from 'react';
import type { PlanDiagramDef } from './types';
import { Arrow, Box, Chip, DG, Ground, Panel, PolyArrow, TimeAxis, Txt, UnitToken } from './diagramKit';

const FROZEN = '#64748b';
const ROCK = '#a07a52';
const WINDUP = DG.http;
const ACTIVE = DG.danger;
const COOLDOWN = '#475569';
const EXEMPT = DG.mesh;

/** Diagonal hatch fill for "frozen" bars. `id` must be unique per diagram (several share one page). */
function HatchDef({ id, color = FROZEN }: { id: string; color?: string }) {
    return (
        <defs>
            <pattern id={id} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width={6} height={6} fill={DG.bg} />
                <line x1={0} y1={0} x2={0} y2={6} stroke={color} strokeWidth={2} />
            </pattern>
        </defs>
    );
}

/** One bar on a timeline lane, from x1 to x2, centred on y. */
function Seg({
    x1,
    x2,
    y,
    color,
    label,
    hatch,
    h = 18,
    textColor = DG.bg,
}: {
    x1: number;
    x2: number;
    y: number;
    color: string;
    label?: string;
    /** Pattern id: draws the bar hatched (frozen). */
    hatch?: string;
    h?: number;
    textColor?: string;
}) {
    const w = Math.max(1, x2 - x1);
    return (
        <g>
            <rect
                x={x1}
                y={y - h / 2}
                width={w}
                height={h}
                rx={4}
                fill={hatch ? `url(#${hatch})` : color}
                stroke={hatch ? color : 'none'}
                strokeWidth={hatch ? 1.2 : 0}
                opacity={hatch ? 1 : 0.92}
            />
            {label && (
                <Txt x={x1 + w / 2} y={y + 3.8} anchor="middle" size={10} weight={600} color={hatch ? DG.text : textColor}>
                    {label}
                </Txt>
            )}
        </g>
    );
}

/** Pause-plane marker: a pause glyph on a vertical tick, with a label above. */
function PauseMark({
    x,
    y1,
    y2,
    label,
    color = DG.text,
    labelSide = 'above',
}: {
    x: number;
    y1: number;
    y2: number;
    label: string;
    color?: string;
    /** `'left'` puts the label beside the glyph, for marks at the start of a lane (under a panel title). */
    labelSide?: 'above' | 'left';
}) {
    return (
        <g>
            <line x1={x} y1={y1} x2={x} y2={y2} stroke={color} strokeWidth={1.2} strokeDasharray="3 3" />
            <circle cx={x} cy={y1} r={8} fill={DG.bg} stroke={color} strokeWidth={1.3} />
            <rect x={x - 3.5} y={y1 - 4} width={2.4} height={8} fill={color} />
            <rect x={x + 1.1} y={y1 - 4} width={2.4} height={8} fill={color} />
            {labelSide === 'above' ? (
                <Txt x={x} y={y1 - 13} anchor="middle" size={10} color={color}>
                    {label}
                </Txt>
            ) : (
                <Txt x={x - 13} y={y1 + 3.5} anchor="end" size={10} color={color}>
                    {label}
                </Txt>
            )}
        </g>
    );
}

function LaneLabel({ y, text, color = DG.muted }: { y: number; text: string; color?: string }) {
    return (
        <Txt x={24} y={y + 4} size={11} weight={600} color={color}>
            {text}
        </Txt>
    );
}

// ---- Rock Slide, off vs on ----

function RockSlideTimelineDiagram() {
    const x = (t: number) => 130 + t * 250;
    const hatch = 'aftl-hatch-rs';
    const onTop = 176;
    return (
        <g>
            <HatchDef id={hatch} />

            {/* Off */}
            <Panel x={8} y={8} w={744} h={158} title="Off (today): the world keeps moving through the punch" accent={DG.muted} />
            <LaneLabel y={60} text="A (caster)" color={DG.host} />
            <LaneLabel y={86} text="Rock" />
            <LaneLabel y={112} text="World" />
            <Seg x1={x(0)} x2={x(0.4)} y={60} color={WINDUP} label="windup" />
            <Seg x1={x(0.4)} x2={x(1.0)} y={60} color={ACTIVE} label="aim · charge · punch" />
            <Seg x1={x(1.0)} x2={x(1.7)} y={60} color={COOLDOWN} label="cooldown (can walk)" textColor={DG.text} />
            <Seg x1={x(0.85)} x2={x(1.6)} y={86} color={ROCK} label="rock flies" />
            <Seg x1={x(0)} x2={x(2.4)} y={112} color={EXEMPT} h={8} />
            <Txt x={x(1.75)} y={104} size={10} color={EXEMPT}>
                everyone keeps moving
            </Txt>
            <PauseMark x={x(0)} y1={42} y2={120} label="card + picks" labelSide="left" />
            <PauseMark x={x(1.7)} y1={42} y2={120} label="next order" />
            <TimeAxis y={132} from={0} to={2.4} step={0.4} x={x} />

            {/* On */}
            <Panel x={8} y={onTop} w={744} h={196} title="On: the world freezes while A's punch plays out" accent={ACTIVE} />
            <rect x={x(0.42)} y={onTop + 30} width={x(1.6) - x(0.42)} height={128} rx={6} fill={ACTIVE} opacity={0.07} stroke={ACTIVE} strokeOpacity={0.35} strokeDasharray="4 4" />
            <Txt x={(x(0.42) + x(1.6)) / 2} y={onTop + 44} anchor="middle" size={10.5} weight={700} color={ACTIVE}>
                Active Frame Time Lock
            </Txt>
            <LaneLabel y={onTop + 62} text="A (caster)" color={DG.host} />
            <LaneLabel y={onTop + 88} text="Rock" />
            <LaneLabel y={onTop + 114} text="Enemy hit" color={DG.enemy} />
            <LaneLabel y={onTop + 140} text="World" />

            <Seg x1={x(0)} x2={x(0.4)} y={onTop + 62} color={WINDUP} label="windup" />
            <Seg x1={x(0.42)} x2={x(1.0)} y={onTop + 62} color={ACTIVE} label="charge · punch" />
            <Seg x1={x(1.0)} x2={x(1.6)} y={onTop + 62} color={FROZEN} hatch={hatch} label="holds" />
            <Seg x1={x(1.6)} x2={x(2.3)} y={onTop + 62} color={COOLDOWN} label="cooldown (can walk)" textColor={DG.text} />

            <Seg x1={x(0.85)} x2={x(1.6)} y={onTop + 88} color={ROCK} label="rock flies" />

            <Seg x1={x(0)} x2={x(0.42)} y={onTop + 114} color={DG.enemy} h={8} />
            <Seg x1={x(0.42)} x2={x(1.1)} y={onTop + 114} color={FROZEN} hatch={hatch} label="frozen" />
            <Seg x1={x(1.1)} x2={x(1.42)} y={onTop + 114} color={DG.enemy} label="knocked back" />
            <Seg x1={x(1.42)} x2={x(1.6)} y={onTop + 114} color={FROZEN} hatch={hatch} />
            <Seg x1={x(1.6)} x2={x(2.4)} y={onTop + 114} color={DG.enemy} h={8} />

            <Seg x1={x(0)} x2={x(0.42)} y={onTop + 140} color={EXEMPT} h={8} />
            <Seg x1={x(0.42)} x2={x(1.6)} y={onTop + 140} color={FROZEN} hatch={hatch} label="everyone else frozen" />
            <Seg x1={x(1.6)} x2={x(2.4)} y={onTop + 140} color={EXEMPT} h={8} />

            <PauseMark x={x(0)} y1={onTop + 30} y2={onTop + 150} label="card" labelSide="left" />
            <PauseMark x={x(1.6)} y1={onTop + 30} y2={onTop + 150} label="combo / move" />

            {/* Playhead */}
            <line x1={x(0)} y1={onTop + 50} x2={x(0)} y2={onTop + 152} stroke={DG.text} strokeWidth={1.5} opacity={0.8}>
                <animate attributeName="x1" values={`${x(0)};${x(2.4)}`} dur="7s" repeatCount="indefinite" />
                <animate attributeName="x2" values={`${x(0)};${x(2.4)}`} dur="7s" repeatCount="indefinite" />
            </line>
            <TimeAxis y={onTop + 166} from={0} to={2.4} step={0.4} x={x} />
            <Txt x={744} y={onTop + 190} anchor="end" size={9.5} color={DG.faint}>
                x axis: seconds the player watches (cast seconds for A)
            </Txt>
        </g>
    );
}

// ---- The lock on the battlefield (animated) ----

/** On/off visibility over a loop, from keyTimes (0..1) at which it flips; starts off. */
function Blink({ times, dur, children }: { times: readonly number[]; dur: string; children: React.ReactNode }) {
    const keyTimes = [0, ...times];
    const values = keyTimes.map((_, i) => (i % 2 === 0 ? 0 : 1));
    return (
        <g opacity={0}>
            <animate attributeName="opacity" values={values.join(';')} keyTimes={keyTimes.join(';')} dur={dur} calcMode="discrete" repeatCount="indefinite" />
            {children}
        </g>
    );
}

function Ring({ x, y, r = 16, kind }: { x: number; y: number; r?: number; kind: 'exempt' | 'frozen' }) {
    return kind === 'exempt' ? (
        <circle cx={x} cy={y} r={r} fill="none" stroke={EXEMPT} strokeWidth={2.5} opacity={0.95} />
    ) : (
        <circle cx={x} cy={y} r={r} fill={FROZEN} fillOpacity={0.25} stroke={DG.muted} strokeWidth={1.5} strokeDasharray="3 3" />
    );
}

function LockFieldDiagram() {
    const dur = '6s';
    // Loop (seconds of 6): 0-0.8 world runs · 0.8 lock opens · 1.0 rock rises · 1.6-1.9 punch · 1.8-3.8 rock flies
    // · 2.53 hits E1 · 3.23 hits E2 · 4.0 lock ends: release pause · 4.8 world resumes, A walks to its move point.
    const k = (s: number) => Math.round((s / 6) * 10000) / 10000;
    const lockOn = k(0.8);
    const release = k(4.0);
    const resume = k(4.8);
    const caster = { x: 120, y: 140 };
    const e1 = { x: 330, y: 140 };
    const e2 = { x: 500, y: 140 };
    const e3 = { x: 470, y: 76 };
    const mate = { x: 190, y: 214 };
    const arrow = { x: 330, y: 206 };
    return (
        <g>
            <Ground x={16} y={38} w={728} h={210} />

            {/* Status line */}
            <Blink times={[lockOn, resume]} dur={dur}>
                <rect x={16} y={38} width={728} height={210} rx={6} fill="#1e293b" opacity={0.55} />
            </Blink>
            <g>
                <g opacity={1}>
                    <animate attributeName="opacity" values="1;0;1" keyTimes={`0;${lockOn};${resume}`} dur={dur} calcMode="discrete" repeatCount="indefinite" />
                    <Chip x={380} y={18} text="World running" color={EXEMPT} />
                </g>
                <Blink times={[lockOn, release]} dur={dur}>
                    <Chip x={380} y={18} text="Lock: only A's punch and what it hits move" color={ACTIVE} />
                </Blink>
                <Blink times={[release, resume]} dur={dur}>
                    <Chip x={380} y={18} text="Release pause: A picks a combo or a move point" color={DG.ghost} />
                </Blink>
            </g>

            {/* Lane telegraph */}
            <rect x={140} y={caster.y - 14} width={520} height={28} rx={4} fill={ACTIVE} opacity={0.08} />

            {/* Enemy E3, walking, frozen during the lock */}
            <g>
                <animateTransform
                    attributeName="transform"
                    type="translate"
                    values="0,0;-36,0;-36,0;-70,0"
                    keyTimes={`0;${lockOn};${resume};1`}
                    dur={dur}
                    repeatCount="indefinite"
                />
                <UnitToken x={e3.x} y={e3.y} color={DG.enemy} letter="E" />
                <Blink times={[lockOn, resume]} dur={dur}>
                    <Ring x={e3.x} y={e3.y} kind="frozen" />
                </Blink>
            </g>

            {/* Enemy arrow flying at B, frozen mid-air */}
            <g>
                <animateTransform
                    attributeName="transform"
                    type="translate"
                    values="0,0;-50,0;-50,0;-110,0"
                    keyTimes={`0;${lockOn};${resume};1`}
                    dur={dur}
                    repeatCount="indefinite"
                />
                <Arrow x1={arrow.x + 18} y1={arrow.y} x2={arrow.x - 10} y2={arrow.y} color={DG.enemy} width={2} />
                <Txt x={arrow.x + 24} y={arrow.y + 4} size={10} color={DG.muted}>
                    enemy arrow
                </Txt>
                <Blink times={[lockOn, resume]} dur={dur}>
                    <Ring x={arrow.x + 4} y={arrow.y} r={14} kind="frozen" />
                </Blink>
            </g>

            {/* Teammate B, frozen */}
            <g>
                <animateTransform
                    attributeName="transform"
                    type="translate"
                    values="0,0;20,0;20,0;44,0"
                    keyTimes={`0;${lockOn};${resume};1`}
                    dur={dur}
                    repeatCount="indefinite"
                />
                <UnitToken x={mate.x} y={mate.y} color={DG.joiner} letter="B" />
                <Txt x={mate.x + 18} y={mate.y + 26} size={10} color={DG.muted}>
                    teammate B
                </Txt>
                <Blink times={[lockOn, resume]} dur={dur}>
                    <Ring x={mate.x} y={mate.y} kind="frozen" />
                </Blink>
            </g>

            {/* E1: knocked up when the rock passes */}
            <g>
                <animateTransform
                    attributeName="transform"
                    type="translate"
                    values="0,0;0,0;0,-44;0,-44"
                    keyTimes={`0;${k(2.53)};${k(3.0)};1`}
                    dur={dur}
                    repeatCount="indefinite"
                />
                <UnitToken x={e1.x} y={e1.y} color={DG.enemy} letter="E" />
                <Blink times={[lockOn, k(2.53), k(3.0), resume]} dur={dur}>
                    <Ring x={e1.x} y={e1.y} kind="frozen" />
                </Blink>
                <Blink times={[k(2.53), k(3.0)]} dur={dur}>
                    <Ring x={e1.x} y={e1.y} r={17} kind="exempt" />
                </Blink>
                <Blink times={[k(2.53), resume]} dur={dur}>
                    <Txt x={e1.x + 18} y={e1.y - 14} size={11} weight={700} color={DG.danger}>
                        -12
                    </Txt>
                </Blink>
            </g>

            {/* E2: knocked down */}
            <g>
                <animateTransform
                    attributeName="transform"
                    type="translate"
                    values="0,0;0,0;0,46;0,46"
                    keyTimes={`0;${k(3.23)};${k(3.7)};1`}
                    dur={dur}
                    repeatCount="indefinite"
                />
                <UnitToken x={e2.x} y={e2.y} color={DG.enemy} letter="E" />
                <Blink times={[lockOn, k(3.23), k(3.7), resume]} dur={dur}>
                    <Ring x={e2.x} y={e2.y} kind="frozen" />
                </Blink>
                <Blink times={[k(3.23), k(3.7)]} dur={dur}>
                    <Ring x={e2.x} y={e2.y} r={17} kind="exempt" />
                </Blink>
                <Blink times={[k(3.23), resume]} dur={dur}>
                    <Txt x={e2.x + 18} y={e2.y - 14} size={11} weight={700} color={DG.danger}>
                        -12
                    </Txt>
                </Blink>
            </g>

            {/* The rock: rises, is punched, flies down the lane and settles */}
            <Blink times={[k(1.0)]} dur={dur}>
                <g>
                    <animateTransform
                        attributeName="transform"
                        type="translate"
                        values="0,0;0,0;490,0;490,0"
                        keyTimes={`0;${k(1.8)};${k(3.8)};1`}
                        dur={dur}
                        repeatCount="indefinite"
                    />
                    <rect x={139} y={caster.y - 11} width={22} height={22} rx={4} fill={ROCK} stroke="#d6b48c" strokeWidth={1.2} />
                    <Blink times={[k(1.8), k(3.8)]} dur={dur}>
                        <Ring x={150} y={caster.y} r={17} kind="exempt" />
                    </Blink>
                </g>
            </Blink>

            {/* Caster A: exempt through its active frames, then holds; walks to its move point after release */}
            <g>
                <animateTransform
                    attributeName="transform"
                    type="translate"
                    values="0,0;0,0;12,0;0,0;0,0;-30,40"
                    keyTimes={`0;${k(1.6)};${k(1.75)};${k(1.9)};${resume};1`}
                    dur={dur}
                    repeatCount="indefinite"
                />
                <UnitToken x={caster.x} y={caster.y} color={DG.host} letter="A" />
                <Blink times={[lockOn, k(1.9)]} dur={dur}>
                    <Ring x={caster.x} y={caster.y} r={17} kind="exempt" />
                </Blink>
                <Blink times={[k(1.9), release]} dur={dur}>
                    <Ring x={caster.x} y={caster.y} kind="frozen" />
                </Blink>
            </g>

            {/* Release pause: the move point */}
            <Blink times={[release, 1 - 1e-4]} dur={dur}>
                <Arrow x1={caster.x - 4} y1={caster.y + 16} x2={caster.x - 28} y2={caster.y + 38} color={DG.ghost} style="dashed" width={1.6} />
                <circle cx={caster.x - 30} cy={caster.y + 40} r={5} fill="none" stroke={DG.ghost} strokeWidth={1.6} />
            </Blink>


            {/* Legend */}
            <circle cx={36} cy={270} r={7} fill="none" stroke={EXEMPT} strokeWidth={2.5} />
            <Txt x={50} y={274} size={10.5} color={DG.text}>
                moves during the lock (the caster through its active frames, then what its cast made or hit)
            </Txt>
            <circle cx={36} cy={290} r={7} fill={FROZEN} fillOpacity={0.25} stroke={DG.muted} strokeWidth={1.5} strokeDasharray="3 3" />
            <Txt x={50} y={294} size={10.5} color={DG.text}>
                frozen: takes damage now, but moves, thinks and ticks buffs only after the lock
            </Txt>
        </g>
    );
}

// ---- Where the lock window comes from ----

function LockWindowDiagram() {
    const x = (t: number) => 40 + t * 300;
    const y = 66;
    const hatch = 'aftl-hatch-lw';
    return (
        <g>
            <HatchDef id={hatch} color={ACTIVE} />
            <Txt x={20} y={22} size={11.5} weight={700}>
                Rock Slide (0537) timing intervals, in cast seconds
            </Txt>
            <Seg x1={x(0)} x2={x(0.034)} y={y} color={DG.ghost} />
            <Seg x1={x(0.034)} x2={x(0.4)} y={y} color={WINDUP} label="windup" />
            <Seg x1={x(0.4)} x2={x(0.417)} y={y} color={DG.ghost} />
            <Seg x1={x(0.417)} x2={x(0.7)} y={y} color={ACTIVE} label="charge" />
            <Seg x1={x(0.7)} x2={x(1.0)} y={y} color={ACTIVE} label="punch" />
            <Seg x1={x(1.0)} x2={x(1.7)} y={y} color={COOLDOWN} label="cooldown" textColor={DG.text} />
            <Txt x={x(0)} y={y - 16} size={9.5} color={DG.ghost}>
                pick rock
            </Txt>
            <Txt x={x(0.408)} y={y - 16} anchor="middle" size={9.5} color={DG.ghost}>
                pick direction
            </Txt>

            {/* Rules */}
            <line x1={x(0.417)} y1={y + 12} x2={x(0.417)} y2={y + 104} stroke={DG.text} strokeDasharray="3 3" />
            <Txt x={x(0.417) - 6} y={y + 104} anchor="end" size={10} color={DG.text}>
                {['opens: first Active', 'window after the last pick']}
            </Txt>

            <Seg x1={x(0.417)} x2={x(1.0)} y={y + 30} color={EXEMPT} h={12} />
            <Txt x={x(1.0) + 8} y={y + 34} size={10} color={EXEMPT}>
                caster moves to the end of its last Active window
            </Txt>
            <Seg x1={x(0.85)} x2={x(1.6)} y={y + 52} color={ROCK} h={12} />
            <Txt x={x(1.6) + 8} y={y + 56} size={10} color={ROCK}>
                children: rock in flight, units it hit
            </Txt>
            <Seg x1={x(0.417)} x2={x(1.6)} y={y + 76} color={ACTIVE} hatch={hatch} h={14} />
            <Txt x={x(1.6) + 8} y={y + 80} size={10} color={ACTIVE}>
                holds until both are done (cap 4 s)
            </Txt>
            <line x1={x(1.6)} y1={y + 12} x2={x(1.6)} y2={y + 104} stroke={DG.text} strokeDasharray="3 3" />
            <Txt x={x(1.6) + 6} y={y + 104} size={10} color={DG.text}>
                {['ends: release pause, then the', 'cooldown runs in normal time']}
            </Txt>
            <Txt x={20} y={204} size={10} color={DG.faint}>
                Read from the timing structure only (no per-ability code). An ability can override it with a preset: default, strike only, none.
            </Txt>
        </g>
    );
}

// ---- Two players' casts share a lock ----

function SharedLockDiagram() {
    const x = (t: number) => 140 + t * 170;
    const hatch = 'aftl-hatch-2';
    const yA = 52;
    const yB = 82;
    const yC = 112;
    const yW = 142;
    return (
        <g>
            <HatchDef id={hatch} />
            <LaneLabel y={yA} text="A" color={DG.host} />
            <LaneLabel y={yB} text="B (close behind)" color={DG.joiner} />
            <LaneLabel y={yC} text="C (far behind)" color={DG.ghost} />
            <LaneLabel y={yW} text="World" />

            <rect x={x(0.4)} y={30} width={x(1.5) - x(0.4)} height={124} rx={6} fill={ACTIVE} opacity={0.07} stroke={ACTIVE} strokeOpacity={0.35} strokeDasharray="4 4" />
            <Txt x={x(0.4) + 4} y={22} size={10.5} weight={700} color={ACTIVE}>
                Shared lock
            </Txt>

            <Seg x1={x(0)} x2={x(0.4)} y={yA} color={WINDUP} label="windup" />
            <Seg x1={x(0.4)} x2={x(1.0)} y={yA} color={ACTIVE} label="active frames" />
            <Seg x1={x(1.0)} x2={x(1.5)} y={yA} color={FROZEN} hatch={hatch} label="holds" />
            <Seg x1={x(1.5)} x2={x(2.2)} y={yA} color={COOLDOWN} label="cooldown" textColor={DG.text} />

            <Seg x1={x(0.1)} x2={x(0.5)} y={yB} color={WINDUP} label="windup" />
            <Seg x1={x(0.5)} x2={x(1.1)} y={yB} color={ACTIVE} label="active frames" />
            <Seg x1={x(1.1)} x2={x(1.5)} y={yB} color={FROZEN} hatch={hatch} />
            <Seg x1={x(1.5)} x2={x(2.3)} y={yB} color={COOLDOWN} label="cooldown" textColor={DG.text} />

            <Seg x1={x(0.3)} x2={x(0.4)} y={yC} color={WINDUP} />
            <Seg x1={x(0.4)} x2={x(1.5)} y={yC} color={FROZEN} hatch={hatch} label="frozen mid-windup" />
            <Seg x1={x(1.5)} x2={x(2.1)} y={yC} color={WINDUP} label="windup" />
            <Seg x1={x(2.1)} x2={x(2.6)} y={yC} color={ACTIVE} label="own lock" />

            <Seg x1={x(0)} x2={x(0.4)} y={yW} color={EXEMPT} h={8} />
            <Seg x1={x(0.4)} x2={x(1.5)} y={yW} color={FROZEN} hatch={hatch} label="everyone else frozen" />
            <Seg x1={x(1.5)} x2={x(2.1)} y={yW} color={EXEMPT} h={8} />
            <Seg x1={x(2.1)} x2={x(2.6)} y={yW} color={FROZEN} hatch={hatch} />
            <Seg x1={x(2.6)} x2={x(3.5)} y={yW} color={EXEMPT} h={8} />

            <PauseMark x={x(1.5)} y1={30} y2={150} label="release pause: A + B" />
            <TimeAxis y={164} from={0} to={3.5} step={0.5} x={x} />
            <Txt x={20} y={196} size={10.5} color={DG.text}>
                {[
                    "B's windup ends within the share window (0.1 s) of A's lock opening, so B keeps winding up and joins it; both release at",
                    'the same pause. C is further back: it freezes with the world and gets its own lock. Each caster holds once its own strike ends.',
                ]}
            </Txt>
        </g>
    );
}

// ---- How the mode stays separate ----

function IsolationDiagram() {
    return (
        <g>
            <Box x={20} y={18} w={210} h={50} title="Lobby setting (host)" sub="Active Frame Time Lock · default off" color={DG.ghost} />
            <Box x={290} y={18} w={210} h={50} title="Remembered in this browser" sub="used for new lobbies" color={DG.ghost} style="dashed" />
            <Arrow x1={230} y1={43} x2={290} y2={43} color={DG.ghost} both />
            <Box x={540} y={18} w={200} h={50} title="Battle rules (engine state)" sub="latched at battle start · serialized" color={DG.host} />
            <PolyArrow points={[[125, 68], [125, 82], [600, 82], [600, 68]]} color={DG.host} />
            <Txt x={362} y={98} anchor="middle" size={10} color={DG.muted}>
                host writes it into the starting snapshot; checkpoints, replays and late joiners read it there
            </Txt>

            <Box x={20} y={122} w={200} h={56} title="Ability lock window" sub="derived from timings · optional preset" />
            <Box x={260} y={116} w={240} h={68} title="ActiveFrameLockController" sub="game/activeFrameLock/ · the only code that knows the mode" color={ACTIVE} titleColor={ACTIVE} />
            <Box x={540} y={122} w={200} h={56} title="Battle UI" sub="frozen tint · timeline · release pause" />
            <Arrow x1={690} y1={68} x2={470} y2={116} color={DG.host} />
            <Txt x={640} y={112} size={9.5} color={DG.muted}>
                only built when on
            </Txt>
            <Arrow x1={220} y1={150} x2={260} y2={150} />
            <Arrow x1={500} y1={150} x2={540} y2={150} />

            <Panel x={20} y={198} w={720} h={102} title="Generic engine pieces it drives (each useful without the mode)" accent={EXEMPT} />
            <Arrow x1={380} y1={184} x2={380} y2={198} />
            <Chip x={210} y={236} text="Time Stop: growable exempt set" color={EXEMPT} />
            <Chip x={550} y={236} text="sourceCastId on projectiles + hits" color={EXEMPT} />
            <Chip x={210} y={264} text="Cast decision point override" color={EXEMPT} />
            <Chip x={550} y={264} text="Rule-scoped tuning" color={EXEMPT} />
            <Txt x={380} y={291} anchor="middle" size={10} color={DG.muted}>
                Time Stop, Combo decision pause and Pause for final move already exist; these extend them
            </Txt>

            <rect x={20} y={308} width={720} height={28} rx={8} fill={DG.panel} stroke={DG.border} />
            <Txt x={380} y={326} anchor="middle" size={11} color={DG.text}>
                Base engine with the rule off: no controller, no new JSON fields, fingerprints byte-identical (guard test)
            </Txt>
        </g>
    );
}

// ---- Remembering the setting ----

function StickySettingDiagram() {
    return (
        <g>
            <Box x={16} y={56} w={170} h={56} title="Host flips the toggle" sub="Prepare or Options card" color={DG.ghost} />
            <Box x={240} y={16} w={200} h={50} title="This lobby's settings" sub="as Direct orders today" />
            <Box x={240} y={104} w={200} h={50} title="This browser" sub="localStorage (new)" color={DG.ghost} style="dashed" />
            <Arrow x1={186} y1={76} x2={240} y2={44} />
            <Arrow x1={186} y1={94} x2={240} y2={126} />

            <Panel x={490} y={8} w={256} h={168} title="A new lobby starts from" accent={DG.ghost} />
            <Txt x={506} y={56} size={11} color={DG.text}>
                {['1. Next mission or retry: the old', "lobby's settings (today)"]}
            </Txt>
            <Txt x={506} y={100} size={11} color={DG.text}>
                {['2. Otherwise: what this browser', 'remembers, sent on create (new)']}
            </Txt>
            <Txt x={506} y={144} size={11} color={DG.text}>
                3. Otherwise: the built-in default (off)
            </Txt>
            <Arrow x1={440} y1={41} x2={490} y2={56} color={DG.muted} style="dashed" />
            <Arrow x1={440} y1={129} x2={490} y2={100} color={DG.ghost} style="dashed" />
        </g>
    );
}

export const ACTIVE_FRAME_LOCK_DIAGRAMS: PlanDiagramDef[] = [
    { id: 'aftl-rockslide-timeline', title: 'Rock Slide with the mode off and on', size: [760, 382], Render: RockSlideTimelineDiagram },
    { id: 'aftl-lock-field', title: 'The lock on the battlefield', size: [760, 304], Render: LockFieldDiagram },
    { id: 'aftl-lock-window', title: "Reading the lock window from an ability's timings", size: [760, 214], Render: LockWindowDiagram },
    { id: 'aftl-shared-lock', title: "Two players' casts share one lock", size: [760, 226], Render: SharedLockDiagram },
    { id: 'aftl-isolation', title: 'How the mode stays separate from the base game', size: [760, 344], Render: IsolationDiagram },
    { id: 'aftl-sticky-setting', title: 'Remembering the setting for new lobbies', size: [760, 184], Render: StickySettingDiagram },
];
