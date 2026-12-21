/**
 * Shared pieces for the Wizard's Tower diagrams (plan 0018). Field scenes are drawn at `S` units per game
 * pixel (one 40 px tile = 24 units), so unit sizes, shard speeds and ranges are the game's own numbers.
 */
import React from 'react';
import { UNIT_SIZE_MAP } from '../../../../games/minion_battles/game/units/unit_defs/unitConstants';
import { CELL_SIZE } from '../../../../games/minion_battles/terrain/TerrainGrid';
import { DG, Txt } from './diagramKit';
import type { Pt } from './diagramLoop';

/** Units per tile and per game px. */
export const TILE = 24;
export const S = TILE / CELL_SIZE;

export const HERO_R = UNIT_SIZE_MAP.Medium * S;
export const CRYSTAL_R = UNIT_SIZE_MAP.Tiny * S;

export const WT = {
    floor: '#211f2b',
    floorLine: '#2b2938',
    wall: '#5b4a52',
    wallEdge: '#7d666f',
    /** The binding: ley lines and seals that still hold. */
    seal: '#38bdf8',
    /** The magician: crystals, and everything a broken seal gives him back. */
    violet: '#3b0764',
    orchid: '#f0abfc',
    light: '#fbbf24',
    echo: '#a5f3fc',
    heroA: DG.host,
    heroB: '#60a5fa',
} as const;

/** The field area every scene uses, and where the step list beside it starts. */
export const FIELD = { x: 12, y: 12, w: 480, h: 240 } as const;
export const SCENE_SIZE: [number, number] = [760, 264];
export const BEATS_X = 508;

/** Dark stone floor with a tile grid. */
function Floor() {
    const { x, y, w, h } = FIELD;
    const lines: string[] = [];
    for (let gx = x + TILE; gx < x + w; gx += TILE) lines.push(`M${gx} ${y}V${y + h}`);
    for (let gy = y + TILE; gy < y + h; gy += TILE) lines.push(`M${x} ${gy}H${x + w}`);
    return (
        <g>
            <rect x={x} y={y} width={w} height={h} rx={6} fill={WT.floor} />
            <path d={lines.join('')} stroke={WT.floorLine} strokeWidth={1} fill="none" />
        </g>
    );
}

/** The field of a scene: the floor, with everything on it (light pools, blasts) cut off at its edges. */
export function FieldView({ children }: { children: React.ReactNode }) {
    return (
        <g>
            {/* The same in every scene, so sharing one id across a page is harmless. */}
            <clipPath id="wt-field-clip">
                <rect x={FIELD.x} y={FIELD.y} width={FIELD.w} height={FIELD.h} rx={6} />
            </clipPath>
            <g clipPath="url(#wt-field-clip)">
                <Floor />
                {children}
            </g>
        </g>
    );
}

