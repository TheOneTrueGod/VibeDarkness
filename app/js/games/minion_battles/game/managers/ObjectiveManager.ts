/**
 * ObjectiveManager — mission-defined battle objectives (UI + completion tracking).
 * Evaluated on the host tick; state is serialized in checkpoints.
 */

import { getBattleVariable } from '../battleVariables';
import type { EngineContext } from '../EngineContext';
import { getNearPositionAreaTiles } from '../../storylines/nearPositionArea';
import {
    DEFAULT_OBJECTIVE_TILES_ALPHA,
    type BattleObjectiveDef,
    type ObjectiveOnCompleteEffect,
    type VictoryCondition,
} from '../../storylines/types';
import { getObjectiveTypeDef } from '../../storylines/objectiveTypes';
import type { EffectImageKey } from '../effectImages';
import type { UnitTag } from '../units/unitTag';
import { isUnitInPlay } from '../units/pendingDeath';
import { countActiveSpecialTiles, evaluateVictoryCondition, isProgressAtLeast } from '../triggers/missionConditions';
import type { ProgressMilestone } from '../units/spawning/spawnReductions';

export interface ObjectiveTileMarker {
    id: string;
    image: EffectImageKey;
    alpha: number;
    tiles: { col: number; row: number }[];
}

/**
 * Image for an objective's tile hints, or null when it draws none. An explicit
 * `showObjectiveTiles.image` wins; otherwise the objective type's `tileImage` (footprints only
 * for `ReachLocation`).
 */
export function getObjectiveTilesImage(def: BattleObjectiveDef): EffectImageKey | null {
    if (def.showObjectiveTiles === false) return null;
    const cfg = typeof def.showObjectiveTiles === 'object' ? def.showObjectiveTiles : {};
    return cfg.image ?? getObjectiveTypeDef(def.objectiveType).tileImage;
}

export interface SerializedObjectiveState {
    completedIds: string[];
    revealedIds: string[];
    /** Unit ids already counted for a `unitsKilled` progress counter, keyed by objective id. */
    killedUnitIds?: Record<string, string[]>;
    /** Unit ids seen for a `unitsWithTagKilled` counter, keyed by objective id. */
    seenTaggedUnitIds?: Record<string, string[]>;
}

/** One line of the objectives list. */
export interface BattleObjectiveRow {
    id: string;
    label: string;
    completed: boolean;
    /** Side objective: not needed to win (see `BattleObjectiveDef.optional`). */
    optional?: boolean;
    /** Set when the objective uses `progressDisplay: 'bar'`. */
    progressBar?: ObjectiveProgressBarData;
}

/** A progress bar under an objective row, with milestone icons (see `SpawnReduction`). */
export interface ObjectiveProgressBarData {
    current: number;
    total: number;
    milestones: ObjectiveProgressBarMilestone[];
}

export interface ObjectiveProgressBarMilestone extends ProgressMilestone {
    /** The threshold has been reached: the icon is gone. */
    reached: boolean;
}

export class ObjectiveManager {
    private defs: BattleObjectiveDef[] = [];
    private defById = new Map<string, BattleObjectiveDef>();
    private completedIds = new Set<string>();
    private revealedIds = new Set<string>();
    /** Objective id → unit ids already counted toward its kill counter. Survives body cleanup. */
    private killedUnitIds = new Map<string, Set<string>>();
    /** Objective id → every tagged unit id seen for a `unitsWithTagKilled` counter (the default denominator). */
    private seenTaggedUnitIds = new Map<string, Set<string>>();
    private snapshotImport: SerializedObjectiveState | null = null;
    private onEmitMessage: ((text: string, npcId?: string) => void) | null = null;

    constructor(private readonly ctx: EngineContext) {}

    setOnEmitMessage(cb: ((text: string, npcId?: string) => void) | null): void {
        this.onEmitMessage = cb;
    }

