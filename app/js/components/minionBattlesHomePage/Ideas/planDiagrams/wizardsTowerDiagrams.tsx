/**
 * Diagrams for plan 0018 (The Wizard's Tower mission): the two-mission layout, the rooms, the story and the ideas set
 * aside. The rune puzzle and the mirror familiar are in `wizardsTowerRuneDiagrams.tsx`. Blue is the binding that still holds, violet and
 * orchid are the magician and his crystals, red is a telegraph. The tower map is drawn from the real castle segments.
 */
import React, { useMemo } from 'react';
import type { PlanDiagramDef } from './types';
import { Arrow, Box, Chip, DG, Panel, Txt } from './diagramKit';
import { along, Beats, ease, lerp, Loop, ramp, type Pt } from './diagramLoop';
import {
    BEATS_X,
    Crystal,
    CRYSTAL_R,
    Danger,
    DarkCreature,
    FIELD,
    Flash,
    FieldView,
    Hero,
    HERO_R,
    Lane,
    Magician,
    ProgressRing,
    S,
    SCENE_SIZE,
    Seal,
    Tag,
    TILE,
    Wall,
    WallLight,
    WT,
} from './wizardsTowerKit';
import { TERRAIN_PROPERTIES, TerrainType } from '../../../../games/minion_battles/terrain/TerrainType';
import { SEGMENT_62_44_GREAT_LIBRARY } from '../../../../games/minion_battles/storylines/WorldOfDarkness/MapSegments/castle/62_44_great_library';
import { SEGMENT_62_45_WIZARDS_STUDY } from '../../../../games/minion_battles/storylines/WorldOfDarkness/MapSegments/castle/62_45_wizards_study';
import { SEGMENT_63_44_ALCHEMY_LAB } from '../../../../games/minion_battles/storylines/WorldOfDarkness/MapSegments/castle/63_44_alchemy_lab';
import { SEGMENT_63_45_SUMMONING_CIRCLE } from '../../../../games/minion_battles/storylines/WorldOfDarkness/MapSegments/castle/63_45_summoning_circle';

// ---- The tower map ----

const ROOM_CELLS = 22;
const MAP = { x: 14, y: 14, cell: 6.4 };
const TOWER_ROOMS = [
    [SEGMENT_62_44_GREAT_LIBRARY, SEGMENT_63_44_ALCHEMY_LAB],
    [SEGMENT_62_45_WIZARDS_STUDY, SEGMENT_63_45_SUMMONING_CIRCLE],
] as const;

/** Centre of a tower cell (0..43 across all four rooms) in diagram units. */
function cell(col: number, row: number): Pt {
    return { x: MAP.x + (col + 0.5) * MAP.cell, y: MAP.y + (row + 0.5) * MAP.cell };
}

/** The four rooms' real terrain, one rect per run of equal cells in a row. */
function TowerTerrain() {
    const rects = useMemo(() => {
        const out: React.ReactNode[] = [];
        for (let row = 0; row < ROOM_CELLS * 2; row++) {
            const rooms = TOWER_ROOMS[Math.floor(row / ROOM_CELLS)];
            const cells: TerrainType[] = rooms.flatMap((room) => [...room.terrain[row % ROOM_CELLS]]);
            for (let col = 0; col < cells.length; ) {
                let end = col + 1;
                while (end < cells.length && cells[end] === cells[col]) end++;
                out.push(
                    <rect
                        key={`${col},${row}`}
                        x={MAP.x + col * MAP.cell}
                        y={MAP.y + row * MAP.cell}
                        width={(end - col) * MAP.cell + 0.3}
                        height={MAP.cell + 0.3}
                        fill={TERRAIN_PROPERTIES[cells[col]].color}
                    />,
                );
                col = end;
            }
        }
        return out;
    }, []);
    return (
        <g>
            {rects}
            <rect x={MAP.x} y={MAP.y} width={MAP.cell * 44} height={MAP.cell * 44} fill={DG.bg} opacity={0.5} />
        </g>
    );
}

/** Each seal: where it sits, the painted channel from it to the circle, and what breaking it gives him back. */
const SEALS = [
    { room: 'Alchemy lab', wakes: 'Crystal Ram: crystals charge', at: [36, 7], line: [[33, 10], [26, 17], [25, 18]] },
    { room: 'Binding circle', wakes: 'Shard Nova: crystals burst', at: [37, 37], line: [[35, 35], [25, 25]] },
    { room: 'Great library', wakes: 'Rearrange: crystals glide', at: [6, 6], line: [[6, 6], [18, 18]] },
    { room: "Wizard's study", wakes: 'Mirror Swap: he trades places', at: [7, 36], line: [[7, 36], [16, 27], [18, 25]] },
] as const;
const CIRCLE = [21.5, 21.5] as const;

