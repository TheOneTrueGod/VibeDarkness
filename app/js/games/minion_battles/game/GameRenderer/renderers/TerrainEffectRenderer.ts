import { Assets, Container, Graphics, Sprite, Texture } from 'pixi.js';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { rasterizeArea, type TerrainEffectRecord } from '../../TerrainLayerManager';
import type { GameEngine } from '../../GameEngine';
import {
    TERRAIN_EFFECT_VISUAL_DEFS,
    type TerrainEffectOutlineStyle,
    type TerrainEffectVisualDef,
} from '../terrainEffectDefs';
import { computeRegionOutlineLoops, type TileCell } from '../regionOutline';
import { isTileInSight, type TeamPerception } from '../../visibility/teamPerception';
import { getThornWearStage } from '../../terrainEffects/terrainEffectDefs';

const Z_TERRAIN_EFFECTS = 10.5;

interface EffectVisual {
    recordId: string;
    effectType: string;
    container: Container;
    /** Each sprite with its full-size (scale 1) sprite scale, so fades can scale per cell in place. */
    sprites: Array<{ sprite: Sprite; baseScaleX: number; baseScaleY: number; col: number; row: number }>;
    /** Current visual scale / alpha multipliers (1 = as defined). */
    scale: number;
    alpha: number;
}

interface ExitingVisual {
    visual: EffectVisual;
    exit: NonNullable<TerrainEffectVisualDef['exit']>;
    elapsedSec: number;
    fromScale: number;
    fromAlpha: number;
}

const outlineStyleKey = (s: TerrainEffectOutlineStyle): string => `${s.color}/${s.alpha}/${s.width ?? 1.5}`;

const lerp =(a: number, b: number, t: number): number => a + (b - a) * t;

export class TerrainEffectRenderer {
    private terrainEffectsContainer: Container = new Container();
    private effectVisuals: Map<string, EffectVisual> = new Map();
    private exitingVisuals: ExitingVisual[] = [];
    /** Per effect type: the untouched texture, then one per worn look (`wornSvgStrings`). */
    private textureCache: Map<string, Texture[]> = new Map();
    private pendingLoads: Map<string, Promise<Texture[]>> = new Map();

    /** Perimeter outlines (`TerrainEffectVisualDef.outline`), drawn under the effect sprites. */
    private outlineGraphics: Graphics = new Graphics();
    private outlineSignature = '';
    /** Hash of which outlined tiles were in sight when the outlines were last drawn. */
    private outlineSightHash = 0;
    /** Rasterized cells per outlined record (id@revision), so the per-frame sight hash allocates nothing. */
    private outlineCells: Map<string, TileCell[]> = new Map();

    constructor(private readonly gameContainer: Container) {
        this.terrainEffectsContainer.zIndex = Z_TERRAIN_EFFECTS;
        this.terrainEffectsContainer.addChild(this.outlineGraphics);
        this.gameContainer.addChild(this.terrainEffectsContainer);
    }

    setLayerVisible(visible: boolean): void {
        this.terrainEffectsContainer.visible = visible;
    }

