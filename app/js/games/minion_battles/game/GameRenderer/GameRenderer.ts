/**
 * GameRenderer - Bridges the game engine state to PixiJS visuals.
 *
 * Maintains a PixiJS Application and a map of visual containers for
 * each game object. Each render tick syncs sprite positions from
 * engine objects with camera offsets applied.
 */

import { Application, Container } from 'pixi.js';
import type { Sprite } from 'pixi.js';
import { WAIT_FOR_ALL_ASSETS_TO_LOAD_BEFORE_GAME_START } from '../../../../gameConstants';
import type { GameEngine } from '../GameEngine';
import type { Camera } from '../Camera';
import type { TeamId } from '../teams';
import type { TerrainManager } from '../../terrain/TerrainManager';
import { TerrainRenderer } from '../../terrain/TerrainRenderer';
import type { DamageTakenEvent, TerrainStoneDamagedEvent, UnitFadeInEvent } from '../EventBus';
import type { AbilityStatic } from '../../abilities/Ability';
import type { ResolvedTarget, GhostPlanData } from '../types';
import { AssetRegistry } from './AssetRegistry';
import { UnitRenderer } from './renderers/UnitRenderer';
import { CorpseRenderer } from './renderers/CorpseRenderer';
import { OverlayRenderer } from './renderers/OverlayRenderer';
import { DoodadRenderer } from './renderers/DoodadRenderer';
import { runeRevealingLight } from './renderers/runeReadability';
import { SpecialTileRenderer } from './renderers/SpecialTileRenderer';
import { ObjectiveTileRenderer } from './renderers/ObjectiveTileRenderer';
import { ProjectileRenderer } from './renderers/ProjectileRenderer';
import { isFrozenByLock } from '../activeFrameLock/lockPresentation';
import { EffectRenderer } from './renderers/EffectRenderer';
import { LightSourceRenderer } from './renderers/LightSourceRenderer';
import { createUnitIdSetStore, type UnitIdSetStore } from './unitIdSetStore';
import { PreviewRenderer } from './renderers/PreviewRenderer';
import { TerrainEffectRenderer } from './renderers/TerrainEffectRenderer';
import { TileDarknessRenderer } from './renderers/TileDarknessRenderer';
import { FloorTileRenderer } from './renderers/FloorTileRenderer';
import { MapNetworkRenderer } from './renderers/MapNetworkRenderer';
import { FieldObjectRenderer } from './renderers/FieldObjectRenderer';
import { SenseIndicatorRenderer } from './renderers/SenseIndicatorRenderer';
import { TerrainSiphonRenderer } from './renderers/TerrainSiphonRenderer';
import { TetherRenderer } from './renderers/TetherRenderer';
import { ChainRenderer } from './renderers/ChainRenderer';
import { ArenaRenderer } from './renderers/ArenaRenderer';
import { GateRenderer } from './renderers/GateRenderer';
import { ShelterRenderer } from './renderers/ShelterRenderer';
import { NightfallRenderer } from './renderers/NightfallRenderer';
import { EdgeVolleysRenderer } from './renderers/EdgeVolleysRenderer';
import { LightPathRenderer } from './renderers/LightPathRenderer';
import { TornShadowRenderer } from './renderers/TornShadowRenderer';
import { TrapRenderer } from './renderers/TrapRenderer';
import { UnitGroundMarkRenderer } from './renderers/UnitGroundMarkRenderer';
import { SelectedTileRenderer } from './renderers/SelectedTileRenderer';
import { getTileSightMask, getUnitDetection, isDetectionVisible } from '../visibility/teamPerception';
import { isRenderLayerVisible } from '../../../../debug/renderVisibilityStore';
import {
	PERF_UI,
	PERF_UI_CANVAS,
	PERF_UI_CANVAS_EFFECTS,
	PERF_UI_CANVAS_FLOOR_TILES,
	PERF_UI_CANVAS_LIGHT_SOURCES,
	PERF_UI_CANVAS_MAP_NETWORK,
	PERF_UI_CANVAS_OVERLAY,
	PERF_UI_CANVAS_PREVIEWS,
	PERF_UI_CANVAS_PROJECTILES,
	PERF_UI_CANVAS_SPECIAL_TILES,
	PERF_UI_CANVAS_TERRAIN,
	PERF_UI_CANVAS_TERRAIN_EFFECTS,
	PERF_UI_CANVAS_UNITS,
	tickPerformanceTracker,
} from '../performance/tickPerformanceTracker';
import { presentPixiApplicationWithTiming } from './pixiPresentWithTiming';

