/**
 * Campaign character instance created from server data.
 * Provides helpers for mission eligibility and starter battle cards.
 */

import type { CampaignCharacterData, CharacterDisallowReason } from './campaignCharacterTypes';
import type { MissionResult } from '../../../types';
import type { QuestResult, QuestRunState } from '../storylines/questTypes';
import {
    coalesceActiveQuestRunsFromWire,
    type ActiveQuestRunsMap,
} from '../storylines/activeQuestRuns';
import { getItemDef } from './items';
import { LIGHT_TREE_ID, LIGHT_NODE_CORE } from '../../../researchTrees/trees/light';
import { coreLightItem } from './items/core/017_core_light';
import { normalizeResearchSources } from '../../../researchTrees/researchSources';
import { applyResearchNodeIdAliases } from '../../../researchTrees/researchNodeIdAliases';
import type { ResearchNodeSources } from '../../../researchTrees/types';
import { getCharacterHunger, getCharacterMaxHunger } from './characterHunger';

export interface MissionTraitFilter {
    allowedTraits?: string[];
    disallowedTraits?: string[];
}

/** Ensure legacy Quest Character sheets include selectedAbilityIds. */
function normalizeActiveQuestRun(run: QuestRunState): QuestRunState {
    const qc = run.questCharacter;
    const selectedAbilityIds = Array.isArray(qc?.selectedAbilityIds)
        ? qc.selectedAbilityIds.filter((id): id is string => typeof id === 'string')
        : [];
    return {
        ...run,
        questCharacter: {
            ...qc,
            sourceCharacterId: typeof qc?.sourceCharacterId === 'string' ? qc.sourceCharacterId : '',
            equipment: Array.isArray(qc?.equipment) ? qc.equipment : [],
            selectedAbilityIds,
            campaignRewards: qc?.campaignRewards,
        },
    };
}

/**
 * Create a CampaignCharacter instance from the serializable object from the server.
 */
export function fromCampaignCharacterData(data: CampaignCharacterData): CampaignCharacter {
    return new CampaignCharacter(data);
}

/**
 * The Light Core item briefly shared id '008' with the SMG, so characters who
 * researched the Light Core node were saved with an SMG and no core equipped.
 * Rewrites that saved '008' to the Light Core's current id.
 */
function migrateLightCoreEquipment(
    equipment: string[],
    researchTrees: Record<string, string[]>,
): string[] {
    const researchedLightCore = (researchTrees[LIGHT_TREE_ID] ?? []).includes(LIGHT_NODE_CORE);
    if (!researchedLightCore || !equipment.includes('008')) return equipment;
    const hasCore = equipment.some((id) => getItemDef(id)?.slots.includes('core'));
    if (hasCore) return equipment;
    return equipment.map((id) => (id === '008' ? coreLightItem.id : id));
}

function normalizeResearchNodeLevels(
    raw: CampaignCharacterData['researchNodeLevels'],
): Record<string, Record<string, number>> {
    if (!raw || typeof raw !== 'object') return {};
    const out: Record<string, Record<string, number>> = {};
    for (const [treeId, levels] of Object.entries(raw)) {
        if (!treeId || !levels || typeof levels !== 'object') continue;
        const treeOut: Record<string, number> = {};
        for (const [nodeId, level] of Object.entries(levels)) {
            if (!nodeId) continue;
            if (typeof level !== 'number' || !Number.isFinite(level) || level < 1) continue;
            treeOut[nodeId] = Math.floor(level);
        }
        if (Object.keys(treeOut).length > 0) out[treeId] = treeOut;
    }
    return out;
}

function normalizeResearchTreeLevels(raw: CampaignCharacterData['researchTreeLevels']): Record<string, number> {
    if (!raw || typeof raw !== 'object') return {};
    const out: Record<string, number> = {};
    for (const [treeId, level] of Object.entries(raw)) {
        if (!treeId || typeof level !== 'number' || !Number.isFinite(level) || level < 0) continue;
        out[treeId] = Math.floor(level);
    }
    return out;
}

export class CampaignCharacter {
    readonly id: string;
    readonly ownerAccountId: number | undefined;
    readonly name: string;
    readonly equipment: string[];
    readonly knowledge: Record<string, Record<string, unknown>>;
    readonly traits: string[];
    readonly portraitId: string;
    readonly battleChipDetails: Record<string, unknown>;
    readonly campaignId: string;
    readonly missionId: string;
    readonly researchTrees: Record<string, string[]>;
    /** Per-tree node level counts for multi-level research nodes. */
    readonly researchNodeLevels: Record<string, Record<string, number>>;
    /** Per-tree node sources for each owned level. */
    readonly researchSources: ResearchNodeSources;
    /** Explicit tree level per core tree (treeId -> level). Missing = derived; see `getCharacterTreeLevel`. */
    readonly researchTreeLevels: Record<string, number>;
    /** Unix seconds; 0 if never used in a mission (per server). */
    readonly lastUsed: number;
    /** Fraction of max Hunger this character started with; legacy characters (field absent) started full. */
    readonly startingHungerFraction: number;
    /** Per-campaign mission results. Key = campaignId. */
    readonly missionResults: Record<string, MissionResult[]>;
    /** Per-campaign quest results. Key = campaignId. */
    readonly questResults: Record<string, QuestResult[]>;
    /** Prep/active quest runs keyed by `runId`. */
    readonly activeQuestRuns: ActiveQuestRunsMap;
    /** Default prep loadout: the player's last picked/ordered primaries; seeds the next prep. */
    readonly lastMissionAbilityIds: string[];
    /** Per-campaign location card decks. Key = campaignId. */
    readonly locationDeck: Record<string, unknown> | undefined;

