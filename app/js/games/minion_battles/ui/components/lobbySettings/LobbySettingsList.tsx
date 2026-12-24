/**
 * LobbySettingsList - one row per per-lobby setting (`LOBBY_SETTING_DEFS`): an OptionRow for a toggle, a
 * ChoiceRow for a choice. The defs say when a row is hidden or disabled. Only the host can change them;
 * everyone else sees them read-only. Renders nothing without a `LobbySettingsContext` provider.
 * `LobbySettingsSection` is the same list under a divider and heading, for the battle Options card.
 */

import React from 'react';
import { LOBBY_SETTING_DEFS, type LobbyChoiceSettingDef } from '../../../../../lobbySettings/lobbySettings';
import {
    useLobbySettingsOptional,
    type LobbySettingsContextValue,
} from '../../../../../contexts/LobbySettingsContext';
import { TestIds, lobbySettingRowTestId } from '../../../../../testing/testIds';
import { OptionRow } from '../OptionRow';

export const NEXT_BATTLE_HINT = 'Takes effect from the next battle.';
export const LOCKED_DURING_BATTLE_HINT = "Can't be changed during a battle.";
/** Why a row is disabled by another setting (`conflictsWith`). */
export const conflictHint = (otherLabel: string): string => `Not used while ${otherLabel} is on.`;

/** A label and description with one button per option, for a choice setting. */
export function ChoiceRow({
    label,
    description,
    options,
    value,
    disabled = false,
    testId,
    onChange,
}: {
    label: string;
    description: string;
    options: LobbyChoiceSettingDef['options'];
    value: number;
    disabled?: boolean;
    testId?: string;
    onChange: (value: number) => void;
}) {
    return (
        <div data-testid={testId} className={`min-w-0 select-none ${disabled ? 'opacity-50' : ''}`}>
            <span className="block text-sm font-semibold leading-snug text-gray-100">{label}</span>
            <span className="block text-[11px] leading-snug text-gray-400">{description}</span>
            <div role="radiogroup" aria-label={label} className="mt-1 flex flex-wrap gap-1">
                {options.map((option) => (
                    <button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={option.value === value}
                        disabled={disabled}
                        onClick={() => onChange(option.value)}
                        className={`rounded border px-2 py-0.5 text-xs font-semibold disabled:cursor-not-allowed ${
                            option.value === value
                                ? 'border-emerald-400 bg-emerald-800/80 text-emerald-100'
                                : 'border-border-custom bg-surface text-gray-300 enabled:hover:bg-emerald-900/60'
                        }`}
                    >
                        {option.label}
                    </button>
                ))}
            </div>
        </div>
    );
}

/** Pure body of the list (no hooks), so it can be tested without a DOM. */
export function LobbySettingsRows({
    ctx,
    inBattle = false,
}: {
    ctx: LobbySettingsContextValue;
    /** Shown inside a battle: rows that are locked or only apply from the next battle say so. */
    inBattle?: boolean;
}) {
    const disabled = !ctx.canEdit || ctx.saving;
    return (
        <div className="flex flex-col gap-3">
            {LOBBY_SETTING_DEFS.map((def) => {
                if (def.requires && !ctx.values[def.requires]) return null;
                const locked = inBattle && def.lockedDuringBattle === true;
                const conflicting = def.conflictsWith != null && ctx.values[def.conflictsWith];
                const hints = [def.description];
                if (inBattle && def.appliesFrom === 'nextBattle') hints.push(NEXT_BATTLE_HINT);
                if (locked) hints.push(LOCKED_DURING_BATTLE_HINT);
                if (conflicting) {
                    const other = LOBBY_SETTING_DEFS.find((d) => d.key === def.conflictsWith);
                    hints.push(conflictHint(other?.label ?? ''));
                }
                const row = {
                    testId: lobbySettingRowTestId(def.key),
                    label: def.label,
                    description: hints.join(' '),
                    disabled: disabled || locked || conflicting,
                };
                return def.kind === 'toggle' ? (
                    <OptionRow
                        key={def.key}
                        {...row}
                        checked={ctx.values[def.key]}
                        onChange={(checked) => ctx.update({ [def.key]: checked })}
                    />
                ) : (
                    <ChoiceRow
                        key={def.key}
                        {...row}
                        options={def.options}
                        value={ctx.values[def.key]}
                        onChange={(value) => ctx.update({ [def.key]: value })}
                    />
                );
            })}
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
