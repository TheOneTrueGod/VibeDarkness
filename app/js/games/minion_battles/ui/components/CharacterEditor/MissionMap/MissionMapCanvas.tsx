import React from 'react';
import type { MissionResult } from '../../../../../../types';
import type { CampaignChapterDef, CampaignMapFogDef, StorylineDef } from '../../../../storylines/types';
import type { IBaseMissionDef } from '../../../../storylines/BaseMissionDef';
import type { QuestResult, QuestSlotBank } from '../../../../storylines/questTypes';
import { countQuestBankClears } from '../../../../storylines/unlock';
import { MISSION_MAP } from '../../../../storylines/index';
import { missionMapEdgeStroke, questBankMapNodeKey } from '../questBankUi';
import { MissionNode, QuestBankNode } from './MissionMapNodes';
import MissionMapBackground from './MissionMapBackground';
import type { BuiltMapBackground } from './segmentGridBackground';
import MissionMapFogLayer from './MissionMapFogLayer';
import { buildMissionMapFog } from './missionMapFog';
import { MAP_DIVIDER_INSET, MAP_REGION_CORNER_R, MAP_REGION_LABEL_INSET, type QuestBankTooltipData, type TooltipData } from './missionMapHelpers';
import { BOSS_GRADIENT_ID, MISSION_MAP_NODE_THEMES, MISSION_MAP_SIDE_QUEST_PURPLE, questBankNodeKind } from './missionMapNodeThemes';
import { useMapPanZoom } from './useMapPanZoom';
import { questBankPips } from './missionMapHelpers';
import { findRunByQuestDefId, type ActiveQuestRunsMap } from '../../../../storylines/activeQuestRuns';

interface Props {
    svgRef: React.RefObject<SVGSVGElement | null>;
    storyline: StorylineDef;
    isAdmin: boolean;
    viewBox: { vbX: number; vbY: number; vbW: number; vbH: number };
    mapDividers: NonNullable<CampaignChapterDef['mapDividers']>;
    /** Labelled boxes around groups of nodes (default none). */
    mapRegions?: NonNullable<CampaignChapterDef['mapRegions']>;
    /** Chapter background drawn under everything else (from `buildMissionMapLayout`). */
    background?: BuiltMapBackground | null;
    /**
     * Fog of war (default none): nodes outside `revealedNodeKeys`, and lines to them, are not drawn,
     * and the background is dimmed except around the revealed ones.
     */
    fog?: { def: CampaignMapFogDef; revealedNodeKeys: ReadonlySet<string> } | null;
    /** Fraction of the panel width to draw the map at (default 1). Ignored with `fill`. */
    mapScale?: number;
    /**
     * Fill the parent (which must have a height): zoomed out, the whole map fits inside it, centred.
     * Off: the map is drawn at its own aspect ratio, `mapScale` of the parent's width.
     */
    fill?: boolean;
    missions: { id: string; def: IBaseMissionDef | undefined; pos: { x: number; y: number }; isSide: boolean }[];
    questBanksOnMap: QuestSlotBank[];
    posMap: Map<string, { x: number; y: number }>;
    completedNodeKeys: Set<string>;
    /** The character's quest runs (for the mission progress pips on dedicated quest nodes). */
    activeQuestRuns?: ActiveQuestRunsMap;
    /** Quest bank node ids with at least one prep/active run among their quests. */
    inProgressQuestBankIds?: Set<string>;
    /** Quest banks whose gates are met; the rest draw locked. Omitted: every bank draws unlocked. */
    unlockedQuestBankIds?: Set<string>;
    unlockedIds: Set<string>;
    missionResults: MissionResult[];
    questResults: QuestResult[];
    hoveredId: string | null;
    pressedId: string | null;
    tooltip: TooltipData | null;
    bankTooltip: QuestBankTooltipData | null;
    setHoveredId: React.Dispatch<React.SetStateAction<string | null>>;
    setPressedId: React.Dispatch<React.SetStateAction<string | null>>;
    onNodeClick: (id: string, svgPosX: number, svgPosY: number) => void;
    onNodeEnter: (id: string, svgPosX: number, svgPosY: number) => void;
    onNodeLeave: (id: string) => void;
    onQuestBankClick: (bank: QuestSlotBank, svgPosX: number, svgPosY: number) => void;
    /** Extra SVG drawn above every node (e.g. the Campaign Summary facepiles). */
    overlay?: React.ReactNode;
    /** Called when the player pans or zooms the map (tooltips anchored to the old view should close). */
    onViewChange?: () => void;
}

