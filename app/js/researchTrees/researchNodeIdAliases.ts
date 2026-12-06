/**
 * Renamed research node ids: old id -> current id, per tree. Saved characters keep whatever ids they were
 * stored with, so `CampaignCharacter` runs its research maps through `applyResearchNodeIdAliases` on load
 * (the new id is written back on the next save). When a node id is renamed, add the old id here.
 */
export const RESEARCH_NODE_ID_ALIASES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
    earth: {
        earth_tomb_wall: 'earth_rock_wall', // Tomb Wall was renamed Rock Wall
    },
};

/** Rename aliased node ids inside a `treeId -> nodeId[]` or `treeId -> { [nodeId]: value }` map. Returns a copy. */
export function applyResearchNodeIdAliases<T extends string[] | Record<string, unknown>>(
    byTree: Record<string, T>,
): Record<string, T> {
    const out: Record<string, T> = {};
    for (const [treeId, nodes] of Object.entries(byTree)) {
        const aliases = RESEARCH_NODE_ID_ALIASES[treeId];
        if (!aliases || !nodes || typeof nodes !== 'object') {
            out[treeId] = nodes;
            continue;
        }
        if (Array.isArray(nodes)) {
            const renamed = nodes.map((id) => aliases[id] ?? id);
            out[treeId] = [...new Set(renamed)] as T;
            continue;
        }
        const renamed: Record<string, unknown> = {};
        for (const [id, value] of Object.entries(nodes)) {
            const next = aliases[id] ?? id;
            // An already-current entry wins over a legacy duplicate.
            if (next !== id && next in nodes) continue;
            renamed[next] = value;
        }
        out[treeId] = renamed as T;
    }
    return out;
}
