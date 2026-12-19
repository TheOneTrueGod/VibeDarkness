import { Effect } from './Effect';

/** The ring of light where a unit comes back to life. Spawned on every `unit_revived`. */
export function createRevivePulse(x: number, y: number): Effect {
    return new Effect({ x, y, duration: 0.6, effectType: 'Pulse', effectData: { colors: [0xfffbe6, 0xffe066, 0xffffff] } });
}
