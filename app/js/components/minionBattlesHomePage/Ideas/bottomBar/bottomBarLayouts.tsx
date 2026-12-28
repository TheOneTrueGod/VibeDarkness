/** Today's bottom bar and the eight proposals (plan 0019), each drawn as a whole battle screen. */
import React, { useState } from 'react';
import { Eclipse, MousePointer2, Mountain, Sun, Wind } from 'lucide-react';
import { SimplifiedAbilityTimeline } from '../../../../games/minion_battles/ui/components/SimplifiedAbilityTimeline';
import AbilityReachRow from '../../../../games/minion_battles/ui/components/AbilityReachRow';
import { AbilityIconBox } from '../../../../games/minion_battles/ui/components/AbilityIconBox';
import { getAbilityReach } from '../../../../games/minion_battles/abilities/abilityReach';
import { simplifiedAbilityTimelineFor } from '../../../../games/minion_battles/abilities/simplifiedAbilityTimeline';
import { abilityOf, CompactCard, CostDiscs, InfoTile, RulesText, TodayCard, TrayCard } from './bottomBarCards';
import { ConsumableGroup, GearCompactCard, GearSlot, HalfCardStacks, WornRow } from './bottomBarGear';
import {
    BattleFrame,
    BuffDots,
    HeroCorner,
    HeroPortrait,
    HpBar,
    HpText,
    LightRow,
    LogAndTerrainTabs,
    LogOnly,
    MoveIcon,
    Plaque,
    TerrainPanel,
    ThreePartBand,
} from './bottomBarFrame';
import {
    COMPACT,
    consumableBlockWidth,
    FRAME_H,
    GEAR,
    gearFor,
    HAND,
    HERO,
    LIGHT_BLAST_ID,
    MACE,
    ROW_PADDING,
    rowWidth,
    SIDE_W,
    TILE,
    TORCH,
    TRAY,
    wornWidth,
    type CardSample,
    type SlotReveal,
} from './bottomBarModel';

export interface LayoutProps {
    reveal: SlotReveal;
    /** Height of the drawn screen; the bar keeps its own. */
    height?: number;
}

export interface BottomBarLayoutDef {
    id: string;
    /** Proposal number; 0 is today's bar. */
    number: number;
    name: string;
    /** Height it takes from the battlefield. */
    bandPx: number;
    /** Narrowest window that fits every slot on one screen with both side columns open. */
    minWindowPx: (reveal: SlotReveal) => number;
    Render: React.ComponentType<LayoutProps>;
}

/** A center row of `contentPx`, plus its padding and both side columns. */
function windowFor(contentPx: number): number {
    return contentPx + ROW_PADDING + 2 * SIDE_W;
}

const HAND_W = rowWidth(HAND.length, COMPACT.w, COMPACT.gap);

/** The turn plaque, then the row of cards under it. */
function PlaqueOver({ children, gap = 14 }: { children: React.ReactNode; gap?: number }) {
    return (
        <div className="flex h-full flex-col items-center pt-1.5">
            <Plaque />
            <div className="flex items-end justify-center" style={{ marginTop: gap }}>{children}</div>
        </div>
    );
}

function CompactHand({ onInspect, card = COMPACT }: { onInspect?: (id: string | null) => void; card?: { w: number; gap: number } }) {
    return (
        <div className="flex" style={{ gap: card.gap }}>
            {HAND.map((s) => (
                <CompactCard key={s.abilityId} sample={s} onInspect={onInspect} width={card.w} />
            ))}
        </div>
    );
}

/** The items' own abilities as hand cards, as they are today. */
const ITEM_CARDS: readonly CardSample[] = [MACE, TORCH].map((g) => ({
    abilityId: g.abilityId!, usesLeft: g.usesLeft, maxUses: g.maxUses, ...(g.recovery ? { recovery: g.recovery } : {}),
}));

const LANTERN_ON = (reveal: SlotReveal) => gearFor(reveal).worn.length > 2;

// ---- Today ----

const TODAY_BAND = 238;

