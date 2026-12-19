/**
 * SVG building blocks for plan diagrams (`PlanDiagramDef.Render`): text, arrows, boxes, sequence-diagram
 * lifelines and messages, chips and moving dots. Coordinates are viewBox units; the card scales the whole
 * diagram, so 1 unit is about 1 px at the plan column's width.
 */
import React from 'react';

/** Diagram colours, matched to the app's dark theme (`tailwind.config.js`). */
export const DG = {
    bg: '#0f1729',
    panel: '#16213e',
    panelLight: '#1f2b47',
    border: '#2d3a52',
    text: '#e5e7eb',
    muted: '#94a3b8',
    faint: '#64748b',
    /** Player A, the host. */
    host: '#4ECDC4',
    /** Player B, a joiner. */
    joiner: '#c084fc',
    /** The slow path: HTTP to the PHP server. */
    http: '#F39C12',
    /** The fast path: the WebRTC data channel. */
    mesh: '#2ECC71',
    danger: '#E74C3C',
    ghost: '#7dd3fc',
    enemy: '#ef4444',
    ground: '#1c2a22',
    groundLine: '#26372c',
} as const;

const FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';

/** Rough rendered width of `text` at `size`, for sizing pills and notes. */
export function textWidth(text: string, size = 12): number {
    return text.length * size * 0.56;
}

type Anchor = 'start' | 'middle' | 'end';

/** Text; an array draws one line per entry. */
export function Txt({
    x,
    y,
    children,
    size = 12,
    color = DG.text,
    anchor = 'start',
    weight = 400,
    italic = false,
    opacity,
    lineHeight = 1.25,
}: {
    x: number;
    y: number;
    children: string | readonly string[];
    size?: number;
    color?: string;
    anchor?: Anchor;
    weight?: number;
    italic?: boolean;
    opacity?: number;
    lineHeight?: number;
}) {
    const lines = typeof children === 'string' ? [children] : children;
    return (
        <text
            x={x}
            y={y}
            fontSize={size}
            fill={color}
            textAnchor={anchor}
            fontWeight={weight}
            fontStyle={italic ? 'italic' : undefined}
            fontFamily={FONT}
            opacity={opacity}
        >
            {lines.map((line, i) => (
                <tspan key={i} x={x} dy={i === 0 ? 0 : size * lineHeight}>
                    {line}
                </tspan>
            ))}
        </text>
    );
}

export type LineStyle = 'solid' | 'dashed' | 'dotted';

function dashFor(style: LineStyle, width: number): string | undefined {
    if (style === 'dashed') return `${4 + width * 2} ${3 + width}`;
    if (style === 'dotted') return `0.5 ${4 + width}`;
    return undefined;
}

function ArrowHead({ x, y, angle, size, color }: { x: number; y: number; angle: number; size: number; color: string }) {
    const a1 = angle + Math.PI - 0.42;
    const a2 = angle + Math.PI + 0.42;
    const points = [
        `${x},${y}`,
        `${x + Math.cos(a1) * size},${y + Math.sin(a1) * size}`,
        `${x + Math.cos(a2) * size},${y + Math.sin(a2) * size}`,
    ].join(' ');
    return <polygon points={points} fill={color} />;
}

/** Straight arrow from (x1, y1) to (x2, y2). `both` puts a head on each end. */
export function Arrow({
    x1,
    y1,
    x2,
    y2,
    color = DG.muted,
    width = 1.5,
    style = 'solid',
    head = true,
    both = false,
}: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    color?: string;
    width?: number;
    style?: LineStyle;
    head?: boolean;
    both?: boolean;
}) {
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const size = 6 + width * 1.5;
    const inset = size * 0.7;
    const sx = both ? x1 + Math.cos(angle) * inset : x1;
    const sy = both ? y1 + Math.sin(angle) * inset : y1;
    const ex = head ? x2 - Math.cos(angle) * inset : x2;
    const ey = head ? y2 - Math.sin(angle) * inset : y2;
    return (
        <g>
            <line
                x1={sx}
                y1={sy}
                x2={ex}
                y2={ey}
                stroke={color}
                strokeWidth={width}
                strokeDasharray={dashFor(style, width)}
                strokeLinecap="round"
            />
            {head && <ArrowHead x={x2} y={y2} angle={angle} size={size} color={color} />}
            {both && <ArrowHead x={x1} y={y1} angle={angle + Math.PI} size={size} color={color} />}
        </g>
    );
}