    /** Stash checkpoint payload; merged when {@link setDefs} runs (after mission defs are known). */
    importSnapshot(raw: unknown): void {
        if (!raw || typeof raw !== 'object') {
            this.snapshotImport = null;
            return;
        }
        const o = raw as Record<string, unknown>;
        const completedIds = Array.isArray(o.completedIds)
            ? (o.completedIds as unknown[]).filter((x): x is string => typeof x === 'string')
            : [];
        const revealedIds = Array.isArray(o.revealedIds)
            ? (o.revealedIds as unknown[]).filter((x): x is string => typeof x === 'string')
            : [];
        const killedUnitIds = parseKilledUnitIds(o.killedUnitIds);
        const seenTaggedUnitIds = parseKilledUnitIds(o.seenTaggedUnitIds);
        this.snapshotImport = {
            completedIds,
            revealedIds,
            ...(killedUnitIds ? { killedUnitIds } : {}),
            ...(seenTaggedUnitIds ? { seenTaggedUnitIds } : {}),
        };
    }

    /** Replace defs and init or merge checkpoint state. */
    setDefs(defs: BattleObjectiveDef[]): void {
        this.defs = defs;
        this.defById = new Map(defs.map((d) => [d.id, d]));
        this.completedIds.clear();
        this.revealedIds.clear();
        this.killedUnitIds.clear();
        this.seenTaggedUnitIds.clear();

        if (this.snapshotImport) {
            for (const id of this.snapshotImport.completedIds) {
                if (this.defById.has(id)) this.completedIds.add(id);
            }
            for (const id of this.snapshotImport.revealedIds) {
                if (this.defById.has(id)) this.revealedIds.add(id);
            }
            if (this.snapshotImport.killedUnitIds) {
                for (const [id, unitIds] of Object.entries(this.snapshotImport.killedUnitIds)) {
                    if (this.defById.has(id)) this.killedUnitIds.set(id, new Set(unitIds));
                }
            }
            if (this.snapshotImport.seenTaggedUnitIds) {
                for (const [id, unitIds] of Object.entries(this.snapshotImport.seenTaggedUnitIds)) {
                    if (this.defById.has(id)) this.seenTaggedUnitIds.set(id, new Set(unitIds));
                }
            }
            this.snapshotImport = null;
        } else {
            for (const d of defs) {
                const hiddenInitially = d.revealedInitially === false;
                if (!d.requiresCompletedId && !hiddenInitially) this.revealedIds.add(d.id);
            }
        }
        this.syncRevealedFromPrerequisites();
    }

    private syncRevealedFromPrerequisites(): void {
        let changed = true;
        while (changed) {
            changed = false;
            for (const d of this.defs) {
                if (this.revealedIds.has(d.id) || this.completedIds.has(d.id)) continue;
                const req = d.requiresCompletedId;
                if (req && this.completedIds.has(req) && this.defById.has(d.id)) {
                    this.revealedIds.add(d.id);
                    changed = true;
                }
            }
        }
    }

    isCompleted(id: string): boolean {
        return this.completedIds.has(id);
    }

    /** Revealed (listed in the objectives panel) and not yet completed. */
    isActive(id: string): boolean {
        return this.revealedIds.has(id) && !this.completedIds.has(id);
    }

    /**
     * Revealed objectives in order. `milestonesFor` supplies the icons for objectives drawn as a progress bar
     * (the engine passes the spawn reductions keyed to each objective's progress).
     */
    getDisplayRows(milestonesFor?: (objectiveId: string) => ProgressMilestone[]): BattleObjectiveRow[] {
        const rows: BattleObjectiveRow[] = [];
        for (const d of this.defs) {
            if (!this.revealedIds.has(d.id)) continue;
            const progressBar = this.progressBarFor(d, milestonesFor);
            rows.push({
                id: d.id,
                label: this.labelWithProgress(d),
                completed: this.completedIds.has(d.id),
                ...(d.optional ? { optional: true } : {}),
                ...(progressBar ? { progressBar } : {}),
            });
        }
        return rows;
    }

    private progressBarFor(
        def: BattleObjectiveDef,
        milestonesFor: ((objectiveId: string) => ProgressMilestone[]) | undefined,
    ): ObjectiveProgressBarData | null {
        if (def.progressDisplay !== 'bar') return null;
        const progress = this.getProgress(def.id);
        if (!progress) return null;
        const milestones = (milestonesFor?.(def.id) ?? []).map((m) => ({
            ...m,
            reached: isProgressAtLeast(progress, m.fraction),
        }));
        return { ...progress, milestones };
    }

    /** Every optional objective of the mission (revealed or not) and whether it was completed. */
    getOptionalObjectiveRows(): BattleObjectiveRow[] {
        return this.defs
            .filter((d) => d.optional)
            .map((d) => ({
                id: d.id,
                label: d.label,
                completed: this.completedIds.has(d.id),
                optional: true,
            }));
    }

