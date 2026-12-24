import React, { useState } from 'react';
import { LobbySettingsContext } from '../../../../../contexts/LobbySettingsContext';
import {
    DEFAULT_LOBBY_SETTING_VALUES,
    LOBBY_SETTING_DEFS,
    type LobbySettingValues,
} from '../../../../../lobbySettings/lobbySettings';
import { LobbySettingsButton, LobbySettingsPanel } from '../../../../../games/minion_battles/ui/components/lobbySettings/LobbySettingsButton';
import { LobbySettingsList, LobbySettingsSection } from '../../../../../games/minion_battles/ui/components/lobbySettings/LobbySettingsList';
import { controlBoolean, controlString, type StorybookEntry } from '../storybookTypes';

export type StoryLobbyRole = 'none' | 'host' | 'guest';

const SPEED_OPTIONS = LOBBY_SETTING_DEFS.flatMap((def) =>
    def.key === 'realTimeSpeedPercent' && def.kind === 'choice'
        ? def.options.map((o) => ({ value: String(o.value), label: o.label }))
        : [],
);

/**
 * Local-only LobbySettingsContext (no network): clicking a row changes the value in state, the way the host's
 * save would. `none` renders the children with no provider at all.
 */
export function LobbySettingsStoryProvider({
    role,
    saving = false,
    initial = DEFAULT_LOBBY_SETTING_VALUES,
    children,
}: {
    role: StoryLobbyRole;
    saving?: boolean;
    initial?: LobbySettingValues;
    children: React.ReactNode;
}) {
    const [values, setValues] = useState<LobbySettingValues>(initial);
    if (role === 'none') return <>{children}</>;
    return (
        <LobbySettingsContext.Provider
            value={{
                values,
                canEdit: role === 'host',
                saving,
                update: (patch) => setValues((prev) => ({ ...prev, ...patch })),
            }}
        >
            {children}
        </LobbySettingsContext.Provider>
    );
}

/**
 * Per-lobby settings: the list (also inside the battle Options card, see the Turn Plaque entry) and the
 * Settings button with its Lobby Settings popover on the Prepare screen. Clicking a row changes it locally.
 */
export const LOBBY_SETTINGS_STORY: StorybookEntry = {
    id: 'lobby-settings',
    name: 'Lobby Settings',
    description:
        'LobbySettingsList and LobbySettingsButton. E.g. ?role=guest shows the read-only list with its host-only hint, ?saving=1 disables the rows, ?popover=1 opens the popover, ?meshOrders=1 starts with Direct orders on, ?activeFrameTimeLock=1 starts with Active Frame Time Lock on, ?realTime=1 starts with Real time on (speed row shown, Active Frame Time Lock disabled), ?realTimeSpeed=75 picks the speed, ?inBattle=1 shows the list as in the battle Options card (next-battle hint, locked rows).',
    controls: [
        {
            kind: 'select',
            id: 'role',
            label: 'Local player',
            options: [
                { value: 'host', label: 'Host' },
                { value: 'guest', label: 'Not host' },
                { value: 'none', label: 'No provider (renders nothing)' },
            ],
            defaultValue: 'host',
        },
        { kind: 'toggle', id: 'saving', label: 'Saving', defaultValue: false },
        { kind: 'toggle', id: 'popover', label: 'Popover open', defaultValue: false },
        { kind: 'toggle', id: 'meshOrders', label: 'Direct orders on (initial value)', defaultValue: false },
        { kind: 'toggle', id: 'activeFrameTimeLock', label: 'Active Frame Time Lock on (initial value)', defaultValue: false },
        { kind: 'toggle', id: 'realTime', label: 'Real time on (initial value)', defaultValue: false },
        {
            kind: 'select',
            id: 'realTimeSpeed',
            label: 'Real time speed (initial value)',
            options: SPEED_OPTIONS,
            defaultValue: String(DEFAULT_LOBBY_SETTING_VALUES.realTimeSpeedPercent),
        },
        { kind: 'toggle', id: 'inBattle', label: 'Shown in a battle (Options card)', defaultValue: false },
    ],
    render: (values) => {
        const role = controlString(values, 'role') as StoryLobbyRole;
        const popover = controlBoolean(values, 'popover');
        const meshOrders = controlBoolean(values, 'meshOrders');
        const activeFrameTimeLock = controlBoolean(values, 'activeFrameTimeLock');
        const realTime = controlBoolean(values, 'realTime');
        const realTimeSpeedPercent = Number(controlString(values, 'realTimeSpeed'));
        const inBattle = controlBoolean(values, 'inBattle');
        return (
            <LobbySettingsStoryProvider
                // Remount so a changed control resets the local value.
                key={`${role}-${meshOrders}-${activeFrameTimeLock}-${realTime}-${realTimeSpeedPercent}`}
                role={role}
                saving={controlBoolean(values, 'saving')}
                initial={{ meshOrders, activeFrameTimeLock, realTime, realTimeSpeedPercent }}
            >
                <div className="flex min-h-[420px] w-full max-w-3xl flex-col gap-6 rounded-lg border border-border-custom bg-dark-900/60 p-4">
                    <div>
                        <div className="mb-2 text-xs uppercase tracking-wide text-muted">List</div>
                        <div className="w-72 rounded border border-border-custom bg-dark-800 p-3">
                            {inBattle ? <LobbySettingsSection /> : <LobbySettingsList />}
                        </div>
                    </div>
                    <div>
                        <div className="mb-2 text-xs uppercase tracking-wide text-muted">Button (top right of the bottom band)</div>
                        <div className="flex justify-end">
                            <LobbySettingsButton key={String(popover)} defaultOpen={popover} />
                        </div>
                    </div>
                    <div>
                        <div className="mb-2 text-xs uppercase tracking-wide text-muted">Popover panel</div>
                        <LobbySettingsPanel />
                    </div>
                </div>
            </LobbySettingsStoryProvider>
        );
    },
};