function SealsMapDiagram() {
    const breakAt = [1.5, 3.5, 7.5, 9.5];
    const westFrom = 5.5;
    const half = MAP.cell * ROOM_CELLS;
    const partY = [14, 160];
    return (
        <g>
            <TowerTerrain />
            <Loop seconds={12.5} still={4}>
                {(t) => {
                    const broken = breakAt.map((b) => t >= b);
                    const count = broken.filter(Boolean).length;
                    const centre = cell(...CIRCLE);
                    const west = t >= westFrom;
                    return (
                        <g>
                            {SEALS.map((seal, i) => {
                                const points = seal.line.map(([c, r]) => cell(c, r));
                                const at = cell(seal.at[0], seal.at[1]);
                                return (
                                    <g key={seal.room}>
                                        <polyline
                                            points={points.map((p) => `${p.x},${p.y}`).join(' ')}
                                            fill="none"
                                            stroke={broken[i] ? DG.faint : WT.seal}
                                            strokeWidth={broken[i] ? 2 : 4}
                                            strokeDasharray={broken[i] ? '3 5' : '8 5'}
                                            strokeDashoffset={broken[i] ? 0 : -t * 14}
                                            strokeLinecap="round"
                                        />
                                        <Flash x={at.x} y={at.y} r={34} k={ramp(t, breakAt[i], breakAt[i] + 0.7)} color={WT.seal} />
                                        <Seal x={at.x} y={at.y} broken={broken[i]} r={14} />
                                        <Txt x={at.x} y={at.y + 5} anchor="middle" size={13} weight={700}>
                                            {`${i + 1}`}
                                        </Txt>
                                    </g>
                                );
                            })}
                            <rect x={MAP.x + (west ? half : 0)} y={MAP.y} width={half} height={half * 2} fill={DG.bg} opacity={0.72} />
                            <line x1={MAP.x + half} y1={MAP.y} x2={MAP.x + half} y2={MAP.y + half * 2} stroke={WT.light} strokeWidth={3} strokeDasharray="7 4" />
                            <circle cx={centre.x} cy={centre.y} r={29} fill={WT.violet} fillOpacity={0.15 + count * 0.17} stroke={count < 4 ? WT.seal : WT.orchid} strokeWidth={2.5} />
                            <Magician x={centre.x} y={centre.y + 3} presence={count / 4} />
                            {!west && <Tag x={cell(41, 10).x - 4} y={cell(41, 13).y} text="door" color={DG.muted} />}

                            {['Part 1: the east end', 'Part 2: the west end'].map((title, p) => {
                                const on = west === (p === 1);
                                return (
                                    <g key={title} opacity={on ? 1 : 0.55}>
                                        <Txt x={316} y={partY[p] + 12} size={14} weight={700} color={on ? DG.text : DG.muted}>
                                            {title}
                                        </Txt>
                                        {SEALS.slice(p * 2, p * 2 + 2).map((seal, k) => {
                                            const i = p * 2 + k;
                                            const y = partY[p] + 22 + k * 45;
                                            return (
                                                <g key={seal.room}>
                                                    <rect x={316} y={y} width={428} height={38} rx={7} fill={DG.panel} stroke={broken[i] ? WT.orchid : DG.border} strokeWidth={1.4} />
                                                    <Txt x={330} y={y + 24} size={14} weight={700} color={broken[i] ? WT.orchid : WT.seal}>
                                                        {`${i + 1}`}
                                                    </Txt>
                                                    <Txt x={352} y={y + 24} size={13} weight={600}>
                                                        {seal.room}
                                                    </Txt>
                                                    <Txt x={484} y={y + 24} size={12.5} color={broken[i] ? DG.text : DG.muted}>
                                                        {seal.wakes}
                                                    </Txt>
                                                </g>
                                            );
                                        })}
                                    </g>
                                );
                            })}
                            <Txt x={316} y={288} size={12} color={DG.muted}>
                                Amber: blocked for that mission. He stands on the line.
                            </Txt>
                        </g>
                    );
                }}
            </Loop>
        </g>
    );
}

// ---- The Mission Map nodes ----

/** Tower nodes in tile units, as in `mapNode` (a whole number is a tile's centre). */
function MissionNodesDiagram() {
    const tile = 58;
    const views = [
        {
            title: 'Today',
            x: 18,
            nodes: [
                { at: [64, 45], text: 'East Wall Walk', color: DG.muted },
                { at: [63, 45], text: "The Wizard's Tower", color: WT.seal },
                { at: [62.25, 44.75], text: 'The Court Magician', color: DG.enemy },
            ],
        },
        {
            title: 'With the split',
            x: 392,
            nodes: [
                { at: [64, 45], text: 'East Wall Walk', color: DG.muted },
                { at: [63, 45], text: 'Part 1: east end', color: WT.seal },
                { at: [62, 45], text: 'Part 2: west end (new)', color: WT.light },
                { at: [62.5, 44.5], text: 'The Court Magician', color: DG.enemy },
            ],
        },
    ] as const;
    return (
        <g>
            {views.map((view) => {
                const pos = ([col, row]: readonly [number, number]): Pt => ({ x: view.x + (col - 61.5) * tile, y: 44 + (row - 43.5) * tile });
                return (
                    <g key={view.title}>
                        <Txt x={view.x} y={24} size={14} weight={700}>
                            {view.title}
                        </Txt>
                        {[62, 63, 64].flatMap((col) =>
                            [44, 45].map((row) => {
                                const p = pos([col, row]);
                                return <rect key={`${col},${row}`} x={p.x - tile / 2} y={p.y - tile / 2} width={tile} height={tile} fill={col === 64 ? DG.panel : DG.panelLight} stroke={DG.border} />;
                            }),
                        )}
                        {view.nodes.slice(1).map((node, i) => {
                            const a = pos(view.nodes[i].at);
                            const b = pos(node.at);
                            const d = Math.hypot(b.x - a.x, b.y - a.y);
                            const k = 13 / d;
                            return <Arrow key={node.text} x1={lerp(a.x, b.x, k)} y1={lerp(a.y, b.y, k)} x2={lerp(b.x, a.x, k)} y2={lerp(b.y, a.y, k)} width={2} />;
                        })}
                        {view.nodes.map((node, i) => {
                            const p = pos(node.at);
                            const y = 62 + i * 27;
                            return (
                                <g key={node.text}>
                                    <circle cx={p.x} cy={p.y} r={11} fill={DG.bg} stroke={node.color} strokeWidth={2.4} />
                                    <Txt x={p.x} y={p.y + 4} anchor="middle" size={11} weight={700} color={node.color}>
                                        {`${i + 1}`}
                                    </Txt>
                                    <Txt x={view.x + tile * 3 + 14} y={y} size={12} color={node.color}>
                                        {`${i + 1}  ${node.text}`}
                                    </Txt>
                                </g>
                            );
                        })}
                    </g>
                );
            })}
        </g>
    );
}

// ---- The figure in the circle ----

const NOVA_SHARDS = 8;

