/**
 * Debug console - press tilde (~) three times to enable, once to disable.
 * Shows game state JSON, player account JSON, and characters in a collapsible panel.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useCurrentUser } from '../../user/useCurrentUser';
import type { GameStatePayload, CampaignState } from '../../types';
import type { CampaignCharacterPayload, LobbyClient } from '../../LobbyClient';
import DebugAdminTab from './tabs/DebugAdminTab';
import DebugBattleActionsTab from './tabs/DebugBattleActionsTab';
import DebugGameStateTab from './tabs/DebugGameStateTab';
import DebugOrdersTab from './tabs/DebugOrdersTab';
import DebugUnitsTab from './tabs/DebugUnitsTab';
import DebugPlayerDataTab from './tabs/DebugPlayerDataTab';
import DebugCampaignDataTab from './tabs/DebugCampaignDataTab';
import DebugCharactersTab from './tabs/DebugCharactersTab';
import DebugTogglesTab from './tabs/DebugTogglesTab';
import DebugWorldModifiersTab from './tabs/DebugWorldModifiersTab';
import DebugPerformanceTab from './tabs/DebugPerformanceTab';
import DebugTabButton from './DebugTabButton';
import { useDebugSettings } from '../../contexts/DebugSettingsContext';
import { useDebugConsole } from '../../contexts/DebugConsoleContext';
import { getDebugState } from '../../games/minion_battles/debugState';
import { Pause, Play, Repeat, SkipForward, Target } from 'lucide-react';

export type TabId =
    | 'admin'
    | 'battle-actions'
    | 'game-state'
    | 'units'
    | 'orders'
    | 'performance'
    | 'player-data'
    | 'campaign-data'
    | 'characters'
    | 'debug-toggles'
    | 'world-modifiers';

export interface DebugConsoleProps {
    gameState: GameStatePayload | null;
    playerName: string | null;
    /** When true, show the Battle Actions tab (e.g. in Minion Battles battle phase). */
    inBattle?: boolean;
    /** Host-only: skip the current player's turn (battle phase). */
    skipCurrentTurn?: (() => void) | null;
    /** When true, show skip turn button (host only). */
    isHost?: boolean;
    fetchPlayerData: () => Promise<Record<string, unknown> | null>;
    fetchCampaignData: () => Promise<CampaignState | null>;
    fetchCharactersList: () => Promise<CampaignCharacterPayload[]>;
    getCharacter: (characterId: string) => Promise<CampaignCharacterPayload>;
    /** Minion Battles lobby: enables live orders.jsonl + sync-bridge debug. */
    battleOrdersDebug?: {
        lobbyClient: LobbyClient;
        lobbyId: string;
        gameId: string | null;
        playerId: string;
    } | null;
}

interface MouseDebugInfo {
    worldX: number;
    worldY: number;
    row: number;
    col: number;
    terrainName: string;
    lightLevel: number | null;
    segmentId: string | null;
}

type DebugDockSide = 'bottom' | 'left' | 'top' | 'right';

function nextDebugDockSide(side: DebugDockSide): DebugDockSide {
    if (side === 'bottom') return 'left';
    if (side === 'left') return 'top';
    if (side === 'top') return 'right';
    return 'bottom';
}

