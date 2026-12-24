import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
    LobbySettingsContext,
    type LobbySettingsContextValue,
} from '../../../../../contexts/LobbySettingsContext';
import { DEFAULT_LOBBY_SETTING_VALUES } from '../../../../../lobbySettings/lobbySettings';
import { TestIds, lobbySettingRowTestId } from '../../../../../testing/testIds';
import { OptionRow } from '../OptionRow';
import { LobbySettingsButton, LobbySettingsPanel, isLobbySettingsCloseKey } from './LobbySettingsButton';
import {
    ChoiceRow,
    LOCKED_DURING_BATTLE_HINT,
    LobbySettingsList,
    LobbySettingsRows,
    NEXT_BATTLE_HINT,
} from './LobbySettingsList';

function ctxValue(over: Partial<LobbySettingsContextValue> = {}): LobbySettingsContextValue {
    return { values: DEFAULT_LOBBY_SETTING_VALUES, canEdit: true, saving: false, update: vi.fn(), ...over };
}

function withCtx(ctx: LobbySettingsContextValue | null, node: React.ReactNode): string {
    return renderToStaticMarkup(<LobbySettingsContext.Provider value={ctx}>{node}</LobbySettingsContext.Provider>);
}

type ChoiceElement = React.ReactElement<React.ComponentProps<typeof ChoiceRow>>;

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

function toggleRow(key: string, ctx: LobbySettingsContextValue, inBattle = false) {
    const row = rowElements(ctx, inBattle).find((r) => r.props.testId === lobbySettingRowTestId(key));
    if (!row) throw new Error(`no toggle row for ${key}`);
    return row;
}

function choiceRow(key: string, ctx: LobbySettingsContextValue, inBattle = false): ChoiceElement | undefined {
    const tree = LobbySettingsRows({ ctx, inBattle }) as React.ReactElement<{ children: unknown[] }>;
    return (tree.props.children.flat() as unknown[]).find(
        (n): n is ChoiceElement =>
            React.isValidElement(n) &&
            n.type === ChoiceRow &&
            (n as ChoiceElement).props.testId === lobbySettingRowTestId(key),
    );
}

const REAL_TIME_ON = { ...DEFAULT_LOBBY_SETTING_VALUES, realTime: true };

describe('LobbySettingsList', () => {
    it('host toggling a row calls update with that setting', () => {
        const update = vi.fn();
        const ctx = ctxValue({ update });
        expect(toggleRow('meshOrders', ctx).props.disabled).toBe(false);
        toggleRow('meshOrders', ctx).props.onChange(false);
        expect(update).toHaveBeenCalledWith({ meshOrders: false });
        toggleRow('activeFrameTimeLock', ctx).props.onChange(true);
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
        const description = (key: string, inBattle: boolean) => toggleRow(key, ctxValue(), inBattle).props.description;
        expect(description('activeFrameTimeLock', false)).not.toContain(NEXT_BATTLE_HINT);
        expect(description('activeFrameTimeLock', true)).toContain(NEXT_BATTLE_HINT);
        expect(description('meshOrders', true)).not.toContain(NEXT_BATTLE_HINT);
    });

    it('shows a row with `requires` only while that setting is on, and updates a choice with its number', () => {
        const update = vi.fn();
        expect(choiceRow('realTimeSpeedPercent', ctxValue())).toBeUndefined();
        const row = choiceRow('realTimeSpeedPercent', ctxValue({ values: REAL_TIME_ON, update }));
        row?.props.onChange(75);
        expect(update).toHaveBeenCalledWith({ realTimeSpeedPercent: 75 });
        expect(withCtx(ctxValue({ values: REAL_TIME_ON }), <LobbySettingsList />)).toContain('aria-checked="true"');
    });

    it('disables a row while the setting it conflicts with is on, and says why', () => {
        expect(toggleRow('activeFrameTimeLock', ctxValue()).props.disabled).toBe(false);
        expect(toggleRow('activeFrameTimeLock', ctxValue({ values: REAL_TIME_ON })).props.disabled).toBe(true);
        expect(toggleRow('activeFrameTimeLock', ctxValue({ values: REAL_TIME_ON })).props.description).toContain('Not used while');
    });

    it('locks `lockedDuringBattle` rows inside a battle and says why', () => {
        const ctx = ctxValue({ values: REAL_TIME_ON });
        for (const row of [toggleRow('realTime', ctx, true), choiceRow('realTimeSpeedPercent', ctx, true)]) {
            expect(row?.props.disabled).toBe(true);
            expect(row?.props.description).toContain(LOCKED_DURING_BATTLE_HINT);
        }
        expect(toggleRow('realTime', ctx).props.disabled).toBe(false);
        expect(toggleRow('realTime', ctx).props.description).not.toContain(LOCKED_DURING_BATTLE_HINT);
        expect(toggleRow('meshOrders', ctx, true).props.disabled).toBe(false);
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
