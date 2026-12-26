import { Container, Graphics } from 'pixi.js';
import { debugSettingsSnapshot } from '../../../../../debug/debugSettingsStore';
import { isRenderLayerVisible } from '../../../../../debug/renderVisibilityStore';
import type { IAbilityPreviewGraphics } from '../../../abilities/Ability';
import type { WorldRect } from '../../../abilities/strikeShapes';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { cellCentre } from '../../boardPieces/boardView';
import { DarknessLevel } from '../../darknessLevels';
import {
    FLOOR_TRIGGERS_DIRECTOR,
    type FloorTriggerLook,
    type SpentTrigger,
} from '../../directors/floorTriggers/floorTriggersDirector';
import { PACKS_DIRECTOR } from '../../directors/packs/packsDirector';
import { WALL_TRAPS_DIRECTOR, type ArrowSlit } from '../../directors/wallTraps/wallTrapsDirector';
import type { GameEngine } from '../../GameEngine';
import { LitClippingPreviewGraphics } from './LitClippingPreviewGraphics';
import { drawPlate, drawRing, drawSlit, drawSlitGlow, drawSlitLine, drawStirringHole, type SlitShotLook } from './trapDrawing';

/** Slits, plates and rings: on the floor under the doodads (3) and the darkness (4.5, 5), so the mission's light falls on them. */
const Z_TRAP_FLOOR = 2.9;
/** Announced arrows and stirring holes: with the arena's warnings, over the darkness and under units (10). */
const Z_TRAP_WARNINGS = 6.8;

/** A pressed plate comes back up over its last moments. */
const PLATE_RISE_SECONDS = 0.6;
const PLATE_RISE_STEPS = 8;

/** How a floor trigger stands. `sunk` (0-1) is how far a plate is pressed in; `chain` is a ring whose chain is out. */
export interface TrapTriggerLook {
    id: string;
    look: FloorTriggerLook;
    rect: WorldRect;
    spent: null | { chain: boolean; sunk: number };
}

/** The traps as they are right now, read from their directors. Plain data, so it can also be made up (a Storybook entry). */
export interface TrapScene {
    slits: readonly Pick<ArrowSlit, 'col' | 'row' | 'facing'>[];
    triggers: readonly TrapTriggerLook[];
    shots: readonly SlitShotLook[];
    /** Holes with a pack on its way: their middle and how far (0-1) through the warning. */
    holes: readonly { x: number; y: number; progress: number }[];
}

/**
 * Draws the traps of a map from their directors' state, read live, so a restored battle shows the same: the arrow slits
 * of `wallTraps` with the lines of the arrows they have announced, the plates and iron rings of `floorTriggers` and the
 * stirring holes of `packs`. Nothing is drawn in a mission without any of them.
 *
 * Slits, plates and rings are only redrawn when they change. Warnings are drawn every frame and, like every other
 * warning on the floor, only where there is light.
 */
export class TrapRenderer {
    private readonly floor = new Container({ label: 'traps', zIndex: Z_TRAP_FLOOR, eventMode: 'none' });
    private readonly warnings = new Container({ label: 'trap-warnings', zIndex: Z_TRAP_WARNINGS, eventMode: 'none' });
    private readonly slits = new Graphics();
    private slitsKey = '';
    private readonly triggers = new Map<string, { graphics: Graphics; key: string }>();
    private readonly lines = new Graphics();
    private readonly glows = new Graphics();

    constructor(gameContainer: Container) {
        this.floor.addChild(this.slits);
        this.warnings.addChild(this.lines, this.glows);
        gameContainer.addChild(this.floor, this.warnings);
    }

    render(engine: GameEngine): void {
        this.floor.visible = isRenderLayerVisible('doodads');
        this.warnings.visible = isRenderLayerVisible('terrainEffects');
        const dark = debugSettingsSnapshot.darkOverlayEnabled && engine.state.lightLevelEnabled;
        const isLit = (x: number, y: number): boolean => {
            if (!dark) return true;
            const light = engine.getLightAt(Math.floor(x / CELL_SIZE), Math.floor(y / CELL_SIZE));
            return light === null || light > DarknessLevel.FULL_DARKNESS;
        };
        this.renderScene(readTrapScene(engine), performance.now() / 1000, isLit);
    }

    /** Draw this scene and drop anything else. `wallTime` in seconds; `isLit` takes a world point. */
    renderScene(scene: TrapScene, wallTime: number, isLit: (x: number, y: number) => boolean = () => true): void {
        this.drawSlits(scene.slits);
        this.drawTriggers(scene.triggers);
        this.drawWarnings(scene, wallTime, isLit);
    }

    destroy(): void {
        this.triggers.clear();
        for (const container of [this.floor, this.warnings]) container.destroy({ children: true });
    }

    private drawSlits(slits: TrapScene['slits']): void {
        const key = slits.map((s) => `${s.col},${s.row},${s.facing}`).join(';');
        if (key === this.slitsKey) return;
        this.slitsKey = key;
        this.slits.clear();
        for (const { col, row, facing } of slits) drawSlit(this.slits, col, row, facing);
    }