function FigureLadderDiagram() {
    const steps = [
        ['Part 1 begins', 'Crystals hang still', 'still'],
        ['Lab broken', 'They ram', 'ram'],
        ['Binding broken', 'They burst', 'burst'],
        ['Library broken', 'They glide', 'glide'],
        ['Study broken', 'He swaps, and is free', 'swap'],
    ] as const;
    const w = 140;
    return (
        <Loop seconds={3} still={1.6}>
            {(t) => (
                <g>
                    {steps.map(([title, text, kind], i) => {
                        const x = 12 + i * (w + 9);
                        const c = { x: x + w / 2, y: 104 };
                        const spots: Pt[] = [
                            { x: c.x - 44, y: c.y + 6 },
                            { x: c.x + 44, y: c.y + 6 },
                        ];
                        const turn = kind === 'glide' ? ease(t, 0.5, 1.5) * Math.PI : 0;
                        const lunge = kind === 'ram' ? ease(t, 1.1, 1.4) - ease(t, 2.2, 2.8) : 0;
                        const swap = kind === 'swap' && t > 1.2;
                        return (
                            <g key={title}>
                                <Panel x={x} y={8} w={w} h={186} title={title} accent={i === 0 ? WT.seal : WT.orchid} />
                                <circle cx={c.x} cy={c.y} r={33} fill={WT.violet} fillOpacity={0.1 + i * 0.12} stroke={i < 4 ? WT.seal : WT.orchid} strokeWidth={1.6} strokeDasharray={i ? `${16 - i * 3} ${i * 3}` : undefined} />
                                {kind === 'ram' && <Lane a={spots[0]} b={{ x: spots[0].x + 26, y: c.y + 48 }} half={5} k={ramp(t, 0.2, 1.1)} />}
                                {spots.map((p, j) => {
                                    let at = p;
                                    if (kind === 'glide') {
                                        const a = turn + (j ? 0 : Math.PI);
                                        at = { x: c.x + Math.cos(a) * 44, y: c.y + 6 + Math.sin(a) * 44 };
                                    }
                                    if (kind === 'ram' && j === 0) at = { x: p.x + 26 * lunge, y: p.y + 42 * lunge };
                                    if (kind === 'swap' && j === 1 && swap) at = { x: c.x, y: c.y + 3 };
                                    return (
                                        <g key={j}>
                                            {kind === 'burst' &&
                                                t > 1.1 &&
                                                Array.from({ length: NOVA_SHARDS }, (_, k) => {
                                                    const a = (k / NOVA_SHARDS) * Math.PI * 2 + (j * Math.PI) / NOVA_SHARDS;
                                                    const d = 8 + (t - 1.1) * 14;
                                                    return <circle key={k} cx={at.x + Math.cos(a) * d} cy={at.y + Math.sin(a) * d} r={2.2} fill={WT.orchid} opacity={1 - ramp(t, 2, 2.9)} />;
                                                })}
                                            <Crystal {...at} glow={kind === 'burst' ? ramp(t, 0, 1.1) * (t < 1.1 ? 1 : 0) : 0} />
                                        </g>
                                    );
                                })}
                                {kind === 'swap' && <Flash x={spots[1].x} y={spots[1].y} r={24} k={ramp(t, 1.2, 1.7)} />}
                                <Magician x={swap ? spots[1].x : c.x} y={swap ? spots[1].y : c.y + 3} presence={i / 4} />
                                <Txt x={c.x} y={180} anchor="middle" size={11.5} color={DG.text}>
                                    {text}
                                </Txt>
                            </g>
                        );
                    })}
                </g>
            )}
        </Loop>
    );
}

// ---- Library: the shifting stacks (Rearrange) ----

/** A crystal landing hurts this far out: 40 px plus its own 12 px radius (`crystalLandingStrikeRadius`). */
const LANDING_R = 52 * S;
const GLIDE_SEC = 1;
const BEAT_SEC = 2.4;

function LibraryGateDiagram() {
    const colX = [180, 228, 276];
    const rowY = [60, 108, 156, 204];
    return (
        <Loop seconds={BEAT_SEC * 4} still={2}>
            {(t) => {
                const beat = Math.floor(t / BEAT_SEC);
                const into = t - beat * BEAT_SEC;
                const glide = ease(into, BEAT_SEC - GLIDE_SEC, BEAT_SEC);
                const crystals = colX.flatMap((x, c) =>
                    [0, 1].map((n) => {
                        const rows = [n * 2 + (c % 2), n * 2 + (1 - (c % 2))];
                        const from = rows[beat % 2];
                        const to = rows[(beat + 1) % 2];
                        return { x, y: lerp(rowY[from], rowY[to], glide), to: rowY[to], from: rowY[from] };
                    }),
                );
                const hero = along(t, [
                    [0, 100, 108],
                    [0.9, 180, 108],
                    [1.5, 180, 108],
                    [2.3, 228, 108],
                    [3.9, 228, 108],
                    [4.7, 276, 108],
                    [6.3, 276, 108],
                    [7.1, 400, 132],
                ]);
                return (
                    <g>
                        <FieldView>
                            <Wall x={150} y={FIELD.y} w={156} h={18} />
                            <Wall x={150} y={FIELD.y + FIELD.h - 18} w={156} h={18} />
                            {into > BEAT_SEC - GLIDE_SEC - 0.4 && crystals.map((c, i) => <Danger key={i} x={c.x} y={c.to} r={LANDING_R} />)}
                            {crystals.map((c, i) => (
                                <g key={i}>
                                    <Flash x={c.x} y={c.from} r={LANDING_R} k={beat > 0 ? ramp(into, 0, 0.4) : 0} />
                                    <Crystal x={c.x} y={c.y} />
                                </g>
                            ))}
                            <Seal x={425} y={132} broken={t > 8.2} r={20} />
                            <ProgressRing x={425} y={132} r={27} k={ramp(t, 7.1, 8.2)} />
                            <Hero {...hero} />
                        </FieldView>
                        <Beats
                            t={t}
                            x={BEATS_X}
                            y={34}
                            color={WT.orchid}
                            beats={[
                                [0, 'Six crystals fill the gap between', 'the shelves in a checkerboard.'],
                                [1, 'Red circles show where each one', 'will land. A landing hurts.'],
                                [1.5, 'The spot a crystal is leaving is', 'always safe, so step into it.'],
                                [6.6, 'Read three shifts and you are', 'through to the seal.'],
                            ]}
                        />
                    </g>
                );
            }}
        </Loop>
    );
}

// ---- Alchemy lab: his crystals break the crucible (Crystal Ram) ----

