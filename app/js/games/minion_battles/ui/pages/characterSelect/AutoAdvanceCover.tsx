import React from 'react';
import { GameLoadingScreen } from '../../../../../components/GameLoadingScreen';

interface AutoAdvanceCoverProps {
    active: boolean;
    children: React.ReactNode;
}

/**
 * Shows the loading screen in place of Character Select while it advances by itself. The screen stays
 * mounted (the ability picker has to report before the automatic Ready goes out) but is hidden.
 *
 * Wrap the whole screen, not a panel inside it: a cover nested in a z-indexed panel paints below the
 * bottom row's own z-indexed badges.
 */
export function AutoAdvanceCover({ active, children }: AutoAdvanceCoverProps) {
    return (
        <>
            <div className={active ? 'contents invisible' : 'contents'}>{children}</div>
            {active && (
                <div className="fixed inset-0 z-50 flex bg-background">
                    <GameLoadingScreen />
                </div>
            )}
        </>
    );
}
