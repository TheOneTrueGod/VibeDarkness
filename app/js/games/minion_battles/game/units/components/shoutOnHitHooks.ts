/**
 * `shoutOnHit` component hooks (rules in `shoutOnHit.ts`) and the shout-provider registry. `tick` runs once per
 * simulation tick in the nest phase and shouts once per hit since the last one; `onDeath` shouts for the killing hit
 * and any other hit of that tick.
 */

import type { EngineContext } from '../../EngineContext';
import type { Unit } from '../Unit';
import type { UnitComponentHooks } from './unitComponentHooks';
import { getBattleVariable } from '../../battleVariables';
import { spawnShoutVfx, type ShoutContent, type ShoutStyle } from '../../shouts/shoutVfx';
import {
    LOOP_SEQUENCE_SHOUT_PROVIDER,
    peekShoutOnHitState,
    shoutOnHitOptionsOf,
    type ShoutOnHitOptions,
    type ShoutOnHitState,
} from './shoutOnHit';

/** Least seconds between two shouts of one unit, so a flurry of hits can still be read. */
export const SHOUT_SPACING_SEC = 0.7;

/** What to shout for a unit's hit number `hitIndex` (0 = its first), or null for nothing. */
export type ShoutProvider = (
    unit: Unit,
    hitIndex: number,
    engine: EngineContext,
) => { content: ShoutContent; style: ShoutStyle } | null;

const SHOUT_PROVIDERS = new Map<string, ShoutProvider>();

/** Register a shout provider. Returns an unregister function (for tests). Re-registering an id replaces it. */
export function registerShoutProvider(id: string, provider: ShoutProvider): () => void {
    SHOUT_PROVIDERS.set(id, provider);
    return () => {
        if (SHOUT_PROVIDERS.get(id) === provider) SHOUT_PROVIDERS.delete(id);
    };
}

const DEFAULT_SHOUT_STYLE: ShoutStyle = { color: 0xffffff, glow: 0x000000 };
/** Longest sequence read, as a stop for a malformed one. */
const MAX_SEQUENCE_LENGTH = 32;

/** The symbols in `<prefix>_0`, `<prefix>_1`, ... up to the first unset (0) one. */
export function readShoutSequence(engine: EngineContext, prefix: string): number[] {
    const symbols: number[] = [];
    while (symbols.length < MAX_SEQUENCE_LENGTH) {
        const symbol = getBattleVariable(engine, `${prefix}_${symbols.length}`);
        if (symbol <= 0) break;
        symbols.push(symbol);
    }
    return symbols;
}

/** Consecutive symbols of a looped sequence, from a place in the loop each unit rolls once. */
registerShoutProvider(LOOP_SEQUENCE_SHOUT_PROVIDER, (unit, hitIndex, engine) => {
    const options = shoutOnHitOptionsOf(unit);
    const state = peekShoutOnHitState(unit);
    if (!options || !state) return null;
    const style = options.style ?? DEFAULT_SHOUT_STYLE;
    const symbols = options.sequenceVariable ? readShoutSequence(engine, options.sequenceVariable) : [];
    if (symbols.length === 0) {
        return options.emptyText ? { content: { kind: 'text', text: options.emptyText }, style } : null;
    }
    // Picked from the high bits: the engine RNG's low bits repeat in short cycles.
    state.startRoll ??= engine.generateRandomInteger(0, 0xffff);
    const start = Math.floor((state.startRoll / 0x10000) * symbols.length);
    return { content: { kind: 'rune', symbol: symbols[(start + hitIndex) % symbols.length]! }, style };
});

/** Shout for every hit since `state.lastHp`, and account for them. */
function shoutForHits(unit: Unit, state: ShoutOnHitState, options: ShoutOnHitOptions, engine: EngineContext): void {
    const lost = (state.lastHp ?? unit.maxHp) - unit.hp;
    state.lastHp = unit.hp;
    if (lost <= 0) return;
    const provider = SHOUT_PROVIDERS.get(options.provider);
    if (!provider) console.warn(`[shoutOnHit] unknown shout provider "${options.provider}"`);
    const hits = Math.max(1, Math.round(lost));
    for (let i = 0; i < hits; i++) {
        const shout = provider?.(unit, state.hits, engine);
        state.hits++;
        if (!shout) continue;
        const at = Math.max(engine.gameTime, state.nextShoutAt);
        state.nextShoutAt = at + SHOUT_SPACING_SEC;
        spawnShoutVfx(engine, unit, shout.content, shout.style, at - engine.gameTime);
    }
}

export const SHOUT_ON_HIT_HOOKS: UnitComponentHooks = {
    tick(ctx) {
        for (const unit of [...ctx.units]) {
            const state = peekShoutOnHitState(unit);
            const options = state ? shoutOnHitOptionsOf(unit) : undefined;
            // A dead unit's last hits were shouted by `onDeath`.
            if (!state || !options || !unit.isAlive()) continue;
            shoutForHits(unit, state, options, ctx.engine);
        }
    },
    onDeath(unit, ctx) {
        const state = peekShoutOnHitState(unit);
        const options = shoutOnHitOptionsOf(unit);
        if (state && options) shoutForHits(unit, state, options, ctx.engine);
    },
};
