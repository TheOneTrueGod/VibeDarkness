/**
 * The one table of Mission Map node looks: for each {@link MissionMapNodeKind}, its display name,
 * icon and colours. Nodes, tooltips, edges and dividers all read from here, so a kind looks the same
 * everywhere; a new kind of node is a new row here (and in `MissionMapNodeKind`), not new colours in a
 * component.
 */
import type React from 'react';
import type { LucideProps } from 'lucide-react';
import { Flag, Route, Scroll, Skull, Swords, Tent } from 'lucide-react';
import type { MissionMapNodeKind, MissionType } from '../../../../storylines/types';
import type { IBaseMissionDef } from '../../../../storylines/BaseMissionDef';
import type { QuestSlotBank } from '../../../../storylines/questTypes';
import { getQuestDef } from '../../../../storylines/questRegistry';
import { CoreUpgradeIcon } from './CoreUpgradeIcon';
import { QuestionMarkIcon } from './QuestionMarkIcon';

export interface MissionMapNodeTheme {
    /** Display name of the kind (tooltip header, aria labels). */
    label: string;
    icon: React.ComponentType<LucideProps>;
    /** Circle fill while the node is open (any SVG paint; finished and disabled nodes go gray). */
    fill: string;
    /** Outline while open; null keeps the plain dark outline. */
    ring: string | null;
    /** Solid colour for the hover glow. */
    glow: string;
    /** Light text colour for this kind's labels (tooltip header, divider subheader). */
    accent: string;
    /** Colour of the lines leading to this kind of node. */
    edge: string;
}

/** Fill id of the boss node's radial gradient (defined once in `MissionMapCanvas`). */
export const BOSS_GRADIENT_ID = 'mission-map-boss-fill';

/**
 * Side-quest purple for map regions and dividers with no `nodeKind` (e.g. chapter 2's "Side Quest"
 * box). Same purple-500 the Mission Overview uses for side quests.
 */
export const MISSION_MAP_SIDE_QUEST_PURPLE = {
    glow: '#a855f7', // purple-500
    accent: '#c084fc', // purple-400
} as const;

/** The purple node shared by the optional detours (`optionalQuest`, `optionalActivity`). */
const OPTIONAL_PURPLE = {
    fill: '#9333ea', // purple-600
    ring: '#d8b4fe', // purple-300
    ...MISSION_MAP_SIDE_QUEST_PURPLE,
    edge: '#581c87', // purple-900
} as const;

/** The red shared by the optional quest kinds drawn by default (side quests, quest chains, quest boards). */
const SIDE_QUEST_RED = {
    fill: '#b91c1c', // red-700
    ring: '#fca5a5', // red-300
    glow: '#dc2626', // red-600
    accent: '#f87171', // red-400
    edge: '#7f1d1d', // red-900
} as const;

export const MISSION_MAP_NODE_THEMES: Record<MissionMapNodeKind, MissionMapNodeTheme> = {
    combat: {
        label: 'Combat',
        icon: Swords,
        fill: '#ef4444', // red-500
        ring: '#fca5a5', // red-300
        glow: '#ef4444',
        accent: '#f87171',
        edge: '#374151',
    },
    story: {
        label: 'Story',
        icon: Scroll,
        fill: '#3b82f6', // blue-500
        ring: null,
        glow: '#3b82f6',
        accent: '#60a5fa',
        edge: '#374151',
    },
    boss: {
        label: 'Boss',
        icon: Skull,
        fill: `url(#${BOSS_GRADIENT_ID})`,
        ring: null,
        glow: '#e11d48', // rose-600
        accent: '#fb7185',
        edge: '#374151',
    },
    campsite: {
        label: 'Rest Spot',
        icon: Tent,
        fill: '#f59e0b', // amber-500
        ring: '#c2410c', // orange-700
        glow: '#f59e0b',
        accent: '#fbbf24',
        edge: '#374151',
    },
    coreUpgrade: {
        label: 'Core Upgrade',
        icon: CoreUpgradeIcon,
        fill: '#0d9488', // teal-600
        ring: null,
        glow: '#0d9488',
        accent: '#2dd4bf',
        edge: '#374151',
    },
    sideQuest: { label: 'Side Quest', icon: Swords, ...SIDE_QUEST_RED },
    questChain: { label: 'Quest Chain', icon: Route, ...SIDE_QUEST_RED },
    questBoard: { label: 'Quest Board', icon: Flag, ...SIDE_QUEST_RED },
    optionalQuest: { label: 'Side Quest', icon: Swords, ...OPTIONAL_PURPLE },
    optionalActivity: { label: 'Side Quest', icon: QuestionMarkIcon, ...OPTIONAL_PURPLE },
};

const MISSION_TYPE_NODE_KINDS: Record<MissionType, MissionMapNodeKind> = {
    battle: 'combat',
    story: 'story',
    boss: 'boss',
    campsite: 'campsite',
    coreUpgrade: 'coreUpgrade',
};

/** Node kind of a mission type. */
export function missionTypeNodeKind(type: MissionType): MissionMapNodeKind {
    return MISSION_TYPE_NODE_KINDS[type];
}

/**
 * Node kind of a mission node: its `mapNodeKind` when set, else its `mapNodeType`'s kind, else a side
 * mission is a `sideQuest`, else its mission type's kind.
 */
export function missionNodeKind(def: IBaseMissionDef | undefined, isSide: boolean): MissionMapNodeKind {
    if (def?.mapNodeKind) return def.mapNodeKind;
    if (def?.mapNodeType) return missionTypeNodeKind(def.mapNodeType);
    if (isSide) return 'sideQuest';
    return missionTypeNodeKind(def?.missionType ?? 'battle');
}

/**
 * Node kind of a quest bank: its `mapNodeKind` when set; else a picker of optional quests is a `questBoard`, a
 * pinned quest of several missions is a `questChain`, and a pinned single-mission quest is a `sideQuest`.
 */
export function questBankNodeKind(bank: QuestSlotBank): MissionMapNodeKind {
    if (bank.mapNodeKind) return bank.mapNodeKind;
    if (!bank.questDefId) return 'questBoard';
    const missions = getQuestDef(bank.questDefId)?.slots.length ?? 0;
    return missions > 1 ? 'questChain' : 'sideQuest';
}
