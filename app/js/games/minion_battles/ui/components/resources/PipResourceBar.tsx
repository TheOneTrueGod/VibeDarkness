import { useEffect, useState } from 'react';
import type { ReservedSlotsDisplay, ResourceDisplay } from '../../../resources/Resource';

interface PipResourceBarProps {
    resource: ResourceDisplay;
}

/** Orb diameter, in pixels. */
const PIP_SIZE = 10;
/** Paw print size (width and height), in pixels: a little larger so the toes read. */
const PAW_SIZE = 13;

/**
 * One paw print (pad and three toes) in a 12 x 12 box, filled with `color`. Matches option C of the
 * Kinship bar artbook.
 */
function PawPip({ color, filled }: { color: string; filled: boolean }) {
    return (
        <svg
            className="shrink-0 transition-opacity duration-100"
            width={PAW_SIZE}
            height={PAW_SIZE}
            viewBox="-6 -8.5 12 12"
            style={{
                opacity: filled ? 1 : 0.7,
                filter: filled ? `drop-shadow(0 0 2px ${color})` : undefined,
            }}
            aria-hidden
        >
            <g fill={color}>
                <ellipse cx={0} cy={0} rx={4} ry={3.4} />
                <circle cx={-4} cy={-5} r={1.6} />
                <circle cx={0} cy={-6.5} r={1.6} />
                <circle cx={4} cy={-5} r={1.6} />
            </g>
        </svg>
    );
}
/** Swirl pip size (width and height), in pixels: a touch over an orb so the arms read. */
const SWIRL_SIZE = 12;
/** One swirl arm, from the core out to the rim (a radius-10 pip). Repeated at 0, 120 and 240 degrees. */
const SWIRL_ARM_PATH = 'M0 0 C3 -1 5 -4 3.5 -8.6';
/** Gust arcs turning against the arms, each at its own radius (outer, middle, inner). */
const SWIRL_GUST_PATHS = [
    'M8.6 -1.5 A8.7 8.7 0 0 1 5.6 6.7',
    'M-3.3 5.3 A6.2 6.2 0 0 1 -6.1 -1.2',
    'M-0.8 -3.9 A4 4 0 0 1 3.4 -2.1',
] as const;
/** Faint motes drifting round inside an empty swirl pip: [x, y, r, phase seconds]. */
const SWIRL_MOTES = [
    [4, -2, 0.9, 0],
    [-3.5, 3, 0.8, 0.7],
    [-1, -5, 0.7, 1.4],
] as const;

/** A continuous rotation for an SVG group: `dir` 1 clockwise, -1 anticlockwise. */
function Spin({ seconds, dir }: { seconds: number; dir: 1 | -1 }) {
    return (
        <animateTransform
            attributeName="transform"
            type="rotate"
            from="0"
            to={String(360 * dir)}
            dur={`${seconds}s`}
            repeatCount="indefinite"
        />
    );
}

/**
 * One swirl pip (Momentum artbook): filled, a green orb with three accent arms turning clockwise and three
 * gust arcs at different radii turning the other way; empty, a hollow ring with faint motes drifting round.
 */
function SwirlPip({ color, accent, gust, filled }: { color: string; accent: string; gust: string; filled: boolean }) {
    return (
        <svg
            className="shrink-0"
            width={SWIRL_SIZE}
            height={SWIRL_SIZE}
            viewBox="-11 -11 22 22"
            style={{ filter: filled ? `drop-shadow(0 0 2px ${color})` : undefined }}
            aria-hidden
        >
            {filled ? (
                <>
                    <circle r={10} fill={color} stroke={accent} strokeOpacity={0.6} strokeWidth={1} />
                    <g>
                        {[0, 120, 240].map((deg) => (
                            <path
                                key={deg}
                                d={SWIRL_ARM_PATH}
                                transform={`rotate(${deg})`}
                                fill="none"
                                stroke={accent}
                                strokeWidth={1.6}
                                strokeLinecap="round"
                            />
                        ))}
                        <Spin seconds={2.4} dir={1} />
                    </g>
                    <g>
                        {SWIRL_GUST_PATHS.map((d) => (
                            <path key={d} d={d} fill="none" stroke={gust} strokeWidth={1} strokeLinecap="round" opacity={0.85} />
                        ))}
                        <Spin seconds={3.2} dir={-1} />
                    </g>
                    <circle r={1.6} fill={accent} />
                </>
            ) : (
                <>
                    <circle r={10} fill="none" stroke={color} strokeWidth={1.6} />
                    <g>
                        {SWIRL_MOTES.map(([x, y, r, phase]) => (
                            <circle key={`${x},${y}`} cx={x} cy={y} r={r} fill={accent} opacity={0.1}>
                                <animate
                                    attributeName="opacity"
                                    values="0.08;0.4;0.08"
                                    dur="2.2s"
                                    begin={`-${phase}s`}
                                    repeatCount="indefinite"
                                />
                            </circle>
                        ))}
                        <Spin seconds={6} dir={1} />
                    </g>
                </>
            )}
        </svg>
    );
}

