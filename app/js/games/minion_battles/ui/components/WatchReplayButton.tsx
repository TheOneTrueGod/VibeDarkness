import React from 'react';
import { TestIds } from '../../../../testing/testIds';

/** Watch Replay on the victory and defeat screens. Pass `onClick` from `useEndScreenReplay`. */
export default function WatchReplayButton({ onClick }: { onClick: () => void }) {
    return (
        <button
            type="button"
            data-testid={TestIds.endScreenWatchReplay}
            className="px-4 py-2 bg-dark-600 hover:bg-dark-500 text-white font-medium rounded transition-colors"
            title="Watch this battle again from the start, then come back here"
            onClick={onClick}
        >
            Watch Replay
        </button>
    );
}
