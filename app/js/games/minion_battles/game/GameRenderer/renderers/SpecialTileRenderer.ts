import { Container, Graphics, Sprite } from 'pixi.js';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { getSpecialTileDef, isSpecialTileHiddenInFog, isSpecialTileShown } from '../../../storylines/specialTileDefs';
import { isTileInSight, type TeamPerception } from '../../visibility/teamPerception';
import type { SpecialTile } from '../../specialTiles/SpecialTile';
import type { AssetRegistry } from '../AssetRegistry';
import { strokeClockwiseArc } from './castStateRingVisual';
import {
    APPLE_LOOK,
    CORRUPTED_CRYSTAL_LOOK,
    CRYSTAL_LOOK,
    DARK_CRYSTAL_LOOK,
    WALL_CRYSTAL_LOOK,
} from '../../specialTiles/specialTileLook';

const Z_SPECIAL_TILES = 6;
/** Defs with `visibleInDarkness`: above the darkness (5) and fog tint (13) overlays. */
const Z_SPECIAL_TILES_ABOVE_DARKNESS = 13.5;

/** Progress ring (proximity activation or a conversion wind-up): track + clockwise fill. */
const ACTIVATION_RING_LABEL = 'activationRing';
const ACTIVATION_RING_RADIUS = 14;
const ACTIVATION_RING_WIDTH = 3;
const ACTIVATION_RING_TRACK_COLOR = 0x3a3226;
const ACTIVATION_RING_FILL_COLOR = 0xffd27a;

/** Wall crystal look (`WALL_CRYSTAL_LOOK`): dormant (unlit, cool grey) vs awake (bright amber with a glow). */
const WALL_CRYSTAL_LABEL = 'wallCrystal';
const WALL_CRYSTAL_GLOW_LABEL = 'wallCrystalGlow';

/** Corrupted crystal look (`CORRUPTED_CRYSTAL_LOOK`): dark violet while corrupted, pale once purified. */
const CORRUPTED_CRYSTAL_LABEL = 'corruptedCrystal';

type ShapePoints = readonly (readonly [number, number])[];

function tracePolygon(g: Graphics, points: ShapePoints): void {
    points.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
    g.closePath();
}

function traceDiamond(g: Graphics, halfSize: number): void {
    tracePolygon(g, [[0, -halfSize], [halfSize, 0], [0, halfSize], [-halfSize, 0]]);
}

export class SpecialTileRenderer {
    private specialTilesContainer: Container = new Container();
    private aboveDarknessContainer: Container = new Container();
    private specialTileVisuals: Map<string, Container> = new Map();

    constructor(
        private readonly gameContainer: Container,
        private readonly assets: AssetRegistry,
    ) {
        this.specialTilesContainer.zIndex = Z_SPECIAL_TILES;
        this.gameContainer.addChild(this.specialTilesContainer);
        this.aboveDarknessContainer.zIndex = Z_SPECIAL_TILES_ABOVE_DARKNESS;
        this.gameContainer.addChild(this.aboveDarknessContainer);
    }

    setLayerVisible(visible: boolean): void {
        this.specialTilesContainer.visible = visible;
        this.aboveDarknessContainer.visible = visible;
    }

    private layerFor(tile: SpecialTile): Container {
        return getSpecialTileDef(tile.defId)?.visibleInDarkness
            ? this.aboveDarknessContainer
            : this.specialTilesContainer;
    }