export function Wall({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
    return <rect x={x} y={y} width={w} height={h} rx={2} fill={WT.wall} stroke={WT.wallEdge} strokeWidth={1.2} />;
}

export function Hero({ x, y, color = WT.heroA, letter = 'A', opacity }: Pt & { color?: string; letter?: string; opacity?: number }) {
    return (
        <g opacity={opacity}>
            <circle cx={x} cy={y} r={HERO_R} fill={color} stroke="#0b1220" strokeWidth={1.5} />
            <Txt x={x} y={y + 4} anchor="middle" size={11} weight={700} color={DG.bg}>
                {letter}
            </Txt>
        </g>
    );
}

/** One of the magician's crystals. `glow` 0..1 is how strongly it is lit up (winding up). */
export function Crystal({ x, y, glow = 0, scale = 1, opacity }: Pt & { glow?: number; scale?: number; opacity?: number }) {
    const h = CRYSTAL_R * 1.5 * scale;
    const w = CRYSTAL_R * scale;
    return (
        <g opacity={opacity}>
            {glow > 0 && <circle cx={x} cy={y} r={h + 5} fill={WT.orchid} opacity={glow * 0.35} />}
            <path d={`M${x} ${y - h}L${x + w} ${y}L${x} ${y + h}L${x - w} ${y}Z`} fill={WT.violet} stroke={WT.orchid} strokeWidth={1.6} strokeLinejoin="round" />
        </g>
    );
}

/** The magician: a hooded figure, `presence` 0..1 (a faint outline while sealed, solid when free). */
export function Magician({ x, y, presence = 1, scale = 1 }: Pt & { presence?: number; scale?: number }) {
    return (
        <g transform={`translate(${x} ${y}) scale(${scale})`} opacity={0.35 + 0.65 * presence}>
            <circle r={HERO_R + 1} fill="#1a0b2b" stroke={WT.orchid} strokeWidth={1.4} strokeDasharray={presence < 1 ? '4 3' : undefined} />
            <path d="M-9 5L0 -17L9 5Q0 0 -9 5Z" fill={WT.violet} stroke={WT.orchid} strokeWidth={0.9} />
            <circle cx={-2.8} cy={0} r={1.3} fill={WT.orchid} opacity={presence} />
            <circle cx={2.8} cy={0} r={1.3} fill={WT.orchid} opacity={presence} />
        </g>
    );
}

/** A seal set in the floor: a blue ring and star while it holds, a dull cracked ring once broken. */
export function Seal({ x, y, broken = false, r = 15 }: Pt & { broken?: boolean; r?: number }) {
    const color = broken ? DG.faint : WT.seal;
    const star = Array.from({ length: 3 }, (_, i) => (i * 2 * Math.PI) / 3 - Math.PI / 2)
        .map((a, i) => `${i ? 'L' : 'M'}${x + Math.cos(a) * r} ${y + Math.sin(a) * r}`)
        .join('');
    return (
        <g fill="none" stroke={color} strokeWidth={1.8} opacity={broken ? 0.7 : 1}>
            <circle cx={x} cy={y} r={r} fill={color} fillOpacity={broken ? 0 : 0.12} strokeDasharray={broken ? '6 5' : undefined} />
            <path d={`${star}Z`} strokeWidth={1.1} />
        </g>
    );
}

/** Red telegraph circle: about to be hit. */
export function Danger({ x, y, r, k = 1 }: Pt & { r: number; k?: number }) {
    return <circle cx={x} cy={y} r={r} fill={DG.enemy} fillOpacity={0.16 * k} stroke={DG.enemy} strokeOpacity={0.75 * k} strokeWidth={1.3} />;
}

/** Red telegraph lane from `a` to `b`. */
export function Lane({ a, b, half, k = 1 }: { a: Pt; b: Pt; half: number; k?: number }) {
    return (
        <line
            x1={a.x}
            y1={a.y}
            x2={a.x + (b.x - a.x) * k}
            y2={a.y + (b.y - a.y) * k}
            stroke={DG.enemy}
            strokeOpacity={0.35}
            strokeWidth={half * 2}
            strokeLinecap="round"
        />
    );
}

/** Progress ring that fills clockwise from the top. */
export function ProgressRing({ x, y, r, k, color = WT.seal }: Pt & { r: number; k: number; color?: string }) {
    const length = 2 * Math.PI * r;
    return (
        <g fill="none">
            <circle cx={x} cy={y} r={r} stroke={color} strokeOpacity={0.35} strokeWidth={1.3} strokeDasharray="4 4" />
            <circle cx={x} cy={y} r={r} stroke={color} strokeWidth={3} strokeDasharray={`${length * k} ${length}`} transform={`rotate(-90 ${x} ${y})`} />
        </g>
    );
}

/** An expanding ring that fades out: a landing, a burst, a swap flash. `k` 0..1; nothing outside that. */
export function Flash({ x, y, r, k, color = WT.orchid }: Pt & { r: number; k: number; color?: string }) {
    if (k <= 0 || k >= 1) return null;
    return <circle cx={x} cy={y} r={r * (0.3 + 0.7 * k)} fill={color} fillOpacity={0.3 * (1 - k)} stroke={color} strokeOpacity={1 - k} strokeWidth={2} />;
}

/** A dark creature: a purple body with two eyes. */
export function DarkCreature({ x, y, r = 10, color = '#6b21a8', opacity }: Pt & { r?: number; color?: string; opacity?: number }) {
    return (
        <g opacity={opacity}>
            <circle cx={x} cy={y} r={r} fill={color} stroke="#c4b5fd" strokeWidth={1.2} />
            <circle cx={x - r * 0.35} cy={y - 1} r={1.4} fill="#fef08a" />
            <circle cx={x + r * 0.35} cy={y - 1} r={1.4} fill="#fef08a" />
        </g>
    );
}

/** A wall crystal (amber), with the soft pool of light it gives while lit. `lit` 0..1. */
export function WallLight({ x, y, lit, radius = 3.5 * TILE }: Pt & { lit: number; radius?: number }) {
    return (
        <g>
            {lit > 0 &&
                [1, 0.72, 0.45].map((f) => <circle key={f} cx={x} cy={y} r={radius * f} fill={WT.light} opacity={0.09 * lit} />)}
            <path d={`M${x} ${y - 9}L${x + 6} ${y}L${x} ${y + 9}L${x - 6} ${y}Z`} fill={lit > 0.5 ? WT.light : '#57431a'} stroke={WT.light} strokeWidth={1.2} />
        </g>
    );
}

/** Small label with a dark backing, for naming things on the field. */
export function Tag({ x, y, text, color = DG.text }: Pt & { text: string; color?: string }) {
    const w = text.length * 5.7 + 12;
    return (
        <g>
            <rect x={x - w / 2} y={y - 9} width={w} height={17} rx={4} fill={DG.bg} opacity={0.85} />
            <Txt x={x} y={y + 3.5} anchor="middle" size={10} weight={600} color={color}>
                {text}
            </Txt>
        </g>
    );
}
