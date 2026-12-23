import {
    abilityHasTag,
    type AbilityRecoveryRule,
    type AbilityStatic,
    type AbilityTag,
    type RecoveryChargeType,
} from './Ability';
import { ROUND_DURATION } from '../game/gameConstants';
import type { Unit, UnitAbilityRuntimeState } from '../game/units/Unit';
import type { EventBus } from '../game/EventBus';
import { NODE_IRON_WRISTS, WEAPONS_TREE_ID } from '../../../researchTrees/trees/weaponTreeIds';
import { getAbility } from './AbilityRegistry';
import type { AbilityModifier } from '../../../researchTrees/types';
import { evaluateSwapTriggers } from './abilitySwap';
import { unitComboGrant } from './comboCancel/comboGrant';
import { abilityMatchesComboClassTag } from './comboCancel/comboClasses';
import { getUsesPoolAbilityId, sharesUses, syncSharedUses } from './sharedUses';

export type { RecoveryChargeType, AbilityRecoveryRule };

export interface AbilityUseConfig {
    maxUses: number;
    startingUses?: number;
    /** Charge rules that restore uses (energy, command, ...), separate from the recovery timer. */
    recoveries: readonly AbilityRecoveryRule[];
    /** World seconds to recover one use at base max uses, or null when uses do not come back over time. */
    recoverySeconds: number | null;
}

/** Slack for summed tick lengths, so a use lands on its own tick rather than the one after. */
const RECOVERY_EPSILON_SECONDS = 1e-6;

/**
 * World seconds for one use to come back with `maxUses` uses, or null when time never restores any.
 *
 * `AbilityStatic.recoverySeconds` wins. Otherwise a full set of uses takes one round, so extra max uses
 * (research) also shorten the wait. Abilities with charge rules recover from those charges alone, and
 * passives and `free` abilities never spend a use.
 */
export function resolveRecoverySeconds(
    ability: Pick<AbilityStatic, 'recoverySeconds' | 'recoveries' | 'passive' | 'tags'> | undefined,
    maxUses: number,
): number | null {
    if (ability?.passive || ability?.tags?.includes('free')) return null;
    const authored = ability?.recoverySeconds;
    if (authored !== undefined) return authored !== null && authored > 0 ? authored : null;
    if (ability?.recoveries?.length) return null;
    return maxUses > 0 && Number.isFinite(maxUses) ? ROUND_DURATION / maxUses : null;
}

export function getAbilityUseConfig(abilityId: string): AbilityUseConfig {
    const ability = getAbility(abilityId);
    const maxUses = ability?.getMaxUses?.() ?? ability?.maxUses ?? 1;
    return {
        maxUses,
        startingUses: ability?.startingUses,
        recoveries: ability?.recoveries ?? [],
        recoverySeconds: resolveRecoverySeconds(ability, maxUses),
    };
}

/** World seconds for `unit` to recover one use of `abilityId`, with its current max uses. Null: not over time. */
export function getUnitRecoverySeconds(unit: Unit, abilityId: string): number | null {
    const poolId = getUsesPoolAbilityId(abilityId);
    const maxUses = unit.abilityRuntime[poolId]?.maxUses;
    return maxUses === undefined
        ? getAbilityUseConfig(poolId).recoverySeconds
        : resolveRecoverySeconds(getAbility(poolId), maxUses);
}

/** Progress of the use `runtime` is recovering now. Null: at max uses, or not recovering over time. */
export function getRecoveryProgress(
    abilityId: string,
    runtime: Pick<UnitAbilityRuntimeState, 'currentUses' | 'maxUses' | 'recoveryElapsed'>,
): { fraction: number; secondsLeft: number } | null {
    if (runtime.currentUses >= runtime.maxUses) return null;
    const seconds = resolveRecoverySeconds(getAbility(getUsesPoolAbilityId(abilityId)), runtime.maxUses);
    if (seconds === null) return null;
    const elapsed = Math.min(seconds, runtime.recoveryElapsed ?? 0);
    return { fraction: elapsed / seconds, secondsLeft: seconds - elapsed };
}

/**
 * Advance every spent ability's recovery timer by `worldDt` WORLD seconds (never the unit's own local step),
 * so haste, slow and freezes on the unit leave its recovery alone. One use comes back at a time; the timer
 * carries over to the next missing use and stops at max uses. Called once per tick from `tickUnitUpkeep`.
 */