function CrucibleRamDiagram() {
    const centre = { x: 250, y: 132 };
    // Braces, in the order they break. The crystal rams from one to the next and stays where it stops.
    const braces: Pt[] = [
        { x: 190, y: 102 },
        { x: 250, y: 204 },
        { x: 318, y: 100 },
    ];
    const start: Pt = { x: 72, y: 62 };
    const each = 3;
    const windup = 0.9;
    return (
        <Loop seconds={each * 3 + 2} still={0.8}>
            {(t) => {
                const turn = Math.min(2, Math.floor(t / each));
                const into = t - turn * each;
                const stop = (i: number): Pt => {
                    const a = i === 0 ? start : stop(i - 1);
                    const d = Math.hypot(braces[i].x - a.x, braces[i].y - a.y);
                    const k = 1 - 15 / d;
                    return { x: lerp(a.x, braces[i].x, k), y: lerp(a.y, braces[i].y, k) };
                };
                const from = turn === 0 ? start : stop(turn - 1);
                const to = stop(turn);
                const ram = ease(into, windup + 0.3, windup + 0.65);
                const crystal = { x: lerp(from.x, to.x, ram), y: lerp(from.y, to.y, ram) };
                const isBroken = (i: number) => t >= i * each + windup + 0.62;
                const spilled = isBroken(2);
                // The hero stands in the lane as bait, then steps out of it.
                const bait = braces.map((b, i) => {
                    const a = i === 0 ? start : stop(i - 1);
                    return { x: lerp(a.x, b.x, 0.68), y: lerp(a.y, b.y, 0.68) };
                });
                const side = [{ x: 134, y: 140 }, { x: 188, y: 188 }, { x: 330, y: 170 }];
                const hero = along(t, [
                    [0, bait[0].x, bait[0].y],
                    [0.5, bait[0].x, bait[0].y],
                    [1.1, side[0].x, side[0].y],
                    [2.0, side[0].x, side[0].y],
                    [2.9, bait[1].x, bait[1].y],
                    [3.4, bait[1].x, bait[1].y],
                    [4.1, side[1].x, side[1].y],
                    [4.8, side[1].x, side[1].y],
                    [5.3, 250, 236],
                    [5.95, bait[2].x, bait[2].y],
                    [6.4, bait[2].x, bait[2].y],
                    [7.1, side[2].x, side[2].y],
                    [7.6, side[2].x, side[2].y],
                    [8.8, 410, 190],
                ]);
                const spill = ease(t, 7.7, 9.4);
                return (
                    <g>
                        <FieldView>
                            {spilled && <ellipse cx={centre.x} cy={centre.y} rx={34 + 80 * spill} ry={34 + 48 * spill} fill="#7DBDF0" opacity={0.3} />}
                            {t < each * 3 && into < windup + 0.65 && <Lane a={from} b={to} half={CRYSTAL_R * 1.4} k={ramp(into, 0, windup)} />}
                            <circle cx={centre.x} cy={centre.y} r={30} fill="#3f3f46" stroke="#a1a1aa" strokeWidth={3} />
                            <circle cx={centre.x} cy={centre.y} r={22} fill="#0ea5e9" opacity={spilled ? 0.25 : 0.9} />
                            <Seal {...centre} broken={spilled} r={14} />
                            {braces.map((b, i) => (
                                <g key={i} transform={`rotate(45 ${b.x} ${b.y})`} opacity={isBroken(i) ? 0.35 : 1}>
                                    <rect x={b.x - 8} y={b.y - 8} width={16} height={16} rx={2} fill="#78716c" stroke="#d6d3d1" strokeWidth={1.4} strokeDasharray={isBroken(i) ? '3 4' : undefined} />
                                </g>
                            ))}
                            {braces.map((b, i) => (
                                <Flash key={i} {...b} r={26} k={ramp(t, i * each + windup + 0.62, i * each + windup + 1.1)} color="#fde68a" />
                            ))}
                            <Crystal {...crystal} glow={into < windup && t < each * 3 ? ramp(into, 0, windup) : 0} />
                            <Hero {...hero} />
                        </FieldView>
                        <Beats
                            t={t}
                            x={BEATS_X}
                            y={34}
                            color={WT.orchid}
                            beats={[
                                [0, 'Your weapons only scratch the three', 'braces holding the great crucible.'],
                                [0.4, 'A crystal aims at you and winds up', 'for 0.9 s. Stand before a brace.'],
                                [1.1, 'Step aside. The ram hits the brace', 'instead and cracks it.'],
                                [3, 'It stays where it stops, so plan', 'where the next lane starts.'],
                                [7.5, 'Third brace: the crucible spills', 'and the seal breaks.'],
                            ]}
                        />
                    </g>
                );
            }}
        </Loop>
    );
}

// ---- Binding circle: hold your ground between the rings (Shard Nova) ----

const SHARD_SPEED = 150 * S;
const SHARD_TRAVEL = 420 * S;
const NOVA_WINDUP = 1.1;
const NOVA_EVERY = 3;

