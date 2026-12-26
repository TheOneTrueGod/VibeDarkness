/**
 * BaseMissionDef - Base class for mission definitions.
 *
 * Provides a static initializeGameState method that sets up the initial game state
 * with player units, enemies, projectiles, and effects. Missions extend this class
 * and define their own missionId, name, enemies, and createTerrain.
 */

// Keep first: it loads the same modules, in the same order, that this file's first imports used to
// (conjuredWeapons/runtime, units/index, ... AbilityRegistry) BEFORE spawning/adapters below. Importing adapters
// first breaks the adapters -> lanternite -> AbilityRegistry -> 0021Ability -> adapters cycle at load time.
import { attachAmmoIfNeeded, spawnPlayerCharacterUnit } from './playerCharacterSpawn';
import type { GameEngine } from '../game/GameEngine';
import type {
    AIControllerId,
    EnemySpawnDef,
    MissionBattleConfig,
    MissionType,
    MissionMapNodeKind,
    LevelEvent,
    PlayerSpawnPoint,
    BattleObjectiveDef,
    PlayerControlDef,
} from './types';
import type { WorldModifierDef } from '../worldModifiers/types';
import type { DirectorConfig } from '../game/directors/directorConfig';
import { getDirectorType } from '../game/directors/directorTypes';
import type { TriggerDef } from '../game/triggers/triggerTypes';
import type { NinjutsuPoolConfig } from '../game/ninjutsu/ninjutsuConfig';
import type { TerrainGrid } from '../terrain/TerrainGrid';
import type { TerrainType } from '../terrain/TerrainType';

/**
 * One cell a mission repaints on its composed map (mission-global), for a change that belongs to this mission and
 * not to the segment every other mission shares: a gate shut, a bridge out, a doorway walled up.
 */
export interface MissionTerrainOverride {
    col: number;
    row: number;
    terrain: TerrainType;
}
import type { EventBus } from '../game/EventBus';
import type { Unit } from '../game/units/Unit';
import type { MapSegmentPOI, MapSegmentZone } from '../terrain/segmentSchema';
import { getMissionSegmentNetwork, getMissionSegmentPlacements } from '../terrain/segmentRegistry';
import {
    composeMissionMap,
    layoutDestinationSegmentIds,
    type ComposedMissionMap,
    type MissionMapLayout,
} from '../terrain/missionLayout';
import {
    HOME_CAMPFIRE_LIGHT_AMOUNT,
    HOME_CAMPFIRE_LIGHT_RADIUS,
    HOME_CAMPFIRE_MAX_HP,
    mergePartyResearch,
    resolveHomeSegmentId,
    listHomeSegmentIds,
    type HomeResolveContext,
} from './homeBase';
import type { MissionResult } from '../../../types';
import { enemySpawnDefToSpawnDefinition } from '../game/units/spawning/adapters';
import { enemyHealthMultiplierFor } from '../game/units/enemyHealthScaling';
import { playerKnowsReactions } from '../resources/Reflex';
import { getSpecialTileDef } from './specialTileDefs';
import {
    activeResearchByPlayer,
    activeResearchNodeLevelsByPlayer,
} from '../character_defs/characterLoadout';
import { resolveEnemySpawnStats } from '../game/units/unit_defs/unitDef';
import type { TemporaryBuff } from './temporaryBuffs';
import { initializeAbilityRuntimeForUnit } from '../abilities/abilityUses';
import { applyCharacterKeywordsAtMissionStart } from '../research/applyCharacterKeywords';
import type { CharacterKeywordId } from '../research/characterKeywords';
import { mapPrepPicksThroughReplacements } from './questPrepLoadout';
import {
    prepareLanterniteNestForMissionStart,
    upsertNestLightSource,
    LANTERNITE_NEST_CHARACTER_ID,
} from '../game/lanternite/lanternitePulse';
import {
    initializeSwarmNestSpawnState,
    SWARM_NEST_CHARACTER_ID,
} from '../game/lanternite/swarmNestTick';
import { getControlGroupId } from '../state';
import { peekLanterniteState } from '../game/units/components/lanterniteComponent';
import { peekSwarmState } from '../game/units/components/swarmComponent';