export function tickAbilityRecovery(unit: Unit, worldDt: number): void {
    if (worldDt <= 0 || !unit.isAlive()) return;
    let advanced = false;
    let restored = false;
    for (const abilityId in unit.abilityRuntime) {
        const runtime = unit.abilityRuntime[abilityId]!;
        if (runtime.currentUses >= runtime.maxUses) {
            if (runtime.recoveryElapsed) runtime.recoveryElapsed = 0;
            continue;
        }
        if (sharesUses(abilityId)) continue;
        const seconds = resolveRecoverySeconds(getAbility(abilityId), runtime.maxUses);
        if (seconds === null) continue;
        let elapsed = (runtime.recoveryElapsed ?? 0) + worldDt;
        while (elapsed >= seconds - RECOVERY_EPSILON_SECONDS && runtime.currentUses < runtime.maxUses) {
            elapsed = Math.max(0, elapsed - seconds);
            runtime.currentUses += 1;
            restored = true;
        }
        runtime.recoveryElapsed = runtime.currentUses < runtime.maxUses ? elapsed : 0;
        advanced = true;
    }
    if (restored) syncNestedCardAbilityState(unit);
    else if (advanced) syncSharedUses(unit);
}

export function ensureAbilityRuntimeState(unit: Unit, abilityId: string): void {
    if (unit.abilityRuntime[abilityId]) return;
    const config = getAbilityUseConfig(abilityId);
    const ability = getAbility(abilityId);
    unit.abilityRuntime[abilityId] = {
        maxUses: config.maxUses,
        currentUses: config.startingUses ?? config.maxUses,
        recoveryChargesByType: {},
        active: !ability?.swapConfig,   // abilities with swapConfig start hidden
        replacedAbilityId: null,
    };
}

const SWING_SWORD_ABILITY_ID = '0112';
const SWING_BAT_ABILITY_ID = '0115';
export const SWING_EXTRA_USES = 2;
const THROW_ROCK_ABILITY_ID = 'throw_rock';
const THROW_CHARGED_ROCK_ABILITY_ID = 'throw_charged_rock';
const THROW_ROCK_USES_PENALTY_WITH_CHARGED = 3;
/** Iron Wrists research (Weapons tree): +max uses for whichever weapon the unit carries (sword or mace). */
export function applyStickSwordResearchToAbilityRuntime(
    unit: Unit,
    getResearchNodes: (treeId: string) => string[],
): void {
    const nodes = getResearchNodes(WEAPONS_TREE_ID);
    if (!nodes.includes(NODE_IRON_WRISTS)) return;

    for (const abilityId of [SWING_SWORD_ABILITY_ID, SWING_BAT_ABILITY_ID]) {
        if (!unit.abilities.includes(abilityId)) continue;
        ensureAbilityRuntimeState(unit, abilityId);
        const runtime = unit.abilityRuntime[abilityId];
        if (!runtime) continue;
        runtime.maxUses += SWING_EXTRA_USES;
        runtime.currentUses += SWING_EXTRA_USES;
    }
}

/** Charged Rocks equipment: when Throw Charged Rock is available, Throw Rock has fewer max uses. */
export function applyChargedRocksEquipmentToAbilityRuntime(unit: Unit): void {
    if (!unit.abilities.includes(THROW_CHARGED_ROCK_ABILITY_ID)) return;
    if (!unit.abilities.includes(THROW_ROCK_ABILITY_ID)) return;
    ensureAbilityRuntimeState(unit, THROW_ROCK_ABILITY_ID);
    const runtime = unit.abilityRuntime[THROW_ROCK_ABILITY_ID];
    if (!runtime) return;
    runtime.maxUses = Math.max(0, runtime.maxUses - THROW_ROCK_USES_PENALTY_WITH_CHARGED);
    runtime.currentUses = Math.min(runtime.currentUses, runtime.maxUses);
}


/** Applies maxUsesFlat from ability research modifiers to an already-initialized abilityRuntime. Call after initializeAbilityRuntimeForUnit. */
export function applyAbilityResearchModifiersToRuntime(
    unit: Unit,
    abilityModifiers: Record<string, AbilityModifier>,
): void {
    for (const [abilityId, modifier] of Object.entries(abilityModifiers)) {
        if (!modifier.maxUsesFlat) continue;
        if (!unit.abilityRuntime[abilityId]) continue;
        const runtime = unit.abilityRuntime[abilityId];
        const delta = modifier.maxUsesFlat;
        runtime.maxUses = Math.max(0, runtime.maxUses + delta);
        runtime.currentUses = Math.max(0, runtime.currentUses + delta);
    }
}

