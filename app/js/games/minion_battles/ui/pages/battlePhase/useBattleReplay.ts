/**
 * In-battle replay: rebuild the battle from tick 0 and play it, in real time, up to the tick the live
 * battle was on when Replay was pressed. The live battle keeps running underneath; the replay draws on
 * its own engine / renderer / camera and returns to the live view when it finishes or is stopped.
 *
 * Started from the sidebar-header Replay button through `battleReplayControl`.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import type { MinionBattlesApi } from '../../../api/minionBattlesApi';
import type { BattleSession } from '../../../game/BattleSession';
import { Camera } from '../../../game/Camera';
import { GameRenderer } from '../../../game/GameRenderer';
import type { GameEngine } from '../../../game/GameEngine';
import { MISSION_MAP } from '../../../storylines';
import { Replay } from '../../../replay/Replay';
import { registerBattleReplayHandler, setBattleReplayPhase } from '../../../replay/battleReplayControl';
import { useToast } from '../../../../../contexts/ToastContext';

export interface BattleReplayView {
    replay: Replay;
    engine: GameEngine;
    camera: Camera;
    renderer: GameRenderer;
}

export interface BattleReplayProgress {
    tick: number;
    untilTick: number;
    /** True when the replay stopped short of `untilTick` (see `ReplayEndReason`): the view stays up, frozen. */
    stalled: boolean;
}

export interface UseBattleReplayResult {
    /** Set while a replay is on screen. */
    view: BattleReplayView | null;
    progress: BattleReplayProgress | null;
    stop: () => void;
}

export function useBattleReplay(args: {
    api: MinionBattlesApi;
    sessionRef: MutableRefObject<BattleSession | null>;
    missionId: string;
    playerId: string;
}): UseBattleReplayResult {
    const { api, sessionRef, missionId, playerId } = args;
    const { showToast } = useToast();
    const [view, setView] = useState<BattleReplayView | null>(null);
    const [progress, setProgress] = useState<BattleReplayProgress | null>(null);
    /** Bumped on every start / stop so a slow fetch from an abandoned start is dropped. */
    const generationRef = useRef(0);

    const stop = useCallback(() => {
        generationRef.current += 1;
        setView(null);
        setProgress(null);
        setBattleReplayPhase('idle');
    }, []);

    const start = useCallback(() => {
        const session = sessionRef.current;
        const liveEngine = session?.getEngine();
        const mission = MISSION_MAP[missionId];
        if (!session || !liveEngine || !mission) return;
        const untilTick = liveEngine.gameTick;
        const liveZoom = session.getCamera()?.zoom ?? null;
        const generation = ++generationRef.current;
        setBattleReplayPhase('loading');

        const lobbyClient = api.getLobbyClient();
        const lobbyId = api.getLobbyId();
        const gameId = api.getGameId();
        void Promise.all([
            lobbyClient.getBattleInitialState(lobbyId, gameId, playerId),
            lobbyClient.getBattleOrdersRange(lobbyId, gameId, { playerId, sinceTick: 0 }),
        ])
            .then(([initial, range]) => {
                if (generation !== generationRef.current) return;
                if (initial == null) {
                    showToast('Replay unavailable: this battle has no saved starting state', 'error');
                    stop();
                    return;
                }
                const replay = new Replay({
                    initialState: initial.state,
                    orders: range.orders,
                    mission,
                    localPlayerId: playerId,
                    untilTick,
                });
                const engine = replay.getEngine();
                const terrainManager = engine.terrainManager;
                if (!terrainManager) {
                    replay.dispose();
                    stop();
                    return;
                }
                const renderer = new GameRenderer();
                renderer.setTerrain(terrainManager);
                renderer.setMissionLightConfig(mission.lightLevelEnabled ?? true, mission.globalLightLevel ?? 0);
                const camera = new Camera(800, 600, terrainManager.grid.worldWidth, terrainManager.grid.worldHeight);
                if (liveZoom != null) camera.setZoomLevel(liveZoom);
                // Open on the player's unit; BattleCanvas then follows it like the live view.
                const localUnit = engine.getLocalPlayerUnit();
                if (localUnit) camera.snapTo(localUnit.x, localUnit.y);
                setView({ replay, engine, camera, renderer });
                setProgress({ tick: engine.gameTick, untilTick, stalled: false });
                setBattleReplayPhase('playing');
                replay.play();
            })
            .catch((err: unknown) => {
                if (generation !== generationRef.current) return;
                showToast(err instanceof Error ? `Replay failed: ${err.message}` : 'Replay failed', 'error');
                stop();
            });
    }, [api, missionId, playerId, sessionRef, showToast, stop]);

    // Register once per mount (through a ref): re-registering would reset the button's phase mid-replay.
    const startRef = useRef(start);
    startRef.current = start;
    useEffect(() => registerBattleReplayHandler({ start: () => startRef.current(), stop }), [stop]);

    // Track progress; leave the replay once it reaches the tick it was started at.
    useEffect(() => {
        if (!view) return;
        return view.replay.subscribe((state) => {
            const stalled = state.endReason === 'stalled';
            setProgress((prev) => (prev ? { ...prev, tick: state.tick, stalled } : prev));
            // Reaching "now" returns to the live view. A stall holds the last frame with an explanation
            // (instead of silently jumping to the present); the player leaves with Exit replay.
            if (state.endReason === 'reached') stop();
        });
    }, [view, stop]);

    // A replay owns its engine and renderer: release both when it leaves the screen (stop, finish, unmount).
    useEffect(() => {
        if (!view) return;
        return () => {
            view.replay.dispose();
            view.renderer.destroy();
        };
    }, [view]);

    // Stopping during the fetch on unmount: drop the late result.
    useEffect(
        () => () => {
            generationRef.current += 1;
        },
        [],
    );

    return { view, progress, stop };
}
