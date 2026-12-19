/**
 * Diagrams for plan 0016 (multiplayer feel): how orders, previews and corrections flow today, and how each
 * proposal changes that. Player A (teal) is the host, Player B (violet) a joiner; amber is HTTP to the PHP
 * server, green is the WebRTC data channel.
 */
import React from 'react';
import type { PlanDiagramDef } from './types';
import {
    Arrow,
    Box,
    Chip,
    CurvedArrow,
    DG,
    Ground,
    Lifeline,
    MovingDot,
    Msg,
    Note,
    Panel,
    PolyArrow,
    Running,
    SizeBadge,
    TimeAxis,
    Txt,
    UnitToken,
} from './diagramKit';

/** Who talks to whom, today and proposed. */
function ArchitectureDiagram() {
    return (
        <g>
            <Panel x={8} y={8} w={364} h={284} title="Today: the server relays every order" accent={DG.http} />
            <Box x={125} y={48} w={130} h={48} title="PHP server" sub="orders · snapshots · fps" />
            <Box x={26} y={196} w={124} h={52} title="Player A · host" sub="runs ahead of disk" color={DG.host} />
            <Box x={230} y={196} w={124} h={52} title="Player B" sub="runs ahead, guessing" color={DG.joiner} />
            <Arrow x1={88} y1={196} x2={165} y2={96} color={DG.http} width={3} both />
            <Arrow x1={292} y1={196} x2={215} y2={96} color={DG.http} width={3} both />
            <Txt x={104} y={136} anchor="end" size={10.5} color={DG.http}>
                {['append, merge,', 'poll every 500 ms']}
            </Txt>
            <Txt x={276} y={136} size={10.5} color={DG.http}>
                {['append,', 'poll every 500 ms']}
            </Txt>
            <Arrow x1={150} y1={222} x2={230} y2={222} color={DG.mesh} width={1.5} style="dotted" both />
            <Txt x={190} y={266} anchor="middle" size={10.5} color={DG.mesh}>
                mesh: nudges and ghosts only (hints)
            </Txt>
            <Txt x={190} y={284} anchor="middle" size={10.5} color={DG.muted} italic>
                Every order crosses the server; both sides guess ahead.
            </Txt>
            <MovingDot path="M292,196 L215,96 L165,96 L88,196" color={DG.joiner} dur="2.4s" />

            <Panel x={388} y={8} w={364} h={284} title="Proposed: the host sequences over the mesh" accent={DG.mesh} />
            <Box x={505} y={48} w={130} h={48} title="PHP server" sub="durable log · late join" style="dashed" />
            <Box x={402} y={196} w={124} h={52} title="Player A · host" sub="sequencer" color={DG.host} />
            <Box x={614} y={196} w={124} h={52} title="Player B" sub="follows the host" color={DG.joiner} />
            <Arrow x1={526} y1={222} x2={614} y2={222} color={DG.mesh} width={3.5} both />
            <Txt x={570} y={212} anchor="middle" size={10.5} color={DG.mesh}>
                orders
            </Txt>
            <Txt x={570} y={242} anchor="middle" size={10.5} color={DG.mesh}>
                {['batches closed,', 'fingerprints']}
            </Txt>
            <Arrow x1={464} y1={196} x2={545} y2={96} color={DG.http} width={2} />
            <Txt x={484} y={136} anchor="end" size={10.5} color={DG.http}>
                {['persist-cycles', '(background)']}
            </Txt>
            <Arrow x1={676} y1={196} x2={595} y2={96} color={DG.faint} width={1.5} style="dashed" />
            <Txt x={656} y={136} size={10.5} color={DG.muted}>
                {['fallback when', 'the link is down']}
            </Txt>
            <Txt x={570} y={284} anchor="middle" size={10.5} color={DG.muted} italic>
                One peer hop; the server records, it doesn't relay.
            </Txt>
            <MovingDot path="M614,222 L526,222" color={DG.joiner} dur="0.6s" />
            <MovingDot path="M526,222 L614,222" color={DG.host} dur="0.6s" begin="0.3s" />
        </g>
    );
}