function Today({ height = FRAME_H }: LayoutProps) {
    return (
        <BattleFrame height={height} bandPx={TODAY_BAND} right={<LogOnly />}>
            <ThreePartBand
                left={
                    <div className="flex gap-3 p-4">
                        <div className="flex w-[100px] shrink-0 flex-col gap-1">
                            <HeroPortrait size={100} />
                            <div className="flex items-center justify-between pt-1"><HpText className="text-[10px]" /><MoveIcon /></div>
                            <HpBar />
                            <BuffDots />
                        </div>
                        <div className="flex flex-1 items-center self-start" style={{ height: 140 }}><LightRow /></div>
                    </div>
                }
                center={
                    <div className="flex h-full flex-col gap-2 pt-2">
                        <Plaque />
                        <div className="flex justify-center gap-2 pt-2">
                            {[HAND[0]!, ...ITEM_CARDS, ...HAND.slice(1)].map((s) => <TodayCard key={s.abilityId} sample={s} />)}
                        </div>
                    </div>
                }
                right={<TerrainPanel empty />}
            />
        </BattleFrame>
    );
}

// ---- 1. Compact Cards ----

const COMPACT_BAND = 152;

/** The Terrain panel cut down to the short band: tile, name, light and the two layers as chips. */
function ShortTerrain() {
    return (
        <div className="flex h-full flex-col justify-center gap-2 px-4">
            <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                Terrain
                <span className="flex items-center gap-1"><Sun size={12} className="text-yellow-300" /><span className="h-1.5 w-16 overflow-hidden rounded-full bg-[#3b1f5c]"><span className="block h-full w-3/5 bg-yellow-400" /></span><Eclipse size={12} className="text-purple-300" /></span>
            </div>
            <div className="flex gap-2.5">
                <div className="h-[52px] w-[52px] shrink-0 rounded border border-border-custom" style={{ background: 'repeating-linear-gradient(60deg,#2f6b3c 0 5px,#255831 5px 9px)' }} />
                <div className="min-w-0">
                    <div className="text-sm font-semibold leading-4 text-gray-100">Thick Grass</div>
                    <p className="line-clamp-2 text-[11px] leading-[14px] text-gray-300">Move 25% slower.</p>
                </div>
            </div>
            <div className="flex gap-2 text-[11px] text-gray-300">
                <span className="flex flex-1 items-center gap-1.5 rounded border border-border-custom/50 px-2 py-0.5 text-gray-600"><Wind size={12} />Air: clear</span>
                <span className="flex flex-1 items-center gap-1.5 rounded border border-gray-500 bg-dark-700/80 px-2 py-0.5"><Mountain size={12} />Brambles</span>
            </div>
        </div>
    );
}

function CompactCards({ reveal, height = FRAME_H }: LayoutProps) {
    return (
        <BattleFrame height={height} bandPx={COMPACT_BAND} right={<LogOnly />}>
            <ThreePartBand
                left={<HeroCorner />}
                center={
                    <PlaqueOver>
                        <div className="flex" style={{ gap: COMPACT.gap }}>
                            <CompactHand />
                            {ITEM_CARDS.map((s) => <CompactCard key={s.abilityId} sample={s} />)}
                            {LANTERN_ON(reveal) && <GearCompactCard gear={gearFor(reveal).worn[2]!} />}
                            <HalfCardStacks reveal={reveal} />
                        </div>
                    </PlaqueOver>
                }
                right={<ShortTerrain />}
            />
        </BattleFrame>
    );
}

function compactCardsWidth(reveal: SlotReveal): number {
    const cards = HAND.length + gearFor(reveal).worn.length;
    const stacks = gearFor(reveal).consumables.length / 2;
    return rowWidth(cards + stacks, COMPACT.w, COMPACT.gap);
}

// ---- 2. Gear Rack ----

function GearCorner({ reveal, label }: { reveal: SlotReveal; label?: boolean }) {
    return (
        <div className="flex h-full flex-col items-center justify-center gap-3">
            <WornRow reveal={reveal} label={label ?? reveal !== 'all'} />
            <ConsumableGroup reveal={reveal} />
        </div>
    );
}

function GearRack({ reveal, height = FRAME_H }: LayoutProps) {
    return (
        <BattleFrame height={height} bandPx={COMPACT_BAND} right={<LogAndTerrainTabs initial="terrain" />}>
            <ThreePartBand left={<HeroCorner />} center={<PlaqueOver><CompactHand /></PlaqueOver>} right={<GearCorner reveal={reveal} />} />
        </BattleFrame>
    );
}

// ---- 3. Hero Center ----