/** Flame pip size (width and height), in pixels: a touch over an orb so the flame reads. */
const FLAME_SIZE = 12;
/** Two flame outlines (tall and short) the flame morphs between, in a radius-10 pip. Same command layout so they tween. */
const FLAME_PATH_TALL = 'M0 7 C-4.5 7 -5.5 3 -4 0 C-3 -2.5 -1.5 -3.5 -1 -7.5 C1 -5 2.5 -4 4 -1 C5.5 2.5 4 7 0 7 Z';
const FLAME_PATH_SHORT = 'M0 7 C-4.8 7 -5.8 3.5 -4.2 0.5 C-3 -1.5 -0.5 -2.5 0.5 -5.5 C2 -3.5 3.5 -2.5 4.5 0 C5.8 3 4.2 7 0 7 Z';
/** Inner core of the flame, morphing the other way. */
const FLAME_CORE_TALL = 'M0 6 C-2.2 6 -2.6 3.5 -1.6 1.5 C-1 0.3 -0.5 -0.8 0 -3 C1 -1.5 2.2 0 2.2 2.5 C2.2 4.5 1.4 6 0 6 Z';
const FLAME_CORE_SHORT = 'M0 6 C-2.4 6 -2.8 4 -1.8 2.2 C-1.2 1.2 -0.4 0.4 0.4 -1.5 C1.4 -0.4 2.4 1 2.4 3 C2.4 4.8 1.4 6 0 6 Z';

/**
 * One flame pip (Heat): a red-rimmed orange orb with a flickering flame inside, drawn in another resource's
 * bar for each slot it takes. `phase` staggers the flicker so neighbouring pips do not move in step.
 */
function FlamePip({ color, border, phase }: { color: string; border: string; phase: number }) {
    return (
        <svg
            className="shrink-0"
            width={FLAME_SIZE}
            height={FLAME_SIZE}
            viewBox="-11 -11 22 22"
            style={{ filter: `drop-shadow(0 0 2px ${color})` }}
            data-pip="flame"
            aria-hidden
        >
            <circle r={9.5} fill={color} stroke={border} strokeWidth={2} />
            <path d={FLAME_PATH_TALL} fill={border} opacity={0.9}>
                <animate
                    attributeName="d"
                    values={`${FLAME_PATH_TALL};${FLAME_PATH_SHORT};${FLAME_PATH_TALL}`}
                    dur="0.7s"
                    begin={`-${phase}s`}
                    repeatCount="indefinite"
                />
            </path>
            <path d={FLAME_CORE_SHORT} fill="#fde68a">
                <animate
                    attributeName="d"
                    values={`${FLAME_CORE_SHORT};${FLAME_CORE_TALL};${FLAME_CORE_SHORT}`}
                    dur="0.55s"
                    begin={`-${phase}s`}
                    repeatCount="indefinite"
                />
            </path>
        </svg>
    );
}

/** Index of the first reserved pip: reserved slots fill the bar from its right end. */
function firstReservedIndex(count: number, reserved: ReservedSlotsDisplay | undefined): number {
    return count - Math.max(0, Math.min(count, Math.floor(reserved?.count ?? 0)));
}

/** A reserved slot's pip, in the reserving resource's look. Only `flame` and plain orbs so far. */
function ReservedPip({ reserved, index }: { reserved: ReservedSlotsDisplay; index: number }) {
    const border = reserved.borderColor ?? reserved.color;
    if (reserved.pipShape === 'flame') {
        return <FlamePip color={reserved.color} border={border} phase={(index * 0.23) % 0.7} />;
    }
    return (
        <div
            className="shrink-0 rounded-full"
            style={{ width: PIP_SIZE, height: PIP_SIZE, border: `1px solid ${border}`, backgroundColor: reserved.color }}
            data-pip="reserved"
        />
    );
}

/** How often a crackle re-forks (ms). */
const CRACKLE_FRAME_MS = 110;

