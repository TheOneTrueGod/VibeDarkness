/**
 * Eight frames for the island panels. A frame only paints: it never changes a panel's size, so every frame fits every
 * layout. Its border has to stay inside `FRAME_PAD`, the clear space each panel keeps round its content.
 */
import React, { useContext, useId } from 'react';
import { CoreContext, PANEL_NAVY } from './coreSkins';
import type { TurnTone } from './islandModel';

export const FRAME_PAD = 12;

export interface IslandChromeDef {
    id: string;
    name: string;
    /** What it is made of, in a few words. */
    look: string;
    /** The honest catch. */
    risk: string;
    Paint: React.ComponentType<{ tone: TurnTone }>;
}

const FILL = 'absolute inset-0';

/** The same corner piece turned to all four corners. */
function Corners({ size, inset = 0, children }: { size: number; inset?: number; children: React.ReactNode }) {
    const spots: readonly [React.CSSProperties, string][] = [
        [{ left: inset, top: inset }, ''],
        [{ right: inset, top: inset }, 'scale(-1,1)'],
        [{ left: inset, bottom: inset }, 'scale(1,-1)'],
        [{ right: inset, bottom: inset }, 'scale(-1,-1)'],
    ];
    return (
        <>
            {spots.map(([style, transform], i) => (
                <svg key={i} width={size} height={size} viewBox="0 0 24 24" className="absolute" style={{ ...style, transform }} aria-hidden>
                    {children}
                </svg>
            ))}
        </>
    );
}

function Plain() {
    return <div className={`${FILL} rounded-lg border border-border-custom bg-[#16213e]/90 shadow-lg`} />;
}

function ForgedIron() {
    const id = useId();
    return (
        <>
            <div
                className={`${FILL} rounded-md`}
                style={{
                    background: 'linear-gradient(180deg,#7a8597 0%,#4a5466 12%,#2b3342 70%,#181d28 100%)',
                    boxShadow: '0 6px 16px #000b, inset 0 1px 0 #b8c2d2, inset 0 -1px 0 #05070b',
                }}
            />
            <div className="absolute inset-[6px] rounded-[3px]" style={{ background: 'linear-gradient(180deg,#10172a,#1a2338)', boxShadow: '0 0 0 1px #080b12, 0 1px 0 1px #8b96a855, inset 0 3px 9px #000d' }} />
            <Corners size={30} inset={-2}>
                <defs>
                    <linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#9aa6b8" /><stop offset="1" stopColor="#3a4354" /></linearGradient>
                </defs>
                <path d="M1.5 1.5H22.5L18.5 8H9.5Q8 8 8 9.5V18.5L1.5 22.5Z" fill={`url(#${id})`} stroke="#0b0e15" strokeWidth={1} />
                <circle cx={5.2} cy={5.2} r={2} fill="#d5dce6" stroke="#0b0e15" strokeWidth={0.8} />
                <circle cx={16} cy={4.7} r={1.2} fill="#c0cad7" stroke="#0b0e15" strokeWidth={0.6} />
                <circle cx={4.7} cy={16} r={1.2} fill="#c0cad7" stroke="#0b0e15" strokeWidth={0.6} />
            </Corners>
        </>
    );
}

function Gilded() {
    return (
        <>
            <div
                className={`${FILL} rounded-[3px]`}
                style={{
                    border: '2px solid transparent',
                    background: 'linear-gradient(180deg,#1c2347,#0c1126) padding-box, linear-gradient(160deg,#fbe6a2,#a8772b 35%,#f3d27a 60%,#7d5417) border-box',
                    boxShadow: '0 6px 18px #000a, inset 0 0 22px #0008',
                }}
            />
            <div className="absolute inset-[5px] rounded-[2px] border border-[#d7ae5a]/45" />
            <Corners size={26} inset={-3}>
                <path d="M1 1H15Q8 3 5.5 5.5T1 15Z" fill="#e8c36a" stroke="#5d3f10" strokeWidth={0.8} />
                <path d="M9 9Q9 17 17 17M9 9Q17 9 17 17" fill="none" stroke="#e8c36a" strokeWidth={1.3} />
                <path d="M9 5.5L12.5 9L9 12.5L5.5 9Z" fill="#7dd3c8" stroke="#5d3f10" strokeWidth={0.9} />
                <circle cx={17.5} cy={17.5} r={1.3} fill="#e8c36a" />
            </Corners>
        </>
    );
}

