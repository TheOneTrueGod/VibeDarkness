import {
    resolveClick,
    getSelectTargetDefsFromTimings,
    buildMeleeSelectOrderTargets,
    clampSelectTarget,
    clampResolvedTargetToAbilityRange,
    constrainSelectAim,
    selectConfirmAim,
    resolveSelectTargetCompanionLockOns,
    resolveSelectTargetLockOnCandidates,
} from '../../../abilities/targeting';
import { getAbilityTargets } from '../../../abilities/Ability';
import { buildFinalizedSequentialTargetingOrder } from '../itsOrderBuilders';
import type { ResolvedTarget } from '../../types';
import type { InteractionTool, PlayerInteractionContext, IPlayerInteractionManager } from '../InteractionTool';
import type { AbilityStatic } from '../../../abilities/Ability';

type LockOnCache = {
    targetIdx: number;
    mouseWorldPos: { x: number; y: number };
    /** All highlighted candidates sorted by proximity to mouse, up to hitbox numTargets. */
    allCandidates: Array<{ unitId: string }>;
    /** Companion hitbox lock-ons for the same click (after primary in order.targets). */
    companionCandidates: Array<{ unitId: string }>;
};

/**
 * Multi-step click targeting for ability use.
 * Prefers per-timing SelectTargetDef; falls back to classic `ability.targets` (pixel/unit).
 */
export class AbilityTargetingTool implements InteractionTool {
    private currentTargets: ResolvedTarget[] = [];
    private targetsByLabel: Record<string, ResolvedTarget> = {};
    private lockOnCache: LockOnCache | null = null;

    constructor(
        public readonly ability: AbilityStatic,
        public readonly cardIndex: number,
        public readonly casterUnitId: string,
    ) {}

    onCanvasClick(
        screenX: number,
        screenY: number,
        ctx: PlayerInteractionContext,
        manager: IPlayerInteractionManager,
    ): boolean {
        const { engine, camera } = ctx;

        const clickResult = resolveClick(
            screenX, screenY, camera, engine.units.filter((u) => !u.isUntargetable()),
        );
        const targetIndex = this.currentTargets.length;
        const caster = engine.getUnit(this.casterUnitId) ?? undefined;

        const selectTargetDefs = getSelectTargetDefsFromTimings(this.ability, caster, engine);
        if (selectTargetDefs.length > 0) {
            const selectDef = selectTargetDefs[targetIndex];
            if (!selectDef) return true;

            const cache = this.lockOnCache;
            const allCandidates = cache?.targetIdx === targetIndex ? (cache.allCandidates ?? []) : [];
            const companionCandidates = cache?.targetIdx === targetIndex ? (cache.companionCandidates ?? []) : [];
            const numTargets = selectDef.numTargets ?? selectDef.hitbox.numTargets;
            const clickAim = caster
                ? selectConfirmAim(
                    caster,
                    selectDef,
                    constrainSelectAim(caster, selectDef, clickResult.worldPosition, this.targetsByLabel, engine),
                )
                : clickResult.worldPosition;

            let resolved: ResolvedTarget;
            if (allCandidates.length > 0) {
                resolved = { type: 'unit', unitId: allCandidates[0]!.unitId };
            } else if (selectDef.allowMiss !== false) {
                resolved = { type: 'pixel', position: clickAim };
            } else {
                return true;
            }

            if (caster) {
                resolved = clampSelectTarget(
                    this.ability,
                    caster,
                    selectDef,
                    this.targetsByLabel,
                    this.currentTargets,
                    resolved,
                    engine,
                );
            }

            if (
                caster
                && selectDef.validatePick
                && !selectDef.validatePick({ caster, engine, pick: resolved, collectedTargets: this.targetsByLabel })
            ) {
                return true;
            }

            const stepOrderTargets = buildMeleeSelectOrderTargets(
                resolved,
                allCandidates,
                clickAim,
                numTargets,
                companionCandidates,
            );
            // `newTargets` tracks one entry per click step so the next targetIndex is correct.
            const newTargets = [...this.currentTargets, resolved];
            // With lock-ons, the label target is the step's primary (it carries the step's aim and lock-ons).
            const labelTarget: ResolvedTarget = allCandidates.length > 0 ? stepOrderTargets[0]! : resolved;
            const newTargetsByLabel = { ...this.targetsByLabel, [selectDef.label]: labelTarget };
            this.currentTargets = newTargets;
            this.targetsByLabel = newTargetsByLabel;
            manager.setCurrentTargets(newTargets);
            if (caster) {
                this.ability.onPreviewSelectCollected?.(engine, caster, selectDef.label, labelTarget);
            }

            if (newTargets.length >= selectTargetDefs.length) {
                // Same order shape as an ITS commit: one positional entry per select label (a lone
                // melee select keeps its full lock-on + aim array). Positional `targets` is what
                // survives toJSON, so a last-step-only array resolves "Target 1" to the wrong pick
                // on any engine rebuilt from a snapshot.
                const order = buildFinalizedSequentialTargetingOrder(
                    selectTargetDefs.map((d) => d.label),
                    newTargetsByLabel,
                    { unitId: this.casterUnitId, abilityId: this.ability.id, targets: [] },
                    undefined,
                    stepOrderTargets,
                );
                manager.submitOrder(this.ability.id, order.targets, order.targetsByLabel);
                manager.deactivateTool();
            }
            return true;
        }

        // Classic ability.targets (e.g. charge ground-aim, legacy unit lock-on).
        const staticTargets = getAbilityTargets(this.ability, caster, engine);
        if (staticTargets.length === 0) {
            manager.submitOrder(this.ability.id, []);
            manager.deactivateTool();
            return true;
        }

        const targetDef = staticTargets[targetIndex];
        if (!targetDef) return true;

        const tType = targetDef.type ?? 'pixel';
        let resolved: ResolvedTarget | null = null;
        if (tType === 'pixel') {
            resolved = { type: 'pixel', position: { ...clickResult.worldPosition } };
        } else if (tType === 'unit') {
            if (!clickResult.unit) return true;
            resolved = { type: 'unit', unitId: clickResult.unit.id };
        } else if (tType === 'player') {
            if (!clickResult.unit) return true;
            resolved = {
                type: 'player',
                playerId: clickResult.unit.ownerId,
                unitId: clickResult.unit.id,
            };
        }
        if (!resolved) return true;

        if (caster) {
            resolved = clampResolvedTargetToAbilityRange(
                this.ability,
                caster,
                resolved,
                engine,
            );
        }

        const newTargets = [...this.currentTargets, resolved];
        this.currentTargets = newTargets;
        manager.setCurrentTargets(newTargets);

        if (newTargets.length >= staticTargets.length) {
            manager.submitOrder(this.ability.id, newTargets);
            manager.deactivateTool();
        }
        return true;
    }

