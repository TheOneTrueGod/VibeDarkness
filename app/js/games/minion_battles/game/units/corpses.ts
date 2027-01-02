/**
 * Corpses: the bodies some units leave behind when they die.
 *
 * A corpse is the dead `Unit` itself, kept in `UnitManager.corpses` and NOT in `UnitManager.units`, so ticks, AI,
 * collision, AoEs, damage, targeting and target limits skip it with no special cases. An ability only sees corpses
 * when its select `targetDef` says so (`targetLife`, see `abilities/targetPool.ts`).
 *
 * Who leaves one is def data (`UnitDefEntry.leavesCorpse`), resolved by {@link leavesCorpse}. Bodies are laid when
 * the engine drops dead units at the end of a tick ({@link layCorpses}), so a unit is never in both lists.
 * At most {@link MAX_NON_PLAYER_CORPSES} non-player corpses are kept: the oldest goes first. Only the state drops it
 * at once; `CorpseRenderer` fades the picture out on wall time, so it also plays during a pause plane.
 *
 * Entry points (also on `GameEngine` / `EngineContext`): `getCorpse`, `getCorpses`, `reviveCorpse`.
 */

import { createCcArmourState } from '../../crowdControl/ccArmourState';
import type { EngineContext } from '../EngineContext';
import type { EventBus } from '../EventBus';
import { LightSource } from '../lightSources/LightSource';
import type { Unit } from './Unit';
import { ensureEffectiveMaxHp } from './injury';
import { restoreSerializedUnit } from './restoreSerializedUnit';
import { addUnitStat } from './unitStatistics';
import { hasUnitTag, isCloneUnit, UnitTag } from './unitTag';
import { characterLeavesCorpse, PLAYER_CHARACTER_ID } from './unit_defs/unitDef';

/** Most non-player corpses kept at once. Player corpses never count and are never dropped. */
export const MAX_NON_PLAYER_CORPSES = 20;

export interface CorpseRecord {
    /** The dead unit, at the place it fell. */
    unit: Unit;
    diedAtGameTime: number;
    /** Lights the unit carried (they go out with it), serialized; relit when it is revived. */
    carriedLights: Record<string, unknown>[];
    /** How full its revive bar is, 0 to 1 (`proximityRevive.ts`). */
    reviveProgress: number;
}

export interface SerializedCorpseRecord {
    unit: Record<string, unknown>;
    diedAtGameTime: number;
    carriedLights?: Record<string, unknown>[];
    reviveProgress?: number;
}

export interface ReviveOptions {
    /** Health it comes back with, as a fraction of its effective max. Default 1. */
    hpFraction?: number;
    /** Exact health it comes back with, instead of `hpFraction`. Injury gives way if it leaves no room for this much. */
    hp?: number;
    /** Who brought it back. A player reviving a player is counted in both units' `statistics`. */
    sourceUnitId?: string | null;
}

/** What the corpse functions need from the unit manager (kept structural to avoid an import cycle). */
export interface CorpseHost {
    units: Unit[];
    /** Oldest first. */
    corpses: CorpseRecord[];
}

/**
 * Whether this unit leaves a body. Its def must opt in (darkness creatures never do); illusions, units on a
 * timer and units tagged `UnitTag.NoCorpse` (used up rather than killed) leave none.
 */
export function leavesCorpse(unit: Unit): boolean {
    return (
        characterLeavesCorpse(unit.characterId) &&
        !isCloneUnit(unit) &&
        !hasUnitTag(unit, UnitTag.NoCorpse) &&
        unit.ephemeralDespawnAtGameTime == null
    );
}

export function isPlayerCorpse(record: CorpseRecord): boolean {
    return record.unit.characterId === PLAYER_CHARACTER_ID;
}

/** Drop every inactive unit from `host.units`, keeping the bodies of those that leave one. */
export function layCorpses(host: CorpseHost, ctx: EngineContext): void {
    if (host.units.every((u) => u.active)) return;
    const fallen = host.units.filter((u) => !u.active && u.hp <= 0 && leavesCorpse(u));
    host.units = host.units.filter((u) => u.active);
    for (const unit of fallen) {
        clearCombatState(unit);
        host.corpses.push({
            unit,
            diedAtGameTime: ctx.gameTime,
            carriedLights: (ctx.lightSources ?? [])
                .filter((ls) => ls.followUnitId === unit.id && ls.extinguishWithFollowedUnit)
                .map((ls) => ls.toJSON()),
            reviveProgress: 0,
        });
    }
    if (fallen.length > 0) enforceCorpseLimit(host, ctx.eventBus);
}

