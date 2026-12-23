/**
 * Targeting system for abilities.
 *
 * Defines target types, target definitions, and helpers
 * for validating and resolving click targets.
 */

import type { Unit } from '../game/units/Unit';
import { byHitPriority, isBetterHitPick } from '../game/units/hitPriority';
import type { Camera } from '../game/Camera';
import type { ResolvedTarget } from '../game/types';
import type { AbilityStatic, IAbilityPreviewGraphics, PetAbilitySource } from './Ability';
import type { InteractiveTargetDef, SelectTargetDef } from './timingTargetDef';
import { lungeStepDistance } from './stepLunge';
import { clampLungeToTerrain } from './lungeTerrain';
import { matchesTargetPlayers, selectTargetPool, type TargetPoolEngine } from './targetPool';
import { isInteractiveTargetDef, isSelectTargetDef } from './timingTargetDef';
import { isAbilityTimingInterval } from './abilityTimings';
import { areEnemies, areAllies } from '../game/teams';
import { getCommandablePetsOfUnit } from '../game/units/petHelpers';
import { isUnitBusy } from '../game/units/castPriority';
import { isUnitHeldByCastOf } from '../game/units/castHold';
import { asCastPriorityEngine } from './abilitySourceUnits';

/** The types of targets an ability can require. */
export type TargetType = 'player' | 'unit' | 'pixel';

/** Describes one required target for an ability. */
export interface TargetDef {
    type?: TargetType; // defaults to 'pixel'
    label: string;
}

/** Result of resolving a click on the canvas. */
export interface ClickResult {
    /** The unit clicked on, if any. */
    unit: Unit | null;
    /** The world-space position of the click. */
    worldPosition: { x: number; y: number };
}

/**
 * Resolve a screen-space click to a world-space position and
 * optionally the unit at that position.
 */
export function resolveClick(
    screenX: number,
    screenY: number,
    camera: Camera,
    units: Unit[],
): ClickResult {
    const worldPos = camera.screenToWorld(screenX, screenY);
    let closestUnit: Unit | null = null;
    let closestDist = Infinity;

    for (const unit of units) {
        if (!unit.isAlive()) continue;
        const dx = unit.x - worldPos.x;
        const dy = unit.y - worldPos.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist <= unit.radius && isBetterHitPick(unit, dist, closestUnit, closestDist)) {
            closestDist = dist;
            closestUnit = unit;
        }
    }

    return { unit: closestUnit, worldPosition: worldPos };
}

/**
 * Find the unit at the given world position (closest if multiple overlap).
 */
export function getUnitAtPosition(worldPos: { x: number; y: number }, units: Unit[]): Unit | null {
    let closestUnit: Unit | null = null;
    let closestDist = Infinity;

    for (const unit of units) {
        if (!unit.isAlive()) continue;
        const dx = unit.x - worldPos.x;
        const dy = unit.y - worldPos.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist <= unit.radius && isBetterHitPick(unit, dist, closestUnit, closestDist)) {
            closestDist = dist;
            closestUnit = unit;
        }
    }

    return closestUnit;
}

/**
 * Collect all `SelectTargetDef` entries from an ability's timing intervals, in declaration order.
 *
 * For new-style abilities that declare per-timing `targetDef: { kind: 'select', ... }`, this gives
 * the ordered click sequence to drive target collection in the UI (replacing `getAbilityTargets`).
 * Returns an empty array for legacy abilities that do not use per-timing target defs.
 *
 * Pass `caster` and `engine` so that research-dependent `getAbilityTimings` overrides (e.g.
 * More Rock dual-throw) return the correct interval set for the current player.
 */
export function getSelectTargetDefsFromTimings(
    ability: AbilityStatic,
    caster?: Unit,
    engine?: unknown,
): SelectTargetDef[] {
    // Use raw timing entries (before normalisation/coop-tail-split) so that
    // targetDef fields are never accidentally stripped by applyCoopTailSplit.
    const entries = ability.getAbilityTimings
        ? ability.getAbilityTimings(caster, engine)
        : ability.abilityTimings;
    const result: SelectTargetDef[] = [];
    for (const entry of entries) {
        if (isAbilityTimingInterval(entry) && entry.targetDef && isSelectTargetDef(entry.targetDef)) {
            result.push(entry.targetDef);
        }
    }
    return result;
}

/**
 * Collect interactive timing target defs (`select` + `confirmRadius`) in declaration order.
 * Used by ITS pause / label collection; select-only helpers stay on {@link getSelectTargetDefsFromTimings}.
 */
