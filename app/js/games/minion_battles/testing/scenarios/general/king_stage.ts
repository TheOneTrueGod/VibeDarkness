/** What the Fallen King's scenarios share: the king without his script. He does nothing but what a scenario orders. */
// First: the ability files need the registry to be loaded before them.
import '../../../abilities/AbilityRegistry';
import { grantAbilityUses } from '../../../abilities/abilityUses';
import type { Point } from '../../../abilities/strikeShapes';
import type { GameEngine } from '../../../game/GameEngine';
import type { Unit } from '../../../game/units/Unit';
import { tickAt } from './jailor_yard';

export const KING_SCENARIO_SECTION = 'Fallen King';

export function spawnKing(engine: GameEngine, characterId: string, at: Point): Unit {
    const [king] = engine.spawnUnit(
        {
            characterId,
            name: 'The Fallen King',
            hp: 50,
            speed: 0,
            abilities: [],
            teamId: 'enemy',
            unitAITreeId: 'boundFixture',
            placement: { kind: 'fixedWorld', x: at.x, y: at.y },
        },
        'initialGameSpawn',
    );
    return king!;
}

/** The king casts `abilityId` at world second `at`. */
export function orderKing(engine: GameEngine, king: Unit, at: number, abilityId: string, target?: Unit): void {
    grantAbilityUses(king, abilityId, 1);
    engine.state.orderMgr.queueOrder(tickAt(at), {
        unitId: king.id,
        abilityId,
        targets: target ? [{ type: 'unit', unitId: target.id }] : [],
    });
}
