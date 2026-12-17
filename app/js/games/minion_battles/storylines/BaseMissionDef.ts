/**
 * BaseMissionDef - Base class for mission definitions.
 *
 * Provides a static initializeGameState method that sets up the initial game state
 * with player units, enemies, projectiles, and effects. Missions extend this class
 * and define their own missionId, name, enemies, and createTerrain.
 */

import { equipStartingConjuredWeapons } from '../game/conjuredWeapons/runtime';
import type { GameEngine } from '../game/GameEngine';
import type {
    AIControllerId,
    EnemySpawnDef,
    MissionBattleConfig,
    MissionType,
    LevelEvent,
    PlayerSpawnPoint,
    BattleObjectiveDef,
    PlayerControlDef,
} from './types';
import type { WorldModifierDef } from '../worldModifiers/types';
import type { DirectorConfig } from '../game/directors/directorConfig';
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
import { getCharacterMaxHunger, hungerFromDelta } from '../character_defs/characterHunger';
import { applyFightStartHunger } from '../character_defs/hungerHealth';
import { createPlayerUnit } from '../game/units/index';
import { enemySpawnDefToSpawnDefinition } from '../game/units/spawning/adapters';
import { getEnemyHealthMultiplier } from '../constants/enemyConstants';
import { attachReflexIfKnown, playerKnowsReactions } from '../resources/Reflex';
import { getSpecialTileDef } from './specialTileDefs';
import { getItemDef } from '../character_defs/items';
import type { ItemRoundStartRecoveryCharge } from '../character_defs/items/types';
import { spawnCarriedLightsFromEquipment } from '../game/lightSources/carriedLight';
import {
    activeResearchByPlayer,
    activeResearchNodeLevelsByPlayer,
    resolveCharacterLoadout,
} from '../character_defs/characterLoadout';
import { getDefaultHp, PLAYER_CHARACTER_ID, resolveEnemySpawnStats } from '../game/units/unit_defs/unitDef';
import {
    applyPassiveBonusToBase,
    computePassiveBonuses,
    computePassiveBonusesFromMaps,
    DEFAULT_PASSIVE_MULT,
    getOutgoingDamageMultiplier,
} from '../../../researchTrees/passiveBonuses';
import type { TemporaryBuff } from './temporaryBuffs';
import { compileStatBags, mergePassiveBonuses } from '../../../darknessStrength/compile';
import { computeItemPassiveBonuses } from '../character_defs/items/itemPassiveBonuses';
import {
    applyChargedRocksEquipmentToAbilityRuntime,
    applyStickSwordResearchToAbilityRuntime,
    applyAbilityResearchModifiersToRuntime,
    initializeAbilityRuntimeForUnit,
} from '../abilities/abilityUses';
import { computeAbilityModifiersFromResearch, getPetsFromResearch, getPetAbilitiesFromResearch, getMissionStartResourcesFromResearch, getResourceMaxIncreasesFromResearch, getSenseGrantsFromResearch, getKeywordsFromResearch } from '../../../researchTrees/evaluator';
import { applyCharacterKeywordsAtMissionStart, type CharacterKeywordId } from '../research/characterKeywords';
import { expandAttachedAbilityIds, mapPrepPicksThroughReplacements } from './questPrepLoadout';
import { getAbility } from '../abilities/AbilityRegistry';
import type { CharacterLoadout } from '../character_defs/characterLoadout';
import { PassiveStatKey } from '../../../researchTrees/types';
import { getPetDef } from '../game/units/pet_defs/petDef';
import { spawnPetForOwner } from '../game/units/petSpawn';
import { AbilityGroupId, formatGroupId } from '../card_defs/AbilityGroupId';
import { getAbilityTagsForId } from '../abilities/Ability';
import { expandAbilityIdsForResearchModifiers } from '../abilities/abilityModifierHelpers';
import { Ammo } from '../resources/Ammo';
import { Movement } from '../resources/Movement';
import { createResourceFromId } from '../resources/createResourceFromId';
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

