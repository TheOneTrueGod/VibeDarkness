import { describe, it, expect, vi } from 'vitest';
import { AdminTargetPickTool, type AdminTargetPickRequest } from './AdminTargetPickTool';
import type { IPlayerInteractionManager, PlayerInteractionContext } from '../InteractionTool';

interface FakeUnit {
    id: string;
    x: number;
    y: number;
    radius: number;
    alive: boolean;
    isAlive(): boolean;
}

function unit(id: string, x: number, y: number, alive = true): FakeUnit {
    return { id, x, y, radius: 20, alive, isAlive: () => alive };
}

function setup(units: FakeUnit[]) {
    const setDebugUnitOutline = vi.fn();
    const ctx = {
        // Screen coordinates equal world coordinates.
        camera: { screenToWorld: (x: number, y: number) => ({ x, y }) },
        engine: { units },
        renderer: { setDebugUnitOutline },
    } as unknown as PlayerInteractionContext;
    const clearAdminTargetPick = vi.fn();
    const manager = { clearAdminTargetPick } as unknown as IPlayerInteractionManager;
    return { ctx, manager, clearAdminTargetPick, setDebugUnitOutline };
}

describe('AdminTargetPickTool', () => {
    it('point mode returns the world point and clears', () => {
        const { ctx, manager, clearAdminTargetPick } = setup([]);
        const onPicked = vi.fn();
        const tool = new AdminTargetPickTool({ mode: 'point', label: 'x', onPicked });
        expect(tool.onCanvasClick(120, 340, ctx, manager)).toBe(true);
        expect(onPicked).toHaveBeenCalledWith({ x: 120, y: 340 });
        expect(clearAdminTargetPick).toHaveBeenCalledTimes(1);
    });

    it('unit mode returns the unit under the cursor and ignores filtered or dead units', () => {
        const units = [unit('dead', 100, 100, false), unit('filtered', 100, 100), unit('ok', 105, 100)];
        const { ctx, manager, clearAdminTargetPick } = setup(units);
        const onPicked = vi.fn();
        const req: AdminTargetPickRequest = {
            mode: 'unit',
            label: 'x',
            filter: (u) => u.id !== 'filtered',
            onPicked,
        };
        new AdminTargetPickTool(req).onCanvasClick(100, 100, ctx, manager);
        expect(onPicked).toHaveBeenCalledWith({ unitId: 'ok' });
        expect(clearAdminTargetPick).toHaveBeenCalledTimes(1);
    });

    it('unit mode with no unit under the click keeps the pick active', () => {
        const { ctx, manager, clearAdminTargetPick } = setup([unit('a', 500, 500)]);
        const onPicked = vi.fn();
        const tool = new AdminTargetPickTool({ mode: 'unit', label: 'x', onPicked });
        expect(tool.onCanvasClick(0, 0, ctx, manager)).toBe(true);
        expect(onPicked).not.toHaveBeenCalled();
        expect(clearAdminTargetPick).not.toHaveBeenCalled();
    });

    it('right click cancels: calls onCancel and clears', () => {
        const { ctx, manager, clearAdminTargetPick } = setup([]);
        const onCancel = vi.fn();
        const onPicked = vi.fn();
        const tool = new AdminTargetPickTool({ mode: 'point', label: 'x', onPicked, onCancel });
        expect(tool.onCanvasRightClick(0, 0, false, false, ctx, manager)).toBe(true);
        expect(onCancel).toHaveBeenCalledTimes(1);
        expect(clearAdminTargetPick).toHaveBeenCalledTimes(1);
        expect(onPicked).not.toHaveBeenCalled();
    });

    it('unit mode hover outlines the candidate and deactivation clears the outline', () => {
        const { ctx, manager, setDebugUnitOutline } = setup([unit('a', 10, 10)]);
        const tool = new AdminTargetPickTool({ mode: 'unit', label: 'x', onPicked: vi.fn() });
        tool.onCanvasMouseMove(10, 10, ctx, manager);
        expect(setDebugUnitOutline).toHaveBeenLastCalledWith('a');
        tool.onCanvasMouseMove(900, 900, ctx, manager);
        expect(setDebugUnitOutline).toHaveBeenLastCalledWith(null);
        tool.onDeactivate(ctx, manager);
        expect(setDebugUnitOutline).toHaveBeenLastCalledWith(null);
    });
});
