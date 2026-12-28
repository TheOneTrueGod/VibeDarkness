/**
 * Turn prompt styles: ways to tell an idle player it is their turn (samples; one is to be picked and wired
 * into the battle). Each style is a set of optional layers, one per place on the battle screen, so the battle
 * (or the Storybook's mock battle) drops each layer where it belongs:
 *
 * - `screen`: over the whole battle area (edges, a centre banner).
 * - `behindPlaque`: behind the turn plaque, centred on it.
 * - `nearPlaque`: just above the turn plaque, centred.
 * - `overUnit`: centred on the local player's unit on the map.
 * - `cardClassName` / `cardStyle(i)`: on each hand card's wrapper.
 *
 * A style only renders while the player is idle or away (see `ui/attention/playerAttention.ts`), so an
 * attentive player sees nothing. Keyframes live in `app/js/app.css` (`turn-prompt-*`).
 */
import React, { createContext, useCallback, useContext, useLayoutEffect, useState } from 'react';

export type TurnPromptStyleId = 'glow' | 'cards' | 'edges' | 'banner' | 'unit' | 'escalate';

export interface TurnPromptLayers {
    screen?: React.ReactNode;
    behindPlaque?: React.ReactNode;
    nearPlaque?: React.ReactNode;
    overUnit?: React.ReactNode;
    cardClassName?: string;
    cardStyle?: (index: number) => React.CSSProperties;
}

export interface TurnPromptStyle {
    id: TurnPromptStyleId;
    name: string;
    /** One line: what it does and who it suits. */
    summary: string;
    /** 1 (barely there) to 5 (hard to miss). */
    loudness: 1 | 2 | 3 | 4 | 5;
    layers: () => TurnPromptLayers;
}

const GREEN = '74, 222, 128';

/** One Card Ripple wave (the `turn-prompt-hop` cycle); set inline so this is the only source of the timing. */
export const CARD_RIPPLE_CYCLE_MS = 3200;
/** Stagger between neighbouring cards in a ripple. */
const CARD_RIPPLE_STAGGER_MS = 90;

function cardRippleStyle(index: number): React.CSSProperties {
    return { animationDuration: `${CARD_RIPPLE_CYCLE_MS}ms`, animationDelay: `${index * CARD_RIPPLE_STAGGER_MS}ms` };
}

function PlaqueGlow() {
    return (
        <div
            className="turn-prompt-breathe pointer-events-none absolute left-1/2 top-1/2 h-16 w-80 rounded-full"
            style={{ background: `radial-gradient(ellipse at center, rgba(${GREEN}, 0.55), rgba(${GREEN}, 0) 70%)` }}
        />
    );
}

function EdgeGlow({ delayMs = 0 }: { delayMs?: number }) {
    return (
        <div className="turn-prompt-in pointer-events-none absolute inset-0" style={{ animationDelay: `${delayMs}ms` }}>
            <div
                className="turn-prompt-edge absolute inset-0 rounded-[inherit]"
                style={{ boxShadow: `inset 0 0 70px 14px rgba(${GREEN}, 0.5), inset 0 0 0 2px rgba(${GREEN}, 0.6)` }}
            />
        </div>
    );
}

function PromptChip({ delayMs = 0 }: { delayMs?: number }) {
    return (
        <div
            className="turn-prompt-rise pointer-events-none absolute bottom-1 left-1/2 whitespace-nowrap rounded-full border border-green-300/70 bg-green-950/90 px-3 py-1 text-xs text-green-50 shadow-lg"
            style={{ animationDelay: `${delayMs}ms` }}
        >
            <span className="font-semibold text-green-200">Your turn</span>
            <span className="text-green-100/80"> · pick a card, or Pass (Space)</span>
        </div>
    );
}