function BindingNovaDiagram() {
    const seal = { x: 252, y: 132 };
    const crystals: Pt[] = [
        { x: 132, y: 132 },
        { x: 372, y: 132 },
    ];
    const step = (Math.PI * 2) / NOVA_SHARDS;
    // Each ring is turned a quarter step from the last, which moves the safe spot by one tile.
    const rotation = (n: number) => (n % 2) * (step / 4);
    const safeY = (n: number) => seal.y + (n % 2 ? 0 : TILE);
    return (
        <Loop seconds={NOVA_EVERY * 4} still={2}>
            {(t) => {
                const cast = Math.floor(t / NOVA_EVERY);
                const into = t - cast * NOVA_EVERY;
                const winding = into < NOVA_WINDUP;
                const heroStops: [number, number, number][] = [[0, seal.x, safeY(3)]];
                for (let n = 0; n < 4; n++) {
                    heroStops.push([n * NOVA_EVERY + 0.35, seal.x, safeY(n + 3)]);
                    heroStops.push([n * NOVA_EVERY + 0.95, seal.x, safeY(n)]);
                }
                const hero = along(t, heroStops);
                const progress = ramp(t, 0.3, 10.3);
                return (
                    <g>
                        <FieldView>
                            <Seal {...seal} broken={progress >= 1} r={20} />
                            <ProgressRing {...seal} r={2 * TILE} k={progress} />
                            {crystals.map((c, i) => {
                                const base = (n: number) => (i === 0 ? rotation(n) : Math.PI - rotation(n) - step / 2);
                                return (
                                    <g key={i}>
                                        {winding &&
                                            Array.from({ length: NOVA_SHARDS }, (_, k) => {
                                                const a = base(cast) + k * step;
                                                const len = 14 + 26 * ramp(into, 0, NOVA_WINDUP);
                                                return <line key={k} x1={c.x} y1={c.y} x2={c.x + Math.cos(a) * len} y2={c.y + Math.sin(a) * len} stroke={DG.enemy} strokeWidth={2} opacity={0.8} />;
                                            })}
                                        {[cast - 1, cast].map((n) => {
                                            const d = (t - n * NOVA_EVERY - NOVA_WINDUP) * SHARD_SPEED;
                                            if (n < 0 || d <= 0 || d > SHARD_TRAVEL) return null;
                                            return Array.from({ length: NOVA_SHARDS }, (_, k) => {
                                                const a = base(n) + k * step;
                                                const p = { x: c.x + Math.cos(a) * d, y: c.y + Math.sin(a) * d };
                                                const inside = p.x > FIELD.x + 3 && p.x < FIELD.x + FIELD.w - 3 && p.y > FIELD.y + 3 && p.y < FIELD.y + FIELD.h - 3;
                                                return inside ? <circle key={`${n},${k}`} cx={p.x} cy={p.y} r={3.4} fill={WT.orchid} stroke={WT.violet} strokeWidth={1} /> : null;
                                            });
                                        })}
                                        <Crystal {...c} glow={winding ? ramp(into, 0, NOVA_WINDUP) : 0} />
                                    </g>
                                );
                            })}
                            <Hero {...hero} />
                        </FieldView>
                        <Beats
                            t={into}
                            x={BEATS_X}
                            y={34}
                            color={WT.orchid}
                            beats={[
                                [0, 'Breaking this seal takes a full round', 'inside the blue ring (10 s).'],
                                [0.3, 'Spokes show where the next shards', 'will fly. Find the gap between them.'],
                                [NOVA_WINDUP, 'Rings from both crystals cross over', 'the seal. Hold still in the gap.'],
                                [2.6, 'Each ring is turned a little, so the', 'safe spot moves by about a tile.'],
                            ]}
                        />
                        <Txt x={BEATS_X + 11} y={226} size={11.5} color={WT.seal}>
                            {`Seal: ${Math.round(progress * 100)}%`}
                        </Txt>
                    </g>
                );
            }}
        </Loop>
    );
}

// ---- Study: lead the beam onto the seal (Crystal Laser) ----

const BEAM_TURN = (32.5 * Math.PI) / 180;
/** Rock breaks after this much beam (`CRYSTAL_LASER_ROCK_HITS_TO_BREAK` pulses of 0.25 s). */
const ROCK_BREAK_SEC = 2.5;

function StudyBeamDiagram() {
    const emitter = { x: 60, y: 132 };
    const rock = { x: 300, y: 132, r: 15 };
    const aimEnd = 1.2;
    const heroStops: [number, number, number][] = [
        [0, 250, 48],
        [1.9, 250, 48],
        [3.6, 372, 128],
        [6.6, 372, 128],
        [7.4, 372, 128],
        [8.8, 330, 206],
    ];
    const rockAngle = Math.atan2(rock.y - emitter.y, rock.x - emitter.x);
    /** Beam angle and rock damage at `t`, stepped from the start so the beam really lags behind the hero. */
    const simulate = (t: number) => {
        const dt = 1 / 30;
        let angle = Math.atan2(48 - emitter.y, 250 - emitter.x);
        let chipped = 0;
        for (let s = aimEnd; s < t; s += dt) {
            const h = along(s, heroStops);
            const want = Math.atan2(h.y - emitter.y, h.x - emitter.x);
            angle += Math.max(-BEAM_TURN * dt, Math.min(BEAM_TURN * dt, want - angle));
            const onRock = Math.abs(Math.sin(angle - rockAngle)) * (rock.x - emitter.x) < rock.r;
            const heroNearer = h.x < rock.x;
            if (onRock && !heroNearer && chipped < ROCK_BREAK_SEC) chipped += dt;
        }
        return { angle, chipped };
    };
    return (
        <Loop seconds={9.5} still={4.6}>
            {(t) => {
                const hero = along(t, heroStops);
                const { angle, chipped } = simulate(Math.min(t, 8));
                const dir = { x: Math.cos(angle), y: Math.sin(angle) };
                const rockUp = chipped < ROCK_BREAK_SEC;
                const firing = t >= aimEnd && t < 8;
                const reach = (p: Pt, r: number) => {
                    const dx = p.x - emitter.x;
                    const dy = p.y - emitter.y;
                    const off = Math.abs(dx * dir.y - dy * dir.x);
                    return off < r ? dx * dir.x + dy * dir.y - Math.sqrt(r * r - off * off) : Infinity;
                };
                const edge = (FIELD.x + FIELD.w - emitter.x) / dir.x;
                const toHero = reach(hero, HERO_R + 7);
                const toRock = rockUp ? reach(rock, rock.r) : Infinity;
                const length = Math.min(edge, toHero, toRock);
                const end = { x: emitter.x + dir.x * length, y: emitter.y + dir.y * length };
                const shielded = firing && length === toHero;
                return (
                    <g>
                        <FieldView>
                            <ellipse cx={300} cy={132} rx={62} ry={50} fill="#1e3a5f" opacity={0.55} />
                            {t < aimEnd && <line x1={emitter.x} y1={emitter.y} x2={end.x} y2={end.y} stroke={DG.enemy} strokeWidth={1.6} strokeDasharray="6 4" />}
                            {firing && (
                                <g strokeLinecap="round">
                                    <line x1={emitter.x} y1={emitter.y} x2={end.x} y2={end.y} stroke={WT.orchid} strokeOpacity={0.35} strokeWidth={11} />
                                    <line x1={emitter.x} y1={emitter.y} x2={end.x} y2={end.y} stroke="#fdf4ff" strokeWidth={3.5} />
                                    <circle cx={end.x} cy={end.y} r={7 + Math.sin(t * 30) * 2} fill={WT.orchid} opacity={0.7} />
                                </g>
                            )}
                            {rockUp ? (
                                <g>
                                    <circle cx={rock.x} cy={rock.y} r={rock.r} fill="#757575" stroke="#d4d4d4" strokeWidth={1.5} />
                                    <Seal x={rock.x} y={rock.y} r={10} />
                                    <ProgressRing x={rock.x} y={rock.y} r={rock.r + 7} k={chipped / ROCK_BREAK_SEC} color={WT.orchid} />
                                </g>
                            ) : (
                                <g>
                                    <Seal x={rock.x} y={rock.y} r={13} broken />
                                    <Tag x={rock.x} y={rock.y - 26} text="broken" color={DG.muted} />
                                </g>
                            )}
                            <Crystal {...emitter} glow={t < 8 ? ramp(t, 0, aimEnd) : 0} scale={1.2} />
                            <Hero {...hero} />
                            {shielded && (
                                <path
                                    d={`M${hero.x - dir.x * 17 - dir.y * 11} ${hero.y - dir.y * 17 + dir.x * 11}Q${hero.x - dir.x * 24} ${hero.y - dir.y * 24} ${hero.x - dir.x * 17 + dir.y * 11} ${hero.y - dir.y * 17 - dir.x * 11}`}
                                    stroke="#fde68a"
                                    strokeWidth={4}
                                    fill="none"
                                    strokeLinecap="round"
                                />
                            )}
                        </FieldView>
                        <Beats
                            t={t}
                            x={BEATS_X}
                            y={34}
                            color={WT.orchid}
                            beats={[
                                [0, 'One crystal across the scrying pool', 'aims a thin beam at a hero.'],
                                [aimEnd, 'A raised shield stops it cold,', 'as it will in the boss fight.'],
                                [2, 'It turns slowly to follow you. Walk', 'behind the seal stone.'],
                                [3, 'The beam stops on the first thing it', 'meets: 2.5 s of it breaks the stone.'],
                                [5.4, 'The seal is gone, and so is your', 'cover. Shield up again.'],
                            ]}
                        />
                    </g>
                );
            }}
        </Loop>
    );
}