/** The last order of a pause, sent by the joiner: today's HTTP relay vs one mesh round trip. */
function OrderSequenceDiagram() {
    const L = { b: 60, s: 192, a: 324 };
    const R = { b: 440, a: 600, s: 712 };
    return (
        <g>
            <Panel x={8} y={8} w={368} h={404} title="Today: B sends the last order" accent={DG.http} />
            <Lifeline x={L.b} y={36} bottom={372} title="Player B" color={DG.joiner} />
            <Lifeline x={L.s} y={36} bottom={372} title="Server" color={DG.muted} />
            <Lifeline x={L.a} y={36} bottom={372} title="Player A · host" color={DG.host} />
            <Running x={L.b} y1={94} y2={372} color={DG.joiner} label="optimistic playahead" />
            <Running x={L.a} y1={290} y2={372} color={DG.host} />
            <Note x={L.b + 10} y={80} text="commits" color={DG.joiner} />
            <Msg y={110} from={L.b} to={L.s} label="POST /orders" />
            <Msg y={134} from={L.s} to={L.b} label="accepted" style="dashed" />
            <Msg y={158} from={L.b} to={L.a} label="nudge (no data)" color={DG.mesh} style="dotted" />
            <Msg y={184} from={L.a} to={L.s} label="GET heartbeat" />
            <Msg y={208} from={L.s} to={L.a} label="revision went up" style="dashed" />
            <Msg y={234} from={L.a} to={L.s} label="GET /orders" />
            <Msg y={258} from={L.s} to={L.a} label="order rows" style="dashed" />
            <Note x={L.a - 22} y={282} text="apply · resume" color={DG.host} />
            <Msg y={312} from={L.a} to={L.s} label="merge-applied" />
            <Msg y={338} from={L.b} to={L.s} label="poll: compare fp later" />
            <Txt x={192} y={396} anchor="middle" size={10.5} color={DG.muted} italic>
                ~4 HTTP round trips before the host moves (+500 ms if a nudge is lost)
            </Txt>

            <Panel x={384} y={8} w={368} h={404} title="Proposed: one mesh round trip" accent={DG.mesh} />
            <Lifeline x={R.b} y={36} bottom={372} title="Player B" color={DG.joiner} />
            <Lifeline x={R.a} y={36} bottom={372} title="Player A · host" color={DG.host} />
            <Lifeline x={R.s} y={36} bottom={372} title="Server" color={DG.muted} />
            <Running x={R.a} y1={150} y2={372} color={DG.host} />
            <Running x={R.b} y1={206} y2={372} color={DG.joiner} />
            <Note x={R.b + 10} y={80} text="commits" color={DG.joiner} />
            <Msg y={112} from={R.b} to={R.a} label="order (data channel)" color={DG.mesh} width={2.5} />
            <Note x={R.a - 6} y={138} text="check · apply · resume" color={DG.host} />
            <Msg y={176} from={R.a} to={R.b} label="batch closed {orders, fp}" color={DG.mesh} width={2.5} />
            <Note x={R.b + 30} y={198} text="apply · resume" color={DG.joiner} />
            <Msg y={238} from={R.a} to={R.s} label="persist-cycles" />
            <Txt x={R.s - 6} y={262} anchor="end" size={10} color={DG.muted} italic>
                background, batched
            </Txt>
            <Txt x={568} y={396} anchor="middle" size={10.5} color={DG.muted} italic>
                1 peer round trip (~50 ms); the server is off the critical path
            </Txt>
        </g>
    );
}

