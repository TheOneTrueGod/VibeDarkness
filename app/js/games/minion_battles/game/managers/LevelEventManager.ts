/**
 * LevelEventManager - Owns level events, spawn wave processing,
 * continuous spawns, victory/defeat checks, and related callbacks.
 */

import type { EngineContext } from '../EngineContext';
import type {
    LevelEvent,
    LevelEventSpawnWave,
    LevelEventVictoryCheck,
    LevelEventContinuousSpawn,
    LevelEventProximitySpawn,
    LevelEventConvertSpecialTile,
    LevelEventSetWorldModifiers,
    EnemySpawnDef,
    SpawnWaveEntry,
} from '../../storylines/types';
import { getBaseSpawnDefs, resolveEnemySpawnStats } from '../units/unit_defs/unitDef';
import { spawnUnit } from '../units/spawning/spawnUnit';
import { enemySpawnDefToSpawnDefinition, spawnWaveEntryToSpawnDefinition } from '../units/spawning/adapters';
import { enemyHealthMultiplierFor } from '../units/enemyHealthScaling';
import { TriggerManager, type SerializedTriggerState, type TriggerActionHost } from '../triggers/TriggerManager';
import type { TriggerDef } from '../triggers/triggerTypes';
import { evaluateTriggerCondition, evaluateVictoryCondition } from '../triggers/missionConditions';
import type { TriggerCondition } from '../triggers/triggerTypes';
import {
    applySpawnReductions,
    collectProgressMilestones,
    type ProgressMilestone,
} from '../units/spawning/spawnReductions';
import { darkShare, lerpByShare } from '../lighting/darkShare';
import { extinguishTile, wakeSpecialTile } from '../specialTiles/wakeSpecialTile';

/** Darkness-scaled spawns sample the arena's darkness at most once per this many ticks (deterministic, tick-based). */
const DARKNESS_SPAWN_CHECK_TICKS = 10;

/** Base spawn templates come from the unit defs (`UnitDefEntry.baseSpawn`). */
const BASE_SPAWN_DEFS: Record<string, EnemySpawnDef> = getBaseSpawnDefs();

const ROUND_DURATION = 10;

/** Game time (seconds) when a continuousSpawn with this startRound may first fire. */
export function continuousSpawnStartGameTime(startRound: number): number {
    return startRound < 1 ? startRound * ROUND_DURATION : (startRound - 1) * ROUND_DURATION;
}

export class LevelEventManager {
    private levelEvents: LevelEvent[] = [];
    private firedEventIndices: Set<number> = new Set();
    private victoryCheckFirstEmitDone: Set<number> = new Set();
    private continuousSpawnLastSpawnedAt: Record<number, number> = {};

    private onEmitMessage: ((text: string, npcId?: string) => void) | null = null;
    private onVictory: ((missionResult: string) => void) | null = null;
    private onDefeat: (() => void) | null = null;

    private defeatFired = false;
    private defeated = false;
    private victoryFired = false;
    private victorious = false;
    /** Set when victory fires; used to re-emit UI callbacks suppressed during sequential targeting preview. */
    private lastMissionResult: string | null = null;

    private ctx: EngineContext;
    /** Mission triggers (event / condition / action); runs before level events each tick. */
    readonly triggerManager: TriggerManager;
    private readonly triggerHost: TriggerActionHost;

