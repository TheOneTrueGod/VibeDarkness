import { Graphics } from 'pixi.js';
import type { Container } from 'pixi.js';
import type { GameEngine } from '../../GameEngine';
import type { TeamId } from '../../teams';
import { getUnitDetection, isDetectionVisible } from '../../visibility/teamPerception';
import { listLiveTethers, tetherVinePoints, tetherSwayPhase, type TetherSegment } from '../../tethers/tether';
import type { Unit } from '../../units/Unit';
import { getUnitRenderOptions } from '../../units/unitRenderOptions';
import { peekPlantAim } from './unitRenderOptionsVisual';

/** Just under units (10) so a vine passes beneath the bodies it joins. */
const Z_TETHER = 9;
/** Vine colours and widths (px); the fly-trap's stalk (`plantFormVisual.ts`, `STALK_*`) is drawn to match. */
const VINE_DARK = 0x1f4d2b;
const VINE_LIGHT = 0x4f9a57;
const VINE_WIDTH = 7;
const VINE_CORE_WIDTH = 3;
const LEAF_SIZE = 4;
/** Art units across a plant node's radius (`plantFormVisual.ts`), for converting `stemJoin` to px. */
const NODE_ART_RADIUS = 22;

/**
 * Where a child's vine ends and how it comes in: for a plant form with a stalk (`PlantFormDef.stemJoin`) and a drawn
 * aim, the stalk tip behind the head and the stalk's outward direction; else null (the vine ends at the centre).
 */
export function stalkVineEnd(
    seg: Pick<TetherSegment, 'ax' | 'ay'>,
    child: { x: number; y: number; radius: number },
    stemJoin: number | undefined,
    aim: number | null,
): { x: number; y: number; end: { dirX: number; dirY: number; leadPx: number } } | null {
    if (stemJoin === undefined || aim === null) return null;
    const join = (stemJoin * child.radius) / NODE_ART_RADIUS;
    const dirX = -Math.cos(aim);
    const dirY = -Math.sin(aim);
    const x = child.x + dirX * join;
    const y = child.y + dirY * join;
    const len = Math.hypot(x - seg.ax, y - seg.ay);
    return { x, y, end: { dirX, dirY, leadPx: Math.min(len * 0.4, 3 * child.radius) } };
}

function vinePointsFor(seg: TetherSegment, child: Unit, timeSec: number): { x: number; y: number }[] {
    const stalk = stalkVineEnd(seg, child, getUnitRenderOptions(child.characterId)?.plantForm?.stemJoin, peekPlantAim(child));
    if (!stalk) return tetherVinePoints(seg, timeSec);
    return tetherVinePoints({ ...seg, bx: stalk.x, by: stalk.y }, timeSec, undefined, stalk.end);
}

/**
 * Draws Stem tethers (`game/tethers/tether.ts`) as a segmented vine with a travelling wave, from the parent end (or a
 * grounded node's anchor) to the child end. Runs on wall time so the sway keeps going while the game is paused, and
 * hides a vine when the local team cannot see either end unit (a grounded vine: when it cannot see the child). A
 * child with a stalked plant form (the fly-trap) has its vine end at the stalk tip, curving in along the stalk.
 */
export class TetherRenderer {
    private readonly graphics: Graphics = new Graphics();

    constructor(private readonly gameContainer: Container) {
        this.graphics.zIndex = Z_TETHER;
        this.graphics.label = 'tethers';
        this.graphics.eventMode = 'none';
        this.gameContainer.addChild(this.graphics);
    }

    setLayerVisible(visible: boolean): void {
        if (!visible) this.graphics.visible = false;
    }

    render(engine: GameEngine, localTeamId: TeamId): void {
        const g = this.graphics;
        g.clear();
        g.visible = true;
        const timeSec = performance.now() / 1000;

        for (const seg of listLiveTethers(engine)) {
            const child = engine.getUnit(seg.childId);
            if (!child) continue;
            // A grounded Stem (`parentId` null) has no parent unit: only the child decides whether it shows.
            const parent = seg.parentId !== null ? engine.getUnit(seg.parentId) : null;
            if (parent === undefined) continue;
            const childSeen = isDetectionVisible(getUnitDetection(engine, localTeamId, child));
            const parentSeen = parent !== null && isDetectionVisible(getUnitDetection(engine, localTeamId, parent));
            if (!childSeen && !parentSeen) continue;
            const points = vinePointsFor(seg, child, timeSec);

            g.moveTo(points[0].x, points[0].y);
            for (let i = 1; i < points.length; i++) g.lineTo(points[i].x, points[i].y);
            g.stroke({ color: VINE_DARK, width: VINE_WIDTH, alpha: 0.95, cap: 'round', join: 'round' });

            g.moveTo(points[0].x, points[0].y);
            for (let i = 1; i < points.length; i++) g.lineTo(points[i].x, points[i].y);
            g.stroke({ color: VINE_LIGHT, width: VINE_CORE_WIDTH, alpha: 0.9, cap: 'round', join: 'round' });

            // Segment joints: a small leaf on alternating sides, so the vine reads as jointed.
            const phase = tetherSwayPhase(seg.childId);
            for (let i = 1; i < points.length - 1; i++) {
                const prev = points[i - 1];
                const next = points[i + 1];
                const tx = next.x - prev.x;
                const ty = next.y - prev.y;
                const len = Math.hypot(tx, ty) || 1;
                const side = (i % 2 === 0 ? 1 : -1) * (1 + Math.sin(timeSec * 2 + phase + i) * 0.25);
                const lx = points[i].x + (-ty / len) * LEAF_SIZE * side;
                const ly = points[i].y + (tx / len) * LEAF_SIZE * side;
                g.circle(lx, ly, LEAF_SIZE * 0.6);
                g.fill({ color: VINE_LIGHT, alpha: 0.85 });
            }
        }
    }

    destroy(): void {
        this.graphics.destroy();
    }
}
