import React, { useMemo, useState } from 'react';
import { getAbility } from '../../../../abilities/AbilityRegistry';
import type { AbilityStatic } from '../../../../abilities/Ability';
import { getAttachedAbilityIds, PREP_ABILITY_SLOT_COUNT } from '../../../../storylines/questPrepLoadout';
import { TestIds } from '../../../../../../testing/testIds';
import { AbilitySlotPreview, type AbilitySlotPreviewProps } from '../../../components/AbilitySlotPreview';
import { RUNE_H_PX } from '../../../components/battleDock/battleDockLayout';
import { useHudAnchorRef } from '../../../components/hudAnchors';
import { AbilityNameLabel } from './AbilityNameLabel';
import {
    DragGhost,
    PREP_PICKER_ATTR,
    prepDropTargetAt,
    usePointerDragGesture,
    usePrepAbilityDrag,
    type DragPoint,
} from './PrepAbilityDrag';
import { prepSections } from './prepDockSlots';
import { usePrepLoadoutContext } from './PrepLoadoutContext';
import { PrepPanel, PrepPanelHeader } from './PrepPanel';

const CELL_WIDTH_PX = 82;
const GEAR_PX = 60;

type SlotForm = Pick<AbilitySlotPreviewProps, 'size' | 'gear'>;
const RUNE_FORM: SlotForm = { size: 'rune' };
const GEAR_FORM: SlotForm = { size: 'gear', gear: { diameterPx: GEAR_PX } };

/**
 * Center pane ("Known Abilities"): abilities the character can bring, each in the form it has on the bar (powers are
 * runes, weapon abilities round slots). Click to fill an open slot, or drag onto the bar: onto a pick to swap with it.
 * Picked abilities are dimmed; dragging a pick from the bar back here leaves it behind (the pane lights up).
 */
export function PrepAbilityPicker() {
    const {
        character, configurableIds, grantedIds, selectedPrimaryIds, abilitySources, slotsFull, addAbility, placeAbility,
    } = usePrepLoadoutContext();
    const abilities = useMemo(
        () => configurableIds.map((id) => getAbility(id)).filter((a): a is AbilityStatic => a != null),
        [configurableIds],
    );
    const powerIds = useMemo(() => {
        const ids = abilities.map((a) => a.id);
        return new Set(prepSections(ids, abilitySources).powers.map((i) => ids[i]));
    }, [abilities, abilitySources]);
    const formOf = (id: string) => (powerIds.has(id) ? RUNE_FORM : GEAR_FORM);
    const tooltipContext = useMemo(
        () => ({
            researchTrees: character.researchTrees,
            researchNodeLevels: character.researchNodeLevels,
        }),
        [character.researchTrees, character.researchNodeLevels],
    );

    const { begin, onClickCapture } = usePointerDragGesture();
    const { setHoverSlotIndex, pickerDropActive } = usePrepAbilityDrag();
    const [drag, setDrag] = useState<{ ability: AbilityStatic; point: DragPoint } | null>(null);
    const firstUnpreparedRef = useHudAnchorRef('prepFirstUnprepared');
    const firstUnpreparedId = abilities.find((a) => !selectedPrimaryIds.includes(a.id))?.id;
    const pickedCount = selectedPrimaryIds.filter((id) => !grantedIds.includes(id)).length;

    const startDrag = (ability: AbilityStatic) => (e: React.PointerEvent<HTMLDivElement>) => {
        begin(e, {
            onMove: (ev, point) => {
                setDrag({ ability, point });
                setHoverSlotIndex(prepDropTargetAt(ev.clientX, ev.clientY).slotIndex);
            },
            onDrop: (ev) => {
                const { slotIndex } = prepDropTargetAt(ev.clientX, ev.clientY);
                if (slotIndex !== null) placeAbility(slotIndex, ability.id);
            },
            onEnd: () => {
                setDrag(null);
                setHoverSlotIndex(null);
            },
        });
    };

    return (
        <PrepPanel
            data-testid={TestIds.questPrepAbilityPicker}
            {...{ [PREP_PICKER_ATTR]: '' }}
            className={`transition-shadow ${pickerDropActive ? 'ring-2 ring-yellow-300' : ''}`}
        >
            <PrepPanelHeader
                title="Known Abilities"
                right={(
                    <span className={pickedCount < PREP_ABILITY_SLOT_COUNT ? 'font-semibold text-amber-300' : undefined}>
                        {pickedCount} of {PREP_ABILITY_SLOT_COUNT} picked
                    </span>
                )}
            />
            <div className="min-h-0 flex-1 overflow-y-auto">
                {abilities.length === 0 ? (
                    <p className="py-4 text-center text-sm italic text-muted">No abilities available</p>
                ) : (
                    <div
                        className={`flex flex-wrap content-start justify-center gap-x-1.5 gap-y-2 pb-1 pt-2 ${drag ? 'select-none' : ''}`}
                        onClickCapture={onClickCapture}
                    >
                        {abilities.map((ability) => {
                            const equipped = selectedPrimaryIds.includes(ability.id);
                            const attached = getAttachedAbilityIds(ability.id);
                            return (
                                <div key={ability.id} className="flex flex-col items-center" style={{ width: CELL_WIDTH_PX }}>
                                    <div className="flex items-center" style={{ height: RUNE_H_PX }}>
                                        <div
                                            ref={ability.id === firstUnpreparedId ? firstUnpreparedRef : undefined}
                                            className={[
                                                equipped ? '' : 'cursor-grab',
                                                drag?.ability.id === ability.id ? 'opacity-30' : '',
                                            ].filter(Boolean).join(' ')}
                                            onPointerDown={equipped ? undefined : startDrag(ability)}
                                            onDragStart={(e) => e.preventDefault()}
                                            title={!equipped && slotsFull ? 'Drag onto an equipped ability to swap' : undefined}
                                        >
                                            <AbilitySlotPreview
                                                ability={ability}
                                                tooltipContext={tooltipContext}
                                                {...formOf(ability.id)}
                                                onSelect={() => {
                                                    if (!equipped && !slotsFull) addAbility(ability.id);
                                                }}
                                                disabled={equipped}
                                                disabledTitle={equipped ? 'Already equipped' : null}
                                                isSelected={equipped}
                                            />
                                        </div>
                                    </div>
                                    <AbilityNameLabel name={ability.name} widthPx={CELL_WIDTH_PX} muted={equipped} />
                                    {attached.length > 0 && (
                                        <span className="text-[10px] leading-tight text-amber-200/70">+{attached.length} attached</span>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
            {drag && (
                <DragGhost point={drag.point}>
                    <AbilitySlotPreview ability={drag.ability} tooltipContext={tooltipContext} {...formOf(drag.ability.id)} />
                </DragGhost>
            )}
        </PrepPanel>
    );
}
