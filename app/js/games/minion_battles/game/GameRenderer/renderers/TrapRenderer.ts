import { Container } from 'pixi.js';
import type { GameEngine } from '../../GameEngine';

/**
 * Draws the traps of a map from their directors' state, read live, so a restored battle shows the same: the arrow slits
 * of `wallTraps` with the lines of the arrows they have announced, and the plates and iron rings of `floorTriggers`.
 * Nothing is drawn in a mission without either.
 */
export class TrapRenderer {
    private readonly layer = new Container({ label: 'traps', eventMode: 'none' });

    constructor(gameContainer: Container) {
        gameContainer.addChild(this.layer);
    }

    render(_engine: GameEngine): void {
        // Step 8 of docs/plans/prison-missions-2-3.md
    }

    destroy(): void {
        this.layer.destroy({ children: true });
    }
}