const HERO_CENTER_BAND = 172;
const MEDALLION = 116;
const WING_GAP = 14;
/** Narrower cards and gaps, so the hand fits in one wing. */
const WING_CARD = { w: 68, gap: 6 } as const;
const WING_W = rowWidth(HAND.length, WING_CARD.w, WING_CARD.gap);

/** Portrait ringed by health, with the number on its foot. */
function Medallion() {
    const r = MEDALLION / 2 - 5;
    const len = 2 * Math.PI * r;
    return (
        <div className="relative flex shrink-0 items-center justify-center" style={{ width: MEDALLION, height: MEDALLION }}>
            <svg width={MEDALLION} height={MEDALLION} className="absolute inset-0 -rotate-90" aria-hidden>
                <circle cx={MEDALLION / 2} cy={MEDALLION / 2} r={r} fill="#0f1729" stroke="#14532d" strokeWidth={7} />
                <circle cx={MEDALLION / 2} cy={MEDALLION / 2} r={r} fill="none" stroke="#22c55e" strokeWidth={7} strokeDasharray={`${(HERO.hp / HERO.maxHp) * len} ${len}`} />
            </svg>
            <HeroPortrait size={MEDALLION - 24} round />
            <span className="absolute -bottom-1.5 rounded-full border border-green-600 bg-black px-2 py-0.5"><HpText className="text-[11px]" /></span>
        </div>
    );
}

function HeroCenter({ reveal, height = FRAME_H }: LayoutProps) {
    return (
        <BattleFrame height={height} bandPx={HERO_CENTER_BAND} floorColumns="both" right={<LogAndTerrainTabs />}>
            <div className="flex h-full flex-col px-3 pt-1.5">
                <Plaque />
                <div className="mt-2 grid flex-1 items-start" style={{ gridTemplateColumns: `minmax(0,1fr) ${MEDALLION}px minmax(0,1fr)`, columnGap: WING_GAP }}>
                    <div className="flex flex-col items-end gap-2">
                        <div className="w-[186px]"><LightRow /></div>
                        <CompactHand card={WING_CARD} />
                    </div>
                    <Medallion />
                    <div className="flex flex-col items-start gap-2">
                        <div className="flex h-5 items-center gap-2"><MoveIcon /><BuffDots /></div>
                        <div className="flex h-[88px] items-center gap-4">
                            <WornRow reveal={reveal} label={reveal !== 'all'} />
                            <ConsumableGroup reveal={reveal} block />
                        </div>
                    </div>
                </div>
            </div>
        </BattleFrame>
    );
}

// ---- 4. Floating Islands ----

const ISLAND = 'rounded-lg border border-border-custom bg-[#16213e]/90 shadow-lg';
const ISLAND_SIDE = 206;
const ISLAND_GAP = 12;

function FloatingIslands({ reveal, height = FRAME_H }: LayoutProps) {
    return (
        <BattleFrame
            height={height}
            bandPx={0}
            floorColumns="both"
            right={<LogAndTerrainTabs />}
            overlay={
                <>
                    <div className="absolute inset-x-0" style={{ bottom: 122 }}><Plaque /></div>
                    <div className="absolute inset-x-0 bottom-2 flex items-end justify-center" style={{ gap: ISLAND_GAP }}>
                        <div className={`${ISLAND} flex flex-col gap-1.5 p-2`} style={{ width: ISLAND_SIDE }}>
                            <div className="flex items-center gap-2">
                                <HeroPortrait size={52} />
                                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                                    <div className="flex items-center gap-1.5"><HpText className="text-[11px]" /><MoveIcon /></div>
                                    <HpBar />
                                </div>
                            </div>
                            <LightRow />
                        </div>
                        <div className={`${ISLAND} px-2 pb-3 pt-2`}><CompactHand /></div>
                        <div className={`${ISLAND} flex flex-col items-center gap-2 p-2`} style={{ width: ISLAND_SIDE }}>
                            <WornRow reveal={reveal} label={reveal === 'now'} />
                            <ConsumableGroup reveal={reveal} />
                        </div>
                    </div>
                </>
            }
        >
            {null}
        </BattleFrame>
    );
}

// ---- 5. Vitals Strip ----

const VITALS_BAND = 186;
const GROUP_GAP = 18;