/** Like abilityHasTag but also checks tags added via the unit's abilityModifiers (e.g. from research). */
export function unitAbilityHasTag(unit: Unit, abilityId: string, tag: string): boolean {
    // Derived combo class filter ("Combos into B or C"): matches on the ability's `comboClass`, never a listed tag.
    const comboClassMatch = abilityMatchesComboClassTag(getAbility(abilityId), tag);
    if (comboClassMatch !== null) return comboClassMatch;
    if (abilityHasTag(abilityId, tag as AbilityTag)) return true;
    if (unit.abilityModifiers[abilityId]?.addTags?.includes(tag)) return true;
    if (tag === 'Combo' && unitComboGrant(unit, abilityId, getAbility(abilityId)) !== null) return true;
    return false;
}

/** Abilities a slot can swap to via `abilityModes.modeAbilityIds` (they never occupy a slot themselves). */
function getModeSwapAbilityIds(abilityId: string): string[] {
    return Object.values(getAbility(abilityId)?.abilityModes?.modeAbilityIds ?? {});
}

export function initializeAbilityRuntimeForUnit(unit: Unit): void {
    for (const abilityId of unit.abilities) {
        ensureAbilityRuntimeState(unit, abilityId);
        for (const swappedId of getModeSwapAbilityIds(abilityId)) {
            ensureAbilityRuntimeState(unit, swappedId);
        }
    }
    syncNestedCardAbilityState(unit);
}

export function canUseAbilityNow(unit: Unit, ability: AbilityStatic): boolean {
    ensureAbilityRuntimeState(unit, ability.id);
    const poolId = getUsesPoolAbilityId(ability.id);
    if (poolId !== ability.id) ensureAbilityRuntimeState(unit, poolId);
    return (unit.abilityRuntime[poolId]?.currentUses ?? 0) > 0;
}

/** Returns false if the unit is missing any requiredTags or has any forbiddenTags for this ability. */
export function meetsTagRequirements(unit: Unit, ability: AbilityStatic): boolean {
    if (ability.requiredTags?.some((t) => !unit.tags.includes(t))) return false;
    if (ability.forbiddenTags?.some((t) => unit.tags.includes(t))) return false;
    return true;
}

export function consumeAbilityUse(unit: Unit, abilityId: string, eventBus?: EventBus): boolean {
    if (abilityHasTag(abilityId, 'free')) return true;
    // A shared-uses ability spends its pool owner's use (see `sharedUses.ts`); the sync mirrors it back.
    const poolId = getUsesPoolAbilityId(abilityId);
    if (poolId !== abilityId) {
        ensureAbilityRuntimeState(unit, abilityId);
        return consumeAbilityUse(unit, poolId, eventBus);
    }
    ensureAbilityRuntimeState(unit, abilityId);
    const runtime = unit.abilityRuntime[abilityId];
    if (!runtime || runtime.currentUses <= 0) return false;
    // The timer starts with the first missing use, not from leftovers of a refunded one.
    if (runtime.currentUses >= runtime.maxUses) runtime.recoveryElapsed = 0;
    runtime.currentUses -= 1;
    if (runtime.currentUses === 0) {
        evaluateSwapTriggers(unit, { type: 'abilityExhausted', abilityId }, eventBus);
    }
    syncNestedCardAbilityState(unit);
    return true;
}

/**
 * Guarantee `unit` has at least `minUses` uses of `abilityId` right now (raising the max if needed).
 * Used by mirroring code so a clone can echo an ability regardless of its own recharge state.
 */
export function grantAbilityUses(unit: Unit, abilityId: string, minUses: number = 1): void {
    ensureAbilityRuntimeState(unit, abilityId);
    const runtime = unit.abilityRuntime[abilityId];
    if (!runtime) return;
    runtime.maxUses = Math.max(runtime.maxUses, minUses);
    runtime.currentUses = Math.max(runtime.currentUses, minUses);
    syncNestedCardAbilityState(unit);
}

/** Restore one use when a cast is cancelled before natural completion (e.g. conditional-cancel switch). */
export function refundAbilityUse(unit: Unit, abilityId: string): void {
    addAbilityUses(unit, abilityId, 1);
}

/**
 * Add uses of one ability, capped at its current max. Does not raise maxUses.
 * No-op when the unit does not currently have that ability.
 */
export function restoreAbilityUses(unit: Unit, abilityId: string, amount: number): void {
    if (!unit.abilities.includes(abilityId)) return;
    addAbilityUses(unit, abilityId, amount);
}

