/**
 * spawnUnit — the single code path allowed to construct and add a unit to the battle from a
 * SpawnDefinition. Every entry point (mission bootstrap, level events, nest ticks, abilities)
 * resolves its own decision logic down to a SpawnDefinition and calls this.
 *
 * Placement resolution (edgeOfMap/anywhere/closestToPlayers/closestEnemySpawnPoint) consolidates
 * logic that used to be duplicated between LevelEventManager's spawnWave and continuousSpawn
 * handling; relativeToUnit is new, factored out of the three nest-tick modules' identical
 * random-annulus placement.
 */

import type { EventBus } from '../../EventBus';
import type { Unit } from '../Unit';
import type { TerrainManager } from '../../../terrain/TerrainManager';
import type { MapSegmentPOI, MapSegmentZone } from '../../../terrain/segmentSchema';
import type { SpawnSource } from '../../types';
import { DarknessLevel } from '../../darknessLevels';
import { createUnitFromSpawnConfig } from '../index';
import { getEdgePositions } from '../../../storylines/edgeSpawns';
import { resolveZoneTiles } from '../../../terrain/zones';
import type { MapNetworkManager } from '../../managers/mapNetwork/MapNetworkManager';
import type { SpawnDefinition, SpawnPlacement, SpawnAiHookup } from './spawnDefinition';
import { NEAREST_OPEN_TO_DEFAULT_RADIUS_TILES, RING_AROUND_DEFAULT_NUDGE_TILES } from './spawnDefinition';
import type { ActiveDarknessStrength } from '../../../../../darknessStrength/resolve';
import { applyDarknessStrengthStatBuffs } from '../../../../../darknessStrength/compile';
import type { PassiveBonuses, PassiveStatKey } from '../../../../../researchTrees/types';
import { applyPassiveBonusToBase } from '../../../../../researchTrees/passiveBonuses';
import { lanterniteStateOf } from '../components/lanterniteComponent';
import { swarmStateOf } from '../components/swarmComponent';
import { petStateOf } from '../components/petComponent';
import { initTreeContext } from '../unitAI/contextTypes';
import { pickTileTowardNearestEdge } from './towardNearestEdge';
import { pickRingPositions } from './ringAround';

/**
 * Narrow, structural context spawnUnit needs. `GameEngine` (which implements `EngineContext`)
 * satisfies this with no changes; nest-tick modules and ability code can pass a matching subset.
 */
export interface SpawnUnitContext {
    readonly units: Unit[];
    readonly eventBus: EventBus;
    readonly terrainManager: TerrainManager | null;
    readonly lightLevelEnabled: boolean;
    readonly aiControllerId: string | null;
    readonly mapPOIs: readonly MapSegmentPOI[];
    /** Query surface for `networkNearestOwnedLeaf` placement. Optional — callers outside the main
     *  engine loop (nest ticks, abilities) that don't build one simply can't use that placement kind. */
    mapNetworkManager?: MapNetworkManager | null;
    /**
     * Resolved DarknessStrength packages for this battle (statBag bake at spawn).
     * Optional — omitted in tiny harnesses / ability-only spawns that don't install campaign DS.
     */
    readonly activeDarknessStrengths?: readonly ActiveDarknessStrength[];
    /**
     * Host's Darkness Upgrades bag (`enemy_unit_<characterId>_<stat>` keys). Optional — omitted in tiny
     * harnesses that don't install campaign upgrades.
     */
    readonly darknessUpgradeBonuses?: PassiveBonuses;
    addUnit(unit: Unit, spawnSource?: SpawnSource): void;
    getLightAt(col: number, row: number): number | null;
    getZoneById(id: string): MapSegmentZone | undefined;
    generateRandomInteger(min: number, max: number): number;
    allocateObjectId?(prefix?: string): string;
}

type WorldPos = { x: number; y: number };
type GridCell = { col: number; row: number };

const INT31 = 0x7fffffff;

function capitalizeCharacterId(characterId: string): string {
    return characterId.charAt(0).toUpperCase() + characterId.slice(1).replace(/_/g, ' ');
}

function isValidSpawnCell(
    ctx: SpawnUnitContext,
    terrainManager: TerrainManager,
    occupiedCells: Set<string>,
    col: number,
    row: number,
    inDarkness: boolean,
): boolean {
    const key = `${col},${row}`;
    if (occupiedCells.has(key)) return false;
    const { x, y } = terrainManager.grid.gridToWorld(col, row);
    if (!terrainManager.isPassable(x, y)) return false;
    if (inDarkness) {
        // Use animated visual grid (getLightAt), not a fresh target grid — tile must be visually dark.
        const level = ctx.getLightAt(col, row);
        if (level == null || level > DarknessLevel.FULL_DARKNESS) return false;
    }
    return true;
}

