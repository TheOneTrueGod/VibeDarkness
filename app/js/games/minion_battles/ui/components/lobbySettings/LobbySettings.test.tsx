import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
    LobbySettingsContext,
    type LobbySettingsContextValue,
} from '../../../../../contexts/LobbySettingsContext';
import { DEFAULT_LOBBY_SETTING_VALUES } from '../../../../../lobbySettings/lobbySettings';
import { TestIds } from '../../../../../testing/testIds';
import { OptionRow } from '../OptionRow';
import { LobbySettingsButton, LobbySettingsPanel, isLobbySettingsCloseKey } from './LobbySettingsButton';
import { LobbySettingsList, LobbySettingsRows, NEXT_BATTLE_HINT } from './LobbySettingsList';

function ctxValue(over: Partial<LobbySettingsContextValue> = {}): LobbySettingsContextValue {
    return { values: DEFAULT_LOBBY_SETTING_VALUES, canEdit: true, saving: false, update: vi.fn(), ...over };
}

function withCtx(ctx: LobbySettingsContextValue | null, node: React.ReactNode): string {
    return renderToStaticMarkup(<LobbySettingsContext.Provider value={ctx}>{node}</LobbySettingsContext.Provider>);
}

/** Finds the OptionRow elements in the (hook-free) rows component's output. */
function rowElements(ctx: LobbySettingsContextValue, inBattle = false): React.ReactElement<React.ComponentProps<typeof OptionRow>>[] {
    const tree = LobbySettingsRows({ ctx, inBattle }) as React.ReactElement<{ children: unknown }>;
    const out: React.ReactElement<React.ComponentProps<typeof OptionRow>>[] = [];
    const walk = (node: unknown) => {
        if (Array.isArray(node)) node.forEach(walk);
        else if (React.isValidElement(node)) {
            if (node.type === OptionRow) out.push(node as React.ReactElement<React.ComponentProps<typeof OptionRow>>);
            else walk((node.props as { children?: unknown }).children);
        }
    };
    walk(tree.props.children);
    return out;
}

describe('LobbySettingsList', () => {
    it('host toggling a row calls update with that setting', () => {
        const update = vi.fn();
        const rows = rowElements(ctxValue({ update }));
        expect(rows).toHaveLength(2);
        expect(rows[0].props.disabled).toBe(false);
        rows[0].props.onChange(false);
        expect(update).toHaveBeenCalledWith({ meshOrders: false });
        rows[1].props.onChange(true);
        expect(update).toHaveBeenCalledWith({ activeFrameTimeLock: true });
    });

    it('guest rows are disabled and show the host-only hint', () => {
        const ctx = ctxValue({ canEdit: false });
        expect(rowElements(ctx)[0].props.disabled).toBe(true);
        const html = withCtx(ctx, <LobbySettingsList />);
        expect(html).toContain('Only the host can change these.');
        expect(html).toContain('disabled');
    });

    it('host sees no hint, and rows are disabled while saving', () => {
        expect(withCtx(ctxValue(), <LobbySettingsList />)).not.toContain('Only the host');
        expect(rowElements(ctxValue({ saving: true }))[0].props.disabled).toBe(true);
    });

    it('shows the next-battle hint on the Active Frame Time Lock row only inside a battle', () => {
        const lobby = rowElements(ctxValue(), false);
        const battle = rowElements(ctxValue(), true);
        expect(lobby[1].props.description).not.toContain(NEXT_BATTLE_HINT);
        expect(battle[1].props.description).toContain(NEXT_BATTLE_HINT);
        expect(battle[0].props.description).not.toContain(NEXT_BATTLE_HINT);
    });

    it('renders nothing without a provider', () => {
        expect(withCtx(null, <LobbySettingsList />)).toBe('');
        expect(withCtx(null, <LobbySettingsButton />)).toBe('');
    });
});

describe('LobbySettingsButton', () => {
    it('shows the Settings button closed by default, with the popover title in the panel', () => {
        const html = withCtx(ctxValue(), <LobbySettingsButton />);
        expect(html).toContain(TestIds.lobbySettingsButton);
        expect(html).toContain('Settings');
        expect(html).not.toContain(TestIds.lobbySettingsPopover);
        const panel = withCtx(ctxValue(), <LobbySettingsPanel />);
        expect(panel).toContain('Lobby Settings');
        expect(panel).toContain(TestIds.lobbySettingsPopover);
    });

    it('closes on Escape only (click and key handling is checked in the Storybook)', () => {
        expect(isLobbySettingsCloseKey('Escape')).toBe(true);
        expect(isLobbySettingsCloseKey('Enter')).toBe(false);
    });
});
