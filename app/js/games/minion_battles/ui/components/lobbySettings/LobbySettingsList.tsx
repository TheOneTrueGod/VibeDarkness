/**
 * LobbySettingsList - one OptionRow per per-lobby setting (`LOBBY_SETTING_DEFS`). Only the host can change them;
 * everyone else sees them read-only. Renders nothing without a `LobbySettingsContext` provider.
 * `LobbySettingsSection` is the same list under a divider and heading, for the battle Options card.
 */

import React from 'react';
import { LOBBY_SETTING_DEFS } from '../../../../../lobbySettings/lobbySettings';
import {
    useLobbySettingsOptional,
    type LobbySettingsContextValue,
} from '../../../../../contexts/LobbySettingsContext';
import { TestIds, lobbySettingRowTestId } from '../../../../../testing/testIds';
import { OptionRow } from '../OptionRow';

export const NEXT_BATTLE_HINT = 'Takes effect from the next battle.';

/** Pure body of the list (no hooks), so it can be tested without a DOM. */
export function LobbySettingsRows({
    ctx,
    inBattle = false,
}: {
    ctx: LobbySettingsContextValue;
    /** Shown inside a battle: rows that only apply from the next battle say so. */
    inBattle?: boolean;
}) {
    const disabled = !ctx.canEdit || ctx.saving;
    return (
        <div className="flex flex-col gap-3">
            {LOBBY_SETTING_DEFS.map((def) => (
                <OptionRow
                    key={def.key}
                    testId={lobbySettingRowTestId(def.key)}
                    label={def.label}
                    description={
                        inBattle && def.appliesFrom === 'nextBattle'
                            ? `${def.description} ${NEXT_BATTLE_HINT}`
                            : def.description
                    }
                    checked={ctx.values[def.key]}
                    disabled={disabled}
                    onChange={(checked) => ctx.update({ [def.key]: checked })}
                />
            ))}
            {!ctx.canEdit && (
                <p data-testid={TestIds.lobbySettingsHostOnly} className="text-[11px] leading-snug text-gray-400">
                    Only the host can change these.
                </p>
            )}
        </div>
    );
}

export function LobbySettingsList() {
    const ctx = useLobbySettingsOptional();
    if (!ctx) return null;
    return <LobbySettingsRows ctx={ctx} />;
}

/** Default wrapper: a divider above the heading (stacked layout). */
const SECTION_STACKED_CLASS = 'mt-3 border-t border-border-custom pt-3';

/**
 * Divider + "Lobby Settings" heading + list; nothing at all without a provider. `className` replaces the
 * wrapper's divider styling (the battle Options card puts it in a second column with a side divider).
 */
export function LobbySettingsSection({ className = SECTION_STACKED_CLASS }: { className?: string } = {}) {
    const ctx = useLobbySettingsOptional();
    if (!ctx) return null;
    return (
        <div className={className}>
            <div className="mb-2 text-xs font-bold uppercase tracking-wide text-emerald-300">Lobby Settings</div>
            <LobbySettingsRows ctx={ctx} inBattle />
        </div>
    );
}