    constructor(data: CampaignCharacterData) {
        this.id = data.id;
        this.ownerAccountId = data.ownerAccountId;
        this.name = typeof data.name === 'string' && data.name !== '' ? data.name : 'Adventurer';
        const rawEquipment = Array.isArray(data.equipment) ? [...data.equipment] : [];
        const rawResearchTrees =
            data.researchTrees && typeof data.researchTrees === 'object'
                ? applyResearchNodeIdAliases(data.researchTrees as Record<string, string[]>)
                : {};
        this.equipment = migrateLightCoreEquipment(rawEquipment, rawResearchTrees);
        this.knowledge =
            data.knowledge && typeof data.knowledge === 'object' ? { ...data.knowledge } : {};
        this.traits = Array.isArray(data.traits) ? [...data.traits] : [];
        this.portraitId = typeof data.portraitId === 'string' ? data.portraitId : '';
        this.battleChipDetails =
            data.battleChipDetails && typeof data.battleChipDetails === 'object'
                ? { ...data.battleChipDetails }
                : {};
        this.campaignId = typeof data.campaignId === 'string' ? data.campaignId : '';
        this.missionId = typeof data.missionId === 'string' ? data.missionId : '';
        this.researchTrees = rawResearchTrees;
        this.researchNodeLevels = applyResearchNodeIdAliases(normalizeResearchNodeLevels(data.researchNodeLevels));
        this.researchSources = applyResearchNodeIdAliases(normalizeResearchSources(data.researchSources));
        this.researchTreeLevels = normalizeResearchTreeLevels(data.researchTreeLevels);
        this.startingHungerFraction =
            typeof data.startingHungerFraction === 'number' && Number.isFinite(data.startingHungerFraction)
                ? Math.max(0, Math.min(1, data.startingHungerFraction))
                : 1;
        this.lastUsed =
            typeof data.lastUsed === 'number' && Number.isFinite(data.lastUsed) && data.lastUsed > 0
                ? Math.floor(data.lastUsed)
                : 0;
        this.missionResults =
            data.missionResults && typeof data.missionResults === 'object' ? data.missionResults : {};
        this.questResults =
            data.questResults && typeof data.questResults === 'object' ? data.questResults : {};
        const rawRuns = coalesceActiveQuestRunsFromWire(
            data as CampaignCharacterData & { activeQuestRun?: QuestRunState | null },
        );
        this.activeQuestRuns = Object.fromEntries(
            Object.entries(rawRuns).map(([runId, run]) => [
                runId,
                normalizeActiveQuestRun(run),
            ]),
        );
        this.lastMissionAbilityIds = Array.isArray(data.lastMissionAbilityIds)
            ? data.lastMissionAbilityIds.filter((id): id is string => typeof id === 'string')
            : [];
        this.locationDeck =
            data.locationDeck && typeof data.locationDeck === 'object' ? data.locationDeck : undefined;
    }

    /**
     * Returns true if this character can be used on the given campaign (and optionally mission).
     * Same campaign is required; mission trait filters (allowedTraits / disallowedTraits) are applied when provided.
     */
    canBeUsedOnMission(
        campaignId: string,
        _missionId?: string,
        missionDef?: MissionTraitFilter | null,
    ): boolean {
        if (this.campaignId !== campaignId) {
            return false;
        }
        if (missionDef) {
            if (missionDef.disallowedTraits?.length) {
                const hasDisallowed = this.traits.some((t) =>
                    missionDef.disallowedTraits!.includes(t),
                );
                if (hasDisallowed) return false;
            }
            if (missionDef.allowedTraits?.length) {
                const hasAllowed = this.traits.some((t) => missionDef.allowedTraits!.includes(t));
                if (!hasAllowed) return false;
            }
        }
        return true;
    }

    /**
     * Returns a one-word reason the character is disallowed, or null if allowed.
     */
    getDisallowReason(
        campaignId: string,
        _missionId?: string,
        missionDef?: MissionTraitFilter | null,
    ): CharacterDisallowReason | null {
        if (this.campaignId !== campaignId) {
            return 'campaign';
        }
        if (missionDef?.disallowedTraits?.length) {
            const hasDisallowed = this.traits.some((t) =>
                missionDef.disallowedTraits!.includes(t),
            );
            if (hasDisallowed) return 'disallowed';
        }
        if (missionDef?.allowedTraits?.length) {
            const hasAllowed = this.traits.some((t) => missionDef.allowedTraits!.includes(t));
            if (!hasAllowed) return 'allowed';
        }
        return null;
    }

    /** Maximum Hunger this character can store (default + research). */
    get maxHunger(): number {
        return getCharacterMaxHunger(this.researchTrees, this.researchNodeLevels);
    }

    /** Current Hunger from this character's mission and quest results. */
    get hunger(): number {
        return getCharacterHunger(this);
    }

    toJSON(): CampaignCharacterData {
        return {
            id: this.id,
            ownerAccountId: this.ownerAccountId,
            name: this.name,
            equipment: this.equipment,
            knowledge: this.knowledge,
            traits: this.traits,
            portraitId: this.portraitId,
            battleChipDetails: this.battleChipDetails as CampaignCharacterData['battleChipDetails'],
            campaignId: this.campaignId,
            missionId: this.missionId,
            researchTrees: this.researchTrees,
            researchNodeLevels: this.researchNodeLevels,
            researchSources: this.researchSources,
            researchTreeLevels: this.researchTreeLevels,
            lastUsed: this.lastUsed,
            startingHungerFraction: this.startingHungerFraction,
            missionResults: this.missionResults,
            questResults: this.questResults,
            activeQuestRuns: this.activeQuestRuns,
            lastMissionAbilityIds: this.lastMissionAbilityIds,
            ...(this.locationDeck ? { locationDeck: this.locationDeck } : {}),
        };
    }
}
