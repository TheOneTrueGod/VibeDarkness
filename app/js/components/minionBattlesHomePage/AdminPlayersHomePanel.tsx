/**
 * Admin-only Players panel on the campaign home screen.
 * Shows all registered accounts; clicking one routes to that player's characters page.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { AccountState } from '../../types';
import type { LobbyClient } from '../../LobbyClient';
import { Heart } from 'lucide-react';
import PanelLayout from './PanelLayout';
import { getPortrait } from '../../games/minion_battles/character_defs/portraits';
import { playerCharactersPath } from '../ability-tests/campaignTabPaths';

function formatCountdown(seconds: number): string {
    if (seconds <= 0) return '0s';
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export function AccountCard({
    account,
    onSelect,
    onToggleFavorite,
    now,
}: {
    account: AccountState;
    onSelect: () => void;
    onToggleFavorite: () => void;
    now: number;
}) {
    const earSecondsLeft = account.emergencyRecoveryExpiresAt
        ? Math.max(0, account.emergencyRecoveryExpiresAt - now)
        : 0;
    const inEAR = earSecondsLeft > 0;
    const favoriteCharacter = account.adminFavoriteCharacter ?? null;
    const favoritePicture = favoriteCharacter ? getPortrait(favoriteCharacter.portraitId)?.picture : undefined;
    const trackLabel = account.adminFavorite ? 'Stop tracking this player' : 'Track this player';

    return (
        <div
            data-classname="AccountCard"
            className={`flex w-full items-stretch rounded-lg border-2 transition-colors ${
                inEAR
                    ? 'border-red-500 bg-surface hover:border-red-400'
                    : 'border-border-custom bg-surface hover:border-primary'
            }`}
        >
            <button
                type="button"
                onClick={() => onToggleFavorite()}
                className="flex shrink-0 items-center px-3 text-rose-400 hover:text-rose-300"
                title={trackLabel}
                aria-label={trackLabel}
                aria-pressed={!!account.adminFavorite}
            >
                <Heart className="h-4 w-4" fill={account.adminFavorite ? 'currentColor' : 'none'} aria-hidden />
            </button>
            <button
                type="button"
                onClick={onSelect}
                className="flex min-w-0 flex-1 items-center justify-between gap-3 py-3 pr-4 text-left"
            >
                <div className="min-w-0">
                    <p className="truncate font-semibold text-white">{account.name}</p>
                    <p className="text-xs text-muted">
                        {account.role === 'admin' ? 'Admin' : account.role === 'manager' ? 'Manager' : account.role === 'dm' ? 'DM' : 'Player'}
                    </p>
                    {favoriteCharacter && (
                        <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-300" title="Tracked character">
                            {favoritePicture && (
                                <img src={favoritePicture} alt="" className="h-5 w-5 rounded-full border border-rose-400/70 object-cover" />
                            )}
                            <span className="truncate">{favoriteCharacter.name}</span>
                        </p>
                    )}
                </div>
                <div className="flex flex-col items-end gap-1 shrink-0">
                    {inEAR && (
                        <span className="text-[10px] font-bold text-red-400">
                            EAR: {formatCountdown(earSecondsLeft)}
                        </span>
                    )}
                    <div className="rounded-md border border-border-custom bg-dark-700 px-2 py-1 text-xs text-muted">
                        #{account.id}
                    </div>
                </div>
            </button>
        </div>
    );
}

interface AdminPlayersPanelProps {
    lobbyClient: LobbyClient;
}

export default function AdminPlayersHomePanel({ lobbyClient }: AdminPlayersPanelProps) {
    const navigate = useNavigate();
    const [accounts, setAccounts] = useState<AccountState[]>([]);
    const [accountsLoading, setAccountsLoading] = useState(false);
    const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
    const tickerRef = useRef<ReturnType<typeof setInterval> | null>(null);

    const sortedAccounts = useMemo(
        () => [...accounts].sort(
            (a, b) => Number(!!b.adminFavorite) - Number(!!a.adminFavorite) || a.name.localeCompare(b.name),
        ),
        [accounts],
    );

    const updateAccount = useCallback((updated: AccountState) => {
        setAccounts((prev) => prev.map((a) => (a.id === updated.id ? { ...a, ...updated } : a)));
    }, []);

    const toggleFavorite = useCallback(async (account: AccountState) => {
        const next = !account.adminFavorite;
        updateAccount({ ...account, adminFavorite: next });
        try {
            updateAccount((await lobbyClient.setAdminFavorite(account.id, { favorite: next })) as AccountState);
        } catch (error) {
            console.error('Failed to update favourite:', error);
            updateAccount({ ...account, adminFavorite: !next });
        }
    }, [lobbyClient, updateAccount]);

    const loadAccounts = useCallback(async () => {
        setAccountsLoading(true);
        try {
            const list = await lobbyClient.listAdminAccounts();
            setAccounts(list as AccountState[]);
        } catch (error) {
            console.error('Failed to load admin accounts list:', error);
            setAccounts([]);
        } finally {
            setAccountsLoading(false);
        }
    }, [lobbyClient]);

    useEffect(() => {
        void loadAccounts();
    }, [loadAccounts]);

    // EAR ticker for cards that show an active countdown
    useEffect(() => {
        const anyEAR = accounts.some(
            (a) => a.emergencyRecoveryExpiresAt && a.emergencyRecoveryExpiresAt > now,
        );
        if (anyEAR) {
            if (tickerRef.current === null) {
                tickerRef.current = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
            }
        } else {
            if (tickerRef.current !== null) {
                clearInterval(tickerRef.current);
                tickerRef.current = null;
            }
        }
        return () => {};
    }, [accounts, now]);

    useEffect(() => {
        return () => {
            if (tickerRef.current !== null) clearInterval(tickerRef.current);
        };
    }, []);

    return (
        <PanelLayout
            title="Players"
            subtitle="Admin overview for all accounts"
            actions={
                <button
                    type="button"
                    onClick={() => void loadAccounts()}
                    className="rounded-lg border border-border-custom bg-surface-light px-4 py-2 text-sm font-medium text-white hover:bg-border-custom disabled:opacity-60"
                    disabled={accountsLoading}
                >
                    {accountsLoading ? 'Refreshing…' : 'Refresh'}
                </button>
            }
            center={
                <div className="p-5 h-full overflow-y-auto">
                    {accountsLoading && sortedAccounts.length === 0 && (
                        <div className="text-sm text-muted">Loading accounts…</div>
                    )}
                    {!accountsLoading && sortedAccounts.length === 0 && (
                        <div className="text-sm text-muted">No accounts found</div>
                    )}
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
                        {sortedAccounts.map((account) => (
                            <AccountCard
                                key={account.id}
                                account={account}
                                onSelect={() => navigate(playerCharactersPath(account.id))}
                                onToggleFavorite={() => void toggleFavorite(account)}
                                now={now}
                            />
                        ))}
                    </div>
                </div>
            }
            centerClassName="overflow-hidden"
        />
    );
}
