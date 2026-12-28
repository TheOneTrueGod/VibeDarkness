/**
 * Six layouts that grow out of Floating Islands (plan 0019, round two). All of them keep the hero and weapons on the
 * left, powers in the middle and items on the right, with the turn control in the same section as the powers.
 *
 * Section sizes are fixed: a layout sets the width of its two side sections, the powers set the height of all three,
 * and what the hero carries never changes either. The contents scale to fit (`fitBoxes`).
 */
import React from 'react';
import { IslandPanel, FRAME_PAD, type IslandChromeDef } from './islandChrome';
import type { CardStyleDef } from './abilityCardStyles';
import { splitSpace, type Box } from './fitBoxes';
import { HeroTile, heroTileHeight, RESOURCE_LINE_H, resourceArcReach, ResourceArc, ResourceCounts, ResourceLine } from './HeroTile';
import {
    FitItemCards,
    FitPouches,
    FitRows,
    FitSlots,
    Hand,
    handBox,
    itemCardBox,
    PLAQUE_W,
    POUCH_PX,
    SLOT_PX,
    STRIP_MIN_W,
    TURN_ROW_H,
    TurnColumn,
    TurnPlaque,
    TurnStrip,
    type OnUse,
} from './islandParts';
import { RESOURCE_STRIP_H, ResourceStrip, type ResourceSpot } from './ResourceStrip';
import { EDGE_PX, ISLAND_GAP, type HeroState, type Loadout, type TurnTone } from './islandModel';

/** One Dock: the hero beside the panel, or in its left section with the weapons. */
export type HeroPlace = 'free' | 'inside' | 'narrow';

export interface HeroPlaceDef {
    id: HeroPlace;
    name: string;
    /** Inner width of the side sections. The left one also holds the hero when it is inside. */
    sideW: number;
    /** The right section's own width, where it only takes the room its slots need. */
    itemsW?: { utilities: number; withConsumables: number };
    heroMax: number;
}

export const HERO_PLACES: readonly HeroPlaceDef[] = [
    { id: 'free', name: 'Beside the panel', sideW: 108, heroMax: 118 },
    { id: 'inside', name: 'Inside the panel', sideW: 200, heroMax: 104 },
    { id: 'narrow', name: 'Inside, narrower', sideW: 160, itemsW: { utilities: 64, withConsumables: 96 }, heroMax: 96 },
];

/** The one to build. */
export const PICKED_HERO_PLACE: HeroPlace = 'narrow';

const heroPlaceDef = (id: string) => HERO_PLACES.find((p) => p.id === id) ?? HERO_PLACES[0]!;

export const getHeroPlace = (id: string): HeroPlace => heroPlaceDef(id).id;

export interface IslandLayoutProps {
    loadout: Loadout;
    hero: HeroState;
    tone: TurnTone;
    chrome: IslandChromeDef;
    card: CardStyleDef;
    /** Where the resource and the hero go. Only One Dock, the chosen layout, can move them. */
    resourceSpot?: ResourceSpot;
    heroPlace?: HeroPlace;
    onUse?: OnUse;
}

export interface IslandLayoutDef {
    id: string;
    /** `4A` to `4F`: they all come from layout 4. */
    code: string;
    name: string;
    /** What sets it apart, in one line. */
    idea: string;
    Render: React.ComponentType<IslandLayoutProps>;
}

// ---- Sizes ----

const TURN_GAP = 12;
/** Below this the hero tile gets too small for its buffs, so short cards leave the section this tall. */
const MIN_INNER_H = 122;
const GAP = 10;

/** Height inside the sections: the turn row over the hand. */
function innerHeight(card: CardStyleDef, tight = false): number {
    return Math.max(MIN_INNER_H, TURN_ROW_H + TURN_GAP + handBox(card, tight).h);
}

const outer = (inner: number) => inner + 2 * FRAME_PAD;
/** Largest hero tile whose ring and overhang fit in a height. */
const heroSizeFor = (height: number, max: number) => Math.min(max, height - heroTileHeight(0));

// ---- Sections ----