function collectCandidateTiles(
    ctx: SpawnUnitContext,
    terrainManager: TerrainManager,
    occupiedCells: Set<string>,
    inDarkness: boolean,
    target: { x: number; y: number; radius: number } | undefined,
    zoneId: string | undefined,
    rect?: { minCol: number; minRow: number; maxCol: number; maxRow: number },
): GridCell[] {
    const grid = terrainManager.grid;
    const candidates: GridCell[] = [];

    if (zoneId == null && rect != null) {
        const minCol = Math.max(0, Math.min(rect.minCol, rect.maxCol));
        const maxCol = Math.min(grid.width - 1, Math.max(rect.minCol, rect.maxCol));
        const minRow = Math.max(0, Math.min(rect.minRow, rect.maxRow));
        const maxRow = Math.min(grid.height - 1, Math.max(rect.minRow, rect.maxRow));
        for (let row = minRow; row <= maxRow; row++) {
            for (let col = minCol; col <= maxCol; col++) {
                if (isValidSpawnCell(ctx, terrainManager, occupiedCells, col, row, inDarkness)) candidates.push({ col, row });
            }
        }
        return candidates;
    }

    if (zoneId != null) {
        const zone = ctx.getZoneById(zoneId);
        if (!zone) {
            console.error(`spawnUnit: zone "${zoneId}" not found; skipping this spawn entry.`);
            return [];
        }
        for (const { col, row } of resolveZoneTiles(zone)) {
            if (isValidSpawnCell(ctx, terrainManager, occupiedCells, col, row, inDarkness)) candidates.push({ col, row });
        }
        return candidates;
    }

    const hasTarget = !!target;
    const targetX = target?.x ?? 0;
    const targetY = target?.y ?? 0;
    const radiusPx = (target?.radius ?? 0) * grid.cellSize;
    const radiusSq = radiusPx * radiusPx;

    for (let row = 0; row < grid.height; row++) {
        for (let col = 0; col < grid.width; col++) {
            if (hasTarget) {
                const { x, y } = grid.gridToWorld(col, row);
                const dx = x - targetX;
                const dy = y - targetY;
                if (dx * dx + dy * dy > radiusSq) continue;
            }
            if (isValidSpawnCell(ctx, terrainManager, occupiedCells, col, row, inDarkness)) candidates.push({ col, row });
        }
    }
    return candidates;
}

function chooseRandomIndices(ctx: SpawnUnitContext, availableCount: number, needed: number): number[] {
    const indices: number[] = [];
    for (let j = 0; j < availableCount; j++) indices.push(j);
    const result: number[] = [];
    const count = Math.min(needed, availableCount);
    for (let j = 0; j < count; j++) {
        const pickIndex = ctx.generateRandomInteger(0, indices.length - 1);
        const [chosen] = indices.splice(pickIndex, 1);
        result.push(chosen);
    }
    return result;
}

/** Chebyshev ring of cells at radius `r` around (originCol, originRow), clipped to the grid bounds. */
function getRingCells(originCol: number, originRow: number, r: number, width: number, height: number): GridCell[] {
    if (r === 0) {
        return originCol >= 0 && originCol < width && originRow >= 0 && originRow < height
            ? [{ col: originCol, row: originRow }]
            : [];
    }
    const cells: GridCell[] = [];
    const topRow = originRow - r;
    const bottomRow = originRow + r;
    const leftCol = originCol - r;
    const rightCol = originCol + r;
    if (topRow >= 0 && topRow < height) {
        for (let dc = -r; dc <= r; dc++) {
            const col = originCol + dc;
            if (col >= 0 && col < width) cells.push({ col, row: topRow });
        }
    }
    if (bottomRow >= 0 && bottomRow < height) {
        for (let dc = -r; dc <= r; dc++) {
            const col = originCol + dc;
            if (col >= 0 && col < width) cells.push({ col, row: bottomRow });
        }
    }
    if (leftCol >= 0 && leftCol < width) {
        for (let dr = -r + 1; dr <= r - 1; dr++) {
            const row = originRow + dr;
            if (row >= 0 && row < height) cells.push({ col: leftCol, row });
        }
    }
    if (rightCol >= 0 && rightCol < width) {
        for (let dr = -r + 1; dr <= r - 1; dr++) {
            const row = originRow + dr;
            if (row >= 0 && row < height) cells.push({ col: rightCol, row });
        }
    }
    return cells;
}

function resolveEdgeOfMapPositions(terrainManager: TerrainManager, count: number): WorldPos[] {
    const grid = terrainManager.grid;
    return getEdgePositions(count, grid.worldWidth, grid.worldHeight);
}

