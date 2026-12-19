/**
 * OptionRow - a checkbox row (label + one-line description) used by the battle Options card and the
 * lobby settings list.
 */

import React from 'react';

export interface OptionRowProps {
    label: string;
    description: string;
    checked: boolean;
    disabled?: boolean;
    /** Optional hook for tests / e2e. */
    testId?: string;
    onChange: (checked: boolean) => void;
}

export function OptionRow({ label, description, checked, disabled = false, testId, onChange }: OptionRowProps) {
    return (
        <label
            data-testid={testId}
            className={`flex items-start gap-2 select-none ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
        >
            <input
                type="checkbox"
                className="mt-0.5 h-4 w-4 shrink-0 rounded border border-border-custom bg-surface text-primary focus:ring-primary"
                checked={checked}
                disabled={disabled}
                onChange={(e) => onChange(e.target.checked)}
            />
            <span className="min-w-0">
                <span className="block text-sm font-semibold leading-snug text-gray-100">{label}</span>
                <span className="block text-[11px] leading-snug text-gray-400">{description}</span>
            </span>
        </label>
    );
}