/** Today's three ITS commit modes on a tick line. */
function RewindTodayDiagram() {
    const M = 110;
    const P = 390;
    const E = 650;
    const rows: { y: number; name: string; why: string; keepEnd: number; color: string; note: string }[] = [
        { y: 150, name: 'rollback', why: 'shared the pause', keepEnd: M, color: DG.danger, note: 'rewind to the mark, ≥ 1 s fade' },
        { y: 214, name: 'plane', why: 'ran past Rocky', keepEnd: P, color: DG.http, note: "rewind to Rocky's pause" },
        { y: 278, name: 'in place', why: 'nobody else', keepEnd: E, color: DG.mesh, note: 'keep it (preview ≠ canon ⇒ desync)' },
    ];
    return (
        <g>
            <Txt x={14} y={22} weight={700} size={12.5}>
                Your preview, then what Continue does with it
            </Txt>
            <line x1={M} y1={58} x2={E + 60} y2={58} stroke={DG.border} strokeWidth={1} />
            {[
                { x: M, label: ['mark', 'you + Rocky wait'] },
                { x: P, label: ["Rocky's next", 'pause (dropped)'] },
                { x: E, label: ['preview', 'Done'] },
            ].map(({ x, label }) => (
                <g key={x}>
                    <line x1={x} y1={50} x2={x} y2={300} stroke={DG.border} strokeWidth={1} strokeDasharray="3 4" />
                    <Txt x={x} y={40} anchor="middle" size={10} color={DG.muted}>
                        {label}
                    </Txt>
                </g>
            ))}
            <rect x={M} y={66} width={E - M} height={16} rx={4} fill={DG.host} opacity={0.35} stroke={DG.host} />
            <Txt x={(M + E) / 2} y={78} anchor="middle" size={10.5} color={DG.text}>
                your preview: windup, hit, recovery (Rocky assumed to Wait)
            </Txt>
            {rows.map((row) => (
                <g key={row.name}>
                    <Txt x={14} y={row.y + 4} weight={700} size={12} color={row.color}>
                        {row.name}
                    </Txt>
                    <Txt x={14} y={row.y + 18} size={10} color={DG.muted}>
                        {row.why}
                    </Txt>
                    {row.keepEnd > M && <rect x={M} y={row.y - 4} width={row.keepEnd - M} height={8} rx={3} fill={row.color} opacity={0.8} />}
                    {row.keepEnd < E && (
                        <rect x={row.keepEnd} y={row.y - 4} width={E - row.keepEnd} height={8} rx={3} fill="none" stroke={DG.faint} strokeDasharray="3 3" />
                    )}
                    {row.keepEnd < E ? (
                        <CurvedArrow x1={E} y1={row.y - 8} x2={row.keepEnd + 2} y2={row.y - 8} cx={(E + row.keepEnd) / 2} cy={row.y - 40} color={row.color} width={2} />
                    ) : (
                        <Arrow x1={E} y1={row.y} x2={E + 50} y2={row.y} color={row.color} width={2} />
                    )}
                    <Txt x={row.keepEnd < E ? (E + row.keepEnd) / 2 : E - 6} y={row.y + 22} anchor={row.keepEnd < E ? 'middle' : 'end'} size={10.5} color={row.color}>
                        {row.note}
                    </Txt>
                </g>
            ))}
        </g>
    );
}

/** Proposal B: the preview runs on a shadow engine; the live engine only ever runs canon. */
function ShadowFlowDiagram() {
    return (
        <g>
            <Box x={20} y={36} w={210} h={54} title="Live engine" sub="canon only · parked at the mark" color={DG.host} />
            <Arrow x1={125} y1={90} x2={125} y2={146} color={DG.muted} />
            <Txt x={132} y={122} size={10.5} color={DG.muted}>
                clone at the mark
            </Txt>
            <Box x={20} y={146} w={210} h={54} title="Shadow engine" sub="your preview runs here" color={DG.ghost} style="dashed" />
            <Arrow x1={125} y1={200} x2={125} y2={256} color={DG.muted} />
            <Txt x={132} y={232} size={10.5} color={DG.muted}>
                drawn while you plan
            </Txt>
            <Box x={20} y={256} w={210} h={48} title="Renderer" sub="switches engines, no teardown" />

            <Arrow x1={230} y1={173} x2={268} y2={173} color={DG.muted} />
            <Chip x={300} y={173} text="Continue" color={DG.host} />
            <Arrow x1={333} y1={173} x2={348} y2={173} color={DG.muted} />
            <polygon points="410,128 470,173 410,218 350,173" fill={DG.panelLight} stroke={DG.http} strokeWidth={1.5} />
            <Txt x={410} y={166} anchor="middle" size={10.5} weight={600}>
                {['Can a teammate', 'still change it?']}
            </Txt>

            <PolyArrow points={[[410, 128], [410, 46], [496, 46]]} color={DG.mesh} width={1.8} />
            <Txt x={418} y={96} size={11} weight={700} color={DG.mesh}>
                No
            </Txt>
            <Box x={496} y={24} w={250} h={44} title="Fast-forward the live engine" sub="your order at the mark, ~20 ticks a frame" color={DG.mesh} />
            <Arrow x1={621} y1={68} x2={621} y2={84} color={DG.muted} />
            <Box x={496} y={84} w={250} h={44} title="Compare fingerprint rings" sub="live vs shadow, tick by tick" />
            <Arrow x1={560} y1={128} x2={560} y2={144} color={DG.muted} />
            <Arrow x1={684} y1={128} x2={684} y2={144} color={DG.muted} />
            <Box x={496} y={144} w={124} h={40} title="match" sub="swap, nothing moves" color={DG.mesh} titleSize={11.5} />
            <Box x={626} y={144} w={120} h={40} title="mismatch" sub="150 ms tween + log" color={DG.http} titleSize={11.5} />

            <PolyArrow points={[[410, 218], [410, 262], [496, 262]]} color={DG.joiner} width={1.8} />
            <Txt x={418} y={246} size={11} weight={700} color={DG.joiner}>
                Yes
            </Txt>
            <Box x={496} y={240} w={250} h={44} title="Apply your order to the live engine" sub="the view returns to the live world" color={DG.joiner} />
            <Arrow x1={621} y1={284} x2={621} y2={300} color={DG.muted} />
            <Box x={496} y={300} w={250} h={44} title="Show your plan as a ghost" sub="the turn plays on live once all lock in" color={DG.ghost} style="dashed" />

            <Txt x={20} y={336} size={10.5} color={DG.muted} italic>
                {['A teammate commits mid-preview: re-run the shadow from', 'the mark with their order and your picks (unseen).']}
            </Txt>
        </g>
    );
}