    /** The objective's `progress` counter (`current` capped at `total`), or null when it has none. */
    getProgress(id: string): { current: number; total: number } | null {
        const def = this.defById.get(id);
        const progress = def?.progress;
        if (!def || !progress) return null;
        if (progress.type === 'unitsKilled') {
            const killed = this.killedUnitIds.get(def.id)?.size ?? 0;
            return { current: Math.min(killed, progress.total), total: progress.total };
        }
        if (progress.type === 'unitsWithTagKilled') {
            const killed = this.killedUnitIds.get(def.id)?.size ?? 0;
            const total = progress.total ?? Math.max(this.taggedUnitsSeenOrPresent(def.id, progress.tag), killed);
            return { current: Math.min(killed, total), total };
        }
        if (progress.type === 'battleVariable') {
            const value = getBattleVariable(this.ctx, progress.variable);
            return { current: Math.max(0, Math.min(value, progress.total)), total: progress.total };
        }
        const { active, total: standing } = countActiveSpecialTiles(this.ctx.specialTiles, progress.defId);
        const total = progress.total ?? standing;
        return { current: Math.min(active, total), total };
    }

    /** The label with its `(current/total)` counter appended when the objective has `progress`. */
    private labelWithProgress(def: BattleObjectiveDef): string {
        const progress = this.getProgress(def.id);
        if (!progress) return def.label;
        return `${def.label} (${progress.current}/${progress.total})`;
    }

    /**
     * Tile hints for revealed, incomplete objectives whose type (or explicit config) has a tile
     * image — see {@link getObjectiveTilesImage}.
     */
    getActiveTileMarkers(): ObjectiveTileMarker[] {
        const out: ObjectiveTileMarker[] = [];
        for (const d of this.defs) {
            if (!this.isActive(d.id)) continue;
            const image = getObjectiveTilesImage(d);
            if (!image) continue;
            const cfg = typeof d.showObjectiveTiles === 'object' ? d.showObjectiveTiles : {};
            let tiles = cfg.tiles;
            if (!tiles && d.toComplete.type === 'allUnitsNearPosition') {
                tiles = getNearPositionAreaTiles(d.toComplete);
            }
            if (tiles?.length) {
                out.push({
                    id: d.id,
                    image,
                    alpha: cfg.alpha ?? DEFAULT_OBJECTIVE_TILES_ALPHA,
                    tiles,
                });
            }
        }
        return out;
    }

    /** Reveal hidden objectives mid-battle (e.g. LAN quest defend phase). Public for LevelEventManager. */
    revealObjectiveIds(ids: readonly string[]): void {
        let changed = false;
        for (const id of ids) {
            if (!this.defById.has(id)) continue;
            if (this.revealedIds.has(id)) continue;
            this.revealedIds.add(id);
            changed = true;
        }
        if (changed) this.syncRevealedFromPrerequisites();
    }

    /**
     * Remember units that have died for `unitsKilled` counters. Call while the bodies are still in
     * `units` (dead units are removed at the end of the tick).
     */
    noteFallenTargets(): void {
        for (const d of this.defs) {
            const progress = d.progress;
            if (!progress) continue;
            if (progress.type === 'unitsKilled') {
                const ids = this.idSetFor(this.killedUnitIds, d.id);
                for (const u of this.ctx.units) {
                    if (u.characterId === progress.unitCharacterId && !isUnitInPlay(u)) ids.add(u.id);
                }
            } else if (progress.type === 'unitsWithTagKilled') {
                const killed = this.idSetFor(this.killedUnitIds, d.id);
                const seen = this.idSetFor(this.seenTaggedUnitIds, d.id);
                for (const u of this.ctx.units) {
                    if (!u.tags.includes(progress.tag)) continue;
                    seen.add(u.id);
                    if (!isUnitInPlay(u)) killed.add(u.id);
                }
            }
        }
    }

    /**
     * Tagged units counted so far plus any on the map now. The seen set only fills during a tick, so
     * without the live units the label reads (0/0) before the battle's first tick.
     */
    private taggedUnitsSeenOrPresent(objectiveId: string, tag: UnitTag): number {
        const ids = new Set(this.seenTaggedUnitIds.get(objectiveId));
        for (const u of this.ctx.units) {
            if (u.tags.includes(tag)) ids.add(u.id);
        }
        return ids.size;
    }