/** Left, middle and right along the bottom edge. `data-island` marks what the preview measures. */
function Row({ left, middle, right }: { left: React.ReactNode; middle: React.ReactNode; right: React.ReactNode }) {
    return (
        <div className="flex items-end justify-center" style={{ gap: ISLAND_GAP, padding: `0 ${EDGE_PX}px ${EDGE_PX}px` }}>
            {[left, middle, right].map((section, i) => <div key={i} className="shrink-0" data-island>{section}</div>)}
        </div>
    );
}

type SectionProps = Pick<IslandLayoutProps, 'chrome' | 'tone'> & { inner: Box; children: React.ReactNode };

function Section({ chrome, tone, inner, children }: SectionProps) {
    return (
        <IslandPanel chrome={chrome} tone={tone} style={{ width: outer(inner.w), height: outer(inner.h) }}>
            <div className="flex h-full items-center justify-center" style={{ gap: GAP }}>{children}</div>
        </IslandPanel>
    );
}

function TurnOverHand({ tone, card, onUse, strip = false, tight, children }: Pick<IslandLayoutProps, 'tone' | 'card' | 'onUse'> & { strip?: boolean; tight?: boolean; children?: React.ReactNode }) {
    return (
        <div className="flex h-full w-full flex-col items-center justify-between">
            {strip ? <TurnStrip tone={tone} /> : <TurnPlaque tone={tone} />}
            {children}
            <Hand card={card} onUse={onUse} tight={tight} />
        </div>
    );
}

function NoItems() {
    return <span className="self-center text-xs text-gray-500">No items</span>;
}

/** Utility items over consumables, in a fixed space. `asCards` draws the utility items in an ability card style. */
function ItemStack({ loadout: { utilities, consumables }, space, onUse, asCards, align = 'center' }: {
    loadout: Loadout;
    space: Box;
    onUse?: OnUse;
    asCards?: CardStyleDef;
    align?: 'center' | 'start';
}) {
    if (utilities.length + consumables.length === 0) return <NoItems />;
    const both = utilities.length > 0 && consumables.length > 0;
    const utilityBox = asCards ? itemCardBox(asCards) : { w: SLOT_PX, h: SLOT_PX };
    const [utilitySpace, pouchSpace] = both
        ? splitSpace(space, GAP, { count: utilities.length, item: utilityBox }, { count: consumables.length, item: { w: POUCH_PX, h: POUCH_PX } })
        : [space, space];
    return (
        <div className={`flex h-full flex-col items-center ${align === 'start' && both ? 'justify-start' : 'justify-center'}`} style={{ gap: GAP, width: space.w }}>
            {asCards ? <FitItemCards gear={utilities} card={asCards} space={utilitySpace} onUse={onUse} /> : <FitSlots gear={utilities} space={utilitySpace} onUse={onUse} label={!both} />}
            {consumables.length > 0 && <FitPouches gear={consumables} space={pouchSpace} onUse={onUse} />}
        </div>
    );
}

/** The hero with its resources in one line below. */
function HeroColumn({ hero, height, max }: { hero: HeroState; height: number; max: number }) {
    const size = heroSizeFor(height - RESOURCE_LINE_H - 4, max);
    return <div className="flex shrink-0 flex-col items-center gap-1" style={{ width: size }}><HeroTile hero={hero} size={size} /><ResourceLine resources={hero.resources} /></div>;
}

const HERO_MAX = 104;

// ---- 4A. Side by Side ----

const SIDE_INNER_W = 184;

function SideBySide({ loadout, hero, tone, chrome, card, onUse }: IslandLayoutProps) {
    const h = innerHeight(card);
    const side = { w: SIDE_INNER_W, h };
    const heroW = heroSizeFor(h - RESOURCE_LINE_H - 4, HERO_MAX);
    return (
        <Row
            left={
                <Section chrome={chrome} tone={tone} inner={side}>
                    <HeroColumn hero={hero} height={h} max={HERO_MAX} />
                    <div className="flex flex-1 items-center justify-center"><FitSlots gear={loadout.weapons} space={{ w: side.w - heroW - GAP, h }} onUse={onUse} /></div>
                </Section>
            }
            middle={<Section chrome={chrome} tone={tone} inner={{ w: Math.max(PLAQUE_W, handBox(card).w), h }}><TurnOverHand tone={tone} card={card} onUse={onUse} /></Section>}
            right={<Section chrome={chrome} tone={tone} inner={side}><ItemStack loadout={loadout} space={side} onUse={onUse} /></Section>}
        />
    );
}