/** Units, wolves and rocks for the battle mock-ups, offset to (ox, oy). */
function MockScene({ ox, oy }: { ox: number; oy: number }) {
    return (
        <g>
            <Ground x={ox + 12} y={oy + 34} w={344} h={206} />
            <circle cx={ox + 190} cy={oy + 210} r={13} fill="#2b3a30" />
            <circle cx={ox + 60} cy={oy + 80} r={10} fill="#2b3a30" />
            <UnitToken x={ox + 270} y={oy + 102} color={DG.enemy} r={10} />
            <UnitToken x={ox + 292} y={oy + 182} color={DG.enemy} r={10} />
            <UnitToken x={ox + 322} y={oy + 140} color={DG.enemy} r={10} />
            <UnitToken x={ox + 84} y={oy + 168} color={DG.host} letter="S" />
            <UnitToken x={ox + 128} y={oy + 206} color={DG.joiner} letter="R" />
        </g>
    );
}

/** Visual example: committing at a shared pause, today vs with ghost plans. */
function GhostMockupDiagram() {
    const L = { ox: 8, oy: 8 };
    const R = { ox: 384, oy: 8 };
    return (
        <g>
            <Panel x={L.ox} y={L.oy} w={368} h={274} title="Today: Continue at a shared pause" accent={DG.danger} />
            <MockScene ox={L.ox} oy={L.oy} />
            <UnitToken x={L.ox + 210} y={L.oy + 118} color={DG.host} letter="S" opacity={0.3} />
            <rect x={L.ox + 12} y={L.oy + 34} width={344} height={206} rx={6} fill="#000" opacity={0.55} />
            <Txt x={L.ox + 184} y={L.oy + 136} anchor="middle" size={28} weight={800}>
                ⏪ Rewind
            </Txt>
            <Txt x={L.ox + 184} y={L.oy + 160} anchor="middle" size={11} color={DG.muted}>
                {['the canvas is captured and faded for ≥ 1 s,', 'then the view sits back at the mark']}
            </Txt>
            <Txt x={L.ox + 184} y={L.oy + 262} anchor="middle" size={10.5} color={DG.muted} italic>
                Feels like an undo you didn't ask for.
            </Txt>

            <Panel x={R.ox} y={R.oy} w={368} h={274} title="Proposed: plans are ghosts over a paused world" accent={DG.ghost} />
            <MockScene ox={R.ox} oy={R.oy} />
            <path
                d={`M ${R.ox + 84} ${R.oy + 168} Q ${R.ox + 150} ${R.oy + 160} ${R.ox + 210} ${R.oy + 118}`}
                fill="none"
                stroke={DG.host}
                strokeWidth={2}
                strokeDasharray="6 4"
            >
                <animate attributeName="stroke-dashoffset" from="0" to="-20" dur="0.8s" repeatCount="indefinite" />
            </path>
            <UnitToken x={R.ox + 210} y={R.oy + 118} color={DG.host} letter="S" dashed opacity={0.85} />
            <line x1={R.ox + 221} y1={R.oy + 114} x2={R.ox + 260} y2={R.oy + 104} stroke={DG.ghost} strokeWidth={2.5} strokeDasharray="2 3" />
            <circle cx={R.ox + 270} cy={R.oy + 102} r={16} fill="none" stroke={DG.ghost} strokeWidth={2}>
                <animate attributeName="r" values="12;18;12" dur="1.4s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="1;0.3;1" dur="1.4s" repeatCount="indefinite" />
            </circle>
            <Txt x={R.ox + 270} y={R.oy + 80} anchor="middle" size={12} weight={700} color={DG.ghost}>
                −14
            </Txt>
            <g>
                <path
                    d={`M ${R.ox + 128} ${R.oy + 206} L ${R.ox + 196} ${R.oy + 176} A 74 74 0 0 1 ${R.ox + 200} ${R.oy + 226} Z`}
                    fill={DG.joiner}
                    opacity={0.22}
                    stroke={DG.joiner}
                    strokeDasharray="3 3"
                >
                    <animateTransform
                        attributeName="transform"
                        type="rotate"
                        values={`-10 ${R.ox + 128} ${R.oy + 206};8 ${R.ox + 128} ${R.oy + 206};-10 ${R.ox + 128} ${R.oy + 206}`}
                        dur="2.6s"
                        repeatCount="indefinite"
                    />
                </path>
            </g>
            <Chip x={R.ox + 104} y={R.oy + 48} text="You · Fireball · Locked in ✓" color={DG.host} size={10} />
            <Chip x={R.ox + 278} y={R.oy + 48} text="Rocky · planning Swing Bat…" color={DG.joiner} size={10} />
            <circle cx={R.ox + 205} cy={R.oy + 48} r={3} fill={DG.joiner}>
                <animate attributeName="opacity" values="1;0.2;1" dur="1s" repeatCount="indefinite" />
            </circle>
            <Txt x={R.ox + 184} y={R.oy + 262} anchor="middle" size={10.5} color={DG.muted} italic>
                The world waits at the mark; the turn plays when both lock in.
            </Txt>
        </g>
    );
}