    private idSetFor(map: Map<string, Set<string>>, objectiveId: string): Set<string> {
        let ids = map.get(objectiveId);
        if (!ids) {
            ids = new Set();
            map.set(objectiveId, ids);
        }
        return ids;
    }

    /** Run after level events; respects story pause like other mission logic. */
    processObjectives(): void {
        this.noteFallenTargets();
        if (this.ctx.storyPauseActive || this.defs.length === 0) return;

        this.syncRevealedFromPrerequisites();
        // An objective revealed during this pass is first evaluated next tick, after level events
        // have reacted to the completion that revealed it (e.g. spawned the units it asks you to kill).
        const evaluable = new Set(this.revealedIds);

        for (const d of this.defs) {
            if (!evaluable.has(d.id) || this.completedIds.has(d.id)) continue;
            if (this.evaluateCondition(d.toComplete)) {
                this.completedIds.add(d.id);
                this.applyOnComplete(d.onComplete);
                this.syncRevealedFromPrerequisites();
            }
        }
    }

    private evaluateCondition(cond: VictoryCondition): boolean {
        // Read this manager's own set: the condition may name an objective completed earlier this pass.
        if (cond.type === 'objectiveCompleted') return this.completedIds.has(cond.objectiveId);
        return evaluateVictoryCondition(this.ctx, cond);
    }

    private applyOnComplete(effects: ObjectiveOnCompleteEffect[] | undefined): void {
        if (!effects?.length) return;
        for (const e of effects) {
            if (e.type === 'revealObjective') {
                if (this.defById.has(e.id)) this.revealedIds.add(e.id);
            } else if (e.type === 'npcChat') {
                this.onEmitMessage?.(e.text, e.npcId);
            }
        }
    }

    toJSON(): SerializedObjectiveState {
        const killedUnitIds = serializeIdSets(this.killedUnitIds);
        const seenTaggedUnitIds = serializeIdSets(this.seenTaggedUnitIds);
        return {
            completedIds: [...this.completedIds],
            revealedIds: [...this.revealedIds],
            ...(Object.keys(killedUnitIds).length > 0 ? { killedUnitIds } : {}),
            ...(Object.keys(seenTaggedUnitIds).length > 0 ? { seenTaggedUnitIds } : {}),
        };
    }

    restoreFromJSON(data: Partial<SerializedObjectiveState> | undefined): void {
        if (!data) return;
        if (Array.isArray(data.completedIds)) {
            this.completedIds = new Set(data.completedIds.filter((id) => this.defById.has(id)));
        }
        if (Array.isArray(data.revealedIds)) {
            this.revealedIds = new Set(data.revealedIds.filter((id) => this.defById.has(id)));
        }
        const killed = parseKilledUnitIds(data.killedUnitIds);
        if (killed) {
            this.killedUnitIds.clear();
            for (const [id, unitIds] of Object.entries(killed)) {
                if (this.defById.has(id)) this.killedUnitIds.set(id, new Set(unitIds));
            }
        }
        const seen = parseKilledUnitIds(data.seenTaggedUnitIds);
        if (seen) {
            this.seenTaggedUnitIds.clear();
            for (const [id, unitIds] of Object.entries(seen)) {
                if (this.defById.has(id)) this.seenTaggedUnitIds.set(id, new Set(unitIds));
            }
        }
        this.syncRevealedFromPrerequisites();
    }
}

function serializeIdSets(map: Map<string, Set<string>>): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const [id, unitIds] of map) {
        if (unitIds.size === 0) continue;
        out[id] = [...unitIds].sort();
    }
    return out;
}

function parseKilledUnitIds(raw: unknown): Record<string, string[]> | undefined {
    if (!raw || typeof raw !== 'object') return undefined;
    const out: Record<string, string[]> = {};
    for (const [id, unitIds] of Object.entries(raw as Record<string, unknown>)) {
        if (!Array.isArray(unitIds)) continue;
        const ids = unitIds.filter((x): x is string => typeof x === 'string');
        if (ids.length > 0) out[id] = ids;
    }
    return Object.keys(out).length > 0 ? out : undefined;
}
