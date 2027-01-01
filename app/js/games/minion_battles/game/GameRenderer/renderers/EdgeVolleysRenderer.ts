import { Container, Graphics } from 'pixi.js';
import { isRenderLayerVisible } from '../../../../../debug/renderVisibilityStore';
import { EDGE_VOLLEYS_DIRECTOR, type EdgeVolleyShot } from '../../directors/edgeVolleys/edgeVolleysDirector';
import type { GameEngine } from '../../GameEngine';

/** With the other warnings on the floor: over the darkness, under units (10). */
const Z_WARNINGS = 6.8;
/** The violet of a light attack out of the dark. */
const LINE_COLOR = 0xb18cff;

/**
 * Draws the lines of the shots an `edgeVolleys` director has announced, brightening until the shot leaves. Reads game
 * state only. Unlike most warnings on the floor they show in the dark too: that is where these shots come from.
 */
export class EdgeVolleysRenderer {
    private readonly container = new Container({ label: 'edge-volleys', zIndex: Z_WARNINGS, eventMode: 'none' });
    private readonly lines = new Graphics();
    private drawn = false;

    constructor(gameContainer: Container) {
        this.container.addChild(this.lines);
        gameContainer.addChild(this.container);
    }

    render(engine: GameEngine): void {
        this.container.visible = isRenderLayerVisible('terrainEffects');
        const { directorManager, gameTime } = engine;
        const shots: EdgeVolleyShot[] = [];
        for (const { id } of directorManager.list()) {
            for (const shot of directorManager.getState(id, EDGE_VOLLEYS_DIRECTOR)?.shots ?? []) {
                if (gameTime >= shot.warnsAt) shots.push(shot);
            }
        }
        if (shots.length === 0 && !this.drawn) return;
        this.lines.clear();
        this.drawn = shots.length > 0;
        for (const shot of shots) this.drawLine(shot, gameTime);
    }

    destroy(): void {
        this.container.destroy({ children: true });
    }

    /** A faint line the whole way, and a brighter one that reaches the end as the shot leaves. */
    private drawLine({ x, y, angle, length, warnsAt, firesAt }: EdgeVolleyShot, now: number): void {
        const k = firesAt > warnsAt ? Math.max(0, Math.min(1, (now - warnsAt) / (firesAt - warnsAt))) : 1;
        const dx = Math.cos(angle) * length;
        const dy = Math.sin(angle) * length;
        this.lines.moveTo(x, y);
        this.lines.lineTo(x + dx, y + dy);
        this.lines.stroke({ color: LINE_COLOR, width: 1, alpha: 0.2 + 0.35 * k });
        this.lines.moveTo(x, y);
        this.lines.lineTo(x + dx * k, y + dy * k);
        this.lines.stroke({ color: LINE_COLOR, width: 2, alpha: 0.3 + 0.6 * k });
        this.lines.circle(x, y, 2 + 3 * k);
        this.lines.fill({ color: LINE_COLOR, alpha: 0.4 + 0.5 * k });
    }
}
