import { unitStatisticsFromJSON } from './unitStatistics';
import type { Unit } from './Unit';
import type { AbilitySource } from '../../abilities/abilitySources';
import type { EventBus } from '../EventBus';
import type { AbilityModifier } from '../../../../researchTrees/types';
import type { ActiveAbility } from '../types';
import type { AbilityNote } from '../AbilityNote';
import type { BuffSerialized } from '../../buffs/Buff';
import { buffFromJSON } from '../../buffs/buffRegistry';
import { parseUnitTagsFromJSON } from './unitTag';
import { PLAYER_CHARACTER_ID } from './unit_defs/unitDef';
import { deserializeTacticalPlan } from './unitAI/plans/planUtils';
import type { SerializedTacticalPlan } from './unitAI/plans/types';
import type { AISettings, KnockbackSource, KnockbackState, NudgeState, UnitAbilityRuntimeState } from './unitTypes';
import type { UnitAIContext } from './unitAI/contextTypes';
import { applyUnitComponentsFromJSON } from './components/unitComponent';
import { applyCcArmourStateFromJSON } from '../../crowdControl/ccArmourState';
import { hoverFlightFromJSON } from './hoverFlight';
import type { PendingDeath } from './pendingDeath';
import { deserializeCastBehaviourPayloads, deserializeSetupFiredBehaviourKeys } from './castBehaviourStateSerialization';
import type { PendingFrozenHit } from './unitDamage';
import type { DamageTakenMultiplier, FlatDamageReduction } from './flatDamageReduction';
import type { SteerAxis, SteerDirection } from '../realtime/realtimeTypes';
import type { HeldConjuredWeaponState } from '../conjuredWeapons/registry';
import { readActorAnimation } from '../animation/actorAnimation';
import type { UnitTerrainHazardState } from '../terrainHazards/drowning';
import type { UnitLastTile } from '../terrainEffects/tileTransitions';
import { parseSenseGrantsFromJSON } from '../visibility/senses';
import { TERRAIN_PROPERTIES, type TerrainAccessId } from '../../terrain/TerrainType';

/** Every `TerrainProperties.access` gate, so unknown ids in a checkpoint are dropped. */
const KNOWN_TERRAIN_ACCESS_IDS: ReadonlySet<string> = new Set(
    Object.values(TERRAIN_PROPERTIES).flatMap((p) => (p.access ? [p.access] : [])),
);

function parseTerrainAccessFromJSON(raw: unknown): Set<TerrainAccessId> {
    if (!Array.isArray(raw)) return new Set();
    return new Set(raw.filter((id): id is TerrainAccessId => typeof id === 'string' && KNOWN_TERRAIN_ACCESS_IDS.has(id)));
}

/** Old unit.characterId values for player units before unified `player` id. */
const LEGACY_PLAYER_CHARACTER_IDS = new Set([
    'warrior', 'mage', 'ranger', 'healer', 'rogue', 'necromancer',
]);

export function normalizeLegacyUnitIdentity(data: Record<string, unknown>): { characterId: string; portraitId: string | undefined } {
    const ownerId = data.ownerId as string;
    let characterId = data.characterId as string;
    let portraitId = data.portraitId as string | undefined;
    if (LEGACY_PLAYER_CHARACTER_IDS.has(characterId) && ownerId !== 'ai') {
        portraitId = portraitId ?? characterId;
        characterId = PLAYER_CHARACTER_ID;
    }
    if (characterId === PLAYER_CHARACTER_ID && ownerId !== 'ai' && (portraitId === undefined || portraitId === '')) {
        portraitId = 'warrior';
    }
    return { characterId, portraitId };
}

