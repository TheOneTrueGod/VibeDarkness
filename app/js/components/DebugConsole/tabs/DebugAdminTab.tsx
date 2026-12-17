import React from 'react';
import type { LobbyClient } from '../../../LobbyClient';
import { useDebugConsole } from '../../../contexts/DebugConsoleContext';
import { useCurrentUser } from '../../../user/useCurrentUser';
import AdminJoinBattlePanel from '../AdminJoinBattlePanel';

interface DebugAdminTabProps {
    isActive: boolean;
    inBattle: boolean;
    lobbyClient: LobbyClient | null;
    localPlayerId: string | null;
}

/** Admin tab (admins, in battle): join with a character, summon, take over / release units. */
export default function DebugAdminTab({ isActive, inBattle, lobbyClient, localPlayerId }: DebugAdminTabProps) {
    const { isAdmin, knowledge } = useCurrentUser();
    const { battleBridge } = useDebugConsole();

    if (!isActive) return null;
    if (!inBattle || !isAdmin) {
        return <p className="m-0 text-muted text-sm">Admin commands are available to admins during a battle.</p>;
    }
    if (!battleBridge || !lobbyClient || !localPlayerId) {
        return <p className="m-0 text-muted text-sm">Battle is not ready yet.</p>;
    }
    return (
        <AdminJoinBattlePanel
            bridge={battleBridge}
            lobbyClient={lobbyClient}
            localPlayerId={localPlayerId}
            accountKnowledge={knowledge}
        />
    );
}