/** Two courses of castle blocks, with light on their top edges. Tiles sideways and down. */
const STONE_TILE = (() => {
    const blocks: [number, number, number, string][] = [
        [0, 0, 46, '#5b6474'], [47, 0, 33, '#4d5666'], [81, 0, 47, '#545d6d'],
        [-22, 17, 44, '#4f5868'], [23, 17, 50, '#5d6676'], [74, 17, 31, '#505969'], [106, 17, 44, '#4f5868'],
    ];
    const body = blocks.map(([x, y, w, c]) => `<rect x="${x}" y="${y}" width="${w}" height="16" rx="1.5" fill="${c}"/><path d="M${x + 1} ${y + 0.8}h${w - 2}" stroke="#8691a3" stroke-width="1" opacity=".7"/><path d="M${x + 1} ${y + 15.4}h${w - 2}" stroke="#262c38" stroke-width="1"/>`).join('');
    return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="128" height="34"><rect width="128" height="34" fill="#20252f"/>${body}</svg>`)}")`;
})();

function CastleStone() {
    return (
        <>
            <div className={`${FILL} rounded-[4px]`} style={{ backgroundImage: STONE_TILE, boxShadow: '0 6px 16px #000b, 0 0 0 1px #11151d' }} />
            <div className="absolute inset-[8px] rounded-[2px]" style={{ background: 'linear-gradient(180deg,#0e1424f2,#182036f2)', boxShadow: 'inset 0 4px 10px #000d, 0 1px 0 #8691a355' }} />
            {/* Moss on two corners, so the wall does not look stamped. */}
            <svg className="absolute bottom-0 left-0" width={54} height={12} viewBox="0 0 54 12" aria-hidden><path d="M0 12V3q5-3 9 1 5-3 9 2 7-1 10 2 8-1 11 2 9-1 15 2z" fill="#4d7a45" opacity={0.75} /></svg>
            <svg className="absolute right-0 top-0" width={38} height={11} viewBox="0 0 38 11" aria-hidden><path d="M38 0v8q-4 3-8 0-4 2-8-2-5 1-8-2-7 0-14-4z" fill="#4d7a45" opacity={0.6} /></svg>
        </>
    );
}

