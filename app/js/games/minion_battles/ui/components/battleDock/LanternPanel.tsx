/** The dock's frame, "Lantern Light": lit from below, the edge fading out toward the top. */
import React from 'react';
import { PANEL_NAVY, type FrameGlow } from '../../../themes/frameGlow';
import { DOCK_PAD_PX } from './battleDockLayout';

/** Two hex digits of alpha, for a colour that ends in them. */
const alpha = (share: number) => Math.round(255 * share).toString(16).padStart(2, '0');

function LanternLight({ glow }: { glow: FrameGlow }) {
    return (
        <>
            <div
                className="absolute inset-0 rounded-xl"
                style={{
                    border: '1.5px solid transparent',
                    background: `radial-gradient(ellipse 75% 85% at 50% 108%,${glow.pool} 0%,${glow.fade} 42%,${PANEL_NAVY} 78%) padding-box, linear-gradient(0deg,${glow.edge},${glow.rim}99 30%,${glow.rim}00 85%) border-box`,
                    boxShadow: `0 8px 26px -4px ${glow.rim}${alpha(0.4 * glow.strength)}, 0 2px 10px #000a`,
                }}
            />
            <div className="absolute inset-x-[18%] bottom-0 h-px" style={{ opacity: glow.strength, background: `linear-gradient(90deg,transparent,${glow.line},transparent)`, boxShadow: `0 0 8px 1px ${glow.lineGlow}` }} />
        </>
    );
}

/** The panel takes the pointer; its paint never does. Its size comes from `style`, never from the paint. */
export function LanternPanel({ glow, className = '', contentClassName = '', style, children }: {
    glow: FrameGlow;
    className?: string;
    /** For the box around `children`, inside the padding. */
    contentClassName?: string;
    style?: React.CSSProperties;
    children: React.ReactNode;
}) {
    return (
        <div className={`pointer-events-auto relative ${className}`} style={{ padding: DOCK_PAD_PX, ...style }}>
            <div className="pointer-events-none absolute inset-0" aria-hidden>
                <LanternLight glow={glow} />
            </div>
            <div className={`relative h-full ${contentClassName}`}>{children}</div>
        </div>
    );
}