/** Gun abilities that require an ammo resource at mission start (not melee swords). */
const AMMO_ABILITIES = new Set(['0203', '0204', '0205']);

/**
 * Attaches the resources the equipped items bring: `resourcesToAdd` as bare resources, and `resourceGrants`
 * with the item's own max and starting amount (so the core decides how big e.g. the Water bar is).
 * A resource the unit already has is left alone.
 */
export function attachResourcesFromEquipment(equippedIds: string[], unit: Unit, eventBus: EventBus): void {
    for (const itemId of equippedIds) {
        const def = getItemDef(itemId);
        for (const rid of def?.resourcesToAdd ?? []) {
            if (unit.getResource(rid)) continue;
            // Every serializable resource id has a factory, so new resource-granting items need no edit here.
            const resource = createResourceFromId(rid);
            if (resource) unit.attachResource(resource, eventBus);
        }
        for (const grant of def?.resourceGrants ?? []) {
            if (unit.getResource(grant.resourceId)) continue;
            const resource = createResourceFromId(grant.resourceId);
            if (!resource) continue;
            resource.max = grant.max;
            resource.current = Math.min(grant.max, grant.startingAmount);
            unit.attachResource(resource, eventBus);
        }
    }
}

/** Item passives: round-start recovery charges from every equipped item (stored on the unit, so serialized). */
export function collectRoundStartRecoveryCharges(equippedIds: string[]): ItemRoundStartRecoveryCharge[] {
    const out: ItemRoundStartRecoveryCharge[] = [];
    for (const itemId of equippedIds) {
        for (const charge of getItemDef(itemId)?.roundStartRecoveryCharges ?? []) {
            out.push({ ...charge });
        }
    }
    return out;
}

function attachAmmoIfNeeded(engine: GameEngine, unit: Unit): void {
    const needsAmmo = unit.abilities.some((abilityId) => AMMO_ABILITIES.has(abilityId));
    if (!needsAmmo) return;
    if (unit.getResource('ammo')) return;
    unit.attachResource(new Ammo(), engine.eventBus);
}

/**
 * Locks, on each of the unit's ability slots with `abilityModes.ownedCardModes`, every listed mode whose
 * ability the character never owned (neither in the loadout nor a card research replaced). Shared by the
 * battle spawn and the tiny-battle harness.
 */
export function applyLockedAbilityModes(
    unit: Unit,
    loadout: Pick<CharacterLoadout, 'abilityIds' | 'replacedCardIds'>,
): void {
    const owned = new Set<string>([...loadout.abilityIds, ...loadout.replacedCardIds]);
    const locked: Record<string, string[]> = {};
    for (const abilityId of unit.abilities) {
        const modes = getAbility(abilityId)?.abilityModes;
        if (!modes?.ownedCardModes) continue;
        const lockedModes = modes.ownedCardModes.filter((mode) => {
            const modeAbilityId = modes.modeAbilityIds?.[mode];
            return !!modeAbilityId && !owned.has(modeAbilityId);
        });
        if (lockedModes.length > 0) locked[abilityId] = lockedModes;
    }
    unit.lockedAbilityModes = locked;
}

/**
 * Research resource effects on a freshly spawned player unit, after its resources are attached:
 * `increaseResourceMax` first, then `grantMissionStartResource` (so a start grant can fill the new room).
 * Neither attaches a resource the unit lacks. Shared by the battle spawn and the tiny-battle harness.
 */
export function applyResearchResourceEffects(
    unit: Unit,
    researchTrees: Record<string, string[]> | undefined,
): void {
    for (const [resourceId, amount] of getResourceMaxIncreasesFromResearch(researchTrees)) {
        const resource = unit.getResource(resourceId);
        if (resource) resource.max = Math.max(0, resource.max + amount);
    }
    for (const [resourceId, amount] of getMissionStartResourcesFromResearch(researchTrees)) {
        unit.getResource(resourceId)?.add(amount);
    }
}