    constructor(ctx: EngineContext) {
        this.ctx = ctx;
        this.triggerManager = new TriggerManager(ctx);
        this.triggerHost = {
            spawnWave: (spawns, extraEnemySpawns) => {
                this.executeSpawnWaveSpawns(spawns);
                this.executeEnemySpawnDefs(extraEnemySpawns);
            },
            emitMessage: (text, npcId) => this.emitMessage(text, npcId),
            revealObjectives: (ids) => this.ctx.revealBattleObjectives(ids),
            addEffect: (effect) => this.ctx.addEffect(effect),
            killUnit: (unit) => {
                if (!unit.isAlive()) return;
                unit.hp = 0;
                unit.active = false;
                this.ctx.eventBus.emit('unit_died', { unitId: unit.id, killerUnitId: null });
            },
            declareVictory: (missionResult) => this.declareVictory(missionResult),
            wakeSpecialTile: (tileId) => {
                const tile = this.ctx.specialTiles.find((t) => t.id === tileId);
                if (tile && tile.hp > 0) wakeSpecialTile(this.ctx.eventBus, tile);
            },
            setSpecialTileFlickerLit: (tileId, lit) => {
                const tile = this.ctx.specialTiles.find((t) => t.id === tileId);
                if (tile && tile.hp > 0) tile.dormant = !lit;
            },
            extinguishSpecialTile: (tileId, lock) => {
                const tile = this.ctx.specialTiles.find((t) => t.id === tileId);
                if (!tile || tile.hp <= 0) return;
                extinguishTile(tile, lock);
            },
            lockSpecialTileActivation: (tileId) => {
                const tile = this.ctx.specialTiles.find((t) => t.id === tileId);
                if (!tile || tile.hp <= 0) return;
                tile.activationLocked = true;
                if (tile.dormant) tile.activationProgress = undefined;
            },
            paintTerrain: (cells, terrain) => {
                for (const { col, row } of cells) this.ctx.terrainManager?.replaceFloorTile(col, row, terrain);
            },
            startTimeStop: (seconds) => {
                this.ctx.startTimeStop({ durationTickSeconds: seconds });
            },
            startScene: (seconds) => {
                this.ctx.startTimeStop({ durationTickSeconds: seconds, scene: true });
            },
        };
    }

    registerTriggers(triggers: TriggerDef[]): void {
        this.triggerManager.registerTriggers(triggers);
    }

    setTriggers(triggers: TriggerDef[]): void {
        this.triggerManager.setTriggers(triggers);
    }

    /** True when the game has ended (victory or defeat). */
    get isTerminal(): boolean {
        return this.defeated || this.victorious;
    }

    /**
     * Outcome latched by {@link runVictoryCheck} / {@link runDefeatCheck}.
     * Interactive preview suppresses `onVictory`/`onDefeat` in {@link BattleSession}; in-place
     * commit re-emits via this when `isTerminal` is already true.
     */
    getTerminalOutcome(): { kind: 'victory'; missionResult: string } | { kind: 'defeat' } | null {
        if (this.victorious) {
            return { kind: 'victory', missionResult: this.lastMissionResult ?? 'victory' };
        }
        if (this.defeated) {
            return { kind: 'defeat' };
        }
        return null;
    }

    registerLevelEvents(events: LevelEvent[]): void {
        this.levelEvents = events;
        this.firedEventIndices.clear();
        this.victoryCheckFirstEmitDone.clear();
    }

    setLevelEvents(events: LevelEvent[]): void {
        this.levelEvents = events;
    }

    setOnEmitMessage(cb: (text: string, npcId?: string) => void): void {
        this.onEmitMessage = cb;
    }

    setOnVictory(cb: (missionResult: string) => void): void {
        this.onVictory = cb;
    }

    setOnDefeat(cb: () => void): void {
        this.onDefeat = cb;
    }

    resetTerminalState(): void {
        this.defeatFired = false;
        this.defeated = false;
        this.victoryFired = false;
        this.victorious = false;
        this.lastMissionResult = null;
    }

    /** A mission condition, with trigger state (`triggerFired`) read from this manager's triggers. */
    private isConditionMet(cond: TriggerCondition): boolean {
        return evaluateTriggerCondition(this.ctx, cond, (id, afterSeconds) =>
            this.triggerManager.hasFired(id, afterSeconds),
        );
    }

    /** The entries to spawn now, after `SpawnWaveEntry.reductions` (see `spawnReductions.ts`). */
    private resolveSpawnEntries(spawns: readonly SpawnWaveEntry[]): SpawnWaveEntry[] {
        return spawns.flatMap((entry) => applySpawnReductions(entry, (cond) => this.isConditionMet(cond)));
    }

    /** Milestone icons for an objective's progress bar: the spawn reductions keyed to its progress. */
    getProgressMilestones(objectiveId: string): ProgressMilestone[] {
        return collectProgressMilestones(this.levelEvents, this.triggerManager.getTriggers(), objectiveId);
    }