/** Above every renderer layer (the highest, map-network debug, is 200). */
const Z_WORLD_OVERLAY = 1000;

const NO_UNITS: ReadonlySet<string> = new Set();

export class GameRenderer {
	app: Application;
	private gameContainer: Container;
	private initialized: boolean = false;
	/** Deduplicates concurrent `init` (e.g. React Strict Mode). */
	private initInFlight: Promise<void> | null = null;

	/** Sub-renderer instances (instantiated in performCanvasInit). */
	private assetRegistry!: AssetRegistry;
	private unitRenderer!: UnitRenderer;
	private corpseRenderer!: CorpseRenderer;
	private overlayRenderer!: OverlayRenderer;
	private specialTileRenderer!: SpecialTileRenderer;
	private doodadRenderer!: DoodadRenderer;
	private objectiveTileRenderer!: ObjectiveTileRenderer;
	private projectileRenderer!: ProjectileRenderer;
	private effectRenderer!: EffectRenderer;
	private lightSourceRenderer!: LightSourceRenderer;
	private previewRenderer!: PreviewRenderer;
	private terrainEffectRenderer!: TerrainEffectRenderer;
	private tileDarknessRenderer!: TileDarknessRenderer;
	private floorTileRenderer!: FloorTileRenderer;
	private mapNetworkRenderer!: MapNetworkRenderer;
	private fieldObjectRenderer!: FieldObjectRenderer;
	private senseIndicatorRenderer!: SenseIndicatorRenderer;
	private terrainSiphonRenderer!: TerrainSiphonRenderer;
	private tetherRenderer!: TetherRenderer;
	private chainRenderer!: ChainRenderer;
	private arenaRenderer!: ArenaRenderer;
	private gateRenderer!: GateRenderer;
	private trapRenderer!: TrapRenderer;
	private shelterRenderer!: ShelterRenderer;
	private nightfallRenderer!: NightfallRenderer;
	private edgeVolleysRenderer!: EdgeVolleysRenderer;
	private lightPathRenderer!: LightPathRenderer;
	private tornShadowRenderer!: TornShadowRenderer;
	private unitGroundMarkRenderer!: UnitGroundMarkRenderer;
	private selectedTileRenderer!: SelectedTileRenderer;

	/**
	 * Units the targeting preview highlights on the canvas, published for React UI (the battle timeline).
	 * Updated after each preview draw; listeners only hear about real changes. View state only.
	 */
	readonly targetingHighlights: UnitIdSetStore = createUnitIdSetStore();

	/** Display-only offsets of drawn units, by unit id (`setUnitDrawOffset`). */
	private readonly unitDrawOffsets = new Map<string, { x: number; y: number }>();

	/** Tile the player clicked to inspect (terrain details); highlighted above terrain, below units. */
	private selectedTile: { col: number; row: number } | null = null;
	/** Optional debug: draw a yellow outline around this unit. */
	private debugUnitOutlineId: string | null = null;
	/** Planning views draw every unit body, including enemies outside the local team's vision. */
	private showAllUnits = false;
	/** Caller-owned world-space layer above everything else (planning / debug views). */
	private worldOverlay: Container | null = null;

	/** The team ID used to determine friend/foe glow colors. */
	localTeamId: TeamId = 'player';

	/** Terrain renderer (builds and caches the terrain sprite). */
	private readonly terrainRenderer: TerrainRenderer = new TerrainRenderer();
	private terrainSprite: Sprite | null = null;
	private pendingTerrainManager: TerrainManager | null = null;
	/** Mission light config. Defaults: enabled true, global 0. */
	private lightLevelEnabled: boolean = true;

	/** Engine whose eventBus is subscribed to `damage_taken` (must rebind when the engine instance changes). */
	private eventBusSource: GameEngine | null = null;
	private readonly damageTakenBound = (data: DamageTakenEvent) => this.unitRenderer.onDamageTaken(data);
	private readonly unitFadeInBound = (data: UnitFadeInEvent) => this.unitRenderer.onUnitFadeIn(data);
	private readonly terrainStoneDamagedBound = (e: TerrainStoneDamagedEvent) =>
		this.terrainRenderer.invalidateTile(e.col, e.row);
	private readonly daylightPulseBound = () => {
		if (this.eventBusSource) this.overlayRenderer.beginDayLightDiskPulse(this.eventBusSource);
	};

