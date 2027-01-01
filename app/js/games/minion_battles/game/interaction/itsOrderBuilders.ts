/**
 * Pure order-building helpers for InteractiveTargetingSession (labels + collected targets -> BattleOrder).
 */

import type { PathCell } from '../../terrain/pathCell';
import type { ActiveAbility, BattleOrder, ResolvedTarget, SerializedGameState } from '../types';

/** Map frozen select labels to positional targets collected so far (commit + preview orders). */
export function buildPositionalTargetsFromLabels(
    selectLabels: readonly string[],
    collectedTargets: Record<string, ResolvedTarget>,
): ResolvedTarget[] {
    return selectLabels
        .map((label) => collectedTargets[label])
        .filter((t): t is ResolvedTarget => t != null);
}

/** Payload for a movement re-input collected during interactive preview. */
export interface MovementReInput {
    movePath: PathCell[];
    moveTargetUnitId?: string;
    moveTargetPixel?: { x: number; y: number };
}

/**
 * Write one collected pick into a running cast (`targets` + `targetsByLabel[label]`).
 * Shared by `resolveTarget` (live preview) and `finalizePlaneSnapshot` so the two cannot drift.
 */
export function applyCollectedPickToCast(
    active: ActiveAbility,
    label: string,
    target: ResolvedTarget,
    positionalTargets: readonly ResolvedTarget[],
): void {
    // Keep active.targets in sync with lock-ons + aim pixel so MeleeAttack.onSetup
    // reads the same list the player locked during targeting (not just the label).
    if (positionalTargets.length > 0) {
        active.targets = positionalTargets.map((t) => ({ ...t }));
    }
    if (!active.targetsByLabel) active.targetsByLabel = {};
    const primaryIdx = active.targets.findIndex(
        (t) => t.type === target.type
            && (t.type === 'unit'
                ? t.unitId === (target as { unitId?: string }).unitId
                : t.position?.x === (target as { position?: { x: number } }).position?.x
                    && t.position?.y === (target as { position?: { y: number } }).position?.y),
    );
    active.targetsByLabel[label] = primaryIdx >= 0
        ? active.targets[primaryIdx]!
        : target;
}

/** Write one collected movement re-input into a running cast (`movementByLabel[label]`). */
export function applyCollectedMovementToCast(
    active: ActiveAbility,
    label: string,
    payload: MovementReInput,
): void {
    if (!active.movementByLabel) active.movementByLabel = {};
    active.movementByLabel[label] = { ...payload };
}

/**
 * Write a finalized order's `missingSelectLabels` into the running preview cast a commit keeps, as
 * `OrderManager` does when it starts a cast from the order. Without it the kept cast reaches the pick with
 * the preview's empty `targetsByLabel` and stops at a select prompt, instead of the missing-pick pause.
 */
export function applyMissingSelectLabelsToCast(active: ActiveAbility, labels: readonly string[] | undefined): void {
    if (labels && labels.length > 0) active.missingSelectLabels = [...labels];
}

/**
 * Patch a commit-plane snapshot with the finalized order. Works on a `structuredClone` (the input is
 * never mutated): replaces the caster's order row at `markAtTick` with `realOrder`, and, when the
 * caster in the snapshot still runs the preview cast, fills empty positional `targets` slots from
 * `realOrder.targets` (never overwriting) and writes collected movement and `missingSelectLabels`.
 * Never writes `targetsByLabel`.
 */
export function finalizePlaneSnapshot(
    snapshot: SerializedGameState,
    args: {
        unitId: string;
        abilityId: string;
        markAtTick: number;
        realOrder: BattleOrder;
        collected: Record<string, ResolvedTarget>;
        movementByLabel?: Record<string, MovementReInput>;
        positionalTargets?: readonly ResolvedTarget[];
    },
): SerializedGameState {
    const patched = structuredClone(snapshot);

    if (patched.orders) {
        const idx = patched.orders.findIndex(
            (row) => row.gameTick === args.markAtTick && row.order.unitId === args.unitId,
        );
        if (idx >= 0) patched.orders[idx] = { ...patched.orders[idx]!, order: structuredClone(args.realOrder) };
    }

    const casterData = patched.units.find((u) => u.id === args.unitId);
    const actives = casterData?.activeAbilities as ActiveAbility[] | undefined;
    const active = actives?.find((a) => a.abilityId === args.abilityId);
    if (active) {
        // `targetsByLabel` is not serialized, so the saved record of a pick is its positional slot.
        // Fill only empty slots: earlier picks may have been downgraded to a frozen pixel mid-cast.
        if (!active.targets) active.targets = [];
        args.realOrder.targets.forEach((t, i) => {
            if (active.targets[i] === undefined) active.targets[i] = { ...t };
        });
        for (const [label, payload] of Object.entries(args.movementByLabel ?? {})) {
            applyCollectedMovementToCast(active, label, payload);
        }
        applyMissingSelectLabelsToCast(active, args.realOrder.missingSelectLabels);
    }
    return patched;
}

