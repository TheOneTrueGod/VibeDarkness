import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import type { BattleSession } from '../../../game/BattleSession';
import type { BattleNet } from '../../../game/battlenet';
import type {
    BattleDebugBridge,
    BattleDebugSnapshot,
    BattleDebugSnapshotOptions,
} from '../../../../../contexts/DebugConsoleContext';
import { buildAdminDebugActions } from './adminDebugActions';

declare global {
    interface Window {
        /**
         * When > Date.now(), BattleCanvas pauses auto-follow centering to give debug camera focus time.
         * Internal between BattlePhase and BattleCanvas — not part of the debug bridge.
         */
        __minionBattlesDebugAutoFollowPausedUntil?: number;
    }
}

interface UseBattleDebugBridgeParams {
    sessionRef: RefObject<BattleSession | null>;
    netRef: RefObject<BattleNet | null>;
    setBattleBridge: (bridge: BattleDebugBridge | null) => void;
}

/** Debug bridge registration (no eager toJSON). Admin actions are admin commands, see adminDebugActions. */
export function useBattleDebugBridge({
    sessionRef,
    netRef,
    setBattleBridge,
}: UseBattleDebugBridgeParams) {
    const snapshotRef = useRef<BattleDebugSnapshot>({ gameTick: null, gameState: null, synchash: null });
    /** Tick for which `snapshotRef.current.gameState` was last serialized. */
    const gameStateTickRef = useRef<number | null>(null);

    useEffect(() => {
        const refreshMeta = (): BattleDebugSnapshot => {
            const engine = sessionRef.current?.getEngine();
            if (!engine) {
                snapshotRef.current = { gameTick: null, gameState: null, synchash: null };
                gameStateTickRef.current = null;
                return snapshotRef.current;
            }
            const gameTick = typeof engine.gameTick === 'number' ? engine.gameTick : null;
            // Match BattleSession / checkpoint synchash — O(1), not a full-state hash.
            const synchash = engine.getRuntimeFingerprintHex();
            if (
                snapshotRef.current.gameTick !== gameTick ||
                snapshotRef.current.synchash !== synchash
            ) {
                snapshotRef.current = {
                    ...snapshotRef.current,
                    gameTick,
                    synchash,
                };
            }
            return snapshotRef.current;
        };

        const bridge: BattleDebugBridge = {
            setUnitHover: (unitId) => {
                sessionRef.current?.getRenderer()?.setDebugUnitOutline(unitId);
                if (!unitId) {
                    window.__minionBattlesDebugAutoFollowPausedUntil = Date.now();
                    return;
                }
                const engine = sessionRef.current?.getEngine();
                const camera = sessionRef.current?.getCamera();
                if (!engine || !camera) return;
                const unit = engine.getUnit(unitId);
                if (!unit) return;
                camera.snapTo(unit.x, unit.y, unit.radius);
                window.__minionBattlesDebugAutoFollowPausedUntil = Date.now() + 2500;
            },
            ...buildAdminDebugActions({
                getNet: () => netRef.current,
                getInteraction: () => sessionRef.current?.getInteractionManager() ?? null,
            }),
            logLocalStateToLobby: async () => {
                const net = netRef.current;
                if (!net) {
                    console.warn('[BattlePhase] debug log local state: BattleNet not ready');
                    return;
                }
                try {
                    await net.debugLogLocalStateAndSubmitSnapshot();
                } catch (e) {
                    console.error('[BattlePhase] debugLogLocalStateAndSubmitSnapshot failed:', e);
                }
            },
            triggerDesync: () => {
                sessionRef.current?.triggerDebugDesyncOnce();
            },
            triggerReplayFromStart: () => {
                void sessionRef.current?.replayMissionFromStart();
            },
            getSnapshot: (options?: BattleDebugSnapshotOptions) => {
                refreshMeta();
                if (!options?.includeGameState) {
                    return snapshotRef.current;
                }
                const engine = sessionRef.current?.getEngine();
                if (!engine) return snapshotRef.current;
                const gameTick = typeof engine.gameTick === 'number' ? engine.gameTick : null;
                if (
                    snapshotRef.current.gameState != null &&
                    gameStateTickRef.current === gameTick
                ) {
                    return snapshotRef.current;
                }
                snapshotRef.current = {
                    ...snapshotRef.current,
                    gameTick,
                    gameState: engine.toJSON() as unknown as Record<string, unknown>,
                    synchash: engine.getRuntimeFingerprintHex(),
                };
                gameStateTickRef.current = gameTick;
                return snapshotRef.current;
            },
            getWorldModifiersDebug: () => {
                const engine = sessionRef.current?.getEngine();
                return engine ? engine.getWorldModifiersDebugSnapshot() : [];
            },
        };
        setBattleBridge(bridge);
        return () => {
            sessionRef.current?.getRenderer()?.setDebugUnitOutline(null);
            sessionRef.current?.getInteractionManager()?.clearAdminTargetPick();
            setBattleBridge(null);
        };
    }, [sessionRef, netRef, setBattleBridge]);

    // Reset cached snapshot state on unmount. Full engine toJSON / synchash hashing is on-demand
    // via getSnapshot({ includeGameState }).
    useEffect(() => {
        return () => {
            snapshotRef.current = { gameTick: null, gameState: null, synchash: null };
            gameStateTickRef.current = null;
        };
    }, []);
}