    /** `realDt` is wall-clock seconds since the last frame; it drives exit animations even while paused. */
    render(engine: GameEngine, realDt = 0, sight: TeamPerception | null = null): void {
        const activeEffects = engine.terrainLayers.allEffects;
        const activeIds = new Set<string>();

        for (const [id, record] of activeEffects) {
            const def = TERRAIN_EFFECT_VISUAL_DEFS[record.effectType];
            if (!def) continue;
            // Key by revision (carved records) and wear stage (worn thorns), so stale sprites are rebuilt.
            const wornCount = def.wornSvgStrings?.length ?? 0;
            const stage = wornCount > 0 ? getThornWearStage(record, wornCount) : 0;
            const visualKey = `${id}@${record.revision ?? 0}#${stage}`;
            activeIds.add(visualKey);

            const existing = this.effectVisuals.get(visualKey);
            if (existing) {
                this.applyLifetimeFade(existing, record, def, engine.gameTime);
                continue;
            }

            const texture = this.textureCache.get(record.effectType)?.[stage];
            if (texture) {
                const visual = this.createEffectVisual(id, record, def, texture);
                if (visual) {
                    this.effectVisuals.set(visualKey, visual);
                    this.applyLifetimeFade(visual, record, def, engine.gameTime);
                }
            } else if (!this.pendingLoads.has(record.effectType)) {
                // Every stage loads together, so a worn swap never waits on a texture.
                const svgs = [def.svgString, ...(def.wornSvgStrings ?? [])];
                const load = Promise.all(
                    svgs.map((svg) => Assets.load('data:image/svg+xml;base64,' + btoa(svg)) as Promise<Texture>),
                ).then((textures) => {
                    this.textureCache.set(record.effectType, textures);
                    this.pendingLoads.delete(record.effectType);
                    return textures;
                });
                this.pendingLoads.set(record.effectType, load);
            }
        }

        for (const [key, visual] of this.effectVisuals) {
            if (activeIds.has(key)) continue;
            this.effectVisuals.delete(key);
            const exit = TERRAIN_EFFECT_VISUAL_DEFS[visual.effectType]?.exit;
            // A revision or wear bump (record still alive) is a rebuild, not a removal: swap instantly.
            if (exit && !activeEffects.has(visual.recordId)) {
                this.exitingVisuals.push({ visual, exit, elapsedSec: 0, fromScale: visual.scale, fromAlpha: visual.alpha });
            } else {
                this.destroyVisual(visual);
            }
        }

        this.advanceExits(realDt);
        this.applyFogVisibility(sight);
        this.updateOutlines(activeEffects, sight);
    }

    /**
     * Hide each cell of an effect whose tile the local team cannot see (`sight` null = all seen). Defs
     * opt out with `visibleInFog`. Indexed lookups only; exiting visuals keep their last state.
     */
    private applyFogVisibility(sight: TeamPerception | null): void {
        for (const visual of this.effectVisuals.values()) {
            const hides = sight !== null && !TERRAIN_EFFECT_VISUAL_DEFS[visual.effectType]?.visibleInFog;
            for (const entry of visual.sprites) {
                entry.sprite.visible = !hides || isTileInSight(sight, entry.col, entry.row);
            }
        }
    }

    /**
     * Perimeter outlines for defs with `outline`. Records sharing a style merge into one region; the
     * graphics are rebuilt only when the set of outlined records (id + revision) changes.
     */
    private updateOutlines(activeEffects: ReadonlyMap<string, TerrainEffectRecord>, sight: TeamPerception | null): void {
        const parts: string[] = [];
        const liveKeys = new Set<string>();
        let sightHash = 0;
        for (const [id, record] of activeEffects) {
            const def = TERRAIN_EFFECT_VISUAL_DEFS[record.effectType];
            const style = def?.outline;
            if (!style) continue;
            const key = `${id}@${record.revision ?? 0}`;
            parts.push(`${key}:${outlineStyleKey(style)}`);
            if (sight === null || def.visibleInFog) continue;
            liveKeys.add(key);
            let cells = this.outlineCells.get(key);
            if (!cells) {
                cells = rasterizeArea(record.area);
                this.outlineCells.set(key, cells);
            }
            for (const cell of cells) {
                sightHash = (Math.imul(sightHash, 31) + (isTileInSight(sight, cell.col, cell.row) ? 1 : 2)) | 0;
            }
        }
        for (const key of this.outlineCells.keys()) if (!liveKeys.has(key)) this.outlineCells.delete(key);
        const signature = parts.join('|');
        if (signature === this.outlineSignature && sightHash === this.outlineSightHash) return;
        this.outlineSignature = signature;
        this.outlineSightHash = sightHash;

        const regions = new Map<string, { style: TerrainEffectOutlineStyle; tiles: Map<string, TileCell> }>();
        for (const record of activeEffects.values()) {
            const style = TERRAIN_EFFECT_VISUAL_DEFS[record.effectType]?.outline;
            if (!style) continue;
            const key = outlineStyleKey(style);
            let region = regions.get(key);
            if (!region) {
                region = { style, tiles: new Map() };
                regions.set(key, region);
            }
            const hides = sight !== null && !TERRAIN_EFFECT_VISUAL_DEFS[record.effectType]?.visibleInFog;
            for (const cell of rasterizeArea(record.area)) {
                if (hides && !isTileInSight(sight, cell.col, cell.row)) continue;
                region.tiles.set(`${cell.col},${cell.row}`, cell);
            }
        }

        const g = this.outlineGraphics;
        g.clear();
        for (const { style, tiles } of regions.values()) {
            for (const loop of computeRegionOutlineLoops(tiles.values())) {
                if (loop.length < 3) continue;
                g.moveTo(loop[0].x * CELL_SIZE, loop[0].y * CELL_SIZE);
                for (let i = 1; i < loop.length; i++) g.lineTo(loop[i].x * CELL_SIZE, loop[i].y * CELL_SIZE);
                g.closePath();
            }
            g.stroke({ color: style.color, alpha: style.alpha, width: style.width ?? 1.5, join: 'round' });
        }
    }

