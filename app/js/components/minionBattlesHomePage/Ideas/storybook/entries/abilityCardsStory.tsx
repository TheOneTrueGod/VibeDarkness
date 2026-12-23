import React, { useState } from 'react';
import AbilitySlot from '../../../../../games/minion_battles/ui/components/AbilitySlot';
import { ComboMeterBadge } from '../../../../../games/minion_battles/ui/components/ComboMeter';
import { getAbility } from '../../../../../games/minion_battles/abilities/AbilityRegistry';
import { getAbilityUseConfig, resolveRecoverySeconds } from '../../../../../games/minion_battles/abilities/abilityUses';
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

/** Uses spent on every card, and how far the use being recovered is (0-100% of its recovery time). */
function storyRuntime(ability: AbilityStatic, spent: string, progressPct: number): UnitAbilityRuntimeState {
    const maxUses = Math.max(1, ability.maxUses ?? 1);
    const currentUses = spent === 'all' ? 0 : spent === 'one' ? maxUses - 1 : maxUses;
    const seconds = resolveRecoverySeconds(ability, maxUses) ?? 0;
    return {
        currentUses, maxUses, recoveryElapsed: (seconds * progressPct) / 100,
        recoveryChargesByType: {}, active: true, replacedAbilityId: null,
    };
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
                            key={id}
                            ability={ability}
                            runtime={storyRuntime(ability, spent, recovery)}
                            isSelected={paused?.id === id}
                            disabledReason={!usable ? { reason_id: 'tag_filter_mismatch' } : outOfUses ? {
                                reason_id: 'no_uses_remaining',
                                recoverySeconds: getAbilityUseConfig(id).recoverySeconds,
                            } : null}
                            onSelect={() => {}}
                            isHovered={hovered === id || pinned === id}
                            onHoverChange={(on) => setHovered(on ? id : (h) => (h === id ? null : h))}
                            isMobile={false}
                            showMobileDescription={false}
                            onMobileDescriptionToggle={() => {}}
                            onMobileDescriptionDismiss={() => {}}
                            liftOnHover={false}
                            comboLink={atPause && usable && !outOfUses ? comboFollowUpStatus(id, ability, undefined, pause.chain) : null}
                        />
                    );
                })}
            </div>
        </div>
    );
}

/**
 * Battle hand cards (`AbilitySlot`) at a combo pause plane: each usable card shows "COMBO used/allowed" when
 * picking it keeps the chain going, or "FINISHER" when it ends the combo; the Combo meter sits above.
 */
export const ABILITY_CARDS_STORY: StorybookEntry = {
    id: 'ability-cards',
    name: 'Ability Cards',
    description:
        'Battle hand cards (AbilitySlot) with the Winddancer hand. At a combo pause each usable card shows COMBO used/allowed or FINISHER between its icon and name. Hover a card for its tooltip (with the windup / active / cooldown timeline), or pin one with tip. complexity overrides the Ability Tooltip Complexity setting (minimal, veryLow, low, high). Minimal says a word for damage and other strengths (Negligible, Tiny, Small, …) and leaves counts as digits. Very Low adds the keyword descriptions. spent and recovery show the next use recovering on its pip. E.g. ?spent=one&recovery=70, ?pause=blade (a second Wind Blade is a finisher), ?tip=<ability id>&complexity=minimal.',
    controls: [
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
        TOOLTIP_COMPLEXITY_CONTROL,
    ],
    render: (values) => (
        <TooltipComplexityOverride values={values}>
            <AbilityCardsPreview values={values} />
        </TooltipComplexityOverride>
    ),
};