// ---- Echoes ----

function EchoFigure({ x, y, k, crown = false }: Pt & { k: number; crown?: boolean }) {
    return (
        <g transform={`translate(${x} ${y})`} opacity={k * 0.85} fill={WT.echo} fillOpacity={0.25} stroke={WT.echo} strokeWidth={1.4}>
            <path d="M-10 20L-6 -4Q0 -10 6 -4L10 20Z" />
            <circle cy={-13} r={6.5} />
            {crown && <path d="M-6 -20L-6 -27L-3 -23L0 -28L3 -23L6 -27L6 -20Z" fillOpacity={0.7} />}
        </g>
    );
}

/** The four scenes, in the order they play whichever seal breaks first. The lines are samples. */
const ECHO_SCENES: readonly { king: Pt; mage: Pt; line: string; prop: 'none' | 'drawing' | 'names' | 'closing' }[] = [
    { king: { x: 200, y: 120 }, mage: { x: 300, y: 132 }, prop: 'none', line: '"There is a traitor in my court. Build me a cage."' },
    { king: { x: 130, y: 80 }, mage: { x: 280, y: 132 }, prop: 'drawing', line: '"Who is it for?"  "You will know him."' },
    { king: { x: 250, y: 100 }, mage: { x: 420, y: 160 }, prop: 'names', line: 'He strikes out name after name. One is left.' },
    { king: { x: 130, y: 100 }, mage: { x: 290, y: 132 }, prop: 'closing', line: '"Step inside. Show me that it holds."' },
];
const ECHO_SEC = 3.4;

function EchoDiagram() {
    return (
        <Loop seconds={ECHO_SEC * 4} still={ECHO_SEC * 3 + 2}>
            {(t) => {
                const n = Math.min(3, Math.floor(t / ECHO_SEC));
                const into = t - n * ECHO_SEC;
                const { king, mage, line, prop } = ECHO_SCENES[n];
                const on = ease(into, 0, 0.6) * (1 - ease(into, ECHO_SEC - 0.5, ECHO_SEC));
                const act = ease(into, 0.7, 2);
                return (
                    <g>
                        <FieldView>
                            <Hero x={48} y={150} />
                            <Hero x={54} y={186} color={WT.heroB} letter="B" />
                            <DarkCreature x={446} y={60} />
                            <rect x={FIELD.x} y={FIELD.y} width={FIELD.w} height={FIELD.h} rx={6} fill="#0b1a24" opacity={0.62 * on} />
                            {(prop === 'drawing' || prop === 'closing') && (
                                <circle
                                    cx={mage.x}
                                    cy={mage.y + 6}
                                    r={44}
                                    fill={WT.seal}
                                    fillOpacity={prop === 'closing' ? 0.25 * act * on : 0}
                                    stroke={WT.seal}
                                    strokeWidth={prop === 'closing' ? 2 + 2 * act : 2}
                                    strokeDasharray={prop === 'drawing' ? `${276 * act} 276` : undefined}
                                    opacity={on}
                                />
                            )}
                            {prop === 'names' &&
                                [0, 1, 2, 3].map((i) => (
                                    <g key={i} opacity={on} stroke={WT.echo} strokeWidth={2.4} strokeLinecap="round">
                                        <line x1={296} y1={74 + i * 16} x2={352} y2={74 + i * 16} opacity={i === 3 ? 1 : 0.6} strokeWidth={5} />
                                        {i < 3 && <line x1={288} y1={76 + i * 16} x2={288 + 72 * ramp(act, i / 3, (i + 1) / 3)} y2={72 + i * 16} stroke={DG.enemy} />}
                                    </g>
                                ))}
                            <EchoFigure {...king} k={on} crown />
                            <EchoFigure {...mage} k={on} />
                            {on > 0.2 && <Tag x={252} y={224} text={line} color={WT.echo} />}
                        </FieldView>
                        <Beats
                            t={t}
                            x={BEATS_X}
                            y={34}
                            color={WT.echo}
                            beats={[
                                [0, 'Part 1, first seal: the king asks', 'his mage for a prison.'],
                                [ECHO_SEC, 'Part 1, second seal: the mage draws', 'it. The king will not say for whom.'],
                                [ECHO_SEC * 2, 'Part 2, first seal: alone, the king', 'crosses out everyone he trusts.'],
                                [ECHO_SEC * 3, 'Part 2, second seal: the mage steps', 'in to test it. The king closes it.'],
                            ]}
                        />
                        <Txt x={BEATS_X + 11} y={222} size={11.5} color={DG.muted}>
                            {['Time is stopped while a scene plays,', 'enemies included.']}
                        </Txt>
                    </g>
                );
            }}
        </Loop>
    );
}