function resolveAnywherePositions(
    ctx: SpawnUnitContext,
    terrainManager: TerrainManager,
    occupiedCells: Set<string>,
    count: number,
    placement: Extract<SpawnPlacement, { kind: 'anywhere' }>,
): WorldPos[] {
    const inDarkness = placement.inDarkness === true;
    if (inDarkness && !ctx.lightLevelEnabled) {
        console.error('spawnUnit: anywhere inDarkness=true requested but light system is disabled; skipping this spawn entry.');
        return [];
    }

    const hasArea = placement.zoneId != null || placement.rect != null || placement.target != null;
    const candidates = collectCandidateTiles(
        ctx,
        terrainManager,
        occupiedCells,
        inDarkness,
        placement.target,
        placement.zoneId,
        placement.rect,
    );
    if (placement.fallbackToAnywhere && hasArea && candidates.length < count) {
        // Take what the area holds, then fill the rest from the whole map.
        const fromArea = chooseRandomIndices(ctx, candidates.length, candidates.length).map((idx) => candidates[idx]!);
        for (const cell of fromArea) occupiedCells.add(`${cell.col},${cell.row}`);
        const rest = resolveAnywherePositions(ctx, terrainManager, occupiedCells, count - fromArea.length, { kind: 'anywhere', inDarkness });
        return [...fromArea.map((cell) => terrainManager.grid.gridToWorld(cell.col, cell.row)), ...rest];
    }
    if (candidates.length === 0) {
        console.error(
            'spawnUnit: anywhere — no valid tiles found' +
                (placement.target ? ` near (${placement.target.x}, ${placement.target.y})` : '') +
                '; skipping this spawn entry.',
        );
        return [];
    }

    const spawnAttempts = Math.min(count, candidates.length);
    if (spawnAttempts < count) {
        console.error(`spawnUnit: anywhere — requested ${count} spawns but only found ${candidates.length} valid tiles.`);
    }

    const chosenCells = chooseRandomIndices(ctx, candidates.length, spawnAttempts).map((idx) => candidates[idx]!);
    for (const cell of chosenCells) occupiedCells.add(`${cell.col},${cell.row}`);
    return chosenCells.map((cell) => terrainManager.grid.gridToWorld(cell.col, cell.row));
}

/** Ring-scan outward from the average living-player position; stops once `count` valid cells are found. */
function resolveClosestToPlayersPositions(
    ctx: SpawnUnitContext,
    terrainManager: TerrainManager,
    occupiedCells: Set<string>,
    count: number,
    inDarkness: boolean,
): WorldPos[] {
    const livingPlayers = ctx.units.filter((u) => u.isPlayerControlled() && u.isAlive());
    if (livingPlayers.length === 0) {
        console.error('spawnUnit: closestToPlayers — no living player units; skipping this spawn entry.');
        return [];
    }

    const avgX = livingPlayers.reduce((s, u) => s + u.x, 0) / livingPlayers.length;
    const avgY = livingPlayers.reduce((s, u) => s + u.y, 0) / livingPlayers.length;
    const grid = terrainManager.grid;
    const { col: originCol, row: originRow } = grid.worldToGrid(avgX, avgY);
    const width = grid.width;
    const height = grid.height;

    const cells: GridCell[] = [];
    outer: for (let r = 0; r <= width + height; r++) {
        const ringCells = getRingCells(originCol, originRow, r, width, height);
        if (ringCells.length === 0 && r > 0) break;
        for (const cell of ringCells) {
            if (!isValidSpawnCell(ctx, terrainManager, occupiedCells, cell.col, cell.row, inDarkness)) continue;
            cells.push(cell);
            if (cells.length >= count) break outer;
        }
    }

    if (cells.length === 0) {
        console.error('spawnUnit: closestToPlayers — no valid tiles found; skipping this spawn entry.');
    } else if (cells.length < count) {
        console.error(`spawnUnit: closestToPlayers — requested ${count} spawns but only found ${cells.length} valid tiles.`);
    }

    for (const cell of cells) occupiedCells.add(`${cell.col},${cell.row}`);
    return cells.map((cell) => grid.gridToWorld(cell.col, cell.row));
}

/**
 * Nearest eligible `enemySpawn` POI to any living player that currently has an available spawn
 * tile; POI cell itself (radius 0) or tiles within radius. POIs are tried nearest-first — one
 * that's fully lit up or blocked is skipped in favor of the next-closest candidate rather than
 * failing the whole spawn entry.
 */
