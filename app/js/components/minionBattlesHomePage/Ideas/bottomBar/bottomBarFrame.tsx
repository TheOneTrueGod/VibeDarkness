/** The battle screen around a proposed bottom bar: battlefield, side columns, turn plaque and the hero's vitals. */
import React, { useMemo, useState } from 'react';
import { Footprints, Heart, Shield, Sparkles } from 'lucide-react';
import TurnIndicator from '../../../../games/minion_battles/ui/components/TurnIndicator';
import { UnitPortraitIcon } from '../../../../games/minion_battles/ui/components/UnitPortraitIcon';
import { HealthSegmentBar } from '../../../../games/minion_battles/ui/components/resources/HealthSegmentBar';
import { ResourceBarRow } from '../../../../games/minion_battles/ui/components/resources/ResourceBarRow';
import { CombatLogView } from '../../../../games/minion_battles/ui/components/combatLog/CombatLogPanel';
import TerrainDetailsView from '../../../../games/minion_battles/ui/components/terrainDetails/TerrainDetailsView';
import { getPortrait } from '../../../../games/minion_battles/character_defs/portraits';
import { getUnitSpriteUrl } from '../../../../games/minion_battles/game/units/unit_defs/unitDef';
import { demoEntries } from '../storybook/entries/combatLogStory';
import { CasePanel, GALLERY } from '../storybook/entries/terrainDetailsStory';
import { FRAME_W, HERO, LIGHT, SIDE_W } from './bottomBarModel';

const HERO_PICTURE = getPortrait(HERO.portraitId)?.picture;

// ---- Hero ----

export function HeroPortrait({ size, round = false }: { size: number; round?: boolean }) {
    return (
        <img
            src={HERO_PICTURE}
            alt="Your hero"
            className={`relative shrink-0 bg-[#ece5c8] object-cover object-top ${round ? 'rounded-full' : 'rounded-lg'}`}
            style={{ width: size, height: size }}
            draggable={false}
        />
    );
}

export function HpText({ className = 'text-[12px]' }: { className?: string }) {
    return (
        <span className={`flex items-center gap-1 whitespace-nowrap tabular-nums text-gray-200 ${className}`}>
            <Heart size={13} className="shrink-0 text-red-400" aria-hidden />
            {HERO.hp}/{HERO.maxHp}
        </span>
    );
}

export function MoveIcon() {
    return <Footprints size={13} className="shrink-0 text-green-400" aria-label="Movement ready" />;
}

export function HpBar() {
    return <HealthSegmentBar hp={HERO.hp} maxHp={HERO.maxHp} />;
}

export function LightRow() {
    return <ResourceBarRow resource={LIGHT} />;
}

/** Two example buffs: every layout has to leave them a home. */
export function BuffDots() {
    return (
        <div className="flex gap-1" title="Buffs (example)">
            {[Shield, Sparkles].map((Icon, i) => (
                <span key={i} className="flex h-[20px] w-[20px] items-center justify-center rounded-full border-2 border-green-500 bg-black">
                    <Icon size={11} className="text-gray-100" aria-hidden />
                </span>
            ))}
        </div>
    );
}

/** Portrait with the vitals beside it, using the width that is empty today. */
export function HeroCorner({ portrait = 84 }: { portrait?: number }) {
    return (
        <div className="flex h-full w-full items-center gap-3 px-4">
            <HeroPortrait size={portrait} />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
                <div className="flex items-center gap-2">
                    <HpText />
                    <MoveIcon />
                    <span className="ml-auto">
                        <BuffDots />
                    </span>
                </div>
                <HpBar />
                <LightRow />
            </div>
        </div>
    );
}

// ---- Turn plaque ----

const PLAQUE_SIDES = {
    passAction: { onPass: () => {}, disabled: false, title: 'Pass: wait (Space)' },
    roundInfo: { roundNumber: 1, progress: 0.12, isPaused: true },
    endComboAction: { onEndCombo: () => {}, disabled: true, title: '' },
};

/** The real turn plaque, unchanged in every layout. */
export function Plaque() {
    return <TurnIndicator state="your_turn" sideControls={PLAQUE_SIDES} />;
}

// ---- Side columns ----

function TimelineTrack({ children }: { children?: React.ReactNode }) {
    return (
        <div className="relative h-8 overflow-hidden rounded-md bg-dark-800/80">
            {[25, 50, 75].map((pct) => (
                <span key={pct} className="absolute inset-y-0 w-px bg-white/10" style={{ left: `${pct}%` }} />
            ))}
            {children}
        </div>
    );
}