/** The prompt styles, quietest first. */
export const TURN_PROMPT_STYLES: readonly TurnPromptStyle[] = [
    {
        id: 'glow',
        name: 'Plaque Breath',
        summary: 'A soft green glow breathes behind the Your Turn plaque. Small and calm; easy to miss if you are not looking at the bar.',
        loudness: 1,
        layers: () => ({ behindPlaque: <PlaqueGlow /> }),
    },
    {
        id: 'escalate',
        name: 'Escalating',
        summary: 'Plaque Breath first; if still idle 8s later, the screen edges glow and a "Your turn" chip rises over the plaque. Gentle for most, loud for the truly AFK.',
        loudness: 2,
        layers: () => ({
            behindPlaque: <PlaqueGlow />,
            nearPlaque: <PromptChip delayMs={8000} />,
            screen: <EdgeGlow delayMs={8000} />,
        }),
    },
    {
        id: 'cards',
        name: 'Card Ripple',
        summary: 'Every few seconds a wave hops across your cards with a green glint. Points at what to do (pick a card) without covering anything.',
        loudness: 3,
        layers: () => ({
            cardClassName: 'turn-prompt-hop',
            cardStyle: cardRippleStyle,
        }),
    },
    {
        id: 'edges',
        name: 'Edge Glow',
        summary: 'The battle view edges pulse green. Caught in peripheral vision wherever you are looking; covers nothing in the middle.',
        loudness: 3,
        layers: () => ({ screen: <EdgeGlow /> }),
    },
    {
        id: 'unit',
        name: 'Unit Beacon',
        summary: 'A ring pulses and an arrow bobs over your hero with "Your move". Works for players watching the map, not the bar.',
        loudness: 4,
        layers: () => ({
            overUnit: (
                <>
                    <div
                        className="turn-prompt-ring pointer-events-none absolute left-1/2 top-1/2 h-16 w-16 rounded-full border-2"
                        style={{ borderColor: `rgba(${GREEN}, 0.9)` }}
                    />
                    <div className="turn-prompt-bob pointer-events-none absolute -top-14 left-1/2 flex flex-col items-center">
                        <span className="whitespace-nowrap rounded bg-green-950/90 px-2 py-0.5 text-xs font-semibold text-green-100">
                            Your move
                        </span>
                        <span className="text-lg leading-none text-green-300">▼</span>
                    </div>
                </>
            ),
        }),
    },
    {
        id: 'banner',
        name: 'Banner Sweep',
        summary: 'A "YOUR TURN" band sweeps across the middle of the screen, then drops into the plaque; repeats every 7s. Impossible to miss, the loudest.',
        loudness: 5,
        layers: () => ({
            screen: (
                <div
                    className="turn-prompt-sweep pointer-events-none absolute left-1/2 top-[40%] w-[70%] py-3 text-center text-3xl font-black uppercase tracking-[0.3em] text-green-50"
                    style={{
                        background: `linear-gradient(90deg, rgba(${GREEN},0) 0%, rgba(20,83,45,0.92) 20%, rgba(20,83,45,0.92) 80%, rgba(${GREEN},0) 100%)`,
                        textShadow: `0 0 12px rgba(${GREEN}, 0.9)`,
                    }}
                >
                    Your Turn
                </div>
            ),
        }),
    },
];

export function getTurnPromptStyle(id: string): TurnPromptStyle | undefined {
    return TURN_PROMPT_STYLES.find((s) => s.id === id);
}

/** One step of a {@link TurnPromptLadder}: its layers join the earlier steps' once quiet for `afterIdleMs`. */
export interface TurnPromptStage {
    id: string;
    name: string;
    afterIdleMs: number;
    layers: () => TurnPromptLayers;
}
export type TurnPromptLadder = readonly TurnPromptStage[];

/** Quiet time before the Card Ripple step. */
export const TURN_PROMPT_RIPPLE_AFTER_MS = 4000;
/** Card Ripple waves before the Edge Glow step. */
export const TURN_PROMPT_RIPPLES_BEFORE_EDGES = 2;

/**
 * The battle's turn prompt: the plaque breathes for the whole turn; after 4s with no input the cards ripple;
 * after two ripples with still no input the screen edges glow and a "Your turn" chip rises over the plaque.
 * Any input drops back to the plaque glow (after the shown step's minimum time) and restarts the count.
 */
