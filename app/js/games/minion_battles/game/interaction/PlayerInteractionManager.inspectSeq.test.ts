/** `tileInspectSeq` tells the UI about every tile click, a repeat on the selected tile included. */
import { afterEach, describe, expect, it, vi } from 'vitest';

// Canvas clicks read the debug toggles off `window`, which the node test environment lacks.
vi.mock('../../debugState', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../../debugState')>()),
    getDebugState: () => ({}),
}));

import { PlayerInteractionManager } from './PlayerInteractionManager';
import { Camera } from '../Camera';
import type { GameRenderer } from '../GameRenderer/GameRenderer';
import type { PlayerInteractionSession } from './InteractionTool';
import type { GameEngine } from '../GameEngine';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { buildTinyBattleEngine, TINY_BATTLE_PLAYER_ID } from '../../testing/harness/buildTinyBattleEngine';

describe('PlayerInteractionManager tileInspectSeq', () => {
    let engine: GameEngine | null = null;
    let manager: PlayerInteractionManager | null = null;

    afterEach(() => {
        manager?.destroy();
        engine?.destroy();
        manager = null;
        engine = null;
    });

    function mount() {
        engine = buildTinyBattleEngine({ gridW: 10, gridH: 8, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
        const camera = new Camera(800, 600, engine.getWorldWidth(), engine.getWorldHeight());
        manager = new PlayerInteractionManager();
        manager.setContext({
            engine,
            camera,
            renderer: { setSelectedTile: () => {} } as unknown as GameRenderer,
            session: { interactiveTargeting: { isActive: false } } as unknown as PlayerInteractionSession,
            playerId: TINY_BATTLE_PLAYER_ID,
        });
        const mounted = manager;
        return {
            manager: mounted,
            click(col: number, row: number) {
                const screen = camera.worldToScreen((col + 0.5) * CELL_SIZE, (row + 0.5) * CELL_SIZE);
                mounted.selectTileAtScreen(screen.x, screen.y);
            },
        };
    }

    it('rises on every inspecting click, also on the tile already selected, and tells subscribers', () => {
        const { manager: m, click } = mount();
        const seen: number[] = [];
        m.subscribe(() => seen.push(m.getUIState().tileInspectSeq));

        click(3, 2);
        click(3, 2);
        click(4, 2);

        expect(seen).toEqual([1, 2, 3]);
        expect(m.getUIState().selectedTile).toEqual({ col: 4, row: 2 });
    });

    it('does not rise when the selection is cleared', () => {
        const { manager: m, click } = mount();
        click(3, 2);
        m.clearSelectedTile();
        expect(m.getUIState()).toMatchObject({ selectedTile: null, tileInspectSeq: 1 });
    });
});
