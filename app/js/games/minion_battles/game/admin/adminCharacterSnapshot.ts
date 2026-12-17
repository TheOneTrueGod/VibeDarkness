/**
 * Builds the self-contained `AdminCharacterSnapshot` an admin `joinCharacter` command carries.
 * Peers cannot fetch the admin's campaign character, so everything the spawn needs rides in the payload.
 */
import type { CampaignCharacterData } from '../../character_defs/campaignCharacterTypes';
import type { AdminCharacterSnapshot } from './adminCommandTypes';

function copyResearchTrees(trees: Record<string, string[]> | undefined): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const [treeId, nodes] of Object.entries(trees ?? {})) out[treeId] = [...nodes];
    return out;
}

function copyNodeLevels(
    levels: Record<string, Record<string, number>> | undefined,
): Record<string, Record<string, number>> | undefined {
    if (!levels) return undefined;
    const out: Record<string, Record<string, number>> = {};
    for (const [treeId, perNode] of Object.entries(levels)) out[treeId] = { ...perNode };
    return out;
}

/** Minimal slice of a campaign character the snapshot needs (the API payload satisfies it). */
export type AdminSnapshotSource = Pick<
    CampaignCharacterData,
    'id' | 'name' | 'portraitId' | 'equipment' | 'researchTrees' | 'researchNodeLevels'
>;

export function buildAdminCharacterSnapshot(
    data: AdminSnapshotSource,
    knowledgeKeys?: string[],
): AdminCharacterSnapshot {
    const snapshot: AdminCharacterSnapshot = {
        characterId: data.id,
        name: data.name && data.name.trim() !== '' ? data.name : 'Admin',
        portraitId: data.portraitId,
        equippedItemIds: [...(data.equipment ?? [])],
        researchTrees: copyResearchTrees(data.researchTrees),
    };
    const levels = copyNodeLevels(data.researchNodeLevels);
    if (levels) snapshot.researchNodeLevels = levels;
    if (knowledgeKeys && knowledgeKeys.length > 0) snapshot.knowledgeKeys = [...knowledgeKeys];
    return snapshot;
}
