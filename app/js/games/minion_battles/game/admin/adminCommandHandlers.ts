/**
 * One handler per admin command kind (`adminCommandTypes.ts`). Called only by `applyAdminCommand`, after it
 * mixed the fingerprint and re-validated the command, so a handler may assume the targets it reads exist.
 *
 * Handlers are thin: each one composes engine building blocks rather than mutating state its own way.
 * - placement: `resolveSpawnPlacementPositions` with a `nearestOpenTo` placement (clicked point snapped to the
 *   nearest open tile, deterministic, no RNG);
 * - control: `NpcControlRegistry.takeControl` / `restoreControl`;
 * - summons: `spawnUnit` from the def's base spawn template;
 * - joins: `buildAdminJoinSpawnInput` + `spawnPlayerCharacterUnit` (the mission-start body);
 * - world modifiers: `WorldModifierManager.setDisabled` / `addModifier` with a named preset.
 *
 * Everything here runs at the same tick on every client (and in replays), so it must be deterministic and must
 * read only engine state and the normalized payload.
 */
import type { GameEngine } from '../GameEngine';
import type { Unit } from '../units/Unit';
import type { SpawnDefinition, SpawnPlacement } from '../units/spawning/spawnDefinition';
import type { WorldModifierDef } from '../../worldModifiers/types';
import type { AdminCommand, AdminCommandPayload, AdminWorldModifierPresetId, WorldPoint } from './adminCommandTypes';
import { resolveSpawnPlacementPositions } from '../units/spawning/spawnUnit';
import { enemySpawnDefToSpawnDefinition } from '../units/spawning/adapters';
import { getBaseSpawnDefs } from '../units/unit_defs/unitDef';
import { buildAdminJoinSpawnInput, spawnPlayerCharacterUnit } from '../../storylines/playerCharacterSpawn';
import { applyCharacterKeywordsAtMissionStart } from '../../research/applyCharacterKeywords';
import { darkSwarmModifier, gentleDayLightModifier, rainyStormModifier } from '../../worldModifiers/presets';

/** The world modifier presets an admin may add, by `AdminWorldModifierPresetId`. */
export const ADMIN_WORLD_MODIFIER_PRESETS: Record<AdminWorldModifierPresetId, () => WorldModifierDef> = {
    rainyStorm: () => rainyStormModifier(),
    darkSwarm: () => darkSwarmModifier(),
    gentleDayLight: () => gentleDayLightModifier(),
};

type CommandOf<K extends AdminCommand['kind']> = Extract<AdminCommand, { kind: K }>;

/** The clicked point as a placement: the nearest open tile to it (see `SpawnPlacement` `nearestOpenTo`). */
function nearestOpenTo(at: WorldPoint): Extract<SpawnPlacement, { kind: 'nearestOpenTo' }> {
    return { kind: 'nearestOpenTo', x: at.x, y: at.y };
}

function unitOf(engine: GameEngine, unitId: string): Unit | null {
    return engine.getUnit(unitId) ?? null;
}

function healUnit(engine: GameEngine, command: CommandOf<'healUnit'>): void {
    const unit = unitOf(engine, command.unitId);
    if (!unit) return;
    unit.hp = Math.max(unit.hp, unit.getEffectiveMaxHp());
}

/** Same semantics as the old debug kill: hp 0, inactive, `unit_died` with no killer (death behaviours fire). */
function killUnit(engine: GameEngine, command: CommandOf<'killUnit'>): void {
    const unit = unitOf(engine, command.unitId);
    if (!unit || !unit.active) return;
    unit.hp = 0;
    unit.active = false;
    engine.eventBus.emit('unit_died', { unitId: unit.id, killerUnitId: null });
}

function moveUnit(engine: GameEngine, command: CommandOf<'moveUnit'>): void {
    const unit = unitOf(engine, command.unitId);
    if (!unit) return;
    const [pos] = resolveSpawnPlacementPositions(engine, nearestOpenTo(command.at), 1);
    if (!pos) return;
    unit.x = pos.x;
    unit.y = pos.y;
    unit.clearMovement();
}

function takeControl(engine: GameEngine, command: CommandOf<'takeControl'>, issuerPlayerId: string): void {
    const unit = unitOf(engine, command.unitId);
    if (!unit) return;
    engine.npcControl.takeControl(unit, issuerPlayerId);
    // Orders queued for its previous owner (or its AI) no longer apply.
    engine.state.orderMgr.dropPendingOrdersForUnit(unit.id, 0);
}

