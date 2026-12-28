/** Real time mode: which physical key (`KeyboardEvent.code`) does what. */
import type { AbilityBarSection } from '../../abilities/abilitySources';

export type WalkKey = 'up' | 'down' | 'left' | 'right';

export type RealtimeKeyAction =
    | { kind: 'steer'; walk: WalkKey }
    /** `place` is the card's place within its section of the bottom bar, 0 first. */
    | { kind: 'card'; section: AbilityBarSection; place: number }
    | { kind: 'pause' }
    | { kind: 'cancel' };

/**
 * Key badges by section and place. Each section has keys of its own, so what a hero carries in one never moves the
 * keys of another. The number row runs past the five picked powers for the ones a core adds.
 */
export const REALTIME_CARD_KEY_LABELS: Readonly<Record<AbilityBarSection, readonly string[]>> = {
    weapon: ['Q', 'Z', 'X', 'C'],
    power: ['1', '2', '3', '4', '5', '6', '7', '8', '9'],
    utility: ['E', 'R'],
};

const codeOf = (label: string): string => (/\d/.test(label) ? `Digit${label}` : `Key${label}`);

const CARD_ACTIONS = (Object.keys(REALTIME_CARD_KEY_LABELS) as AbilityBarSection[]).flatMap((section) =>
    REALTIME_CARD_KEY_LABELS[section].map((label, place): [string, RealtimeKeyAction] => [
        codeOf(label),
        { kind: 'card', section, place },
    ]),
);

const ACTIONS: ReadonlyMap<string, RealtimeKeyAction> = new Map<string, RealtimeKeyAction>([
    ['KeyW', { kind: 'steer', walk: 'up' }],
    ['KeyS', { kind: 'steer', walk: 'down' }],
    ['KeyA', { kind: 'steer', walk: 'left' }],
    ['KeyD', { kind: 'steer', walk: 'right' }],
    ['Space', { kind: 'pause' }],
    ['Escape', { kind: 'cancel' }],
    ...CARD_ACTIONS,
]);

/** The action of a key press; null for unbound keys and Ctrl / Alt / Cmd combinations (the browser's). */
export function getRealtimeKeyAction(event: {
    code: string;
    ctrlKey?: boolean;
    altKey?: boolean;
    metaKey?: boolean;
}): RealtimeKeyAction | null {
    if (event.ctrlKey || event.altKey || event.metaKey) return null;
    return ACTIONS.get(event.code) ?? null;
}