function addAbilityUses(unit: Unit, abilityIdArg: string, amount: number): void {
    if (amount <= 0) return;
    const abilityId = getUsesPoolAbilityId(abilityIdArg);
    ensureAbilityRuntimeState(unit, abilityId);
    const runtime = unit.abilityRuntime[abilityId];
    if (!runtime) return;
    runtime.currentUses = Math.min(runtime.maxUses, runtime.currentUses + amount);
    syncNestedCardAbilityState(unit);
}

export function addRecoveryChargeToUnitAbilities(
    unit: Unit,
    chargeType: RecoveryChargeType,
    amount: number,
    generateRandomInteger: (min: number, max: number) => number,
    eventBus?: EventBus,
): string[] {
    if (amount <= 0) return [];

    const notedAbilities = getAbilityIdsEligibleForRecovery(unit)
        .map((abilityId) => ({
            abilityId,
            canAcceptRecoveryCharge: (type: RecoveryChargeType): boolean =>
                canAbilityReceiveRecoveryCharge(unit, abilityId, type),
        }))
        .filter((ability) => ability.canAcceptRecoveryCharge(chargeType));

    if (notedAbilities.length === 0) return [];
    const selectedAbilityIds: string[] = [];

    for (let count = 1; count <= amount; count++) {
        if (notedAbilities.length === 0) break;
        const idx = pickRecoveryChargeRecipientIndex(notedAbilities, generateRandomInteger);
        const selected = notedAbilities[idx];
        if (!selected) break;
        const changed = applyRecoveryChargeToAbility(unit, selected.abilityId, chargeType, 1);
        if (!changed) {
            notedAbilities.splice(idx, 1);
            continue;
        }
        selectedAbilityIds.push(selected.abilityId);

        if (!selected.canAcceptRecoveryCharge(chargeType)) {
            notedAbilities.splice(idx, 1);
        }
    }

    syncNestedCardAbilityState(unit);
    const unique = Array.from(new Set(selectedAbilityIds));
    if (unique.length > 0 && eventBus) {
        eventBus.emit('recovery_charge_granted', { unitId: unit.id, chargeType, amount: selectedAbilityIds.length });
    }
    return unique;
}

/**
 * Grant the same charge amount to every ability that can accept it (not pooled or randomly split).
 */
export function applyChargeSurgeToUnit(unit: Unit, chargeType: RecoveryChargeType, amount: number, eventBus?: EventBus): void {
    if (amount <= 0) return;
    const abilityIds = getAbilityIdsEligibleForRecovery(unit);
    let anyGranted = false;
    for (const abilityId of abilityIds) {
        if (!canAbilityReceiveRecoveryCharge(unit, abilityId, chargeType)) continue;
        const changed = applyRecoveryChargeToAbility(unit, abilityId, chargeType, amount);
        if (changed) anyGranted = true;
    }
    syncNestedCardAbilityState(unit);
    if (anyGranted && eventBus) {
        eventBus.emit('recovery_charge_granted', { unitId: unit.id, chargeType, amount });
    }
}

/**
 * Prefer abilities tagged `priority` when several can accept the same recovery charge.
 */
function pickRecoveryChargeRecipientIndex(
    notedAbilities: { abilityId: string }[],
    pickRandomInteger: (min: number, max: number) => number,
): number {
    const priorityIndices: number[] = [];
    const otherIndices: number[] = [];
    for (let i = 0; i < notedAbilities.length; i++) {
        const { abilityId } = notedAbilities[i]!;
        if (abilityHasTag(abilityId, 'priority')) priorityIndices.push(i);
        else otherIndices.push(i);
    }
    const pool = priorityIndices.length > 0 ? priorityIndices : otherIndices;
    if (pool.length === 1) return pool[0]!;
    const j = pickRandomInteger(0, pool.length - 1);
    return pool[j]!;
}

function getRelevantRulesForCharge(abilityId: string, chargeType: RecoveryChargeType): AbilityRecoveryRule[] {
    return getAbilityUseConfig(abilityId).recoveries.filter((r) => r.chargeType === chargeType);
}

function getMaxChargeBufferForType(abilityId: string, chargeType: RecoveryChargeType): number {
    const rules = getRelevantRulesForCharge(abilityId, chargeType);
    return Math.max(0, ...rules.map((rule) => Math.max(0, rule.chargesPerRecovery - 1)));
}

