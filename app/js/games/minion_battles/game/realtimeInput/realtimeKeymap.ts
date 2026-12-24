/** Real time mode: which physical key (`KeyboardEvent.code`) does what. */

export type WalkKey = 'up' | 'down' | 'left' | 'right';

export type RealtimeKeyAction =
    | { kind: 'steer'; walk: WalkKey }
    /** `index` is the card's place in the ability row, 0 first. */
    | { kind: 'card'; index: number }
    | { kind: 'pause' }
    | { kind: 'cancel' };

const CARD_KEYS: readonly { code: string; label: string }[] = [
    { code: 'KeyQ', label: 'Q' },
    { code: 'Digit1', label: '1' },
    { code: 'Digit2', label: '2' },
    { code: 'Digit3', label: '3' },
    { code: 'Digit4', label: '4' },
    { code: 'KeyE', label: 'E' },
    { code: 'KeyR', label: 'R' },
];

/** Key badge for each card slot, in ability-row order. */
export const REALTIME_CARD_KEY_LABELS: readonly string[] = CARD_KEYS.map((k) => k.label);

const ACTIONS: ReadonlyMap<string, RealtimeKeyAction> = new Map<string, RealtimeKeyAction>([
    ['KeyW', { kind: 'steer', walk: 'up' }],
    ['KeyS', { kind: 'steer', walk: 'down' }],
    ['KeyA', { kind: 'steer', walk: 'left' }],
    ['KeyD', { kind: 'steer', walk: 'right' }],
    ['Space', { kind: 'pause' }],
    ['Escape', { kind: 'cancel' }],
    ...CARD_KEYS.map((k, index): [string, RealtimeKeyAction] => [k.code, { kind: 'card', index }]),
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