/** Small deterministic hash in [0, 1), so each orb crackles differently every frame. */
function hash01(a: number, b: number, c: number): number {
    let h = (a * 374761393 + b * 668265263 + c * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
}

/** A jagged 4-segment bolt across the orb, re-randomized each frame; some frames show nothing (flicker). */
function cracklePath(pip: number, frame: number): string | null {
    if (hash01(pip, frame, 7) < 0.25) return null;
    const angle = hash01(pip, frame, 1) * Math.PI;
    const c = PIP_SIZE / 2;
    const r = PIP_SIZE * 0.55;
    const x0 = c - Math.cos(angle) * r;
    const y0 = c - Math.sin(angle) * r;
    const x1 = c + Math.cos(angle) * r;
    const y1 = c + Math.sin(angle) * r;
    const steps = 4;
    const pts: string[] = [];
    for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const off = i === 0 || i === steps ? 0 : (hash01(pip, frame, 10 + i) - 0.5) * PIP_SIZE * 0.6;
        const x = x0 + (x1 - x0) * t - Math.sin(angle) * off;
        const y = y0 + (y1 - y0) * t + Math.cos(angle) * off;
        pts.push(`${x.toFixed(2)},${y.toFixed(2)}`);
    }
    return pts.join(' ');
}

function useCrackleFrame(active: boolean): number {
    const [frame, setFrame] = useState(0);
    useEffect(() => {
        if (!active) return;
        const id = window.setInterval(() => setFrame((f) => f + 1), CRACKLE_FRAME_MS);
        return () => window.clearInterval(id);
    }, [active]);
    return frame;
}

/**
 * One orb per point of `max`, filled for each point of `current`, packed from the left.
 * Orbs wrap onto another row when there are more than fit, so a larger max still fits the bar.
 * With `pipCrackleColor`, each filled orb has a small lightning crackle flickering over it.
 * `pipShape: 'paw'` draws paw prints instead (filled in `color`, unfilled in `pipEmptyColor`).
 * `pipShape: 'swirl'` draws wind trapped in an orb (`SwirlPip`, coloured by `pipAccentColor` / `pipGustColor`).
 * `reservedSlots` (Heat in Charge's bar) takes pips from the right end, drawn in the reserving resource's look.
 */
export function PipResourceBar({ resource }: PipResourceBarProps) {
    const count = Math.max(0, Math.floor(resource.max));
    const filled = Math.floor(resource.current);
    const crackle = resource.pipCrackleColor;
    const frame = useCrackleFrame(crackle !== undefined && filled > 0);
    const reserved = resource.reservedSlots;
    const reservedFrom = firstReservedIndex(count, reserved);
    /** The pip for slot `i` when another resource holds it, else null. */
    const reservedPip = (i: number) => (reserved && i >= reservedFrom ? <ReservedPip key={i} reserved={reserved} index={i} /> : null);
    if (resource.pipShape === 'swirl') {
        const accent = resource.pipAccentColor ?? '#ffffff';
        const gust = resource.pipGustColor ?? accent;
        return (
            <div className="flex min-h-4 flex-wrap items-center gap-[2px]">
                {Array.from({ length: count }, (_, i) => reservedPip(i) ?? (
                    <SwirlPip key={i} color={resource.color} accent={accent} gust={gust} filled={i < filled} />
                ))}
            </div>
        );
    }
    if (resource.pipShape === 'paw') {
        const empty = resource.pipEmptyColor ?? resource.color;
        return (
            <div className="flex min-h-4 flex-wrap items-center gap-[2px]">
                {Array.from({ length: count }, (_, i) => reservedPip(i) ?? (
                    <PawPip key={i} color={i < filled ? resource.color : empty} filled={i < filled} />
                ))}
            </div>
        );
    }
    return (
        <div className="flex min-h-4 flex-wrap items-center gap-[3px]">
            {Array.from({ length: count }, (_, i) => {
                const taken = reservedPip(i);
                if (taken) return taken;
                const isFilled = i < filled;
                const path = crackle && isFilled ? cracklePath(i, frame) : null;
                return (
                    <div
                        key={i}
                        className="relative shrink-0 rounded-full transition-colors duration-100"
                        style={{
                            width: PIP_SIZE,
                            height: PIP_SIZE,
                            border: `1px solid ${resource.color}`,
                            backgroundColor: isFilled ? resource.color : 'transparent',
                            boxShadow: isFilled ? `0 0 3px ${crackle ?? resource.color}` : undefined,
                            opacity: isFilled ? 1 : 0.45,
                        }}
                    >
                        {path && (
                            <svg
                                className="pointer-events-none absolute"
                                style={{ left: -1, top: -1, overflow: 'visible' }}
                                width={PIP_SIZE}
                                height={PIP_SIZE}
                                viewBox={`0 0 ${PIP_SIZE} ${PIP_SIZE}`}
                                aria-hidden
                            >
                                <polyline
                                    points={path}
                                    fill="none"
                                    stroke={crackle}
                                    strokeWidth={1.2}
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    style={{ filter: `drop-shadow(0 0 1.5px ${crackle})` }}
                                />
                            </svg>
                        )}
                    </div>
                );
            })}
        </div>
    );
}