    /** `sight` is the local team's sight mask (`getTileSightMask`); null = every tile is seen. */
    render(specialTiles: SpecialTile[], sight: TeamPerception | null = null): void {
        for (const tile of specialTiles) {
            if (tile.hp <= 0) continue;
            let visual = this.specialTileVisuals.get(tile.id);
            if (!visual) {
                visual = this.createSpecialTileVisual(tile);
                if (visual) {
                    this.specialTileVisuals.set(tile.id, visual);
                    this.layerFor(tile).addChild(visual);
                }
            }
            if (visual) {
                visual.x = tile.col * CELL_SIZE + CELL_SIZE / 2;
                visual.y = tile.row * CELL_SIZE + CELL_SIZE / 2;
                const def = getSpecialTileDef(tile.defId);
                visual.visible =
                    isSpecialTileShown(def, tile) &&
                    (!isSpecialTileHiddenInFog(def) || isTileInSight(sight, tile.col, tile.row));
                if (tile.defId === 'Campfire' && visual.children.length > 1) {
                    const hpBar = visual.getChildAt(1) as Graphics;
                    if (hpBar) {
                        hpBar.clear();
                        const w = 24;
                        const h = 4;
                        const pct = tile.maxHp > 0 ? tile.hp / tile.maxHp : 0;
                        hpBar.rect(-w / 2, -CELL_SIZE / 2 - 8, w, h);
                        hpBar.fill({ color: 0x333333 });
                        hpBar.rect(-w / 2, -CELL_SIZE / 2 - 8, w * pct, h);
                        hpBar.fill({ color: 0x44aa44 });
                    }
                }
                syncWallCrystalLook(visual, tile);
                syncCorruptedCrystalLook(visual, tile);
                syncActivationRing(visual, tile);
            }
        }

        const activeIds = new Set(specialTiles.filter((t) => t.hp > 0).map((t) => t.id));
        for (const [id, visual] of this.specialTileVisuals) {
            if (!activeIds.has(id)) {
                visual.parent?.removeChild(visual);
                visual.destroy();
                this.specialTileVisuals.delete(id);
            }
        }
    }

    private createSpecialTileVisual(tile: SpecialTile): Container | undefined {
        const def = getSpecialTileDef(tile.defId);
        if (!def) return undefined;
        const container = new Container();
        if (tile.defId === 'Campfire' && this.assets.getCampfireTexture()) {
            const sprite = new Sprite(this.assets.getCampfireTexture()!);
            sprite.anchor.set(0.5, 1);
            sprite.width = 32;
            sprite.height = 32;
            container.addChild(sprite);
            container.addChild(new Graphics()); // hp bar updated each frame
        } else if (tile.defId === 'Crystal') {
            const g = new Graphics();
            g.label = 'crystal';
            traceDiamond(g, CRYSTAL_LOOK.halfSize);
            g.fill({ color: CRYSTAL_LOOK.fill });
            g.stroke({ color: CRYSTAL_LOOK.stroke, width: 1.5 });
            container.addChild(g);
        } else if (tile.defId === 'WallCrystal') {
            const glow = new Graphics();
            glow.label = WALL_CRYSTAL_GLOW_LABEL;
            const look = WALL_CRYSTAL_LOOK;
            glow.circle(0, 0, look.glowRadius);
            glow.fill({ color: look.glowColor, alpha: look.glowAlpha });
            container.addChild(glow);
            const g = new Graphics();
            g.label = WALL_CRYSTAL_LABEL;
            // Two-tone shard: outer body, pale inner facet.
            tracePolygon(g, look.body);
            g.fill({ color: look.fill });
            g.stroke({ color: look.stroke, width: 1.5 });
            tracePolygon(g, look.facet);
            g.fill({ color: look.facetFill, alpha: look.facetAlpha });
            container.addChild(g);
        } else if (tile.defId === 'CorruptedCrystal') {
            // Drawn pale and tinted dark while corrupted, so purifying only clears the tint.
            const g = new Graphics();
            g.label = CORRUPTED_CRYSTAL_LABEL;
            const look = CORRUPTED_CRYSTAL_LOOK;
            tracePolygon(g, look.body);
            g.fill({ color: look.fill });
            g.stroke({ color: look.stroke, width: 1.5 });
            tracePolygon(g, look.facet);
            g.fill({ color: look.facetFill, alpha: look.facetAlpha });
            container.addChild(g);
        } else if (tile.defId === 'Apple') {
            const l = APPLE_LOOK;
            const g = new Graphics();
            g.label = 'apple';
            const [[sx1, sy1], [sx2, sy2]] = l.stem;
            g.moveTo(sx1, sy1);
            g.lineTo(sx2, sy2);
            g.stroke({ color: l.stemColor, width: 2, cap: 'round' });
            tracePolygon(g, l.leaf);
            g.fill({ color: l.leafFill });
            g.circle(l.body.cx, l.body.cy, l.body.r);
            g.fill({ color: l.fill });
            g.stroke({ color: l.stroke, width: 1.5 });
            g.circle(l.highlight.cx, l.highlight.cy, l.highlight.r);
            g.fill({ color: l.highlightFill, alpha: l.highlightAlpha });
            container.addChild(g);
        } else if (tile.defId === 'DarkCrystal') {
            const g = new Graphics();
            g.label = 'darkCrystal';
            traceDiamond(g, DARK_CRYSTAL_LOOK.halfSize);
            g.fill({ color: DARK_CRYSTAL_LOOK.fill });
            g.stroke({ color: DARK_CRYSTAL_LOOK.stroke, width: 1.5 });
            container.addChild(g);
        } else {
            return undefined;
        }
        return container;
    }