    onCanvasMouseMove(
        screenX: number,
        screenY: number,
        ctx: PlayerInteractionContext,
        _manager: IPlayerInteractionManager,
    ): boolean {
        const { engine, camera } = ctx;
        const worldPos = camera.screenToWorld(screenX, screenY);
        const targetIndex = this.currentTargets.length;
        const caster = engine.getUnit(this.casterUnitId) ?? undefined;

        // New-style: check per-timing SelectTargetDef first
        const selectTargetDefs = getSelectTargetDefsFromTimings(this.ability, caster, engine);
        if (selectTargetDefs.length > 0) {
            const selectDef = selectTargetDefs[targetIndex];
            if (selectDef) {
                const cache = this.lockOnCache;
                const cacheStale =
                    !cache ||
                    cache.targetIdx !== targetIndex ||
                    Math.sqrt(
                        (worldPos.x - cache.mouseWorldPos.x) ** 2 +
                            (worldPos.y - cache.mouseWorldPos.y) ** 2,
                    ) > 2;
                if (cacheStale) {
                    if (caster) {
                        const aim = constrainSelectAim(caster, selectDef, worldPos, this.targetsByLabel, engine);
                        const hitUnits = resolveSelectTargetLockOnCandidates(
                            this.ability,
                            caster,
                            selectDef,
                            aim,
                            engine,
                        );
                        const companionUnits = resolveSelectTargetCompanionLockOns(
                            this.ability,
                            caster,
                            selectDef,
                            aim,
                            engine,
                            hitUnits,
                        );
                        this.lockOnCache = {
                            targetIdx: targetIndex,
                            mouseWorldPos: { x: worldPos.x, y: worldPos.y },
                            allCandidates: hitUnits.map((u) => ({ unitId: u.id })),
                            companionCandidates: companionUnits.map((u) => ({ unitId: u.id })),
                        };
                    } else {
                        this.lockOnCache = null;
                    }
                }
            } else {
                this.lockOnCache = null;
            }
            return false;
        }

        return false;
    }

    onDeactivate(): void {
        this.currentTargets = [];
        this.targetsByLabel = {};
        this.lockOnCache = null;
    }
}
