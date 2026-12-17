/**
 * Admin commands: sync-safe admin actions (join a battle, summon, take over a unit, heal/kill/move, world modifiers).
 *
 * An admin command rides the SAME order stream the engine replays (`pending_orders` -> `applied_orders`), as an order
 * row whose `adminCommand` field is set (see `docs/plans/admin-join-in-progress.md`, D1). It is never an ordinary unit
 * order: `OrderManager.queueOrder` routes it to the admin apply path, and the server keys it by `admin:<commandId>`.
 *
 * Leaf module: type-only imports of engine types, no UI or network code.
 *
 * Determinism: PHP decodes JSON objects into associative arrays, so an empty object `{}` returns as `[]`. Every
 * consumer must read a payload ONLY through {@link adminCommandOf}, which returns a normalized deep copy.
 */
import type { BattleOrder } from '../types';
import type { TeamId } from '../teams';

export interface WorldPoint {
    x: number;
    y: number;
}

/** Everything needed to build the admin's character on every client. Self-contained: peers cannot fetch it. */
export interface AdminCharacterSnapshot {
    characterId: string;
    name: string;
    portraitId: string;
    /** Campaign equipment item ids (not a quest-run snapshot). */
    equippedItemIds: string[];
    /** RAW research (`CampaignCharacterData.researchTrees`); the spawn filters it to active research. */
    researchTrees: Record<string, string[]>;
    researchNodeLevels?: Record<string, Record<string, number>>;
    /** Account knowledge keys the engine reads (e.g. Reactions). Optional. */
    knowledgeKeys?: string[];
}

/** Keys of `worldModifiers/presets` the admin may add. */
export type AdminWorldModifierPresetId = 'rainyStorm' | 'darkSwarm' | 'gentleDayLight';

export const ADMIN_WORLD_MODIFIER_PRESET_IDS: readonly AdminWorldModifierPresetId[] = [
    'rainyStorm',
    'darkSwarm',
    'gentleDayLight',
];

export type AdminCommand =
    | { kind: 'joinCharacter'; character: AdminCharacterSnapshot; at: WorldPoint }
    | { kind: 'spawnUnitDef'; characterId: string; teamId: TeamId; at: WorldPoint; control: 'issuer' | 'ai' }
    | { kind: 'takeControl'; unitId: string }
    | { kind: 'releaseControl'; unitId: string }
    | { kind: 'healUnit'; unitId: string }
    | { kind: 'killUnit'; unitId: string }
    | { kind: 'moveUnit'; unitId: string; at: WorldPoint }
    | { kind: 'setWorldModifierDisabled'; modifierId: string; disabled: boolean }
    | { kind: 'addWorldModifier'; presetId: AdminWorldModifierPresetId };

export type AdminCommandKind = AdminCommand['kind'];

/** Stable small ints mixed into the fingerprint (never reorder; append only). */
export const ADMIN_COMMAND_KIND_CODES: Record<AdminCommandKind, number> = {
    joinCharacter: 1,
    spawnUnitDef: 2,
    takeControl: 3,
    releaseControl: 4,
    healUnit: 5,
    killUnit: 6,
    moveUnit: 7,
    setWorldModifierDisabled: 8,
    addWorldModifier: 9,
};

export const ADMIN_COMMAND_ID_PATTERN = /^[A-Za-z0-9_-]{1,80}$/;

export interface AdminCommandPayload {
    /** Matches {@link ADMIN_COMMAND_ID_PATTERN}, e.g. `adm_<playerId>_<base36 ms>_<seq>`. */
    commandId: string;
    /** The admin; equals the wire row's playerId. */
    issuerPlayerId: string;
    command: AdminCommand;
}

/** Result of re-validating a command against engine state (state-only, so every client decides the same). */
export type AdminCommandVerdict = { ok: true } | { ok: false; reason: string };

export const ADMIN_COMMAND_ABILITY_ID = 'admin_command';
export const ADMIN_ORDER_UNIT_PREFIX = 'admin:';

/** The order row: unitId is `admin:<commandId>`, unique per command, so the server overlay key never collides. */
export interface AdminCommandOrder extends BattleOrder {
    unitId: string;
    abilityId: typeof ADMIN_COMMAND_ABILITY_ID;
    targets: [];
    endTurn: false;
    adminCommand: AdminCommandPayload;
}

export function buildAdminCommandOrder(payload: AdminCommandPayload): AdminCommandOrder {
    return {
        unitId: ADMIN_ORDER_UNIT_PREFIX + payload.commandId,
        abilityId: ADMIN_COMMAND_ABILITY_ID,
        targets: [],
        endTurn: false,
        adminCommand: payload,
    };
}

export function newAdminCommandId(issuerPlayerId: string, nowMs: number, seq: number): string {
    const safePlayer = String(issuerPlayerId).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 40);
    return `adm_${safePlayer}_${Math.max(0, Math.floor(nowMs)).toString(36)}_${Math.max(0, Math.floor(seq))}`;
}

const TEAM_IDS: readonly TeamId[] = ['player', 'allied', 'enemy', 'nature'];