function resolveClosestEnemySpawnPointPositions(
    ctx: SpawnUnitContext,
    terrainManager: TerrainManager,
    occupiedCells: Set<string>,
    count: number,
    placement: Extract<SpawnPlacement, { kind: 'closestEnemySpawnPoint' }>,
): WorldPos[] {
    const grid = terrainManager.grid;
    const poiRadius = placement.radius ?? 0;
    const inDarkness = placement.inDarkness === true;
    const matchesTags = placement.matchesTags;

    let eligiblePOIs = ctx.mapPOIs.filter((p) => p.type === 'enemySpawn');
    if (matchesTags && matchesTags.length > 0) {
        eligiblePOIs = eligiblePOIs.filter((p) => matchesTags.every((tag) => p.tags?.includes(tag)));
    }
    if (eligiblePOIs.length === 0) {
        console.warn(
            'spawnUnit: closestEnemySpawnPoint — no eligible enemySpawn POIs' +
                (matchesTags ? ` matching tags [${matchesTags.join(', ')}]` : '') +
                '; skipping this spawn entry.',
        );
        return [];
    }

    const livingPlayers = ctx.units.filter((u) => u.isPlayerControlled() && u.isAlive());
    if (livingPlayers.length === 0) {
        console.warn('spawnUnit: closestEnemySpawnPoint — no living player units; skipping this spawn entry.');
        return [];
    }

    if (inDarkness && !ctx.lightLevelEnabled) {
        console.warn('spawnUnit: closestEnemySpawnPoint inDarkness=true but light system is disabled; skipping spawn entry.');
        return [];
    }

    const closestDistSqToPlayers = (poi: MapSegmentPOI): number => {
        const poiWorld = grid.gridToWorld(poi.col, poi.row);
        let best = Infinity;
        for (const player of livingPlayers) {
            const dx = player.x - poiWorld.x;
            const dy = player.y - poiWorld.y;
            const distSq = dx * dx + dy * dy;
            if (distSq < best) best = distSq;
        }
        return best;
    };
    const orderedPOIs = [...eligiblePOIs].sort((a, b) => closestDistSqToPlayers(a) - closestDistSqToPlayers(b));

    for (const poi of orderedPOIs) {
        let cells: GridCell[];
        if (poiRadius === 0) {
            const poiWorld = grid.gridToWorld(poi.col, poi.row);
            const key = `${poi.col},${poi.row}`;
            if (occupiedCells.has(key) || !terrainManager.isPassable(poiWorld.x, poiWorld.y)) continue;
            if (inDarkness) {
                const level = ctx.getLightAt(poi.col, poi.row);
                if (level == null || level > DarknessLevel.FULL_DARKNESS) continue;
            }
            cells = [{ col: poi.col, row: poi.row }];
        } else {
            const poiWorld = grid.gridToWorld(poi.col, poi.row);
            cells = collectCandidateTiles(ctx, terrainManager, occupiedCells, inDarkness, { x: poiWorld.x, y: poiWorld.y, radius: poiRadius }, undefined);
            if (cells.length === 0) continue;
        }

        const spawnAttempts = Math.min(count, cells.length);
        if (spawnAttempts < count) {
            console.warn(
                `spawnUnit: closestEnemySpawnPoint — requested ${count} spawns but only found ${cells.length} valid tiles at POI "${poi.id}".`,
            );
        }

        const chosenCells = chooseRandomIndices(ctx, cells.length, spawnAttempts).map((idx) => cells[idx]!);
        for (const cell of chosenCells) occupiedCells.add(`${cell.col},${cell.row}`);
        return chosenCells.map((cell) => grid.gridToWorld(cell.col, cell.row));
    }

    console.warn(
        `spawnUnit: closestEnemySpawnPoint — none of ${orderedPOIs.length} eligible enemySpawn POI(s) had an available spawn tile` +
            (inDarkness ? ' (darkness filter active)' : '') +
            '; skipping this spawn entry.',
    );
    return [];
}

/**
 * Nearest-to-players "leaf" node (a `MapNetworkManager` node with at most one edge — a dead end
 * of the network graph) that is currently owned by a unit, optionally restricted to specific
 * owner characterIds and a max distance from the nearest living player. Node cell (radius 0) or
 * tiles within radius, mirroring `resolveClosestEnemySpawnPointPositions`'s POI-radius handling.
 */