export function applySerializedUnitState(unit: Unit, data: Record<string, unknown>, _eventBus: EventBus, currentGameTick: number): void {
    unit.active = data.active as boolean;
    unit.stackSize = (data.stackSize as number | undefined) ?? 1;
    if (data.ephemeralDespawnAtGameTime != null) {
        unit.ephemeralDespawnAtGameTime = data.ephemeralDespawnAtGameTime as number;
    }
    unit.ephemeralExpiryPolicy = data.ephemeralExpiryPolicy === 'finishCast' ? 'finishCast' : 'immediate';
    applyUnitComponentsFromJSON(unit, data);
    if (typeof data.invulnerabilityGenerations === 'number') {
        unit.invulnerabilityGenerations = data.invulnerabilityGenerations;
    }

    // Restore movement
    const movementData = data.movement as {
        path: NonNullable<Unit['movement']>['path'];
        targetUnitId: string | undefined;
        targetPixel?: { x: number; y: number };
        pathfindingTick: number;
        navEpoch?: number;
        stopRange?: number;
    } | null;
    if (movementData && movementData.path && movementData.path.length > 0) {
        unit.movement = {
            path: movementData.path.map((p) => ({ ...p })),
            targetUnitId: movementData.targetUnitId,
            targetPixel: movementData.targetPixel ? { ...movementData.targetPixel } : undefined,
            pathfindingTick: movementData.pathfindingTick,
            ...(movementData.navEpoch !== undefined ? { navEpoch: movementData.navEpoch } : {}),
            ...(movementData.stopRange !== undefined ? { stopRange: movementData.stopRange } : {}),
        };
    }

    const walkIntentData = data.walkIntent as {
        dest: { col: number; row: number };
        issuedTick?: number;
        targetUnitId?: string;
        targetPixel?: { x: number; y: number };
        stopRange?: number;
        managed?: boolean;
        pace?: number;
    } | null | undefined;
    if (walkIntentData?.dest) {
        unit.walkIntent = {
            dest: { ...walkIntentData.dest },
            ...(typeof walkIntentData.issuedTick === 'number' ? { issuedTick: walkIntentData.issuedTick } : {}),
            ...(walkIntentData.targetUnitId !== undefined ? { targetUnitId: walkIntentData.targetUnitId } : {}),
            ...(walkIntentData.targetPixel ? { targetPixel: { ...walkIntentData.targetPixel } } : {}),
            ...(walkIntentData.stopRange !== undefined ? { stopRange: walkIntentData.stopRange } : {}),
            ...(walkIntentData.managed ? { managed: true } : {}),
            ...(walkIntentData.pace !== undefined ? { pace: walkIntentData.pace } : {}),
        };
    } else if (unit.movement && unit.movement.path.length > 0) {
        // Legacy checkpoints: derive intent from live path.
        const last = unit.movement.path[unit.movement.path.length - 1]!;
        unit.walkIntent = {
            dest: { col: last.col, row: last.row },
            ...(unit.movement.targetUnitId !== undefined ? { targetUnitId: unit.movement.targetUnitId } : {}),
            ...(unit.movement.targetPixel ? { targetPixel: { ...unit.movement.targetPixel } } : {}),
            ...(unit.movement.stopRange !== undefined ? { stopRange: unit.movement.stopRange } : {}),
        };
    } else {
        unit.walkIntent = null;
    }

    unit.steer = parseSteer(data.steer);

    const heading = data.lastMoveHeading as { x?: unknown; y?: unknown } | undefined;
    unit.lastMoveHeading =
        heading && typeof heading.x === 'number' && typeof heading.y === 'number' ? { x: heading.x, y: heading.y } : null;

    // Radius resolves from the unit def; only explicit overrides are serialized.
    // Legacy `data.radius` (pre-migration checkpoints) is intentionally ignored so def changes propagate.
    unit.radiusOverride = typeof data.radiusOverride === 'number' ? data.radiusOverride : undefined;
    unit.aiSettings = (data.aiSettings as AISettings | null) ?? null;
    // Legacy `data.pathfindingRetriggerOffset` (pre-Step10 checkpoints) is tolerated but ignored.
    unit.pathInvalidated = (data.pathInvalidated as boolean) ?? false;
    unit.nextRepathTick = (data.nextRepathTick as number) ?? 0;
    unit.pathFailedEpoch = (data.pathFailedEpoch as number | null) ?? null;
    const rawCtx = JSON.parse(JSON.stringify(data.aiContext ?? {})) as Record<string, unknown>;
    if (rawCtx.unitAINodeId !== undefined) { rawCtx.aiState = rawCtx.unitAINodeId; delete rawCtx.unitAINodeId; }
    if (rawCtx.aiTargetUnitId !== undefined) { rawCtx.targetUnitId = rawCtx.aiTargetUnitId; delete rawCtx.aiTargetUnitId; }
    unit.aiContext = rawCtx as UnitAIContext;
    unit.unitAITreeId = (data.unitAITreeId as string) ?? 'hunt';
    unit.moveJitter = (data.moveJitter as number) ?? 0;
    unit.spawnTimer = (data.spawnTimer as number | undefined) ?? 0;
    const hazard = data.terrainHazard as UnitTerrainHazardState | undefined;
    unit.terrainHazard = hazard ? { ...hazard } : null;
    const lastTile = data.lastTile as UnitLastTile | undefined;
    unit.lastTile = lastTile ? { ...lastTile } : null;
    unit.growAnimTimer = (data.growAnimTimer as number | undefined) ?? 0;
    unit.waitMinEndTime = (data.waitMinEndTime as number | null) ?? null;
    unit.waitMaxEndTime = (data.waitMaxEndTime as number | null) ?? null;
    unit.waitAbilityMode = (data.waitAbilityMode as string | null) ?? null;
    const reactionPending = data.reactionPending as { abilityId?: unknown; casterId?: unknown } | undefined;
    unit.reactionPending =
        reactionPending && typeof reactionPending.abilityId === 'string' && typeof reactionPending.casterId === 'string'
            ? { abilityId: reactionPending.abilityId, casterId: reactionPending.casterId }
            : undefined;
    unit.movementPaused = (data.movementPaused as boolean | undefined) ?? false;
    applyCcArmourStateFromJSON(unit, data);
    unit.corruptionProgress = Math.max(0, Math.min(1, (data.corruptionProgress as number) ?? 0));
    unit.crystalCorruptionProgress = Math.max(0, Math.min(1, (data.crystalCorruptionProgress as number) ?? 0));
    unit.darknessDamageProcCount = Math.max(0, Math.floor((data.darknessDamageProcCount as number) ?? 0));
    unit.darknessStrikeElapsed = typeof data.darknessStrikeElapsed === 'number' && data.darknessStrikeElapsed >= 0
        ? data.darknessStrikeElapsed
        : null;
    unit.hpInjury = Math.max(0, (data.hpInjury as number) ?? 0);
    unit.hungerPenalty = Math.max(0, (data.hungerPenalty as number) ?? 0);
    unit.statistics = unitStatisticsFromJSON(data.statistics);
    const kb = data.knockback as KnockbackState | null;
    if (kb && typeof kb.knockbackElapsed === 'number') {
        unit.knockback = {
            knockbackVector: { ...(kb.knockbackVector as { x: number; y: number }) },
            knockbackAirTime: kb.knockbackAirTime as number,
            knockbackSlideTime: kb.knockbackSlideTime as number,
            knockbackSource: { ...(kb.knockbackSource as KnockbackSource) },
            knockbackElapsed: kb.knockbackElapsed,
            ...(kb.passThroughTerrain ? { passThroughTerrain: true } : {}),
            ...(kb.collideWithUnits ? { collideWithUnits: true } : {}),
            ...(kb.bounceOffTerrain ? { bounceOffTerrain: true } : {}),
            ...(kb.iFramesWhileAirborne ? { iFramesWhileAirborne: true } : {}),
            ...(kb.gridPush ? { gridPush: { ...kb.gridPush } } : {}),
            ...(typeof kb.unitCollisionStartFraction === 'number' && kb.unitCollisionStartFraction > 0
                ? { unitCollisionStartFraction: kb.unitCollisionStartFraction }
                : {}),
        };
    }
    unit.hoverFlight = hoverFlightFromJSON(data.hoverFlight);
    const pendingDeath = data.pendingDeath as PendingDeath | undefined;
    unit.pendingDeath = pendingDeath ? { killerUnitId: pendingDeath.killerUnitId ?? null } : null;
    const ng = data.nudge as NudgeState | null;
    if (ng && typeof ng.nudgeElapsed === 'number') {
        unit.nudge = {
            nudgeVector: { ...(ng.nudgeVector as { x: number; y: number }) },
            nudgeDuration: ng.nudgeDuration as number,
            nudgeElapsed: ng.nudgeElapsed,
        };
    }
    unit.wallStuckTime = typeof data.wallStuckTime === 'number' ? data.wallStuckTime : 0;
    unit.pushedSinceAiPhase = data.pushedSinceAiPhase === true;
    unit.activeAbilities = ((data.activeAbilities as ActiveAbility[]) ?? []).map(({ decisionPointConsumed, ...a }) => ({
        ...a,
        // Only `true` is meaningful (and the only value `unitToJSON` writes); anything else is dropped.
        ...(decisionPointConsumed === true ? { decisionPointConsumed: true } : {}),
        targets: a.targets.map((t) => ({ ...t })),
        castPayload:
            a.castPayload !== undefined
                ? JSON.parse(JSON.stringify(a.castPayload)) as unknown
                : undefined,
        ...(a.conditionalCancelTagFilter !== undefined
            ? { conditionalCancelTagFilter: [...a.conditionalCancelTagFilter] }
            : {}),
        ...(a.conditionalCancelFollowUp !== undefined
            ? { conditionalCancelFollowUp: a.conditionalCancelFollowUp }
            : {}),
        ...(a.comboCount !== undefined ? { comboCount: a.comboCount } : {}),
        ...(a.comboChainIds !== undefined ? { comboChainIds: [...a.comboChainIds] } : {}),
        ...(a.missingSelectLabels !== undefined ? { missingSelectLabels: [...a.missingSelectLabels] } : {}),
        ...(a.movementByLabel !== undefined
            ? { movementByLabel: JSON.parse(JSON.stringify(a.movementByLabel)) as typeof a.movementByLabel }
            : {}),
        castBehaviourPayloads: deserializeCastBehaviourPayloads((a as { castBehaviourPayloads?: unknown }).castBehaviourPayloads),
        setupFiredBehaviourKeys: deserializeSetupFiredBehaviourKeys((a as { setupFiredBehaviourKeys?: unknown }).setupFiredBehaviourKeys),
    }));
    // `activeCastBehaviours` is runtime-only; the first tick after restore rebuilds the records of
    // sustained behaviours that were mid-window (rehydrateSustainedCastBehaviours).
    unit.castBehavioursNeedRehydrate = unit.activeAbilities.length > 0;
    unit.abilityNote = data.abilityNote != null
        ? JSON.parse(JSON.stringify(data.abilityNote)) as AbilityNote
        : null;

    const buffsData = (data.buffs as BuffSerialized[] | undefined) ?? [];
    unit.buffs = buffsData.map((b) => buffFromJSON(b));
    unit.senseGrants = parseSenseGrantsFromJSON(data.senseGrants);
    unit.terrainAccess = parseTerrainAccessFromJSON(data.terrainAccess);
    if (typeof data.localTime === 'number') {
        unit.localTime = data.localTime;
        unit.localClockActive = true;
    }
    unit.timeDebt = typeof data.timeDebt === 'number' ? data.timeDebt : 0;
    unit.localFrozen = data.localFrozen === true;
    unit.frozenHitPolicyFromStop =
        data.frozenHitPolicyFromStop === 'immediate' || data.frozenHitPolicyFromStop === 'onResume'
            ? data.frozenHitPolicyFromStop
            : undefined;
    unit.pendingFrozenHits = Array.isArray(data.pendingFrozenHits)
        ? (data.pendingFrozenHits as PendingFrozenHit[]).map((h) => ({ ...h }))
        : [];
    unit.flatDamageReductions = Array.isArray(data.flatDamageReductions)
        ? (data.flatDamageReductions as FlatDamageReduction[]).map((r) => ({ ...r }))
        : [];
    unit.damageTakenMultipliers = Array.isArray(data.damageTakenMultipliers)
        ? (data.damageTakenMultipliers as DamageTakenMultiplier[]).map((m) => ({ ...m }))
        : [];
    unit.tags = parseUnitTagsFromJSON(data.tags);
    unit.lockedAbilityModes = parseLockedAbilityModes(data.lockedAbilityModes);
    unit.weaponAbilityIds = Array.isArray(data.weaponAbilityIds)
        ? (data.weaponAbilityIds as unknown[]).filter((id): id is string => typeof id === 'string')
        : [];
    unit.abilitySources = parseAbilitySources(data.abilitySources);
    unit.equippedItemIds = Array.isArray(data.equippedItemIds)
        ? (data.equippedItemIds as unknown[]).filter((id): id is string => typeof id === 'string')
        : [];
    unit.heldConjuredWeapons = parseHeldConjuredWeapons(data.heldConjuredWeapons, data.heldConjuredWeapon);
    if (data.controllable === false) {
        unit.controllable = false;
    }
    if (typeof data.controlGroupId === 'string') {
        unit.controlGroupId = data.controlGroupId;
    }
    const runtimeData = (data.abilityRuntime as Record<string, UnitAbilityRuntimeState> | undefined) ?? {};
    unit.abilityRuntime = Object.fromEntries(
        Object.entries(runtimeData).map(([abilityId, runtime]) => [
            abilityId,
            {
                currentUses: runtime.currentUses,
                maxUses: runtime.maxUses,
                recoveryChargesByType: { ...(runtime.recoveryChargesByType ?? {}) },
                ...(runtime.recoveryElapsed ? { recoveryElapsed: runtime.recoveryElapsed } : {}),
                active: (runtime as any).active ?? true,          // default true for old snapshots
                replacedAbilityId: (runtime as any).replacedAbilityId ?? null,
                ...(typeof runtime.passiveFires === 'number'
                    ? { passiveFires: runtime.passiveFires, passiveFiresRound: runtime.passiveFiresRound ?? 0 }
                    : {}),
            },
        ]),
    );
    unit.abilityModifiers = (data.abilityModifiers as Record<string, AbilityModifier> | undefined) ?? {};
    unit.animation = readActorAnimation(data.animation);

    const wep = data.wallEntryPoint as { x?: number; y?: number } | undefined;
    if (wep != null && typeof wep.x === 'number' && typeof wep.y === 'number') {
        unit.wallEntryPoint = { x: wep.x, y: wep.y };
    }

    if (data.tacticalPlan) {
        unit.tacticalPlan = deserializeTacticalPlan(
            data.tacticalPlan as SerializedTacticalPlan,
            currentGameTick,
        );
    }

    // Resources are reattached by the unit subclass factory
}