function isRecord(v: unknown): v is Record<string, unknown> {
    return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function nonEmptyString(v: unknown): string | null {
    return typeof v === 'string' && v.length > 0 ? v : null;
}

function normalizePoint(v: unknown): WorldPoint | null {
    if (!isRecord(v)) return null;
    const { x, y } = v;
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { x, y };
}

function normalizeStringArray(v: unknown): string[] | null {
    if (v === undefined || v === null) return [];
    if (!Array.isArray(v)) return null;
    const out: string[] = [];
    for (const s of v) {
        if (typeof s !== 'string') return null;
        out.push(s);
    }
    return out;
}

/** A record of string -> string[]; PHP's empty `[]` (or a missing field) becomes `{}`. */
function normalizeStringArrayRecord(v: unknown): Record<string, string[]> | null {
    if (v === undefined || v === null) return {};
    if (Array.isArray(v)) return v.length === 0 ? {} : null;
    if (!isRecord(v)) return null;
    const out: Record<string, string[]> = {};
    for (const key of Object.keys(v)) {
        const arr = normalizeStringArray(v[key]);
        if (!arr) return null;
        out[key] = arr;
    }
    return out;
}

function normalizeLevelRecord(v: unknown): Record<string, Record<string, number>> | null {
    if (v === undefined || v === null) return {};
    if (Array.isArray(v)) return v.length === 0 ? {} : null;
    if (!isRecord(v)) return null;
    const out: Record<string, Record<string, number>> = {};
    for (const treeId of Object.keys(v)) {
        const inner = v[treeId];
        if (Array.isArray(inner) && inner.length === 0) {
            out[treeId] = {};
            continue;
        }
        if (!isRecord(inner)) return null;
        const levels: Record<string, number> = {};
        for (const nodeId of Object.keys(inner)) {
            const n = inner[nodeId];
            if (typeof n !== 'number' || !Number.isFinite(n)) return null;
            levels[nodeId] = n;
        }
        out[treeId] = levels;
    }
    return out;
}

function normalizeCharacter(v: unknown): AdminCharacterSnapshot | null {
    if (!isRecord(v)) return null;
    const characterId = nonEmptyString(v.characterId);
    if (!characterId || typeof v.name !== 'string' || typeof v.portraitId !== 'string') return null;
    const equippedItemIds = normalizeStringArray(v.equippedItemIds);
    const researchTrees = normalizeStringArrayRecord(v.researchTrees);
    const researchNodeLevels = normalizeLevelRecord(v.researchNodeLevels);
    if (!equippedItemIds || !researchTrees || !researchNodeLevels) return null;
    const out: AdminCharacterSnapshot = {
        characterId,
        name: v.name,
        portraitId: v.portraitId,
        equippedItemIds,
        researchTrees,
        researchNodeLevels,
    };
    if (v.knowledgeKeys !== undefined && v.knowledgeKeys !== null) {
        const keys = normalizeStringArray(v.knowledgeKeys);
        if (!keys) return null;
        out.knowledgeKeys = keys;
    }
    return out;
}

function normalizeCommand(raw: unknown): AdminCommand | null {
    if (!isRecord(raw) || typeof raw.kind !== 'string') return null;
    switch (raw.kind) {
        case 'joinCharacter': {
            const character = normalizeCharacter(raw.character);
            const at = normalizePoint(raw.at);
            return character && at ? { kind: 'joinCharacter', character, at } : null;
        }
        case 'spawnUnitDef': {
            const characterId = nonEmptyString(raw.characterId);
            const at = normalizePoint(raw.at);
            const teamId = TEAM_IDS.find((t) => t === raw.teamId);
            const control = raw.control === 'issuer' || raw.control === 'ai' ? raw.control : null;
            return characterId && at && teamId && control
                ? { kind: 'spawnUnitDef', characterId, teamId, at, control }
                : null;
        }
        case 'takeControl':
        case 'releaseControl':
        case 'healUnit':
        case 'killUnit': {
            const unitId = nonEmptyString(raw.unitId);
            return unitId ? { kind: raw.kind, unitId } : null;
        }
        case 'moveUnit': {
            const unitId = nonEmptyString(raw.unitId);
            const at = normalizePoint(raw.at);
            return unitId && at ? { kind: 'moveUnit', unitId, at } : null;
        }
        case 'setWorldModifierDisabled': {
            const modifierId = nonEmptyString(raw.modifierId);
            return modifierId && typeof raw.disabled === 'boolean'
                ? { kind: 'setWorldModifierDisabled', modifierId, disabled: raw.disabled }
                : null;
        }
        case 'addWorldModifier': {
            const presetId = ADMIN_WORLD_MODIFIER_PRESET_IDS.find((p) => p === raw.presetId);
            return presetId ? { kind: 'addWorldModifier', presetId } : null;
        }
        default:
            return null;
    }
}

/**
 * The admin command a wire order carries, as a normalized, validated deep copy; null for any ordinary order or a
 * malformed payload. Always read payloads through this (never `order.adminCommand` directly).
 */
export function adminCommandOf(order: BattleOrder | Record<string, unknown>): AdminCommandPayload | null {
    const raw = (order as { adminCommand?: unknown }).adminCommand;
    if (!isRecord(raw)) return null;
    const commandId = raw.commandId;
    const issuerPlayerId = raw.issuerPlayerId;
    if (typeof commandId !== 'string' || !ADMIN_COMMAND_ID_PATTERN.test(commandId)) return null;
    if (typeof issuerPlayerId !== 'string' || issuerPlayerId.length === 0) return null;
    const command = normalizeCommand(raw.command);
    if (!command) return null;
    return { commandId, issuerPlayerId, command };
}

export function isAdminCommandOrder(order: BattleOrder | Record<string, unknown>): boolean {
    return adminCommandOf(order) !== null;
}