function resolveNetworkNearestOwnedLeafPositions(
    ctx: SpawnUnitContext,
    terrainManager: TerrainManager,
    occupiedCells: Set<string>,
    count: number,
    placement: Extract<SpawnPlacement, { kind: 'networkNearestOwnedLeaf' }>,
): WorldPos[] {
    const grid = terrainManager.grid;
    const mapNetwork = ctx.mapNetworkManager;
    if (!mapNetwork) {
        console.warn('spawnUnit: networkNearestOwnedLeaf — no map network available; skipping this spawn entry.');
        return [];
    }

    const inDarkness = placement.inDarkness === true;
    if (inDarkness && !ctx.lightLevelEnabled) {
        console.warn('spawnUnit: networkNearestOwnedLeaf inDarkness=true but light system is disabled; skipping this spawn entry.');
        return [];
    }

    const livingPlayers = ctx.units.filter((u) => u.isPlayerControlled() && u.isAlive());
    if (livingPlayers.length === 0) {
        console.warn('spawnUnit: networkNearestOwnedLeaf — no living player units; skipping this spawn entry.');
        return [];
    }

    const ownerCharacterIds = placement.ownerCharacterIds;
    const maxDistancePx = placement.maxDistance != null ? placement.maxDistance * grid.cellSize : null;

    let closestNode: ReturnType<MapNetworkManager['getNode']> | undefined;
    let closestDistSq = Infinity;
    for (const nodeId of mapNetwork.getAllNodeIds()) {
        if (mapNetwork.getNeighborIds(nodeId).length > 1) continue; // not a leaf

        const owner = mapNetwork.getOwnerCharacterId(nodeId, ctx.units);
        if (owner == null) continue; // not owned
        if (ownerCharacterIds && ownerCharacterIds.length > 0 && !ownerCharacterIds.includes(owner)) continue;

        const node = mapNetwork.getNode(nodeId);
        if (!node) continue;

        let nodeDistSq = Infinity;
        for (const player of livingPlayers) {
            const dx = player.x - node.x;
            const dy = player.y - node.y;
            const distSq = dx * dx + dy * dy;
            if (distSq < nodeDistSq) nodeDistSq = distSq;
        }
        if (maxDistancePx != null && nodeDistSq > maxDistancePx * maxDistancePx) continue;

        if (nodeDistSq < closestDistSq) {
            closestDistSq = nodeDistSq;
            closestNode = node;
        }
    }

    if (!closestNode) {
        console.warn(
            'spawnUnit: networkNearestOwnedLeaf — no eligible owned leaf node found' +
                (ownerCharacterIds ? ` matching owners [${ownerCharacterIds.join(', ')}]` : '') +
                '; skipping this spawn entry.',
        );
        return [];
    }

    const nodeRadius = placement.radius ?? 0;
    let cells: GridCell[];
    if (nodeRadius === 0) {
        const cell = grid.worldToGrid(closestNode.x, closestNode.y);
        if (!isValidSpawnCell(ctx, terrainManager, occupiedCells, cell.col, cell.row, inDarkness)) {
            console.warn(
                `spawnUnit: networkNearestOwnedLeaf — node "${closestNode.id}" cell is not a valid spawn tile; skipping this spawn entry.`,
            );
            return [];
        }
        cells = [cell];
    } else {
        cells = collectCandidateTiles(ctx, terrainManager, occupiedCells, inDarkness, { x: closestNode.x, y: closestNode.y, radius: nodeRadius }, undefined);
        if (cells.length === 0) {
            console.warn(
                `spawnUnit: networkNearestOwnedLeaf — no valid tiles within radius ${nodeRadius} of node "${closestNode.id}"` +
                    (inDarkness ? ' (inDarkness filter active)' : '') +
                    '; skipping this spawn entry.',
            );
            return [];
        }
    }

    const spawnAttempts = Math.min(count, cells.length);
    if (spawnAttempts < count) {
        console.warn(`spawnUnit: networkNearestOwnedLeaf — requested ${count} spawns but only found ${cells.length} valid tiles.`);
    }

    const chosenCells = chooseRandomIndices(ctx, cells.length, spawnAttempts).map((idx) => cells[idx]!);
    for (const cell of chosenCells) occupiedCells.add(`${cell.col},${cell.row}`);
    return chosenCells.map((cell) => grid.gridToWorld(cell.col, cell.row));
}

/** Uniform-random annulus around an anchor unit — factored out of the three nest-tick modules. */
function resolveRelativeToUnitPositions(
    ctx: SpawnUnitContext,
    count: number,
    placement: Extract<SpawnPlacement, { kind: 'relativeToUnit' }>,
): WorldPos[] {
    const anchor = ctx.units.find((u) => u.id === placement.anchorUnitId);
    if (!anchor) {
        console.error(`spawnUnit: relativeToUnit — anchor unit "${placement.anchorUnitId}" not found; skipping this spawn entry.`);
        return [];
    }

    if (placement.fixedOffset) {
        const { dx, dy } = placement.fixedOffset;
        return Array.from({ length: count }, () => ({ x: anchor.x + dx, y: anchor.y + dy }));
    }

    const minRadius = placement.minRadiusPx ?? anchor.radius;
    const maxRadius = placement.maxRadiusPx;
    const positions: WorldPos[] = [];
    for (let i = 0; i < count; i++) {
        const angle = (ctx.generateRandomInteger(0, INT31) / INT31) * Math.PI * 2;
        const dist = minRadius + (ctx.generateRandomInteger(0, INT31) / INT31) * Math.max(0, maxRadius - minRadius);
        positions.push({ x: anchor.x + Math.cos(angle) * dist, y: anchor.y + Math.sin(angle) * dist });
    }
    return positions;
}

