/**
 * ComboMeter - scoreboard-style "COMBO: 012" badge shown just above the "Your Turn" plaque
 * while the local player has a combo in progress (see getComboMeterCount), with an "End Combo"
 * button along its bottom.
 *
 * Same starburst badge as BattleNoticeSlot: black outer layer, yellow inner layer inset by the
 * border width. Polls the engine itself (the battle page does not re-render every tick) and only
 * re-renders when the count changes. Only the End Combo button takes pointer events; it is enabled
 * at a combo pause plane and disabled while the game plays (see `TurnIndicatorEndComboAction`).
 */

import React, { useEffect, useState } from 'react';
import type { GameEngine } from '../../game/GameEngine';
import { starburstClipPath } from './battleNotices';
import { formatComboMeterCount, getComboMeterCount } from './comboMeterCount';
import type { TurnIndicatorEndComboAction } from './TurnIndicator';

const STARBURST_CLIP = starburstClipPath(12, 0.85);
const STARBURST_BORDER_PX = 3;
const POLL_INTERVAL_MS = 100;

export interface ComboMeterBadgeProps {
    count: number;
    /** The End Combo button; omitted = no button (e.g. a spectator view). */
    endCombo?: TurnIndicatorEndComboAction;
}

/** The badge itself, for a given count (also rendered by the Turn Plaque Storybook entry). */
export function ComboMeterBadge({ count, endCombo }: ComboMeterBadgeProps) {
    return (
        <div className="pointer-events-none" role="status" aria-live="polite" aria-label={`Combo ${count}`}>
            <style>{`@keyframes combo-meter-bump{from{transform:scale(1.25)}to{transform:scale(1)}}`}</style>
            {/* Re-keyed per count so each new hit replays the bump. */}
            <div key={count} className="relative" style={{ animation: 'combo-meter-bump 160ms ease-out' }}>
                {/* Outer black layer (border) */}
                <div
                    className="absolute inset-0 bg-black"
                    style={{ clipPath: STARBURST_CLIP }}
                    aria-hidden="true"
                />
                {/* Inner yellow layer */}
                <div
                    className="absolute bg-yellow-400"
                    style={{ inset: `${STARBURST_BORDER_PX}px`, clipPath: STARBURST_CLIP }}
                    aria-hidden="true"
                />
                <div className="relative flex min-h-[5.75rem] min-w-[11rem] flex-col items-center justify-center gap-1.5 px-9 py-4">
                    <span className="font-mono text-base font-extrabold tracking-wider text-black" aria-hidden="true">
                        COMBO: {formatComboMeterCount(count)}
                    </span>
                    {endCombo && (
                        <button
                            type="button"
                            className="pointer-events-auto rounded border-2 border-black bg-black px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-yellow-300 transition-colors enabled:hover:bg-yellow-300 enabled:hover:text-black disabled:cursor-not-allowed disabled:border-black/40 disabled:bg-transparent disabled:text-black/40"
                            disabled={endCombo.disabled}
                            title={endCombo.title}
                            onClick={endCombo.onEndCombo}
                        >
                            End Combo
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}

export interface ComboMeterProps {
    getEngine: () => GameEngine | null;
    endCombo?: TurnIndicatorEndComboAction;
}

export default function ComboMeter({ getEngine, endCombo }: ComboMeterProps) {
    const [count, setCount] = useState<number | null>(() => getComboMeterCount(getEngine()));

    useEffect(() => {
        const poll = () => setCount(getComboMeterCount(getEngine()));
        poll();
        const id = window.setInterval(poll, POLL_INTERVAL_MS);
        return () => window.clearInterval(id);
    }, [getEngine]);

    if (count == null) return null;
    return <ComboMeterBadge count={count} endCombo={endCombo} />;
}