export function getInteractiveTargetDefsFromTimings(
    ability: AbilityStatic,
    caster?: Unit,
    engine?: unknown,
): InteractiveTargetDef[] {
    const entries = ability.getAbilityTimings
        ? ability.getAbilityTimings(caster, engine)
        : ability.abilityTimings;
    const result: InteractiveTargetDef[] = [];
    for (const entry of entries) {
        if (isAbilityTimingInterval(entry) && entry.targetDef && isInteractiveTargetDef(entry.targetDef)) {
            result.push(entry.targetDef);
        }
    }
    return result;
}

/** Draw red highlight rings around units that will be hit by the current targeting preview. */
export function renderMeleeTrackingHighlights(gr: IAbilityPreviewGraphics, hitUnits: Unit[]): void {
    for (const unit of hitUnits) {
        gr.circle(unit.x, unit.y, unit.radius + 4);
        gr.stroke({ color: 0xff2222, width: 2.5, alpha: 0.4 });
        gr.markUnitHighlighted?.(unit.id);
    }
}

/** The unit-kind rules of a select step (pass the `SelectTargetDef` itself). */
export type SelectCandidateRules = Pick<
    SelectTargetDef,
    'excludeUnitTags' | 'requireCharacterIds' | 'targetPlayers'
>;

/**
 * Filter a candidate unit list by a `SelectTargetDef.filter` value and exclude the caster.
 * `rules` adds the step's unit-kind rules (`excludeUnitTags`, `requireCharacterIds`, `targetPlayers`).
 * Living or corpse is decided by the pool (`selectTargetPool`).
 *
 * Call this after `HitboxSpec.renderTargetingPreview` (which does NOT self-exclude) and
 * after `HitboxSpec.resolveTargets` (which self-excludes but does NOT team-filter).
 * Safe to call on already-self-excluded lists — the caster check is a no-op in that case.
 *
 * Pass `includeSelf: true` (from `SelectTargetDef.includeSelf`) for self-castable `filter:
 * 'ally'`/`'any'` steps — the caster still only appears here if the paired hitbox already
 * put them in `units` (see `UnitRangeHitboxSpec`'s `includeCaster`).
 */
export function filterSelectTargetCandidates(
    units: Unit[],
    caster: Pick<Unit, 'id' | 'teamId'>,
    filter: SelectTargetDef['filter'],
    includeSelf = false,
    rules?: SelectCandidateRules,
): Unit[] {
    const excludeUnitTags = rules?.excludeUnitTags;
    const requireCharacterIds = rules?.requireCharacterIds;
    return units.filter(u => {
        if (u.id === caster.id && !includeSelf) return false;
        if (excludeUnitTags?.some((tag) => u.tags.includes(tag))) return false;
        if (requireCharacterIds && !requireCharacterIds.includes(u.characterId)) return false;
        if (!matchesTargetPlayers(u, rules?.targetPlayers)) return false;
        if (filter === 'enemy') return areEnemies(caster.teamId, u.teamId);
        if (filter === 'ally')  return areAllies(caster.teamId, u.teamId);
        return true; // 'any'
    });
}

/**
 * Post-lunge virtual caster + aim point used by melee targeting preview and lock-on resolution.
 * Returns null when no lunge is needed (already in range / aim on caster).
 */
export function computeLungeAimState(
    caster: { x: number; y: number },
    mouseWorld: { x: number; y: number },
    hitboxMax: number,
    lungeMax: number,
    /** Engine whose terrain stops the lunge at walls; omit for an unclamped lunge. */
    terrainEngine?: unknown,
): { virtualX: number; virtualY: number; adjustedMouse: { x: number; y: number } } | null {
    const dx = mouseWorld.x - caster.x;
    const dy = mouseWorld.y - caster.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 0.5) return null;

    const dirX = dx / dist;
    const dirY = dy / dist;
    const actualLunge = terrainEngine
        ? clampLungeToTerrain(caster, terrainEngine, dirX, dirY, lungeStepDistance(dist, hitboxMax, lungeMax))
        : lungeStepDistance(dist, hitboxMax, lungeMax);
    if (actualLunge <= 0) return null;
    const virtualX = caster.x + dirX * actualLunge;
    const virtualY = caster.y + dirY * actualLunge;
    return {
        virtualX,
        virtualY,
        adjustedMouse: {
            x: virtualX + dirX * Math.min(hitboxMax, dist - actualLunge),
            y: virtualY + dirY * Math.min(hitboxMax, dist - actualLunge),
        },
    };
}

export type SelectLockOnEngine = TargetPoolEngine;

/** Lock-on order, shared by the click and the preview: nearest the aim first, Invincible units last. */
export function byDistanceToAim(aim: { x: number; y: number }): (a: Unit, b: Unit) => number {
    return byHitPriority((a, b) =>
        (a.x - aim.x) ** 2 + (a.y - aim.y) ** 2 - ((b.x - aim.x) ** 2 + (b.y - aim.y) ** 2));
}

