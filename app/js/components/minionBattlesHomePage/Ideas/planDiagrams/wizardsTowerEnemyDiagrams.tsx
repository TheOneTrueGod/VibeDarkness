/** Two enemy ideas set aside in plan 0018 (The Wizard's Tower missions), each acted out as a short loop. */
import React from 'react';
import type { PlanDiagramDef } from './types';
import { DG } from './diagramKit';
import { along, Beats, ease, Loop, ramp, type Pt } from './diagramLoop';
import {
    BEATS_X,
    DarkCreature,
    FIELD,
    Flash,
    FieldView,
    Hero,
    ProgressRing,
    SCENE_SIZE,
    Tag,
    TILE,
    Wall,
    WallLight,
    WT,
} from './wizardsTowerKit';

// ---- The Chained Tome ----

function Tome({ x, y, open }: Pt & { open: number }) {
    const w = 5 + 13 * open;
    return (
        <g stroke={WT.orchid} strokeWidth={1.5} strokeLinejoin="round">
            <path d={`M${x} ${y - 9}L${x - w} ${y - 13}L${x - w} ${y + 8}L${x} ${y + 12}Z`} fill={open > 0.5 ? '#e7dcc4' : '#4a1d5e'} />
            <path d={`M${x} ${y - 9}L${x + w} ${y - 13}L${x + w} ${y + 8}L${x} ${y + 12}Z`} fill={open > 0.5 ? '#d8caa8' : '#3b0764'} />
        </g>
    );
}

function TomeDiagram() {
    const post = { x: 250, y: 30 };
    const readSec = 3;
    const starts = [0.6, 6.6];
    const wolves: Pt[] = [
        { x: 176, y: 150 },
        { x: 324, y: 150 },
    ];
    return (
        <Loop seconds={12} still={2.4}>
            {(t) => {
                const reading = starts.findIndex((s) => t >= s && t < s + readSec);
                const cut = t >= 9.1;
                const active = reading === 0 || (reading === 1 && !cut);
                const k = active ? ramp(t, starts[reading], starts[reading] + readSec) : 0;
                const shielded = t >= 3.6 && t < 9;
                const tome = { x: 250 + Math.sin(t * 1.2) * 6, y: 92 + Math.sin(t * 2) * 3 };
                const recital = 5 * TILE;
                return (
                    <g>
                        <FieldView>
                            <Wall x={150} y={FIELD.y} w={200} h={18} />
                            <path d={`M${post.x} ${post.y}Q${post.x + 16} ${(post.y + tome.y) / 2} ${tome.x} ${tome.y - 8}`} stroke="#a1a1aa" strokeWidth={2.4} strokeDasharray="4 2.5" fill="none" />
                            <circle {...{ cx: tome.x, cy: tome.y }} r={recital * (0.3 + 0.7 * k)} fill={WT.orchid} fillOpacity={active ? 0.07 : 0} stroke={WT.orchid} strokeOpacity={active ? 0.5 : 0} strokeDasharray="5 5" />
                            <Flash {...tome} r={recital} k={ramp(t, 3.6, 4.2)} />
                            {wolves.map((w, i) => (
                                <g key={i}>
                                    <DarkCreature {...w} />
                                    {shielded && <circle cx={w.x} cy={w.y} r={15} fill="none" stroke="#7dd3fc" strokeWidth={2.6} />}
                                </g>
                            ))}
                            {active && <ProgressRing {...tome} r={25} k={k} color={WT.orchid} />}
                            <Tome {...tome} open={active ? 1 : 0} />
                            <Flash {...tome} r={34} k={ramp(t, 9.1, 9.6)} color="#fde68a" />
                            {t >= 9.2 && <Tag x={tome.x} y={tome.y + 27} text="stunned" color="#fde68a" />}
                            {t >= 8.7 && t < 9.1 && (() => {
                                const rock = along(t, [[8.7, 236, 214], [9.1, tome.x, tome.y]]);
                                return <circle cx={rock.x} cy={rock.y} r={4} fill="#d6d3d1" />;
                            })()}
                            <Hero {...along(t, [[0, 120, 214], [4.4, 120, 214], [6, 200, 206], [8.4, 236, 222]])} />
                        </FieldView>
                        <Beats
                            t={t}
                            x={BEATS_X}
                            y={34}
                            color={WT.orchid}
                            beats={[
                                [0, 'A spellbook chained to its shelf', 'opens and reads aloud for 3 s.'],
                                [3.6, 'If it finishes, every creature within', '5 tiles gains a shield.'],
                                [6.6, 'It starts again. Cross the room or', 'throw something.'],
                                [9.1, 'Any stagger mid-sentence slams it', 'shut and stuns it.'],
                            ]}
                        />
                    </g>
                );
            }}
        </Loop>
    );
}

