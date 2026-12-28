/**
 * BattleOptionsCard - small per-player options card that flies up out of the turn plaque when the
 * plaque's gear button (right of Pass) is pressed. The checkboxes live in this browser (`featureFlags.ts`);
 * Ability Tooltip Complexity is saved on the account (the same setting as the header gear). Inside a lobby
 * the card has two columns, player options on the left and Lobby Settings on the right, so it stays short
 * enough for small screens; it also scrolls if the window is shorter still.
 */

import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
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
import { OptionRow } from './OptionRow';
import { LobbySettingsSection } from './lobbySettings/LobbySettingsList';
import { useLobbySettingsOptional } from '../../../../contexts/LobbySettingsContext';

/** Fly-up animation length (ms). */
const FLY_MS = 180;
/** Smallest gap to the edge that would cut the card off. */
const EDGE_GAP_PX = 8;

/** Sideways shift (in the card's own px) that keeps it inside the nearest ancestor that clips it. */
function shiftIntoView(card: HTMLElement): number {
    const parent = card.offsetParent as HTMLElement | null;
    let clip: HTMLElement | null = parent;
    while (clip && getComputedStyle(clip).overflowX === 'visible') clip = clip.parentElement;
    if (!parent || !clip) return 0;
    // From the layout sizes, not the card's own box: the card is mid-animation. `scale` is the bar's.
    const anchor = parent.getBoundingClientRect();
    const scale = anchor.width / parent.offsetWidth || 1;
    const left = anchor.left + anchor.width / 2 - (card.offsetWidth * scale) / 2;
    const right = left + card.offsetWidth * scale;
    const bounds = clip.getBoundingClientRect();
    const over = Math.max(0, right - (bounds.right - EDGE_GAP_PX));
    const under = Math.max(0, bounds.left + EDGE_GAP_PX - (left - over));
    return (under - over) / scale;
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
 * (moved sideways when a narrow battlefield would cut it off) and animates up out of it. Closes on an outside click.
 */
export function BattleOptionsCard({ open, onClose, anchorRef }: BattleOptionsCardProps) {
    const cardRef = useRef<HTMLDivElement | null>(null);
    // Mounted keeps the card in the DOM through the fly-down; shown drives the transition.
    const [mounted, setMounted] = useState(open);
    const [shown, setShown] = useState(false);
    const [shiftPx, setShiftPx] = useState(0);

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

    const hasLobbySettings = useLobbySettingsOptional() != null;

    useLayoutEffect(() => {
        if (!mounted) return;
        const place = () => cardRef.current && setShiftPx(shiftIntoView(cardRef.current));
        place();
        window.addEventListener('resize', place);
        return () => window.removeEventListener('resize', place);
    }, [mounted, hasLobbySettings]);

    if (!mounted) return null;
    return (
        <div
            ref={cardRef}
            role="dialog"
            aria-label="Battle options"
            className={`pointer-events-auto absolute bottom-full left-1/2 z-[80] mb-2 max-h-[calc(100dvh-15rem)] overflow-y-auto ${
                hasLobbySettings ? 'w-[min(38rem,calc(100vw-1.5rem))]' : 'w-[min(20rem,calc(100vw-1.5rem))]'
            } rounded-lg border border-emerald-500/60 bg-dark-800/95 p-3 shadow-xl backdrop-blur-[2px]`}
            style={{
                transform: `translateX(calc(-50% + ${shiftPx}px)) translateY(${shown ? 0 : 28}px) scale(${shown ? 1 : 0.85})`,
                transformOrigin: 'bottom center',
                opacity: shown ? 1 : 0,
                transition: `transform ${FLY_MS}ms ease-out, opacity ${FLY_MS}ms ease-out`,
            }}
        >
            <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-emerald-300">
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
                Options
            </div>
            <div className="flex gap-4">
                <div className="min-w-0 flex-1">
                    <BattleOptionsList />
                </div>
                <LobbySettingsSection className="min-w-0 flex-1 border-l border-border-custom pl-4" />
            </div>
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