	constructor() {
		this.app = new Application();
		this.gameContainer = new Container();
	}

	/**
	 * Attach a caller-owned world-space layer drawn above every game layer, darkness included (e.g. the
	 * Mission Overview's zone outlines). Pass null to detach. The caller draws into it and destroys it.
	 */
	setWorldOverlay(layer: Container | null): void {
		if (this.worldOverlay && this.worldOverlay !== layer) this.worldOverlay.parent?.removeChild(this.worldOverlay);
		this.worldOverlay = layer;
	}

	/**
	 * Draw every unit, including enemies the local team cannot see. The darkness overlay still follows
	 * real vision. Used by Mission Overview so starting enemies and spawned waves stay on the map.
	 */
	setShowAllUnits(show: boolean): void {
		this.showAllUnits = show;
	}

	/** Rebuild the darkness overlay next frame. Light can change without a game tick (Mission Overview). */
	invalidateDarknessOverlay(): void {
		if (this.initialized) this.overlayRenderer.reset();
	}

	/** Set the debug unit outline target (or null to clear). */
	setDebugUnitOutline(unitId: string | null): void {
		this.debugUnitOutlineId = unitId;
		if (this.initialized) this.unitRenderer.setDebugUnitOutline(unitId);
	}

	/**
	 * Draw a unit away from its simulated position (body and the visuals attached to it), or pass null to
	 * draw it where it is. Display only: the engine never sees it.
	 */
	setUnitDrawOffset(unitId: string, offset: { x: number; y: number } | null): void {
		if (offset) this.unitDrawOffsets.set(unitId, { x: offset.x, y: offset.y });
		else this.unitDrawOffsets.delete(unitId);
	}

	getUnitDrawOffset(unitId: string): { x: number; y: number } | null {
		return this.unitDrawOffsets.get(unitId) ?? null;
	}

	/** Highlight the tile the player selected to inspect (or null to clear). */
	setSelectedTile(tile: { col: number; row: number } | null): void {
		this.selectedTile = tile ? { col: tile.col, row: tile.row } : null;
	}

	/** The highlighted inspected tile (survives the interaction manager rebuild an ITS rewind causes). */
	getSelectedTile(): { col: number; row: number } | null {
		return this.selectedTile;
	}

	/** True after `init` completes successfully (Pixi app is bound to a canvas). */
	isInitialized(): boolean {
		return this.initialized;
	}

	/**
	 * When {@link WAIT_FOR_ALL_ASSETS_TO_LOAD_BEFORE_GAME_START} is true, waits for any in-flight `init`
	 * (including battle asset loading) before the battle canvas starts rendering. No-op when the flag is false.
	 */
	async waitUntilBattleAssetGateForCanvas(): Promise<void> {
		if (!WAIT_FOR_ALL_ASSETS_TO_LOAD_BEFORE_GAME_START) return;
		if (this.initInFlight) await this.initInFlight;
	}

	/**
	 * Detach from an engine before it is destroyed or replaced. Clears hit flashes and darkness overlay cache.
	 * Safe to call with an engine this renderer was never bound to.
	 */
	unbindFromEngine(engine: GameEngine | null | undefined): void {
		if (!engine || this.eventBusSource !== engine) return;
		engine.eventBus.off('damage_taken', this.damageTakenBound);
		engine.eventBus.off('unit_fade_in', this.unitFadeInBound);
		engine.eventBus.off('terrain_stone_damaged', this.terrainStoneDamagedBound);
		engine.eventBus.off('daylight_damage_pulse', this.daylightPulseBound);
		this.eventBusSource = null;
		this.unitRenderer.clearHitFlashes();
		this.overlayRenderer.reset();
	}

	async init(canvas: HTMLCanvasElement, width: number, height: number): Promise<void> {
		if (this.initialized) {
			this.resize(width, height);
			return;
		}
		if (this.initInFlight) {
			await this.initInFlight;
			this.resize(width, height);
			return;
		}
		this.initInFlight = this.performCanvasInit(canvas, width, height).finally(() => {
			this.initInFlight = null;
		});
		try {
			await this.initInFlight;
		} finally {
			this.resize(width, height);
		}
	}

