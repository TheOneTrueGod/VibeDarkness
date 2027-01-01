import React, { useState } from 'react';
import AbilitySlot, {
    type AbilitySlotProps,
    type AbilitySlotSize,
    type GearSlotLook,
} from '../../../../../games/minion_battles/ui/components/AbilitySlot';
import { ComboMeterBadge } from '../../../../../games/minion_battles/ui/components/ComboMeter';
import { getAbility } from '../../../../../games/minion_battles/abilities/AbilityRegistry';
import { getAbilityUseConfig, resolveRecoverySeconds } from '../../../../../games/minion_battles/abilities/abilityUses';
import { resolveModeAbilityId } from '../../../../../games/minion_battles/abilities/resolveAbilityMode';
import { getItemDef, ITEM_ICON_URLS } from '../../../../../games/minion_battles/character_defs/items';
import type { AbilityStatic } from '../../../../../games/minion_battles/abilities/Ability';
import type { UnitAbilityRuntimeState } from '../../../../../games/minion_battles/game/units/Unit';
import {
    abilityMatchesComboClassTag,
    comboClassFilterTag,
} from '../../../../../games/minion_battles/abilities/comboCancel/comboClasses';
import { comboFollowUpStatus } from '../../../../../games/minion_battles/abilities/comboCancel/comboFollowUpStatus';
import {
    GALE_SPIN_ABILITY_ID,
    SWIFT_DASH_ABILITY_ID,
    WHIRLING_EDGE_ABILITY_ID,
    WIND_BLADE_ABILITY_ID,
    WIND_SLASH_ABILITY_ID,
} from '../../../../../games/minion_battles/card_defs/17_winddancer_core/winddancerConstants';
import {
    ABILITY_TOOLTIP_COMPLEXITY_OPTIONS,
    AbilityTooltipComplexityContext,
    isAbilityTooltipComplexity,
} from '../../../../../games/minion_battles/ui/abilityTooltipComplexity';
import {
    controlNumber,
    controlString,
    type StorybookControl,
    type StorybookControlValues,
    type StorybookEntry,
} from '../storybookTypes';

/**
 * The `complexity` control for entries that draw ability tooltips: `setting` follows the stored Ability Tooltip
 * Complexity (the header gear), the levels override it for the page.
 */
export const TOOLTIP_COMPLEXITY_CONTROL: StorybookControl = {
    kind: 'select',
    id: 'complexity',
    label: 'Tooltip complexity',
    options: [{ value: 'setting', label: 'Setting' }, ...ABILITY_TOOLTIP_COMPLEXITY_OPTIONS],
    defaultValue: 'setting',
};

/** Applies the `complexity` control to every ability tooltip below it. */
export function TooltipComplexityOverride({ values, children }: { values: StorybookControlValues; children: React.ReactNode }) {
    const value = controlString(values, 'complexity');
    return (
        <AbilityTooltipComplexityContext.Provider value={isAbilityTooltipComplexity(value) ? value : null}>
            {children}
        </AbilityTooltipComplexityContext.Provider>
    );
}

/** The Winddancer hand, in bar order. */
const HAND = [WHIRLING_EDGE_ABILITY_ID, SWIFT_DASH_ABILITY_ID, WIND_BLADE_ABILITY_ID, WIND_SLASH_ABILITY_ID, GALE_SPIN_ABILITY_ID];

/** Combo pause cases: the chain so far, oldest first; the last id is the paused cast. Empty = not at a combo pause. */
const PAUSES: readonly { value: string; label: string; chain: readonly string[] }[] = [
    { value: 'slash', label: 'Wind Slash paused (combo 1)', chain: [WIND_SLASH_ABILITY_ID] },
    { value: 'blade', label: 'Wind Blade paused (combo 1)', chain: [WIND_BLADE_ABILITY_ID] },
    { value: 'slash-blade', label: 'Slash > Blade paused (combo 2)', chain: [WIND_SLASH_ABILITY_ID, WIND_BLADE_ABILITY_ID] },
    { value: 'blade-slash', label: 'Blade > Slash paused (combo 2)', chain: [WIND_BLADE_ABILITY_ID, WIND_SLASH_ABILITY_ID] },
    { value: 'none', label: 'Not at a combo pause', chain: [] },
];

