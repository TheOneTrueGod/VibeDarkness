/**
 * BattleOptionsCard - small per-player options card that flies up out of the turn plaque when the
 * plaque's gear button (right of Pass) is pressed. The checkboxes live in this browser (`featureFlags.ts`);
 * Ability Tooltip Complexity is saved on the account (the same setting as the header gear).
 */

import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Settings } from 'lucide-react';
import {
    isPauseForFinalMoveEnabled,
    isSequentialTargetingEnabled,
    isTurnPromptEnabled,
    setPauseForFinalMoveEnabled,
    setSequentialTargetingEnabled,
    setTurnPromptEnabled,
    subscribePauseForFinalMoveEnabled,
    subscribeSequentialTargetingEnabled,
    subscribeTurnPromptEnabled,
} from '../../featureFlags';
import AbilityTooltipComplexitySelect from './AbilityTooltipComplexitySelect';

/** Fly-up animation length (ms). */
const FLY_MS = 180;

interface OptionRowProps {
    label: string;
    description: string;
    checked: boolean;
    disabled?: boolean;
    onChange: (checked: boolean) => void;
}

function OptionRow({ label, description, checked, disabled = false, onChange }: OptionRowProps) {
    return (
        <label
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

/** The card's contents (also usable on its own, e.g. in a Storybook entry). */
export function BattleOptionsList() {
    const playahead = useSyncExternalStore(subscribeSequentialTargetingEnabled, isSequentialTargetingEnabled);
    const finalMove = useSyncExternalStore(subscribePauseForFinalMoveEnabled, isPauseForFinalMoveEnabled);
    const turnPrompt = useSyncExternalStore(subscribeTurnPromptEnabled, isTurnPromptEnabled);
    return (
        <div className="flex flex-col gap-3">
            <OptionRow
                label="Playahead targeting"
                description="An ability plays ahead and asks for each target when the cast reaches it. Off: pick every target up front."
                checked={playahead}
                onChange={setSequentialTargetingEnabled}
            />
            <OptionRow
                label="Pause for final move"
                description={
                    playahead
                        ? 'After an ability\'s active frames, pause once more so you can right-click a move, then press Move.'
                        : 'Needs playahead targeting.'
                }
                checked={playahead && finalMove}
                disabled={!playahead}
                onChange={setPauseForFinalMoveEnabled}
            />
            <OptionRow
                label="Turn prompt"
                description="On your turn the plaque glows; if you stay idle, your cards ripple and then the screen edges glow."
                checked={turnPrompt}
                onChange={setTurnPromptEnabled}
            />
            <AbilityTooltipComplexitySelect description="How much detail ability tooltips show." />
        </div>
    );
}

interface BattleOptionsCardProps {
    open: boolean;
    onClose: () => void;
    /** The gear button, so a click on it toggles instead of counting as an outside click. */
    anchorRef: React.RefObject<HTMLElement | null>;
}

/**
 * The card itself. Render it inside a `relative` container centred on the plaque: it sits just above it
 * and animates up out of it. Closes on an outside click.
 */
export function BattleOptionsCard({ open, onClose, anchorRef }: BattleOptionsCardProps) {
    const cardRef = useRef<HTMLDivElement | null>(null);
    // Mounted keeps the card in the DOM through the fly-down; shown drives the transition.
    const [mounted, setMounted] = useState(open);
    const [shown, setShown] = useState(false);

    useEffect(() => {
        if (open) {
            setMounted(true);
            const raf = requestAnimationFrame(() => setShown(true));
            return () => cancelAnimationFrame(raf);
        }
        setShown(false);
        const t = window.setTimeout(() => setMounted(false), FLY_MS);
        return () => window.clearTimeout(t);
    }, [open]);

    useEffect(() => {
        if (!open) return;
        const onPointerDown = (e: PointerEvent) => {
            const target = e.target as Node | null;
            if (target && (cardRef.current?.contains(target) || anchorRef.current?.contains(target))) return;
            onClose();
        };
        window.addEventListener('pointerdown', onPointerDown, true);
        return () => window.removeEventListener('pointerdown', onPointerDown, true);
    }, [open, onClose, anchorRef]);

    if (!mounted) return null;
    return (
        <div
            ref={cardRef}
            role="dialog"
            aria-label="Battle options"
            className="pointer-events-auto absolute bottom-full left-1/2 z-[80] mb-2 w-[min(20rem,calc(100vw-1.5rem))] rounded-lg border border-emerald-500/60 bg-dark-800/95 p-3 shadow-xl backdrop-blur-[2px]"
            style={{
                transform: `translateX(-50%) translateY(${shown ? 0 : 28}px) scale(${shown ? 1 : 0.85})`,
                transformOrigin: 'bottom center',
                opacity: shown ? 1 : 0,
                transition: `transform ${FLY_MS}ms ease-out, opacity ${FLY_MS}ms ease-out`,
            }}
        >
            <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-emerald-300">
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                Options
            </div>
            <BattleOptionsList />
        </div>
    );
}

interface BattleOptionsButtonProps {
    open: boolean;
    onToggle: () => void;
    buttonRef: React.RefObject<HTMLButtonElement | null>;
}

/** Round gear button that sits to the right of Pass on the plaque. */
export function BattleOptionsButton({ open, onToggle, buttonRef }: BattleOptionsButtonProps) {
    return (
        <button
            ref={buttonRef}
            type="button"
            onClick={onToggle}
            title="Options"
            aria-label="Options"
            aria-expanded={open}
            className={`flex h-6 w-6 flex-none items-center justify-center rounded-full border transition-colors ${
                open
                    ? 'border-emerald-400 bg-emerald-800/80 text-emerald-100'
                    : 'border-emerald-500/80 bg-emerald-900/60 text-emerald-200 hover:bg-emerald-800/80'
            }`}
        >
            <Settings className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
        </button>
    );
}