// Player-character building helpers live in ./playerCharacterSpawn; re-exported here for existing importers.
export {
    applyLockedAbilityModes,
    applyResearchResourceEffects,
    attachResourcesFromEquipment,
    collectRoundStartRecoveryCharges,
} from './playerCharacterSpawn';

/** Parameters for initializing game state. */
export interface InitializeGameStateParams {
    /** Player units to spawn (from character selections). portraitId is used for appearance only. */
    playerUnits: { playerId: string; name: string; portraitId?: string }[];
    /** Map of playerId -> characterId (or special IDs like control_enemy:<groupId>). */
    characterSelections?: Record<string, string>;
    /** Local player's ID (for camera/turn handling). */
    localPlayerId: string;
    /** Event bus for game events. */
    eventBus: EventBus;
    /** Terrain manager (optional, for pathfinding). */
    terrainManager?: import('../terrain/TerrainManager').TerrainManager | null;
    /** Item IDs equipped per player (e.g. from pre-mission story choices); add cards to deck. */
    equippedItemsByPlayer?: Record<string, string[]>;
    /** Player research trees (playerId -> treeId -> researched node ids). Used for max health etc. */
    playerResearchTreesByPlayer?: Record<string, Record<string, string[]>>;
    /** Quest-run stat buffs by player id (`temporaryBuffs.ts`). */
    playerTemporaryBuffsByPlayer?: Record<string, TemporaryBuff[]>;
    /** Multi-level research counts (playerId -> treeId -> nodeId -> level). */
    playerResearchNodeLevelsByPlayer?: Record<string, Record<string, Record<string, number>>>;
    /**
     * Quest Prep primary ability picks by player id. When present for a player,
     * replaces the equipment/research-built ability list (attachments expanded).
     */
    questPrepLoadoutsByPlayer?: Record<string, string[]>;
    /** Frozen Quest Prep picks by character id (continue lobbies / player-id churn). */
    questAbilityLoadoutsByCharacterId?: Record<string, string[]>;
    /**
     * Prepare Carefully primary ability picks by player id (regular missions).
     * Applied when no Quest Prep loadout is present for that player.
     */
    missionPrepLoadoutsByPlayer?: Record<string, string[]>;
    /** POIs collected from the fetched terrain segments; passed to the engine for spawn point lookups. */
    terrainSegmentPOIs?: MapSegmentPOI[];
    /** Zones collected from the fetched terrain segments (already shifted to mission-global coords). */
    terrainSegmentZones?: MapSegmentZone[];
    /** Shared campaign results used to resolve the home/spawn tile. */
    missionResults?: MissionResult[];
    /** Net signed campaign Hunger change per player (from the selected character; normally <= 0). */
    playerHungerDeltaByPlayer?: Record<string, number>;
    /** Fraction of max Hunger each player's character started with (absent = full). */
    playerHungerStartFractionByPlayer?: Record<string, number>;
}