/** Arrow along a path through `points` (a polyline with a head on the last segment). */
export function PolyArrow({
    points,
    color = DG.muted,
    width = 1.5,
    style = 'solid',
}: {
    points: readonly [number, number][];
    color?: string;
    width?: number;
    style?: LineStyle;
}) {
    const last = points[points.length - 1];
    const prev = points[points.length - 2];
    const angle = Math.atan2(last[1] - prev[1], last[0] - prev[0]);
    const size = 6 + width * 1.5;
    const inset = size * 0.7;
    const trimmed = [...points.slice(0, -1), [last[0] - Math.cos(angle) * inset, last[1] - Math.sin(angle) * inset]];
    return (
        <g>
            <polyline
                points={trimmed.map(([x, y]) => `${x},${y}`).join(' ')}
                fill="none"
                stroke={color}
                strokeWidth={width}
                strokeDasharray={dashFor(style, width)}
                strokeLinejoin="round"
                strokeLinecap="round"
            />
            <ArrowHead x={last[0]} y={last[1]} angle={angle} size={size} color={color} />
        </g>
    );
}

/** Quadratic curved arrow from (x1, y1) to (x2, y2) bending through control point (cx, cy). */
export function CurvedArrow({
    x1,
    y1,
    x2,
    y2,
    cx,
    cy,
    color = DG.muted,
    width = 1.5,
    style = 'solid',
}: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    cx: number;
    cy: number;
    color?: string;
    width?: number;
    style?: LineStyle;
}) {
    const angle = Math.atan2(y2 - cy, x2 - cx);
    const size = 6 + width * 1.5;
    const inset = size * 0.7;
    const ex = x2 - Math.cos(angle) * inset;
    const ey = y2 - Math.sin(angle) * inset;
    return (
        <g>
            <path
                d={`M ${x1} ${y1} Q ${cx} ${cy} ${ex} ${ey}`}
                fill="none"
                stroke={color}
                strokeWidth={width}
                strokeDasharray={dashFor(style, width)}
                strokeLinecap="round"
            />
            <ArrowHead x={x2} y={y2} angle={angle} size={size} color={color} />
        </g>
    );
}

/** Rounded box with a centred title and an optional muted line under it. */
export function Box({
    x,
    y,
    w,
    h,
    title,
    sub,
    color = DG.border,
    fill = DG.panelLight,
    titleColor = DG.text,
    style = 'solid',
    opacity,
    titleSize = 12.5,
}: {
    x: number;
    y: number;
    w: number;
    h: number;
    title: string;
    sub?: string;
    color?: string;
    fill?: string;
    titleColor?: string;
    style?: LineStyle;
    opacity?: number;
    titleSize?: number;
}) {
    const cx = x + w / 2;
    const titleY = sub ? y + h / 2 - 2 : y + h / 2 + titleSize * 0.35;
    return (
        <g opacity={opacity}>
            <rect x={x} y={y} width={w} height={h} rx={8} fill={fill} stroke={color} strokeWidth={1.5} strokeDasharray={dashFor(style, 1.5)} />
            <Txt x={cx} y={titleY} anchor="middle" weight={600} size={titleSize} color={titleColor}>
                {title}
            </Txt>
            {sub && (
                <Txt x={cx} y={titleY + 15} anchor="middle" size={10.5} color={DG.muted}>
                    {sub}
                </Txt>
            )}
        </g>
    );
}

