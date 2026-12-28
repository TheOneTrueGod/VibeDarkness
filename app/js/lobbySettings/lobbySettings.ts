/**
 * Per-lobby settings: definitions, defaults, parsing and "newest snapshot wins".
 *
 * The PHP mirror is `backend/LobbySettings.php`; to add a setting, add it to both.
 */

export interface LobbySettingValues {
    meshOrders: boolean;
    activeFrameTimeLock: boolean;
    realTime: boolean;
    realTimeSpeedPercent: number;
}

export type LobbySettingKey = keyof LobbySettingValues;

export interface LobbySettingsSnapshot {
    lobbyId: string;
    revision: number;
    values: LobbySettingValues;
}

/** Keys whose value has the type `V`. */
type LobbySettingKeyOf<V> = {
    [K in LobbySettingKey]: LobbySettingValues[K] extends V ? K : never;
}[LobbySettingKey];

export type LobbyToggleSettingKey = LobbySettingKeyOf<boolean>;
export type LobbyChoiceSettingKey = LobbySettingKeyOf<number>;

interface LobbySettingDefBase {
    label: string;
    description: string;
    /** `nextBattle`: changing it mid-battle does not affect the running battle (rules are latched at battle start). */
    appliesFrom?: 'now' | 'nextBattle';
    /** Cannot be changed while a battle is running (the server refuses it too). */
    lockedDuringBattle?: boolean;
    /** The row is shown only while this toggle is on. */
    requires?: LobbyToggleSettingKey;
    /** The row is disabled while this toggle is on. */
    conflictsWith?: LobbyToggleSettingKey;
}

export interface LobbyToggleSettingDef extends LobbySettingDefBase {
    kind: 'toggle';
    key: LobbyToggleSettingKey;
    defaultValue: boolean;
    /** The host's choice is remembered in the browser and used for their new lobbies. */
    sticky?: boolean;
}

export interface LobbyChoiceSettingDef extends LobbySettingDefBase {
    kind: 'choice';
    key: LobbyChoiceSettingKey;
    defaultValue: number;
    options: readonly { value: number; label: string }[];
}

export type LobbySettingDef = LobbyToggleSettingDef | LobbyChoiceSettingDef;

export const LOBBY_SETTING_DEFS: readonly LobbySettingDef[] = [
    {
        kind: 'toggle',
        key: 'meshOrders',
        label: 'Direct orders',
        description:
            'Orders go straight between players instead of through the server, so turns resume faster. Turn off if co-op battles get stuck or out of sync.',
        defaultValue: false,
    },
    {
        kind: 'toggle',
        key: 'activeFrameTimeLock',
        label: 'Active Frame Time Lock',
        description:
            "The battle freezes while a unit's ability plays out, so you see the strike land. Then that unit picks a combo or a move before play resumes.",
        defaultValue: false,
        sticky: true,
        appliesFrom: 'nextBattle',
        conflictsWith: 'realTime',
    },
    {
        kind: 'toggle',
        key: 'realTime',
        label: 'Real time (experimental)',
        description:
            'The battle plays in real time instead of turns. Move with WASD, use your weapon with Q, powers with 1-5 and items with E and R, and press Space to pause. Players need a direct connection to the host.',
        defaultValue: false,
        lockedDuringBattle: true,
    },
    {
        kind: 'choice',
        key: 'realTimeSpeedPercent',
        label: 'Real time speed',
        description: 'How fast the world runs in a real-time battle.',
        defaultValue: 50,
        options: [
            { value: 25, label: '25%' },
            { value: 50, label: '50%' },
            { value: 75, label: '75%' },
            { value: 100, label: '100%' },
        ],
        lockedDuringBattle: true,
        requires: 'realTime',
    },
];

export const DEFAULT_LOBBY_SETTING_VALUES: LobbySettingValues = Object.freeze(
    Object.fromEntries(LOBBY_SETTING_DEFS.map((d) => [d.key, d.defaultValue])),
) as unknown as LobbySettingValues;

/** Whether `value` is one the def accepts: a boolean for a toggle, one of the options for a choice. */
export function isLobbySettingValue(def: LobbySettingDef, value: unknown): value is boolean | number {
    if (def.kind === 'toggle') return typeof value === 'boolean';
    return def.options.some((o) => o.value === value);
}

/** Parses a snapshot from the wire. Unknown keys are dropped; missing or invalid values fall back to the default. */
export function parseLobbySettingsSnapshot(raw: unknown): LobbySettingsSnapshot | null {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    if (typeof r.lobbyId !== 'string' || r.lobbyId === '') return null;
    if (typeof r.revision !== 'number' || !Number.isFinite(r.revision)) return null;
    if (!r.values || typeof r.values !== 'object' || Array.isArray(r.values)) return null;
    const rawValues = r.values as Record<string, unknown>;
    const values: Record<string, boolean | number> = {};
    for (const def of LOBBY_SETTING_DEFS) {
        const v = rawValues[def.key];
        values[def.key] = isLobbySettingValue(def, v) ? v : def.defaultValue;
    }
    return { lobbyId: r.lobbyId, revision: r.revision, values: values as unknown as LobbySettingValues };
}

/** Highest revision for the lobby; other lobbies and nulls are ignored; the first candidate wins a tie. */
export function newestLobbySettings(
    lobbyId: string,
    ...candidates: Array<LobbySettingsSnapshot | null | undefined>
): LobbySettingsSnapshot | null {
    let best: LobbySettingsSnapshot | null = null;
    for (const c of candidates) {
        if (!c || c.lobbyId !== lobbyId) continue;
        if (!best || c.revision > best.revision) best = c;
    }
    return best;
}