	private async performCanvasInit(canvas: HTMLCanvasElement, width: number, height: number): Promise<void> {
		await this.app.init({
			canvas,
			width,
			height,
			backgroundColor: 0x1a1a2e,
			antialias: true,
			resolution: window.devicePixelRatio || 1,
			autoDensity: true,
		});
		this.app.stage.addChild(this.gameContainer);
		this.gameContainer.sortableChildren = true;

		this.assetRegistry = new AssetRegistry();
		this.overlayRenderer = new OverlayRenderer(this.gameContainer, this.assetRegistry);
		this.unitRenderer = new UnitRenderer(
			this.gameContainer,
			this.assetRegistry,
			this.overlayRenderer,
			this.unitDrawOffsets,
		);
		this.corpseRenderer = new CorpseRenderer(this.gameContainer, this.assetRegistry);
		this.specialTileRenderer = new SpecialTileRenderer(this.gameContainer, this.assetRegistry);
		this.doodadRenderer = new DoodadRenderer(this.gameContainer, this.assetRegistry);
		this.objectiveTileRenderer = new ObjectiveTileRenderer(this.gameContainer, this.assetRegistry);
		this.projectileRenderer = new ProjectileRenderer(this.gameContainer, this.assetRegistry);
		this.effectRenderer = new EffectRenderer(this.gameContainer, this.assetRegistry);
		this.lightSourceRenderer = new LightSourceRenderer(this.gameContainer, this.assetRegistry);
		this.previewRenderer = new PreviewRenderer(this.gameContainer, this.assetRegistry, this.overlayRenderer);
		this.floorTileRenderer = new FloorTileRenderer(this.gameContainer);
		this.terrainEffectRenderer = new TerrainEffectRenderer(this.gameContainer);
		this.tileDarknessRenderer = new TileDarknessRenderer(this.gameContainer);
		this.mapNetworkRenderer = new MapNetworkRenderer(this.gameContainer);
		this.fieldObjectRenderer = new FieldObjectRenderer(this.gameContainer);
		this.senseIndicatorRenderer = new SenseIndicatorRenderer(this.gameContainer);
		this.terrainSiphonRenderer = new TerrainSiphonRenderer(this.gameContainer);
		this.tetherRenderer = new TetherRenderer(this.gameContainer);
		this.chainRenderer = new ChainRenderer(this.gameContainer);
		this.arenaRenderer = new ArenaRenderer(this.gameContainer);
		this.gateRenderer = new GateRenderer(this.gameContainer);
		this.trapRenderer = new TrapRenderer(this.gameContainer);
		this.shelterRenderer = new ShelterRenderer(this.gameContainer);
		this.nightfallRenderer = new NightfallRenderer(this.gameContainer);
		this.edgeVolleysRenderer = new EdgeVolleysRenderer(this.gameContainer);
		this.lightPathRenderer = new LightPathRenderer(this.gameContainer);
		this.tornShadowRenderer = new TornShadowRenderer(this.gameContainer);
		this.unitGroundMarkRenderer = new UnitGroundMarkRenderer(this.gameContainer);
		this.selectedTileRenderer = new SelectedTileRenderer(this.gameContainer);

		const afterLoad = (): void => {
			const tex = this.assetRegistry.getEffectTexture('darkBlob');
			if (tex) this.effectRenderer.setParticleTexture(tex);
		};

		if (WAIT_FOR_ALL_ASSETS_TO_LOAD_BEFORE_GAME_START) {
			await this.assetRegistry.load();
			afterLoad();
		} else {
			void this.assetRegistry.load().then(afterLoad);
		}

		this.initialized = true;
		// Stop the PixiJS auto-ticker so the GPU flush is driven only by our RAF loop.
		// Without this the ticker flushes independently and can present a stale frame
		// when the main thread is busy with simulation.
		this.app.ticker.stop();

		// Build terrain sprite if it was queued before init completed
		if (this.pendingTerrainManager) {
			this.buildTerrainSprite(this.pendingTerrainManager);
			this.pendingTerrainManager = null;
		}
	}

	/**
	 * Set the terrain to render. If the renderer is already initialized,
	 * builds the sprite immediately; otherwise queues it for after init.
	 */
	setTerrain(tm: TerrainManager): void {
		if (this.initialized) {
			this.buildTerrainSprite(tm);
		} else {
			this.pendingTerrainManager = tm;
		}
	}

