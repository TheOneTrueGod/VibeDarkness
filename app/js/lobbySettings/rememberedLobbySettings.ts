/**
 * Browser memory for the lobby settings the host wants on by default in new lobbies.
 * Only toggle defs marked `sticky` are remembered; a new lobby is created with them as its initial settings.
 */

import { LOBBY_SETTING_DEFS, type LobbySettingValues } from './lobbySettings';

export const REMEMBERED_LOBBY_SETTINGS_KEY = 'vibedarkness.lobbySettingDefaults.v1';

function storage(): Storage | null {
    try {
        return typeof localStorage === 'undefined' ? null : localStorage;
    } catch {
        return null;
    }
}

const stickyKeys = (): string[] =>
    LOBBY_SETTING_DEFS.filter((d) => d.kind === 'toggle' && d.sticky).map((d) => d.key);

/** Remembered sticky values (booleans only). Missing or corrupt storage gives `{}`. */
export function readRememberedLobbySettings(): Partial<LobbySettingValues> {
    const store = storage();
    if (!store) return {};
    try {
        const raw = store.getItem(REMEMBERED_LOBBY_SETTINGS_KEY);
        if (!raw) return {};
        const parsed: unknown = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
        const out: Record<string, boolean> = {};
        for (const key of stickyKeys()) {
            const v = (parsed as Record<string, unknown>)[key];
            if (typeof v === 'boolean') out[key] = v;
        }
        return out as Partial<LobbySettingValues>;
    } catch {
        return {};
    }
}

/** Merges the sticky keys of `patch` into the remembered values. Other keys are ignored; storage errors are swallowed. */
export function rememberLobbySettings(patch: Partial<LobbySettingValues>): void {
    const store = storage();
    if (!store) return;
    const next: Record<string, unknown> = { ...readRememberedLobbySettings() };
    let changed = false;
    for (const key of stickyKeys()) {
        const v = (patch as Record<string, unknown>)[key];
        if (typeof v === 'boolean') {
            next[key] = v;
            changed = true;
        }
    }
    if (!changed) return;
    try {
        store.setItem(REMEMBERED_LOBBY_SETTINGS_KEY, JSON.stringify(next));
    } catch {
        // Private mode or full quota: nothing to remember with.
    }
}