// ---- Writing you can only read in the dark ----

function DarkWritingDiagram() {
    const lamp = { x: 240, y: 24 };
    const words = ['do not', 'let him', 'count', 'to four'];
    return (
        <Loop seconds={9} still={4.5}>
            {(t) => {
                const lit = 1 - ease(t, 1.8, 2.4) + ease(t, 6.8, 7.4);
                const dark = 1 - lit;
                const creep = ease(t, 3, 6.6) * (1 - ease(t, 7.2, 8.2));
                return (
                    <g>
                        <FieldView>
                            <rect x={FIELD.x} y={FIELD.y} width={FIELD.w} height={FIELD.h} rx={6} fill="#05060c" opacity={0.3 + 0.45 * dark} />
                            <Wall x={150} y={FIELD.y} w={180} h={14} />
                            <WallLight {...lamp} lit={lit} radius={6 * TILE} />
                            <g opacity={dark}>
                                {words.map((word, i) => (
                                    <g key={word} transform={`rotate(${-6 + i * 4} ${150 + i * 62} 126)`}>
                                        <Txt x={150 + i * 62} y={126} anchor="middle" size={17} weight={600} italic color={WT.orchid}>
                                            {word}
                                        </Txt>
                                    </g>
                                ))}
                                <path d="M120 142Q240 156 366 142" fill="none" stroke={WT.orchid} strokeWidth={1.4} strokeDasharray="3 5" />
                            </g>
                            <DarkCreature x={40 + 60 * creep} y={214 - 30 * creep} opacity={dark} />
                            <DarkCreature x={468 - 66 * creep} y={206 - 24 * creep} opacity={dark} />
                            <DarkCreature x={456 - 50 * creep} y={48 + 20 * creep} opacity={dark} />
                            <Hero {...along(t, [[0, 250, 110], [1.2, 246, 56], [2.6, 246, 56], [3.6, 240, 176], [5.8, 240, 176], [6.6, 246, 56]])} />
                        </FieldView>
                        <Beats
                            t={t}
                            x={BEATS_X}
                            y={34}
                            color={WT.orchid}
                            beats={[
                                [0, 'A lit room is safe, and shows', 'nothing on the floor.'],
                                [1.6, 'Stand by a lit wall crystal again', 'to put it out on purpose.'],
                                [2.6, 'In the dark the magician’s own', 'writing glows. Creatures rise too.'],
                                [6.4, 'Read it, then relight and leave', 'before the room fills up.'],
                            ]}
                        />
                    </g>
                );
            }}
        </Loop>
    );
}

// ---- Leave one seal standing ----

function LeaveOneDiagram() {
    const rows = [
        ['Library', 'He never cages a hero with crystals'],
        ['Alchemy lab', 'Volleys send two fewer crystals'],
        ['Binding circle', 'His rings never thicken when enraged'],
        ['Study', 'Crystal Laser starts at 30%, not 50%'],
    ];
    return (
        <Loop seconds={8} still={1}>
            {(t) => {
                const left = Math.floor(t / 2);
                return (
                    <g>
                        <Panel x={12} y={8} w={250} h={236} title="Tower: open three, or all four" accent={WT.seal} />
                        <Panel x={330} y={8} w={418} h={236} title="Boss fight: what stays sealed stays weak" accent={WT.orchid} />
                        {rows.map(([room, effect], i) => {
                            const y = 58 + i * 43;
                            const on = i === left;
                            return (
                                <g key={room}>
                                    <Seal x={44} y={y} r={14} broken={!on} />
                                    <Txt x={70} y={y - 1} size={13} weight={600} color={on ? WT.seal : DG.muted}>
                                        {room}
                                    </Txt>
                                    <Txt x={70} y={y + 14} size={11} color={DG.faint}>
                                        {on ? 'left standing' : 'broken'}
                                    </Txt>
                                    {on && <Arrow x1={200} y1={y} x2={346} y2={y} color={WT.seal} width={2} />}
                                    <g opacity={on ? 1 : 0.4}>
                                        <rect x={350} y={y - 17} width={384} height={34} rx={7} fill={DG.panelLight} stroke={on ? WT.seal : DG.border} strokeWidth={1.4} />
                                        <Txt x={364} y={y + 4.5} size={12.5}>
                                            {effect}
                                        </Txt>
                                    </g>
                                </g>
                            );
                        })}
                        <Txt x={28} y={234} size={11.5} color={WT.light}>
                            All four open: harder boss, better reward
                        </Txt>
                    </g>
                );
            }}
        </Loop>
    );
}

// ---- Finale: swapped into the circle ----

