/**
 * The chapter's Mission Map as a picture behind story and Prepare screens: fogged as the character
 * sees it, the current mission ringed, and no interaction (no pointer, focus, pan or zoom).
 */
import React, { useMemo, useRef } from 'react';
import type { CampaignCharacter } from '../../../../character_defs/CampaignCharacter';
import { getCampaignChapters } from '../../../../storylines/unlock';
import MissionMapCanvas from './MissionMapCanvas';
import { buildMissionMapLayout } from './missionMapLayout';
import type { MissionMapBackdropTarget } from './missionMapBackdropModel';
import { completedMapNodeKeys, revealedNodeKeysFor } from './missionMapProgress';
import { CIRCLE_R } from './missionMapHelpers';

const HIGHLIGHT_COLOR = '#fde047'; // yellow-300

const ignore = (): void => {};

interface MissionMapBackdropProps {
    target: MissionMapBackdropTarget;
    /** Whose progress to draw (null, e.g. a spectator: no progress). */
    character: CampaignCharacter | null;
}

export default function MissionMapBackdrop({ target, character }: MissionMapBackdropProps) {
    const { storyline, chapter, nodeKey } = target;
    const svgRef = useRef<SVGSVGElement>(null);
    const layout = useMemo(
        () => buildMissionMapLayout(storyline, getCampaignChapters(storyline, { isAdmin: true }), chapter, false),
        [storyline, chapter],
    );
    const missionResults = character?.missionResults[storyline.id] ?? [];
    const questResults = character?.questResults[storyline.id] ?? [];
    const revealed = revealedNodeKeysFor(storyline, layout, missionResults, questResults, [nodeKey]);
    const current = layout.posMap.get(nodeKey);

    return (
        <div
            data-classname="MissionMapBackdrop"
            className="pointer-events-none absolute inset-0 z-0 select-none"
            aria-hidden
            // Takes the nodes out of the tab order as well.
            ref={(el) => el?.setAttribute('inert', '')}
        >
            <MissionMapCanvas
                fill
                svgRef={svgRef}
                storyline={storyline}
                isAdmin={false}
                viewBox={layout.viewBox}
                mapDividers={layout.mapDividers}
                mapRegions={layout.mapRegions}
                background={layout.background}
                fog={layout.fog ? { def: layout.fog, revealedNodeKeys: revealed } : null}
                missions={layout.missions}
                questBanksOnMap={layout.questBanksOnMap}
                posMap={layout.posMap}
                completedNodeKeys={completedMapNodeKeys(layout, missionResults, questResults)}
                unlockedIds={revealed}
                missionResults={missionResults}
                questResults={questResults}
                hoveredId={null}
                pressedId={null}
                tooltip={null}
                bankTooltip={null}
                setHoveredId={ignore}
                setPressedId={ignore}
                onNodeClick={ignore}
                onNodeEnter={ignore}
                onNodeLeave={ignore}
                onQuestBankClick={ignore}
                overlay={current && (
                    <g data-classname="MissionMapCurrentNode" transform={`translate(${current.x}, ${current.y})`}>
                        <circle r={CIRCLE_R + 16} fill={HIGHLIGHT_COLOR} fillOpacity={0.18} />
                        <circle r={CIRCLE_R + 7} fill="none" stroke={HIGHLIGHT_COLOR} strokeWidth={4}>
                            <animate attributeName="stroke-opacity" values="1;0.45;1" dur="2s" repeatCount="indefinite" />
                        </circle>
                    </g>
                )}
            />
        </div>
    );
}