    private emitMessage(text: string, npcId?: string): void {
        this.onEmitMessage?.(text, npcId);
    }

    /** Objective and trigger gates (`after*` / `until*`): false while the event must not run. */
    private isObjectiveGateOpen(evt: LevelEvent): boolean {
        if (evt.afterObjective && !this.ctx.isObjectiveCompleted(evt.afterObjective)) return false;
        if (evt.untilObjective && this.ctx.isObjectiveCompleted(evt.untilObjective)) return false;
        if (evt.afterTrigger && !this.triggerManager.hasFired(evt.afterTrigger)) return false;
        if (evt.untilTrigger && this.triggerManager.hasFired(evt.untilTrigger)) return false;
        return true;
    }

    processLevelEvents(): void {
        if (this.ctx.storyPauseActive) return;
        this.triggerManager.process(this.triggerHost);
        for (let i = 0; i < this.levelEvents.length; i++) {
            const evt = this.levelEvents[i];
            if (!this.isObjectiveGateOpen(evt)) continue;
            if (evt.type === 'spawnWave') {
                this.processSpawnWaveEvent(i, evt);
            } else if (evt.type === 'continuousSpawn') {
                this.processContinuousSpawnEvent(i, evt);
            } else if (evt.type === 'proximitySpawn') {
                this.processProximitySpawnEvent(i, evt);
            } else if (evt.type === 'convertSpecialTile') {
                this.processConvertSpecialTileEvent(i, evt);
            } else if (evt.type === 'setWorldModifiers') {
                this.processSetWorldModifiersEvent(i, evt);
            } else if (evt.type === 'victoryCheck') {
                if (this.ctx.roundNumber >= evt.trigger.afterRound && this.ctx.gameTick % 10 === 0) {
                    this.runVictoryCheck(i, evt);
                }
            }
        }
    }

    private processSetWorldModifiersEvent(i: number, evt: LevelEventSetWorldModifiers): void {
        if (this.firedEventIndices.has(i)) return;

        let shouldFire = false;
        if ('atRound' in evt.trigger) {
            shouldFire = this.ctx.roundNumber >= evt.trigger.atRound;
        } else if ('afterSeconds' in evt.trigger) {
            shouldFire = this.ctx.gameTime >= evt.trigger.afterSeconds;
        }
        if (!shouldFire) return;

        this.firedEventIndices.add(i);
        if (evt.emittedMessage) this.emitMessage(evt.emittedMessage, evt.emittedByNpcId);

        const wmm = this.ctx.worldModifierManager;
        for (const a of evt.actions) {
            if (a.action === 'add') {
                wmm.addModifier(a.modifier);
            } else if (a.action === 'remove') {
                wmm.removeModifier(a.modifierId);
            } else if (a.action === 'enable') {
                wmm.setDisabled(a.modifierId, false);
            } else if (a.action === 'disable') {
                wmm.setDisabled(a.modifierId, true);
            }
        }
    }

    private enemyHealthMultFor(teamId: string, characterId: string): number {
        return teamId === 'enemy' ? enemyHealthMultiplierFor(characterId, this.ctx.enemyScalingPlayerCount) : 1;
    }

    private executeSpawnWaveSpawns(spawns: SpawnWaveEntry[]): void {
        for (const entry of this.resolveSpawnEntries(spawns)) {
            const base = BASE_SPAWN_DEFS[entry.characterId];
            if (!base) continue;

            const def = spawnWaveEntryToSpawnDefinition(base, entry, 'ai');
            const stats = resolveEnemySpawnStats({ ...base, ...entry });
            def.hp = Math.round(stats.hp * this.enemyHealthMultFor(base.teamId, entry.characterId));
            def.speed = stats.speed;

            spawnUnit(this.ctx, def, undefined);
        }
    }

