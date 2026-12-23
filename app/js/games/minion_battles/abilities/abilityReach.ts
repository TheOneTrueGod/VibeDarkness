/**
 * An ability's reach, shown under its tooltip timeline: max range, area of effect, how many units it affects and
 * how long a use takes to recover.
 *
 * Resolved from what the ability already uses in play, with research applied:
 * - **Range**: `getRange` for the caster (a research-aware preview caster out of battle), else the first select
 *   step's hitbox `maxRange`, else `aiSettings.maxRange`. 0 (self-cast) is not shown.
 * - **Area**: the first select step whose hitbox has an `areaFor` (a ground circle's radius).
 * - **Targets**: the most any select step hits (its `numTargets`, else its hitbox's `numTargetsFor`), when it is
 *   above 1 or there is an area (a plain single-target hit shows none). `'all'` (a field) is not drawn.
 * - **Recovery**: world seconds for one use to come back, at the caster's max uses (research included). Not shown
 *   when uses do not come back over time.
 *
 * An ability whose numbers do not sit on a hitbox (a field laid by a buff, a summon) declares them with
 * `AbilityStatic.getReach`, which overrides the derived values one field at a time.
 */

import type { AbilityModifier } from '../../../researchTrees/types';
import type { Unit } from '../game/units/Unit';
import { DEFAULT_UNIT_RADIUS } from '../game/units/unit_defs/unitConstants';
import type { AbilityStatic } from './Ability';
import { getAbilityUseConfig, getUnitRecoverySeconds, resolveRecoverySeconds } from './abilityUses';
import { getAbilityModifier, getLocalPlayerUnitFromGameState } from './abilityModifierHelpers';
import { isAbilityTimingInterval, resolveAbilityTimingEntries } from './abilityTimings';
import { isSelectTargetDef } from './timingTargetDef';
import type { HitboxSpec } from '../hitboxes/HitboxSpec';

/** Shape of an area of effect. Only circles are drawn for now; add a shape here and in `AbilityReachRow`. */
export type AbilityArea = { readonly shape: 'circle'; readonly radius: number };

/** Units one cast can affect: a count, or `'all'` for everything inside its area. */
export type AbilityTargetCount = number | 'all';

export interface AbilityReach {
    /** Max distance from the caster in px. */
    range?: number;
    area?: AbilityArea;
    targets?: AbilityTargetCount;
    /** World seconds to recover one use. */
    recoverySeconds?: number;
}

/** A caster for reading `getRange` / hitbox resolvers out of battle: at the origin, with the research modifier. */
function previewCaster(abilityId: string, mod: AbilityModifier): Unit {
    return { x: 0, y: 0, radius: DEFAULT_UNIT_RADIUS, abilityModifiers: { [abilityId]: mod } } as unknown as Unit;
}

/** Every select step with a `HitboxSpec`, in order: its hitbox and its own `numTargets` override, if any. */
function selectHitboxes(
    ability: AbilityStatic,
    caster: Unit,
    gameState: unknown,
): { hitbox: HitboxSpec; numTargets?: number }[] {
    const steps: { hitbox: HitboxSpec; numTargets?: number }[] = [];
    // The caster's own timings: abilities that rebuild their steps for research (Wind Slash's target count).
    for (const entry of resolveAbilityTimingEntries(ability, caster, gameState)) {
        if (!isAbilityTimingInterval(entry) || !entry.targetDef || !isSelectTargetDef(entry.targetDef)) continue;
        const hitbox = entry.targetDef.hitbox as Partial<HitboxSpec>;
        if (typeof hitbox.maxRange === 'number') {
            steps.push({ hitbox: hitbox as HitboxSpec, numTargets: entry.targetDef.numTargets });
        }
    }
    return steps;
}

function resolveRange(ability: AbilityStatic, caster: Unit, hitbox: HitboxSpec | null): number | undefined {
    try {
        const fromGetRange = ability.getRange?.(caster)?.maxRange;
        if (typeof fromGetRange === 'number') return fromGetRange;
    } catch {
        // A getRange that needs more of a real Unit than the preview caster has: use the static sources.
    }
    return hitbox?.maxRange ?? ability.aiSettings?.maxRange;
}

function resolveReachRecovery(ability: AbilityStatic, unit: Unit | undefined, mod: AbilityModifier): number | undefined {
    const seconds = unit?.abilityRuntime?.[ability.id]
        ? getUnitRecoverySeconds(unit, ability.id)
        : resolveRecoverySeconds(ability, getAbilityUseConfig(ability.id).maxUses + (mod.maxUsesFlat ?? 0));
    return seconds ?? undefined;
}

/** The ability's reach for this caster, or for the research in `gameState` when there is no caster. */
export function getAbilityReach(ability: AbilityStatic, gameState?: unknown, caster?: Unit): AbilityReach {
    const unit = caster ?? getLocalPlayerUnitFromGameState(gameState) ?? undefined;
    const mod = getAbilityModifier(gameState, unit, ability.id);
    const reader = unit ?? previewCaster(ability.id, mod);
    const steps = selectHitboxes(ability, reader, gameState);

    // The first step that hits an area, and the most targets any step hits (a slide pick hits none; the slash after it does).
    const area = steps.map((st) => st.hitbox.areaFor?.(reader) ?? null).find((a) => a !== null) ?? undefined;
    const targets = steps.length > 0
        ? Math.max(...steps.map((st) => st.numTargets ?? st.hitbox.numTargetsFor?.(reader) ?? st.hitbox.numTargets))
        : undefined;
    const derived: AbilityReach = {
        range: resolveRange(ability, reader, steps[0]?.hitbox ?? null),
        area,
        // A lone target is only worth showing beside an area ("1 unit in this circle").
        targets: targets !== undefined && (area || targets > 1) ? targets : undefined,
        recoverySeconds: resolveReachRecovery(ability, unit, mod),
    };
    const declared = ability.getReach?.(mod) ?? {};
    const reach: AbilityReach = { ...derived, ...declared };
    if (reach.range !== undefined && !(reach.range > 0)) delete reach.range;
    if (reach.area !== undefined && !(reach.area.radius > 0)) delete reach.area;
    return reach;
}

/** True when the reach has nothing to show. */
export function abilityReachIsEmpty(reach: AbilityReach): boolean {
    return reach.range === undefined
        && reach.area === undefined
        && reach.targets === undefined
        && reach.recoverySeconds === undefined;
}

/** "160" for a distance in px (rounded). */
export function formatReachDistance(px: number): string {
    return String(Math.round(px));
}

/** "3" for a target count. `'all'` is not drawn (`AbilityReachRow`). */
export function formatReachTargets(targets: number): string {
    return String(targets);
}