/** A titled background panel, for side-by-side "today / proposed" comparisons. */
export function Panel({
    x,
    y,
    w,
    h,
    title,
    accent = DG.muted,
}: {
    x: number;
    y: number;
    w: number;
    h: number;
    title: string;
    accent?: string;
}) {
    return (
        <g>
            <rect x={x} y={y} width={w} height={h} rx={10} fill={DG.panel} stroke={DG.border} strokeWidth={1} />
            <rect x={x} y={y + 10} width={3} height={14} rx={1.5} fill={accent} />
            <Txt x={x + 12} y={y + 21} weight={700} size={12.5}>
                {title}
            </Txt>
        </g>
    );
}

/** Pill with text, centred on (x, y). */
export function Chip({
    x,
    y,
    text,
    color = DG.muted,
    fill = DG.panelLight,
    size = 11,
    textColor = DG.text,
}: {
    x: number;
    y: number;
    text: string;
    color?: string;
    fill?: string;
    size?: number;
    textColor?: string;
}) {
    const w = textWidth(text, size) + 16;
    const h = size + 9;
    return (
        <g>
            <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx={h / 2} fill={fill} stroke={color} strokeWidth={1.2} />
            <Txt x={x} y={y + size * 0.36} anchor="middle" size={size} color={textColor}>
                {text}
            </Txt>
        </g>
    );
}

/** Sequence-diagram lifeline: a header pill and a dashed line down to `bottom`. */
export function Lifeline({ x, y, bottom, title, color }: { x: number; y: number; bottom: number; title: string; color: string }) {
    const w = Math.max(64, textWidth(title, 11.5) + 18);
    return (
        <g>
            <line x1={x} y1={y + 24} x2={x} y2={bottom} stroke={DG.border} strokeWidth={1.5} strokeDasharray="4 4" />
            <rect x={x - w / 2} y={y} width={w} height={24} rx={6} fill={DG.panelLight} stroke={color} strokeWidth={1.5} />
            <Txt x={x} y={y + 16} anchor="middle" size={11.5} weight={700} color={color}>
                {title}
            </Txt>
        </g>
    );
}

/** A thick bar on a lifeline marking where that player's simulation is running. */
export function Running({ x, y1, y2, color, label }: { x: number; y1: number; y2: number; color: string; label?: string }) {
    return (
        <g>
            <rect x={x - 3} y={y1} width={6} height={y2 - y1} rx={3} fill={color} opacity={0.75} />
            {label && (
                <text
                    x={x - 9}
                    y={(y1 + y2) / 2}
                    fontSize={10}
                    fill={color}
                    fontFamily={FONT}
                    textAnchor="middle"
                    transform={`rotate(-90 ${x - 9} ${(y1 + y2) / 2})`}
                >
                    {label}
                </text>
            )}
        </g>
    );
}

/** Sequence-diagram message: a horizontal arrow at `y` between two lifelines, labelled above. */
export function Msg({
    y,
    from,
    to,
    label,
    color = DG.http,
    style = 'solid',
    width = 1.6,
}: {
    y: number;
    from: number;
    to: number;
    label: string;
    color?: string;
    style?: LineStyle;
    width?: number;
}) {
    const dir = Math.sign(to - from);
    return (
        <g>
            <Arrow x1={from + dir * 4} y1={y} x2={to - dir * 4} y2={y} color={color} style={style} width={width} />
            <Txt x={(from + to) / 2} y={y - 5} anchor="middle" size={10.5} color={DG.text}>
                {label}
            </Txt>
        </g>
    );
}

/** Small note on a lifeline, centred on (x, y). */
export function Note({ x, y, text, color }: { x: number; y: number; text: string; color: string }) {
    const w = textWidth(text, 10.5) + 14;
    return (
        <g>
            <rect x={x - w / 2} y={y - 10} width={w} height={20} rx={5} fill={DG.bg} stroke={color} strokeWidth={1.2} />
            <Txt x={x} y={y + 3.5} anchor="middle" size={10.5} color={color}>
                {text}
            </Txt>
        </g>
    );
}

