import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { WorldModifierDebugEntry } from '../games/minion_battles/worldModifiers/WorldModifierManager';

import type { AdminCommand } from '../games/minion_battles/game/admin/adminCommandTypes';
import type { AdminCommandEntry } from '../games/minion_battles/game/battlenet/types';
import type { AdminTargetPickRequest } from '../games/minion_battles/game/interaction/tools/AdminTargetPickTool';

export type { WorldModifierDebugEntry };

export interface BattleDebugSnapshot {
    gameTick: number | null;
    gameState: Record<string, unknown> | null;
    synchash: string | null;
}

export interface BattleDebugSnapshotOptions {
    /**
     * When true, serialize the full engine state into `gameState` (expensive).
     * Default false — tick/synchash only. Units tab opts in; Game State tab does not.
     */
    includeGameState?: boolean;
}

export interface BattleDebugBridge {
    /** Issue an admin command (host decides at a pause plane). Returns the command id, or null if nothing was sent. */
    issueAdminCommand(command: AdminCommand): string | null;
    getAdminCommands(): readonly AdminCommandEntry[];
    subscribeAdminCommands(cb: () => void): () => void;
    canIssueAdminCommands(): boolean;
    /** Start a click-the-map / click-a-unit pick; the request's callbacks run when it resolves. */
    beginAdminTargetPick(req: AdminTargetPickRequest): void;
    cancelAdminTargetPick(): void;
    getAdminTargetPickLabel(): string | null;
    setUnitHover(unitId: string | null): void;
    logLocalStateToLobby(): Promise<void>;
    triggerDesync(): void;
    triggerReplayFromStart(): void;
    getSnapshot(options?: BattleDebugSnapshotOptions): BattleDebugSnapshot;
    getWorldModifiersDebug(): WorldModifierDebugEntry[];
}

interface DebugConsoleContextValue {
    /** True after tilde ×3 unlocks the debug drawer; false after tilde disables it. */
    debugConsoleEnabled: boolean;
    setDebugConsoleEnabled: (enabled: boolean) => void;
    selectedDebugUnitId: string | null;
    setSelectedDebugUnitId: (id: string | null) => void;
    battleBridge: BattleDebugBridge | null;
    setBattleBridge: (bridge: BattleDebugBridge | null) => void;
    /** Drawer open; the header tab toggles this while debug mode is enabled. */
    debugConsoleExpanded: boolean;
    setDebugConsoleExpanded: (expanded: boolean) => void;
    /** Tab another part of the UI asked the console to open (e.g. 'admin'); the console clears it once shown. */
    requestedDebugTab: string | null;
    /** Enables and expands the console and asks it to switch to `tabId`. */
    requestDebugTab: (tabId: string) => void;
    clearRequestedDebugTab: () => void;
}

const DebugConsoleContext = createContext<DebugConsoleContextValue>({
    debugConsoleEnabled: false,
    setDebugConsoleEnabled: () => {},
    selectedDebugUnitId: null,
    setSelectedDebugUnitId: () => {},
    battleBridge: null,
    setBattleBridge: () => {},
    debugConsoleExpanded: false,
    setDebugConsoleExpanded: () => {},
    requestedDebugTab: null,
    requestDebugTab: () => {},
    clearRequestedDebugTab: () => {},
});

export function useDebugConsole(): DebugConsoleContextValue {
    return useContext(DebugConsoleContext);
}

export function DebugConsoleProvider({ children }: { children: React.ReactNode }) {
    const [debugConsoleEnabledState, setDebugConsoleEnabledState] = useState(false);
    const [debugConsoleExpanded, setDebugConsoleExpanded] = useState(false);
    const [selectedDebugUnitId, setSelectedDebugUnitId] = useState<string | null>(null);
    const [battleBridge, setBattleBridge] = useState<BattleDebugBridge | null>(null);

    const setDebugConsoleEnabled = useCallback((enabled: boolean) => {
        setDebugConsoleEnabledState(enabled);
        if (!enabled) setDebugConsoleExpanded(false);
    }, []);

    const [requestedDebugTab, setRequestedDebugTab] = useState<string | null>(null);
    const requestDebugTab = useCallback((tabId: string) => {
        setDebugConsoleEnabledState(true);
        setDebugConsoleExpanded(true);
        setRequestedDebugTab(tabId);
    }, []);
    const clearRequestedDebugTab = useCallback(() => setRequestedDebugTab(null), []);

    const value = useMemo(
        () => ({
            debugConsoleEnabled: debugConsoleEnabledState,
            setDebugConsoleEnabled,
            selectedDebugUnitId,
            setSelectedDebugUnitId,
            battleBridge,
            setBattleBridge,
            debugConsoleExpanded,
            setDebugConsoleExpanded,
            requestedDebugTab,
            requestDebugTab,
            clearRequestedDebugTab,
        }),
        [
            debugConsoleEnabledState,
            setDebugConsoleEnabled,
            selectedDebugUnitId,
            battleBridge,
            debugConsoleExpanded,
            requestedDebugTab,
            requestDebugTab,
            clearRequestedDebugTab,
        ],
    );
    return <DebugConsoleContext.Provider value={value}>{children}</DebugConsoleContext.Provider>;
}
