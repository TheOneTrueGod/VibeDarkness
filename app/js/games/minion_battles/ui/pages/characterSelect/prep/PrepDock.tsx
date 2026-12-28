/**
 * PrepDock - the Prepare screen's bar: the same panel as the battle's (`BattleDock`), with everything where it will be
 * in battle. The hero and weapons are on the left, the powers in the middle and the utility items on the right, so
 * what the player builds here is the bar they fight with.
 *
 * - Press a pick to leave it behind. Drag it to reorder it in its section, or onto Known Abilities to leave it behind.
 * - A Known Abilities card dropped on a pick swaps with it, and dropped anywhere on the bar fills an open slot.
 * - A weapon or item is its equipment slot: drop an item from the equipment list on it. Its abilities are always brought.
 */
import React, { useMemo, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import { TestIds } from '../../../../../../testing/testIds';
import { getAbility } from '../../../../abilities/AbilityRegistry';
import { getItemDef, ITEM_ICON_URLS } from '../../../../character_defs/items';
import { PREP_ABILITY_SLOT_COUNT } from '../../../../storylines/questPrepLoadout';
import type { GearSlotLook } from '../../../components/AbilitySlot';
import { AbilitySlotPreview } from '../../../components/AbilitySlotPreview';
import { runeHexPath } from '../../../components/abilitySlot/runeEdge';
import {
    DOCK_HERO_PX,
    DOCK_HERO_SECTION_W_PX,
    DOCK_ITEMS_SPACE,
    DOCK_SECTION_GAP_PX,
    DOCK_TURN_ROW_H_PX,
    DOCK_WEAPONS_SPACE,
    RUNE_GAP_PX,
    RUNE_H_PX,
    RUNE_W_PX,
    dockPowersWidth,
    dockWidth,
    type Box,
} from '../../../components/battleDock/battleDockLayout';
import { coreFrameGlow } from '../../../components/battleDock/coreFrame';
import { DockDivider, DockShell, useDockPlacement } from '../../../components/battleDock/DockShell';
import { GearGrid } from '../../../components/battleDock/GearGrid';
import { useHudAnchorRef } from '../../../components/hudAnchors';
import { AbilityNameLabel } from './AbilityNameLabel';
import {
    DragGhost,
    PREP_SLOT_INDEX_ATTR,
    prepDropTargetAt,
    usePointerDragGesture,
    usePrepAbilityDrag,
    type DragPoint,
} from './PrepAbilityDrag';
import { useEquipmentDrop, usePrepEquipmentContext } from './PrepEquipmentContext';
import { PrepHeroTile } from './PrepHeroTile';
import { usePrepLoadoutContext } from './PrepLoadoutContext';
import { dropGapAt, isOneColumn, pickGapFor, prepDockModel, type PrepAbilityGear, type PrepGear, type PrepSlotGear } from './prepDockSlots';

interface PickDrag {
    pickIndex: number;
    /** The picks of the dragged card's own section: it can only move among them. */
    sectionPicks: readonly number[];
    /** Gap in the section it would drop into, or null while it would stay where it started. */
    gap: number | null;
    /** The section is a column, so its gaps are above and below. */
    stacked: boolean;
    point: DragPoint;
}

/** How a pick is drawn: a rune, or a round slot. */
type PickLook = { size: 'rune' } | { size: 'gear'; gear: GearSlotLook };

export function PrepDock({ actions, onChangeCharacter }: {
    /** The row over the powers, where the battle has the turn: Edit, Equipment, Ready. */
    actions: React.ReactNode;
    onChangeCharacter: () => void;
}) {
    const loadout = usePrepLoadoutContext();
    const { equipment, savedEquipment, slots, listAvailable, setListOpen } = usePrepEquipmentContext();
    const { character, selectedPrimaryIds: pickIds, grantedIds, abilitySources, readOnly, removeAbility, moveAbility } = loadout;
    const { wrapperRef, placement } = useDockPlacement();
    const barAnchorRef = useHudAnchorRef('prepAbilitySlotBar');
    const { hoverSlotIndex, setPickerDropActive } = usePrepAbilityDrag();
    const { begin, onClickCapture } = usePointerDragGesture();
    const [drag, setDrag] = useState<PickDrag | null>(null);
    const cardRefs = useRef(new Map<number, HTMLElement>());

    const model = useMemo(
        () => prepDockModel({ pickIds, grantedIds, abilitySources, readOnly, slots, equipment, savedEquipment }),
        [pickIds, grantedIds, abilitySources, readOnly, slots, equipment, savedEquipment],
    );
    const tooltipContext = useMemo(
        () => ({ researchTrees: character.researchTrees, researchNodeLevels: character.researchNodeLevels }),
        [character.researchTrees, character.researchNodeLevels],
    );
    const glow = coreFrameGlow(equipment);
    const { weapons, powers, openPicks, items, core } = model;
    const powersW = dockPowersWidth(powers.length + openPicks);
    const openEquipment = listAvailable ? () => setListOpen(true) : undefined;

    /** Dropping here leaves the pick behind. */
    const isOverPicker = (abilityId: string, ev: PointerEvent) =>
        !readOnly && !grantedIds.includes(abilityId) && prepDropTargetAt(ev.clientX, ev.clientY).overPicker;

    const startDrag = (pickIndex: number, sectionPicks: readonly number[]) => (e: React.PointerEvent<HTMLElement>) => {
        const abilityId = pickIds[pickIndex]!;
        if (sectionPicks.length < 2 && (readOnly || grantedIds.includes(abilityId))) return;
        const boxes = sectionPicks.map((i) => cardRefs.current.get(i)!.getBoundingClientRect());
        const gapAt = (ev: PointerEvent) => dropGapAt(ev.clientX, ev.clientY, sectionPicks.indexOf(pickIndex), boxes);
        begin(e, {
            onMove: (ev, point) => {
                const overPicker = isOverPicker(abilityId, ev);
                setPickerDropActive(overPicker);
                setDrag({ pickIndex, sectionPicks, gap: overPicker ? null : gapAt(ev), stacked: isOneColumn(boxes), point });
            },
            onDrop: (ev) => {
                if (isOverPicker(abilityId, ev)) {
                    removeAbility(abilityId);
                    return;
                }
                const gap = gapAt(ev);
                if (gap !== null) moveAbility(pickIndex, pickGapFor(sectionPicks, gap));
            },
            onEnd: () => {
                setDrag(null);
                setPickerDropActive(false);
            },
        });
    };

    const renderPick = (pickIndex: number, look: PickLook, onSelect?: () => void) => {
        const ability = getAbility(pickIds[pickIndex]!);
        return ability && (
            <AbilitySlotPreview
                ability={ability}
                tooltipContext={tooltipContext}
                {...look}
                // The outline a picked card has in battle: a card let go now would land here.
                isSelected={hoverSlotIndex === pickIndex}
                onSelect={onSelect}
            />
        );
    };

    /** A pick's card, its place among its section's cards, and the marks a drag needs. */
    const pickCell = (pickIndex: number, sectionPicks: readonly number[], look: PickLook, granted: boolean) => {
        const place = sectionPicks.indexOf(pickIndex);
        const inDrag = drag?.sectionPicks.includes(pickIndex) ? drag : null;
        const canRemove = !readOnly && !granted;
        return (
            <div
                ref={(el) => {
                    if (el) cardRefs.current.set(pickIndex, el);
                    else cardRefs.current.delete(pickIndex);
                }}
                className={[
                    'relative shrink-0',
                    canRemove || sectionPicks.length > 1 ? 'cursor-grab' : '',
                    drag?.pickIndex === pickIndex ? 'opacity-30' : '',
                ].filter(Boolean).join(' ')}
                {...(granted ? {} : { [PREP_SLOT_INDEX_ATTR]: pickIndex })}
                onPointerDown={startDrag(pickIndex, sectionPicks)}
                onDragStart={(e) => e.preventDefault()}
            >
                {inDrag?.gap === place && <DropMarker stacked={inDrag.stacked} />}
                {inDrag?.gap === sectionPicks.length && place === sectionPicks.length - 1 && <DropMarker stacked={inDrag.stacked} after />}
                {renderPick(pickIndex, look, granted ? openEquipment : readOnly ? undefined : () => removeAbility(pickIds[pickIndex]!))}
            </div>
        );
    };

    const gearSection = (gear: readonly PrepGear[], space: Box) => {
        const sectionPicks = gear.flatMap((g) => (g.kind === 'ability' ? [g.pickIndex] : []));
        return (
            <GearGrid
                gear={gear}
                space={space}
                renderGear={(g, _place, { diameterPx, showLabel, stripWidthPx }) =>
                    g.kind === 'ability' ? (
                        <AbilityGearCell key={g.abilityId} gear={g} diameterPx={diameterPx}>
                            {pickCell(
                                g.pickIndex,
                                sectionPicks,
                                { size: 'gear', gear: { diameterPx, iconUrl: g.iconUrl, label: showLabel ? g.label : undefined, stripWidthPx } },
                                g.granted,
                            )}
                        </AbilityGearCell>
                    ) : (
                        <EquipmentSlotCell key={`${g.slot.type}-${g.slot.index ?? 0}`} gear={g} diameterPx={diameterPx} showLabel={showLabel} onOpen={openEquipment} />
                    )
                }
            />
        );
    };

    const dragged = drag && dragLook(drag.pickIndex, [...weapons, ...items], cardRefs.current.get(drag.pickIndex)?.offsetWidth);

    return (
        <DockShell
            name="PrepDock"
            wrapperRef={wrapperRef}
            placement={placement}
            width={dockWidth(powers.length + openPicks, items.length > 0)}
            glow={glow}
            panelRef={barAnchorRef}
        >
            <div
                data-testid={TestIds.questPrepAbilitySlotBar}
                className={`flex h-full items-center ${drag ? 'select-none' : ''}`}
                onClickCapture={onClickCapture}
                {...(openPicks > 0 ? { [PREP_SLOT_INDEX_ATTR]: pickIds.length } : {})}
            >
                <div
                    data-testid={TestIds.prepEquipmentSlots}
                    className="flex h-full shrink-0 items-center justify-center"
                    style={{ width: DOCK_HERO_SECTION_W_PX, gap: DOCK_SECTION_GAP_PX }}
                >
                    <PrepHeroTile character={character} size={DOCK_HERO_PX} core={core} glow={glow} onChangeCharacter={onChangeCharacter} />
                    {weapons.length > 0 && gearSection(weapons, DOCK_WEAPONS_SPACE)}
                </div>
                <DockDivider />
                <div className="flex h-full shrink-0 flex-col justify-between" style={{ width: powersW }}>
                    <div className="shrink-0" style={{ height: DOCK_TURN_ROW_H_PX }}>{actions}</div>
                    <div className="flex shrink-0 justify-center" style={{ gap: RUNE_GAP_PX }}>
                        {powers.map((pickIndex) => (
                            <PowerCell key={pickIds[pickIndex]} name={getAbility(pickIds[pickIndex]!)?.name}>
                                {pickCell(pickIndex, powers, { size: 'rune' }, false)}
                            </PowerCell>
                        ))}
                        {Array.from({ length: openPicks }, (_, i) => (
                            <PowerCell key={`open-${i}`}>
                                <EmptyRune
                                    number={PREP_ABILITY_SLOT_COUNT - openPicks + i + 1}
                                    // Whichever open slot it is dropped on, a card fills the first.
                                    highlight={i === 0 && hoverSlotIndex === pickIds.length}
                                />
                            </PowerCell>
                        ))}
                    </div>
                </div>
                {items.length > 0 && (
                    <>
                        <DockDivider />
                        {gearSection(items, DOCK_ITEMS_SPACE)}
                    </>
                )}
            </div>
            {drag && dragged && <DragGhost point={drag.point}>{renderPick(drag.pickIndex, dragged)}</DragGhost>}
        </DockShell>
    );
}

/** The dragged card's own look, without its name. */
function dragLook(pickIndex: number, gear: readonly PrepGear[], widthPx: number | undefined): PickLook {
    const own = gear.find((g): g is PrepAbilityGear => g.kind === 'ability' && g.pickIndex === pickIndex);
    return own && widthPx ? { size: 'gear', gear: { diameterPx: widthPx, iconUrl: own.iconUrl } } : { size: 'rune' };
}

/** Bright bar in the gap beside a card (or above and below it, in a column), marking where a dragged card will land. */
function DropMarker({ stacked, after = false }: { stacked: boolean; after?: boolean }) {
    const place = stacked ? `inset-x-0 h-1 ${after ? '-bottom-[5px]' : '-top-[5px]'}` : `inset-y-0 w-1 ${after ? '-right-[6px]' : '-left-[6px]'}`;
    return <div aria-hidden className={`pointer-events-none absolute z-10 rounded-full bg-amber-300 shadow-[0_0_8px_rgba(252,211,77,0.8)] ${place}`} />;
}

/** Lights up a round slot while an item that fits is dragged. */
function DropRing({ state, diameterPx }: { state: 'idle' | 'ready' | 'over'; diameterPx: number }) {
    if (state === 'idle') return null;
    return (
        <span
            aria-hidden
            className={`pointer-events-none absolute -left-0.5 -top-0.5 z-10 rounded-full border-2 border-amber-300 ${
                state === 'over' ? 'border-solid bg-amber-300/25' : 'border-dashed'
            }`}
            style={{ width: diameterPx + 4, height: diameterPx + 4 }}
        />
    );
}

/** An ability's round slot. When an item gives the ability, it is that item's equipment slot too. */
function AbilityGearCell({ gear, diameterPx, children }: { gear: PrepAbilityGear; diameterPx: number; children: React.ReactNode }) {
    const { state, dropProps } = useEquipmentDrop(gear.slot);
    return (
        <div className="relative shrink-0" {...dropProps}>
            {children}
            <DropRing state={state} diameterPx={diameterPx} />
        </div>
    );
}

/** An equipment slot with no ability to show: empty, locked, or an item that brings none here. */
function EquipmentSlotCell({ gear: { slot, itemId }, diameterPx, showLabel, onOpen }: {
    gear: PrepSlotGear;
    diameterPx: number;
    showLabel: boolean;
    onOpen?: () => void;
}) {
    const { state, dropProps } = useEquipmentDrop(slot);
    const iconUrl = itemId ? ITEM_ICON_URLS[itemId] : undefined;
    const name = itemId ? (getItemDef(itemId)?.name ?? itemId) : null;
    const title = `${name ?? `Empty ${slot.label} slot`}${slot.locked ? ' (locked)' : ''}`;
    return (
        <button
            type="button"
            className={`relative flex shrink-0 flex-col items-center ${onOpen && !slot.locked ? 'cursor-pointer' : 'cursor-default'}`}
            style={{ width: diameterPx }}
            title={title}
            aria-label={title}
            onClick={slot.locked ? undefined : onOpen}
            {...dropProps}
        >
            <span
                className={`flex items-center justify-center rounded-full border-2 bg-black/30 ${itemId ? 'border-solid border-gray-400' : 'border-dashed border-gray-600'}`}
                style={{ width: diameterPx, height: diameterPx }}
            >
                {iconUrl && <img src={iconUrl} alt="" className={`h-3/5 w-3/5 object-contain ${slot.locked ? 'opacity-40' : ''}`} draggable={false} />}
                {slot.locked && <Lock className="absolute h-4 w-4 text-white drop-shadow" aria-hidden />}
            </span>
            <DropRing state={state} diameterPx={diameterPx} />
            {showLabel && <AbilityNameLabel name={name ?? slot.label} widthPx={diameterPx} muted={!name} />}
        </button>
    );
}

/** A rune and the name under it. An empty one keeps the name's room, so runes don't move as slots fill and empty. */
function PowerCell({ name = '', children }: { name?: string; children: React.ReactNode }) {
    return (
        <div className="flex flex-col items-center">
            {children}
            <AbilityNameLabel name={name} widthPx={RUNE_W_PX + RUNE_GAP_PX - 2} />
        </div>
    );
}

const EMPTY_RUNE_PATH = runeHexPath(3);

function EmptyRune({ number, highlight }: { number: number; highlight: boolean }) {
    return (
        <div
            className="relative flex shrink-0 items-center justify-center"
            style={{ width: RUNE_W_PX, height: RUNE_H_PX }}
            aria-label={`Empty ability slot ${number}`}
        >
            <svg width={RUNE_W_PX} height={RUNE_H_PX} className="absolute inset-0" aria-hidden>
                <path
                    d={EMPTY_RUNE_PATH}
                    fill={highlight ? '#facc1533' : '#0b112080'}
                    stroke={highlight ? '#facc15' : '#475569'}
                    strokeWidth={2}
                    strokeDasharray={highlight ? undefined : '5 4'}
                    strokeLinejoin="round"
                />
            </svg>
            <span className="relative text-xs font-semibold text-gray-500">{number}</span>
        </div>
    );
}
