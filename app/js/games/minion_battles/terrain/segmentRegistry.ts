import type { MapSegmentData, MapSegmentPOI, MapSegmentZone } from './segmentSchema';
import { MapSegmentDataSchema } from './segmentSchema';
import { TerrainType } from './TerrainType';
import { offsetPoi, offsetZone } from './zones';
import { CELL_SIZE } from './TerrainGrid';
import type { NetworkEdgeDef, NetworkNodePosition } from './networkSchema';

/**
 * A network node resolved to mission-global pixel coordinates (see `getMissionSegmentNetwork`).
 * `x`/`y` are resolved from segment-local grid/pixel positions to mission-global pixels; `radius`
 * is passed through verbatim from `NetworkNodeDef.radius` — already pixel-space, per
 * `networkSchema.ts`'s doc comment — not derived from grid cells the way `x`/`y` are.
 */
export interface ResolvedNetworkNode {
    id: string;
    x: number;
    y: number;
    radius: number;
    tags: string[];
    segmentId: string;
}

const registry = new Map<string, MapSegmentData>();

export function registerSegment(data: MapSegmentData): void {
    registry.set(data.id, data);
}

export function getSegment(id: string): MapSegmentData | undefined {
    return registry.get(id);
}

export function listSegments(): MapSegmentData[] {
    return Array.from(registry.values());
}

/**
 * Parse unknown JSON and register if valid. Returns null and logs warn on failure.
 * When the segment already exists in the registry (TypeScript startup registration) and the
 * incoming payload omits `zones` or `pointsOfInterest`, those fields are preserved from the
 * existing entry. Terrain-editor JSON often ships terrain only and would otherwise clobber
 * gameplay metadata registered from TypeScript.
 */
export function parseAndRegisterSegment(raw: unknown): MapSegmentData | null {
    const result = MapSegmentDataSchema.safeParse(raw);
    if (!result.success) {
        console.warn('[segmentRegistry] Invalid segment data:', result.error.flatten());
        return null;
    }
    const incoming = result.data;
    const existing = registry.get(incoming.id);
    const merged: MapSegmentData =
        existing == null
            ? incoming
            : {
                  ...incoming,
                  description: incoming.description ?? existing.description,
                  pointsOfInterest:
                      incoming.pointsOfInterest.length > 0
                          ? incoming.pointsOfInterest
                          : existing.pointsOfInterest,
                  zones: incoming.zones.length > 0 ? incoming.zones : existing.zones,
              };
    registerSegment(merged);
    return merged;
}

/** Convert a TypeScript TerrainType[][] (legacy format) to MapSegmentData. */
export function tsTerrainToSegmentData(
    id: string,
    gridCol: number,
    gridRow: number,
    terrain: TerrainType[][],
    pois?: MapSegmentPOI[],
    zones?: MapSegmentZone[],
): MapSegmentData {
    return {
        id,
        gridCol,
        gridRow,
        width: terrain[0]?.length ?? 0,
        height: terrain.length,
        terrain: terrain.map((row) => [...row]),
        pointsOfInterest: pois ?? [],
        zones: zones ?? [],
    };
}

/**
 * Resolves every zone declared on the given segments into mission-global grid coords.
 * Each segment's origin is derived the same way the map-segments convention documents:
 * `originCol = (gridCol - minCol) * width`, `originRow = (gridRow - minRow) * height`,
 * where `minCol`/`minRow` are the smallest world-grid addresses among `segmentIds`.
 * Segments not currently registered (e.g. procedural pads with no segment file) are skipped.
 */
export function getMissionSegmentZones(segmentIds: string[]): MapSegmentZone[] {
    const segments = segmentIds
        .map((id) => registry.get(id))
        .filter((s): s is MapSegmentData => s != null);
    if (segments.length === 0) return [];

    const minCol = Math.min(...segments.map((s) => s.gridCol));
    const minRow = Math.min(...segments.map((s) => s.gridRow));

    const zones: MapSegmentZone[] = [];
    for (const seg of segments) {
        const originCol = (seg.gridCol - minCol) * seg.width;
        const originRow = (seg.gridRow - minRow) * seg.height;
        for (const zone of seg.zones) {
            zones.push(offsetZone(zone, originCol, originRow));
        }
    }
    return zones;
}

/**
 * Every segment's POIs, shifted from segment-local to mission-global grid coords by world-grid
 * address (same placement as {@link getMissionSegmentZones}). Layout-composer missions get theirs
 * from `composeMissionMap` instead.
 */
export function getMissionSegmentPOIs(segmentIds: string[]): MapSegmentPOI[] {
    return getMissionSegmentPlacements(segmentIds).flatMap((placement) =>
        (registry.get(placement.id)?.pointsOfInterest ?? []).map((poi) =>
            offsetPoi(poi, placement.originCol, placement.originRow),
        ),
    );
}

/** A segment's placement rect in mission-global grid coords (see `getMissionSegmentPlacements`). */
export interface ResolvedSegmentPlacement {
    id: string;
    originCol: number;
    originRow: number;
    width: number;
    height: number;
}

/**
 * Resolves every registered segment among `segmentIds` to its mission-global placement rect, for
 * reverse lookups (e.g. "which segment is under this tile?" in `TerrainManager.getSegmentIdAt`).
 * Mirrors `getMissionSegmentZones`'s origin math exactly: `originCol = (gridCol - minCol) *
 * width`, `originRow = (gridRow - minRow) * height`. Segments not currently registered (e.g.
 * procedural pads with no segment file) are skipped, same as `getMissionSegmentZones`.
 */