// ---- The Snuffer ----

function SnufferDiagram() {
    const lamps: Pt[] = [
        { x: 96, y: 40 },
        { x: 372, y: 40 },
        { x: 396, y: 224 },
    ];
    const drains = [1.4, 3.8, 6.2];
    const death = 8.6;
    return (
        <Loop seconds={12} still={4.4}>
            {(t) => {
                const at = along(t, [
                    [0, 40, 150],
                    [1.2, 100, 78],
                    [2.2, 100, 78],
                    [3.6, 356, 78],
                    [4.6, 356, 78],
                    [6, 370, 184],
                    [7, 370, 184],
                    [8.4, 250, 178],
                ]);
                const stored = drains.reduce((sum, d) => sum + ease(t, d, d + 0.8), 0);
                const alive = t < death;
                const burst = ramp(t, death, death + 0.9);
                const r = 9 + stored * 3;
                return (
                    <g>
                        <FieldView>
                            <rect x={FIELD.x} y={FIELD.y} width={FIELD.w} height={FIELD.h} rx={6} fill="#05060c" opacity={0.35} />
                            {/* The arcane loop round the great circle. */}
                            <rect x={100} y={78} width={262} height={104} rx={26} fill="none" stroke={DG.faint} strokeWidth={1.4} strokeDasharray="3 6" />
                            {lamps.map((lamp, i) => (
                                <g key={i}>
                                    <WallLight {...lamp} lit={1 - ease(t, drains[i], drains[i] + 0.8) + ease(t, death + 0.3, death + 1)} />
                                    {t > drains[i] && t < drains[i] + 0.8 && <line x1={lamp.x} y1={lamp.y} x2={at.x} y2={at.y} stroke={WT.light} strokeWidth={3} strokeDasharray="4 5" strokeDashoffset={-t * 40} />}
                                </g>
                            ))}
                            <DarkCreature x={452} y={120} opacity={alive ? ease(t, 5, 6) : 1 - burst} />
                            <DarkCreature x={176} y={226} opacity={alive ? ease(t, 6.6, 7.6) : 1 - burst} />
                            <Flash {...at} r={230} k={burst} color="#fef3c7" />
                            {alive && (
                                <g>
                                    <circle cx={at.x} cy={at.y} r={r + 7} fill={WT.light} opacity={0.12 * stored} />
                                    <DarkCreature {...at} r={r} color="#4c1d95" />
                                    <circle cx={at.x + r + 3} cy={at.y + 2} r={3 + stored * 1.3} fill={WT.light} stroke="#78350f" strokeWidth={1.3} />
                                </g>
                            )}
                            <Flash {...at} r={26} k={ramp(t, 8.1, 8.5)} color="#fde68a" />
                            <Hero {...along(t, [[0, 232, 130], [6.8, 232, 130], [8, 222, 170]])} />
                        </FieldView>
                        <Beats
                            t={t}
                            x={BEATS_X}
                            y={34}
                            color={WT.light}
                            beats={[
                                [0, 'It walks its old round and drinks', 'every wall crystal it passes.'],
                                [2.2, 'Each light makes it bigger and', 'tougher, and the lantern brighter.'],
                                [5, 'Behind it, things rise from the new', 'dark. Kill it early or late?'],
                                [death, 'It dies and all of the light comes', 'out: dark creatures nearby burn,', 'and the crystals relight.'],
                            ]}
                        />
                    </g>
                );
            }}
        </Loop>
    );
}

export const WIZARDS_TOWER_ENEMY_DIAGRAMS: PlanDiagramDef[] = [
    { id: 'wt-enemy-tome', title: 'Set aside: the Chained Tome', size: SCENE_SIZE, Render: TomeDiagram },
    { id: 'wt-enemy-snuffer', title: 'Set aside: the Snuffer', size: SCENE_SIZE, Render: SnufferDiagram },
];