	/** Set mission light config. Defaults: enabled true, global 0. */
	setMissionLightConfig(lightLevelEnabled: boolean, globalLightLevel: number): void {
		this.lightLevelEnabled = lightLevelEnabled;
		if (this.initialized) this.overlayRenderer.setLightConfig(lightLevelEnabled);
		void globalLightLevel; // engine.state.globalLightLevel is used in the overlay directly
	}

	/** Build the cached terrain sprite and add it at the bottom of the scene. */
	private buildTerrainSprite(tm: TerrainManager): void {
		if (this.terrainSprite) {
			this.gameContainer.removeChild(this.terrainSprite);
		}

		this.terrainSprite = this.terrainRenderer.buildSprite(tm);
		this.terrainSprite.zIndex = 0;
		this.gameContainer.addChildAt(this.terrainSprite, 0);

		this.overlayRenderer.initSprites(this.lightLevelEnabled);
	}

	/** Resize the renderer (e.g. on window resize). */
	resize(width: number, height: number): void {
		if (!this.initialized) return;
		this.app.renderer.resize(width, height);
	}

	/** Main render call: sync all visuals with engine state. */
	render(
		engine: GameEngine,
		camera: Camera,
		targetingState?: {
			selectedAbility: AbilityStatic | null;
			currentTargets: ResolvedTarget[];
			mouseWorld: { x: number; y: number };
			waitingForOrders: { unitId?: string } | null;
			previewOrderUnitId?: string | null;
			ghostPlans?: Record<string, GhostPlanData>;
			/** Mode the selected ability will cast in, for mode-dependent previews. */
			abilityMode?: string;
		} | null,
		realDt?: number,
	): void {
		if (!this.initialized) return;
		if (this.worldOverlay && this.worldOverlay.parent !== this.gameContainer) {
			this.worldOverlay.zIndex = Z_WORLD_OVERLAY;
			this.gameContainer.addChild(this.worldOverlay);
		}

		tickPerformanceTracker.measure([PERF_UI, PERF_UI_CANVAS], () => {
			if (engine !== this.eventBusSource) {
				if (this.eventBusSource) {
					this.eventBusSource.eventBus.off('damage_taken', this.damageTakenBound);
					this.eventBusSource.eventBus.off('unit_fade_in', this.unitFadeInBound);
					this.eventBusSource.eventBus.off('terrain_stone_damaged', this.terrainStoneDamagedBound);
					this.eventBusSource.eventBus.off('daylight_damage_pulse', this.daylightPulseBound);
				}
				this.eventBusSource = engine;
				if (engine) {
					engine.eventBus.on('damage_taken', this.damageTakenBound);
					engine.eventBus.on('unit_fade_in', this.unitFadeInBound);
					engine.eventBus.on('terrain_stone_damaged', this.terrainStoneDamagedBound);
					engine.eventBus.on('daylight_damage_pulse', this.daylightPulseBound);
				}
				this.unitRenderer.clearHitFlashes();
				this.overlayRenderer.reset();
			}

			// Update game container offset and scale (camera + zoom)
			this.gameContainer.scale.set(camera.zoom);
			this.gameContainer.x = -camera.x * camera.zoom + camera.screenCenterX;
			this.gameContainer.y = -camera.y * camera.zoom + camera.screenCenterY;

			tickPerformanceTracker.measure([PERF_UI_CANVAS_TERRAIN], () => {
				if (engine.terrainManager && isRenderLayerVisible('terrain')) {
					this.terrainRenderer.update(engine.terrainManager);
				}
				if (this.terrainSprite) {
					this.terrainSprite.visible = isRenderLayerVisible('terrain');
				}
			});

			tickPerformanceTracker.measure([PERF_UI_CANVAS_OVERLAY], () => {
				const overlayVisible = isRenderLayerVisible('overlay');
				this.overlayRenderer.setLayerVisible(overlayVisible);
				if (overlayVisible) {
					this.overlayRenderer.render(engine, realDt ?? 0, this.localTeamId);
				}
			});

			tickPerformanceTracker.measure([PERF_UI_CANVAS_FLOOR_TILES], () => {
				const floorTilesVisible = isRenderLayerVisible('floorTiles');
				this.floorTileRenderer.setLayerVisible(floorTilesVisible);
				if (floorTilesVisible) {
					this.floorTileRenderer.render(engine);
				}
			});

			tickPerformanceTracker.measure([PERF_UI_CANVAS_TERRAIN_EFFECTS], () => {
				const terrainEffectsVisible = isRenderLayerVisible('terrainEffects');
				this.terrainEffectRenderer.setLayerVisible(terrainEffectsVisible);
				if (terrainEffectsVisible) {
					this.terrainEffectRenderer.render(engine, realDt ?? 0, getTileSightMask(engine, this.localTeamId));
				}
			});

			// Faint dark puffs on tiles with Darkness (Gather Light); shown with the terrain effects layer.
			{
				const terrainEffectsVisible = isRenderLayerVisible('terrainEffects');
				this.tileDarknessRenderer.setLayerVisible(terrainEffectsVisible);
				if (terrainEffectsVisible) {
					// The whole canvas, not just the clear area: tiles under the bottom panel are still drawn.
					const topLeft = camera.screenToWorld(0, 0);
					const bottomRight = camera.screenToWorld(camera.viewportWidth, camera.viewportHeight);
					this.tileDarknessRenderer.render(engine, realDt ?? 0, {
						minX: topLeft.x,
						maxX: bottomRight.x,
						minY: topLeft.y,
						maxY: bottomRight.y,
					});
				}
			}

			tickPerformanceTracker.measure([PERF_UI_CANVAS_UNITS], () => {
				const unitsVisible = isRenderLayerVisible('units');
				this.unitRenderer.setLayerVisible(unitsVisible);
				this.corpseRenderer.setLayerVisible(unitsVisible);
				this.senseIndicatorRenderer.setLayerVisible(unitsVisible);
				this.terrainSiphonRenderer.setLayerVisible(unitsVisible);
				this.tetherRenderer.setLayerVisible(unitsVisible);
				this.chainRenderer.setLayerVisible(unitsVisible);
				this.unitGroundMarkRenderer.setLayerVisible(unitsVisible);
				if (unitsVisible) {
					this.unitRenderer.setShowAllUnits(this.showAllUnits);
					this.unitRenderer.render(engine, this.localTeamId, this.debugUnitOutlineId);
					this.corpseRenderer.render(engine, this.localTeamId, realDt ?? 0, this.showAllUnits);
					// Pulses for units the local team only hears or feels (their bodies are hidden above).
					this.senseIndicatorRenderer.render(engine, this.localTeamId);
					// Rings and droplets for units drawing a resource out of the ground (terrainSiphon).
					this.terrainSiphonRenderer.render(engine, this.localTeamId);
					// Stem tether vines (nodeTree children joined to their parent).
					this.tetherRenderer.render(engine, this.localTeamId);
					// Iron chains (units bound to a stake or to another unit).
					this.chainRenderer.render(engine, this.localTeamId);
					// Burrow hole / trail and fused-body blast circles (state-driven ground marks).
					this.unitGroundMarkRenderer.render(engine, this.localTeamId);
				}
			});

			this.arenaRenderer.render(engine);
			this.gateRenderer.render(engine);
			this.trapRenderer.render(engine);
			this.shelterRenderer.render(engine);
			this.nightfallRenderer.render(engine);
			this.edgeVolleysRenderer.render(engine);
			this.lightPathRenderer.render(engine);
			this.tornShadowRenderer.render(engine);
			this.objectiveTileRenderer.render(engine);
			this.selectedTileRenderer.render(this.selectedTile);

			const doodadsVisible = isRenderLayerVisible('doodads');
			this.doodadRenderer.setLayerVisible(doodadsVisible);
			if (doodadsVisible) this.doodadRenderer.render(engine.doodads);

			tickPerformanceTracker.measure([PERF_UI_CANVAS_SPECIAL_TILES], () => {
				const specialTilesVisible = isRenderLayerVisible('specialTiles');
				this.specialTileRenderer.setLayerVisible(specialTilesVisible);
				if (specialTilesVisible) {
					this.specialTileRenderer.render(engine.specialTiles, getTileSightMask(engine, this.localTeamId), (col, row) =>
						runeRevealingLight(engine, col, row),
					);
				}
			});

			tickPerformanceTracker.measure([PERF_UI_CANVAS_LIGHT_SOURCES], () => {
				const lightSourcesVisible = isRenderLayerVisible('lightSources');
				this.lightSourceRenderer.setLayerVisible(lightSourcesVisible);
				if (lightSourcesVisible) {
					this.lightSourceRenderer.render(engine);
				}
			});

			this.fieldObjectRenderer.render(engine);

			tickPerformanceTracker.measure([PERF_UI_CANVAS_PROJECTILES], () => {
				const projectilesVisible = isRenderLayerVisible('projectiles');
				this.projectileRenderer.setLayerVisible(projectilesVisible);
				if (projectilesVisible) {
					this.projectileRenderer.render(
						engine.projectiles,
						engine.gameTime,
						(id) => engine.getUnit(id),
						(id) => isFrozenByLock(engine, id),
					);
				}
			});

			tickPerformanceTracker.measure([PERF_UI_CANVAS_EFFECTS], () => {
				const effectsVisible = isRenderLayerVisible('effects');
				this.effectRenderer.setLayerVisible(effectsVisible);
				if (effectsVisible) {
					this.effectRenderer.render(
						engine.effects,
						(id) => {
							const u = engine.getUnit(id);
							if (!u || !u.isAlive()) return undefined;
							const offset = this.unitDrawOffsets.get(id);
							return { x: u.x + (offset?.x ?? 0), y: u.y + (offset?.y ?? 0) };
						},
						// `concealedWithOwner` effects (spell circles) hide while their owner is invisible.
						(id) => {
							const u = engine.getUnit(id);
							return !u || isDetectionVisible(getUnitDetection(engine, this.localTeamId, u));
						},
					);
				}
			});

			tickPerformanceTracker.measure([PERF_UI_CANVAS_PREVIEWS], () => {
				const previewsVisible = isRenderLayerVisible('previews');
				this.previewRenderer.setLayerVisible(previewsVisible);
				if (previewsVisible) {
					this.previewRenderer.render(engine, this.localTeamId, targetingState ?? null);
				}
				this.unitRenderer.setRaisedUnitIds(
					previewsVisible ? this.previewRenderer.getRaisedUnitIds() : NO_UNITS,
				);
				this.targetingHighlights.set(
					previewsVisible ? this.previewRenderer.getHighlightedUnitIds() : NO_UNITS,
				);
			});

			tickPerformanceTracker.measure([PERF_UI_CANVAS_MAP_NETWORK], () => {
				const mapNetworkVisible = isRenderLayerVisible('mapNetwork');
				this.mapNetworkRenderer.setLayerVisible(mapNetworkVisible);
				if (mapNetworkVisible) {
					this.mapNetworkRenderer.render(engine);
				}
			});

			// Pixi stage → GPU/canvas flush (not the CPU layer sync above).
			presentPixiApplicationWithTiming(this.app);
		});
	}