type Seg = [start: number, end: number, label: string];

const STORMY_ACTIONS: Seg[] = [
    [0, 2, 'Fireball'],
    [2, 4.5, 'Dash'],
    [4.5, 7, 'Bolt'],
    [7, 10, 'Fireball'],
];
const ROCKY_ACTIONS: Seg[] = [
    [0, 1.2, 'Swing'],
    [1.2, 3.4, 'Rock'],
    [3.4, 6, 'Wait'],
    [6, 8.3, 'Claw'],
    [8.3, 10, 'Rock'],
];

function ActionLane({ y, segs, color, x }: { y: number; segs: Seg[]; color: string; x: (t: number) => number }) {
    return (
        <g>
            {segs.map(([s, e, label]) => (
                <g key={s}>
                    <rect x={x(s) + 1} y={y} width={x(e) - x(s) - 2} height={16} rx={4} fill={color} opacity={0.32} stroke={color} />
                    <Txt x={x(s) + 12} y={y + 12} size={10}>
                        {label}
                    </Txt>
                </g>
            ))}
        </g>
    );
}

function PauseLine({ t, y1, y2, who, x }: { t: number; y1: number; y2: number; who: string; x: (t: number) => number }) {
    return (
        <g>
            <line x1={x(t)} y1={y1} x2={x(t)} y2={y2} stroke={DG.danger} strokeWidth={2} />
            <Txt x={x(t)} y={y1 - 4} anchor="middle" size={9.5} weight={700} color={DG.danger}>
                {`⏸${who}`}
            </Txt>
        </g>
    );
}

