import React, { useMemo, useCallback } from 'react';
import { Navigate } from 'react-router-dom';
import { useUserData } from '../user/UserDataProvider';
import { useCurrentUser } from '../user/useCurrentUser';
import LoginScreen from '../components/LoginScreen';
import AppTitleBar from '../components/AppTitleBar';
import { LobbyClient } from '../LobbyClient';
import type { AccountState } from '../types';
import { campaignHomePath, storybookEntryIdFromPath } from '../components/ability-tests/campaignTabPaths';
import PublicStorybookPage from '../components/minionBattlesHomePage/Ideas/storybook/PublicStorybookPage';

/** Plain loading text shared by the sign-in check and the `/` redirect, so app load shows one steady screen. */
function AppLoadingScreen() {
    return (
        <div className="min-h-screen flex items-center justify-center text-muted">
            Loading...
        </div>
    );
}

function getNextRedirect(): string {
    const params = new URLSearchParams(window.location.search);
    const next = params.get('next');
    return next && next.startsWith('/') ? next : '/';
}

/** Auth gate: redirects unauthenticated users, shows LoginScreen or children */
export function AuthGate({ children }: { children: React.ReactNode }) {
    const { user, loading, refetch } = useUserData();
    const lobbyClient = useMemo(() => new LobbyClient(), []);

    const handleLogin = useCallback(
        async (_account: AccountState) => {
            await refetch();
            const next = getNextRedirect();
            window.location.href = next;
        },
        [refetch]
    );

    if (loading) {
        return <AppLoadingScreen />;
    }

    if (!user) {
        const path = window.location.pathname;
        // The Storybook needs no account: its links (e.g. `?node=mighty&pin=1`) open straight to the page.
        if (storybookEntryIdFromPath(path) != null) return <PublicStorybookPage />;
        if (path !== '/' && path !== '/index.html') {
            const next = encodeURIComponent(path + window.location.search);
            window.location.replace('/?next=' + next);
            return null;
        }
        return <LoginScreen lobbyClient={lobbyClient} onLogin={handleLogin} />;
    }

    return (
        <>
            <AppTitleBar />
            {children}
        </>
    );
}

/** Default campaign home after login or unknown `/` path. */
export function CampaignIndexRedirect() {
    const { isAdmin } = useCurrentUser();
    const { user } = useUserData();
    // Characters opens the most recent character's Mission Map.
    const to = campaignHomePath(isAdmin, user?.id, { appEntry: true });
    // The home screen takes a moment to build after the redirect; keep the loading text up instead of a blank page.
    return (
        <>
            <AppLoadingScreen />
            <Navigate to={to} replace />
        </>
    );
}