/**
 * The SVG map: chapter background, dividers, region boxes, connection lines, mission nodes and quest-bank nodes.
 * Mouse wheel zooms toward the cursor and left-drag pans (`useMapPanZoom`); `viewBox` is the fully
 * zoomed-out view and sets the drawn size.
 */
export default function MissionMapCanvas({
    svgRef,
    storyline,
    isAdmin,
    viewBox,
    mapDividers,
    mapRegions = [],
    background = null,
    fog = null,
    mapScale = 1,
    fill = false,
    missions,
    questBanksOnMap,
    posMap,
    completedNodeKeys,
    inProgressQuestBankIds = new Set(),
    activeQuestRuns = {},
    unlockedQuestBankIds,
    unlockedIds,
    missionResults,
    questResults,
    hoveredId,
    pressedId,
    tooltip,
    bankTooltip,
    setHoveredId,
    setPressedId,
    onNodeClick,
    onNodeEnter,
    onNodeLeave,
    onQuestBankClick,
    overlay,
    onViewChange,
}: Props) {
    const { vbX, vbW, vbH } = viewBox;
    const { view, zoom, dragging } = useMapPanZoom(svgRef, viewBox, { onViewChange, fitContainer: fill });
    const shown = (key: string): boolean => !fog || fog.revealedNodeKeys.has(key);
    /** Position of a node that is on the map and not hidden by fog. */
    const shownPos = (key: string) => (shown(key) ? posMap.get(key) : undefined);
    const builtFog = fog ? buildMissionMapFog(fog.def, posMap, fog.revealedNodeKeys) : null;
    const edgeDone = (a: string, b: string): boolean => completedNodeKeys.has(a) && completedNodeKeys.has(b);

    return (
            <svg
                data-classname="MissionMapCanvas"
                ref={svgRef}
                viewBox={`${view.vbX} ${view.vbY} ${view.vbW} ${view.vbH}`}
                className={`block select-none ${fill ? 'w-full h-full' : 'h-auto mx-auto'}`}
                style={{
                    ...(fill ? {} : { aspectRatio: `${vbW} / ${vbH}`, width: `${mapScale * 100}%` }),
                    cursor: dragging ? 'grabbing' : zoom > 1 ? 'grab' : undefined,
                    touchAction: 'none',
                }}
                xmlns="http://www.w3.org/2000/svg"
            >
                <defs>
                    {/* Subtle two-tone radial fill for unfinished boss nodes */}
                    <radialGradient id={BOSS_GRADIENT_ID} cx="32%" cy="28%" r="78%">
                        <stop offset="0%" stopColor="#fb7185" />
                        <stop offset="55%" stopColor="#e11d48" />
                        <stop offset="100%" stopColor="#7f1d1d" />
                    </radialGradient>
                </defs>

                {/* Chapter background (e.g. the castle terrain), under everything else */}
                {background && <MissionMapBackground background={background} />}
                {builtFog && <MissionMapFogLayer fog={builtFog} bounds={background?.bounds ?? { x: viewBox.vbX, y: viewBox.vbY, width: vbW, height: vbH }} />}

                {/* Chapter section dividers (e.g. "Side Quests") */}
                {mapDividers.map((divider) => {
                    const dividerTheme = divider.nodeKind ? MISSION_MAP_NODE_THEMES[divider.nodeKind] : null;
                    return (
                    <g key={`map-divider-${divider.y}`} style={{ pointerEvents: 'none' }}>
                        <line
                            x1={vbX + MAP_DIVIDER_INSET}
                            y1={divider.y}
                            x2={vbX + vbW - MAP_DIVIDER_INSET}
                            y2={divider.y}
                            stroke={dividerTheme?.glow ?? MISSION_MAP_SIDE_QUEST_PURPLE.glow}
                            strokeWidth={1.5}
                            strokeOpacity={0.8}
                        />
                        {divider.label && (
                            <text
                                x={vbX + MAP_DIVIDER_INSET}
                                y={divider.y + 16}
                                fontSize={11}
                                fontWeight={600}
                                fill={dividerTheme?.accent ?? MISSION_MAP_SIDE_QUEST_PURPLE.accent}
                                style={{ userSelect: 'none' }}
                            >
                                {divider.label}
                            </text>
                        )}
                    </g>
                    );
                })}

                {/* Chapter region boxes (e.g. a small "Side Quests" group) */}
                {mapRegions.map((region) => {
                    const regionTheme = region.nodeKind ? MISSION_MAP_NODE_THEMES[region.nodeKind] : null;
                    return (
                        <g key={`map-region-${region.x}-${region.y}`} style={{ pointerEvents: 'none' }}>
                            <rect
                                x={region.x}
                                y={region.y}
                                width={region.width}
                                height={region.height}
                                rx={MAP_REGION_CORNER_R}
                                fill={regionTheme?.glow ?? MISSION_MAP_SIDE_QUEST_PURPLE.glow}
                                fillOpacity={0.06}
                                stroke={regionTheme?.glow ?? MISSION_MAP_SIDE_QUEST_PURPLE.glow}
                                strokeWidth={1.5}
                                strokeOpacity={0.8}
                            />
                            {region.label && (
                                <text
                                    x={region.x + MAP_REGION_LABEL_INSET}
                                    y={region.y + MAP_REGION_LABEL_INSET + 8}
                                    fontSize={11}
                                    fontWeight={600}
                                    fill={regionTheme?.accent ?? MISSION_MAP_SIDE_QUEST_PURPLE.accent}
                                    style={{ userSelect: 'none' }}
                                >
                                    {region.label}
                                </text>
                            )}
                        </g>
                    );
                })}

                {/* Connection lines */}
                {(storyline.edges ?? []).map((edge) => {
                    const from = shownPos(edge.fromMissionId);
                    const to = shownPos(edge.toMissionId);
                    if (!from || !to) return null;
                    const style = missionMapEdgeStroke(edgeDone(edge.fromMissionId, edge.toMissionId), {
                        // A side mission that picks its own node kind gets that kind's line colour too.
                        stroke: edge.isSideMission
                            ? MISSION_MAP_NODE_THEMES[MISSION_MAP[edge.toMissionId]?.mapNodeKind ?? 'sideQuest'].edge
                            : '#374151',
                        strokeWidth: edge.isSideMission ? 2 : 3,
                        strokeDasharray: edge.isSideMission ? '5 4' : undefined,
                    });
                    return (
                        <line
                            key={`${edge.fromMissionId}-${edge.toMissionId}`}
                            x1={from.x}
                            y1={from.y}
                            x2={to.x}
                            y2={to.y}
                            stroke={style.stroke}
                            strokeWidth={style.strokeWidth}
                            strokeDasharray={style.strokeDasharray}
                            strokeLinecap="round"
                        />
                    );
                })}

                {/* Side-quest edges from unlock mission or prior bank → quest bank node */}
                {questBanksOnMap.map((bank) => {
                    if (!bank.mapPosition || !shown(questBankMapNodeKey(bank.id))) return null;
                    const to = bank.mapPosition;
                    const bankKey = questBankMapNodeKey(bank.id);
                    const fromKey = bank.unlockAfterQuestBankId
                        ? questBankMapNodeKey(bank.unlockAfterQuestBankId)
                        : bank.unlockAfterMissionId;
                    if (!fromKey) return null;
                    const from = shownPos(fromKey);
                    if (!from) return null;
                    const style = missionMapEdgeStroke(edgeDone(fromKey, bankKey), {
                        stroke: MISSION_MAP_NODE_THEMES[questBankNodeKind(bank)].edge,
                        strokeWidth: 2,
                        strokeDasharray: '5 4',
                    });
                    return (
                        <line
                            key={`quest-bank-edge-${bank.id}`}
                            x1={from.x}
                            y1={from.y}
                            x2={to.x}
                            y2={to.y}
                            stroke={style.stroke}
                            strokeWidth={style.strokeWidth}
                            strokeDasharray={style.strokeDasharray}
                            strokeLinecap="round"
                        />
                    );
                })}

                {/* Quest-bank completion → gated mission (e.g. South Gate Swarm → campsite) */}
                {(storyline.edges ?? []).map((edge) => {
                    if (!edge.requiresQuestBankId) return null;
                    const fromKey = questBankMapNodeKey(edge.requiresQuestBankId);
                    const from = shownPos(fromKey);
                    const to = shownPos(edge.toMissionId);
                    if (!from || !to) return null;
                    const gateBank = (storyline.questSlotBanks ?? []).find((b) => b.id === edge.requiresQuestBankId);
                    const style = missionMapEdgeStroke(edgeDone(fromKey, edge.toMissionId), {
                        stroke: gateBank ? MISSION_MAP_NODE_THEMES[questBankNodeKind(gateBank)].edge : MISSION_MAP_NODE_THEMES.questBoard.edge,
                        strokeWidth: 2,
                        strokeDasharray: '5 4',
                    });
                    return (
                        <line
                            key={`quest-bank-gate-${edge.requiresQuestBankId}-${edge.toMissionId}`}
                            x1={from.x}
                            y1={from.y}
                            x2={to.x}
                            y2={to.y}
                            stroke={style.stroke}
                            strokeWidth={style.strokeWidth}
                            strokeDasharray={style.strokeDasharray}
                            strokeLinecap="round"
                        />
                    );
                })}


                {/* Mission nodes */}
                {missions.filter((m) => shown(m.id)).map(({ id, def, pos, isSide }) => (
                    <MissionNode
                        key={id}
                        id={id}
                        def={def}
                        pos={pos}
                        isSide={isSide}
                        isUnlocked={unlockedIds.has(id)}
                        isAdmin={isAdmin}
                        missionResults={missionResults}
                        hoveredId={hoveredId}
                        pressedId={pressedId}
                        tooltip={tooltip}
                        setPressedId={setPressedId}
                        onNodeClick={onNodeClick}
                        onNodeEnter={onNodeEnter}
                        onNodeLeave={onNodeLeave}
                    />
                ))}

                {/* Quest slot bank nodes (side-quest style) */}
                {questBanksOnMap.filter((b) => shown(questBankMapNodeKey(b.id))).map((bank) => {
                    const clears = countQuestBankClears(bank, questResults);
                    const run = bank.questDefId ? findRunByQuestDefId(activeQuestRuns, bank.questDefId) : undefined;
                    return (
                    <QuestBankNode
                        key={questBankMapNodeKey(bank.id)}
                        bank={bank}
                        isAdmin={isAdmin}
                        isUnlocked={!unlockedQuestBankIds || unlockedQuestBankIds.has(bank.id)}
                        clears={clears}
                        pips={questBankPips(bank, clears, questResults, run)}
                        finished={completedNodeKeys.has(questBankMapNodeKey(bank.id))}
                        inProgress={inProgressQuestBankIds.has(bank.id)}
                        hoveredId={hoveredId}
                        pressedId={pressedId}
                        bankTooltip={bankTooltip}
                        setHoveredId={setHoveredId}
                        setPressedId={setPressedId}
                        onQuestBankClick={onQuestBankClick}
                    />
                    );
                })}

                {overlay}
            </svg>
    );
}
