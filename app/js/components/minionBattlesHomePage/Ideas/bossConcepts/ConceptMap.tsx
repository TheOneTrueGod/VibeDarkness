/** A concept's mission map: the game's terrain painter with numbered places, routes and zones laid over it. */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { paintTerrain } from './demo/painter';
import type { ConceptMapView, MapMarker, MapProp } from './conceptTypes';

const MAP_WIDTH = 616;
/** Tall maps get narrower instead of running off the screen. */
const MAP_MAX_HEIGHT = 880;
const MARKER_COLORS: Record<NonNullable<MapMarker['kind']>, string> = {
    place: '#4ECDC4',
    big: '#fbbf24',
    enemy: '#f87171',
    start: '#4ade80',
};

function Prop({ prop }: { prop: MapProp }) {
    const { col: x, row: y, kind } = prop;
    const w = prop.w ?? 1;
    const h = prop.h ?? 1;
    const cx = x + w / 2;
    const cy = y + h / 2;
    switch (kind) {
        case 'bars': {
            const across = w >= h;
            const n = Math.round((across ? w : h) * 3);
            return (
                <g>
                    <rect x={x} y={y} width={w} height={h} fill="#000" opacity={0.3} />
                    {Array.from({ length: n + 1 }, (_, i) => (
                        <circle key={i} cx={across ? x + (w * i) / n : cx} cy={across ? cy : y + (h * i) / n} r={0.12} fill="#c4cad4" stroke="#1b1f26" strokeWidth={0.05} />
                    ))}
                </g>
            );
        }
        case 'lamp':
            return (
                <g>
                    <circle cx={cx} cy={cy} r={2.4} fill="#ffd36b" opacity={0.16} />
                    <circle cx={cx} cy={cy} r={0.42} fill="#ffd36b" stroke="#3a2a08" strokeWidth={0.12} />
                </g>
            );
        case 'candle':
            return <circle cx={cx} cy={cy} r={0.32} fill="#8fb8ff" stroke="#122" strokeWidth={0.1} />;
        case 'stake':
            return (
                <g>
                    <circle cx={cx} cy={cy} r={0.45} fill="#3b3f46" />
                    <circle cx={cx} cy={cy} r={0.28} fill="none" stroke="#c4cad4" strokeWidth={0.14} />
                </g>
            );
        case 'bed':
            return (
                <g>
                    <rect x={x} y={y} width={w} height={h} rx={0.3} fill="#7c2d3b" stroke="#2a0d14" strokeWidth={0.12} />
                    <rect x={x + 0.3} y={y + 0.25} width={w - 0.6} height={h * 0.28} rx={0.2} fill="#efe6d8" />
                </g>
            );
        case 'hearth':
            return (
                <g>
                    <rect x={x} y={y} width={w} height={h} fill="#2b211b" />
                    <ellipse cx={cx} cy={cy} rx={w * 0.34} ry={h * 0.34} fill="#ff8a3d" />
                    <ellipse cx={cx} cy={cy} rx={w * 0.18} ry={h * 0.18} fill="#ffe08a" />
                </g>
            );
        case 'bell':
            return (
                <g>
                    <circle cx={cx} cy={cy} r={0.75} fill="#c99a3a" stroke="#4b3509" strokeWidth={0.14} />
                    <circle cx={cx} cy={cy} r={0.22} fill="#4b3509" />
                </g>
            );
        case 'table':
            return <rect x={x} y={y} width={w} height={h} rx={0.2} fill="#5b3a1e" stroke="#2a1809" strokeWidth={0.12} />;
        case 'rug':
            return (
                <g opacity={0.75}>
                    <rect x={x} y={y} width={w} height={h} fill="#6b2130" />
                    <rect x={x + 0.35} y={y + 0.35} width={w - 0.7} height={h - 0.7} fill="none" stroke="#d1a14c" strokeWidth={0.16} />
                </g>
            );
        case 'pillow':
            return <rect x={x} y={y} width={w} height={h} rx={0.35} fill="#efe6d8" stroke="#5b5146" strokeWidth={0.1} />;
        case 'crack':
            return <path d={`M${x} ${cy} l${w * 0.25} ${-h * 0.3} l${w * 0.2} ${h * 0.45} l${w * 0.25} ${-h * 0.35} l${w * 0.3} ${h * 0.3}`} fill="none" stroke="#ffb27a" strokeWidth={0.28} strokeLinecap="round" />;
        case 'door':
            return <rect x={x} y={y} width={w} height={h} fill="#8a5a2b" stroke="#2a1809" strokeWidth={0.14} />;
        case 'water':
            return <ellipse cx={cx} cy={cy} rx={w / 2} ry={h / 2} fill="#2f7fd6" opacity={0.6} />;
    }
}

const LAYERS = [
    { id: 'markers', label: 'Numbers' },
    { id: 'zones', label: 'Zones' },
    { id: 'routes', label: 'Routes' },
] as const;

