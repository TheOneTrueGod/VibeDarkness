/**
 * Target pool: which units a select step may pick from, before its hitbox looks at them.
 *
 * Two tags on `SelectTargetDef` decide it:
 * - `targetLife`: `'living'` (default), `'corpse'` or `'any'`. Corpses are not in `engine.units`
 *   (`game/units/corpses.ts`), so only a step that asks for them ever sees one.
 * - `targetPlayers`: `'any'` (default), `'player'` or `'nonPlayer'` (player characters, not their pets).
 *
 * The click and the targeting preview both build their pool here, so what is highlighted is what is picked.
 */
import type { Unit } from '../game/units/Unit';
import { PLAYER_CHARACTER_ID } from '../game/units/unit_defs/unitDef';
import type { SelectTargetDef } from './timingTargetDef';

/** Whether a select step picks the living, the dead, or both. */
export type TargetLife = 'living' | 'corpse' | 'any';

/** Whether a select step picks player characters, everyone else, or both. */
export type TargetPlayers = 'any' | 'player' | 'nonPlayer';

export interface TargetPoolEngine {
    units: readonly Unit[];
    /** Omitted by test stubs: no corpses. */
    getCorpses?(): readonly { unit: Unit }[];
}

type TargetPoolRules = Pick<SelectTargetDef, 'targetLife' | 'targetPlayers' | 'requireCharacterIds'>;

/** Whether `unit` passes a step's `targetPlayers` tag. */
export function matchesTargetPlayers(unit: Pick<Unit, 'characterId'>, targetPlayers: TargetPlayers = 'any'): boolean {
    if (targetPlayers === 'any') return true;
    return (unit.characterId === PLAYER_CHARACTER_ID) === (targetPlayers === 'player');
}

/**
 * A corpse as hitboxes and previews need to see it: the same unit (id, place, size), counted as alive and
 * targetable so every hitbox works on it unchanged. For picking only: read the real one with `engine.getCorpse`.
 */
function corpseStandIn(corpse: Unit): Unit {
    const standIn = Object.create(corpse) as Unit;
    standIn.isAlive = () => true;
    standIn.isUntargetable = () => false;
    return standIn;
}

/**
 * Units a select step may pick from: never Intangible ones. The rules narrow the pool before the hitbox picks its
 * nearest unit, so a unit that could never be picked cannot steal the click from one that can.
 */
export function selectTargetPool(engine: TargetPoolEngine, rules: TargetPoolRules): Unit[] {
    const life = rules.targetLife ?? 'living';
    const { targetPlayers, requireCharacterIds } = rules;
    const pool = life === 'corpse' ? [] : [...engine.units];
    if (life !== 'living') {
        for (const { unit } of engine.getCorpses?.() ?? []) pool.push(corpseStandIn(unit));
    }
    return pool.filter(
        (u) =>
            !u.isUntargetable() &&
            matchesTargetPlayers(u, targetPlayers) &&
            (!requireCharacterIds || requireCharacterIds.includes(u.characterId)),
    );
}