function resolvePlacements(ctx: SpawnUnitContext, placement: SpawnPlacement, count: number): WorldPos[] {
    if (placement.kind === 'fixedWorld') {
        return Array.from({ length: count }, () => ({ x: placement.x, y: placement.y }));
    }
    if (placement.kind === 'relativeToUnit') {
        return resolveRelativeToUnitPositions(ctx, count, placement);
    }

    const terrainManager = ctx.terrainManager;
    if (!terrainManager) {
        console.error(`spawnUnit: terrainManager is null; cannot resolve '${placement.kind}' placement.`);
        return [];
    }

    if (placement.kind === 'fixedGrid') {
        const pos = terrainManager.grid.gridToWorld(placement.col, placement.row);
        return Array.from({ length: count }, () => ({ ...pos }));
    }
    if (placement.kind === 'edgeOfMap') {
        return resolveEdgeOfMapPositions(terrainManager, count);
    }

    const occupiedCells = new Set<string>();
    if (placement.kind === 'anywhere') {
        return resolveAnywherePositions(ctx, terrainManager, occupiedCells, count, placement);
    }
    if (placement.kind === 'closestToPlayers') {
        const inDarkness = placement.inDarkness === true;
        if (inDarkness && !ctx.lightLevelEnabled) {
            console.error('spawnUnit: closestToPlayers inDarkness=true but light system is disabled; skipping this spawn entry.');
            return [];
        }
        return resolveClosestToPlayersPositions(ctx, terrainManager, occupiedCells, count, inDarkness);
    }
    if (placement.kind === 'closestEnemySpawnPoint') {
        return resolveClosestEnemySpawnPointPositions(ctx, terrainManager, occupiedCells, count, placement);
    }
    if (placement.kind === 'networkNearestOwnedLeaf') {
        return resolveNetworkNearestOwnedLeafPositions(ctx, terrainManager, occupiedCells, count, placement);
    }
    if (placement.kind === 'towardNearestEdge') {
        return resolveTowardNearestEdgePositions(ctx, terrainManager, count, placement);
    }
    if (placement.kind === 'ringAround') {
        return resolveRingAroundPositions(ctx, terrainManager, count, placement);
    }
    if (placement.kind === 'nearestOpenTo') {
        return resolveNearestOpenToPositions(ctx, terrainManager, count, placement);
    }
    return [];
}

/**
 * World positions a placement resolves to, without spawning anything. For callers that place an
 * existing unit or build their own (moving a unit, joining a player character) but want the same
 * placement rules as {@link spawnUnit}. May return fewer than `count` positions (or none).
 */
export function resolveSpawnPlacementPositions(
    ctx: SpawnUnitContext,
    placement: SpawnPlacement,
    count: number,
): WorldPos[] {
    return resolvePlacements(ctx, placement, Math.max(0, count));
}

/** Ring search from the cell holding the point: first passable, unit-free cells in ring order, cell centres. */
function resolveNearestOpenToPositions(
    ctx: SpawnUnitContext,
    terrainManager: TerrainManager,
    count: number,
    placement: Extract<SpawnPlacement, { kind: 'nearestOpenTo' }>,
): WorldPos[] {
    const grid = terrainManager.grid;
    if (!Number.isFinite(placement.x) || !Number.isFinite(placement.y)) return [];
    const origin = grid.worldToGrid(placement.x, placement.y);
    const maxRadius = Math.max(0, Math.floor(placement.maxRadiusTiles ?? NEAREST_OPEN_TO_DEFAULT_RADIUS_TILES));
    const occupied = collectUnitOccupiedCells(ctx, terrainManager);
    const cells: GridCell[] = [];
    outer: for (let r = 0; r <= maxRadius; r++) {
        for (const cell of getRingCells(origin.col, origin.row, r, grid.width, grid.height)) {
            if (!isValidSpawnCell(ctx, terrainManager, occupied, cell.col, cell.row, false)) continue;
            occupied.add(`${cell.col},${cell.row}`);
            cells.push(cell);
            if (cells.length >= count) break outer;
        }
    }
    if (cells.length < count) {
        console.warn(
            `spawnUnit: nearestOpenTo — requested ${count} spawns but only found ${cells.length} open tiles ` +
                `within ${maxRadius} tiles of (${placement.x}, ${placement.y}).`,
        );
    }
    return cells.map((cell) => grid.gridToWorld(cell.col, cell.row));
}