const GRAIN = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".55 .4" numOctaves="3" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .9 -.25"/></filter><rect width="160" height="160" filter="url(#n)"/></svg>')}")`;

function StitchedLeather() {
    return (
        <>
            <div
                className={`${FILL} rounded-[14px]`}
                style={{ background: 'radial-gradient(ellipse at 50% 0%,#6a4630,#452c1d 55%,#2c1b12)', boxShadow: '0 6px 16px #000b, inset 0 1px 0 #a87a53, inset 0 0 0 1px #1c110b, inset 0 -8px 16px #0007' }}
            />
            <div className={`${FILL} rounded-[14px] opacity-40`} style={{ backgroundImage: GRAIN }} />
            <div className="absolute inset-[5px] rounded-[10px] border-2 border-dashed border-[#d9b27c]/75" />
        </>
    );
}

/** Two hex digits of alpha, for a colour that ends in them. */
const alpha = (share: number) => Math.round(255 * share).toString(16).padStart(2, '0');

/** Lit from below in the core's colours. */
function LanternLight() {
    const { glow } = useContext(CoreContext);
    return (
        <>
            <div
                className={`${FILL} rounded-xl`}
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

const CUT = 12;
const CHAMFER = `polygon(${CUT}px 0, calc(100% - ${CUT}px) 0, 100% ${CUT}px, 100% calc(100% - ${CUT}px), calc(100% - ${CUT}px) 100%, ${CUT}px 100%, 0 calc(100% - ${CUT}px), 0 ${CUT}px)`;

/** Cut corners and a 2 px line like the turn plaque's, in the same colour. */
function TurnPlate({ tone }: { tone: TurnTone }) {
    const line = tone === 'yours' ? '#10b981' : '#2d3a52';
    return (
        <div className={FILL} style={{ filter: tone === 'yours' ? 'drop-shadow(0 0 7px #10b98155)' : 'drop-shadow(0 4px 8px #0009)' }}>
            <div className={`${FILL} transition-colors duration-200`} style={{ clipPath: CHAMFER, backgroundColor: line }} />
            <div className="absolute inset-[2px]" style={{ clipPath: CHAMFER, background: 'linear-gradient(180deg,#22304f,#131c33)' }} />
            <div className="absolute inset-x-[16px] top-[2px] h-px bg-white/15" />
        </div>
    );
}

function LivingDark() {
    return (
        <>
            <div className="absolute inset-[4px] rounded-[26px]" style={{ backgroundColor: '#07050fcc', boxShadow: '0 0 16px 12px #07050fcc' }} />
            <div
                className="absolute -inset-x-3 -inset-y-2 blur-[7px]"
                style={{ background: 'radial-gradient(ellipse 22% 38% at 6% 24%,#6d28d977,transparent),radial-gradient(ellipse 26% 34% at 95% 74%,#6d28d977,transparent),radial-gradient(ellipse 34% 20% at 66% 2%,#4c1d9577,transparent),radial-gradient(ellipse 30% 20% at 24% 100%,#4c1d9577,transparent)' }}
            />
        </>
    );
}

export const ISLAND_CHROMES: readonly IslandChromeDef[] = [
    { id: 'plain', name: 'Plain Panel', look: "The mock-up's own panel: flat navy with a thin line", risk: 'Safe and quiet, but says nothing about the world.', Paint: Plain },
    { id: 'iron', name: 'Forged Iron', look: 'Bevelled steel band with riveted corner plates', risk: 'The heaviest border, and close to the grey of a card you cannot afford.', Paint: ForgedIron },
    { id: 'gilded', name: 'Gilded', look: 'Double gold line with jewelled corners', risk: 'Gold sits near the yellow of a selected card.', Paint: Gilded },
    { id: 'stone', name: 'Castle Stone', look: 'Castle blocks around a dark recess, with a little moss', risk: 'Fits the castle chapters best. The blocks are busy on a small panel.', Paint: CastleStone },
    { id: 'leather', name: 'Stitched Leather', look: 'Worn brown leather with a line of stitching', risk: 'The warmest. Brown fights the navy of the side columns.', Paint: StitchedLeather },
    { id: 'lantern', name: 'Lantern Light', look: "Lit from below in the core's colours, the edge fading out toward the top", risk: "The core's own cards share its colour, so they stand out less.", Paint: LanternLight },
    { id: 'plate', name: 'Turn Plate', look: "The turn plaque's cut corners and line, in its colour", risk: 'Green is on screen for most of a battle. In real time it would follow the status: green running, amber paused.', Paint: TurnPlate },
    { id: 'dark', name: 'Living Dark', look: 'No edge at all: cards rise out of drifting darkness', risk: 'Reads poorly on dark maps, where it can vanish.', Paint: LivingDark },
];

export function getIslandChrome(id: string): IslandChromeDef {
    return ISLAND_CHROMES.find((c) => c.id === id) ?? ISLAND_CHROMES[0]!;
}

/** One section: the frame's paint under its content. Its size comes from `style`, never from what is inside. `paintTop` starts the paint lower, so content can stand out of it. */
export function IslandPanel({
    chrome,
    tone,
    paintTop = 0,
    className = '',
    style,
    children,
}: {
    chrome: IslandChromeDef;
    tone: TurnTone;
    paintTop?: number;
    className?: string;
    style?: React.CSSProperties;
    children: React.ReactNode;
}) {
    return (
        <div className={`pointer-events-auto relative shrink-0 ${className}`} style={{ padding: FRAME_PAD, ...style }}>
            <div className="pointer-events-none absolute inset-x-0 bottom-0" style={{ top: paintTop }} aria-hidden>
                <chrome.Paint tone={tone} />
            </div>
            <div className="relative h-full">{children}</div>
        </div>
    );
}