/** A sketch of the party and actions timeline: it already carries your portrait, health and resource. */
export function TimelineSketch() {
    const bar = (left: number, width: number, color: string) => (
        <span className="absolute bottom-1 top-1 rounded-sm" style={{ left: `${left}%`, width: `${width}%`, backgroundColor: color }} />
    );
    return (
        <div className="flex h-full flex-col gap-3 overflow-hidden bg-surface p-3">
            <div className="flex flex-col gap-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-500">Enemies</span>
                <TimelineTrack>{bar(18, 26, '#f97316')}{bar(44, 10, '#ef4444')}</TimelineTrack>
                <TimelineTrack>{bar(52, 20, '#f97316')}{bar(72, 8, '#ef4444')}</TimelineTrack>
            </div>
            <div className="flex flex-col gap-1.5 border-t border-border-custom pt-2">
                <div className="flex items-center gap-2">
                    <UnitPortraitIcon unit={{ characterId: 'player', portraitId: HERO.portraitId }} fallbackColor="#4ECDC4" />
                    <HpText className="text-[10px]" />
                    <div className="h-1.5 min-w-0 flex-1 rounded-full bg-green-500" />
                </div>
                <ResourceBarRow resource={LIGHT} compact />
                <TimelineTrack>{bar(2, 14, '#eab308')}{bar(16, 6, '#ef4444')}{bar(22, 30, '#6b7280')}</TimelineTrack>
            </div>
        </div>
    );
}

/** Lines the example log starts with. */
export const LOG_START_COUNT = 14;

export type SideTab = 'log' | 'terrain';

interface SideTabsProps {
    tab: SideTab;
    onTab: (tab: SideTab) => void;
    /** Log lines added while the log was hidden: the badge on its tab. */
    unread?: number;
    logCount?: number;
    /** Which example tile the Terrain panel shows. */
    terrainCase?: number;
}

const UNREAD_MAX = 99;

/** The combat log and Terrain sharing one panel. The Terrain panel inside is today's, unchanged. */
export function SideTabs({ tab, onTab, unread = 0, logCount, terrainCase }: SideTabsProps) {
    const tabs: readonly { id: SideTab; label: string }[] = [
        { id: 'log', label: 'Combat Log' },
        { id: 'terrain', label: 'Terrain' },
    ];
    return (
        <div className="flex h-full min-h-0 flex-col bg-surface">
            <div role="tablist" aria-label="Side panel" className="flex h-7 shrink-0 border-b border-border-custom">
                {tabs.map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        role="tab"
                        aria-selected={tab === t.id}
                        onClick={() => onTab(t.id)}
                        className={`flex flex-1 items-center justify-center gap-1.5 border-b-2 text-[10px] font-semibold uppercase tracking-wide ${tab === t.id ? 'border-primary text-gray-100' : 'border-transparent text-gray-500 hover:text-gray-300'}`}
                    >
                        {t.label}
                        {t.id === 'log' && unread > 0 && (
                            <span className="min-w-[16px] rounded-full bg-primary px-1 text-center text-[10px] font-bold leading-4 tracking-normal text-black" aria-label={`${unread} new lines`}>
                                {unread > UNREAD_MAX ? `${UNREAD_MAX}+` : unread}
                            </span>
                        )}
                    </button>
                ))}
            </div>
            <div className="min-h-0 flex-1 overflow-hidden">
                {/* The log's own title row would repeat the tab. */}
                {tab === 'log' ? <div className="h-full [&_header]:hidden"><LogOnly count={logCount} /></div> : <TerrainPanel caseIndex={terrainCase} />}
            </div>
        </div>
    );
}

export function LogAndTerrainTabs({ initial = 'log' }: { initial?: SideTab }) {
    const [tab, setTab] = useState<SideTab>(initial);
    return <SideTabs tab={tab} onTab={setTab} />;
}

export function LogOnly({ count = LOG_START_COUNT }: { count?: number }) {
    const entries = useMemo(() => demoEntries(count), [count]);
    return <CombatLogView entries={entries} />;
}

/** The real Terrain panel on an example tile, or before a tile is picked. */
export function TerrainPanel({ empty = false, caseIndex = 0 }: { empty?: boolean; caseIndex?: number }) {
    return empty ? <TerrainDetailsView details={null} /> : <CasePanel c={GALLERY[caseIndex % GALLERY.length]!} timed={false} isAdmin={false} />;
}

// ---- Battlefield ----

/** Deterministic 0-1 noise per tile, so the ground is the same on every draw. */
function tileNoise(col: number, row: number): number {
    const n = Math.sin(col * 12.9898 + row * 78.233) * 43758.5453;
    return n - Math.floor(n);
}

export const TILE_PX = 40;