/** Mission definition extending MissionBattleConfig with initializeGameState. */
export interface IBaseMissionDef extends MissionBattleConfig {
    /** Terrain segment IDs this mission needs fetched from the API during Battle Initialization. */
    segmentIds: string[];
    /** Position on the Mission Map canvas (pixels). */
    mapPosition?: { x: number; y: number };
    /** Render as a side quest on the Mission Map (star / label) even without a side edge. */
    isSideMission?: boolean;
    /** Mission Map node category (battle / story / boss icon). */
    missionType: MissionType;
    /**
     * Draw the Mission Map node as this type (fill colour and icon) instead of `missionType`, e.g. a
     * battle that reads as a Training node. A side mission with this set shows the icon, not the star.
     */
    mapNodeType?: MissionType;
    /**
     * Draw the Mission Map node as this kind (fill, icon and the colour of the line leading to it); wins
     * over `mapNodeType`. E.g. `optionalActivity` for an optional minigame.
     */
    mapNodeKind?: MissionMapNodeKind;
    /**
     * Fewest Darkness Upgrades the host must apply (capped by how many they own). Absent = 0.
     * See `researchTrees/darknessUpgradeSelection.ts`.
     */
    minimumDarknessUpgrades?: number;
    /**
     * Most Darkness Upgrades the host may apply. Absent = no cap; 0 = upgrades disabled
     * (and the "Edit Modifiers" button is hidden).
     */
    maximumDarknessUpgrades?: number;
    /** Optional image URL or asset path shown inside the mission circle on the Mission Map. */
    image?: string;
    /** Short flavour description shown in the Mission Map tooltip. */
    description?: string;
    /**
     * When true, non-admins cannot select or host this mission from the Mission Map.
     * Admins can still select and start it.
     */
    disabled?: boolean;
    /**
     * When true, a new victory replaces the research nodes listed on the previous result for this
     * mission (see `replaceMissionResearchRewards`). Absent / false = research grants only add.
     */
    replacesResearchRewardOnReplay?: boolean;
    /** Per-pool ninjutsu configuration. Absent = NINJUTSU_DEFAULT for the 'shadow' pool. */
    ninjutsuPools?: Partial<Record<string, NinjutsuPoolConfig>>;
    /**
     * Optional NPC groups players with CONTROL_NPCS permission may control instead of a hero.
     * Registered on the engine during {@link initializeGameState} before enemies spawn.
     */
    playerControl?: PlayerControlDef[];
    /** Mission-local tile layout; when set, terrain is composed instead of a custom `createTerrain`. */
    mapLayout?: MissionMapLayout;
    /** Pin spawn/home segment for layout missions; omit to use {@link resolveHomeSegmentId}. */
    spawnSegmentId?: string;
    /** Cells this mission repaints after composing `mapLayout` (see {@link MissionTerrainOverride}). */
    terrainOverrides?: readonly MissionTerrainOverride[];
    /** Set up initial game state: player units, enemies, projectiles, effects, cards. */
    initializeGameState(engine: GameEngine, params: InitializeGameStateParams): void;
    /** Compose layout + resolved home, or null when this mission does not use `mapLayout`. */
    composeMap(ctx?: HomeResolveContext): ComposedMissionMap | null;
    /** Segment ids to fetch for layout missions (destinations + home candidates). */
    getFetchSegmentIds(): string[];
    /** Create terrain; layout missions use the composer. */
    createTerrain: (ctx?: HomeResolveContext) => TerrainGrid;
}

/**
 * Base class for mission definitions. Subclasses set static missionId, name, enemies,
 * and createTerrain. The static initializeGameState is inherited and populates the
 * engine with player units, enemies, and cards.
 */