    destroy(): void {
        for (const visual of this.specialTileVisuals.values()) visual.destroy();
        this.specialTileVisuals.clear();
        this.specialTilesContainer.destroy();
        this.aboveDarknessContainer.destroy();
    }
}

/** Dormant wall crystals are dim and unlit; awake ones are bright with a glow. */
function syncWallCrystalLook(visual: Container, tile: SpecialTile): void {
    const crystal = visual.children.find((c) => c.label === WALL_CRYSTAL_LABEL) as Graphics | undefined;
    if (!crystal) return;
    const dormant = tile.dormant === true;
    crystal.alpha = dormant ? WALL_CRYSTAL_LOOK.dormantAlpha : 1;
    crystal.tint = dormant ? WALL_CRYSTAL_LOOK.dormantTint : 0xffffff;
    const glow = visual.children.find((c) => c.label === WALL_CRYSTAL_GLOW_LABEL);
    if (glow) glow.visible = !dormant;
}

/** Corrupted crystals are dark violet until purified, then pale. */
function syncCorruptedCrystalLook(visual: Container, tile: SpecialTile): void {
    const crystal = visual.children.find((c) => c.label === CORRUPTED_CRYSTAL_LABEL) as Graphics | undefined;
    if (!crystal) return;
    crystal.tint = tile.dormant === true ? CORRUPTED_CRYSTAL_LOOK.corruptTint : 0xffffff;
}

/**
 * Circular progress ring around a tile while `activationProgress` fills (proximity activation, or a
 * `convertSpecialTile` wind-up). Fill colour from the def's `progressRingColor`.
 */
function syncActivationRing(visual: Container, tile: SpecialTile): void {
    let ring = visual.children.find((c) => c.label === ACTIVATION_RING_LABEL) as Graphics | undefined;
    const progress = tile.activationProgress ?? 0;
    if (progress <= 0) {
        if (ring) ring.visible = false;
        return;
    }
    if (!ring) {
        ring = new Graphics();
        ring.label = ACTIVATION_RING_LABEL;
        ring.eventMode = 'none';
        visual.addChild(ring);
    }
    ring.visible = true;
    ring.clear();
    ring.circle(0, 0, ACTIVATION_RING_RADIUS);
    ring.stroke({ color: ACTIVATION_RING_TRACK_COLOR, width: ACTIVATION_RING_WIDTH, alpha: 0.7 });
    strokeClockwiseArc(ring, ACTIVATION_RING_RADIUS, progress, {
        color: getSpecialTileDef(tile.defId)?.progressRingColor ?? ACTIVATION_RING_FILL_COLOR,
        width: ACTIVATION_RING_WIDTH,
    });
}
