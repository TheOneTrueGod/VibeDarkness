/**
 * Effect / emitter time domain override.
 *
 * Effects and emitters ignore tempo and world pace by default (`'wall'`). They may opt in:
 * - `'wall'`  : ignores tempo and world pace; follows only the battle's base pace (at 1, one unit of effect
 *               time per render frame / tick).
 * - `'world'` : effect time runs at `engine.worldPace` (slow-mo lengthens it, Time Stop pauses it).
 * - `'owner'` : effect time runs at the owner actor's step rate (`timeManager.getStepRate(owner, tempo)`).
 *
 * See `game/time/AGENTS.md` and `game/effects/AGENTS.md`.
 */

import type { EngineContext } from '../EngineContext';

export type EffectTimeDomain = 'wall' | 'world' | 'owner';

/**
 * Hook for per-actor tempo. Until unit tempo is wired through here it may be omitted (tempo 1).
 * Return the actor's current tempo (e.g. `getActorTempo(unit, engine)`); the Time Stop / world pace
 * part is applied by `TimeManager.getStepRate`.
 */
export type OwnerTempoResolver = (ownerId: string) => number;

/**
 * Multiplier applied to an effect's/emitter's elapsed time this step.
 * The base pace for `'wall'` (and undefined): exactly 1 at normal speed. `'world'` and `'owner'` already
 * include the base pace through world pace / the step rate.
 * `'owner'` with no resolvable owner id falls back to world pace.
 */
export function resolveTimeDomainRate(
    domain: EffectTimeDomain | undefined,
    ownerId: string | undefined,
    ctx: Pick<EngineContext, 'worldPace' | 'timeManager'>,
    tempoResolver?: OwnerTempoResolver,
): number {
    if (domain === undefined || domain === 'wall') return ctx.timeManager?.basePace ?? 1;
    if (domain === 'world' || !ownerId || !ctx.timeManager) return ctx.worldPace;
    return ctx.timeManager.getStepRate({ id: ownerId }, tempoResolver ? tempoResolver(ownerId) : 1);
}
