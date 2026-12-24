import { useEffect, useRef, useState, type RefObject } from 'react';
import type { DarknessUpgradesState, PlayerState } from '../../../../../types';
import type { MinionBattlesApi } from '../../../api/minionBattlesApi';
import type { BattleInitPhase } from '../../../game/battleBootstrap';
import { BattleSession, type BattleSessionEvent } from '../../../game/BattleSession';
import { fetchBattleAssets } from '../../../game/fetchBattleAssets';
import { RealtimeInputController } from '../../../game/realtimeInput/RealtimeInputController';
import { RealtimeBattleNet } from '../../../game/realtimenet/RealtimeBattleNet';
import type { SerializedGameState } from '../../../game/types';
import { SPECTATOR_ID, isControlEnemy } from '../../../state';
import { DARK_AWAKENING, MISSION_MAP } from '../../../storylines';
import type { VictorySnapshot } from '../../../storylines/victoryHealthConversion';
import { resolveHostDarknessUpgrades } from '../battlePhase/resolveHostDarknessUpgrades';
import { useRealtimeMessages } from './useRealtimeMessages';

/** What one mounted real-time battle is made of. The engine and camera are replaced now and then: ask the session. */
export interface RealtimeBattle {
    session: BattleSession;
    net: RealtimeBattleNet;
    input: RealtimeInputController;
}

interface UseRealtimeBattleLifecycleParams {
    api: MinionBattlesApi;
    missionId: string;
    playerId: string;
    isHost: boolean;
    players: Record<string, PlayerState>;
    characterSelections: Record<string, string>;
    initialGameState?: Record<string, unknown> | null;
    onLoadDarknessUpgrades?: () => Promise<DarknessUpgradesState | undefined>;
    /** Reports the host's active upgrade node ids once the battle is loaded (all clients). */
    onActiveDarknessUpgradeNodeIds?: (nodeIds: string[]) => void;
    /** Must be stable: the session keeps the first one. The same goes for `onDefeat`. */
    onVictory: (missionResult: string, hungerLoss?: number, snapshot?: VictorySnapshot) => void;
    onDefeat: () => void;
    sessionRef: RefObject<BattleSession | null>;
    onSessionEventRef: RefObject<(ev: BattleSessionEvent, session: BattleSession) => void>;
}

function hasCharacter(selection: string | undefined): boolean {
    return !!selection && selection !== SPECTATOR_ID && !isControlEnemy(selection);
}

/** The lobby host when the battle opened; null until the lobby has one. The role does not move during a battle. */
function useBattleHostId(players: Record<string, PlayerState>, playerId: string, isHost: boolean): string | null {
    const current = isHost ? playerId : (Object.values(players).find((p) => p.isHost)?.id ?? null);
    const [hostPlayerId, setHostPlayerId] = useState(current);
    if (hostPlayerId === null && current !== null) setHostPlayerId(current);
    return hostPlayerId;
}

/**
 * Builds the session, the net and the input controller of a real-time battle, and takes them down again. Everything is
 * made inside one effect, so React's double mount in development gets a complete second set. Re-renders the caller
 * whenever the engine was replaced.
 */