/** A dot that travels along `path` forever (SVG `animateMotion`). */
export function MovingDot({
    path,
    color,
    dur,
    begin = '0s',
    r = 4.5,
}: {
    path: string;
    color: string;
    dur: string;
    begin?: string;
    r?: number;
}) {
    return (
        <circle r={r} fill={color} stroke={DG.bg} strokeWidth={1.5}>
            <animateMotion path={path} dur={dur} begin={begin} repeatCount="indefinite" />
        </circle>
    );
}

/** A unit token for battle mock-ups: a coloured disc with a letter. */
export function UnitToken({
    x,
    y,
    color,
    letter,
    r = 11,
    opacity,
    dashed = false,
}: {
    x: number;
    y: number;
    color: string;
    letter?: string;
    r?: number;
    opacity?: number;
    dashed?: boolean;
}) {
    return (
        <g opacity={opacity}>
            <circle cx={x} cy={y} r={r} fill={dashed ? 'none' : color} fillOpacity={dashed ? 0 : 0.9} stroke={color} strokeWidth={2} strokeDasharray={dashed ? '3 3' : undefined} />
            {letter && (
                <Txt x={x} y={y + 4} anchor="middle" size={11} weight={700} color={dashed ? color : DG.bg}>
                    {letter}
                </Txt>
            )}
        </g>
    );
}

/** A patch of battle ground with a faint tile grid. */
export function Ground({ x, y, w, h, cell = 24 }: { x: number; y: number; w: number; h: number; cell?: number }) {
    const lines: React.ReactNode[] = [];
    for (let gx = x + cell; gx < x + w; gx += cell) {
        lines.push(<line key={`v${gx}`} x1={gx} y1={y} x2={gx} y2={y + h} stroke={DG.groundLine} strokeWidth={1} />);
    }
    for (let gy = y + cell; gy < y + h; gy += cell) {
        lines.push(<line key={`h${gy}`} x1={x} y1={gy} x2={x + w} y2={gy} stroke={DG.groundLine} strokeWidth={1} />);
    }
    return (
        <g>
            <rect x={x} y={y} width={w} height={h} rx={6} fill={DG.ground} />
            {lines}
        </g>
    );
}

/** Horizontal time axis with labelled ticks: `x(t)` maps a value to a viewBox x. */
export function TimeAxis({
    y,
    from,
    to,
    step,
    x,
    unit = 's',
}: {
    y: number;
    from: number;
    to: number;
    step: number;
    x: (t: number) => number;
    unit?: string;
}) {
    const ticks: number[] = [];
    for (let t = from; t <= to + 1e-9; t += step) ticks.push(Math.round(t * 100) / 100);
    return (
        <g>
            <line x1={x(from)} y1={y} x2={x(to)} y2={y} stroke={DG.border} strokeWidth={1} />
            {ticks.map((t) => (
                <g key={t}>
                    <line x1={x(t)} y1={y} x2={x(t)} y2={y + 4} stroke={DG.border} strokeWidth={1} />
                    <Txt x={x(t)} y={y + 14} anchor="middle" size={9.5} color={DG.faint}>
                        {`${t}${unit}`}
                    </Txt>
                </g>
            ))}
        </g>
    );
}

/** Small T-shirt size badge (Sm / Md / Lg), coloured like `PlanSizeChip`. */
export function SizeBadge({ x, y, size }: { x: number; y: number; size: 'Sm' | 'Md' | 'Lg' }) {
    const color = size === 'Sm' ? '#22c55e' : size === 'Md' ? '#f59e0b' : '#ef4444';
    return (
        <g>
            <rect x={x} y={y} width={24} height={15} rx={3} fill={DG.bg} stroke={color} strokeWidth={1.2} />
            <Txt x={x + 12} y={y + 11} anchor="middle" size={9.5} weight={700} color={color}>
                {size}
            </Txt>
        </g>
    );
}