    private processProximitySpawnEvent(i: number, evt: LevelEventProximitySpawn): void {
        const once = evt.fireOnce !== false;
        if (once && this.firedEventIndices.has(i)) return;

        const r = evt.trigger.radiusPx;
        const r2 = r * r;
        const cx = evt.trigger.centerWorldX;
        const cy = evt.trigger.centerWorldY;
        const anyNear = this.ctx.units.some((u) => {
            if (!u.isPlayerControlled() || !u.isAlive()) return false;
            const dx = u.x - cx;
            const dy = u.y - cy;
            return dx * dx + dy * dy <= r2;
        });
        if (!anyNear) return;

        if (once) this.firedEventIndices.add(i);
        if (evt.emittedMessage) this.emitMessage(evt.emittedMessage, evt.emittedByNpcId);

        if (evt.spawnWaveEntries?.length) {
            this.executeSpawnWaveSpawns(evt.spawnWaveEntries);
        }

        this.executeEnemySpawnDefs(evt.extraEnemySpawns);

        if (evt.revealObjectiveIds?.length) this.ctx.revealBattleObjectives(evt.revealObjectiveIds);
    }

    /** Spawns mission-defined enemies at exact positions, with player-count health scaling. */
    private executeEnemySpawnDefs(defs: EnemySpawnDef[] | undefined): void {
        if (!defs?.length) return;
        for (const enemyDef of defs) {
            const def = enemySpawnDefToSpawnDefinition(enemyDef, 'ai');
            const stats = resolveEnemySpawnStats(enemyDef);
            def.hp = Math.round(stats.hp * this.enemyHealthMultFor(enemyDef.teamId, enemyDef.characterId));
            def.speed = stats.speed;

            spawnUnit(this.ctx, def, undefined);
        }
    }

    private processConvertSpecialTileEvent(i: number, evt: LevelEventConvertSpecialTile): void {
        if (this.firedEventIndices.has(i)) return;
        if (this.ctx.roundNumber < evt.trigger.atRound) {
            if (evt.windUpRounds) this.syncConvertWindUp(evt, evt.windUpRounds);
            return;
        }

        this.firedEventIndices.add(i);
        if (evt.emittedMessage) this.emitMessage(evt.emittedMessage, evt.emittedByNpcId);

        const existing = this.ctx.specialTiles.find((t) => t.col === evt.col && t.row === evt.row);
        if (existing) {
            this.ctx.damageSpecialTile(existing.id, existing.hp + 1);
        }

        const rep = evt.replacementTile ?? {};
        const hp = rep.hp ?? 1;
        this.ctx.addSpecialTile({
            id: this.ctx.allocateObjectId?.('dark_crystal') ?? `dark_crystal_${i}`,
            defId: evt.replacementDefId,
            col: evt.col,
            row: evt.row,
            hp,
            maxHp: rep.maxHp ?? hp,
            emitsLight: rep.emitsLight,
            colorFilter: rep.colorFilter,
        });
    }

    /**
     * `windUpRounds`: fill the doomed tile's progress ring on world time, from `windUpRounds` before
     * round `atRound` starts (0) to its start (1). Derived from `gameTime` each tick, so it is the same
     * in preview and committed runs and after a checkpoint restore.
     */
    private syncConvertWindUp(evt: LevelEventConvertSpecialTile, windUpRounds: number): void {
        const convertAt = (evt.trigger.atRound - 1) * ROUND_DURATION;
        const duration = windUpRounds * ROUND_DURATION;
        const progress = (this.ctx.gameTime - (convertAt - duration)) / duration;
        if (progress <= 0) return;
        const tile = this.ctx.specialTiles.find((t) => t.col === evt.col && t.row === evt.row && t.hp > 0);
        if (tile) tile.activationProgress = Math.min(1, progress);
    }

    private processSpawnWaveEvent(i: number, evt: LevelEventSpawnWave): void {
        if (this.firedEventIndices.has(i)) return;

        let shouldFire = false;
        if ('atRound' in evt.trigger) {
            shouldFire = this.ctx.roundNumber >= evt.trigger.atRound;
        } else if ('afterSeconds' in evt.trigger) {
            shouldFire = this.ctx.gameTime >= evt.trigger.afterSeconds;
        }
        if (!shouldFire) return;

        this.firedEventIndices.add(i);
        if (evt.emittedMessage) this.emitMessage(evt.emittedMessage, evt.emittedByNpcId);

        this.executeSpawnWaveSpawns(evt.spawns);
        this.executeEnemySpawnDefs(evt.extraEnemySpawns);
    }