/**
 * Resolve lock-on candidates for a SelectTargetDef click — **same geometry as the targeting
 * preview highlights** (including windup-lunge virtual caster / adjusted aim).
 *
 * Callers that resolve from the pre-lunge caster position will lock different units than the
 * player saw highlighted during sequential targeting playahead.
 */
/** Aim for a confirmation select is the caster. Every other select keeps the pointer. */
export function selectConfirmAim(
    caster: { x: number; y: number },
    selectDef: SelectTargetDef,
    aim: { x: number; y: number },
): { x: number; y: number } {
    if (!selectDef.confirmAtCaster) return aim;
    return { x: caster.x, y: caster.y };
}

export function resolveSelectTargetLockOnCandidates(
    ability: AbilityStatic,
    caster: Unit,
    selectDef: SelectTargetDef,
    aimPoint: { x: number; y: number },
    engine: SelectLockOnEngine,
): Unit[] {
    aimPoint = selectConfirmAim(caster, selectDef, aimPoint);
    let originX = caster.x;
    let originY = caster.y;
    let effectiveAim = aimPoint;

    const lungeDistance = getSelectStepLungeDistance(ability, caster, selectDef, engine);
    if (lungeDistance != null) {
        const lungeMax = caster.getLungeDistance(engine, lungeDistance);
        const state = computeLungeAimState(caster, aimPoint, selectDef.hitbox.maxRange, lungeMax, engine);
        if (state) {
            originX = state.virtualX;
            originY = state.virtualY;
            effectiveAim = state.adjustedMouse;
        }
    }

    // Shadow caster x/y so hitbox geometry matches the post-lunge preview without mutating live state.
    const originCaster = Object.create(caster) as Unit;
    originCaster.x = originX;
    originCaster.y = originY;

    // The pool is narrowed before the hitbox picks its nearest unit, as the preview does, so a pet standing by the
    // nest cannot steal a Word: Command click.
    const raw = selectDef.hitbox.resolveTargets(originCaster, effectiveAim, selectTargetPool(engine, selectDef));
    const candidates = filterSelectTargetCandidates(
        raw, caster, selectDef.filter, selectDef.includeSelf, selectDef,
    );
    candidates.sort(byDistanceToAim(effectiveAim));
    const maxCandidates = selectDef.numTargets ?? selectDef.hitbox.numTargets;
    return candidates.slice(0, maxCandidates);
}

/**
 * Resolve companion hitbox lock-on candidates for the same click as the primary select.
 * Uses the same lunge-adjusted origin/aim as {@link resolveSelectTargetLockOnCandidates}.
 * Dedupes units already taken by `primaryCandidates` so they are not committed twice.
 */
export function resolveSelectTargetCompanionLockOns(
    ability: AbilityStatic,
    caster: Unit,
    selectDef: SelectTargetDef,
    aimPoint: { x: number; y: number },
    engine: SelectLockOnEngine,
    primaryCandidates: readonly Unit[] = [],
): Unit[] {
    const companions = selectDef.companionHitboxes;
    if (!companions?.length) return [];

    let originX = caster.x;
    let originY = caster.y;
    let effectiveAim = aimPoint;

    const lungeDistance = getSelectStepLungeDistance(ability, caster, selectDef, engine);
    if (lungeDistance != null) {
        const lungeMax = caster.getLungeDistance(engine, lungeDistance);
        const state = computeLungeAimState(caster, aimPoint, selectDef.hitbox.maxRange, lungeMax, engine);
        if (state) {
            originX = state.virtualX;
            originY = state.virtualY;
            effectiveAim = state.adjustedMouse;
        }
    }

    const originCaster = Object.create(caster) as Unit;
    originCaster.x = originX;
    originCaster.y = originY;

    const pool = selectTargetPool(engine, selectDef);
    const taken = new Set(primaryCandidates.map((u) => u.id));
    const result: Unit[] = [];
    for (const companion of companions) {
        const raw = companion.hitbox.resolveTargets(originCaster, effectiveAim, pool);
        const filter = companion.filter ?? selectDef.filter;
        const filtered = filterSelectTargetCandidates(raw, caster, filter, selectDef.includeSelf, selectDef)
            .filter((u) => !taken.has(u.id));
        filtered.sort(byDistanceToAim(effectiveAim));
        const max = companion.numTargets ?? companion.hitbox.numTargets;
        for (const u of filtered.slice(0, max)) {
            taken.add(u.id);
            result.push(u);
        }
    }
    return result;
}

/**
 * Base lunge distance (px, before `Unit.getLungeDistance` modifiers) that moves the caster before
 * this select step strikes, or null. A step's own lunge (`SelectTargetDef.lunge`) wins; otherwise
 * the ability's windup lunge (`AbilityStatic.lunge`) applies to its first select step only (it
 * happens during the windup). Lock-on and previews resolve the step from the post-lunge position.
 */