export function useRealtimeBattleLifecycle({
    api,
    missionId,
    playerId,
    isHost,
    players,
    characterSelections,
    initialGameState,
    onLoadDarknessUpgrades,
    onActiveDarknessUpgradeNodeIds,
    onVictory,
    onDefeat,
    sessionRef,
    onSessionEventRef,
}: UseRealtimeBattleLifecycleParams): {
    battle: RealtimeBattle | null;
    battleInitPhase: BattleInitPhase;
    loadFailed: boolean;
} {
    const [battle, setBattle] = useState<RealtimeBattle | null>(null);
    const [battleInitPhase, setBattleInitPhase] = useState<BattleInitPhase>('fetching_assets');
    const [loadFailed, setLoadFailed] = useState(false);
    const [, setEngineVersion] = useState(0);

    const netRef = useRef<RealtimeBattleNet | null>(null);
    const hostPlayerId = useBattleHostId(players, playerId, isHost);
    const { sendRealtimeMessage, peerLinks } = useRealtimeMessages(
        netRef,
        Object.keys(players).filter((id) => id !== playerId),
    );
    // Read live: the host waits for whoever has a character now.
    const characterSelectionsRef = useRef(characterSelections);
    characterSelectionsRef.current = characterSelections;

    useEffect(() => {
        if (hostPlayerId === null) return;
        let effectAlive = true;
        const mission = MISSION_MAP[missionId] ?? DARK_AWAKENING;

        const session = new BattleSession({
            api,
            missionId,
            playerId,
            isHost: hostPlayerId === playerId,
            onVictory,
            onDefeat,
        });
        session.updateLobbyContext(players, characterSelections);
        sessionRef.current = session;
        const unsubscribeSession = session.subscribe((ev) => onSessionEventRef.current(ev, session));

        /** Host: a new battle. A page reload goes on from the server's snapshot instead and never gets here. */
        const loadFreshMission = async (): Promise<void> => {
            const battleSeed = initialGameState?.battleSeed;
            if (typeof battleSeed !== 'number') throw new Error('battleSeed missing from game payload');
            const upgrades = await resolveHostDarknessUpgrades({
                api,
                missionId,
                playerId,
                players,
                characterSelections,
                onLoadDarknessUpgrades,
            });
            if (!effectAlive) return;
            await session.load({
                players,
                characterSelections,
                battleSeed,
                initialSnapshot: (initialGameState as SerializedGameState | null | undefined) ?? undefined,
                darknessUpgradeBonuses: upgrades?.bonuses,
                darknessUpgradeNodeIds: upgrades?.activeNodeIds,
            });
        };

        /** Once per battle, as `runBattleBootstrap` does for a turn-based one. */
        const reportFirstLoad = (): void => {
            onActiveDarknessUpgradeNodeIds?.(session.getEngine()?.darknessUpgradeNodeIds ?? []);
            // The engine already has the mission's start knowledge; also record it on this player's own account.
            const startKnowledgeKeys = mission.startRewards?.knowledgeKeys ?? [];
            if (startKnowledgeKeys.length === 0 || !hasCharacter(characterSelections[playerId])) return;
            api.grantBattleStartKnowledge(startKnowledgeKeys).catch((err: unknown) => {
                console.error('[RealtimeBattlePhase] grantBattleStartKnowledge failed:', err);
            });
        };
        let hasLoaded = false;

        const net = new RealtimeBattleNet({
            session,
            api: api.getLobbyClient(),
            lobbyId: api.getLobbyId(),
            gameId: api.getGameId(),
            playerId,
            hostPlayerId,
            send: sendRealtimeMessage,
            peerLinks,
            getExpectedPlayerIds: () =>
                Object.entries(characterSelectionsRef.current)
                    .filter(([, selection]) => hasCharacter(selection))
                    .map(([id]) => id),
            loadFreshMission,
            onEngineReplaced: () => {
                input.handleEngineReplaced();
                if (!hasLoaded) {
                    hasLoaded = true;
                    reportFirstLoad();
                }
                showWhenReady();
                setEngineVersion((version) => version + 1);
            },
        });
        netRef.current = net;

        const input = new RealtimeInputController({
            getEngine: () => session.getEngine(),
            camera: () => session.getCamera(),
            renderer: () => session.getRenderer(),
            session,
            playerId,
            net,
        });
        input.attach();

        /**
         * Show the battlefield once it stays: the host's first engine is replaced by the server's copy a moment later,
         * unless a player is still missing.
         */
        const showWhenReady = (): void => {
            const { phase, waitingFor } = net.getStatus();
            if (session.getEngine() && (phase !== 'starting' || waitingFor.length > 0)) setBattleInitPhase('ready');
        };
        net.subscribe(showWhenReady);

        // Drawing the own unit ahead (joiners) belongs here: it needs `net.follower`, the engine and the renderer.

        setBattle({ session, net, input });

        void (async () => {
            try {
                await fetchBattleAssets(api, playerId, mission.getFetchSegmentIds());
                if (!effectAlive) return;
                setBattleInitPhase('loading_battle');
                await net.start();
            } catch (err) {
                if (!effectAlive) return;
                console.error('[RealtimeBattlePhase] could not load the battle:', err);
                net.stop();
                setLoadFailed(true);
            }
        })();

        return () => {
            effectAlive = false;
            // Keys first, so a held direction is let go while the net can still say so.
            input.destroy();
            net.stop();
            if (netRef.current === net) netRef.current = null;
            unsubscribeSession();
            session.destroy();
            if (sessionRef.current === session) sessionRef.current = null;
        };
        // Built once per battle, like the turn-based lifecycle: later props are read through refs.
    }, [hostPlayerId]);

    return { battle, battleInitPhase, loadFailed };
}