/** Proposal C: queued orders remove the stops a busy unit's next idle moment would cause. */
function QueueTimelineDiagram() {
    const x = (t: number) => 120 + t * 62;
    const today = [
        [1.2, 'R'],
        [2, 'S'],
        [3.4, 'R'],
        [4.5, 'S'],
        [6, 'R'],
        [7, 'S'],
        [8.3, 'R'],
    ] as const;
    const kept = [
        [1.2, 'R'],
        [2, 'S'],
        [6, 'R'],
        [7, 'S'],
    ] as const;
    const queued: { t: number; lane: 'S' | 'R'; from: number }[] = [
        { t: 3.4, lane: 'R', from: 2 },
        { t: 4.5, lane: 'S', from: 2 },
        { t: 8.3, lane: 'R', from: 7 },
    ];
    const section = (top: number, title: string, color: string) => (
        <g>
            <Txt x={14} y={top} weight={700} size={12.5} color={color}>
                {title}
            </Txt>
            <Txt x={14} y={top + 34} size={11} color={DG.host}>
                Stormy
            </Txt>
            <Txt x={14} y={top + 60} size={11} color={DG.joiner}>
                Rocky
            </Txt>
            <ActionLane y={top + 22} segs={STORMY_ACTIONS} color={DG.host} x={x} />
            <ActionLane y={top + 48} segs={ROCKY_ACTIONS} color={DG.joiner} x={x} />
            <TimeAxis y={top + 72} from={0} to={10} step={2} x={x} />
        </g>
    );
    return (
        <g>
            {section(24, 'Today · 7 stops, everyone waits at each', DG.danger)}
            {today.map(([t, who]) => (
                <PauseLine key={t} t={t} y1={40} y2={92} who={who} x={x} />
            ))}
            {section(150, 'With queued orders · 4 stops', DG.mesh)}
            {kept.map(([t, who]) => (
                <PauseLine key={t} t={t} y1={166} y2={218} who={who} x={x} />
            ))}
            {queued.map(({ t, lane, from }) => {
                const ly = lane === 'S' ? 180 : 206;
                return (
                    <g key={t}>
                        <CurvedArrow x1={x(from) + 2} y1={218} x2={x(t) - 2} y2={ly + 8} cx={(x(from) + x(t)) / 2} cy={250} color={DG.mesh} width={1.3} style="dashed" />
                        <circle cx={x(t)} cy={ly} r={8} fill={DG.bg} stroke={DG.mesh} strokeWidth={2} />
                        <Txt x={x(t)} y={ly + 4} anchor="middle" size={10} weight={700} color={DG.mesh}>
                            Q
                        </Txt>
                    </g>
                );
            })}
            <Txt x={14} y={284} size={10.5} color={DG.muted}>
                ⏸ the whole battle stops for that player's choice · Q an order queued at an earlier stop starts with no stop · dashed: where it was queued
            </Txt>
        </g>
    );
}

/** Proposal D: one shared pause instead of two back-to-back ones. */
function MergeWindowDiagram() {
    const x = (t: number) => 200 + t * 142;
    const row =(y: number, title: string, sub: string, color: string, body: React.ReactNode) => (
        <g>
            <Txt x={14} y={y + 12} weight={700} size={12} color={color}>
                {title}
            </Txt>
            <Txt x={14} y={y + 27} size={10} color={DG.muted}>
                {sub}
            </Txt>
            {body}
        </g>
    );
    const bar = (y: number, s: number, e: number, color: string, opacity = 0.35) => (
        <rect x={x(s)} y={y} width={x(e) - x(s)} height={14} rx={4} fill={color} opacity={opacity} stroke={color} />
    );
    return (
        <g>
            {row(
                20,
                'Today',
                '2 stops, one at a time',
                DG.danger,
                <g>
                    {bar(18, 0, 2, DG.host)}
                    {bar(38, 0, 2.4, DG.joiner)}
                    <PauseLine t={2} y1={14} y2={58} who="S" x={x} />
                    <PauseLine t={2.4} y1={14} y2={58} who="R" x={x} />
                    <Txt x={x(2) - 6} y={70} anchor="end" size={10} color={DG.muted}>
                        Stormy decides, Rocky watches
                    </Txt>
                    <Txt x={x(2.4) + 6} y={70} size={10} color={DG.muted}>
                        then Rocky decides, Stormy watches
                    </Txt>
                </g>,
            )}
            {row(
                96,
                'Pull in',
                'a wider co-op cancel',
                DG.mesh,
                <g>
                    <rect x={x(2)} y={90} width={x(2.6) - x(2)} height={46} fill={DG.mesh} opacity={0.12} />
                    <Txt x={x(2.3)} y={86} anchor="middle" size={9.5} color={DG.mesh}>
                        window
                    </Txt>
                    {bar(94, 0, 2, DG.host)}
                    {bar(114, 0, 2, DG.joiner)}
                    <rect x={x(2)} y={114} width={x(2.4) - x(2)} height={14} rx={4} fill="none" stroke={DG.joiner} strokeDasharray="3 3" />
                    <PauseLine t={2} y1={90} y2={134} who="S+R" x={x} />
                    <Txt x={x(2.4) + 8} y={125} size={10} color={DG.muted}>
                        Rocky's last 0.4 s cut; both plan
                    </Txt>
                </g>,
            )}
            {row(
                172,
                'Push back',
                'Stormy waits for Rocky',
                DG.ghost,
                <g>
                    {bar(170, 0, 2, DG.host)}
                    <line x1={x(2)} y1={177} x2={x(2.4)} y2={177} stroke={DG.host} strokeWidth={2} strokeDasharray="2 3" />
                    {bar(190, 0, 2.4, DG.joiner)}
                    <PauseLine t={2.4} y1={166} y2={210} who="S+R" x={x} />
                    <Txt x={x(2.4) + 8} y={181} size={10} color={DG.muted}>
                        Stormy idles 0.4 s; one pause
                    </Txt>
                </g>,
            )}
            <TimeAxis y={226} from={0} to={3.5} step={0.5} x={x} />
        </g>
    );
}