function releaseControl(engine: GameEngine, command: CommandOf<'releaseControl'>): void {
    const unit = unitOf(engine, command.unitId);
    if (!unit) return;
    if (engine.npcControl.restoreControl(unit)) {
        engine.state.orderMgr.dropPendingOrdersForUnit(unit.id, 0);
    }
}

/**
 * Summon a unit def at the clicked point. Built from the def's base spawn template (abilities, AI tree, AI
 * settings, tags) when it has one, else a bare definition. The template's fixed `unitId` and `controlGroupId`
 * are dropped so repeat summons get fresh ids and no mission control group claims them.
 *
 * `control: 'issuer'` is "summon under AI, then take it over": the unit carries a control override, so the admin
 * can later `releaseControl` it back to its AI like any taken-over unit.
 */
function spawnUnitDef(engine: GameEngine, command: CommandOf<'spawnUnitDef'>, issuerPlayerId: string): void {
    const base = getBaseSpawnDefs()[command.characterId];
    const placement = nearestOpenTo(command.at);
    let def: SpawnDefinition;
    if (base) {
        const fromBase = enemySpawnDefToSpawnDefinition(base, 'ai');
        delete fromBase.unitId;
        delete fromBase.controlGroupId;
        def = { ...fromBase, teamId: command.teamId, placement };
    } else {
        def = { characterId: command.characterId, abilities: [], teamId: command.teamId, ownerId: 'ai', placement };
    }
    const spawned = engine.spawnUnit(def, 'adminSpawn');
    if (command.control !== 'issuer') return;
    for (const unit of spawned) {
        engine.npcControl.takeControl(unit, issuerPlayerId);
    }
}

/**
 * The issuer joins with one of their campaign characters (Design D5): full campaign loadout, full Hunger, no
 * prep or quest buffs, on team `player`. Research and knowledge are registered for the issuer first, as mission
 * start does before it spawns its heroes. No open tile near the click → nothing happens.
 */
function joinCharacter(engine: GameEngine, command: CommandOf<'joinCharacter'>, issuerPlayerId: string): void {
    const [pos] = resolveSpawnPlacementPositions(engine, nearestOpenTo(command.at), 1);
    if (!pos) return;
    const input = buildAdminJoinSpawnInput(command.character, issuerPlayerId, engine);
    engine.state.researchManager.setResearchForPlayer(issuerPlayerId, input.activeResearchTrees ?? {});
    const knowledgeKeys = command.character.knowledgeKeys ?? [];
    if (knowledgeKeys.length > 0) {
        const merged = [...(engine.playerKnowledgeKeysByPlayer[issuerPlayerId] ?? [])];
        for (const key of knowledgeKeys) {
            if (!merged.includes(key)) merged.push(key);
        }
        engine.playerKnowledgeKeysByPlayer = { ...engine.playerKnowledgeKeysByPlayer, [issuerPlayerId]: merged };
    }
    const result = spawnPlayerCharacterUnit(engine, input, pos, 'adminSpawn');
    applyCharacterKeywordsAtMissionStart(engine, [result]);
}

function setWorldModifierDisabled(engine: GameEngine, command: CommandOf<'setWorldModifierDisabled'>): void {
    engine.worldModifierManager.setDisabled(command.modifierId, command.disabled);
}

function addWorldModifier(engine: GameEngine, command: CommandOf<'addWorldModifier'>): void {
    engine.worldModifierManager.addModifier(ADMIN_WORLD_MODIFIER_PRESETS[command.presetId]());
}

/** Run the handler for the payload's kind. The payload must already be normalized and validated. */
export function dispatchAdminCommand(engine: GameEngine, payload: AdminCommandPayload): void {
    const { command, issuerPlayerId } = payload;
    switch (command.kind) {
        case 'joinCharacter':
            joinCharacter(engine, command, issuerPlayerId);
            return;
        case 'spawnUnitDef':
            spawnUnitDef(engine, command, issuerPlayerId);
            return;
        case 'takeControl':
            takeControl(engine, command, issuerPlayerId);
            return;
        case 'releaseControl':
            releaseControl(engine, command);
            return;
        case 'healUnit':
            healUnit(engine, command);
            return;
        case 'killUnit':
            killUnit(engine, command);
            return;
        case 'moveUnit':
            moveUnit(engine, command);
            return;
        case 'setWorldModifierDisabled':
            setWorldModifierDisabled(engine, command);
            return;
        case 'addWorldModifier':
            addWorldModifier(engine, command);
            return;
    }
}