/** `spent` uses gone, with the next one `progressPct` of the way back. `maxUses` stands in for research that adds uses. */
function runtimeWith(ability: AbilityStatic, spent: number, progressPct: number, maxUses = Math.max(1, ability.maxUses ?? 1)): UnitAbilityRuntimeState {
    const seconds = resolveRecoverySeconds(ability, maxUses) ?? 0;
    return {
        currentUses: Math.max(0, maxUses - spent), maxUses, recoveryElapsed: (seconds * progressPct) / 100,
        recoveryChargesByType: {}, active: true, replacedAbilityId: null,
    };
}

/** Uses spent on every card, and how far the use being recovered is (0-100% of its recovery time). */
function storyRuntime(ability: AbilityStatic, spent: string, progressPct: number): UnitAbilityRuntimeState {
    return runtimeWith(ability, spent === 'all' ? Infinity : spent === 'one' ? 1 : 0, progressPct);
}

const SIZES: readonly { value: AbilitySlotSize; label: string }[] = [
    { value: 'card', label: 'Card' },
    { value: 'rune', label: 'Hex Rune (powers)' },
    { value: 'gear', label: 'Gear slot (weapons, items)' },
];

const sizeOf = (values: StorybookControlValues): AbilitySlotSize => SIZES.find((s) => s.value === controlString(values, 'size'))?.value ?? 'card';

/** Props every story slot shares: nothing to press, and no touch overlay. */
const STILL = {
    onSelect: () => {},
    showMobileDescription: false,
    onMobileDescriptionToggle: () => {},
    onMobileDescriptionDismiss: () => {},
};

interface StateCase {
    /** What the state is, drawn under the slot. */
    label: string;
    abilityId: string;
    /** The item a gear slot draws. Without one it shows the ability's art and no name. */
    itemId?: string;
    spent?: number;
    maxUses?: number;
    /** Hold the recovery charges at the `charges` control. */
    charges?: 'energyCharge';
    props?: Partial<AbilitySlotProps>;
}

const NOT_MY_TURN = { reason_id: 'not_my_turn' } as const;
const MACE = { abilityId: '0115', itemId: '014' };
const LIGHT_BLAST = '0801';
const ORDER_ATTACK = '0708';
const CHARGED_ROCKS = { abilityId: 'throw_charged_rock', itemId: '011' };

/** Every state a slot has. The mode cases can be clicked. */
const STATE_CASES: readonly StateCase[] = [
    { label: 'Ready', ...MACE },
    // As on touch, so that the pinned hover does not also pin a tooltip open.
    { label: 'Pointed at', ...MACE, props: { isHovered: true, isMobile: true } },
    { label: 'Selected', ...MACE, props: { isSelected: true } },
    { label: 'Selected while disabled', ...MACE, props: { isSelected: true, disabledReason: NOT_MY_TURN } },
    { label: 'Being used', ...MACE, props: { isActive: true, disabledReason: NOT_MY_TURN } },
    { label: 'Not your turn', ...MACE, props: { disabledReason: NOT_MY_TURN } },
    { label: 'Special', abilityId: ORDER_ATTACK },
    { label: 'Special, selected', abilityId: ORDER_ATTACK, props: { isSelected: true } },
    { label: 'One use coming back', ...MACE, spent: 1 },
    { label: 'No uses left', abilityId: '0601', itemId: '005', spent: 1, props: { disabledReason: { reason_id: 'no_uses_remaining' } } },
    { label: 'Six uses', ...MACE, spent: 2, maxUses: 6 },
    { label: 'Rewind removes two uses', ...MACE, maxUses: 4, spent: 1, props: { rewindUses: 1 } },
    { label: 'No uses at the rewind', ...MACE, props: { rewindUses: 0, disabledReason: { reason_id: 'unusable_at_rewind', rewindAbilityName: 'Light Blast' } } },
    { label: 'Charges', abilityId: '0114', spent: 1, charges: 'energyCharge', props: { disabledReason: { reason_id: 'no_uses_remaining' } } },
    { label: 'Charges with a key', abilityId: '0114', spent: 1, charges: 'energyCharge', props: { hotkeyLabel: 'Q' } },
    { label: 'Key', ...MACE, props: { hotkeyLabel: '1' } },
    { label: 'Combo goes on', abilityId: WIND_SLASH_ABILITY_ID, props: { comboLink: { kind: 'link', used: 1, allowed: 2 } } },
    { label: 'Combo ends', abilityId: WIND_SLASH_ABILITY_ID, props: { comboLink: { kind: 'finisher' }, hotkeyLabel: '3' } },
    { label: 'Costs 1', abilityId: LIGHT_BLAST },
    { label: 'Cannot pay', abilityId: LIGHT_BLAST, props: { disabledReason: { reason_id: 'cannot_afford', resourceId: 'light' } } },
    { label: 'Costs 3 HP', abilityId: '0306' },
    { label: 'Costs 4', abilityId: '0907' },
    { label: 'Cannot pay 4', abilityId: '0907', props: { disabledReason: { reason_id: 'cannot_afford', resourceId: 'gravity' } } },
    { label: 'Costs 25', abilityId: '0525' },
    { label: 'Long name', abilityId: 'throw_knife', itemId: '012' },
    { label: 'Modes', ...CHARGED_ROCKS },
    { label: 'Modes, coming back', ...CHARGED_ROCKS, spent: 2, props: { hotkeyLabel: '2' } },
    { label: 'Modes, no uses', ...CHARGED_ROCKS, spent: 3, props: { disabledReason: { reason_id: 'no_uses_remaining' } } },
    { label: 'Modes, not your turn', ...CHARGED_ROCKS, props: { modeStripInteractive: false, disabledReason: NOT_MY_TURN } },
    { label: 'Modes', abilityId: '1002' },
    { label: 'Modes', abilityId: '1010' },
    { label: 'Modes, costs 2', abilityId: '1501', props: { modeUnavailableReasons: { ice: 'Needs 2 Water' } } },
    { label: 'Modes, costs 5', abilityId: '0901' },
];

