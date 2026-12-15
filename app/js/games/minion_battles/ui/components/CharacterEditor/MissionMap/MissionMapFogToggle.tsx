import React from 'react';
import { Eye, EyeOff } from 'lucide-react';

interface Props {
    enabled: boolean;
    onToggle: () => void;
}

/** Admin-only switch in the map's upper left corner that turns the fog of war off and on. */
export default function MissionMapFogToggle({ enabled, onToggle }: Props) {
    const Icon = enabled ? EyeOff : Eye;
    return (
        <button
            type="button"
            data-classname="MissionMapFogToggle"
            aria-pressed={enabled}
            onClick={onToggle}
            className="absolute top-2 left-2 z-10 flex items-center gap-1.5 rounded-md border border-border-custom bg-dark-900/90 px-2 py-1 text-xs text-muted hover:text-white hover:border-primary cursor-pointer"
        >
            <Icon size={14} aria-hidden />
            Fog of war: {enabled ? 'On' : 'Off'}
        </button>
    );
}