export abstract class BaseMissionDef implements IBaseMissionDef {
    abstract missionId: string;
    abstract name: string;
    abstract enemies: EnemySpawnDef[];
    /** Mission Map node category (battle / story / boss icon). */
    abstract missionType: MissionType;
    /** Fewest Darkness Upgrades the host must apply (capped by owned count). Absent = 0. */
    minimumDarknessUpgrades?: number;
    /** Most Darkness Upgrades the host may apply. Absent = no cap; 0 = disabled. */
    maximumDarknessUpgrades?: number;
    /** World width in pixels (e.g. terrain columns × cell size). */
    abstract worldWidth: number;
    /** World height in pixels (e.g. terrain rows × cell size). */
    abstract worldHeight: number;
    /** Optional level events (spawn waves, victory checks, etc.). */
    levelEvents?: LevelEvent[];
    /** Optional mission triggers: "when event, if conditions, do actions" (see `game/triggers/`). */
    triggers?: TriggerDef[];
    /** Optional battle objectives (see MissionBattleConfig). */
    battleObjectives?: BattleObjectiveDef[];
    /** Optional world modifiers active for this mission (merged with builtins by BattleSession). */
    worldModifiers?: WorldModifierDef[];
    /** Optional directors (see `MissionBattleConfig.directors`), created at the end of {@link initializeGameState}. */
    directors?: DirectorConfig[];
    /**
     * Optional NPC groups players with CONTROL_NPCS permission may control instead of a hero.
     * Registered on the engine during {@link initializeGameState} before enemies spawn.
     */
    playerControl?: PlayerControlDef[];
    /** Per-pool ninjutsu configuration. Absent = NINJUTSU_DEFAULT for the 'shadow' pool. */
    ninjutsuPools?: Partial<Record<string, NinjutsuPoolConfig>>;
    /** See {@link MissionBattleConfig.startingHungerFraction}. */
    startingHungerFraction?: number;
    /** Optional special tiles (Campfire, Crystal, etc.) placed on the map. */
    specialTiles?: import('./types').SpecialTilePlacement[];
    /** Optional map doodads, placed at battle start over the composed terrain (see `DoodadManager`). */
    doodads?: import('../game/managers/DoodadManager').DoodadPlacement[];
    /** Optional grid-based player spawn points. */
    playerSpawnPoints?: PlayerSpawnPoint[];
    /** AI controller for enemy units; see `MissionBattleConfig`. */
    aiController?: AIControllerId;
    /** Terrain segment IDs this mission needs fetched from the API during Battle Initialization. */
    segmentIds: string[] = [];
    /** Position on the Mission Map canvas (pixels). If absent, a fallback grid layout is used. */
    mapPosition?: { x: number; y: number };
    /** Render as a side quest on the Mission Map (star / label) even without a side edge. */
    isSideMission?: boolean;
    /** Mission Map node look override; see {@link IBaseMissionDef.mapNodeType}. */
    mapNodeType?: MissionType;
    /** Mission Map node kind override; see {@link IBaseMissionDef.mapNodeKind}. */
    mapNodeKind?: MissionMapNodeKind;
    /** Optional image URL or asset path shown inside the mission circle on the Mission Map. */
    image?: string;
    /** Short flavour description shown in the Mission Map tooltip. */
    description?: string;
    /** Challenge rating for random quest slot matching. */
    challengeRating?: number;
    /** Content tags for filters (e.g. `location:plains`). */
    tags?: string[];
    /** When true, eligible for `random_story` slot resolvers. */
    randomStoryPool?: boolean;
    /**
     * When true, non-admins cannot select or host this mission from the Mission Map.
     * Admins can still select and start it.
     */
    disabled?: boolean;
    /**
     * When true, a new victory replaces the research nodes listed on the previous result for this
     * mission (see `replaceMissionResearchRewards`). Default `false`.
     */
    replacesResearchRewardOnReplay?: boolean = false;
    /** Mission-local tile layout for the composer path. */
    mapLayout?: MissionMapLayout;
    /** Pin spawn/home segment; omit to resolve from campaign context. */
    spawnSegmentId?: string;
    /** Cells repainted after composing `mapLayout` (mission-global). */
    terrainOverrides?: readonly MissionTerrainOverride[];

    composeMap(ctx?: HomeResolveContext): ComposedMissionMap | null {
        if (!this.mapLayout) return null;
        const spawnId = resolveHomeSegmentId(ctx ?? {}, { missionOverride: this.spawnSegmentId });
        const composed = composeMissionMap(this.mapLayout, spawnId);
        // The composer builds a fresh grid each call, so repainting it never touches the shared segments.
        for (const o of this.terrainOverrides ?? []) {
            if (o.col >= 0 && o.row >= 0 && o.col < composed.terrainGrid.width && o.row < composed.terrainGrid.height) {
                composed.terrainGrid.set(o.col, o.row, o.terrain);
            }
        }
        return composed;
    }

    /**
     * Layout missions compose from `mapLayout`. Hand-stitched missions override this field.
     */
    createTerrain = (ctx?: HomeResolveContext): TerrainGrid => {
        const composed = this.composeMap(ctx);
        if (!composed) {
            throw new Error(`Mission ${this.missionId} must set mapLayout or override createTerrain`);
        }
        return composed.terrainGrid;
    };

