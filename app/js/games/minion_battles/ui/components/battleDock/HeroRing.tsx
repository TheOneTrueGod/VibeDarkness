/** A hero's portrait in a ring whose lower half is a gauge: health in battle, Hunger on the Prepare screen. */
import React from 'react';
import { RING_W, arcPath, healthArcPath, healthStretches, ringRadius } from './heroTileGeometry';

/** A stretch of the gauge, from 0 (its left end) to 1. */
export interface RingLayer {
    from: number;
    to: number;
    color: string;
    /** Default: the whole width of the ring. */
    widthPx?: number;
}

export interface HeroRingProps {
    size: number;
    picture: string | undefined;
    name: string;
    /** Painted in order, each cut at the gaps between the gauge's segments. */
    layers: readonly RingLayer[];
    onRingHover?: (hovered: boolean) => void;
    /** Over the portrait, clipped to its circle. */
    portraitOverlay?: React.ReactNode;
    /** Around the ring: position it yourself, in a box of `size` by `size`. */
    children?: React.ReactNode;
}

export function HeroRing({ size, picture, name, layers, onRingHover, portraitOverlay, children }: HeroRingProps) {
    const c = size / 2;
    const r = ringRadius(size);
    const portraitPx = size - 2 * RING_W - 8;
    return (
        <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
            <svg width={size} height={size} className="absolute inset-0" aria-hidden>
                <circle cx={c} cy={c} r={c - 1} fill="#0b1120" />
                {/* The upper half, faint, so the ring still reads as whole with nothing on it. */}
                <path d={arcPath(r, c, -78, 78)} fill="none" stroke="#263556" strokeWidth={RING_W} strokeLinecap="round" />
                {layers.map(({ from, to, color, widthPx = RING_W }, layer) =>
                    healthStretches(from, to).map((s) => (
                        <path key={`${layer}-${s.from}`} d={healthArcPath(size, s.from, s.to)} fill="none" stroke={color} strokeWidth={widthPx} />
                    )),
                )}
                {onRingHover && (
                    <circle
                        cx={c}
                        cy={c}
                        r={r}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={RING_W}
                        pointerEvents="stroke"
                        onMouseEnter={() => onRingHover(true)}
                        onMouseLeave={() => onRingHover(false)}
                    />
                )}
            </svg>
            <div className="relative shrink-0 overflow-hidden rounded-full bg-[#ece5c8]" style={{ width: portraitPx, height: portraitPx }}>
                {picture ? (
                    <img src={picture} alt={name} className="h-full w-full object-cover object-top" draggable={false} />
                ) : (
                    <div className="flex h-full w-full items-center justify-center bg-dark-800 text-3xl font-bold text-gray-400">
                        {name.charAt(0).toUpperCase()}
                    </div>
                )}
                {portraitOverlay}
            </div>
            {children}
        </div>
    );
}
