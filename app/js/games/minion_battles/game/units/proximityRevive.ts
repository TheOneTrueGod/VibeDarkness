/**
 * Proximity revive: a corpse whose def has `proximityRevive` fills a bar (`CorpseRecord.reviveProgress`) while a
 * living ally player stands by it, and loses it while nobody does. A full bar revives it through
 * `engine.reviveCorpse`, credited to the nearest helper. Drawn by `CorpseRenderer`.
 *
 * Runs once per simulation tick on world time, so it holds during a pause plane.
 */
import type { EngineContext } from '../EngineContext';
import { areAllies } from '../teams';
import type { ProximityReviveDef } from './proximityReviveDef';
import type { Unit } from './Unit';
import { isCloneUnit } from './unitTag';
import { getProximityReviveDef, PLAYER_CHARACTER_ID } from './unit_defs/unitDef';

/** Absorbs float drift, so a full fill takes exactly its number of ticks. */
const FULL = 1 - 1e-6;

export function tickProximityRevives(engine: EngineContext, worldDt: number): void {
    // A copy: reviving takes the record out of the live list.
    for (const record of [...engine.getCorpses()]) {
        const def = getProximityReviveDef(record.unit.characterId);
        if (!def) continue;
        const helper = nearestHelper(engine, record.unit, def);
        const change = helper ? worldDt / def.fillSeconds : -worldDt / def.drainSeconds;
        record.reviveProgress = Math.max(0, Math.min(1, record.reviveProgress + change));
        if (helper && record.reviveProgress >= FULL) {
            engine.reviveCorpse(record.unit.id, { hp: def.hp, sourceUnitId: helper.id });
        }
    }
}

/** The nearest living ally player in reach; equal distances go to the lower id, so every client agrees. */
function nearestHelper(engine: EngineContext, corpse: Unit, def: ProximityReviveDef): Unit | null {
    let best: Unit | null = null;
    let bestDist = def.radiusPx;
    for (const u of engine.units) {
        if (u.characterId !== PLAYER_CHARACTER_ID || !u.isAlive() || isCloneUnit(u)) continue;
        if (!areAllies(u.teamId, corpse.teamId)) continue;
        const dist = Math.hypot(u.x - corpse.x, u.y - corpse.y);
        if (dist > bestDist || (best && dist === bestDist && u.id > best.id)) continue;
        best = u;
        bestDist = dist;
    }
    return best;
}