    private processContinuousSpawnEvent(i: number, evt: LevelEventContinuousSpawn): void {
        const startRound = evt.trigger.startRound;
        const endRound = evt.trigger.endRound;
        if (endRound != null && this.ctx.roundNumber > endRound) return;

        const scaling = evt.darknessScaling;
        // Darkness-scaled spawns only look at the arena every few ticks; everything below is skipped between checks.
        if (scaling && this.ctx.gameTick % DARKNESS_SPAWN_CHECK_TICKS !== 0) return;

        const intervalRounds = evt.trigger.intervalRounds;
        let intervalSeconds = intervalRounds * ROUND_DURATION;

        if (startRound !== undefined) {
            if (this.ctx.gameTime < continuousSpawnStartGameTime(startRound)) return;
        } else if (this.ctx.roundNumber < 1) {
            return;
        }

        let lastSpawned = this.continuousSpawnLastSpawnedAt[i];
        if (lastSpawned === undefined && (evt.afterObjective || evt.afterTrigger)) {
            // Gated: the first interval starts when the objective / trigger gate opens.
            this.continuousSpawnLastSpawnedAt[i] = this.ctx.gameTime;
            return;
        }
        if (lastSpawned === undefined) {
            if (startRound !== undefined) {
                lastSpawned = continuousSpawnStartGameTime(startRound) - intervalSeconds;
            } else {
                // Legacy default: first spawn after one full interval (startRound omitted).
                lastSpawned = 0;
            }
        }
        let share = 0;
        if (scaling) {
            // Cheapest test first: nothing can be due before the shorter of the two intervals has passed.
            const shortest = Math.min(scaling.intervalRounds.atMin, scaling.intervalRounds.atFull) * ROUND_DURATION;
            if (this.ctx.gameTime - lastSpawned < shortest) return;
            share = darkShare(this.ctx);
            if (share < scaling.minShare) return;
            intervalSeconds =
                lerpByShare(scaling.intervalRounds.atMin, scaling.intervalRounds.atFull, share, scaling.minShare) *
                ROUND_DURATION;
        }
        if (this.ctx.gameTime - lastSpawned < intervalSeconds) return;

        this.continuousSpawnLastSpawnedAt[i] = this.ctx.gameTime;
        const darknessCap = scaling
            ? scaling.maxUnits.base + Math.floor(scaling.maxUnits.perShare * share)
            : null;

        const maxUnits = evt.maxUnits;
        const unitCountByTeam: Record<string, number> | null =
            maxUnits != null
                ? this.ctx.units.reduce<Record<string, number>>((acc, u) => {
                      acc[u.teamId] = (acc[u.teamId] ?? 0) + 1;
                      return acc;
                  }, {})
                : null;

        const isOverCap = (teamId: string): boolean =>
            maxUnits != null && unitCountByTeam != null && unitCountByTeam[teamId] > maxUnits;

        for (const entry of this.resolveSpawnEntries(evt.spawns)) {
            const base = BASE_SPAWN_DEFS[entry.characterId];
            if (!base) continue;
            if (isOverCap(base.teamId)) continue;
            if (
                darknessCap != null &&
                this.ctx.units.filter((u) => u.isAlive() && u.characterId === entry.characterId).length >= darknessCap
            ) {
                continue;
            }

            const def = spawnWaveEntryToSpawnDefinition(base, entry, 'ai');
            const stats = resolveEnemySpawnStats({ ...base, ...entry });
            def.hp = Math.round(stats.hp * this.enemyHealthMultFor(base.teamId, entry.characterId));
            def.speed = stats.speed;
            if (evt.maxAliveOfKind != null) {
                const alive = this.ctx.units.filter((u) => u.isAlive() && u.characterId === entry.characterId).length;
                const room = evt.maxAliveOfKind - alive;
                if (room <= 0) continue;
                def.count = Math.min(def.count ?? 1, room);
            }

            if (maxUnits != null) {
                // Per-unit cap check: a burst can partially fulfill under a cap, so this cannot
                // be a single batched spawnUnit(..., def) call — each attempt is its own call.
                const attempts = def.count ?? 1;
                for (let n = 0; n < attempts; n++) {
                    if (isOverCap(base.teamId)) break;
                    const spawned = spawnUnit(this.ctx, { ...def, count: 1 }, undefined);
                    if (unitCountByTeam) unitCountByTeam[base.teamId] = (unitCountByTeam[base.teamId] ?? 0) + spawned.length;
                }
            } else {
                spawnUnit(this.ctx, def, undefined);
            }
        }
    }

