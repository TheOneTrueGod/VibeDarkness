import { describe, expect, it, vi } from 'vitest';
import type { AdminCommand } from '../../../game/admin/adminCommandTypes';
import type { AdminTargetPickRequest } from '../../../game/interaction/tools/AdminTargetPickTool';
import {
    buildAdminDebugActions,
    type AdminDebugInteraction,
    type AdminDebugNet,
} from './adminDebugActions';

function setup(canIssue = true) {
    const issued: AdminCommand[] = [];
    const listeners = new Set<(p: { commandId: string | null }) => void>();
    const net: AdminDebugNet = {
        issueAdminCommand: (c) => {
            issued.push(c);
            return 'cmd1';
        },
        getAdminCommands: () => [],
        canIssueAdminCommands: () => canIssue,
        on: (_e, cb) => {
            listeners.add(cb);
            return () => listeners.delete(cb);
        },
    };
    let pick: AdminTargetPickRequest | null = null;
    const interaction: AdminDebugInteraction = {
        get adminTargetPick() {
            return pick;
        },
        setAdminTargetPick: (r) => {
            pick = r;
        },
        clearAdminTargetPick: () => {
            pick = null;
        },
    };
    const actions = buildAdminDebugActions({ getNet: () => net, getInteraction: () => interaction });
    return { actions, issued, listeners, getPick: () => pick };
}

describe('buildAdminDebugActions', () => {
    it('issues heal and kill commands', () => {
        const { actions, issued } = setup();
        expect(actions.issueAdminCommand({ kind: 'healUnit', unitId: 'u1' })).toBe('cmd1');
        actions.issueAdminCommand({ kind: 'killUnit', unitId: 'u2' });
        expect(issued).toEqual([
            { kind: 'healUnit', unitId: 'u1' },
            { kind: 'killUnit', unitId: 'u2' },
        ]);
    });

    it('move goes through a point pick that the caller turns into a moveUnit command', () => {
        const { actions, issued, getPick } = setup();
        actions.beginAdminTargetPick({
            mode: 'point',
            label: 'Move u1',
            onPicked: (p) => {
                actions.issueAdminCommand({ kind: 'moveUnit', unitId: 'u1', at: p });
            },
        });
        expect(actions.getAdminTargetPickLabel()).toBe('Move u1');
        const pick = getPick();
        expect(pick?.mode).toBe('point');
        (pick as Extract<AdminTargetPickRequest, { mode: 'point' }>).onPicked({ x: 10, y: 20 });
        expect(issued).toEqual([{ kind: 'moveUnit', unitId: 'u1', at: { x: 10, y: 20 } }]);
        actions.cancelAdminTargetPick();
        expect(actions.getAdminTargetPickLabel()).toBeNull();
    });

    it('mirrors canIssueAdminCommands and subscribes to changes', () => {
        const a = setup(false);
        expect(a.actions.canIssueAdminCommands()).toBe(false);
        const cb = vi.fn();
        const off = a.actions.subscribeAdminCommands(cb);
        a.listeners.forEach((l) => l({ commandId: 'x' }));
        expect(cb).toHaveBeenCalledTimes(1);
        off();
        expect(a.listeners.size).toBe(0);
    });

    it('is inert without a net or interaction manager', () => {
        const actions = buildAdminDebugActions({ getNet: () => null, getInteraction: () => null });
        expect(actions.issueAdminCommand({ kind: 'killUnit', unitId: 'u' })).toBeNull();
        expect(actions.canIssueAdminCommands()).toBe(false);
        expect(actions.getAdminCommands()).toEqual([]);
        expect(actions.getAdminTargetPickLabel()).toBeNull();
        expect(() => actions.subscribeAdminCommands(() => {})()).not.toThrow();
    });
});