function applyRecoveryChargeToAbility(unit: Unit, abilityId: string, chargeType: RecoveryChargeType, amount: number): boolean {
    if (amount <= 0) return false;
    ensureAbilityRuntimeState(unit, abilityId);
    const runtime = unit.abilityRuntime[abilityId];
    if (!runtime) return false;
    const config = getAbilityUseConfig(abilityId);
    const relevantRules = config.recoveries.filter((r) => r.chargeType === chargeType);
    if (relevantRules.length === 0) return false;

    const prevUses = runtime.currentUses;
    const prevCharges = { ...runtime.recoveryChargesByType };
    const maxChargeBufferForType = getMaxChargeBufferForType(abilityId, chargeType);
    const currentForType = runtime.recoveryChargesByType[chargeType] ?? 0;
    runtime.recoveryChargesByType[chargeType] = Math.min(maxChargeBufferForType + amount, currentForType + amount);

    if (runtime.currentUses >= runtime.maxUses) {
        for (const rule of config.recoveries) {
            const type = rule.chargeType;
            const typeBuffer = getMaxChargeBufferForType(abilityId, type);
            const current = runtime.recoveryChargesByType[type] ?? 0;
            runtime.recoveryChargesByType[type] = Math.min(typeBuffer, current);
        }
        const changed =
            runtime.currentUses !== prevUses
            || JSON.stringify(runtime.recoveryChargesByType) !== JSON.stringify(prevCharges)
        ;
        if (changed) syncNestedCardAbilityState(unit);
        return changed;
    }

    if (config.recoveries.length === 1) {
        const onlyRule = config.recoveries[0];
        if (!onlyRule || onlyRule.chargesPerRecovery <= 0 || onlyRule.usesRecovered <= 0) {
            const changed = runtime.currentUses !== prevUses || JSON.stringify(runtime.recoveryChargesByType) !== JSON.stringify(prevCharges);
            if (changed) syncNestedCardAbilityState(unit);
            return changed;
        }
        const currentCharge = runtime.recoveryChargesByType[onlyRule.chargeType] ?? 0;
        const recoverSteps = Math.floor(currentCharge / onlyRule.chargesPerRecovery);
        if (recoverSteps > 0) {
            const recoveredUses = recoverSteps * onlyRule.usesRecovered;
            runtime.currentUses = Math.min(runtime.maxUses, runtime.currentUses + recoveredUses);
            const spentCharges = recoverSteps * onlyRule.chargesPerRecovery;
            runtime.recoveryChargesByType[onlyRule.chargeType] = Math.max(0, currentCharge - spentCharges);
        }
    } else {
        const validRules = config.recoveries.filter((rule) => rule.chargesPerRecovery > 0 && rule.usesRecovered > 0);
        if (validRules.length > 0) {
            const availableCycles = validRules.map((rule) => {
                const currentCharge = runtime.recoveryChargesByType[rule.chargeType] ?? 0;
                return Math.floor(currentCharge / rule.chargesPerRecovery);
            });
            const recoverCycles = Math.min(...availableCycles);
            if (recoverCycles > 0) {
                const usesRecoveredPerCycle = Math.min(...validRules.map((rule) => rule.usesRecovered));
                const totalRecovered = recoverCycles * usesRecoveredPerCycle;
                runtime.currentUses = Math.min(runtime.maxUses, runtime.currentUses + totalRecovered);
                for (const rule of validRules) {
                    const currentCharge = runtime.recoveryChargesByType[rule.chargeType] ?? 0;
                    const spent = recoverCycles * rule.chargesPerRecovery;
                    runtime.recoveryChargesByType[rule.chargeType] = Math.max(0, currentCharge - spent);
                }
            }
        }
    }

    for (const rule of config.recoveries) {
        const type = rule.chargeType;
        const typeBuffer = getMaxChargeBufferForType(abilityId, type);
        const current = runtime.recoveryChargesByType[type] ?? 0;
        if (runtime.currentUses >= runtime.maxUses) {
            runtime.recoveryChargesByType[type] = Math.min(typeBuffer, current);
        } else {
            runtime.recoveryChargesByType[type] = Math.min(typeBuffer + rule.chargesPerRecovery, current);
        }
    }
    const changed = runtime.currentUses !== prevUses || JSON.stringify(runtime.recoveryChargesByType) !== JSON.stringify(prevCharges);
    if (changed) syncNestedCardAbilityState(unit);
    return changed;
}

/** Grant a recovery charge directly to a specific ability on a unit (bypasses random distribution). */
export function grantRecoveryChargeToAbility(unit: Unit, abilityId: string, chargeType: RecoveryChargeType, amount: number): void {
    applyRecoveryChargeToAbility(unit, abilityId, chargeType, amount);
}