/** Proposal E: catching a desync early and fixing it over the mesh (ticks from lobby DA8A43). */
function DesyncRecoveryDiagram() {
    const x = (tick: number) => 110 + (tick - 1200) * 4.4;
    const checks = [1215, 1230, 1245, 1260];
    return (
        <g>
            <Txt x={14} y={40} weight={700} size={12} color={DG.danger}>
                Today
            </Txt>
            <line x1={x(1200)} y1={46} x2={x(1293)} y2={46} stroke={DG.host} strokeWidth={3} />
            <Txt x={x(1245)} y={30} anchor="middle" size={18} weight={800} color={DG.danger}>
                ✕
            </Txt>
            <Txt x={x(1245)} y={66} anchor="middle" size={10} color={DG.danger}>
                diverges at 1245
            </Txt>
            <line x1={x(1293)} y1={34} x2={x(1293)} y2={58} stroke={DG.http} strokeWidth={2} />
            <Txt x={x(1293)} y={28} anchor="middle" size={10} color={DG.http}>
                noticed at 1293 (next pause)
            </Txt>
            <rect x={x(1293) + 4} y={38} width={x(1336) - x(1293)} height={16} rx={4} fill={DG.http} opacity={0.25} stroke={DG.http} />
            <Txt x={x(1293) + 10} y={50} size={10} color={DG.text}>
                HTTP recovery tiers… or reload
            </Txt>

            <Txt x={14} y={130} weight={700} size={12} color={DG.mesh}>
                Proposed
            </Txt>
            <line x1={x(1200)} y1={136} x2={x(1260)} y2={136} stroke={DG.host} strokeWidth={3} />
            {checks.map((tick) => {
                const bad = tick > 1245;
                return (
                    <g key={tick}>
                        <rect
                            x={x(tick) - 6}
                            y={130}
                            width={12}
                            height={12}
                            transform={`rotate(45 ${x(tick)} 136)`}
                            fill={bad ? DG.danger : DG.mesh}
                        />
                        <Txt x={x(tick)} y={122} anchor="middle" size={9.5} color={bad ? DG.danger : DG.faint}>
                            {String(tick)}
                        </Txt>
                    </g>
                );
            })}
            <Txt x={x(1245)} y={160} anchor="middle" size={10} color={DG.danger}>
                diverges
            </Txt>
            <Txt x={x(1260)} y={176} anchor="middle" size={10} color={DG.danger}>
                caught 15 ticks later
            </Txt>
            <rect x={x(1260) + 8} y={128} width={x(1290) - x(1260)} height={16} rx={4} fill={DG.mesh} opacity={0.25} stroke={DG.mesh} />
            <Txt x={x(1260) + 14} y={140} size={10} color={DG.text}>
                state over mesh
            </Txt>
            <rect x={x(1290) + 12} y={128} width={x(1300) - x(1290)} height={16} rx={4} fill={DG.ghost} opacity={0.3} stroke={DG.ghost} />
            <Txt x={x(1295) + 12} y={162} anchor="middle" size={10} color={DG.ghost}>
                150 ms tween
            </Txt>
            <line x1={x(1300) + 16} y1={136} x2={x(1336)} y2={136} stroke={DG.host} strokeWidth={3} />
            <Txt x={x(1320)} y={122} anchor="middle" size={10} color={DG.mesh}>
                keeps playing
            </Txt>
            <TimeAxis y={196} from={1200} to={1340} step={20} x={x} unit="" />
            <Txt x={14} y={232} size={10.5} color={DG.muted}>
                Fingerprint ◆ every 15 ticks from the host over the mesh. Today the first compare comes at the next pause plane or heartbeat.
            </Txt>
        </g>
    );
}