export function getMissionSegmentPlacements(segmentIds: string[]): ResolvedSegmentPlacement[] {
    const segments = segmentIds
        .map((id) => registry.get(id))
        .filter((s): s is MapSegmentData => s != null);
    if (segments.length === 0) return [];

    const minCol = Math.min(...segments.map((s) => s.gridCol));
    const minRow = Math.min(...segments.map((s) => s.gridRow));

    return segments.map((seg) => ({
        id: seg.id,
        originCol: (seg.gridCol - minCol) * seg.width,
        originRow: (seg.gridRow - minRow) * seg.height,
        width: seg.width,
        height: seg.height,
    }));
}

/** Resolves a single segment-local `NetworkNodePosition` to mission-global pixel coords. */
function resolveNetworkNodePosition(
    position: NetworkNodePosition,
    originCol: number,
    originRow: number,
): { x: number; y: number } {
    if (position.kind === 'gridPoint') {
        return {
            x: (originCol + position.col) * CELL_SIZE + CELL_SIZE / 2,
            y: (originRow + position.row) * CELL_SIZE + CELL_SIZE / 2,
        };
    }
    return {
        x: originCol * CELL_SIZE + position.x,
        y: originRow * CELL_SIZE + position.y,
    };
}

/** Every network node id declared on any registered segment. */
function allRegisteredNodeIds(): Set<string> {
    const ids = new Set<string>();
    for (const seg of registry.values()) {
        for (const node of seg.network?.nodes ?? []) ids.add(node.id);
    }
    return ids;
}

/**
 * Keeps the edges whose two ends are both among `nodes`. Segments link to their neighbours, so an
 * edge whose missing end is a node on a registered segment outside the mission is expected and
 * dropped quietly; one whose missing end is defined nowhere (a typo) is dropped with a warn.
 */
function filterMissionEdges(nodes: ResolvedNetworkNode[], rawEdges: NetworkEdgeDef[]): NetworkEdgeDef[] {
    const nodeIds = new Set(nodes.map((n) => n.id));
    let knownIds: Set<string> | null = null;
    return rawEdges.filter(([a, b]: NetworkEdgeDef): boolean => {
        if (nodeIds.has(a) && nodeIds.has(b)) return true;
        knownIds ??= allRegisteredNodeIds();
        const unknown = [a, b].filter((id) => !knownIds!.has(id));
        if (unknown.length > 0) {
            console.warn(
                `[segmentRegistry] Dropping network edge [${a}, ${b}]: no segment defines node id(s) ${unknown.join(', ')}`,
            );
        }
        return false;
    });
}

/**
 * Resolves every network node declared on the given segments into mission-global pixel
 * coordinates, and every edge whose endpoints both resolved. Mirrors `getMissionSegmentZones`'s
 * origin math exactly: `originCol = (gridCol - minCol) * width`, `originRow = (gridRow - minRow) *
 * height`, computed once across `segmentIds`; segments not currently registered are skipped
 * (same behavior as `getMissionSegmentZones`). An edge to a node outside `segmentIds` is dropped;
 * see `filterMissionEdges` for when that warns.
 */
export function getMissionSegmentNetwork(segmentIds: string[]): {
    nodes: ResolvedNetworkNode[];
    edges: NetworkEdgeDef[];
} {
    const segments = segmentIds
        .map((id) => registry.get(id))
        .filter((s): s is MapSegmentData => s != null);
    if (segments.length === 0) return { nodes: [], edges: [] };

    const minCol = Math.min(...segments.map((s) => s.gridCol));
    const minRow = Math.min(...segments.map((s) => s.gridRow));

    const nodes: ResolvedNetworkNode[] = [];
    const rawEdges: NetworkEdgeDef[] = [];
    for (const seg of segments) {
        const originCol = (seg.gridCol - minCol) * seg.width;
        const originRow = (seg.gridRow - minRow) * seg.height;
        const network = seg.network;
        if (network == null) continue;
        for (const node of network.nodes) {
            const { x, y } = resolveNetworkNodePosition(node.position, originCol, originRow);
            nodes.push({
                id: node.id,
                x,
                y,
                radius: node.radius ?? 0,
                tags: node.tags ?? [],
                segmentId: seg.id,
            });
        }
        rawEdges.push(...network.edges);
    }

    return { nodes, edges: filterMissionEdges(nodes, rawEdges) };
}

/**
 * Same graph resolution as {@link getMissionSegmentNetwork}, but origins come from explicit
 * mission-local placements (layout composer) instead of world-grid `gridCol`/`gridRow`.
 */
export function getMissionSegmentNetworkFromPlacements(
    placements: ResolvedSegmentPlacement[],
): {
    nodes: ResolvedNetworkNode[];
    edges: NetworkEdgeDef[];
} {
    const nodes: ResolvedNetworkNode[] = [];
    const rawEdges: NetworkEdgeDef[] = [];
    for (const placement of placements) {
        const seg = registry.get(placement.id);
        if (seg == null) continue;
        const network = seg.network;
        if (network == null) continue;
        for (const node of network.nodes) {
            const { x, y } = resolveNetworkNodePosition(node.position, placement.originCol, placement.originRow);
            nodes.push({
                id: node.id,
                x,
                y,
                radius: node.radius ?? 0,
                tags: node.tags ?? [],
                segmentId: seg.id,
            });
        }
        rawEdges.push(...network.edges);
    }

    return { nodes, edges: filterMissionEdges(nodes, rawEdges) };
}

/**
 * Returns terrain for a segment from the registry, cast to TerrainType[][].
 * Falls back to the provided TS array if the segment is not registered.
 */
export function getTerrainForSegment(id: string, fallback: TerrainType[][]): TerrainType[][] {
    const seg = registry.get(id);
    if (!seg) return fallback;
    return seg.terrain as TerrainType[][];
}