export function getSelectStepLungeDistance(
    ability: AbilityStatic,
    caster: Unit,
    selectDef: SelectTargetDef,
    engine: unknown,
): number | null {
    if (selectDef.lunge) return selectDef.lunge.distance;
    if (ability.lunge == null) return null;
    const isFirstStep = getSelectTargetDefsFromTimings(ability, caster, engine)[0]?.label === selectDef.label;
    return isFirstStep ? ability.lunge.distance : null;
}

/**
 * Find the trailing aim pixel appended by `buildMeleeSelectOrderTargets`.
 * Convention: last `pixel` entry in the array (always appended after lock-on units).
 * Returns `null` when no pixel entry is present.
 */
export function findMeleeAimPixelInTargets(targets: ResolvedTarget[]): { x: number; y: number } | null {
    for (let i = targets.length - 1; i >= 0; i--) {
        const t = targets[i];
        if (t?.type === 'pixel' && t.position != null) {
            return t.position;
        }
    }
    return null;
}

/**
 * Build the `order.targets` array for a melee / AoE SelectTargetDef click.
 *
 * Convention (mirrors AbilityTargetingTool upfront path):
 * - Primary candidates: `[primary, ...additionalLockOns(1..numTargets-1), ...companions, aimPixel]`
 * - No primary candidates: `[labelResolved]` only (companions are not committed on a primary miss)
 *
 * Companion IDs (from `SelectTargetDef.companionHitboxes`) append after primary lock-ons and
 * before the trailing aim pixel. Split with `splitSelectOrderTargets` in `priorityFillHits.ts`.
 *
 * @param labelResolved  Primary resolved target (unit or pixel) stored in `targetsByLabel`.
 * @param lockOnCandidates All sorted lock-on candidates (closest-first), up to hitbox numTargets.
 * @param clickWorldPosition Raw click world position — appended as trailing aim pixel when candidates exist.
 * @param numTargets Max lock-on slots from the SelectTargetDef / hitbox.
 * @param companionCandidates Optional companion lock-ons (already capped per companion def).
 */
export function buildMeleeSelectOrderTargets(
    labelResolved: ResolvedTarget,
    lockOnCandidates: Array<{ unitId: string }>,
    clickWorldPosition: { x: number; y: number },
    numTargets: number,
    companionCandidates: Array<{ unitId: string }> = [],
): ResolvedTarget[] {
    if (lockOnCandidates.length === 0) {
        return [labelResolved];
    }
    // Lock-on geometry can include units slightly beyond getAbilityMaxRange center distance
    // (thick-line tolerance). clampSelectTarget may downgrade labelResolved to a range pixel —
    // always prefer the highlighted lock-on unit as primary so MeleeAttack.onSetup records it.
    const additionalLockOns: ResolvedTarget[] = lockOnCandidates
        .slice(1, numTargets)
        .map((c) => ({ type: 'unit' as const, unitId: c.unitId, lockRole: 'primary' as const }));
    const companionLockOns: ResolvedTarget[] = companionCandidates.map((c) => ({
        type: 'unit' as const,
        unitId: c.unitId,
        lockRole: 'companion' as const,
    }));
    // The primary also records this step's aim and lock-ons (see ResolvedTarget.stepAim), so a later
    // step's order.targets cannot overwrite them for multi-select abilities.
    const primary: ResolvedTarget = {
        type: 'unit',
        unitId: lockOnCandidates[0]!.unitId,
        lockRole: 'primary',
        stepAim: { x: clickWorldPosition.x, y: clickWorldPosition.y },
        ...(additionalLockOns.length > 0 ? { stepLockOnUnitIds: additionalLockOns.map((t) => t.unitId!) } : {}),
        ...(companionLockOns.length > 0 ? { stepCompanionLockOnUnitIds: companionLockOns.map((t) => t.unitId!) } : {}),
    };
    const aimPixel: ResolvedTarget = { type: 'pixel', position: clickWorldPosition };
    return [primary, ...additionalLockOns, ...companionLockOns, aimPixel];
}

/**
 * Where a select step was aimed: its recorded click (`stepAim`), its ground pick, else the trailing aim
 * pixel in `allTargets`, else the locked unit's live position. Use this rather than `resolveTargetToPoint`
 * when the step's shape should face the clicked point and not swing toward its first lock-on (Collapse).
 */
export function resolveSelectStepAim(
    target: ResolvedTarget,
    allTargets: readonly ResolvedTarget[],
    engine: TargetPointEngine,
): { x: number; y: number } | null {
    if (target.stepAim) return target.stepAim;
    if (target.type === 'pixel' && target.position) return target.position;
    return findMeleeAimPixelInTargets(allTargets as ResolvedTarget[]) ?? resolveTargetToPoint(target, engine);
}

