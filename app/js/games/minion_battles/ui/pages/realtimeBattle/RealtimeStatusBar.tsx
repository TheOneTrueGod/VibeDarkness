import React, { useCallback, useRef, useState } from 'react';
import type { RealtimeNetNotice } from '../../../game/realtimenet/RealtimeBattleNet';
import { BattleOptionsButton, BattleOptionsCard } from '../../components/BattleOptionsCard';
import RealtimeStatusPlaque, { type RealtimeStatusPlaqueProps } from '../../components/realtime/RealtimeStatusPlaque';

export const REALTIME_NOTICE_TEXT: Record<RealtimeNetNotice, string> = {
    'server-unreachable': "Can't reach the server. Trying again…",
    'repeated-desync': 'The battle keeps getting out of sync, so it was paused. Press Space to try again.',
};

interface RealtimeStatusBarProps extends Omit<RealtimeStatusPlaqueProps, 'notice' | 'trailing'> {
    notice: RealtimeNetNotice | null;
}

/** The line above the ability cards of a real-time battle: the status plaque with the Options gear beside it. */
export default function RealtimeStatusBar({ notice, ...plaqueProps }: RealtimeStatusBarProps) {
    const [optionsOpen, setOptionsOpen] = useState(false);
    const optionsButtonRef = useRef<HTMLButtonElement | null>(null);
    const closeOptions = useCallback(() => setOptionsOpen(false), []);
    const strip = plaqueProps.variant === 'strip';
    // Keeps keyboard focus on the battle, so Space stays the pause key.
    const gear = (
        <div className="flex-none" onMouseDown={(e) => e.preventDefault()}>
            <BattleOptionsButton
                open={optionsOpen}
                onToggle={() => setOptionsOpen((open) => !open)}
                buttonRef={optionsButtonRef}
            />
        </div>
    );

    return (
        <div data-classname="RealtimeStatusBar" className="relative flex w-full shrink-0 items-center">
            <BattleOptionsCard open={optionsOpen} onClose={closeOptions} anchorRef={optionsButtonRef} />
            <div className="min-w-0 flex-1">
                <RealtimeStatusPlaque
                    {...plaqueProps}
                    notice={notice && REALTIME_NOTICE_TEXT[notice]}
                    trailing={strip ? gear : undefined}
                />
            </div>
            {!strip && <div className="ml-2 flex-none">{gear}</div>}
        </div>
    );
}