	/** Full cleanup. Idempotent: safe to call multiple times. */
	destroy(): void {
		if (!this.initialized) return;
		if (this.eventBusSource) {
			this.eventBusSource.eventBus.off('damage_taken', this.damageTakenBound);
			this.eventBusSource.eventBus.off('unit_fade_in', this.unitFadeInBound);
			this.eventBusSource.eventBus.off('daylight_damage_pulse', this.daylightPulseBound);
			this.eventBusSource = null;
		}
		this.terrainRenderer.destroy();
		this.terrainSprite = null;
		this.assetRegistry.destroy();
		this.unitRenderer.destroy();
		this.corpseRenderer.destroy();
		this.overlayRenderer.destroy();
		this.floorTileRenderer.destroy();
		this.terrainEffectRenderer.destroy();
		this.tileDarknessRenderer.destroy();
		this.mapNetworkRenderer.destroy();
		this.specialTileRenderer.destroy();
		this.doodadRenderer.destroy();
		this.objectiveTileRenderer.destroy();
		this.projectileRenderer.destroy();
		this.effectRenderer.destroy();
		this.lightSourceRenderer.destroy();
		this.previewRenderer.destroy();
		this.targetingHighlights.set(NO_UNITS);
		this.senseIndicatorRenderer.destroy();
		this.terrainSiphonRenderer.destroy();
		this.tetherRenderer.destroy();
		this.chainRenderer.destroy();
		this.arenaRenderer.destroy();
		this.gateRenderer.destroy();
		this.trapRenderer.destroy();
		this.shelterRenderer.destroy();
		this.nightfallRenderer.destroy();
		this.edgeVolleysRenderer.destroy();
		this.lightPathRenderer.destroy();
		this.tornShadowRenderer.destroy();
		this.unitGroundMarkRenderer.destroy();
		this.selectedTileRenderer.destroy();
		this.gameContainer.destroy();
		this.initInFlight = null;
		this.app.destroy();
		this.initialized = false;
	}
}