/**
 * Where to draw a committed select step's hitbox (queued-order and plan previews): at the click for an
 * `aimAtClick` step (it releases there, see `resolveSelectStepAim`), otherwise on its target's live position.
 */
export function resolveCommittedSelectAim(
    selectDef: Pick<SelectTargetDef, 'aimAtClick'>,
    target: ResolvedTarget,
    allTargets: readonly ResolvedTarget[],
    engine: TargetPointEngine,
): { x: number; y: number } | null {
    return selectDef.aimAtClick
        ? resolveSelectStepAim(target, allTargets, engine)
        : resolveTargetToPoint(target, engine);
}

/** The units a select step locked onto, in commit order: its primary, then its other lock-ons (`stepLockOnUnitIds`). */
export function selectStepLockOnUnitIds(target: ResolvedTarget): string[] {
    if (target.type !== 'unit' || target.unitId == null) return [];
    return [target.unitId, ...(target.stepLockOnUnitIds ?? [])];
}

/** What turning a committed target into a point needs: units, and corpses for steps that pick them (`targetLife`). */
export interface TargetPointEngine {
    getUnit(id: string): { x: number; y: number } | undefined | null;
    getCorpse?(id: string): { x: number; y: number } | undefined | null;
}

/** Convert a committed `ResolvedTarget` to a world-space point, or null if unresolvable. */
export function resolveTargetToPoint(
    target: ResolvedTarget,
    engine: TargetPointEngine,
): { x: number; y: number } | null {
    if (target.type === 'unit' && target.unitId) {
        const u = engine.getUnit(target.unitId) ?? engine.getCorpse?.(target.unitId);
        return u ? { x: u.x, y: u.y } : null;
    }
    if (target.type === 'pixel' && target.position) {
        return target.position;
    }
    return null;
}

/** Max cast range from `getRange` or `aiSettings.maxRange`. Returns null when uncapped. */
export function getAbilityMaxRange(ability: AbilityStatic, caster: Unit): number | null {
    const range = ability.getRange?.(caster);
    if (range != null) return range.maxRange;
    const aiMax = ability.aiSettings?.maxRange;
    if (aiMax != null && aiMax > 0) return aiMax;
    return null;
}

/**
 * Clamp a resolved target to the ability's max range from the caster.
 * Pixel picks beyond range become a pixel at the range boundary; unit picks beyond
 * range become a pixel aimed at that unit's direction at max range.
 */
export function clampResolvedTargetToAbilityRange(
    ability: AbilityStatic,
    caster: Unit,
    target: ResolvedTarget,
    engine: TargetPointEngine,
): ResolvedTarget {
    const maxRange = getAbilityMaxRange(ability, caster);
    if (maxRange == null || maxRange <= 0) return target;

    const point = resolveTargetToPoint(target, engine);
    if (!point) return target;

    const dx = point.x - caster.x;
    const dy = point.y - caster.y;
    const distSq = dx * dx + dy * dy;
    if (distSq <= maxRange * maxRange) return target;

    const dist = Math.sqrt(distSq);
    const scale = maxRange / dist;
    return { type: 'pixel', position: { x: caster.x + dx * scale, y: caster.y + dy * scale } };
}

/** Clamp a world point to `[minDistance, maxDistance]` from an origin along the click bearing. */
export function clampPointToDistanceBand(
    originX: number,
    originY: number,
    clickX: number,
    clickY: number,
    minDistance: number,
    maxDistance: number,
): { x: number; y: number } {
    const dx = clickX - originX;
    const dy = clickY - originY;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-6) {
        return { x: originX + maxDistance, y: originY };
    }
    const clampedDist = Math.min(maxDistance, Math.max(minDistance, dist));
    return {
        x: originX + (dx / dist) * clampedDist,
        y: originY + (dy / dist) * clampedDist,
    };
}

/**
 * Resolve the anchor unit for an anchored `SelectTargetDef` from collected targets.
 * Returns null when the anchor label is missing or not yet resolved to a unit.
 */
export function resolveAnchorUnit(
    _selectDefs: readonly SelectTargetDef[],
    collectedTargetsByLabel: Record<string, ResolvedTarget>,
    anchorLabel: string,
    engine: { getUnit(id: string): Unit | undefined | null },
): Unit | null {
    const anchorTarget = collectedTargetsByLabel[anchorLabel];
    if (!anchorTarget || anchorTarget.type !== 'unit' || !anchorTarget.unitId) return null;
    return engine.getUnit(anchorTarget.unitId) ?? null;
}

/**
 * Resolve anchor position from ordered collected targets (preview / non-label maps).
 */