export function ConceptMap({ view }: { view: ConceptMapView }) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const terrain = useMemo(() => view.terrain(), [view]);
    const [off, setOff] = useState<readonly string[]>([]);
    const [focus, setFocus] = useState<number | null>(null);
    const rows = terrain.length;
    const cols = terrain[0].length;
    /** Overlay sizes are given for a 44-tile map; bigger maps scale them up so labels stay readable. */
    const u = cols / 44;
    const shown = (id: string) => !off.includes(id);

    useEffect(() => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;
        const cell = Math.max(6, Math.round((MAP_WIDTH * 2) / cols));
        canvas.width = cols * cell;
        canvas.height = rows * cell;
        paintTerrain(ctx, terrain, cell, cell >= 12);
    }, [terrain, cols, rows]);

    return (
        <div className="flex flex-wrap items-start gap-5">
            <div className="flex flex-col gap-2" style={{ width: Math.min(MAP_WIDTH, (MAP_MAX_HEIGHT * cols) / rows), maxWidth: '100%' }}>
                <div className="relative overflow-hidden rounded-lg border border-border-custom" style={{ aspectRatio: `${cols} / ${rows}` }}>
                    <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
                    <svg viewBox={`0 0 ${cols} ${rows}`} className="absolute inset-0 h-full w-full" role="img" aria-label={view.label}>
                        {view.wash && <rect width={cols} height={rows} fill={view.wash} />}
                        {view.props?.map((p, i) => <Prop key={i} prop={p} />)}
                        {shown('zones') &&
                            view.zones?.map((z, i) => {
                                const style = { fill: z.color, fillOpacity: z.fill ?? 0.16, stroke: z.color, strokeWidth: 0.16 * u, strokeDasharray: `${0.6 * u} ${0.4 * u}` };
                                const s = z.shape;
                                const at = s.kind === 'ellipse' ? { x: s.col, y: Math.max(1.2 * u, s.row - s.ry + 1.1 * u) } : { x: s.col + s.w / 2, y: s.row + 1.2 * u };
                                return (
                                    <g key={i}>
                                        {s.kind === 'ellipse' ? <ellipse cx={s.col} cy={s.row} rx={s.rx} ry={s.ry} {...style} /> : <rect x={s.col} y={s.row} width={s.w} height={s.h} {...style} />}
                                        <text x={at.x} y={at.y} textAnchor="middle" fontSize={0.95 * u} fontWeight={700} fill="#fff" stroke="#000" strokeWidth={0.22 * u} paintOrder="stroke">
                                            {z.label}
                                        </text>
                                    </g>
                                );
                            })}
                        {shown('routes') &&
                            view.routes?.map((r, i) => (
                                <g key={i}>
                                    {!r.plain && <polyline points={r.points.map((p) => p.join(',')).join(' ')} fill="none" stroke="#000" strokeOpacity={0.55} strokeWidth={0.6 * u} strokeLinejoin="round" strokeLinecap="round" />}
                                    <polyline
                                        points={r.points.map((p) => p.join(',')).join(' ')}
                                        fill="none"
                                        stroke={r.color}
                                        strokeWidth={0.3 * u}
                                        strokeLinejoin="round"
                                        strokeLinecap="round"
                                        strokeDasharray={r.dashed ? `${0.9 * u} ${0.7 * u}` : undefined}
                                    />
                                    {!r.plain && <ArrowHead points={r.points} color={r.color} u={u} />}
                                </g>
                            ))}
                        {shown('markers') &&
                            view.markers.map((m) => {
                                const big = focus === m.n;
                                return (
                                    <g key={m.n} transform={`translate(${m.col} ${m.row})`} onPointerEnter={() => setFocus(m.n)} onPointerLeave={() => setFocus(null)}>
                                        <circle r={(big ? 1.35 : 1) * u} fill="#0b0f1a" stroke={MARKER_COLORS[m.kind ?? 'place']} strokeWidth={0.26 * u} />
                                        <text textAnchor="middle" y={0.42 * u} fontSize={1.2 * u} fontWeight={800} fill={MARKER_COLORS[m.kind ?? 'place']}>
                                            {m.n}
                                        </text>
                                    </g>
                                );
                            })}
                    </svg>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                    {LAYERS.map((l) => (
                        <label key={l.id} className="flex items-center gap-1.5">
                            <input
                                type="checkbox"
                                checked={shown(l.id)}
                                onChange={() => setOff((o) => (o.includes(l.id) ? o.filter((x) => x !== l.id) : [...o, l.id]))}
                            />
                            {l.label}
                        </label>
                    ))}
                    {view.routes?.filter((r) => r.label).map((r) => (
                        <span key={r.label} className="flex items-center gap-1.5">
                            <span className="inline-block h-1 w-5 rounded" style={{ background: r.color }} />
                            {r.label}
                        </span>
                    ))}
                </div>
            </div>
            <div className="min-w-[260px] flex-1">
                <p className="mb-3 text-sm text-gray-200">{view.caption}</p>
                <ol className="flex flex-col gap-2">
                    {view.markers.map((m) => (
                        <li
                            key={m.n}
                            className={`flex gap-3 rounded border px-3 py-2 text-sm ${focus === m.n ? 'border-primary bg-surface-light' : 'border-border-custom bg-surface'}`}
                            onPointerEnter={() => setFocus(m.n)}
                            onPointerLeave={() => setFocus(null)}
                        >
                            <span className="font-bold" style={{ color: MARKER_COLORS[m.kind ?? 'place'] }}>
                                {m.n}
                            </span>
                            <span className="text-gray-300">
                                <b className="text-white">{m.title}.</b> {m.text}
                            </span>
                        </li>
                    ))}
                </ol>
            </div>
        </div>
    );
}

function ArrowHead({ points, color, u }: { points: readonly (readonly [number, number])[]; color: string; u: number }) {
    if (points.length < 2) return null;
    const [x1, y1] = points[points.length - 1];
    const [x0, y0] = points[points.length - 2];
    const a = (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI;
    return <path d={`M0 0 L${-1.3 * u} ${-0.8 * u} L${-1.3 * u} ${0.8 * u} Z`} transform={`translate(${x1} ${y1}) rotate(${a})`} fill={color} stroke="#000" strokeWidth={0.12 * u} />;
}