function enforceCorpseLimit(host: CorpseHost, eventBus: EventBus): void {
    let excess = host.corpses.filter((r) => !isPlayerCorpse(r)).length - MAX_NON_PLAYER_CORPSES;
    if (excess <= 0) return;
    host.corpses = host.corpses.filter((record) => {
        if (excess <= 0 || isPlayerCorpse(record)) return true;
        excess--;
        record.unit.detachAllResources(eventBus);
        return false;
    });
}

/**
 * Bring the original unit back where its corpse lies and emit `unit_revived`. It keeps its id, abilities and
 * their uses, resources, injuries and statistics; casts, buffs and forced movement ended with its death. Returns the unit, or
 * undefined when `unitId` has no corpse. Setting its health is not a heal (no `unit_healed`).
 */
export function reviveCorpseFrom(
    host: CorpseHost,
    ctx: EngineContext,
    unitId: string,
    opts: ReviveOptions = {},
): Unit | undefined {
    const idx = host.corpses.findIndex((r) => r.unit.id === unitId);
    if (idx < 0) return undefined;
    const [record] = host.corpses.splice(idx, 1);
    const unit = record!.unit;
    unit.active = true;
    if (opts.hp !== undefined) ensureEffectiveMaxHp(unit, opts.hp);
    unit.hp = opts.hp ?? Math.max(1, Math.round(unit.getEffectiveMaxHp() * (opts.hpFraction ?? 1)));
    // Its clock stood still while it was dead; the next tick starts it again at the current time.
    unit.localClockActive = false;
    host.units.push(unit);
    for (const light of record!.carriedLights) {
        const ls = LightSource.fromJSON(light);
        ls.active = true;
        ls.x = unit.x;
        ls.y = unit.y;
        ctx.addLightSource(ls);
    }
    countRevive(unit, opts.sourceUnitId ? ctx.getUnit(opts.sourceUnitId) : undefined);
    ctx.eventBus.emit('unit_revived', {
        unitId: unit.id,
        sourceUnitId: opts.sourceUnitId ?? null,
        x: unit.x,
        y: unit.y,
    });
    return unit;
}

function countRevive(revived: Unit, reviver: Unit | undefined): void {
    if (revived.characterId !== PLAYER_CHARACTER_ID) return;
    addUnitStat(revived, 'timesRevived');
    if (reviver?.characterId === PLAYER_CHARACTER_ID) addUnitStat(reviver, 'playersRevived');
}

/** Forget everything the unit was in the middle of when it died. */
function clearCombatState(unit: Unit): void {
    unit.activeAbilities = [];
    unit.activeCastBehaviours.clear();
    unit.activeTimingEmitters.clear();
    unit.castBehavioursNeedRehydrate = false;
    unit.abilityNote = null;
    unit.animation = null;
    unit.buffs = [];
    unit.pendingFrozenHits = [];
    unit.ccArmour = createCcArmourState();
    unit.reactionPending = undefined;
    unit.waitMinEndTime = null;
    unit.waitMaxEndTime = null;
    unit.waitAbilityMode = null;

    unit.clearMovement();
    unit.movementPaused = false;
    unit.tacticalPlan = null;
    unit.pendingInterrupts.clear();
    unit.pathInvalidated = true;
    unit.shoveFromCell = undefined;

    unit.knockback = null;
    unit.nudge = null;
    unit.hoverFlight = null;
    unit.pendingDeath = null;
    unit.controlled = false;
    unit.controlledUntilTime = null;
    unit.controlledSlingshotDir = null;
    unit.wallStuckTime = 0;
    unit.wallEntryPoint = null;
    unit.terrainHazard = null;
    unit.spawnTimer = 0;
    unit.growAnimTimer = 0;
    unit.timeDebt = 0;

    unit.corruptionProgress = 0;
    unit.crystalCorruptionProgress = 0;
    unit.darknessDamageProcCount = 0;
    unit.darknessStrikeElapsed = null;
}

export function serializeCorpses(records: readonly CorpseRecord[], currentGameTick: number): SerializedCorpseRecord[] {
    return records.map((r) => ({
        unit: r.unit.toJSON(currentGameTick),
        diedAtGameTime: r.diedAtGameTime,
        ...(r.carriedLights.length > 0 ? { carriedLights: r.carriedLights.map((l) => ({ ...l })) } : {}),
        ...(r.reviveProgress > 0 ? { reviveProgress: r.reviveProgress } : {}),
    }));
}

export function restoreCorpses(
    data: readonly SerializedCorpseRecord[] | undefined,
    eventBus: EventBus,
    currentGameTick: number,
    ctx?: EngineContext,
): CorpseRecord[] {
    return (data ?? []).map((d) => ({
        unit: restoreSerializedUnit(d.unit, eventBus, currentGameTick, ctx),
        diedAtGameTime: d.diedAtGameTime,
        carriedLights: (d.carriedLights ?? []).map((l) => ({ ...l })),
        reviveProgress: d.reviveProgress ?? 0,
    }));
}