export function resolveAnchorPointFromCollected(
    selectDefs: readonly SelectTargetDef[],
    collectedTargets: ResolvedTarget[],
    anchorLabel: string,
    engine: TargetPointEngine,
): { x: number; y: number } | null {
    const anchorIdx = selectDefs.findIndex((d) => d.label === anchorLabel);
    if (anchorIdx < 0 || anchorIdx >= collectedTargets.length) return null;
    return resolveTargetToPoint(collectedTargets[anchorIdx]!, engine);
}

/** True when this select step clamps its pixel pick around an anchor (an earlier pick or the caster's pet). */
export function hasSelectAnchor(selectDef: SelectTargetDef): boolean {
    return (selectDef.anchorLabel != null || selectDef.anchorUnit != null)
        && selectDef.maxRangeFromAnchor != null
        && selectDef.maxRangeFromAnchor > 0;
}

/** Options for {@link resolveCasterPetAnchor}. */
export interface CasterPetAnchorOptions {
    /**
     * Only a **free** pet (not `isUnitBusy`, see `game/units/castPriority.ts`). A pet one of the caster's own
     * casts already holds (e.g. the spirit its Spirit Storm moved) is the caster's, so it is returned first.
     * Needs `engine.gameTime` for the busy check; without it every living pet counts.
     */
    requireFree?: boolean;
    /** Only a pet that owns this ability id (see `PetAbilitySource.requiresAbilityId`). */
    requiresAbilityId?: string;
}

/**
 * The anchor filters an ability's `abilitySource` asks for (`requiresAbilityId`), so an `anchorUnit: 'casterPet'`
 * clamp centres on the same kind of pet the cast will command.
 */
export function petAnchorOptionsOf(ability: { abilitySource?: PetAbilitySource } | undefined): CasterPetAnchorOptions {
    const required = ability?.abilitySource?.requiresAbilityId;
    return required ? { requiresAbilityId: required } : {};
}

/**
 * The caster's nearest living pet (to the caster), for `anchorUnit: 'casterPet'` and pet-moving cast
 * behaviours. Needs `engine.units`. With `requireFree`, see {@link CasterPetAnchorOptions}. Lingering pets
 * (`game/units/ephemeralExpiry.ts`) are left out when `engine.gameTime` is known.
 */
export function resolveCasterPetAnchor(caster: Unit, engine: unknown, opts?: CasterPetAnchorOptions): Unit | null {
    const units = (engine as { units?: readonly Unit[] }).units ?? [];
    let pets = getCommandablePetsOfUnit(caster, units, asCastPriorityEngine(engine)?.gameTime);
    const required = opts?.requiresAbilityId;
    if (required) pets = pets.filter((p) => p.abilities.includes(required));
    if (opts?.requireFree) {
        const ours = pets.find((p) => isUnitHeldByCastOf(p, caster));
        if (ours) return ours;
        const ctx = asCastPriorityEngine(engine);
        if (ctx) pets = pets.filter((p) => !isUnitBusy(p, units, ctx));
    }
    let best: Unit | null = null;
    let bestD = Infinity;
    for (const pet of pets) {
        const d = (pet.x - caster.x) ** 2 + (pet.y - caster.y) ** 2;
        if (d < bestD) {
            bestD = d;
            best = pet;
        }
    }
    return best;
}

/**
 * The point an anchored select step clamps around: the caster's pet (`anchorUnit`) or the earlier pick
 * named by `anchorLabel`. Null when it cannot be resolved yet. `petAnchor` narrows the caster's pet
 * (pass {@link petAnchorOptionsOf} the ability).
 */
export function resolveSelectAnchorPoint(
    selectDefs: readonly SelectTargetDef[],
    selectDef: SelectTargetDef,
    caster: Unit,
    collectedTargetsByLabel: Record<string, ResolvedTarget>,
    collectedTargetsOrdered: ResolvedTarget[],
    engine: TargetPointEngine,
    petAnchor: CasterPetAnchorOptions = {},
): { x: number; y: number } | null {
    if (selectDef.anchorUnit === 'casterPet') {
        // The pet the cast would use (the nearest free one), else the nearest, so the clamp still has a centre.
        const pet = resolveCasterPetAnchor(caster, engine, { ...petAnchor, requireFree: true })
            ?? resolveCasterPetAnchor(caster, engine, petAnchor);
        return pet ? { x: pet.x, y: pet.y } : null;
    }
    if (selectDef.anchorLabel == null) return null;
    const labeledAnchor = collectedTargetsByLabel[selectDef.anchorLabel];
    return (labeledAnchor ? resolveTargetToPoint(labeledAnchor, engine) : null)
        ?? resolveAnchorPointFromCollected(selectDefs, collectedTargetsOrdered, selectDef.anchorLabel, engine);
}