    /**
     * Set up the initial game state with player units, enemies, projectiles, and effects.
     * Adds units to engine.units, projectiles to engine.projectiles, and effects to engine.effects.
     *
     * NOTE: `GameEngine.fromJSON` runs this same mission-setup role on reload/resync, but
     * independently of this method. Any addition here that is *not* serialized into game state
     * (i.e. re-derived from `segmentIds`/mission config rather than persisted) must be replicated
     * there too, or it will be lost on reload.
     */
    initializeGameState(engine: GameEngine, params: InitializeGameStateParams): void {
        engine.localPlayerId = params.localPlayerId;
        engine.terrainManager = params.terrainManager ?? null;
        // Every research reader below (terrain, abilities, modifiers, passives, pets, resources)
        // must see ACTIVE research. Idempotent if the caller (BattleSession) already filtered.
        const activeResearchByPlayerMap = activeResearchByPlayer(
            params.equippedItemsByPlayer,
            params.playerResearchTreesByPlayer,
        );
        const activeResearchLevelsByPlayerMap = activeResearchNodeLevelsByPlayer(
            params.equippedItemsByPlayer,
            params.playerResearchNodeLevelsByPlayer,
        );
        const composed = this.composeMap({
            researchTrees: mergePartyResearch(activeResearchByPlayerMap),
            missionResults: params.missionResults,
        });
        if (composed) {
            engine.registerMapPOIs(params.terrainSegmentPOIs ?? composed.pois);
            engine.registerMapZones(params.terrainSegmentZones ?? composed.zones);
            engine.state.mapNetworkManager.loadFromSegments(composed.network);
            if (engine.terrainManager) {
                engine.terrainManager.segmentPlacements = composed.placements;
            }
        } else {
            engine.registerMapPOIs(params.terrainSegmentPOIs ?? []);
            engine.registerMapZones(params.terrainSegmentZones ?? []);
            // Deliberate simplification: call getMissionSegmentNetwork directly using this.segmentIds
            // rather than threading a new terrainSegmentNetwork param through BattleSession the way
            // POIs/zones are pre-computed there — mapNetworkManager is new with no existing
            // multi-call-site convention to match yet.
            engine.state.mapNetworkManager.loadFromSegments(getMissionSegmentNetwork(this.segmentIds));
            // Same simplification as above: resolved directly from this.segmentIds for debug/tooling
            // lookups (e.g. DebugConsole's mouse-position tile readout), not threaded through
            // BattleSession params.
            if (engine.terrainManager) {
                engine.terrainManager.segmentPlacements = getMissionSegmentPlacements(this.segmentIds);
            }
        }

        // What changes the floor comes first, so that nobody is placed in a gate that is shut.
        const directors = this.directors ?? [];
        const changesFloor = ({ type }: DirectorConfig): boolean => getDirectorType(type)?.changesFloor === true;
        for (const config of directors.filter(changesFloor)) engine.state.directorManager.add(config);

        // Add player units
        const playerCount = params.playerUnits.length;
        engine.enemyScalingPlayerCount = playerCount;
        const grid = params.terrainManager?.grid;
        const worldW = grid ? grid.worldWidth : this.worldWidth;
        const worldH = grid ? grid.worldHeight : this.worldHeight;
        const playerSpacing = worldH / (playerCount + 1);
        const spawnPoints = this.playerSpawnPoints ?? composed?.playerSpawnPoints;
        const researchByPlayer = activeResearchByPlayerMap;
        const researchLevelsByPlayer = activeResearchLevelsByPlayerMap;
        // Character keywords run once every player is placed, so their spawns avoid all player tiles.
        const keywordOwners: { unit: Unit; keywords: CharacterKeywordId[] }[] = [];
        for (let i = 0; i < playerCount; i++) {
            const pu = params.playerUnits[i];
            // Quest Prep / mission Prepare Carefully: selected primaries, mapped through replacements
            // (the attached-companion expansion happens in spawnPlayerCharacterUnit).
            const charId = params.characterSelections?.[pu.playerId];
            const questPrimaries =
                params.questPrepLoadoutsByPlayer?.[pu.playerId]
                ?? (charId ? params.questAbilityLoadoutsByCharacterId?.[charId] : undefined);
            const missionPrimaries = params.missionPrepLoadoutsByPlayer?.[pu.playerId];
            const rawPrepPrimaries = questPrimaries ?? missionPrimaries;
            const prepPrimaries = rawPrepPrimaries
                ? mapPrepPicksThroughReplacements(rawPrepPrimaries, researchByPlayer[pu.playerId])
                : undefined;

            // Determine spawn position.
            let spawnX = worldW / 4;
            let spawnY = playerSpacing * (i + 1);
            if (spawnPoints && spawnPoints.length > 0) {
                const spawnIndex = i % spawnPoints.length;
                const sp: PlayerSpawnPoint = spawnPoints[spawnIndex];
                const cellSize = grid?.cellSize ?? 40;
                spawnX = sp.col * cellSize + cellSize / 2;
                spawnY = sp.row * cellSize + cellSize / 2;
            }

            keywordOwners.push(
                spawnPlayerCharacterUnit(
                    engine,
                    {
                        playerId: pu.playerId,
                        name: pu.name,
                        portraitId: pu.portraitId,
                        equippedItemIds: params.equippedItemsByPlayer?.[pu.playerId] ?? [],
                        activeResearchTrees: researchByPlayer[pu.playerId],
                        activeResearchNodeLevels: researchLevelsByPlayer[pu.playerId],
                        prepPrimaries,
                        hungerDelta: params.playerHungerDeltaByPlayer?.[pu.playerId] ?? 0,
                        hungerStartFraction:
                            this.startingHungerFraction ?? params.playerHungerStartFractionByPlayer?.[pu.playerId],
                        temporaryBuffs: params.playerTemporaryBuffsByPlayer?.[pu.playerId] ?? [],
                        knowsReactions: playerKnowsReactions(engine, pu.playerId),
                    },
                    { x: spawnX, y: spawnY },
                    'initialGameSpawn',
                ),
            );
        }

        applyCharacterKeywordsAtMissionStart(engine, keywordOwners);

        // Register level events (if any)
        if (this.levelEvents && this.levelEvents.length > 0) {
            engine.registerLevelEvents(this.levelEvents);
        }
        engine.registerTriggers(this.triggers ?? []);

        // NPC control: derive group→player assignments (sorted playerIds, first wins) and
        // register before enemies so addUnit assigns ownership on initial spawn.
        const controlDefs = this.playerControl ?? [];
        const assignmentsByGroup: Record<string, string> = {};
        if (controlDefs.length > 0) {
            const declaredGroups = new Set<string>();
            for (const def of controlDefs) {
                const groupId = def.id ?? def.controlGroupId ?? def.unitTag;
                if (groupId != null) declaredGroups.add(groupId);
            }
            const selections = params.characterSelections ?? {};
            for (const playerId of Object.keys(selections).sort()) {
                const groupId = getControlGroupId(selections[playerId]);
                if (groupId == null || !declaredGroups.has(groupId)) continue;
                if (assignmentsByGroup[groupId] != null) continue;
                assignmentsByGroup[groupId] = playerId;
            }
        }
        engine.registerPlayerControl(controlDefs, assignmentsByGroup);

        // Add enemies (health scaled by frozen player-character roster size)
        for (const e of this.enemies) {
            const def = enemySpawnDefToSpawnDefinition(e, 'ai');
            const stats = resolveEnemySpawnStats(e);
            const healthMult = e.teamId === 'enemy' ? enemyHealthMultiplierFor(e.characterId, engine.enemyScalingPlayerCount) : 1;
            def.hp = Math.round(stats.hp * healthMult);
            def.speed = stats.speed;
            const [unit] = engine.spawnUnit(def, 'initialGameSpawn');
            if (!unit) continue;
            initializeAbilityRuntimeForUnit(unit);
            attachAmmoIfNeeded(engine, unit);
        }

        for (const u of engine.units) {
            if (u.characterId === LANTERNITE_NEST_CHARACTER_ID && peekLanterniteState(u)?.nestConfig != null) {
                prepareLanterniteNestForMissionStart(u, engine.gameTime);
                // Register the light source immediately so applyInstantLightingPass() (called
                // right after initializeGameState) snapshots full brightness from frame 0,
                // rather than waiting for the first round_start milestone.
                if (engine.lightLevelEnabled) {
                    upsertNestLightSource({
                        nest: u,
                        addLightSource: (ls) => engine.addLightSource(ls),
                        lightSources: engine.lightSources,
                    });
                }
            }
            if (u.characterId === SWARM_NEST_CHARACTER_ID && peekSwarmState(u)?.nestConfig != null) {
                initializeSwarmNestSpawnState(u, engine.gameTime);
            }
        }

        // Seed map-network membership once, now that every mission-init unit (players, pets,
        // enemies incl. lanternite_nest/swarm_nest/lanternite/swarmling) has been added.
        // Steady-state updates happen incrementally via MapNetworkManager.updateUnitNode
        // (UnitManager.gameTick's Phase 2 movement loop) — this is not a per-tick call.
        engine.state.mapNetworkManager.buildInitialMembership(engine.units);

        // Add special tiles (Campfire, Crystal, etc.) — maxHp, emitsLight, defendPoint from placement
        if (this.specialTiles && this.specialTiles.length > 0) {
            for (const p of this.specialTiles) {
                const def = getSpecialTileDef(p.defId);
                if (!def) continue;
                const maxHp = p.maxHp ?? (p.defId === 'Campfire' ? 5 : 1);
                const isDestructible = p.defId === 'Campfire' ? p.tags?.destructible : false;
                const tile: Parameters<GameEngine['addSpecialTile']>[0] = {
                    id: `special_${p.defId}_${p.col}_${p.row}`,
                    defId: p.defId,
                    col: p.col,
                    row: p.row,
                    hp: p.hp ?? maxHp,
                    maxHp,
                    defendPoint: p.defendPoint ?? false,
                    destructible: isDestructible,
                    emitsLight: p.emitsLight,
                };
                if (p.protectRadius !== undefined) tile.protectRadius = p.protectRadius;
                if (p.colorFilter !== undefined) tile.colorFilter = p.colorFilter;
                if (p.dormant !== undefined) tile.dormant = p.dormant;
                if (p.lightDrainImmune !== undefined) tile.lightDrainImmune = p.lightDrainImmune;
                if (p.activationLocked !== undefined) tile.activationLocked = p.activationLocked;
                if (p.groupId !== undefined) tile.groupId = p.groupId;
                if (p.symbol !== undefined) tile.symbol = p.symbol;
                if (p.activation !== undefined) tile.activation = p.activation;
                if (p.drawOffset !== undefined) tile.drawOffset = p.drawOffset;
                engine.addSpecialTile(tile);
            }
        }
        this.placeHomeCampfiresFromLayout(engine, composed);
        for (const d of this.doodads ?? []) engine.state.doodadManager.addDoodad(d);

        // The other directors last: they claim the units spawned above (checkpointed, so restore needs no re-creation).
        for (const config of directors) {
            if (!changesFloor(config)) engine.state.directorManager.add(config);
        }

        // Base implementation adds no projectiles or effects.
        // Subclasses may override to add initial projectiles/effects.
    }