/** Tiles holding a living unit's centre: a placement that must not stack on anyone skips them. */
function collectUnitOccupiedCells(ctx: SpawnUnitContext, terrainManager: TerrainManager): Set<string> {
    const cells = new Set<string>();
    for (const u of ctx.units) {
        if (!u.isAlive()) continue;
        const { col, row } = terrainManager.grid.worldToGrid(u.x, u.y);
        cells.add(`${col},${row}`);
    }
    return cells;
}

function resolveTowardNearestEdgePositions(
    ctx: SpawnUnitContext,
    terrainManager: TerrainManager,
    count: number,
    placement: Extract<SpawnPlacement, { kind: 'towardNearestEdge' }>,
): WorldPos[] {
    const grid = terrainManager.grid;
    const from = grid.worldToGrid(placement.from.x, placement.from.y);
    const occupied = collectUnitOccupiedCells(ctx, terrainManager);
    occupied.add(`${from.col},${from.row}`);
    const positions: WorldPos[] = [];
    for (let i = 0; i < count; i++) {
        const cell = pickTileTowardNearestEdge(grid.width, grid.height, from, placement.distanceTiles, (col, row) =>
            isValidSpawnCell(ctx, terrainManager, occupied, col, row, false),
        );
        if (!cell) break;
        occupied.add(`${cell.col},${cell.row}`);
        positions.push(grid.gridToWorld(cell.col, cell.row));
    }
    return positions;
}

function resolveRingAroundPositions(
    ctx: SpawnUnitContext,
    terrainManager: TerrainManager,
    count: number,
    placement: Extract<SpawnPlacement, { kind: 'ringAround' }>,
): WorldPos[] {
    const grid = terrainManager.grid;
    const occupied = collectUnitOccupiedCells(ctx, terrainManager);
    const positions = pickRingPositions({
        center: { x: placement.x, y: placement.y },
        count,
        radiusPx: placement.radiusPx,
        startAngle: placement.startAngle ?? 0,
        maxNudgeTiles: placement.maxNudgeTiles ?? RING_AROUND_DEFAULT_NUDGE_TILES,
        cellSize: grid.cellSize,
        isPassable: (col, row) => {
            if (col < 0 || row < 0 || col >= grid.width || row >= grid.height) return false;
            const at = grid.gridToWorld(col, row);
            return terrainManager.isPassable(at.x, at.y);
        },
        isOccupied: (col, row) => occupied.has(`${col},${row}`),
    });
    if (positions.length < count) {
        console.warn(`spawnUnit: ringAround — requested ${count} spawns but only found ${positions.length} open tiles.`);
    }
    return positions;
}

/**
 * Bake `enemy_unit_<characterId>_max_health_bonus` from the Darkness Upgrades bag into an enemy
 * unit's max health (and current HP, since fresh spawns are at full health). Runs after DarknessStrength
 * stat buffs so the flat upgrade bonus is added on top of the DS-scaled value.
 */
function applyDarknessUpgradeMaxHealth(unit: Unit, bonuses: PassiveBonuses | undefined): void {
    if (!bonuses || unit.teamId !== 'enemy') return;
    const entry = bonuses[`enemy_unit_${unit.characterId}_max_health_bonus` as PassiveStatKey];
    if (!entry) return;
    const rawMaxHp = unit.maxHp;
    const newMaxHp = applyPassiveBonusToBase(rawMaxHp, entry);
    unit.maxHp = newMaxHp;
    if (unit.hp >= rawMaxHp) {
        unit.hp = newMaxHp;
    } else if (rawMaxHp > 0) {
        unit.hp = Math.min(newMaxHp, Math.floor((unit.hp / rawMaxHp) * newMaxHp));
    }
}

