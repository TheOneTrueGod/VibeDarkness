import React, { useEffect, useState } from 'react';
import type { LobbyClient, AdminLobbyEntry } from '../../../LobbyClient';
import { useCurrentUser } from '../../../user/useCurrentUser';
import { TestIds } from '../../../testing/testIds';

const PAGE_SIZE = 10;
/** The clean-up button deletes lobbies created more than this many days ago. */
const CLEAN_UP_AGE_DAYS = 2;
const SECONDS_PER_DAY = 86400;

function isOldEnoughToCleanUp(lobby: AdminLobbyEntry): boolean {
    return lobby.createdAt != null && lobby.createdAt < Date.now() / 1000 - CLEAN_UP_AGE_DAYS * SECONDS_PER_DAY;
}

interface LobbyListProps {
    lobbyClient: LobbyClient;
    selectedLobbyId: string | null;
    onSelect: (lobbyId: string) => void;
    /** Called with the ids a clean-up removed. */
    onDeleted: (lobbyIds: string[]) => void;
}

function PlayerCircle({ playerId }: { playerId: string }) {
    const initials = String(playerId).slice(0, 2).toUpperCase();
    return (
        <span
            className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-surface border border-border-custom text-[10px] text-muted shrink-0"
            title={playerId}
        >
            {initials}
        </span>
    );
}

export default function LobbyList({ lobbyClient, selectedLobbyId, onSelect, onDeleted }: LobbyListProps) {
    const [lobbies, setLobbies] = useState<AdminLobbyEntry[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [page, setPage] = useState(0);
    const [cleaningUp, setCleaningUp] = useState(false);
    const [cleanUpMessage, setCleanUpMessage] = useState<string | null>(null);
    // Managers see the archive read-only; deleting stays admin-only (server checks too).
    const { isAdmin } = useCurrentUser();

    useEffect(() => {
        let cancelled = false;
        setLoading(true);
        setError(null);
        lobbyClient
            .listAdminLobbies()
            .then((list) => {
                if (!cancelled) setLobbies(list);
            })
            .catch((err: unknown) => {
                if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load lobbies');
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [lobbyClient]);

    const totalPages = Math.max(1, Math.ceil(lobbies.length / PAGE_SIZE));
    const pageLobbies = lobbies.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

    const oldLobbyCount = lobbies.filter(isOldEnoughToCleanUp).length;

    const handleCleanUp = async () => {
        const confirmed = window.confirm(
            `Permanently delete ${oldLobbyCount} ${oldLobbyCount === 1 ? 'lobby' : 'lobbies'} older than ${CLEAN_UP_AGE_DAYS} days, ` +
                'including their logs and replays? Lobbies still being played are kept. This cannot be undone.',
        );
        if (!confirmed) return;
        setCleaningUp(true);
        setCleanUpMessage(null);
        try {
            const { deletedIds, failedIds } = await lobbyClient.cleanUpAdminLobbies(CLEAN_UP_AGE_DAYS);
            const deleted = new Set(deletedIds);
            setLobbies((prev) => prev.filter((lobby) => !deleted.has(lobby.id)));
            setPage(0);
            setCleanUpMessage(
                `Deleted ${deletedIds.length}.` + (failedIds.length > 0 ? ` Could not fully delete: ${failedIds.join(', ')}.` : ''),
            );
            onDeleted(deletedIds);
        } catch (err: unknown) {
            setCleanUpMessage(err instanceof Error ? err.message : 'Clean-up failed');
        } finally {
            setCleaningUp(false);
        }
    };

    const cleanUpBar = isAdmin && (
        <div className="shrink-0 px-3 py-2 border-b border-border-custom">
            <button
                type="button"
                className="w-full px-3 py-1.5 text-xs rounded border border-red-700 bg-red-900/40 text-red-300 hover:bg-red-900/60 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                disabled={cleaningUp || oldLobbyCount === 0}
                onClick={() => void handleCleanUp()}
                data-testid={TestIds.lobbyArchiveCleanUp}
            >
                {cleaningUp ? 'Deleting…' : `Delete lobbies older than ${CLEAN_UP_AGE_DAYS} days (${oldLobbyCount})`}
            </button>
            {cleanUpMessage && <div className="mt-1 text-xs text-muted">{cleanUpMessage}</div>}
        </div>
    );

    if (loading) {
        return <div className="flex-1 flex items-center justify-center text-muted text-sm">Loading…</div>;
    }
    if (error) {
        return <div className="flex-1 flex items-center justify-center text-danger text-sm px-4">{error}</div>;
    }
    if (lobbies.length === 0) {
        return (
            <>
                {cleanUpBar}
                <div className="flex-1 flex items-center justify-center text-muted text-sm">No archived lobbies</div>
            </>
        );
    }

    return (
        <>
            {cleanUpBar}
            <div className="flex-1 overflow-y-auto px-3 py-2 space-y-2">
                {pageLobbies.map((lobby) => {
                    const isSelected = lobby.id === selectedLobbyId;
                    const dateStr = lobby.createdAt != null
                        ? new Date(lobby.createdAt * 1000).toLocaleString()
                        : 'Unknown date';
                    return (
                        <button
                            key={lobby.id}
                            type="button"
                            onClick={() => onSelect(lobby.id)}
                            className={`w-full text-left rounded-xl border p-3 transition-colors ${
                                isSelected
                                    ? 'border-primary bg-surface'
                                    : 'border-border-custom bg-surface-light hover:border-primary'
                            }`}
                        >
                            <div className="text-lg font-mono font-bold text-white">{lobby.id}</div>
                            <div className="flex items-center gap-2 mt-1">
                                <span className="text-xs text-muted flex-1 min-w-0 truncate">{dateStr}</span>
                                <div className="flex items-center gap-1 shrink-0">
                                    {lobby.playerIds.slice(0, 8).map((pid) => (
                                        <PlayerCircle key={String(pid)} playerId={String(pid)} />
                                    ))}
                                    {lobby.playerIds.length > 8 && (
                                        <span className="text-[10px] text-muted">+{lobby.playerIds.length - 8}</span>
                                    )}
                                </div>
                            </div>
                        </button>
                    );
                })}
            </div>
            {totalPages > 1 && (
                <div className="shrink-0 flex items-center justify-between px-3 py-2 border-t border-border-custom text-xs text-muted">
                    <button
                        type="button"
                        className="px-2 py-1 rounded border border-border-custom bg-surface-light hover:border-primary disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                        disabled={page === 0}
                        onClick={() => setPage((p) => p - 1)}
                    >
                        ← Prev
                    </button>
                    <span>
                        {page + 1} / {totalPages}
                    </span>
                    <button
                        type="button"
                        className="px-2 py-1 rounded border border-border-custom bg-surface-light hover:border-primary disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                        disabled={page >= totalPages - 1}
                        onClick={() => setPage((p) => p + 1)}
                    >
                        Next →
                    </button>
                </div>
            )}
        </>
    );
}
