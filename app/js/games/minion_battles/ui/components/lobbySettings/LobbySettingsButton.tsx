/**
 * LobbySettingsButton - small "Settings" button that opens a "Lobby Settings" popover (opening upward) holding
 * the lobby settings list. Closes on an outside click or Escape. The popover is portalled with fixed
 * positioning so nothing around the button can clip it. Renders nothing without a provider.
 */

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Settings } from 'lucide-react';
import { useLobbySettingsOptional } from '../../../../../contexts/LobbySettingsContext';
import { TestIds } from '../../../../../testing/testIds';
import { PORTAL_TOOLTIP_SURFACE_CLASS } from '../AnchoredPortalTooltip';
import { LobbySettingsList } from './LobbySettingsList';

export function isLobbySettingsCloseKey(key: string): boolean {
    return key === 'Escape';
}

/** The popover's panel (title + list). Exported so it can be shown without the portal. */
export function LobbySettingsPanel({ style }: { style?: React.CSSProperties }) {
    return (
        <div
            role="dialog"
            aria-label="Lobby Settings"
            data-testid={TestIds.lobbySettingsPopover}
            className={`pointer-events-auto z-[90] w-72 p-3 ${PORTAL_TOOLTIP_SURFACE_CLASS}`}
            style={style}
        >
            <div className="mb-2 text-xs font-bold uppercase tracking-wide text-emerald-300">Lobby Settings</div>
            <LobbySettingsList />
        </div>
    );
}

export function LobbySettingsButton({ defaultOpen = false, variant = 'button' }: {
    defaultOpen?: boolean;
    /** `icon`: a round gear, as the battle's bar has. */
    variant?: 'button' | 'icon';
}) {
    const ctx = useLobbySettingsOptional();
    const [open, setOpen] = useState(defaultOpen);
    const buttonRef = useRef<HTMLButtonElement | null>(null);
    const panelWrapRef = useRef<HTMLDivElement | null>(null);
    const [pos, setPos] = useState<{ bottom: number; right: number } | null>(null);

    const place = useCallback(() => {
        const rect = buttonRef.current?.getBoundingClientRect();
        if (!rect) return;
        setPos({
            bottom: Math.max(8, window.innerHeight - rect.top + 6),
            right: Math.max(8, window.innerWidth - rect.right),
        });
    }, []);

    useLayoutEffect(() => {
        if (!open) return;
        place();
        window.addEventListener('resize', place);
        return () => window.removeEventListener('resize', place);
    }, [open, place]);

    useEffect(() => {
        if (!open) return;
        const onPointerDown = (e: PointerEvent) => {
            const target = e.target as Node | null;
            if (target && (panelWrapRef.current?.contains(target) || buttonRef.current?.contains(target))) return;
            setOpen(false);
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (isLobbySettingsCloseKey(e.key)) setOpen(false);
        };
        document.addEventListener('pointerdown', onPointerDown);
        document.addEventListener('keydown', onKeyDown);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown);
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [open]);

    if (!ctx) return null;
    return (
        <>
            <button
                ref={buttonRef}
                type="button"
                data-testid={TestIds.lobbySettingsButton}
                aria-haspopup="dialog"
                aria-expanded={open}
                onClick={() => setOpen((o) => !o)}
                {...(variant === 'icon' ? { title: 'Lobby Settings', 'aria-label': 'Lobby Settings' } : {})}
                className={variant === 'icon'
                    ? `flex h-6 w-6 flex-none cursor-pointer items-center justify-center rounded-full border transition-colors ${
                        open ? 'border-white bg-white/20 text-white' : 'border-gray-500/80 bg-black/40 text-gray-200 hover:border-gray-300 hover:text-white'
                    }`
                    : `flex cursor-pointer items-center gap-1 rounded-md border border-border-custom bg-surface-light/90 px-2 py-0.5 text-xs leading-5 transition-colors hover:bg-border-custom hover:text-white ${open ? 'text-white' : 'text-muted'}`}
            >
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                {variant === 'button' && 'Settings'}
            </button>
            {open && pos && typeof document !== 'undefined' &&
                createPortal(
                    <div ref={panelWrapRef} className="fixed z-[90]" style={{ bottom: pos.bottom, right: pos.right }}>
                        <LobbySettingsPanel />
                    </div>,
                    document.body,
                )}
        </>
    );
}