/** Drops malformed entries. */
function parseAbilitySources(raw: unknown): AbilitySource[] {
    if (!Array.isArray(raw)) return [];
    const out: AbilitySource[] = [];
    for (const entry of raw as unknown[]) {
        if (!entry || typeof entry !== 'object') continue;
        const { abilityId, slot, itemId } = entry as Record<string, unknown>;
        if (typeof abilityId !== 'string') continue;
        if (slot !== 'weapon' && slot !== 'utility') continue;
        if (itemId !== null && typeof itemId !== 'string') continue;
        out.push({ abilityId, slot, itemId });
    }
    return out;
}

function parseSteer(raw: unknown): SteerDirection | null {
    if (raw == null || typeof raw !== 'object') return null;
    const { x, y } = raw as { x?: unknown; y?: unknown };
    const isAxis = (v: unknown): v is SteerAxis => v === -1 || v === 0 || v === 1;
    if (!isAxis(x) || !isAxis(y) || (x === 0 && y === 0)) return null;
    return { x, y };
}

/** `heldConjuredWeapons` list; an older save's single `heldConjuredWeapon` becomes a one-entry list. */
function parseHeldConjuredWeapons(list: unknown, legacySingle: unknown): HeldConjuredWeaponState[] {
    const raw = Array.isArray(list) ? list : [legacySingle];
    const out: HeldConjuredWeaponState[] = [];
    for (const entry of raw) {
        const held = parseHeldConjuredWeapon(entry);
        if (held && !out.some((h) => h.defId === held.defId)) out.push(held);
    }
    return out;
}

function parseHeldConjuredWeapon(raw: unknown): HeldConjuredWeaponState | null {
    if (raw == null || typeof raw !== 'object') return null;
    const rec = raw as { defId?: unknown; stowedAbilityIds?: unknown };
    if (typeof rec.defId !== 'string') return null;
    const stowedAbilityIds = Array.isArray(rec.stowedAbilityIds)
        ? rec.stowedAbilityIds.filter((id): id is string => typeof id === 'string')
        : [];
    return { defId: rec.defId, stowedAbilityIds };
}

function parseLockedAbilityModes(raw: unknown): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    if (raw === null || typeof raw !== 'object') return out;
    for (const [abilityId, modes] of Object.entries(raw as Record<string, unknown>)) {
        if (!Array.isArray(modes)) continue;
        out[abilityId] = modes.filter((m): m is string => typeof m === 'string');
    }
    return out;
}
