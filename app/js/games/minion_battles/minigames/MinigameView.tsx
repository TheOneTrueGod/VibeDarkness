/** Renders the view for a minigame def's `kind`. Add a case per new kind in `minigameTypes.ts`. */
import React from 'react';
import type { MinigameViewProps } from './minigameViewProps';
import FishingMinigame from './fishing/FishingMinigame';

export default function MinigameView({ def, seed, onComplete }: MinigameViewProps) {
    switch (def.kind) {
        case 'fishing':
            return <FishingMinigame def={def} seed={seed} onComplete={onComplete} />;
    }
}