/** Research `grantSense` effects become instance sense grants on the unit (serialized with it). */
function applySenseGrantsFromResearch(
    unit: Unit,
    researchTrees: Record<string, string[]> | undefined,
): void {
    for (const grant of getSenseGrantsFromResearch(researchTrees)) {
        unit.addSenseGrant(grant);
    }
}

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
            // Abilities come only from equipment + research (see resolveCharacterLoadout).
            const loadout = resolveCharacterLoadout(
                params.equippedItemsByPlayer?.[pu.playerId] ?? [],
                researchByPlayer[pu.playerId],
            );
            const equippedIds = [...loadout.battleEquipmentIds];
            const abilities = [...loadout.abilityIds];

            // Quest Prep / mission Prepare Carefully: selected primaries (+ free attached companions).
            // Pass the pre-prep accessible pool so attachments like Imbued Mace only expand when
            // research (or equipment) actually granted them.
            const accessibleBeforePrep = [...abilities];
            const charId = params.characterSelections?.[pu.playerId];
            const questPrimaries =
                params.questPrepLoadoutsByPlayer?.[pu.playerId]
                ?? (charId ? params.questAbilityLoadoutsByCharacterId?.[charId] : undefined);
            const missionPrimaries = params.missionPrepLoadoutsByPlayer?.[pu.playerId];
            const rawPrepPrimaries = questPrimaries ?? missionPrimaries;
            const prepPrimaries = rawPrepPrimaries
                ? mapPrepPicksThroughReplacements(rawPrepPrimaries, researchByPlayer[pu.playerId])
                : undefined;
            if (prepPrimaries) {
                abilities.length = 0;
                abilities.push(...expandAttachedAbilityIds(prepPrimaries, accessibleBeforePrep));
                if (abilities.length === 0) {
                    abilities.push('0101', '0120');
                }
            }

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

            const getResearchNodes = (treeId: string) =>
                researchByPlayer[pu.playerId]?.[treeId] ?? [];
            const researchPassives = computePassiveBonuses(
                researchByPlayer[pu.playerId],
                researchLevelsByPlayer[pu.playerId],
            );
            // Player-targeted DarknessStrength bags (starters are enemy-only; hook for future packs).
            const dsPlayerBag = compileStatBags(engine.activeDarknessStrengths, {
                characterId: PLAYER_CHARACTER_ID,
            }).player;
            // Equipped items' passives (e.g. Earth Core's +1 movement) stack with research.
            const itemPassives = computeItemPassiveBonuses(equippedIds);
            const buffPassives = computePassiveBonusesFromMaps(
                (params.playerTemporaryBuffsByPlayer?.[pu.playerId] ?? []).map((buff) => buff.passiveBonus),
            );
            const passiveBonuses =
                mergePassiveBonuses(
                    mergePassiveBonuses(mergePassiveBonuses(researchPassives, itemPassives), buffPassives),
                    dsPlayerBag,
                )
                ?? researchPassives;
            const baseHp = getDefaultHp(PLAYER_CHARACTER_ID);
            const maxHp = applyPassiveBonusToBase(baseHp, passiveBonuses.maxHealth);
            const damageMultiplier = getOutgoingDamageMultiplier(passiveBonuses);
            const combatSettings =
                damageMultiplier !== DEFAULT_PASSIVE_MULT
                    ? { damageModifier: { flatAmt: 0, multiplier: damageMultiplier } }
                    : undefined;
            const weaponAbilityIds = loadout.weaponAbilityIds.filter((id) => abilities.includes(id));
            const unit = createPlayerUnit(
                {
                    x: spawnX,
                    y: spawnY,
                    teamId: 'player',
                    ownerId: pu.playerId,
                    name: pu.name,
                    abilities,
                    portraitId: pu.portraitId ?? 'warrior',
                    hp: maxHp,
                    maxHp,
                    combatSettings,
                    passiveBonuses,
                    roundStartRecoveryCharges: collectRoundStartRecoveryCharges(equippedIds),
                },
                params.eventBus,
                engine,
            );
            unit.weaponAbilityIds = weaponAbilityIds;
            applyLockedAbilityModes(unit, loadout);
            const maxHunger = getCharacterMaxHunger(
                researchByPlayer[pu.playerId],
                researchLevelsByPlayer[pu.playerId],
            );
            applyFightStartHunger(
                unit,
                hungerFromDelta(
                    maxHunger,
                    params.playerHungerDeltaByPlayer?.[pu.playerId] ?? 0,
                    this.startingHungerFraction ?? params.playerHungerStartFractionByPlayer?.[pu.playerId],
                ),
                maxHunger,
            );
            unit.abilityModifiers = computeAbilityModifiersFromResearch(
                researchByPlayer[pu.playerId],
                getAbilityTagsForId,
                expandAbilityIdsForResearchModifiers(unit.abilities),
                researchLevelsByPlayer[pu.playerId],
            );
            initializeAbilityRuntimeForUnit(unit);
            applyAbilityResearchModifiersToRuntime(unit, unit.abilityModifiers);
            applyChargedRocksEquipmentToAbilityRuntime(unit);
            applyStickSwordResearchToAbilityRuntime(unit, getResearchNodes);
            equipStartingConjuredWeapons(unit);
            attachAmmoIfNeeded(engine, unit);
            attachResourcesFromEquipment(equippedIds, unit, engine.eventBus);
            attachReflexIfKnown(unit, engine.eventBus, playerKnowsReactions(engine, pu.playerId));
            applyResearchResourceEffects(unit, researchByPlayer[pu.playerId]);
            applySenseGrantsFromResearch(unit, researchByPlayer[pu.playerId]);
            for (const resource of unit.resources) {
                resource.primeDisplayContext?.(unit, engine);
            }
            unit.attachResource(new Movement(), engine.eventBus);
            engine.addUnit(unit, 'initialGameSpawn');
            spawnCarriedLightsFromEquipment(engine, unit, equippedIds);
            keywordOwners.push({ unit, keywords: getKeywordsFromResearch(researchByPlayer[pu.playerId]) });

            // Spawn pets granted by research alongside this player unit.
            const petAbilitiesById = getPetAbilitiesFromResearch(researchByPlayer[pu.playerId]);
            const dogBiteAbilityId = `${formatGroupId(AbilityGroupId.Command)}01`;
            for (const petId of getPetsFromResearch(researchByPlayer[pu.playerId])) {
                const petDef = getPetDef(petId);
                if (!petDef) continue;
                const grantedAbilities = petAbilitiesById.get(petId) ?? [];
                const abilityIds = [...petDef.abilityIds];
                for (const id of grantedAbilities) {
                    if (!abilityIds.includes(id)) abilityIds.push(id);
                }
                const petBaseHp = getDefaultHp(petDef.unitCharacterId);
                const petMaxHp = applyPassiveBonusToBase(
                    petBaseHp,
                    passiveBonuses[PassiveStatKey.PetMaxHealth],
                );
                const biteDamageFlat = passiveBonuses[PassiveStatKey.Ability0701Damage]?.add ?? 0;
                spawnPetForOwner(engine, unit, {
                    petDefId: petId,
                    at: { x: spawnX + 40, y: spawnY },
                    abilityIds,
                    maxHp: petMaxHp,
                    abilityModifiers: biteDamageFlat > 0 ? { [dogBiteAbilityId]: { damageFlat: biteDamageFlat } } : undefined,
                    spawnSource: 'initialGameSpawn',
                });
            }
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
        const enemyHealthMult = getEnemyHealthMultiplier(engine.enemyScalingPlayerCount);
        for (const e of this.enemies) {
            const def = enemySpawnDefToSpawnDefinition(e, 'ai');
            const stats = resolveEnemySpawnStats(e);
            def.hp = Math.round(stats.hp * (e.teamId === 'enemy' ? enemyHealthMult : 1));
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
                engine.addSpecialTile(tile);
            }
        }
        this.placeHomeCampfiresFromLayout(engine, composed);
        for (const d of this.doodads ?? []) engine.state.doodadManager.addDoodad(d);

        // Directors last: they claim the units spawned above (checkpointed, so restore needs no re-creation).
        for (const config of this.directors ?? []) engine.state.directorManager.add(config);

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
