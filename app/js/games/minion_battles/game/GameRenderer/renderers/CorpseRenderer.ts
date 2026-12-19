/**
 * Corpses on the ground (`game/units/corpses.ts`), under every living unit. A corpse the engine dropped (over the
 * limit) fades out here on wall time, so it also goes during a pause plane; one that was revived is gone at once.
 * Other teams' corpses only show on tiles the local team can see. A corpse being revived by a nearby player has its
 * bar as a ring round it, drawn over the units so a helper standing close does not cover it.
 */
import { Graphics, type Container } from 'pixi.js';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import type { GameEngine } from '../../GameEngine';
import { areAllies, type TeamId } from '../../teams';
import type { IUnitRenderContext } from '../../units/unit_defs/unitDef';
import { getTileSightMask, isTileInSight } from '../../visibility/teamPerception';
import type { AssetRegistry } from '../AssetRegistry';
import { createCorpseVisual, drawReviveRing, syncCorpseVisual } from './corpseVisual';
import { Z_UNITS_RAISED } from './unitDrawLayers';

/** Below living units (10) and effects drawn under them (9.5), above ground marks. */
const Z_CORPSES = 9.4;
const Z_REVIVE_RING = Z_UNITS_RAISED + 0.05;
export const CORPSE_FADE_SECONDS = 1.2;

interface CorpseVisual {
    container: Container;
    ring: Graphics;
    /** Progress the ring was last drawn at. */
    drawnProgress: number;
    /** Null while the corpse lies there; seconds left once it is fading out. */
    fadeLeft: number | null;
}

function destroyVisual({ container, ring }: CorpseVisual): void {
    container.destroy({ children: true });
    ring.destroy();
}

export class CorpseRenderer {
    private visuals = new Map<string, CorpseVisual>();
    private engine: GameEngine | null = null;

    constructor(
        private readonly gameContainer: Container,
        private readonly assets: AssetRegistry,
    ) {}

    setLayerVisible(visible: boolean): void {
        if (visible) return;
        for (const { container, ring } of this.visuals.values()) container.visible = ring.visible = false;
    }

    render(engine: GameEngine, localTeamId: TeamId, realDt: number, showAll: boolean): void {
        if (engine !== this.engine) {
            this.clear();
            this.engine = engine;
        }
        const context: IUnitRenderContext = {
            localTeamId,
            getCharacterTexture: (id) => this.assets.getCharacterTexture(id),
            getPlayerPortraitTexture: (id) => this.assets.getPlayerPortraitTexture(id),
        };
        const lying = new Set<string>();
        const records = engine.getCorpses();
        const sight = records.length > 0 && !showAll ? getTileSightMask(engine, localTeamId) : null;
        for (const { unit, reviveProgress } of records) {
            lying.add(unit.id);
            let visual = this.visuals.get(unit.id);
            if (!visual) {
                visual = { container: createCorpseVisual(unit, context), ring: new Graphics(), drawnProgress: 0, fadeLeft: null };
                visual.container.zIndex = Z_CORPSES;
                visual.ring.label = 'reviveRing';
                visual.ring.zIndex = Z_REVIVE_RING;
                this.visuals.set(unit.id, visual);
                this.gameContainer.addChild(visual.container, visual.ring);
            }
            syncCorpseVisual(visual.container, unit, context);
            visual.fadeLeft = null;
            visual.container.position.set(unit.x, unit.y);
            visual.container.alpha = 1;
            visual.container.visible =
                areAllies(localTeamId, unit.teamId) ||
                isTileInSight(sight, Math.floor(unit.x / CELL_SIZE), Math.floor(unit.y / CELL_SIZE));
            visual.ring.position.set(unit.x, unit.y);
            visual.ring.visible = visual.container.visible && reviveProgress > 0;
            if (visual.drawnProgress !== reviveProgress) {
                drawReviveRing(visual.ring, unit.radius, reviveProgress);
                visual.drawnProgress = reviveProgress;
            }
        }
        for (const [id, visual] of this.visuals) {
            if (lying.has(id)) continue;
            visual.ring.visible = false;
            visual.fadeLeft = (visual.fadeLeft ?? CORPSE_FADE_SECONDS) - realDt;
            if (visual.fadeLeft <= 0 || engine.getUnit(id)?.isAlive()) {
                destroyVisual(visual);
                this.visuals.delete(id);
                continue;
            }
            visual.container.alpha = visual.fadeLeft / CORPSE_FADE_SECONDS;
        }
    }

    private clear(): void {
        for (const visual of this.visuals.values()) destroyVisual(visual);
        this.visuals.clear();
    }

    destroy(): void {
        this.clear();
        this.engine = null;
    }
}