export default function DebugConsole({
    gameState,
    playerName,
    inBattle = false,
    skipCurrentTurn = null,
    isHost = false,
    fetchPlayerData,
    fetchCampaignData,
    fetchCharactersList,
    getCharacter,
    battleOrdersDebug = null,
}: DebugConsoleProps) {
    const { isAdmin } = useCurrentUser();
    const { debugPauseMode, setDebugPauseMode, advanceOneDebugTick } = useDebugSettings();
    const { setSelectedDebugUnitId, battleBridge, debugConsoleEnabled, setDebugConsoleEnabled, debugConsoleExpanded, setDebugConsoleExpanded, requestedDebugTab, clearRequestedDebugTab } = useDebugConsole();
    const [, setTildeCount] = useState(0);
    const [activeTab, setActiveTab] = useState<TabId>(() => (inBattle && isAdmin ? 'battle-actions' : 'game-state'));
    const [dockSide, setDockSide] = useState<DebugDockSide>('bottom');
    const [activeDebugTool, setActiveDebugTool] = useState<'unit-selector' | null>(null);

    const [mouseDebug, setMouseDebug] = useState<MouseDebugInfo | null>(null);

    // Used to gray out the Characters tab until the list has been fetched at least once.
    const [charactersListMeta, setCharactersListMeta] = useState<{ isNull: boolean; isLoading: boolean }>({ isNull: true, isLoading: false });

    const onKeyDown = useCallback(
        (e: KeyboardEvent) => {
            if (e.key !== '`' && e.key !== '~') return;
            if (debugConsoleEnabled) {
                setDebugConsoleEnabled(false);
                setTildeCount(0);
            } else {
                setTildeCount((prev) => {
                    const next = prev + 1;
                    if (next >= 3) {
                        setDebugConsoleEnabled(true);
                        return 0;
                    }
                    return next;
                });
            }
        },
        [debugConsoleEnabled, setDebugConsoleEnabled],
    );

    useEffect(() => {
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [onKeyDown]);

    useEffect(() => {
        const id = window.setInterval(() => {
            const data = (window as unknown as { __minionBattlesDebugMouse?: MouseDebugInfo | null }).__minionBattlesDebugMouse;
            if (!data) return;
            setMouseDebug((prev) => {
                if (!prev) return { ...data };
                if (prev.worldX === data.worldX && prev.worldY === data.worldY && prev.row === data.row && prev.col === data.col && prev.terrainName === data.terrainName && prev.lightLevel === data.lightLevel && prev.segmentId === data.segmentId) {
                    return prev;
                }
                return { ...data };
            });
        }, 100);

        return () => {
            window.clearInterval(id);
        };
    }, []);

    // Another part of the UI (e.g. BattlePhase's "Admin: join battle" button) asked for a tab.
    useEffect(() => {
        if (!requestedDebugTab) return;
        if (requestedDebugTab === 'admin' && inBattle && isAdmin) setActiveTab('admin');
        clearRequestedDebugTab();
    }, [requestedDebugTab, inBattle, isAdmin, clearRequestedDebugTab]);

    // When leaving battle or losing admin while on an admin-only tab, switch back to Game State.
    useEffect(() => {
        if (
            (!inBattle || !isAdmin) &&
            (activeTab === 'battle-actions' || activeTab === 'world-modifiers' || activeTab === 'admin')
        ) {
            setActiveTab('game-state');
        }
    }, [inBattle, isAdmin, activeTab]);

    // When leaving battle, units / orders / performance tabs no longer exist.
    useEffect(() => {
        if (!inBattle && (activeTab === 'units' || activeTab === 'orders' || activeTab === 'performance')) {
            setActiveTab('game-state');
        }
    }, [inBattle, activeTab]);

    useEffect(() => {
        const debug = getDebugState();
        if (activeDebugTool === 'unit-selector') {
            debug.unitSelectorMode = true;
            debug.unitSelectorCallback = (unitId: string) => {
                setActiveTab('units');
                setSelectedDebugUnitId(unitId);
                setActiveDebugTool(null);
            };
        } else {
            debug.unitSelectorMode = false;
            debug.unitSelectorCallback = undefined;
            battleBridge?.setUnitHover(null);
        }
        return () => {
            const d = getDebugState();
            d.unitSelectorMode = false;
            d.unitSelectorCallback = undefined;
            battleBridge?.setUnitHover(null);
        };
    }, [activeDebugTool, setSelectedDebugUnitId, battleBridge]);

    const tabLabel = playerName ? `${playerName} Data` : 'Player Data';
    const charactersTabGrayed = charactersListMeta.isNull && !charactersListMeta.isLoading;
    const dockClass =
        dockSide === 'bottom'
            ? 'bottom-0 left-1/2 -translate-x-1/2 rounded-t-lg'
            : dockSide === 'top'
              ? 'top-0 left-1/2 -translate-x-1/2 rounded-b-lg'
              : dockSide === 'left'
                ? 'left-0 top-1/2 -translate-y-1/2 rounded-r-lg'
                : 'right-0 top-1/2 -translate-y-1/2 rounded-l-lg';

    const debugTabs = (
            <>
                <DebugAdminTab
                    isActive={activeTab === 'admin'}
                    inBattle={inBattle}
                    lobbyClient={battleOrdersDebug?.lobbyClient ?? null}
                    localPlayerId={battleOrdersDebug?.playerId ?? null}
                />
                <DebugBattleActionsTab isActive={activeTab === 'battle-actions'} inBattle={inBattle} isHost={isHost} skipCurrentTurn={skipCurrentTurn} />
                <DebugWorldModifiersTab isActive={activeTab === 'world-modifiers'} inBattle={inBattle} />
                <DebugGameStateTab
                    isActive={activeTab === 'game-state'}
                    gameState={gameState}
                    inBattle={inBattle}
                    battleOrdersDebug={battleOrdersDebug}
                />
                <DebugUnitsTab isActive={activeTab === 'units'} inBattle={inBattle} gameState={gameState} />
                <DebugOrdersTab
                    isActive={activeTab === 'orders'}
                    inBattle={inBattle}
                    gameState={gameState}
                    battleOrdersDebug={battleOrdersDebug}
                />
                <DebugPerformanceTab isActive={activeTab === 'performance'} inBattle={inBattle} />
                <DebugPlayerDataTab isActive={activeTab === 'player-data'} fetchPlayerData={fetchPlayerData} />
                <DebugCampaignDataTab isActive={activeTab === 'campaign-data'} fetchCampaignData={fetchCampaignData} />
                <DebugCharactersTab
                    isActive={activeTab === 'characters'}
                    fetchCharactersList={fetchCharactersList}
                    getCharacter={getCharacter}
                    onListMetaChange={setCharactersListMeta}
                />
                <DebugTogglesTab isActive={activeTab === 'debug-toggles'} />
            </>
    );

    if (!debugConsoleEnabled || !debugConsoleExpanded) return null;

    return (
        <div
            className={`fixed z-[9999] select-text bg-surface/[0.92] backdrop-blur border border-border-custom shadow flex flex-col overflow-hidden transition-all duration-200 ${dockClass} w-[60vw] h-[60vh]`}
        >
            <div className="p-2 shrink-0 flex items-center gap-4 min-w-[260px]">
                <div>
                    <button
                        className="px-4 py-2 text-sm bg-surface-light text-white border border-border-custom rounded hover:bg-border-custom transition-colors"
                        onClick={() => setDebugConsoleExpanded(false)}
                    >
                        Debug
                    </button>
                </div>
                <>
                        <div className="flex-1 text-center text-[11px] leading-tight text-muted font-mono">
                            {mouseDebug ? (
                                <>
                                    <div>
                                        x {mouseDebug.worldX.toFixed(1)}, y {mouseDebug.worldY.toFixed(1)}
                                    </div>
                                    <div>
                                        row {mouseDebug.row}, col {mouseDebug.col}, tile {mouseDebug.segmentId ?? 'unknown'}
                                    </div>
                                    <div>
                                        {mouseDebug.terrainName}
                                        {mouseDebug.lightLevel !== null && ` (light: ${Math.round(mouseDebug.lightLevel)})`}
                                    </div>
                                </>
                            ) : (
                                <div>No mouse</div>
                            )}
                        </div>
                        {inBattle && (
                            <div className="ml-auto flex items-center gap-2">
                                {/* Tools section */}
                                <button
                                    type="button"
                                    title="Unit Selector"
                                    aria-label="Unit Selector"
                                    className={`px-3 py-1.5 text-xs rounded border ${
                                        activeDebugTool === 'unit-selector'
                                            ? 'bg-yellow-500/20 text-yellow-400 border-yellow-500/50'
                                            : 'border-border-custom bg-surface-light text-white hover:bg-border-custom'
                                    }`}
                                    onClick={() => setActiveDebugTool((prev) => (prev === 'unit-selector' ? null : 'unit-selector'))}
                                >
                                    <Target size={14} />
                                </button>

                                <div className="w-px h-5 bg-border-custom shrink-0" />

                                {/* Play/pause controls */}
                                <button
                                    type="button"
                                    title={debugPauseMode ? 'Play' : 'Pause'}
                                    aria-label={debugPauseMode ? 'Play' : 'Pause'}
                                    className={`px-3 py-1.5 text-xs rounded border border-border-custom ${
                                        debugPauseMode ? 'bg-primary/20 text-primary border-primary/50' : 'bg-surface-light text-white hover:bg-border-custom'
                                    }`}
                                    onClick={() => setDebugPauseMode(!debugPauseMode)}
                                >
                                    {debugPauseMode ? <Play size={14} /> : <Pause size={14} />}
                                </button>
                                <button
                                    type="button"
                                    title="Next Song"
                                    aria-label="Next Song"
                                    className="px-3 py-1.5 text-xs rounded border border-border-custom bg-surface-light text-white hover:bg-border-custom disabled:opacity-50 disabled:cursor-not-allowed"
                                    disabled={!debugPauseMode}
                                    onClick={advanceOneDebugTick}
                                >
                                    <SkipForward size={14} />
                                </button>
                                <button
                                    type="button"
                                    title={`Dock side: ${dockSide}. Click to switch side`}
                                    aria-label={`Dock side: ${dockSide}. Click to switch side`}
                                    className="px-3 py-1.5 text-xs rounded border border-border-custom bg-surface-light text-white hover:bg-border-custom"
                                    onClick={() => setDockSide((prev) => nextDebugDockSide(prev))}
                                >
                                    <Repeat size={14} />
                                </button>
                            </div>
                        )}
                </>
            </div>

            <div className="flex flex-col flex-1 min-h-0">
                    <div className="flex gap-1 px-2 border-b border-border-custom shrink-0">
                        {inBattle && isAdmin && (
                            <DebugTabButton isActive={activeTab === 'admin'} onClick={() => setActiveTab('admin')}>
                                Admin
                            </DebugTabButton>
                        )}

                        {inBattle && isAdmin && (
                            <DebugTabButton
                                isActive={activeTab === 'battle-actions'}
                                onClick={() => setActiveTab('battle-actions')}
                            >
                                Battle Actions
                            </DebugTabButton>
                        )}

                        {inBattle && isAdmin && (
                            <DebugTabButton
                                isActive={activeTab === 'world-modifiers'}
                                onClick={() => setActiveTab('world-modifiers')}
                            >
                                World Mods
                            </DebugTabButton>
                        )}

                        <DebugTabButton isActive={activeTab === 'game-state'} onClick={() => setActiveTab('game-state')}>
                            Game State
                        </DebugTabButton>

                        <DebugTabButton isActive={activeTab === 'debug-toggles'} onClick={() => setActiveTab('debug-toggles')}>
                            Debug Toggles
                        </DebugTabButton>

                        {inBattle && (
                            <DebugTabButton isActive={activeTab === 'units'} onClick={() => setActiveTab('units')}>
                                Units
                            </DebugTabButton>
                        )}

                        {inBattle && (
                            <DebugTabButton isActive={activeTab === 'orders'} onClick={() => setActiveTab('orders')}>
                                Orders
                            </DebugTabButton>
                        )}

                        {inBattle && (
                            <DebugTabButton
                                isActive={activeTab === 'performance'}
                                onClick={() => setActiveTab('performance')}
                            >
                                Performance
                            </DebugTabButton>
                        )}

                        <DebugTabButton isActive={activeTab === 'player-data'} onClick={() => setActiveTab('player-data')}>
                            {tabLabel}
                        </DebugTabButton>

                        <DebugTabButton isActive={activeTab === 'campaign-data'} onClick={() => setActiveTab('campaign-data')}>
                            Campaign data
                        </DebugTabButton>

                        <DebugTabButton
                            isActive={activeTab === 'characters'}
                            isDisabled={charactersTabGrayed && activeTab !== 'characters'}
                            onClick={() => setActiveTab('characters')}
                            title={charactersTabGrayed ? 'Opens tab and loads characters from /api/account/characters' : undefined}
                        >
                            Characters
                        </DebugTabButton>
                    </div>

                    <div className="flex-1 overflow-auto p-3 min-h-0">{debugTabs}</div>
            </div>
        </div>
    );
}

