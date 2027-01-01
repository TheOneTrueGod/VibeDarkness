import { useEffect } from 'react';
import type { RefObject } from 'react';
import type { BattleSession } from '../../../game/BattleSession';

const SCENE_POLL_MS = 50;

/**
 * Turn based: a scene that plays as the battle opens (`engine.isSceneActive`) waits while this player still reads the
 * objectives card, so its lines are not spoken behind it. Holds only this client, like a `pauseGame` tutorial, and
 * only while a scene is on: without one the battle starts as always. In real time the battle itself waits for the card.
 */
export function useSceneWaitsForCard(sessionRef: RefObject<BattleSession | null>, cardUp: boolean): void {
    useEffect(() => {
        if (!cardUp) return;
        const check = () => {
            const session = sessionRef.current;
            if (session?.getEngine()?.isSceneActive) session.setLocalSimulationHold(true);
        };
        check();
        const id = window.setInterval(check, SCENE_POLL_MS);
        return () => {
            window.clearInterval(id);
            sessionRef.current?.setLocalSimulationHold(false);
        };
    }, [sessionRef, cardUp]);
}