    /** Segment ids to fetch: destinations + every home the resolver might pick. */
    getFetchSegmentIds(): string[] {
        if (!this.mapLayout) return this.segmentIds;
        return [...new Set([
            ...layoutDestinationSegmentIds(this.mapLayout),
            ...listHomeSegmentIds(),
            ...(this.spawnSegmentId ? [this.spawnSegmentId] : []),
            ...this.segmentIds,
        ])];
    }

    private placeHomeCampfiresFromLayout(engine: GameEngine, composed: ComposedMissionMap | null): void {
        if (!composed?.spawnPlacement) return;
        if (this.specialTiles && this.specialTiles.length > 0) return;
        const spawn = composed.spawnPlacement;
        const existing = new Set(
            (engine.specialTiles ?? []).map((t) => `${t.defId}:${t.col}:${t.row}`),
        );
        for (const poi of composed.pois) {
            if (poi.type !== 'campfire') continue;
            if (poi.col < spawn.originCol || poi.col >= spawn.originCol + spawn.width) continue;
            if (poi.row < spawn.originRow || poi.row >= spawn.originRow + spawn.height) continue;
            const key = `Campfire:${poi.col}:${poi.row}`;
            if (existing.has(key)) continue;
            const def = getSpecialTileDef('Campfire');
            if (!def) continue;
            engine.addSpecialTile({
                id: `special_Campfire_${poi.col}_${poi.row}`,
                defId: 'Campfire',
                col: poi.col,
                row: poi.row,
                hp: HOME_CAMPFIRE_MAX_HP,
                maxHp: HOME_CAMPFIRE_MAX_HP,
                defendPoint: false,
                emitsLight: {
                    lightAmount: HOME_CAMPFIRE_LIGHT_AMOUNT,
                    radius: HOME_CAMPFIRE_LIGHT_RADIUS,
                },
            });
        }
    }
}