    /** Run all victory checks (called periodically and before turns). */
    runVictoryChecks(): void {
        if (this.ctx.storyPauseActive) return;
        for (let i = 0; i < this.levelEvents.length; i++) {
            const evt = this.levelEvents[i];
            if (evt.type === 'victoryCheck') {
                if (this.ctx.roundNumber >= evt.trigger.afterRound) {
                    this.runVictoryCheck(i, evt);
                }
            }
        }
    }

    private runVictoryCheck(i: number, evt: LevelEventVictoryCheck): void {
        if (this.victoryFired) return;
        if (!this.victoryCheckFirstEmitDone.has(i)) {
            this.victoryCheckFirstEmitDone.add(i);
            if (evt.emittedMessage) this.emitMessage(evt.emittedMessage, evt.emittedByNpcId);
        }

        const allPass = evt.conditions.every((cond) => evaluateVictoryCondition(this.ctx, cond));
        if (allPass) this.declareVictory(evt.missionResult ?? 'victory');
    }

    /** End the battle in victory (once): victory checks and the `victory` trigger action both land here. */
    private declareVictory(missionResult: string): void {
        if (this.victoryFired) return;
        this.victoryFired = true;
        this.victorious = true;
        this.lastMissionResult = missionResult;
        this.onVictory?.(missionResult);
    }

    /** If all hero-team player units are dead, fire defeat once and pause. */
    runDefeatCheck(): void {
        if (this.ctx.storyPauseActive) return;
        if (this.defeatFired) return;
        // teamId === 'player' so a controlled enemy (e.g. wolf) does not block defeat.
        const hasAlivePlayer = this.ctx.units.some(
            (u) => u.teamId === 'player' && u.isPlayerControlled() && u.isAlive(),
        );
        if (!hasAlivePlayer) {
            this.defeatFired = true;
            this.defeated = true;
            this.onDefeat?.();
        }
    }

    toJSON(): {
        firedEventIndices: number[];
        victoryCheckFirstEmitDone: number[];
        continuousSpawnLastSpawnedAt: Record<string, number>;
        triggerState: SerializedTriggerState;
    } {
        return {
            triggerState: this.triggerManager.toJSON(),
            firedEventIndices: [...this.firedEventIndices],
            victoryCheckFirstEmitDone: [...this.victoryCheckFirstEmitDone],
            continuousSpawnLastSpawnedAt: Object.fromEntries(
                Object.entries(this.continuousSpawnLastSpawnedAt).map(([k, v]) => [k, v]),
            ),
        };
    }

    restoreFromJSON(data: {
        firedEventIndices?: number[];
        victoryCheckFirstEmitDone?: number[];
        continuousSpawnLastSpawnedAt?: Record<string, number>;
        triggerState?: SerializedTriggerState;
    }): void {
        this.triggerManager.restoreFromJSON(data.triggerState);
        if (Array.isArray(data.firedEventIndices)) {
            this.firedEventIndices = new Set(data.firedEventIndices);
        }
        if (Array.isArray(data.victoryCheckFirstEmitDone)) {
            this.victoryCheckFirstEmitDone = new Set(data.victoryCheckFirstEmitDone);
        }
        if (data.continuousSpawnLastSpawnedAt && typeof data.continuousSpawnLastSpawnedAt === 'object') {
            this.continuousSpawnLastSpawnedAt = { ...data.continuousSpawnLastSpawnedAt } as Record<number, number>;
        }
    }
}