export const BATTLE_TURN_PROMPT_LADDER: TurnPromptLadder = [
    { id: 'bar', name: 'Plaque Breath', afterIdleMs: 0, layers: () => ({ behindPlaque: <PlaqueGlow /> }) },
    {
        id: 'ripple',
        name: 'Card Ripple',
        afterIdleMs: TURN_PROMPT_RIPPLE_AFTER_MS,
        layers: () => ({ cardClassName: 'turn-prompt-hop', cardStyle: cardRippleStyle }),
    },
    {
        id: 'edges',
        name: 'Edge Glow + chip',
        afterIdleMs: TURN_PROMPT_RIPPLE_AFTER_MS + TURN_PROMPT_RIPPLES_BEFORE_EDGES * CARD_RIPPLE_CYCLE_MS,
        layers: () => ({ screen: <EdgeGlow />, nearPlaque: <PromptChip /> }),
    },
];

/** The thresholds to hand `useAttentionStage`. */
export function turnPromptThresholds(ladder: TurnPromptLadder): number[] {
    return ladder.map((s) => s.afterIdleMs);
}

/** The layers of every step up to `stage` (-1: none), merged slot by slot. */
export function turnPromptLayersAt(ladder: TurnPromptLadder, stage: number): TurnPromptLayers {
    const out: TurnPromptLayers = {};
    const nodeSlots = ['screen', 'behindPlaque', 'nearPlaque', 'overUnit'] as const;
    const classes: string[] = [];
    const styles: ((i: number) => React.CSSProperties)[] = [];
    ladder.slice(0, stage + 1).forEach((step) => {
        const l = step.layers();
        for (const slot of nodeSlots) {
            if (l[slot] == null) continue;
            out[slot] = (
                <>
                    {out[slot]}
                    <React.Fragment key={step.id}>{l[slot]}</React.Fragment>
                </>
            );
        }
        if (l.cardClassName) classes.push(l.cardClassName);
        if (l.cardStyle) styles.push(l.cardStyle);
    });
    if (classes.length > 0) out.cardClassName = classes.join(' ');
    if (styles.length > 0) out.cardStyle = (i) => Object.assign({}, ...styles.map((f) => f(i)));
    return out;
}

interface NearPlaqueHandoff {
    node: React.ReactNode;
    /** Takes over drawing the layer; returns the release. */
    claim: () => () => void;
}

const NearPlaqueContext = createContext<NearPlaqueHandoff | null>(null);

/**
 * For a plaque that stacks things above itself (the turn strip): with `take`, the frame stops drawing
 * `nearPlaque` and hands it over, so the chip joins that stack instead of covering it.
 */
export function useNearPlaqueHandoff(take: boolean): React.ReactNode {
    const handoff = useContext(NearPlaqueContext);
    const claim = handoff?.claim;
    useLayoutEffect(() => (take ? claim?.() : undefined), [take, claim]);
    return take ? handoff?.node : null;
}

/**
 * Wraps the turn plaque with the prompt's `behindPlaque` and `nearPlaque` layers. Always render it (with
 * empty layers when no prompt shows) so the plaque inside never remounts.
 */
export function TurnPromptPlaqueFrame({ layers, children }: { layers: TurnPromptLayers; children: React.ReactNode }) {
    const [claimed, setClaimed] = useState(false);
    const claim = useCallback(() => {
        setClaimed(true);
        return () => setClaimed(false);
    }, []);
    return (
        <div data-classname="TurnPromptPlaqueFrame" className="relative">
            {layers.behindPlaque}
            <div className="relative">
                <NearPlaqueContext.Provider value={{ node: layers.nearPlaque, claim }}>{children}</NearPlaqueContext.Provider>
            </div>
            {!claimed && <div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-0">{layers.nearPlaque}</div>}
        </div>
    );
}

/** The prompt's `screen` layer, filling its (positioned) parent; draws nothing when empty. */
export function TurnPromptScreenLayer({ layers, className = '' }: { layers: TurnPromptLayers; className?: string }) {
    if (layers.screen == null) return null;
    return <div className={`pointer-events-none absolute inset-0 rounded-[inherit] ${className}`}>{layers.screen}</div>;
}
