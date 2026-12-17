import React from 'react';
import type { MissionResult } from '../../../../../../types';
import type { IBaseMissionDef } from '../../../../storylines/BaseMissionDef';
import type { QuestSlotBank } from '../../../../storylines/questTypes';
import {
    canPlayerViewMission,
    hasVictoryResult,
    isMissionDisabled,
} from '../../../../storylines/unlock';
import { missionMapNodeTestId, missionMapQuestBankTestId } from '../../../../../../testing/testIds';
import { QUEST_BANK_IN_PROGRESS_STROKE, questBankMapNodeKey } from '../questBankUi';
import {
    CIRCLE_R,
    COMPLETED_MISSION_ACCENT,
    DISABLED_ADMIN_RING_COLOR,
    DISABLED_NODE_FILL,
    LOCKED_ADMIN_RING_COLOR,
    MISSION_ICON_SIZE,
    SIDE_QUEST_MARK_FONT_SIZE,
    QUEST_PIP_EMPTY_FILL,
    QUEST_PIP_R,
    QUEST_PIP_STROKE,
    questPipPositions,
    type QuestBankPips,
    isQuestBankDisabled,
    type QuestBankTooltipData,
    type TooltipData,
} from './missionMapHelpers';
import { MISSION_MAP_NODE_THEMES, missionNodeKind, questBankNodeKind } from './missionMapNodeThemes';

export interface MissionNodeProps {
    id: string;
    def: IBaseMissionDef | undefined;
    pos: { x: number; y: number };
    isSide: boolean;
    isUnlocked: boolean;
    isAdmin: boolean;
    missionResults: MissionResult[];
    hoveredId: string | null;
    pressedId: string | null;
    tooltip: TooltipData | null;
    setPressedId: React.Dispatch<React.SetStateAction<string | null>>;
    onNodeClick: (id: string, svgPosX: number, svgPosY: number) => void;
    onNodeEnter: (id: string, svgPosX: number, svgPosY: number) => void;
    onNodeLeave: (id: string) => void;
}