function SwapFinaleDiagram() {
    const circle = { x: 368, y: 132 };
    const heroes = [
        { from: { x: 70, y: 84 }, color: WT.heroA, letter: 'A' },
        { from: { x: 116, y: 132 }, color: WT.heroB, letter: 'B' },
        { from: { x: 70, y: 180 }, color: '#4ade80', letter: 'C' },
    ];
    const ring = heroes.map((_, i) => {
        const a = Math.PI + ((i - 1) * Math.PI) / 3;
        return { x: circle.x + Math.cos(a) * 74, y: circle.y + Math.sin(a) * 74 };
    });
    return (
        <Loop seconds={9} still={5}>
            {(t) => {
                const frozen = ease(t, 1.2, 1.7) * (1 - ease(t, 6, 6.4));
                const shatter = ramp(t, 6.2, 7);
                return (
                    <g>
                        <FieldView>
                            <Seal x={104} y={222} r={13} broken={t > 0.9} />
                            <Flash x={104} y={222} r={50} k={ramp(t, 0.9, 1.5)} color={WT.seal} />
                            <Wall x={190} y={FIELD.y} w={16} h={86} />
                            <Wall x={190} y={166} w={16} h={86} />
                            <circle cx={circle.x} cy={circle.y} r={98} fill={WT.violet} fillOpacity={0.18} stroke={t < 6.2 ? WT.seal : WT.orchid} strokeWidth={2} />
                            <rect x={FIELD.x} y={FIELD.y} width={FIELD.w} height={FIELD.h} rx={6} fill="#1e1036" opacity={0.45 * frozen} />
                            {[0, 1, 2, 3].map((i) => {
                                const a = (i * Math.PI) / 2 + Math.PI / 4;
                                const out = 24 + 74 * (1 - shatter);
                                return shatter < 1 ? (
                                    <line
                                        key={i}
                                        x1={circle.x + Math.cos(a) * 18}
                                        y1={circle.y + Math.sin(a) * 18}
                                        x2={circle.x + Math.cos(a) * out}
                                        y2={circle.y + Math.sin(a) * out}
                                        stroke={WT.seal}
                                        strokeWidth={3}
                                        strokeDasharray="6 3"
                                        opacity={1 - shatter}
                                    />
                                ) : null;
                            })}
                            {heroes.map((h, i) => {
                                const at = 2.6 + i * 0.9;
                                const swapped = t >= at;
                                return (
                                    <g key={h.letter}>
                                        <Crystal {...(swapped ? h.from : ring[i])} glow={swapped ? 0 : ramp(t, at - 0.8, at)} />
                                        <Hero {...(swapped ? ring[i] : h.from)} color={h.color} letter={h.letter} />
                                        <Flash {...h.from} r={34} k={ramp(t, at, at + 0.5)} />
                                        <Flash {...ring[i]} r={34} k={ramp(t, at, at + 0.5)} />
                                    </g>
                                );
                            })}
                            <Magician {...circle} presence={shatter} scale={1.25} />
                            <rect x={FIELD.x} y={FIELD.y} width={FIELD.w} height={FIELD.h} rx={6} fill="#000000" opacity={ease(t, 8, 8.8)} />
                        </FieldView>
                        <Beats
                            t={t}
                            x={BEATS_X}
                            y={34}
                            color={WT.orchid}
                            beats={[
                                [0, 'The last seal breaks.'],
                                [1.2, 'Time stops. Crystals in the great', 'circle light up, one per hero.'],
                                [2.6, 'One by one, each hero trades places', 'with a crystal: Mirror Swap.'],
                                [6, 'The chains shatter. He looks up.'],
                                [7.6, 'Cut to black. The boss mission starts', 'where you are standing.'],
                            ]}
                        />
                    </g>
                );
            }}
        </Loop>
    );
}

// ---- How the pieces could fit together ----

function RunDiagram() {
    const parts = [
        { title: 'Part 1: the east end', rooms: ['Alchemy lab', 'Binding circle'], teaches: ['Crystal Ram', 'Shard Nova'], x: 12, end: 'He opens his eyes' },
        { title: 'Part 2: the west end', rooms: ['Great library', "Wizard's study"], teaches: ['Rearrange', 'Runes, then Mirror Swap'], x: 336, end: 'Swapped into the circle' },
    ];
    return (
        <g>
            {parts.map((part) => (
                <g key={part.title}>
                    <rect x={part.x} y={10} width={296} height={158} rx={10} fill={DG.panel} stroke={DG.border} />
                    <Txt x={part.x + 148} y={31} anchor="middle" size={13} weight={700}>
                        {part.title}
                    </Txt>
                    {part.rooms.map((room, i) => (
                        <Box key={room} x={part.x + 12 + i * 138} y={42} w={134} h={52} title={room} sub={part.teaches[i]} color={WT.orchid} />
                    ))}
                    <Txt x={part.x + 148} y={113} anchor="middle" size={11} color={DG.muted}>
                        either order; each ends in an echo
                    </Txt>
                    <Chip x={part.x + 148} y={144} text={part.end} color={WT.seal} />
                </g>
            ))}
            <Arrow x1={310} y1={89} x2={334} y2={89} width={2} />
            <Arrow x1={634} y1={89} x2={658} y2={89} width={2} />
            <Box x={662} y={60} w={88} h={58} title="Boss" sub="+ Crystal Laser" color={DG.enemy} />
            <rect x={12} y={180} width={620} height={32} rx={8} fill={WT.violet} fillOpacity={0.35} stroke={WT.orchid} strokeWidth={1.4} />
            <Txt x={322} y={200} anchor="middle" size={12}>
                The sealed wizard is in view all along, and keeps sending out his familiar
            </Txt>
        </g>
    );
}

export const WIZARDS_TOWER_DIAGRAMS: PlanDiagramDef[] = [
    { id: 'wt-run', title: 'Two missions, then the boss', size: [760, 224], Render: RunDiagram },
    { id: 'wt-mission-nodes', title: 'Mission Map: one new node', size: [760, 172], Render: MissionNodesDiagram },
    { id: 'wt-seals-map', title: 'Two seals in each half of the real tower map', size: [760, 310], Render: SealsMapDiagram },
    { id: 'wt-figure', title: 'Each broken seal gives him back a trick', size: [760, 202], Render: FigureLadderDiagram },
    { id: 'wt-library', title: 'Great library: cross the shifting crystals', size: SCENE_SIZE, Render: LibraryGateDiagram },
    { id: 'wt-crucible', title: 'Alchemy lab: make a crystal ram the braces', size: SCENE_SIZE, Render: CrucibleRamDiagram },
    { id: 'wt-binding', title: 'Binding circle: hold the gap between the rings', size: SCENE_SIZE, Render: BindingNovaDiagram },
    { id: 'wt-study', title: 'Set aside: lead the beam onto the seal stone', size: SCENE_SIZE, Render: StudyBeamDiagram },
    { id: 'wt-echo', title: 'How the king tricked his mage', size: SCENE_SIZE, Render: EchoDiagram },
    { id: 'wt-writing', title: 'Set aside: writing that only shows in the dark', size: SCENE_SIZE, Render: DarkWritingDiagram },
    { id: 'wt-leave-one', title: 'Set aside: the seal you leave standing', size: [760, 254], Render: LeaveOneDiagram },
    { id: 'wt-finale', title: 'Finale: swapped into the circle', size: SCENE_SIZE, Render: SwapFinaleDiagram },
];