function VitalsStrip({ reveal, height = FRAME_H }: LayoutProps) {
    return (
        <BattleFrame height={height} bandPx={VITALS_BAND} floorColumns="both" right={<LogAndTerrainTabs />}>
            <div className="flex h-full flex-col items-center px-3 pt-1.5">
                <Plaque />
                <div className="mt-2 flex w-[640px] items-center gap-3">
                    <HpText />
                    <div className="min-w-0 flex-1"><HpBar /></div>
                    <MoveIcon />
                    <BuffDots />
                    <div className="w-[186px] shrink-0"><LightRow /></div>
                </div>
                <div className="mt-3.5 flex items-center" style={{ gap: GROUP_GAP }}>
                    <WornRow reveal={reveal} />
                    <CompactHand />
                    <ConsumableGroup reveal={reveal} block />
                </div>
            </div>
        </BattleFrame>
    );
}

// ---- 6. Info Tiles ----

const TILES_BAND = 204;

function InfoTiles({ reveal, height = FRAME_H }: LayoutProps) {
    const { worn } = gearFor(reveal);
    return (
        <BattleFrame height={height} bandPx={TILES_BAND} right={<LogAndTerrainTabs />}>
            <ThreePartBand
                left={<HeroCorner portrait={100} />}
                center={
                    <PlaqueOver gap={10}>
                        <div className="grid grid-cols-3" style={{ gap: TILE.gap }}>
                            {HAND.map((s) => <InfoTile key={s.abilityId} sample={s} />)}
                            <InfoTile sample={ITEM_CARDS[0]!} art={<GearSlot gear={MACE} size={54} />} />
                        </div>
                    </PlaqueOver>
                }
                right={
                    <div className="flex h-full flex-col items-center justify-center gap-4">
                        <div className="flex gap-4">
                            {worn.slice(1).map((g) => <GearSlot key={g.id} gear={g} size={GEAR.weapon} label />)}
                        </div>
                        <ConsumableGroup reveal={reveal} />
                    </div>
                }
            />
        </BattleFrame>
    );
}

// ---- 7. Inspector ----

const INSPECTOR_PX = 238;

/** What you are pointing at: an ability's rules, or the tile under the cursor. */
function Inspector({ abilityId }: { abilityId: string | null }) {
    if (abilityId === null) return <TerrainPanel />;
    const ability = abilityOf(abilityId);
    return (
        <div className="flex h-full flex-col gap-2 bg-surface px-3 py-2">
            <div className="flex h-4 items-center justify-between text-[10px] font-semibold uppercase tracking-wide text-gray-500">
                Ability <MousePointer2 size={11} aria-hidden />
            </div>
            <div className="flex items-center gap-2.5">
                <div className="h-14 w-14 shrink-0 rounded border border-border-custom bg-surface-light p-1.5"><AbilityIconBox html={ability.image} className="h-full w-full" /></div>
                <span className="text-sm font-semibold text-gray-100">{ability.name}</span>
                <span className="ml-auto"><CostDiscs abilityId={abilityId} size={20} /></span>
            </div>
            <p className="flex-1 text-[13px] leading-[18px] text-gray-200"><RulesText abilityId={abilityId} /></p>
            <SimplifiedAbilityTimeline timeline={simplifiedAbilityTimelineFor(ability)} />
            <AbilityReachRow reach={getAbilityReach(ability)} />
        </div>
    );
}

function InspectorLayout({ reveal, height = FRAME_H }: LayoutProps) {
    // Starts on the selected card, or on a tile once every slot is out, so the two pictures show both faces.
    const [shown, setShown] = useState<string | null>(reveal === 'all' ? null : LIGHT_BLAST_ID);
    const inspect = (id: string | null) => {
        if (id !== null) setShown(id);
    };
    return (
        <BattleFrame
            height={height}
            bandPx={COMPACT_BAND}
            floorColumns="right"
            onEnterBattlefield={() => setShown(null)}
            right={
                <div className="flex h-full flex-col">
                    <div className="min-h-0 flex-1"><LogOnly /></div>
                    <div className="shrink-0 border-t border-border-custom" style={{ height: INSPECTOR_PX }}><Inspector abilityId={shown} /></div>
                </div>
            }
        >
            <ThreePartBand
                left={<HeroCorner />}
                center={
                    <PlaqueOver>
                        <div className="flex items-center" style={{ gap: GROUP_GAP }}>
                            <WornRow reveal={reveal} onInspect={inspect} />
                            <CompactHand onInspect={inspect} />
                            <ConsumableGroup reveal={reveal} block />
                        </div>
                    </PlaqueOver>
                }
            />
        </BattleFrame>
    );
}