/** One mission circle on the map. */
export function MissionNode({
    id,
    def,
    pos,
    isSide,
    isUnlocked,
    isAdmin,
    missionResults,
    hoveredId,
    pressedId,
    tooltip,
    setPressedId,
    onNodeClick: handleNodeClick,
    onNodeEnter: handleNodeEnter,
    onNodeLeave: handleNodeLeave,
}: MissionNodeProps) {
                    const isDisabled = isMissionDisabled(def);
                    const viewable = canPlayerViewMission({ isAdmin, isUnlocked });
                    // Icon and colours come from the node kind's theme (`missionMapNodeThemes.ts`).
                    const kind = missionNodeKind(def, isSide);
                    const theme = MISSION_MAP_NODE_THEMES[kind];
                    // Only a win finishes a mission; a defeat alone leaves it open.
                    const finished = hasVictoryResult(id, missionResults);
                    // A finished combat or side quest shows a checkmark instead of its icon.
                    const showCheck = finished && (kind === 'combat' || kind === 'sideQuest' || kind === 'optionalQuest' || kind === 'optionalActivity');
                    const color = finished || isDisabled ? DISABLED_NODE_FILL : theme.fill;
                    const glowColor = finished
                        ? COMPLETED_MISSION_ACCENT
                        : isDisabled ? DISABLED_NODE_FILL : theme.glow;
                    // Locked nodes (main or side) dim for players, the same as locked quest banks.
                    const dimmed = !isUnlocked && !isAdmin;
                    const isHovered = hoveredId === id;
                    const isPressed = pressedId === id;
                    const isPinned = tooltip?.pinned && tooltip.id === id;
                    const r = CIRCLE_R;
                    const MissionIcon = theme.icon;
                    // The kind's coloured outline, while the node is open.
                    const ring = !finished && !isDisabled ? theme.ring : null;

                    const nodeScale = isPressed ? 0.92 : (isHovered || isPinned) ? 1.1 : 1;

                    return (
                        // Outer g: positioning via SVG transform (no CSS transform here to avoid conflict)
                        <g
                            key={id}
                            transform={`translate(${pos.x}, ${pos.y})`}
                            onClick={viewable ? () => handleNodeClick(id, pos.x, pos.y) : undefined}
                            onMouseEnter={viewable ? () => handleNodeEnter(id, pos.x, pos.y) : undefined}
                            onMouseLeave={viewable ? () => handleNodeLeave(id) : undefined}
                            onMouseDown={viewable ? () => setPressedId(id) : undefined}
                            onMouseUp={viewable ? () => setPressedId(null) : undefined}
                            onKeyDown={viewable ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleNodeClick(id, pos.x, pos.y); } } : undefined}
                            tabIndex={viewable ? 0 : undefined}
                            role={viewable ? 'button' : undefined}
                            data-testid={viewable ? missionMapNodeTestId(id) : undefined}
                            aria-label={viewable ? `${def?.name ?? id} — click to view details` : undefined}
                            style={{
                                cursor: viewable ? 'pointer' : 'default',
                                opacity: dimmed ? 0.35 : 1,
                                outline: 'none',
                            }}
                        >
                            {/* Inner g: CSS scale + filter, origin at local (0,0) = circle center */}
                            <g
                                style={{
                                    transform: `scale(${nodeScale})`,
                                    transformOrigin: '0px 0px',
                                    transition: 'transform 0.12s ease, filter 0.12s ease',
                                    filter: (isHovered || isPinned) && !isPressed
                                        ? `brightness(1.25) drop-shadow(0 0 8px ${glowColor}88)`
                                        : isPressed
                                            ? 'brightness(0.85)'
                                            : undefined,
                                }}
                            >
                                {/* Outer ring for locked-but-admin-accessible */}
                                {isAdmin && !isUnlocked && !isDisabled && (
                                    <circle
                                        r={r + 3}
                                        fill="none"
                                        stroke={LOCKED_ADMIN_RING_COLOR}
                                        strokeWidth={1.5}
                                        strokeDasharray="4 3"
                                    />
                                )}
                                {/* Outer ring for disabled-but-admin-accessible */}
                                {isAdmin && isDisabled && (
                                    <circle
                                        r={r + 3}
                                        fill="none"
                                        stroke={DISABLED_ADMIN_RING_COLOR}
                                        strokeWidth={1.5}
                                        strokeDasharray="4 3"
                                    />
                                )}
                                {/* Pinned ring */}
                                {isPinned && (
                                    <circle
                                        r={r + 6}
                                        fill="none"
                                        stroke="rgba(78,205,196,0.5)"
                                        strokeWidth={2}
                                    />
                                )}
                                {/* Hover highlight ring */}
                                {(isHovered || isPinned) && !isPressed && (
                                    <circle
                                        r={r + 4}
                                        fill="none"
                                        stroke="white"
                                        strokeWidth={2}
                                        strokeOpacity={0.35}
                                    />
                                )}
                                <circle
                                    r={r}
                                    fill={color}
                                    stroke={finished
                                        ? COMPLETED_MISSION_ACCENT
                                        : isDisabled
                                            ? DISABLED_ADMIN_RING_COLOR
                                            : ring ?? ((isHovered || isPinned) ? 'white' : '#1f2937')}
                                    strokeWidth={finished || ring ? 2 : ((isHovered || isPinned) ? 2.5 : 2)}
                                    strokeOpacity={(isHovered || isPinned) && !ring && !finished ? 0.7 : 1}
                                />
                                {/* Checkmark for a finished combat / side quest; the kind's icon otherwise */}
                                {showCheck ? (
                                    <text
                                        textAnchor="middle"
                                        dominantBaseline="central"
                                        fontSize={SIDE_QUEST_MARK_FONT_SIZE}
                                        fill={COMPLETED_MISSION_ACCENT}
                                        style={{ pointerEvents: 'none', userSelect: 'none' }}
                                    >
                                        ✓
                                    </text>
                                ) : (
                                    <MissionIcon
                                        width={MISSION_ICON_SIZE}
                                        height={MISSION_ICON_SIZE}
                                        x={-MISSION_ICON_SIZE / 2}
                                        y={-MISSION_ICON_SIZE / 2}
                                        color="white"
                                        strokeWidth={2.25}
                                        aria-hidden
                                        style={{ pointerEvents: 'none' }}
                                    />
                                )}
                                {/* Mission name below */}
                                <text
                                    y={r + 14}
                                    textAnchor="middle"
                                    fontSize={10}
                                    fill={(isHovered || isPinned) ? '#ffffff' : '#d1d5db'}
                                    style={{ pointerEvents: 'none', userSelect: 'none', transition: 'fill 0.12s ease' }}
                                >
                                    {def?.name ?? id}
                                </text>
                            </g>
                        </g>
                    );
}

