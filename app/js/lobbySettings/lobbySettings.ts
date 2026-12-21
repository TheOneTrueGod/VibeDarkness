/**
 * Per-lobby settings: definitions, defaults, parsing and "newest snapshot wins".
 *
 * The PHP mirror is `backend/LobbySettings.php`; to add a setting, add it to both.
 */

export interface LobbySettingValues {
    meshOrders: boolean;
    activeFrameTimeLock: boolean;
}

export type LobbySettingKey = keyof LobbySettingValues;

export interface LobbySettingsSnapshot {
    lobbyId: string;
    revision: number;
    values: LobbySettingValues;
}

export interface LobbySettingDef {
    key: LobbySettingKey;
    label: string;
    description: string;
    defaultValue: boolean;
    /** The host's choice is remembered in the browser and used for their new lobbies. */
    sticky?: boolean;
    /** `nextBattle`: changing it mid-battle does not affect the running battle (rules are latched at battle start). */
    appliesFrom?: 'now' | 'nextBattle';
}

export const LOBBY_SETTING_DEFS: readonly LobbySettingDef[] = [
    {
        key: 'meshOrders',
        label: 'Direct orders',
        description:
            'Orders go straight between players instead of through the server, so turns resume faster. Turn off if co-op battles get stuck or out of sync.',
        defaultValue: false,
    },
    {
        key: 'activeFrameTimeLock',
        label: 'Active Frame Time Lock',
        description:
            "The battle freezes while a unit's ability plays out, so you see the strike land. Then that unit picks a combo or a move before play resumes.",
        defaultValue: false,
        sticky: true,
        appliesFrom: 'nextBattle',
    },
];

export const DEFAULT_LOBBY_SETTING_VALUES: LobbySettingValues = Object.freeze(
    Object.fromEntries(LOBBY_SETTING_DEFS.map((d) => [d.key, d.defaultValue])),
) as unknown as LobbySettingValues;

/** Parses a snapshot from the wire. Unknown keys are dropped; missing or mistyped values fall back to the default. */
export function parseLobbySettingsSnapshot(raw: unknown): LobbySettingsSnapshot | null {
    if (!raw || typeof raw !== 'object') return null;
    const r = raw as Record<string, unknown>;
    if (typeof r.lobbyId !== 'string' || r.lobbyId === '') return null;
    if (typeof r.revision !== 'number' || !Number.isFinite(r.revision)) return null;
    if (!r.values || typeof r.values !== 'object' || Array.isArray(r.values)) return null;
    const rawValues = r.values as Record<string, unknown>;
    const values: Record<string, boolean> = {};
    for (const def of LOBBY_SETTING_DEFS) {
        const v = rawValues[def.key];
        values[def.key] = typeof v === 'boolean' ? v : def.defaultValue;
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
