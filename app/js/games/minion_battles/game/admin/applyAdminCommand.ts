/**
 * The single engine entry point for admin commands (Design D2 of `docs/plans/admin-join-in-progress.md`).
 *
 * An admin command reaches the engine as an order row (`adminCommandTypes.ts`): `OrderManager.queueOrder` routes
 * it, and `GameEngine.tickApplyScheduledOrders` applies the rows due on a tick, sorted by `commandId`, before the
 * unit orders of that tick. The network layer (host at a pause plane) decides the tick; every client, refresh
 * and replay then applies it on that same tick through this function.
 *
 * Determinism rules:
 * - the payload is read only through `adminCommandOf` (normalized copy, identical on every client);
 * - the fingerprint mixes only the kind code and `hashString32(commandId)`, ALWAYS, even when the command turns out
 *   to be a no-op, so every client's hash moves the same way;
 * - validation reads engine state only, so every client accepts or ignores a command alike.
 */
import type { GameEngine } from '../GameEngine';
import { FingerprintEvent } from '../Fingerprint';
import { getEnemyUnitDefIds } from '../units/unit_defs/unitDef';
import {
    ADMIN_COMMAND_KIND_CODES,
    ADMIN_WORLD_MODIFIER_PRESET_IDS,
    adminCommandOf,
    type AdminCommandPayload,
    type AdminCommandVerdict,
    type WorldPoint,
} from './adminCommandTypes';
import { dispatchAdminCommand } from './adminCommandHandlers';

/** Normalized copy of a payload, or null when malformed. */
function normalizePayload(payload: AdminCommandPayload): AdminCommandPayload | null {
    return adminCommandOf({ adminCommand: payload });
}

function reject(reason: string): AdminCommandVerdict {
    return { ok: false, reason };
}

function isInWorld(engine: GameEngine, at: WorldPoint): boolean {
    return at.x >= 0 && at.y >= 0 && at.x <= engine.getWorldWidth() && at.y <= engine.getWorldHeight();
}

/** Living (alive and active) unit check; `unknown_unit` / `unit_dead` otherwise. */
function checkLivingUnit(engine: GameEngine, unitId: string): AdminCommandVerdict {
    const unit = engine.getUnit(unitId);
    if (!unit) return reject('unknown_unit');
    if (!unit.isAlive()) return reject('unit_dead');
    return { ok: true };
}

/**
 * Whether the command can apply to this engine's state right now. Pure and state-only: the host uses it to decide
 * a request, and `applyAdminCommand` re-checks it on every client at the apply tick.
 */
export function validateAdminCommand(engine: GameEngine, payload: AdminCommandPayload): AdminCommandVerdict {
    const normalized = normalizePayload(payload);
    if (!normalized) return reject('malformed');
    const { command } = normalized;
    switch (command.kind) {
        case 'joinCharacter': {
            if (command.character.name.trim().length === 0) return reject('missing_name');
            if (command.character.portraitId.trim().length === 0) return reject('missing_portrait');
            return isInWorld(engine, command.at) ? { ok: true } : reject('out_of_bounds');
        }
        case 'spawnUnitDef': {
            if (!getEnemyUnitDefIds().some((id) => id === command.characterId)) return reject('unknown_unit_def');
            return isInWorld(engine, command.at) ? { ok: true } : reject('out_of_bounds');
        }
        case 'takeControl':
        case 'healUnit':
        case 'killUnit':
            return checkLivingUnit(engine, command.unitId);
        case 'moveUnit': {
            const living = checkLivingUnit(engine, command.unitId);
            if (!living.ok) return living;
            return isInWorld(engine, command.at) ? { ok: true } : reject('out_of_bounds');
        }
        case 'releaseControl': {
            if (!engine.getUnit(command.unitId)) return reject('unknown_unit');
            return engine.npcControl.getControlOverride(command.unitId) ? { ok: true } : reject('not_taken_over');
        }
        case 'setWorldModifierDisabled': {
            const exists = engine
                .getWorldModifiersDebugSnapshot()
                .some((entry) => entry.id === command.modifierId);
            return exists ? { ok: true } : reject('unknown_modifier');
        }
        case 'addWorldModifier':
            return ADMIN_WORLD_MODIFIER_PRESET_IDS.includes(command.presetId) ? { ok: true } : reject('unknown_preset');
    }
}

/**
 * Apply one admin command to the engine. Always mixes `ADMIN_STATE_CHANGE` (kind code, commandId hash) and records
 * the command as applied; then re-validates and, when valid, runs the kind's handler. Returns whether the handler
 * ran. A malformed payload mixes kind code 0 and changes nothing else.
 */
export function applyAdminCommand(engine: GameEngine, payload: AdminCommandPayload): boolean {
    const normalized = normalizePayload(payload);
    const rawCommandId = typeof payload?.commandId === 'string' ? payload.commandId : '';
    if (!normalized) {
        engine.mixRuntimeFingerprint(FingerprintEvent.ADMIN_STATE_CHANGE, 0, engine.hashString32(rawCommandId));
        return false;
    }
    const { commandId, command } = normalized;
    engine.mixRuntimeFingerprint(
        FingerprintEvent.ADMIN_STATE_CHANGE,
        ADMIN_COMMAND_KIND_CODES[command.kind],
        engine.hashString32(commandId),
    );
    engine.state.orderMgr.recordAppliedAdminCommand(commandId);
    const verdict = validateAdminCommand(engine, normalized);
    if (!verdict.ok) {
        console.warn(`[applyAdminCommand] ${commandId} (${command.kind}) ignored: ${verdict.reason}`);
        return false;
    }
    dispatchAdminCommand(engine, normalized);
    return true;
}