function gearLook(diameterPx: number, itemId?: string): GearSlotLook {
    return itemId ? { diameterPx, iconUrl: ITEM_ICON_URLS[itemId], label: getItemDef(itemId)?.name } : { diameterPx };
}

/** One state, live enough to hover and to switch its mode. */
function StateSlot({ stateCase, values }: { stateCase: StateCase; values: StorybookControlValues }) {
    const { abilityId, itemId, spent = 0, maxUses, charges, props } = stateCase;
    const slotAbility = getAbility(abilityId);
    const [hovered, setHovered] = useState(false);
    const [mode, setMode] = useState(slotAbility?.abilityModes?.defaultMode);
    if (!slotAbility) return null;
    const shown = getAbility(resolveModeAbilityId(slotAbility, mode)) ?? slotAbility;
    const runtime = runtimeWith(shown, spent, controlNumber(values, 'recovery'), maxUses);
    if (charges) runtime.recoveryChargesByType = { [charges]: controlNumber(values, 'charges') };
    return (
        <div className="flex w-[116px] flex-col items-center justify-end gap-2.5">
            <AbilitySlot
                {...STILL}
                ability={shown}
                runtime={runtime}
                isSelected={false}
                disabledReason={null}
                isHovered={hovered}
                onHoverChange={setHovered}
                isMobile={false}
                abilityModes={slotAbility.abilityModes}
                currentAbilityMode={mode}
                onSetAbilityMode={setMode}
                modeStripInteractive
                size={sizeOf(values)}
                gear={gearLook(controlNumber(values, 'gear'), itemId)}
                {...props}
            />
            <span className="text-center text-[11px] leading-tight text-gray-400">{stateCase.label}</span>
        </div>
    );
}

/** Usable at the pause when the paused cast's combo classes admit it (the real bar uses `getAbilityDisabledReason`). */
function admitsFollowUp(paused: AbilityStatic | undefined, ability: AbilityStatic): boolean {
    if (!paused) return true;
    if (paused.combosInto === undefined) return true;
    return abilityMatchesComboClassTag(ability, comboClassFilterTag(paused.combosInto)) === true;
}

