import React from 'react';
import { BookOpen } from 'lucide-react';
import {
    MISSION_OVERLAY_LAYERS,
    type MissionOverlayLayer,
} from '../../../games/minion_battles/storylines/missionOverview/missionOverlayShapes';
import { TestIds } from '../../../testing/testIds';

interface Props {
    layers: ReadonlySet<MissionOverlayLayer>;
    counts: ReadonlyMap<MissionOverlayLayer, number>;
    onToggle: (id: MissionOverlayLayer) => void;
    /** Whether the story view is open over the map. */
    storyOpen: boolean;
    onToggleStory: () => void;
}

function toHex(color: number): string {
    return `#${color.toString(16).padStart(6, '0')}`;
}

/** Right-hand list of map overlay layers for the Mission Overview. */
export default function MissionOverlaySidebar({ layers, counts, onToggle, storyOpen, onToggleStory }: Props) {
    return (
        <aside data-classname="MissionOverlaySidebar" className="flex w-52 shrink-0 flex-col border-l border-border-custom bg-surface">
            <div className="shrink-0 border-b border-border-custom p-2">
                <button
                    type="button"
                    data-testid={TestIds.missionOverviewStoryButton}
                    onClick={onToggleStory}
                    aria-pressed={storyOpen}
                    title="Read the mission's story text, mid-battle lines and choices"
                    className={`flex w-full items-center justify-center gap-1.5 rounded border px-2 py-1.5 text-xs font-semibold transition-colors ${
                        storyOpen ? 'border-primary bg-surface-light text-white' : 'border-primary text-primary hover:bg-surface-light'
                    }`}
                >
                    <BookOpen size={14} />
                    {storyOpen ? 'Back to map' : 'Story & choices'}
                </button>
            </div>
            <h2 className="shrink-0 border-b border-border-custom px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted">
                Layers
            </h2>
            <div className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-2">
                {MISSION_OVERLAY_LAYERS.map((layer) => {
                    const on = layers.has(layer.id);
                    const count = counts.get(layer.id) ?? 0;
                    return (
                        <label
                            key={layer.id}
                            data-testid={`${TestIds.missionOverviewLayerPrefix}${layer.id}`}
                            className={`flex cursor-pointer items-center gap-2 rounded border px-2 py-1.5 text-xs transition-colors ${
                                on ? 'border-border-custom bg-surface-light text-white' : 'border-transparent text-gray-400 hover:text-gray-200'
                            } ${count === 0 ? 'opacity-50' : ''}`}
                        >
                            <input type="checkbox" checked={on} onChange={() => onToggle(layer.id)} className="accent-primary" />
                            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: toHex(layer.color) }} />
                            <span className="min-w-0 flex-1">{layer.label}</span>
                            <span className="tabular-nums text-muted">{count}</span>
                        </label>
                    );
                })}
            </div>
        </aside>
    );
}
