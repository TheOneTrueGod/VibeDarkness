import type { LucideIcon } from 'lucide-react';
import { Clock, Sun, Zap, ShieldAlert, Timer } from 'lucide-react';

import type { AbilityRecoveryRule, RecoveryChargeType } from '../../abilities/abilityUses';

export interface RecoveryChargeDefinition {
    /** Tailwind bg class applied to partial-fill animation inside the circle. */
    fillClass: string;
    /** Tailwind border class for the icon circle. */
    iconCircleBorderClass: string;
    /** Tailwind bg class for the circle when the pip is possessed. */
    possessedBgClass: string;
    Icon: LucideIcon;
    /** Icon colour when pip is missing (light icon on dark background). */
    iconClassName: string;
    /** Icon colour when pip is possessed (dark icon on light background). */
    darkIconClassName: string;
    strokeWidth: number;
    /** `title` / `aria-label` on recovery rule rows using this charge type. */
    rowExplanation: string;
    /** Player-facing name, e.g. `Stamina charge`. */
    displayName: string;
    /** Player-facing sentence on how this charge is gained (tooltips, "No uses remaining"). */
    howToGain: string;
    /** Hex colour for the main accent (icon, border, stroke) — the darker of the pair. */
    mainHex: number;
    /** Hex colour for the soft background — the lighter of the pair. */
    softHex: number;
}

export const RECOVERY_CHARGE_DEFINITIONS: Record<RecoveryChargeType, RecoveryChargeDefinition> = {
    staminaCharge: {
        displayName: 'Stamina charge',
        howToGain: 'Stamina charges are no longer granted.',
        fillClass: 'bg-amber-600',
        iconCircleBorderClass: 'border-amber-600',
        possessedBgClass: 'bg-white',
        Icon: Zap,
        iconClassName: 'text-amber-400',
        darkIconClassName: 'text-amber-600',
        strokeWidth: 2.25,
        rowExplanation: 'Stamina charges are no longer used.',
        mainHex: 0xd97706,
        softHex: 0xffffff,
    },
    lightCharge: {
        displayName: 'Light charge',
        howToGain: 'Gained from abilities that build Light charges.',
        fillClass: 'bg-amber-700',
        iconCircleBorderClass: 'border-amber-700',
        possessedBgClass: 'bg-amber-50',
        Icon: Sun,
        iconClassName: 'text-yellow-300',
        darkIconClassName: 'text-amber-700',
        strokeWidth: 2.25,
        rowExplanation: 'Light charges — fill bars to recover uses.',
        mainHex: 0xb45309,
        softHex: 0xfffbeb,
    },
    energyCharge: {
        displayName: 'Energy charge',
        howToGain: 'Gained from abilities that build Energy charges.',
        fillClass: 'bg-cyan-700',
        iconCircleBorderClass: 'border-cyan-700',
        possessedBgClass: 'bg-cyan-50',
        Icon: Zap,
        iconClassName: 'text-cyan-300',
        darkIconClassName: 'text-cyan-700',
        strokeWidth: 2.25,
        rowExplanation: 'Energy charges — fill bars to recover uses.',
        mainHex: 0x0e7490,
        softHex: 0xecfeff,
    },
    roundCharge: {
        displayName: 'round',
        howToGain: 'Uses come back at the start of each round.',
        fillClass: 'bg-gray-900',
        iconCircleBorderClass: 'border-gray-900',
        possessedBgClass: 'bg-white',
        Icon: Clock,
        iconClassName: 'text-white',
        darkIconClassName: 'text-gray-900',
        strokeWidth: 2.25,
        rowExplanation: 'Recovers uses at the start of each round.',
        mainHex: 0x111827,
        softHex: 0xffffff,
    },
    quarterRoundCharge: {
        displayName: 'quarter round',
        howToGain: 'A use comes back every quarter of a round.',
        fillClass: 'bg-gray-700',
        iconCircleBorderClass: 'border-gray-700',
        possessedBgClass: 'bg-white',
        Icon: Timer,
        iconClassName: 'text-white',
        darkIconClassName: 'text-gray-700',
        strokeWidth: 2.25,
        rowExplanation: 'Recovers uses every quarter of a round.',
        mainHex: 0x374151,
        softHex: 0xffffff,
    },
    commandCharge: {
        displayName: 'Command charge',
        howToGain: 'Gained when you issue a command.',
        fillClass: 'bg-orange-600',
        iconCircleBorderClass: 'border-orange-600',
        possessedBgClass: 'bg-orange-50',
        Icon: ShieldAlert,
        iconClassName: 'text-orange-300',
        darkIconClassName: 'text-orange-700',
        strokeWidth: 2.25,
        rowExplanation: 'Command charges — restored when the player issues a command.',
        mainHex: 0xea580c,
        softHex: 0xfff7ed,
    },
};

/** Shown on abilities that refill to max uses at round start. */
export const FULL_ROUND_REFILL_DESCRIPTION = 'All uses recover at the start of each round.';

function describeUsesRecovered(usesRecovered: number): string {
    return usesRecovered === 1 ? '{1} use' : `{${usesRecovered}} uses`;
}

/** Round recovery is described as uses per round, without naming the charge. */
export function describeRoundRecovery(rule: AbilityRecoveryRule): string {
    const uses = describeUsesRecovered(rule.usesRecovered);
    if (rule.chargesPerRecovery <= 1) return `Recovers ${uses} per round.`;
    return `Recovers ${uses} every {${rule.chargesPerRecovery}} rounds.`;
}

/** One sentence per recovery rule: how many uses come back, and how. */
export function describeAbilityRecovery(recoveries: readonly AbilityRecoveryRule[]): string {
    return recoveries
        .map((rule) => {
            if (rule.chargeType === 'roundCharge') return describeRoundRecovery(rule);
            const def = RECOVERY_CHARGE_DEFINITIONS[rule.chargeType];
            const uses = describeUsesRecovered(rule.usesRecovered);
            const charges =
                rule.chargesPerRecovery === 1
                    ? `each ${def.displayName}`
                    : `every {${rule.chargesPerRecovery}} ${def.displayName}s`;
            return `Recovers ${uses} for ${charges}. ${def.howToGain}`;
        })
        .join(' ');
}

function describeChargeCount(count: number, def: RecoveryChargeDefinition): string {
    return `{${count}} ${def.displayName}${count === 1 ? '' : 's'}`;
}

/**
 * Short "out of uses" line for a charge-based rule: the charges one use needs, and how many
 * the unit gains per round (item passives), e.g. "Requires 1 Light charge. You gain 1 per round."
 */
export function describeChargeRequirement(rule: AbilityRecoveryRule, chargesPerRound: number): string {
    const def = RECOVERY_CHARGE_DEFINITIONS[rule.chargeType];
    return `Requires ${describeChargeCount(rule.chargesPerRecovery, def)}. `
        + `You gain {${chargesPerRound}} per round.`;
}

/** Reminder card on ability tooltips explaining how the ability gets its uses back. */
export function recoveryGlossaryEntries(
    recoveries: readonly AbilityRecoveryRule[],
    refillsEachRound = false,
): { title: string; description: string }[] {
    if (refillsEachRound) return [{ title: 'Recovery', description: FULL_ROUND_REFILL_DESCRIPTION }];
    if (recoveries.length === 0) return [];
    return [{ title: 'Recovery', description: describeAbilityRecovery(recoveries) }];
}