/** Minimal info held for one deferred remote order row. */
export interface HeldRemoteOrder {
    atTick: number;
    order: BattleOrder;
    /** Dedupe key computed at hold time (mirrors BattleSession.appliedRemoteOrderKeys logic). */
    key: string | null;
}

/** True when a held remote row is a stand-in pass matching the preview's assumed wait. */
export function isPurePassOrder(order: BattleOrder): boolean {
    if (order.abilityId !== 'wait' || order.endTurn !== true) return false;
    if (order.movePath != null && order.movePath.length > 0) return false;
    if (order.moveTargetUnitId != null) return false;
    if (order.moveTargetPixel != null) return false;
    if (order.targets != null && order.targets.length > 0) return false;
    if (order.movementByLabel != null && Object.keys(order.movementByLabel).length > 0) return false;
    return true;
}

function resolvedTargetMatches(a: ResolvedTarget, b: ResolvedTarget): boolean {
    if (a.type !== b.type) return false;
    if (a.type === 'unit' && b.type === 'unit') return a.unitId === b.unitId;
    if (a.type === 'pixel' && b.type === 'pixel') {
        return a.position?.x === b.position?.x && a.position?.y === b.position?.y;
    }
    return false;
}

/** Map label → entry in `targets` (same reference) so MeleeAttack indexOf works. */
export function buildTargetsByLabelFromPositional(
    selectLabels: readonly string[],
    collectedTargets: Record<string, ResolvedTarget>,
    targets: ResolvedTarget[],
): Record<string, ResolvedTarget> {
    const targetsByLabel: Record<string, ResolvedTarget> = {};
    for (const label of selectLabels) {
        const collected = collectedTargets[label];
        if (!collected) continue;
        // Prefer the pick itself: when several labels lock the same unit, a value match would hand
        // every label the first step's entry (and its stepAim / lock-ons) - lobby F2DDA5.
        const own = targets.indexOf(collected);
        const idx = own >= 0 ? own : targets.findIndex((t) => resolvedTargetMatches(t, collected));
        targetsByLabel[label] = idx >= 0 ? targets[idx]! : collected;
    }
    return targetsByLabel;
}

/** Build the committed BattleOrder from frozen labels + collected targets/movement (rollback and in-place). */
export function buildFinalizedSequentialTargetingOrder(
    selectLabels: readonly string[],
    collectedTargets: Record<string, ResolvedTarget>,
    baseOrder: BattleOrder,
    movementByLabel?: Record<string, MovementReInput>,
    positionalTargetsOverride?: ResolvedTarget[],
    opts?: { endTurn?: boolean; missingSelectLabels?: readonly string[] },
): BattleOrder {
    // Melee multi-lock override is only valid for a single select label. Multi-select
    // abilities (e.g. Double Punch) must use per-label collected targets.
    const useMeleeOverride =
        selectLabels.length === 1
        && positionalTargetsOverride != null
        && positionalTargetsOverride.length > 0;
    const targets = useMeleeOverride
        ? positionalTargetsOverride
        : buildPositionalTargetsFromLabels(selectLabels, collectedTargets);
    return {
        ...baseOrder,
        targets,
        targetsByLabel: buildTargetsByLabelFromPositional(selectLabels, collectedTargets, targets),
        endTurn: opts?.endTurn ?? true,
        ...(movementByLabel && Object.keys(movementByLabel).length > 0 ? { movementByLabel } : {}),
        // Picks the previewed cast never reached (it ended early). Reaching one in the real timeline
        // pauses the owner for the pick; otherwise the cast fizzles.
        ...(opts?.missingSelectLabels && opts.missingSelectLabels.length > 0
            ? { missingSelectLabels: [...opts.missingSelectLabels] }
            : {}),
    };
}