export function canAbilityReceiveRecoveryCharge(unit: Unit, abilityId: string, chargeType: RecoveryChargeType): boolean {
    const config = getAbilityUseConfig(abilityId);
    const rules = config.recoveries.filter((rule) => rule.chargeType === chargeType);
    if (rules.length === 0) return false;
    ensureAbilityRuntimeState(unit, abilityId);
    const runtime = unit.abilityRuntime[abilityId];
    if (!runtime) return false;
    const charge = runtime.recoveryChargesByType[chargeType] ?? 0;
    const maxChargeBuffer = Math.max(0, ...rules.map((rule) => Math.max(0, rule.chargesPerRecovery - 1)));
    if (runtime.currentUses < runtime.maxUses) return true;
    return charge < maxChargeBuffer;
}

export function grantRecoveryChargeToRandomAbility(
    unit: Unit,
    chargeType: RecoveryChargeType,
    generateRandomInteger: (min: number, max: number) => number,
    opts?: { excludeAbilityId?: string; eventBus?: EventBus },
): boolean {
    const eligible = getAbilityIdsEligibleForRecovery(unit).filter((abilityId) => {
        if (opts?.excludeAbilityId && abilityId === opts.excludeAbilityId) return false;
        return canAbilityReceiveRecoveryCharge(unit, abilityId, chargeType);
    });
    if (eligible.length === 0) return false;
    const priorityEligible = eligible.filter((abilityId) => abilityHasTag(abilityId, 'priority'));
    const pool = priorityEligible.length > 0 ? priorityEligible : eligible;
    const idx = pool.length === 1 ? 0 : generateRandomInteger(0, pool.length - 1);
    const selected = pool[idx];
    if (!selected) return false;
    const granted = applyRecoveryChargeToAbility(unit, selected, chargeType, 1);
    if (granted && opts?.eventBus) {
        opts.eventBus.emit('recovery_charge_granted', { unitId: unit.id, chargeType, amount: 1, abilityId: selected });
    }
    return granted;
}

function getAbilityIdsEligibleForRecovery(unit: Unit): string[] {
    const visibleAbilityIds = [...unit.abilities];
    const allAbilityIds = new Set<string>(visibleAbilityIds);
    const parentAbilityIds = Object.keys(unit.abilityRuntime);
    for (const abilityId of visibleAbilityIds) {
        for (const swappedId of getModeSwapAbilityIds(abilityId)) allAbilityIds.add(swappedId);
        for (const parentAbilityId of parentAbilityIds) {
            const parentAbility = getAbility(parentAbilityId);
            if (parentAbility?.keywords?.nestedCard?.fallbackAbilityId !== abilityId) continue;
            allAbilityIds.add(parentAbilityId);
        }
    }
    return [...allAbilityIds];
}

function canAbilityAppearAsNestedParent(unit: Unit, abilityId: string): boolean {
    ensureAbilityRuntimeState(unit, abilityId);
    const runtime = unit.abilityRuntime[abilityId];
    return (runtime?.currentUses ?? 0) > 0;
}

/**
 * Keep runtime nested-card slots synchronized with ability uses/charge recovery.
 * Parent abilities swap to fallback at 0 uses and swap back once parent is usable.
 * Also mirrors shared uses onto the abilities that spend another's (`sharedUses.ts`), since every
 * change to uses ends here.
 */
export function syncNestedCardAbilityState(unit: Unit): void {
    syncSharedUses(unit);
    for (let idx = 0; idx < unit.abilities.length; idx++) {
        const abilityId = unit.abilities[idx];
        if (!abilityId) continue;
        const ability = getAbility(abilityId);
        const fallbackAbilityId = ability?.keywords?.nestedCard?.fallbackAbilityId;
        if (fallbackAbilityId) {
            if (!canAbilityAppearAsNestedParent(unit, abilityId)) {
                unit.abilities[idx] = fallbackAbilityId;
                ensureAbilityRuntimeState(unit, fallbackAbilityId);
            }
            continue;
        }

        for (const parentAbilityId of Object.keys(unit.abilityRuntime)) {
            const parentAbility = getAbility(parentAbilityId);
            if (parentAbility?.keywords?.nestedCard?.fallbackAbilityId !== abilityId) continue;
            if (!canAbilityAppearAsNestedParent(unit, parentAbilityId)) continue;
            unit.abilities[idx] = parentAbilityId;
            break;
        }
    }
}
