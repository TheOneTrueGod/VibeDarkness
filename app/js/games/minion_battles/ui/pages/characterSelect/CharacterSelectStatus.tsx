import React from 'react';

export interface CharacterSelectStatusProps {
    allRequiredPlayersPresent: boolean;
    allSelected: boolean;
    allReady: boolean;
    atLeastOneCharacter: boolean;
    resolvedRequiredPlayers: Array<{ playerName: string; connectedPlayer: unknown | null }>;
}

/** What the party is waiting for on character select, or null. */
export function characterSelectStatus({
    allRequiredPlayersPresent,
    allSelected,
    allReady,
    atLeastOneCharacter,
    resolvedRequiredPlayers,
}: CharacterSelectStatusProps): { text: string; warns: boolean } | null {
    if (!allRequiredPlayersPresent) {
        const missing = resolvedRequiredPlayers.filter((r) => r.connectedPlayer === null).map((r) => r.playerName);
        return { text: `Waiting for ${missing.join(', ')} to join…`, warns: true };
    }
    if (!allSelected || !allReady) return null;
    return atLeastOneCharacter
        ? { text: 'All ready! Proceeding...', warns: false }
        : { text: 'At least one player must choose a character to start.', warns: false };
}

export function CharacterSelectStatus(props: CharacterSelectStatusProps) {
    const status = characterSelectStatus(props);
    return status && <p className={`py-1 text-sm ${status.warns ? 'text-yellow-400/80' : 'text-muted'}`}>{status.text}</p>;
}