// ---- 4B. Matching Cards, 4C. Named Rows: wider sides, and a narrower hand to pay for them ----

const WIDE_INNER_W = 206;

function StripHand({ tone, chrome, card, onUse, h }: IslandLayoutProps & { h: number }) {
    return (
        <Section chrome={chrome} tone={tone} inner={{ w: Math.max(STRIP_MIN_W, handBox(card, true).w), h }}>
            <TurnOverHand tone={tone} card={card} onUse={onUse} strip tight />
        </Section>
    );
}

function MatchingCards(props: IslandLayoutProps) {
    const { loadout, hero, tone, chrome, card, onUse } = props;
    const h = innerHeight(card, true);
    const side = { w: WIDE_INNER_W, h };
    const heroW = heroSizeFor(h - RESOURCE_LINE_H - 4, HERO_MAX);
    return (
        <Row
            left={
                <Section chrome={chrome} tone={tone} inner={side}>
                    <HeroColumn hero={hero} height={h} max={HERO_MAX} />
                    <div className="flex flex-1 items-center justify-center"><FitItemCards gear={loadout.weapons} card={card} space={{ w: side.w - heroW - GAP, h }} onUse={onUse} /></div>
                </Section>
            }
            middle={<StripHand {...props} h={h} />}
            right={
                <Section chrome={chrome} tone={tone} inner={side}>
                    <ItemStack loadout={loadout} space={side} onUse={onUse} asCards={card} />
                </Section>
            }
        />
    );
}

const NAMED_ROW_W = 98;

function NamedRows(props: IslandLayoutProps) {
    const { loadout, hero, tone, chrome, card, onUse } = props;
    const { utilities, consumables } = loadout;
    const h = innerHeight(card, true);
    const side = { w: WIDE_INNER_W, h };
    const both = utilities.length > 0 && consumables.length > 0;
    return (
        <Row
            left={
                <Section chrome={chrome} tone={tone} inner={side}>
                    <HeroTile hero={hero} size={heroSizeFor(h, side.w - NAMED_ROW_W - GAP)} />
                    <div className="flex flex-col items-center gap-1.5" style={{ width: NAMED_ROW_W }}>
                        <ResourceLine resources={hero.resources} />
                        <FitRows gear={loadout.weapons} space={{ w: NAMED_ROW_W, h: h - RESOURCE_LINE_H - 6 }} onUse={onUse} />
                    </div>
                </Section>
            }
            middle={<StripHand {...props} h={h} />}
            right={
                <Section chrome={chrome} tone={tone} inner={side}>
                    {utilities.length + consumables.length === 0 && <NoItems />}
                    {utilities.length > 0 && <FitRows gear={utilities} space={{ w: both ? NAMED_ROW_W : side.w * 0.7, h }} onUse={onUse} />}
                    {consumables.length > 0 && <FitPouches gear={consumables} space={{ w: both ? side.w - NAMED_ROW_W - GAP : side.w, h }} onUse={onUse} />}
                </Section>
            }
        />
    );
}

// ---- 4D. Low Line ----

const LOW_MIN_H = 92;
const LOW_HAND_PAD = 6;
const LOW_TURN_W = 92;
const LOW_HERO_MAX = 88;

function LowLine({ loadout: { weapons, ...items }, hero, tone, chrome, card, onUse }: IslandLayoutProps) {
    const hand = handBox(card, true);
    const h = Math.max(LOW_MIN_H, hand.h + LOW_HAND_PAD);
    const side = { w: SIDE_INNER_W, h };
    const heroW = heroSizeFor(h, LOW_HERO_MAX);
    const room = { w: side.w - heroW - GAP, h };
    const cell = Math.floor(Math.min((room.w - 6) / 2, (room.h - 6) / 2));
    return (
        <Row
            left={
                <Section chrome={chrome} tone={tone} inner={side}>
                    <HeroTile hero={hero} size={heroW} />
                    {weapons.length < 3 ? (
                        <div className="flex flex-col items-center justify-center gap-1.5" style={{ width: room.w }}>
                            <FitSlots gear={weapons} space={{ w: room.w, h: h - RESOURCE_LINE_H - 6 }} onUse={onUse} max={60} label={false} />
                            <ResourceCounts resources={hero.resources} brief={hero.resources.length > 1} />
                        </div>
                    ) : (
                        // Three weapons leave the fourth corner of a square for the resource counts.
                        <div className="grid shrink-0 place-items-center gap-1.5" style={{ gridTemplateColumns: `repeat(2, ${cell}px)` }}>
                            {weapons.map((g) => <FitSlots key={g.id} gear={[g]} space={{ w: cell, h: cell }} onUse={onUse} label={false} />)}
                            <ResourceCounts resources={hero.resources} column brief />
                        </div>
                    )}
                </Section>
            }
            middle={
                <Section chrome={chrome} tone={tone} inner={{ w: hand.w + TURN_GAP + LOW_TURN_W, h }}>
                    <div className="flex h-full w-full items-center justify-between py-1"><Hand card={card} onUse={onUse} tight /><TurnColumn tone={tone} /></div>
                </Section>
            }
            right={<Section chrome={chrome} tone={tone} inner={side}><ItemStack loadout={{ weapons, ...items }} space={side} onUse={onUse} /></Section>}
        />
    );
}

