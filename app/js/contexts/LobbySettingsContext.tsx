import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { LobbyClient } from '../LobbyClient';
import {
    DEFAULT_LOBBY_SETTING_VALUES,
    newestLobbySettings,
    parseLobbySettingsSnapshot,
    type LobbySettingValues,
    type LobbySettingsSnapshot,
} from '../lobbySettings/lobbySettings';
import { rememberLobbySettings } from '../lobbySettings/rememberedLobbySettings';
import { useGameSync } from './GameSyncContext';
import { useToast } from './ToastContext';
import { useWebRtcMeshOptional } from './WebRtcMeshContext';

/** Mesh event the host broadcasts (via broadcastPeerState, so the mesh re-sends it to every peer that connects). */
export const LOBBY_SETTINGS_MESH_EVENT = 'lobby_settings';

export interface LobbySettingsContextValue {
    values: LobbySettingValues;
    /** Local player is the host. */
    canEdit: boolean;
    saving: boolean;
    update: (patch: Partial<LobbySettingValues>) => void;
}

export const LobbySettingsContext = createContext<LobbySettingsContextValue | null>(null);

export function useLobbySettingsOptional(): LobbySettingsContextValue | null {
    return useContext(LobbySettingsContext);
}

/** A mesh snapshot is accepted only from the host and only for this lobby; returns the newest of it and `prev`. */
export function acceptHostSnapshot(
    lobbyId: string,
    hostPlayerId: string | null,
    fromPlayerId: string,
    event: Record<string, unknown>,
    prev: LobbySettingsSnapshot | null,
): LobbySettingsSnapshot | null {
    if (hostPlayerId == null || fromPlayerId !== hostPlayerId) return prev;
    const snapshot = parseLobbySettingsSnapshot(event.payload);
    if (!snapshot || snapshot.lobbyId !== lobbyId) return prev;
    return newestLobbySettings(lobbyId, prev, snapshot);
}

/** Host-only save. Resolves with the server's snapshot, or null when not allowed or failed (`onError` is told why). */
export async function saveLobbySettingsPatch(args: {
    canEdit: boolean;
    lobbyId: string;
    lobbyClient: Pick<LobbyClient, 'updateLobbySettings'>;
    patch: Partial<LobbySettingValues>;
    onError: (message: string) => void;
}): Promise<LobbySettingsSnapshot | null> {
    if (!args.canEdit) return null;
    try {
        return await args.lobbyClient.updateLobbySettings(args.lobbyId, args.patch);
    } catch (error) {
        args.onError('Failed to change lobby settings: ' + (error instanceof Error ? error.message : 'Unknown error'));
        return null;
    }
}

interface LobbySettingsProviderProps {
    lobbyId: string;
    playerId: string;
    hostPlayerId: string | null;
    lobbyClient: LobbyClient;
    children: React.ReactNode;
}

/**
 * Keeps the newest lobby settings snapshot from game state (`GET …/state` and `lobby_settings_changed`
 * messages), the host's mesh broadcast, and the local player's own save. Mount inside GameSyncProvider.
 */
export function LobbySettingsProvider({
    lobbyId,
    playerId,
    hostPlayerId,
    lobbyClient,
    children,
}: LobbySettingsProviderProps) {
    const { gameState } = useGameSync();
    const mesh = useWebRtcMeshOptional();
    const { showToast } = useToast();

    const [meshSnapshot, setMeshSnapshot] = useState<LobbySettingsSnapshot | null>(null);
    const [ownSnapshot, setOwnSnapshot] = useState<LobbySettingsSnapshot | null>(null);
    const [saving, setSaving] = useState(false);
    const savingRef = useRef(false);

    const canEdit = hostPlayerId != null && hostPlayerId === playerId;
    const subscribePeerEvent = mesh?.subscribePeerEvent;
    const broadcastPeerState = mesh?.broadcastPeerState;

    const stateSnapshot = gameState?.lobbySettings ?? null;
    const known = useMemo(
        () => newestLobbySettings(lobbyId, stateSnapshot, meshSnapshot, ownSnapshot),
        [lobbyId, stateSnapshot, meshSnapshot, ownSnapshot],
    );

    useEffect(() => {
        if (!subscribePeerEvent) return;
        return subscribePeerEvent(LOBBY_SETTINGS_MESH_EVENT, (fromPlayerId, event) => {
            setMeshSnapshot((prev) => acceptHostSnapshot(lobbyId, hostPlayerId, fromPlayerId, event, prev));
        });
    }, [subscribePeerEvent, hostPlayerId, lobbyId]);

    // Host: broadcast whenever the known snapshot (not the object identity) changes, or on becoming host.
    const broadcastKey = known ? `${known.lobbyId}:${known.revision}:${JSON.stringify(known.values)}` : null;
    const knownRef = useRef(known);
    knownRef.current = known;
    useEffect(() => {
        const snapshot = knownRef.current;
        if (!canEdit || !broadcastPeerState || !snapshot || broadcastKey == null) return;
        broadcastPeerState(LOBBY_SETTINGS_MESH_EVENT, snapshot, null);
    }, [canEdit, broadcastPeerState, broadcastKey]);

    const update = useCallback(
        (patch: Partial<LobbySettingValues>) => {
            if (!canEdit || savingRef.current) return;
            savingRef.current = true;
            setSaving(true);
            void saveLobbySettingsPatch({
                canEdit,
                lobbyId,
                lobbyClient,
                patch,
                onError: (message) => showToast(message, 'error'),
            }).then((snapshot) => {
                // The effect above broadcasts it once it is the known snapshot.
                if (snapshot) rememberLobbySettings(patch);
                if (snapshot) setOwnSnapshot((prev) => newestLobbySettings(lobbyId, prev, snapshot));
                savingRef.current = false;
                setSaving(false);
            });
        },
        [canEdit, lobbyClient, lobbyId, showToast],
    );

    const values = known?.values ?? DEFAULT_LOBBY_SETTING_VALUES;
    const value = useMemo<LobbySettingsContextValue>(
        () => ({ values, canEdit, saving, update }),
        [values, canEdit, saving, update],
    );

    return <LobbySettingsContext.Provider value={value}>{children}</LobbySettingsContext.Provider>;
}