/**
 * Clamp a select-target resolution — anchor-relative pixel picks or caster-range fallback.
 */
export function clampSelectTarget(
    ability: AbilityStatic,
    caster: Unit,
    selectDef: SelectTargetDef,
    collectedTargetsByLabel: Record<string, ResolvedTarget>,
    collectedTargetsOrdered: ResolvedTarget[],
    target: ResolvedTarget,
    engine: { getUnit(id: string): Unit | undefined | null },
    minDistanceFromAnchor = 0,
): ResolvedTarget {
    if (hasSelectAnchor(selectDef)) {
        const selectDefs = getSelectTargetDefsFromTimings(ability, caster, engine);
        const anchorPoint = resolveSelectAnchorPoint(
            selectDefs,
            selectDef,
            caster,
            collectedTargetsByLabel,
            collectedTargetsOrdered,
            engine,
            petAnchorOptionsOf(ability),
        );
        if (!anchorPoint) return target;

        const point = resolveTargetToPoint(target, engine) ?? anchorPoint;
        const minDist = selectDef.minRangeFromAnchor ?? minDistanceFromAnchor;
        const clamped = clampPointToDistanceBand(
            anchorPoint.x,
            anchorPoint.y,
            point.x,
            point.y,
            minDist,
            selectDef.maxRangeFromAnchor!,
        );
        return { type: 'pixel', position: clamped };
    }

    if (selectDef.clampPixelToRange === false) return target;
    return clampResolvedTargetToAbilityRange(ability, caster, target, engine);
}

/**
 * Reference direction for a `turnLimit` select step: the unit vector from the caster to the target
 * committed for `turnLimit.fromLabel`. Null when the step has no turn limit or that pick is missing.
 */
export function resolveTurnLimitReference(
    caster: { x: number; y: number },
    selectDef: SelectTargetDef,
    collectedTargets: Record<string, ResolvedTarget>,
    engine: TargetPointEngine,
): { angle: number; maxRad: number } | null {
    const limit = selectDef.turnLimit;
    if (!limit) return null;
    const prior = collectedTargets[limit.fromLabel];
    const point = prior ? resolveTargetToPoint(prior, engine) : null;
    if (!point) return null;
    const dx = point.x - caster.x;
    const dy = point.y - caster.y;
    if (Math.hypot(dx, dy) < 1e-6) return null;
    return { angle: Math.atan2(dy, dx), maxRad: (Math.max(0, limit.maxDegrees) * Math.PI) / 180 };
}

/**
 * Apply a select step's aim constraints to a raw aim point. Today that is `turnLimit`: the
 * direction from the caster is clamped to the allowed arc (distance is kept). Returns `aim`
 * unchanged when the step has no constraint.
 */
export function constrainSelectAim(
    caster: { x: number; y: number },
    selectDef: SelectTargetDef,
    aim: { x: number; y: number },
    collectedTargets: Record<string, ResolvedTarget>,
    engine: TargetPointEngine,
): { x: number; y: number } {
    const ref = resolveTurnLimitReference(caster, selectDef, collectedTargets, engine);
    if (!ref) return aim;
    const dx = aim.x - caster.x;
    const dy = aim.y - caster.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-6) {
        return { x: caster.x + Math.cos(ref.angle), y: caster.y + Math.sin(ref.angle) };
    }
    let delta = Math.atan2(dy, dx) - ref.angle;
    delta = Math.atan2(Math.sin(delta), Math.cos(delta));
    if (Math.abs(delta) <= ref.maxRad) return aim;
    const angle = ref.angle + Math.sign(delta) * ref.maxRad;
    return { x: caster.x + Math.cos(angle) * dist, y: caster.y + Math.sin(angle) * dist };
}

/** A select pick as a click would commit it, before `validatePick` runs. */
export interface SelectPickResolution {
    /** The primary pick: the highlighted lock-on unit, or the clamped ground point. */
    resolved: ResolvedTarget;
    lockOnCandidates: Unit[];
    companionUnits: Unit[];
    /** The click point after aim constraints (`constrainSelectAim`); use it as the order's aim pixel. */
    clickWorldPos: { x: number; y: number };
}

/**
 * What a click at `aimPoint` would commit for a select step: lock-on candidates first, then a
 * ground fallback when `allowMiss` permits, then range clamping. Returns null when the click cannot
 * resolve. Pure and shared by the click handler and the preview, so both see the same pick.
 * Does not run `validatePick`; callers decide what a rejected pick means.
 *
 * `clickWorldPos` is the raw click point used for a ground pick. Pass the cursor point for previews.
 */