    /** Scale / fade a timed effect toward its def's `lifetimeFade` targets as it nears expiry. */
    private applyLifetimeFade(
        visual: EffectVisual,
        record: TerrainEffectRecord,
        def: TerrainEffectVisualDef,
        gameTime: number,
    ): void {
        const fade = def.lifetimeFade;
        if (!fade || record.expiresAtGameTime === undefined) return;
        const lifetime = record.expiresAtGameTime - record.placedAtGameTime;
        const t = lifetime > 0 ? Math.min(1, Math.max(0, (gameTime - record.placedAtGameTime) / lifetime)) : 1;
        this.setVisualTransform(visual, lerp(1, fade.endScale, t), lerp(1, fade.endAlpha, t));
    }

    private advanceExits(realDt: number): void {
        if (this.exitingVisuals.length === 0) return;
        const stillExiting: ExitingVisual[] = [];
        for (const exiting of this.exitingVisuals) {
            exiting.elapsedSec += realDt;
            const { exit } = exiting;
            const t = exit.durationSec > 0 ? Math.min(1, exiting.elapsedSec / exit.durationSec) : 1;
            if (t >= 1) {
                this.destroyVisual(exiting.visual);
                continue;
            }
            const eased = 1 - (1 - t) * (1 - t); // ease-out: snappy start, soft finish
            this.setVisualTransform(
                exiting.visual,
                lerp(exiting.fromScale, exit.endScale, eased),
                lerp(exiting.fromAlpha, exit.endAlpha, eased),
            );
            stillExiting.push(exiting);
        }
        this.exitingVisuals = stillExiting;
    }

    private setVisualTransform(visual: EffectVisual, scale: number, alpha: number): void {
        if (visual.scale !== scale) {
            visual.scale = scale;
            for (const { sprite, baseScaleX, baseScaleY } of visual.sprites) {
                sprite.scale.set(baseScaleX * scale, baseScaleY * scale);
            }
        }
        visual.alpha = alpha;
        visual.container.alpha = alpha;
    }

    private createEffectVisual(
        recordId: string,
        record: TerrainEffectRecord,
        def: TerrainEffectVisualDef,
        texture: Texture,
    ): EffectVisual | null {
        const cells = rasterizeArea(record.area);
        if (cells.length === 0) return null;

        const container = new Container();
        const fullCell = def.footprint === 'fullCell';
        const yOffset = fullCell ? CELL_SIZE * 0.5 : def.layer === 'ground' ? CELL_SIZE * 0.75 : CELL_SIZE * 0.25;
        const sprites: EffectVisual['sprites'] = [];

        for (const { col, row } of cells) {
            const sprite = new Sprite(texture);
            sprite.anchor.set(0.5, 0.5);
            sprite.width = CELL_SIZE;
            sprite.height = fullCell ? CELL_SIZE : CELL_SIZE / 2;
            sprite.x = col * CELL_SIZE + CELL_SIZE / 2;
            sprite.y = row * CELL_SIZE + yOffset;
            container.addChild(sprite);
            sprites.push({ sprite, baseScaleX: sprite.scale.x, baseScaleY: sprite.scale.y, col, row });
        }

        this.terrainEffectsContainer.addChild(container);
        return { recordId, effectType: record.effectType, container, sprites, scale: 1, alpha: 1 };
    }

    private destroyVisual(visual: EffectVisual): void {
        this.terrainEffectsContainer.removeChild(visual.container);
        visual.container.destroy();
    }

    destroy(): void {
        for (const visual of this.effectVisuals.values()) visual.container.destroy();
        for (const { visual } of this.exitingVisuals) visual.container.destroy();
        this.effectVisuals.clear();
        this.exitingVisuals = [];
        this.terrainEffectsContainer.destroy();
    }
}