    private drawTriggers(triggers: TrapScene['triggers']): void {
        for (const trigger of triggers) {
            let visual = this.triggers.get(trigger.id);
            if (!visual) {
                visual = { graphics: new Graphics(), key: '' };
                this.floor.addChild(visual.graphics);
                this.triggers.set(trigger.id, visual);
            }
            const { look, rect, spent } = trigger;
            const sunk = spent ? Math.round(spent.sunk * PLATE_RISE_STEPS) / PLATE_RISE_STEPS : 0;
            const state = spent === null ? 'ready' : spent.chain ? 'chain' : `spent${look === 'plate' ? sunk : ''}`;
            const key = `${look}|${state}|${rect.x},${rect.y},${rect.w},${rect.h}`;
            if (key === visual.key) continue;
            visual.key = key;
            visual.graphics.clear();
            if (look === 'plate') drawPlate(visual.graphics, rect, sunk);
            // While its chain is out the ring is not to be seen: the stake and the chain are there.
            else if (!spent?.chain) drawRing(visual.graphics, rect, spent !== null);
        }
        if (this.triggers.size === triggers.length) return;
        for (const [id, visual] of this.triggers) {
            if (triggers.some((t) => t.id === id)) continue;
            visual.graphics.destroy();
            this.triggers.delete(id);
        }
    }

    private drawWarnings({ shots, holes }: TrapScene, wallTime: number, isLit: (x: number, y: number) => boolean): void {
        this.lines.clear();
        this.glows.clear();
        // The line drawing only moves, lines and strokes, which is all the clipping needs.
        const clipped = new LitClippingPreviewGraphics(
            this.lines as unknown as IAbilityPreviewGraphics,
            isLit,
        ) as unknown as Graphics;
        for (const shot of shots) {
            drawSlitLine(clipped, shot);
            // Its light is that of the floor in front of it: the wall cell itself is often unlit.
            const front = { x: shot.x + (Math.cos(shot.angle) * CELL_SIZE) / 2, y: shot.y + (Math.sin(shot.angle) * CELL_SIZE) / 2 };
            if (isLit(front.x, front.y)) drawSlitGlow(this.glows, shot);
        }
        for (const hole of holes) {
            if (isLit(hole.x, hole.y)) drawStirringHole(this.glows, hole, hole.progress, wallTime);
        }
    }
}

// --- Reading the directors -----------------------------------------------------------

/** How far (0-1) through its warning something is. */
function warned(now: number, from: number, to: number): number {
    return to > from ? Math.max(0, Math.min(1, (now - from) / (to - from))) : 1;
}

/** How a spent trigger stands at `now`: sunk until its last moments, then on its way back up. */
export function spentLook({ readyAt }: Pick<SpentTrigger, 'readyAt'>, now: number): NonNullable<TrapTriggerLook['spent']> {
    if (readyAt === null) return { chain: true, sunk: 1 };
    return { chain: false, sunk: Math.max(0, Math.min(1, (readyAt - now) / PLATE_RISE_SECONDS)) };
}

/** Every trap of the battle as it stands now. */
export function readTrapScene(engine: GameEngine): TrapScene {
    const { directorManager } = engine;
    const now = engine.gameTime;
    // Volleys may share a slit: draw it once.
    const slits = new Map<string, TrapScene['slits'][number]>();
    const triggers: TrapTriggerLook[] = [];
    const shots: SlitShotLook[] = [];
    const holes: { x: number; y: number; progress: number }[] = [];
    for (const { id } of directorManager.list()) {
        const walls = directorManager.getState(id, WALL_TRAPS_DIRECTOR);
        for (const volley of walls?.config.volleys ?? []) {
            for (const slit of volley.slits) slits.set(`${slit.col},${slit.row},${slit.facing}`, slit);
        }
        for (const { x, y, angle, length, announcedAt, firesAt } of walls?.shots ?? []) {
            shots.push({ x, y, angle, length, progress: warned(now, announcedAt, firesAt) });
        }
        const floor = directorManager.getState(id, FLOOR_TRIGGERS_DIRECTOR);
        for (const { id: triggerId, look, area } of floor?.config.triggers ?? []) {
            const spent = floor!.spent[triggerId];
            triggers.push({
                id: `${id}/${triggerId}`,
                look,
                rect: { x: area.col * CELL_SIZE, y: area.row * CELL_SIZE, w: area.cols * CELL_SIZE, h: area.rows * CELL_SIZE },
                spent: spent ? spentLook(spent, now) : null,
            });
        }
        for (const pack of directorManager.getState(id, PACKS_DIRECTOR)?.stirring ?? []) {
            const progress = warned(now, pack.since, pack.at);
            for (const hole of pack.holes) holes.push({ ...cellCentre(hole), progress });
        }
    }
    return { slits: [...slits.values()], triggers, shots, holes };
}
