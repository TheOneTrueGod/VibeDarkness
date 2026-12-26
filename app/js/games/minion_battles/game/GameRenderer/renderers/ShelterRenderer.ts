import { Container } from 'pixi.js';
import type { GameEngine } from '../../GameEngine';

/**
 * Draws a `shelterStrike` director from its state, read live, so a restored battle shows the same: the floor that is
 * about to be struck, the shelters that are safe, and the clocks that say when. Nothing is drawn while none is coming.
 */
export class ShelterRenderer {
    private readonly layer = new Container({ label: 'shelters', eventMode: 'none' });

    constructor(gameContainer: Container) {
        gameContainer.addChild(this.layer);
    }

    render(_engine: GameEngine): void {
        // Step 9 of docs/plans/prison-missions-2-3.md
    }

    destroy(): void {
        this.layer.destroy({ children: true });
    }
}