/** Dark ground with a lit clearing: enough to judge how a bar sits on the map. */
export function Battlefield({ width, height }: { width: number; height: number }) {
    const tiles = useMemo(() => {
        const out: React.ReactNode[] = [];
        for (let row = 0; row * TILE_PX < height; row++) {
            for (let col = 0; col * TILE_PX < width; col++) {
                const lit = Math.max(0, 1 - Math.hypot((col + 0.5) * TILE_PX - width * 0.48, ((row + 0.5) * TILE_PX - height * 0.5) * 1.25) / (width * 0.42));
                const n = tileNoise(col, row);
                out.push(
                    <rect
                        key={`${col}-${row}`}
                        x={col * TILE_PX}
                        y={row * TILE_PX}
                        width={TILE_PX}
                        height={TILE_PX}
                        fill={`hsl(${lit > 0.08 ? 128 : 275} ${lit > 0.08 ? 28 : 45}% ${lit > 0.08 ? 15 + lit * 20 + n * 3 : 8 + n * 3}%)`}
                    />,
                );
            }
        }
        return out;
    }, [width, height]);
    const unit = (characterId: string, x: number, y: number, size: number) => {
        const url = getUnitSpriteUrl(characterId);
        return url ? <image href={url} x={x - size / 2} y={y - size / 2} width={size} height={size} /> : null;
    };
    return (
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="absolute inset-0" aria-hidden>
            {tiles}
            {unit('dark_wolf', width * 0.3, height * 0.32, 48)}
            {unit('dark_wolf', width * 0.68, height * 0.4, 48)}
            {unit('boar', width * 0.6, height * 0.2, 54)}
            <circle cx={width * 0.47} cy={height * 0.56} r={22} fill="#c9b896" stroke="#4ECDC4" strokeWidth={3} />
            {HERO_PICTURE && <image href={HERO_PICTURE} x={width * 0.47 - 15} y={height * 0.56 - 15} width={30} height={30} />}
        </svg>
    );
}

// ---- Frame ----

export interface BattleFrameProps {
    height: number;
    /** Screen height the bar takes from the battlefield. 0 = it floats over the map. */
    bandPx: number;
    /** Side columns that run down to the floor beside the bar instead of stopping above it. */
    floorColumns?: 'none' | 'right' | 'both';
    right: React.ReactNode;
    /** The bar. It fills the band. */
    children: React.ReactNode;
    /** Drawn over the battlefield, inside its bounds. */
    overlay?: React.ReactNode;
    onEnterBattlefield?: () => void;
}

/** The lower part of the battle screen at `FRAME_W`, with the bar in place. Cropped at the top. */
export function BattleFrame({ height, bandPx, floorColumns = 'none', right, children, overlay, onEnterBattlefield }: BattleFrameProps) {
    const leftFloor = floorColumns === 'both';
    const rightFloor = floorColumns !== 'none';
    const mapW = FRAME_W - 2 * SIDE_W;
    return (
        <div className="relative select-none overflow-hidden bg-[#16213e] text-left font-sans text-base text-gray-200" style={{ width: FRAME_W, height }}>
            <div className="absolute left-0 top-0 border-r border-border-custom" style={{ width: SIDE_W, bottom: leftFloor ? 0 : bandPx }}>
                <TimelineSketch />
            </div>
            <div className="absolute top-0 overflow-hidden" style={{ left: SIDE_W, width: mapW, bottom: bandPx }} onPointerEnter={onEnterBattlefield}>
                <Battlefield width={mapW} height={height - bandPx} />
                {overlay}
            </div>
            <div className="absolute right-0 top-0 overflow-hidden border-l border-border-custom" style={{ width: SIDE_W, bottom: rightFloor ? 0 : bandPx }}>
                {right}
            </div>
            {bandPx > 0 && (
                <div
                    className="absolute bottom-0 border-t border-border-custom bg-[#16213e]"
                    style={{ height: bandPx, left: leftFloor ? SIDE_W : 0, right: rightFloor ? SIDE_W : 0 }}
                >
                    {children}
                </div>
            )}
        </div>
    );
}

/** The usual three-part band: a corner each side of the center row. Corners are as wide as the side columns. */
export function ThreePartBand({ left, center, right }: { left: React.ReactNode; center: React.ReactNode; right?: React.ReactNode }) {
    return (
        <div className="flex h-full">
            <div className="h-full shrink-0 border-r border-border-custom" style={{ width: SIDE_W }}>{left}</div>
            <div className="h-full min-w-0 flex-1 px-3">{center}</div>
            {right !== undefined && <div className="h-full shrink-0 border-l border-border-custom" style={{ width: SIDE_W }}>{right}</div>}
        </div>
    );
}
