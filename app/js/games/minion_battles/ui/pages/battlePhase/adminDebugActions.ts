import type { AdminCommand } from '../../../game/admin/adminCommandTypes';
import type { AdminCommandEntry } from '../../../game/battlenet/types';
import type { AdminTargetPickRequest } from '../../../game/interaction/tools/AdminTargetPickTool';

/** The slice of `BattleNet` the admin debug actions use. */
export interface AdminDebugNet {
    issueAdminCommand(command: AdminCommand): string | null;
    getAdminCommands(): readonly AdminCommandEntry[];
    canIssueAdminCommands(): boolean;
    on(event: 'admin-commands-changed', cb: (payload: { commandId: string | null }) => void): () => void;
}

/** The slice of the interaction manager the admin debug actions use. */
export interface AdminDebugInteraction {
    readonly adminTargetPick: AdminTargetPickRequest | null;
    setAdminTargetPick(req: AdminTargetPickRequest | null): void;
    clearAdminTargetPick(): void;
}

export interface AdminDebugActionsDeps {
    getNet: () => AdminDebugNet | null;
    getInteraction: () => AdminDebugInteraction | null;
}

export interface AdminDebugActions {
    issueAdminCommand(command: AdminCommand): string | null;
    getAdminCommands(): readonly AdminCommandEntry[];
    subscribeAdminCommands(cb: () => void): () => void;
    canIssueAdminCommands(): boolean;
    beginAdminTargetPick(req: AdminTargetPickRequest): void;
    cancelAdminTargetPick(): void;
    getAdminTargetPickLabel(): string | null;
}

/**
 * Debug-bridge admin members. Every action is an admin command routed through BattleNet (host decides at a
 * pause plane, recorded in the order stream); nothing here mutates the engine.
 */
export function buildAdminDebugActions({ getNet, getInteraction }: AdminDebugActionsDeps): AdminDebugActions {
    return {
        issueAdminCommand: (command) => getNet()?.issueAdminCommand(command) ?? null,
        getAdminCommands: () => getNet()?.getAdminCommands() ?? [],
        subscribeAdminCommands: (cb) => {
            const net = getNet();
            if (!net) return () => {};
            return net.on('admin-commands-changed', () => cb());
        },
        canIssueAdminCommands: () => getNet()?.canIssueAdminCommands() ?? false,
        beginAdminTargetPick: (req) => {
            getInteraction()?.setAdminTargetPick(req);
        },
        cancelAdminTargetPick: () => {
            getInteraction()?.clearAdminTargetPick();
        },
        getAdminTargetPickLabel: () => getInteraction()?.adminTargetPick?.label ?? null,
    };
}