/** The hand; hovering a card opens its tooltip, and `tip` pins one open. */
function AbilityCardsPreview({ values }: { values: StorybookControlValues }) {
    const [hovered, setHovered] = useState<string | null>(null);
    const pinned = controlString(values, 'tip');
    const pause = PAUSES.find((p) => p.value === controlString(values, 'pause')) ?? PAUSES[0]!;
    const spent = controlString(values, 'spent');
    const outOfUses = spent === 'all';
    const recovery = controlNumber(values, 'recovery');
    const atPause = pause.chain.length > 0;
    const paused = atPause ? getAbility(pause.chain[pause.chain.length - 1]!) : undefined;
    return (
        <div className="flex w-full max-w-4xl flex-col items-center gap-4 rounded-lg border border-border-custom bg-dark-900/60 px-4 py-6">
            {atPause && <ComboMeterBadge count={pause.chain.length} />}
            <div className="flex flex-wrap justify-center gap-2 pt-2">
                {HAND.map((id) => {
                    const ability = getAbility(id);
                    if (!ability) return null;
                    const usable = admitsFollowUp(paused, ability);
                    return (
                        <AbilitySlot
                            {...STILL}
                            key={id}
                            size={sizeOf(values)}
                            gear={gearLook(controlNumber(values, 'gear'))}
                            ability={ability}
                            runtime={storyRuntime(ability, spent, recovery)}
                            isSelected={paused?.id === id}
                            disabledReason={!usable ? { reason_id: 'tag_filter_mismatch' } : outOfUses ? {
                                reason_id: 'no_uses_remaining',
                                recoverySeconds: getAbilityUseConfig(id).recoverySeconds,
                            } : null}
                            isHovered={hovered === id || pinned === id}
                            onHoverChange={(on) => setHovered(on ? id : (h) => (h === id ? null : h))}
                            isMobile={false}
                            liftOnHover={false}
                            comboLink={atPause && usable && !outOfUses ? comboFollowUpStatus(id, ability, undefined, pause.chain) : null}
                        />
                    );
                })}
            </div>
            <div className="flex w-full flex-wrap justify-center gap-x-1 gap-y-5 border-t border-border-custom pt-6" data-testid="ability-slot-states">
                {STATE_CASES.map((stateCase, i) => <StateSlot key={i} stateCase={stateCase} values={values} />)}
            </div>
        </div>
    );
}

/**
 * The hand's `AbilitySlot` in each of its sizes. First the Winddancer hand at a combo pause plane, with the Combo
 * meter above: each usable card says whether picking it keeps the chain going or ends it. Then every state.
 */
export const ABILITY_CARDS_STORY: StorybookEntry = {
    id: 'ability-cards',
    name: 'Ability Cards',
    description:
        'One ability slot (AbilitySlot) in three sizes: the card, the Hex Rune and the round gear slot. size picks one, and gear is the round slot\'s diameter. First the Winddancer hand, then every state a slot has; charges fills the recovery charges and plays their animation, and the mode strips can be clicked. At a combo pause each usable card shows COMBO used/allowed or FINISHER (cut to the count or FIN on the small sizes). Hover a card for its tooltip (with the windup / active / cooldown timeline), or pin one with tip. complexity overrides the Ability Tooltip Complexity setting (minimal, veryLow, low, high). Minimal says a word for damage and other strengths (Negligible, Tiny, Small, …) and leaves counts as digits. Very Low adds the keyword descriptions. spent and recovery show the next use recovering on its pip. E.g. ?size=rune, ?size=gear&gear=44, ?spent=one&recovery=70, ?pause=blade (a second Wind Blade is a finisher), ?tip=<ability id>&complexity=minimal.',
    controls: [
        { kind: 'select', id: 'size', label: 'Size', options: SIZES, defaultValue: 'card' },
        { kind: 'range', id: 'gear', label: 'Gear slot width', min: 28, max: 64, defaultValue: 54, unit: 'px' },
        {
            kind: 'select',
            id: 'pause',
            label: 'Combo pause',
            options: PAUSES.map((p) => ({ value: p.value, label: p.label })),
            defaultValue: 'slash',
        },
        {
            kind: 'select',
            id: 'tip',
            label: 'Pin tooltip',
            options: [{ value: 'none', label: 'None (hover a card)' }, ...HAND.map((id) => ({ value: id, label: getAbility(id)?.name ?? id }))],
            defaultValue: 'none',
        },
        {
            kind: 'select',
            id: 'spent',
            label: 'Uses spent',
            options: [{ value: 'none', label: 'None' }, { value: 'one', label: 'One' }, { value: 'all', label: 'All' }],
            defaultValue: 'none',
        },
        { kind: 'range', id: 'recovery', label: 'Recovery progress', min: 0, max: 99, defaultValue: 40, unit: '%' },
        { kind: 'range', id: 'charges', label: 'Recovery charges', min: 0, max: 2, defaultValue: 1 },
        TOOLTIP_COMPLEXITY_CONTROL,
    ],
    render: (values) => (
        <TooltipComplexityOverride values={values}>
            <AbilityCardsPreview values={values} />
        </TooltipComplexityOverride>
    ),
};
