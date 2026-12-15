/**
 * Pure fog-of-war rules for the Mission Map (chapter `mapFog`): which nodes are revealed, and which
 * areas of the background are cleared for them.
 */
import type { CampaignMapFogDef, CampaignMapRect } from '../../../../storylines/types';

export const MISSION_MAP_FOG_DEFAULT_COLOR = '#09090b'; // zinc-950
/** Below 1, so the rough shape of the background stays visible through the fog. */
export const MISSION_MAP_FOG_DEFAULT_OPACITY = 0.68;
/** Blur of the edge of a cleared area, in map px. */
export const MISSION_MAP_FOG_DEFAULT_SOFTNESS = 14;

export interface BuiltMapFog {
    color: string;
    opacity: number;
    softness: number;
    /** Cleared rectangles in map space. */
    holes: CampaignMapRect[];
}

/**
 * Node keys (mission ids and `questBank:<id>`) seen through the fog: every completed node, every
 * node that is up next (unlocked for a player, so admins' extra access reveals nothing), and the
 * fog's `alwaysRevealed` nodes.
 */
export function revealedMapNodeKeys(
    nodeKeys: Iterable<string>,
    completedNodeKeys: ReadonlySet<string>,
    nextUpNodeKeys: ReadonlySet<string>,
    alwaysRevealed: readonly string[] = [],
): Set<string> {
    const revealed = new Set<string>();
    for (const key of nodeKeys) {
        if (completedNodeKeys.has(key) || nextUpNodeKeys.has(key) || alwaysRevealed.includes(key)) {
            revealed.add(key);
        }
    }
    return revealed;
}

/** The fog layer for `revealedKeys`: each clears its `revealAreas`, or a square around its node. */
export function buildMissionMapFog(
    def: CampaignMapFogDef,
    posMap: ReadonlyMap<string, { x: number; y: number }>,
    revealedKeys: ReadonlySet<string>,
): BuiltMapFog {
    const holes: CampaignMapRect[] = [];
    for (const key of revealedKeys) {
        const areas = def.revealAreas?.[key];
        const pos = posMap.get(key);
        if (areas) {
            holes.push(...areas);
        } else if (pos) {
            const size = def.defaultRevealSize;
            holes.push({ x: pos.x - size / 2, y: pos.y - size / 2, width: size, height: size });
        }
    }
    return {
        color: def.color ?? MISSION_MAP_FOG_DEFAULT_COLOR,
        opacity: def.opacity ?? MISSION_MAP_FOG_DEFAULT_OPACITY,
        softness: def.edgeSoftness ?? MISSION_MAP_FOG_DEFAULT_SOFTNESS,
        holes,
    };
}