function applyAiHookup(ctx: SpawnUnitContext, unit: Unit, hookup: SpawnAiHookup | undefined): void {
    if (!hookup || hookup.kind === 'none') return;

    switch (hookup.kind) {
        case 'sentryPatrol': {
            const waypoints = hookup.waypoints.map((p) => ({ x: p.x, y: p.y }));
            if (hookup.startAtSpawn !== false) waypoints.unshift({ x: unit.x, y: unit.y });
            unit.aiContext = {
                ...initTreeContext('sentryPatrol', unit.aiContext),
                aiState: undefined,
                waypoints,
                waypointIndex: 0,
                noticeRangePx: hookup.noticeRangePx,
                alertRadiusPx: hookup.alertRadiusPx,
                wakeOn: hookup.wakeOn,
                exactWaypoints: hookup.exactWaypoints,
            };
            return;
        }
        case 'lanternite': {
            if (hookup.patrolFarWorld != null) lanterniteStateOf(unit).patrolFarWorld = { ...hookup.patrolFarWorld };
            if (hookup.patrolLeg != null) lanterniteStateOf(unit).patrolLeg = hookup.patrolLeg;
            if (hookup.role != null) lanterniteStateOf(unit).role = hookup.role;
            if (hookup.targetNestPoiId != null) lanterniteStateOf(unit).targetNestPoiId = hookup.targetNestPoiId;
            if (hookup.nestConfig != null) lanterniteStateOf(unit).nestConfig = hookup.nestConfig;
            if (hookup.constructionAngle != null) lanterniteStateOf(unit).constructionAngle = hookup.constructionAngle;
            if (hookup.attackReadyAtGameTime != null) lanterniteStateOf(unit).attackReadyAtGameTime = hookup.attackReadyAtGameTime;
            if (hookup.nestOwnerUnitId != null) lanterniteStateOf(unit).nestOwnerUnitId = hookup.nestOwnerUnitId;
            return;
        }
        case 'lanterniteNest': {
            lanterniteStateOf(unit).nestConfig = hookup.nestConfig;
            if (hookup.homeNestPoiId != null) lanterniteStateOf(unit).homeNestPoiId = hookup.homeNestPoiId;
            return;
        }
        case 'swarm': {
            // currentNodeId/targetNodeId are intentionally NOT set here — they start null and are
            // resolved lazily on the swarmling's first snet_seek tick (spawn position counts as
            // an implicit first arrival). See swarmlingNetwork/snet_seek.ts.
            if (hookup.orbitAngle != null) swarmStateOf(unit).orbitAngle = hookup.orbitAngle;
            if (hookup.nestOwnerUnitId != null) swarmStateOf(unit).nestOwnerUnitId = hookup.nestOwnerUnitId;
            return;
        }
        case 'swarmNest': {
            swarmStateOf(unit).nestConfig = hookup.nestConfig;
            if (hookup.homeNestPoiId != null) swarmStateOf(unit).homeNestPoiId = hookup.homeNestPoiId;
            return;
        }
        case 'pet': {
            petStateOf(unit).ownerUnitId = hookup.ownerUnitId;
            petStateOf(unit).defId = hookup.defId;
            const owner = ctx.units.find((u) => u.id === hookup.ownerUnitId);
            if (owner) petStateOf(owner).unitIds.push(unit.id);
            return;
        }
    }
}

/**
 * Resolve placement, build the unit via `createUnitFromSpawnConfig`, apply AI-hookup state, and
 * add it to the battle. Returns the spawned units (fewer than `def.count` if placement resolution
 * couldn't find enough valid positions — see the console warnings emitted in that case).
 */
export function spawnUnit(ctx: SpawnUnitContext, def: SpawnDefinition, spawnSource?: SpawnSource): Unit[] {
    const count = Math.max(0, def.count ?? 1);
    if (count <= 0) return [];

    const positions = resolvePlacements(ctx, def.placement, count);
    if (positions.length === 0) return [];

    const unitAITreeId = def.unitAITreeId ?? (ctx.aiControllerId === 'alphaWolfBoss' ? 'alphaWolfBoss' : undefined);
    const spawned: Unit[] = [];

    for (const pos of positions) {
        const unit = createUnitFromSpawnConfig(
            {
                id: def.unitId,
                characterId: def.characterId,
                name: def.name ?? capitalizeCharacterId(def.characterId),
                hp: def.hp,
                speed: def.speed,
                stackSize: def.stackSize,
                x: pos.x,
                y: pos.y,
                teamId: def.teamId,
                ownerId: def.ownerId ?? 'ai',
                abilities: def.abilities,
                aiSettings: def.aiSettings,
                radius: def.radius,
                unitAITreeId,
                stamina: def.stamina,
                unitTags: def.unitTags,
                combatSettings: def.combatSettings,
                ephemeralDespawnAtGameTime: def.ephemeralDespawnAtGameTime,
                ephemeralExpiryPolicy: def.ephemeralExpiryPolicy,
                controlGroupId: def.controlGroupId,
                controllable: def.controllable,
            },
            ctx.eventBus,
            ctx,
        );

        if (def.invulnerabilityGenerations != null) unit.invulnerabilityGenerations = def.invulnerabilityGenerations;

        const activeDs = ctx.activeDarknessStrengths;
        if (activeDs && activeDs.length > 0) {
            applyDarknessStrengthStatBuffs(unit, activeDs);
        }

        applyDarknessUpgradeMaxHealth(unit, ctx.darknessUpgradeBonuses);

        applyAiHookup(ctx, unit, def.aiHookup);
        ctx.addUnit(unit, spawnSource);
        spawned.push(unit);
    }

    return spawned;
}