export function resolveSelectPickForAim(
    ability: AbilityStatic,
    caster: Unit,
    selectDef: SelectTargetDef,
    aimPoint: { x: number; y: number },
    clickWorldPos: { x: number; y: number },
    collectedTargets: Record<string, ResolvedTarget>,
    engine: SelectLockOnEngine & { getUnit(id: string): Unit | undefined | null },
): SelectPickResolution | null {
    aimPoint = selectConfirmAim(caster, selectDef, aimPoint);
    clickWorldPos = selectConfirmAim(caster, selectDef, clickWorldPos);
    aimPoint = constrainSelectAim(caster, selectDef, aimPoint, collectedTargets, engine);
    clickWorldPos = constrainSelectAim(caster, selectDef, clickWorldPos, collectedTargets, engine);
    const candidates = resolveSelectTargetLockOnCandidates(ability, caster, selectDef, aimPoint, engine);
    const companionUnits = resolveSelectTargetCompanionLockOns(
        ability,
        caster,
        selectDef,
        aimPoint,
        engine,
        candidates,
    );
    let resolved: ResolvedTarget | null = null;
    if (candidates.length > 0) {
        resolved = { type: 'unit', unitId: candidates[0]!.id };
    } else if (selectDef.allowMiss !== false) {
        resolved = { type: 'pixel', position: clickWorldPos };
    }
    if (!resolved) {
        return null;
    }
    const selectDefs = getSelectTargetDefsFromTimings(ability, caster, engine);
    const collectedOrdered = selectDefs
        .map((d) => collectedTargets[d.label])
        .filter((t): t is ResolvedTarget => t != null);
    resolved = clampSelectTarget(
        ability,
        caster,
        selectDef,
        collectedTargets,
        collectedOrdered,
        resolved,
        engine,
    );
    return { resolved, lockOnCandidates: candidates, companionUnits, clickWorldPos };
}

/**
 * Build AI order targets for abilities with per-timing `SelectTargetDef` entries.
 *
 * `valid` is false when any built pick fails that step's `validatePick`. Such a plan must not be
 * queued: the ability is unusable against this target. `engine.terrainManager` is passed through to
 * `validatePick` (AI engines provide it).
 */
export function buildAiSelectTargets(
    caster: Unit,
    ability: AbilityStatic,
    enemyUnit: Unit,
    engine: { getUnit(id: string): Unit | undefined | null; terrainManager?: unknown },
): { targets: ResolvedTarget[]; targetsByLabel: Record<string, ResolvedTarget>; valid: boolean } {
    const selectDefs = getSelectTargetDefsFromTimings(ability, caster, engine);
    const targets: ResolvedTarget[] = [];
    const targetsByLabel: Record<string, ResolvedTarget> = {};

    for (const selectDef of selectDefs) {
        if (selectDef.aiHint?.kind === 'pixelFromAnchor' && selectDef.anchorLabel) {
            const anchorUnit =
                resolveAnchorUnit(selectDefs, targetsByLabel, selectDef.anchorLabel, engine)
                ?? enemyUnit;
            const maxDist = selectDef.maxRangeFromAnchor ?? 0;
            let dirX = anchorUnit.x - caster.x;
            let dirY = anchorUnit.y - caster.y;
            const casterDist = Math.hypot(dirX, dirY);
            if (casterDist < 1e-6) {
                dirX = maxDist;
                dirY = 0;
            } else {
                dirX /= casterDist;
                dirY /= casterDist;
            }
            const distance = selectDef.aiHint.distance === 'maxFromAnchor' ? maxDist : maxDist;
            const pixel: ResolvedTarget = {
                type: 'pixel',
                position: {
                    x: anchorUnit.x + dirX * distance,
                    y: anchorUnit.y + dirY * distance,
                },
            };
            targets.push(pixel);
            targetsByLabel[selectDef.label] = pixel;
            continue;
        }

        if (selectDef.confirmAtCaster) {
            const pixel: ResolvedTarget = { type: 'pixel', position: { x: caster.x, y: caster.y } };
            targets.push(pixel);
            targetsByLabel[selectDef.label] = pixel;
            continue;
        }

        if (selectDef.filter === 'enemy') {
            const unitTarget: ResolvedTarget = { type: 'unit', unitId: enemyUnit.id };
            targets.push(unitTarget);
            targetsByLabel[selectDef.label] = unitTarget;
            continue;
        }

        const fallback: ResolvedTarget = { type: 'pixel', position: { x: enemyUnit.x, y: enemyUnit.y } };
        targets.push(fallback);
        targetsByLabel[selectDef.label] = fallback;
    }

    let valid = true;
    for (const selectDef of selectDefs) {
        const pick = targetsByLabel[selectDef.label];
        if (!selectDef.validatePick || !pick) continue;
        if (!selectDef.validatePick({ caster, engine, pick, collectedTargets: targetsByLabel })) {
            valid = false;
            break;
        }
    }

    return { targets, targetsByLabel, valid };
}