export interface QuestBankNodeProps {
    bank: QuestSlotBank;
    isAdmin: boolean;
    /** Bank gates are met. Locked banks are dimmed and unclickable for players (admins still open them). */
    isUnlocked: boolean;
    clears: number;
    /** Progress pips drawn in an arc above the node (null: none). */
    pips: QuestBankPips | null;
    finished: boolean;
    inProgress: boolean;
    hoveredId: string | null;
    pressedId: string | null;
    bankTooltip: QuestBankTooltipData | null;
    setHoveredId: React.Dispatch<React.SetStateAction<string | null>>;
    setPressedId: React.Dispatch<React.SetStateAction<string | null>>;
    onQuestBankClick: (bank: QuestSlotBank, svgPosX: number, svgPosY: number) => void;
}

/** One quest-bank circle on the map. */
export function QuestBankNode({
    bank,
    isAdmin,
    isUnlocked,
    clears,
    pips,
    finished,
    inProgress,
    hoveredId,
    pressedId,
    bankTooltip,
    setHoveredId,
    setPressedId,
    onQuestBankClick: handleQuestBankClick,
}: QuestBankNodeProps) {
                    const pos = bank.mapPosition!;
                    const nodeId = questBankMapNodeKey(bank.id);
                    const isHovered = hoveredId === nodeId;
                    const isPressed = pressedId === nodeId;
                    const r = CIRCLE_R;
                    const nodeScale = isPressed ? 0.92 : isHovered ? 1.1 : 1;
                    const bankDisabled = isQuestBankDisabled(bank);
                    const label = bank.title ?? bank.id.replace(/_/g, ' ');
                    // Quest board, quest chain or single side quest: icon and colours from its theme.
                    const kind = questBankNodeKind(bank);
                    const theme = MISSION_MAP_NODE_THEMES[kind];
                    const BankIcon = theme.icon;
                    const fill = finished || bankDisabled ? DISABLED_NODE_FILL : theme.fill;
                    const stroke = finished
                        ? COMPLETED_MISSION_ACCENT
                        : inProgress
                            ? QUEST_BANK_IN_PROGRESS_STROKE
                            : theme.ring ?? theme.glow;
                    const glow = theme.glow;
                    const kindLabel = theme.label.toLowerCase();

                    const isBankPinned = bankTooltip?.pinned && bankTooltip.bankId === bank.id;
                    // A quest already running in a locked bank can still be continued from its picker.
                    const viewable = isAdmin || isUnlocked || inProgress;
                    const dimmed = !isUnlocked && !isAdmin;

                    return (
                        <g
                            key={nodeId}
                            transform={`translate(${pos.x}, ${pos.y})`}
                            onClick={viewable ? () => handleQuestBankClick(bank, pos.x, pos.y) : undefined}
                            onMouseEnter={viewable ? () => setHoveredId(nodeId) : undefined}
                            onMouseLeave={viewable ? () => {
                                setHoveredId((h) => (h === nodeId ? null : h));
                                setPressedId((p) => (p === nodeId ? null : p));
                            } : undefined}
                            onMouseDown={viewable ? () => setPressedId(nodeId) : undefined}
                            onMouseUp={viewable ? () => setPressedId(null) : undefined}
                            tabIndex={viewable ? 0 : undefined}
                            role={viewable ? 'button' : undefined}
                            data-testid={missionMapQuestBankTestId(bank.id)}
                            aria-label={viewable ? `${label} ${kindLabel}` : `${label} ${kindLabel} (locked)`}
                            aria-disabled={viewable ? undefined : true}
                            aria-expanded={isBankPinned || undefined}
                            style={{
                                cursor: viewable ? 'pointer' : 'default',
                                opacity: dimmed ? 0.35 : 1,
                                outline: 'none',
                            }}
                        >
                            <g
                                style={{
                                    transform: `scale(${nodeScale})`,
                                    transformOrigin: '0px 0px',
                                    transition: 'transform 0.12s ease, filter 0.12s ease',
                                    filter: isHovered && !isPressed
                                        ? `brightness(1.25) drop-shadow(0 0 8px ${glow}88)`
                                        : undefined,
                                }}
                            >
                                {pips && questPipPositions(pips.total, r).map((p, i) => (
                                    <circle
                                        key={i}
                                        cx={p.x}
                                        cy={p.y}
                                        r={QUEST_PIP_R}
                                        fill={i < pips.done ? COMPLETED_MISSION_ACCENT : QUEST_PIP_EMPTY_FILL}
                                        stroke={QUEST_PIP_STROKE}
                                        strokeWidth={1.5}
                                        data-pip-done={i < pips.done || undefined}
                                        style={{ pointerEvents: 'none' }}
                                    />
                                ))}
                                {/* Outer ring for locked-but-admin-accessible */}
                                {isAdmin && !isUnlocked && !bankDisabled && (
                                    <circle
                                        r={r + 3}
                                        fill="none"
                                        stroke={LOCKED_ADMIN_RING_COLOR}
                                        strokeWidth={1.5}
                                        strokeDasharray="4 3"
                                    />
                                )}
                                {isAdmin && bankDisabled && (
                                    <circle
                                        r={r + 3}
                                        fill="none"
                                        stroke={DISABLED_ADMIN_RING_COLOR}
                                        strokeWidth={1.5}
                                        strokeDasharray="4 3"
                                    />
                                )}
                                {inProgress && !finished && (
                                    <circle
                                        r={r + 4}
                                        fill="none"
                                        stroke={QUEST_BANK_IN_PROGRESS_STROKE}
                                        strokeWidth={2}
                                        strokeOpacity={0.85}
                                    />
                                )}
                                <circle
                                    r={r}
                                    fill={fill}
                                    stroke={stroke}
                                    strokeWidth={2}
                                />
                                {finished ? (
                                    <text
                                        textAnchor="middle"
                                        dominantBaseline="central"
                                        fontSize={SIDE_QUEST_MARK_FONT_SIZE}
                                        fill={COMPLETED_MISSION_ACCENT}
                                        style={{ pointerEvents: 'none', userSelect: 'none' }}
                                    >
                                        ✓
                                    </text>
                                ) : (
                                    <BankIcon
                                        width={MISSION_ICON_SIZE}
                                        height={MISSION_ICON_SIZE}
                                        x={-MISSION_ICON_SIZE / 2}
                                        y={-MISSION_ICON_SIZE / 2}
                                        color="white"
                                        strokeWidth={2.25}
                                        aria-hidden
                                        style={{ pointerEvents: 'none' }}
                                    />
                                )}
                                <text
                                    y={r + 14}
                                    textAnchor="middle"
                                    fontSize={10}
                                    fill={isHovered ? '#ffffff' : '#d1d5db'}
                                    style={{ pointerEvents: 'none', userSelect: 'none' }}
                                >
                                    {label}
                                </text>
                                {kind === 'questBoard' && !pips && (
                                <text
                                    y={r + 26}
                                    textAnchor="middle"
                                    fontSize={8}
                                    fill="#a1a1aa"
                                    style={{ pointerEvents: 'none', userSelect: 'none' }}
                                >
                                    {clears}/{bank.requiredClears}
                                </text>
                                )}
                            </g>
                        </g>
                    );
}