/** Weapon and utility items, the hand, then the consumable block, on one row. */
function groupedRowWidth(reveal: SlotReveal): number {
    const block = consumableBlockWidth(reveal);
    return wornWidth(reveal) + GROUP_GAP + HAND_W + (block > 0 ? GROUP_GAP + block : 0);
}

// ---- 8. Card Tray ----

const TRAY_BAND = 124;
const TRAY_LEDGE = 44;

function CardTray({ reveal, height = FRAME_H }: LayoutProps) {
    const [up, setUp] = useState<string | null>(LIGHT_BLAST_ID);
    return (
        <BattleFrame height={height} bandPx={TRAY_BAND} right={<LogAndTerrainTabs />}>
            <ThreePartBand
                left={<HeroCorner portrait={76} />}
                center={
                    <div className="relative h-full">
                        <div className="absolute inset-x-0 flex justify-center" style={{ bottom: TRAY_LEDGE, gap: TRAY.gap }}>
                            {HAND.map((s) => (
                                <TrayCard key={s.abilityId} sample={s} raised={up === s.abilityId} onHover={(on) => setUp(on ? s.abilityId : null)} />
                            ))}
                        </div>
                        <div className="absolute -inset-x-3 bottom-0 z-10 flex items-center border-t-2 border-border-custom bg-[#16213e] px-3" style={{ height: TRAY_LEDGE }}>
                            <Plaque />
                        </div>
                    </div>
                }
                right={
                    <div className="flex h-full items-center justify-center gap-4">
                        <WornRow reveal={reveal} label={reveal === 'now'} />
                        <ConsumableGroup reveal={reveal} block />
                    </div>
                }
            />
        </BattleFrame>
    );
}

// ---- Registry ----

const TODAY_CARD_W = 108;

/** Today's bar draws every slot as a full card; an unrevealed slot costs nothing. */
function todayWidth(reveal: SlotReveal): number {
    const { worn, consumables } = gearFor(reveal);
    return rowWidth(HAND.length + worn.length + consumables.length, TODAY_CARD_W, 8);
}

export const BOTTOM_BAR_LAYOUTS: readonly BottomBarLayoutDef[] = [
    { id: 'today', number: 0, name: 'Today', bandPx: TODAY_BAND, minWindowPx: (r) => windowFor(todayWidth(r)), Render: Today },
    { id: 'compact', number: 1, name: 'Compact Cards', bandPx: COMPACT_BAND, minWindowPx: (r) => windowFor(compactCardsWidth(r)), Render: CompactCards },
    { id: 'rack', number: 2, name: 'Gear Rack', bandPx: COMPACT_BAND, minWindowPx: () => windowFor(HAND_W), Render: GearRack },
    { id: 'hero', number: 3, name: 'Hero Center', bandPx: HERO_CENTER_BAND, minWindowPx: () => windowFor(2 * WING_W + 2 * WING_GAP + MEDALLION), Render: HeroCenter },
    { id: 'islands', number: 4, name: 'Floating Islands', bandPx: 0, minWindowPx: () => windowFor(HAND_W + 20 + 2 * (ISLAND_SIDE + ISLAND_GAP)), Render: FloatingIslands },
    { id: 'vitals', number: 5, name: 'Vitals Strip', bandPx: VITALS_BAND, minWindowPx: (r) => windowFor(Math.max(640, groupedRowWidth(r))), Render: VitalsStrip },
    { id: 'tiles', number: 6, name: 'Info Tiles', bandPx: TILES_BAND, minWindowPx: () => windowFor(rowWidth(3, TILE.w, TILE.gap)), Render: InfoTiles },
    { id: 'inspector', number: 7, name: 'Inspector', bandPx: COMPACT_BAND, minWindowPx: (r) => windowFor(groupedRowWidth(r)), Render: InspectorLayout },
    { id: 'tray', number: 8, name: 'Card Tray', bandPx: TRAY_BAND, minWindowPx: () => windowFor(rowWidth(HAND.length, TRAY.w, TRAY.gap)), Render: CardTray },
];
