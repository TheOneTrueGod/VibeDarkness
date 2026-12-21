/**
 * Looping clock for plan diagrams that act something out (a fight beat, a puzzle): `Loop` redraws its child
 * from the time in the loop, so a scene is a plain function of `t` and can use real geometry (rings that
 * travel, a beam that stops on what it meets) instead of hand-timed SVG keyframes.
 *
 * The clock runs only while the diagram is on screen, and shows a still frame for readers who prefer reduced
 * motion. `DiagramFreezeContext` pins every loop at a fraction of its length (the Storybook's "freeze" control).
 */
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { DG, Txt } from './diagramKit';

/** 0..1 pins every `Loop` at that fraction of its length; null lets them play. */
export const DiagramFreezeContext = createContext<number | null>(null);

/** Shortest time between redraws, ms (about 30 a second). */
const FRAME_MS = 32;
/** A longer gap than this (a hidden tab) does not make the scene jump. */
const MAX_STEP_MS = 100;

export function Loop({
    seconds,
    still = seconds / 2,
    children,
}: {
    seconds: number;
    /** Time shown before the clock starts and under reduced motion. */
    still?: number;
    children: (t: number) => React.ReactNode;
}) {
    const ref = useRef<SVGGElement>(null);
    const freeze = useContext(DiagramFreezeContext);
    const [time, setTime] = useState(still);

    useEffect(() => {
        const target = ref.current?.ownerSVGElement;
        if (!target || freeze !== null || typeof IntersectionObserver === 'undefined') return;
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
        let raf = 0;
        let last: number | null = null;
        let clock = 0;
        const frame = (now: number) => {
            raf = requestAnimationFrame(frame);
            if (last !== null && now - last < FRAME_MS) return;
            clock = (clock + Math.min(last === null ? 0 : now - last, MAX_STEP_MS) / 1000) % seconds;
            last = now;
            setTime(clock);
        };
        const observer = new IntersectionObserver((entries) => {
            cancelAnimationFrame(raf);
            last = null;
            if (entries[entries.length - 1].isIntersecting) raf = requestAnimationFrame(frame);
        });
        observer.observe(target);
        return () => {
            cancelAnimationFrame(raf);
            observer.disconnect();
        };
    }, [seconds, freeze]);

    return <g ref={ref}>{children(freeze === null ? time : freeze * seconds)}</g>;
}

/** 0 before `from`, 1 after `to`, linear between. */
export function ramp(t: number, from: number, to: number): number {
    return Math.max(0, Math.min(1, (t - from) / (to - from)));
}

/** `ramp` with a soft start and stop. */
export function ease(t: number, from: number, to: number): number {
    const k = ramp(t, from, to);
    return k * k * (3 - 2 * k);
}

export function lerp(a: number, b: number, k: number): number {
    return a + (b - a) * k;
}

export type Pt = { x: number; y: number };

/** Position at `t` along `[time, x, y]` stops, eased between them and held outside them. */
export function along(t: number, stops: readonly (readonly [number, number, number])[]): Pt {
    let at: Pt = { x: stops[0][1], y: stops[0][2] };
    for (let i = 1; i < stops.length; i++) {
        const [t0, x0, y0] = stops[i - 1];
        const [t1, x1, y1] = stops[i];
        if (t < t0) break;
        const k = ease(t, t0, t1);
        at = { x: lerp(x0, x1, k), y: lerp(y0, y1, k) };
    }
    return at;
}

/** The scene's steps, listed beside it, with the current one lit. Each step is `[start, ...lines]`. */
export function Beats({
    t,
    x,
    y,
    beats,
    color = DG.http,
    size = 12,
}: {
    t: number;
    x: number;
    y: number;
    beats: readonly (readonly [number, ...string[]])[];
    color?: string;
    size?: number;
}) {
    const current = beats.reduce((found, [start], i) => (t >= start ? i : found), 0);
    let top = y;
    return (
        <g>
            {beats.map(([, ...lines], i) => {
                const lineTop = top;
                const height = lines.length * size * 1.25;
                top += height + 13;
                return (
                    <g key={i} opacity={i === current ? 1 : 0.5}>
                        <rect x={x} y={lineTop - size + 1} width={3} height={height} rx={1.5} fill={i === current ? color : DG.border} />
                        <Txt x={x + 11} y={lineTop} size={size} color={i === current ? DG.text : DG.muted}>
                            {lines}
                        </Txt>
                    </g>
                );
            })}
        </g>
    );
}
