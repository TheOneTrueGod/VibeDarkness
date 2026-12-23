/**
 * Command cadence: a boss that fights through its bound units (`boundUnits.ts`) by ordering them one at a time. Each
 * order goes to the next unit in turn, with a gap between orders that runs from `gapSeconds.start` at full HP to
 * `gapSeconds.end` as its HP runs out, so the units' attacks start to overlap toward the end of the fight.
 *
 * - Units take turns in engine order. One still busy is passed over; when all are busy the order waits.
 * - Attacks come from a shuffled bag of `abilityIds`: each is used once before any repeats. An aimed attack that cannot
 *   reach its target from that unit stays in the bag for another one.
 * - Targets take turns among the enemies the boss can see.
 * - The gap runs on world time. `restartCommandCadence` starts it afresh, for a boss move that takes all its units.
 *
 * State is plain JSON on the boss's AI context.
 */

import { getAbility } from '../../../abilities/AbilityRegistry';
import { grantAbilityUses } from '../../../abilities/abilityUses';
import type { ResolvedTarget } from '../../types';
import { getBoundUnits } from '../boundUnits';
import type { Unit } from '../Unit';
import { buildRotationQueue } from './abilityRotation';
import type { AIContext } from './types';

export interface CommandCadenceDef {
    /** Character id of the bound units it commands. */
    characterId: string;
    /** Attacks it orders, each cast by the unit itself. */
    abilityIds: readonly string[];
    gapSeconds: { start: number; end: number };
}

export interface CommandCadenceState {
    /** Game time of the next order. Unset: a full gap starts on the next tick. */
    commandNextAt?: number;
    /** Unit that got the last order. */
    commandLastUnitId?: string;
    /** Attacks left before the bag is refilled. */
    commandBag?: string[];
    /** Orders given so far (whose turn it is to be targeted). */
    commandCount?: number;
}

/** Seconds between orders at the commander's current HP. */
export function commandGapSeconds(commander: Pick<Unit, 'hp' | 'maxHp'>, def: CommandCadenceDef): number {
    const left = commander.maxHp > 0 ? Math.max(0, Math.min(1, commander.hp / commander.maxHp)) : 0;
    return def.gapSeconds.end + (def.gapSeconds.start - def.gapSeconds.end) * left;
}

export function restartCommandCadence(state: CommandCadenceState): void {
    state.commandNextAt = undefined;
}

/** The first free unit after the one that acted last, in engine order. */
function nextFreeUnit(units: readonly Unit[], lastId: string | undefined, context: AIContext): Unit | undefined {
    const start = units.findIndex((u) => u.id === lastId) + 1;
    return [...units.slice(start), ...units.slice(0, start)].find(
        (u) => u.activeAbilities.length === 0 && !context.hasPendingOrderForUnit?.(u.id),
    );
}

function isAimed(abilityId: string): boolean {
    return (getAbility(abilityId)?.targets?.length ?? 0) > 0;
}

function canReach(abilityId: string, unit: Unit, target: Unit): boolean {
    const ability = getAbility(abilityId);
    if (!ability) return false;
    return (
        !isAimed(abilityId) ||
        Math.hypot(target.x - unit.x, target.y - unit.y) <= (ability.getRange?.(unit)?.maxRange ?? Infinity)
    );
}

/** Give the next order if it is time and a unit is free. Call every tick the commander is free to act. */
export function tickCommandCadence(
    commander: Unit,
    context: AIContext,
    enemies: readonly Unit[],
    state: CommandCadenceState,
    def: CommandCadenceDef,
): Unit | null {
    if (enemies.length === 0) return null;
    state.commandNextAt ??= context.gameTime + commandGapSeconds(commander, def);
    if (context.gameTime < state.commandNextAt) return null;

    const unit = nextFreeUnit(
        getBoundUnits(context.getUnits(), commander, def.characterId),
        state.commandLastUnitId,
        context,
    );
    if (!unit) return null;

    const count = state.commandCount ?? 0;
    const target = [...enemies].sort((a, b) => (a.id < b.id ? -1 : 1))[count % enemies.length]!;
    let bag = state.commandBag ?? [];
    if (!bag.some((id) => canReach(id, unit, target))) {
        bag = [...bag, ...buildRotationQueue([{ anyOrder: def.abilityIds }], (a, b) => context.generateRandomInteger(a, b))];
    }
    const abilityId = bag.find((id) => canReach(id, unit, target));
    if (!abilityId) return null;
    // An attack left over from the last bag is not doubled by the refill.
    const rest = bag.filter((id, i) => i !== bag.indexOf(abilityId) && bag.indexOf(id) === i);

    const targets: ResolvedTarget[] = isAimed(abilityId) ? [{ type: 'unit', unitId: target.id }] : [];
    grantAbilityUses(unit, abilityId, 1);
    context.queueOrder(context.gameTick + 1, { unitId: unit.id, abilityId, targets });
    state.commandBag = rest;
    state.commandCount = count + 1;
    state.commandLastUnitId = unit.id;
    state.commandNextAt = context.gameTime + commandGapSeconds(commander, def);
    return unit;
}