// ---- 4E. Crest ----

const CREST_INNER_W = 200;
const CREST_HERO_MAX = 112;
const CREST_SLOT_MAX = 62;
/** How far the hero, the plaque and the items stand out of the top of their sections: the same for all three. */
const CREST_RISE = 16;
const CREST_TOP_PAD = 4;
/** Angles from the hero's centre for one, two or three weapons, in degrees clockwise from the top. */
const CREST_ANGLES: readonly (readonly number[])[] = [[90], [62, 118], [50, 90, 130]];

function CrestSection({ chrome, tone, inner, children }: SectionProps) {
    return (
        <IslandPanel chrome={chrome} tone={tone} paintTop={CREST_RISE + CREST_TOP_PAD} style={{ width: outer(inner.w), height: inner.h + CREST_TOP_PAD + FRAME_PAD, paddingTop: CREST_TOP_PAD }}>
            <div className="flex h-full items-start justify-center">{children}</div>
        </IslandPanel>
    );
}

/** Light climbs the hero's left side and weapons sit round the right. The slots take what the arcs leave. */
function CrestHero({ hero, loadout, size, onUse }: { hero: HeroState; loadout: Loadout; size: number; onUse?: OnUse }) {
    const reach = resourceArcReach(hero.resources.length);
    const angles = CREST_ANGLES[loadout.weapons.length - 1]!;
    const free = CREST_INNER_W - reach - size - 5;
    const slot = Math.min(CREST_SLOT_MAX - 8 * (angles.length - 1), free);
    const radius = size / 2 + 5 + slot / 2;
    return (
        <div className="relative" style={{ width: reach + size + 5 + slot, height: heroTileHeight(size) }}>
            <div className="absolute top-0" style={{ left: reach }}>
                <HeroTile hero={hero} size={size} />
                <ResourceArc resources={hero.resources} size={size} />
                {loadout.weapons.map((g, i) => {
                    const rad = (angles[i]! * Math.PI) / 180;
                    return (
                        <div key={g.id} className="absolute" style={{ left: size / 2 + radius * Math.sin(rad) - slot / 2, top: 4 + size / 2 - radius * Math.cos(rad) - slot / 2 }}>
                            <FitSlots gear={[g]} space={{ w: slot, h: slot }} onUse={onUse} label={false} />
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

function Crest({ loadout, hero, tone, chrome, card, onUse }: IslandLayoutProps) {
    const h = innerHeight(card);
    const side = { w: CREST_INNER_W, h };
    return (
        <Row
            left={<CrestSection chrome={chrome} tone={tone} inner={side}><CrestHero hero={hero} loadout={loadout} size={heroSizeFor(h, CREST_HERO_MAX)} onUse={onUse} /></CrestSection>}
            middle={<CrestSection chrome={chrome} tone={tone} inner={{ w: Math.max(PLAQUE_W, handBox(card).w), h }}><TurnOverHand tone={tone} card={card} onUse={onUse} /></CrestSection>}
            right={<CrestSection chrome={chrome} tone={tone} inner={side}><ItemStack loadout={loadout} space={side} onUse={onUse} align="start" /></CrestSection>}
        />
    );
}

// ---- 4F. One Dock ----

const DOCK_GAP = 12;
/** Clear space over and under the resource strip. */
const STRIP_MARGIN = 7;

function Divider() {
    return <span className="w-px self-stretch bg-white/15" />;
}

function DockSection({ size, children }: { size: Box; children: React.ReactNode }) {
    return <div className="flex shrink-0 items-center justify-center" style={{ width: size.w, height: size.h, gap: GAP }}>{children}</div>;
}

/** Weapons, powers and items are three sections of one panel, so everything you can press is together. The hero floats free, or joins the weapons. */
function OneDock({ loadout, hero, tone, chrome, card, resourceSpot = 'hero', heroPlace = 'free', onUse }: IslandLayoutProps) {
    const { sideW, itemsW, heroMax } = heroPlaceDef(heroPlace);
    const inside = heroPlace !== 'free';
    const onHero = resourceSpot === 'hero';
    const h = onHero ? innerHeight(card) : Math.max(MIN_INNER_H, TURN_ROW_H + RESOURCE_STRIP_H + 2 * STRIP_MARGIN + handBox(card).h);
    const side = { w: sideW, h };
    const items = { w: !itemsW ? sideW : loadout.consumables.length > 0 ? itemsW.withConsumables : itemsW.utilities, h };
    const middle = { w: Math.max(STRIP_MIN_W, handBox(card).w), h };
    const heroRoom = { h: inside ? h : outer(h), max: heroMax };
    const heroW = heroSizeFor(heroRoom.h - (onHero ? RESOURCE_LINE_H + 4 : 0), heroRoom.max);
    const heroTile = onHero ? <HeroColumn hero={hero} height={heroRoom.h} max={heroRoom.max} /> : <HeroTile hero={hero} size={heroW} />;
    const weapons = <FitSlots gear={loadout.weapons} space={{ w: inside ? side.w - heroW - GAP : side.w, h }} onUse={onUse} />;
    return (
        <div className="flex items-end justify-center" style={{ gap: ISLAND_GAP, padding: `0 ${EDGE_PX}px ${EDGE_PX}px` }}>
            {!inside && <div className="pointer-events-auto flex shrink-0 justify-center" style={{ width: heroW }} data-island>{heroTile}</div>}
            <div className="shrink-0" data-island>
                <IslandPanel chrome={chrome} tone={tone} style={{ width: outer(side.w + middle.w + items.w + 4 * DOCK_GAP + 2), height: outer(h) }}>
                    <div className="flex h-full items-center" style={{ gap: DOCK_GAP }}>
                        <DockSection size={side}>
                            {inside && heroTile}
                            {inside ? <div className="flex flex-1 items-center justify-center">{weapons}</div> : weapons}
                        </DockSection>
                        <Divider />
                        <div className="shrink-0" style={{ width: middle.w, height: h }}>
                            <TurnOverHand tone={tone} card={card} onUse={onUse} strip>
                                {!onHero && <ResourceStrip resources={hero.resources} width={middle.w} />}
                            </TurnOverHand>
                        </div>
                        <Divider />
                        <DockSection size={items}><ItemStack loadout={loadout} space={items} onUse={onUse} /></DockSection>
                    </div>
                </IslandPanel>
            </div>
        </div>
    );
}

// ---- Registry ----

export const ISLAND_LAYOUTS: readonly IslandLayoutDef[] = [
    { id: 'side', code: '4A', name: 'Side by Side', idea: 'Weapons beside the hero, light under the hero', Render: SideBySide },
    { id: 'cards', code: '4B', name: 'Matching Cards', idea: 'Weapons and utility items use the same card style as your powers', Render: MatchingCards },
    { id: 'rows', code: '4C', name: 'Named Rows', idea: 'Weapons and items as short rows with their names', Render: NamedRows },
    { id: 'low', code: '4D', name: 'Low Line', idea: 'The turn control sits at the end of the hand, so the bar is shortest', Render: LowLine },
    { id: 'crest', code: '4E', name: 'Crest', idea: 'The hero stands out of the panel, with light up one side and weapons round the other', Render: Crest },
    { id: 'dock', code: '4F', name: 'One Dock', idea: 'Weapons, powers and items share one panel, with the hero beside it or inside', Render: OneDock },
];

export function getIslandLayout(id: string): IslandLayoutDef {
    return ISLAND_LAYOUTS.find((l) => l.id === id) ?? ISLAND_LAYOUTS[0]!;
}
