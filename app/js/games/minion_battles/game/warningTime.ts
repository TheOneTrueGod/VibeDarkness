/**
 * How long a hazard of the map (a trap in a wall, a bell) warns before it goes off. Turn based and real time run the
 * same clocks, but a player who cannot stop to think gets half as much warning again.
 *
 * For hazards only: what a unit casts is as long in both modes.
 */

import { DEFAULT_BATTLE_RULES, type BattleRules } from './battleRules';

/** Share of the turn based warning a hazard gives in real time. */
export const REAL_TIME_WARNING_FACTOR = 1.5;

/** World seconds of warning in this battle, for a hazard that warns `seconds` in turn based. */
export function warningSeconds(engine: { readonly battleRules?: BattleRules }, seconds: number): number {
    const { realTime } = engine.battleRules ?? DEFAULT_BATTLE_RULES;
    return realTime ? seconds * REAL_TIME_WARNING_FACTOR : seconds;
}
