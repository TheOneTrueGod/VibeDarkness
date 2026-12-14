/**
 * Settings gear for the campaign-home header and the lobby / battle overlay (`AppTitleBar`): a button the same height, border and radius as the music
 * player and "Log out" beside it, opening a small popover of per-player settings (Ability Tooltip Complexity).
 * Closes on an outside click or Escape.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Settings } from 'lucide-react';
import { TestIds } from '../../testing/testIds';
import { PORTAL_TOOLTIP_SURFACE_CLASS } from '../../games/minion_battles/ui/components/AnchoredPortalTooltip';
import AbilityTooltipComplexitySelect from '../../games/minion_battles/ui/components/AbilityTooltipComplexitySelect';

export default function SettingsMenu() {
    const [open, setOpen] = useState(false);
    const rootRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!open) return;
        const onPointerDown = (e: PointerEvent) => {
            if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setOpen(false);
        };
        document.addEventListener('pointerdown', onPointerDown);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [open]);

    return (
        <div ref={rootRef} className="relative">
            <button
                type="button"
                data-testid={TestIds.appSettings}
                aria-label="Settings"
                aria-haspopup="dialog"
                aria-expanded={open}
                onClick={() => setOpen((o) => !o)}
                className={`flex items-center px-1 py-0.5 rounded-md border border-border-custom bg-surface-light/90 text-xs leading-5 hover:text-white hover:bg-border-custom transition-colors ${open ? 'text-white' : 'text-muted'}`}
            >
                <span className="flex h-5 w-5 items-center justify-center">
                    <Settings className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
            </button>
            {open && (
                <div
                    role="dialog"
                    aria-label="Settings"
                    data-testid={TestIds.appSettingsPopover}
                    className={`absolute right-0 top-full z-50 mt-1 w-56 p-3 ${PORTAL_TOOLTIP_SURFACE_CLASS}`}
                >
                    <AbilityTooltipComplexitySelect testId={TestIds.abilityTooltipComplexitySelect} />
                </div>
            )}
        </div>
    );
}