/** How the items depend on each other. */
function RoadmapDiagram() {
    const W = 168;
    const H = 46;
    const nodes: Record<string, { x: number; y: number; id: string; title: string; size: 'Sm' | 'Md' | 'Lg'; color: string }> = {
        fade: { x: 16, y: 44, id: 'P0.1', title: 'Shorter rewind fade', size: 'Sm', color: DG.ghost },
        chips: { x: 16, y: 200, id: 'P1.2', title: 'Teammate status chips', size: 'Sm', color: DG.joiner },
        turn: { x: 16, y: 114, id: 'P1.1', title: 'TURN relay', size: 'Sm', color: DG.mesh },
        mesh: { x: 206, y: 80, id: 'P0.2', title: 'Orders over the mesh', size: 'Lg', color: DG.mesh },
        shadow: { x: 206, y: 160, id: 'P0.3', title: 'Shadow-engine preview', size: 'Lg', color: DG.ghost },
        fp: { x: 396, y: 44, id: 'P1.4', title: 'Fast desync catch + fix', size: 'Md', color: DG.mesh },
        queue: { x: 396, y: 114, id: 'P1.3', title: 'Order queueing', size: 'Md', color: DG.host },
        together: { x: 396, y: 200, id: 'P2.1', title: 'Plan-together window', size: 'Md', color: DG.joiner },
        migrate: { x: 586, y: 80, id: 'P2.3', title: 'Host migration', size: 'Lg', color: DG.mesh },
        banner: { x: 586, y: 150, id: 'P2.2', title: 'Background-host banner', size: 'Sm', color: DG.muted },
        rope: { x: 586, y: 206, id: 'P2.4', title: 'Optional decision rope', size: 'Sm', color: DG.muted },
    };
    const edges: [string, string][] = [
        ['turn', 'mesh'],
        ['mesh', 'fp'],
        ['mesh', 'migrate'],
        ['shadow', 'together'],
        ['chips', 'together'],
    ];
    return (
        <g>
            {['Quick wins', 'Foundations', 'Builds on them', 'Later'].map((label, i) => (
                <Txt key={label} x={16 + i * 190 + W / 2} y={24} anchor="middle" size={11} weight={700} color={DG.muted}>
                    {label}
                </Txt>
            ))}
            {edges.map(([from, to]) => {
                const a = nodes[from];
                const b = nodes[to];
                const x1 = a.x + W;
                const y1 = a.y + H / 2;
                const x2 = b.x;
                const y2 = b.y + H / 2;
                return <CurvedArrow key={`${from}-${to}`} x1={x1} y1={y1} x2={x2} y2={y2} cx={(x1 + x2) / 2} cy={(y1 + y2) / 2 + (y2 > y1 ? -14 : y2 < y1 ? 14 : 0)} color={DG.faint} width={1.5} />;
            })}
            {Object.entries(nodes).map(([key, n]) => (
                <g key={key}>
                    <rect x={n.x} y={n.y} width={W} height={H} rx={8} fill={DG.panelLight} stroke={n.color} strokeWidth={1.5} />
                    <Txt x={n.x + 10} y={n.y + 18} size={10} weight={700} color={n.color}>
                        {n.id}
                    </Txt>
                    <SizeBadge x={n.x + W - 32} y={n.y + 7} size={n.size} />
                    <Txt x={n.x + 10} y={n.y + 35} size={11.5} weight={600}>
                        {n.title}
                    </Txt>
                </g>
            ))}
        </g>
    );
}

export const MULTIPLAYER_DIAGRAMS: PlanDiagramDef[] = [
    { id: 'mp-architecture', title: 'Who talks to whom', size: [760, 300], Render: ArchitectureDiagram },
    { id: 'mp-order-sequence', title: 'The last order of a pause, step by step', size: [760, 420], Render: OrderSequenceDiagram },
    { id: 'mp-rewind-today', title: "Today's three commit modes", size: [760, 306], Render: RewindTodayDiagram },
    { id: 'mp-shadow-flow', title: 'Preview on a shadow engine: what Continue does', size: [760, 362], Render: ShadowFlowDiagram },
    { id: 'mp-ghost-mockup', title: 'What the player sees', size: [760, 290], Render: GhostMockupDiagram },
    { id: 'mp-queue-timeline', title: 'Two units over ten seconds', size: [760, 296], Render: QueueTimelineDiagram },
    { id: 'mp-merge-window', title: 'Two players going idle 0.4 s apart', size: [760, 250], Render: MergeWindowDiagram },
    { id: 'mp-desync-recovery', title: 'A desync, caught late vs caught early', size: [760, 244], Render: DesyncRecoveryDiagram },
    { id: 'mp-roadmap', title: 'Dependencies', size: [760, 262], Render: RoadmapDiagram },
];
