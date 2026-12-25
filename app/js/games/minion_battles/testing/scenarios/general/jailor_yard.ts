/**
 * The scene the Jailor scenarios share: a yard with bars on an empty map, and the Jailor in it without his attack
 * script. He does nothing but what a scenario orders, so each scenario is about one attack.
 */
// First: the ability files need the registry to be loaded before them.
import '../../../abilities/AbilityRegistry';
import type { ResolvedTarget } from '../../../game/types';
import type { GameEngine } from '../../../game/GameEngine';
import type { Unit } from '../../../game/units/Unit';
import { grantAbilityUses } from '../../../abilities/abilityUses';
import type { Point } from '../../../abilities/strikeShapes';
import { JAILOR_CHARACTER_ID, JAILOR_YARD_AREA_ID } from '../../../card_defs/19_enemy_jailor/jailorConstants';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { TerrainType } from '../../../terrain/TerrainType';
import { buildTinyBattleEngine, TINY_BATTLE_PLAYER_ID } from '../../harness/buildTinyBattleEngine';

export const JAILOR_SCENARIO_SECTION = 'Jailor';

const GRID = 24;
const YARD = { col: 3, row: 3, cols: 18, rows: 18 };
/** The middle of the yard. */
export const YARD_MIDDLE: Point = { x: (YARD.col + YARD.cols / 2) * CELL_SIZE, y: (YARD.row + YARD.rows / 2) * CELL_SIZE };

export const tickAt = (seconds: number): number => Math.max(1, Math.round(seconds * 60));

export function buildYard(jailorAt: Point): { engine: GameEngine; jailor: Unit } {
    const engine = buildTinyBattleEngine({ gridW: GRID, gridH: GRID, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: false });
    engine.enemyScalingPlayerCount = 1;
    const [jailor] = engine.spawnUnit(
        {
            characterId: JAILOR_CHARACTER_ID,
            name: 'The Jailor',
            hp: 600,
            speed: 0,
            abilities: [],
            teamId: 'enemy',
            unitAITreeId: 'boundFixture',
            placement: { kind: 'fixedWorld', x: jailorAt.x, y: jailorAt.y },
        },
        'initialGameSpawn',
    );
    engine.directorManager.add({
        type: 'closingArea',
        id: JAILOR_YARD_AREA_ID,
        area: YARD,
        ownerCharacterId: JAILOR_CHARACTER_ID,
        steps: [],
        closeSeconds: 1,
        sealTerrain: TerrainType.SealedFloor,
    });
    return { engine, jailor: jailor! };
}

/** The Jailor casts `abilityId` at world second `at`. */
export function orderJailor(engine: GameEngine, jailor: Unit, at: number, abilityId: string, target?: Unit): void {
    grantAbilityUses(jailor, abilityId, 1);
    const targets: ResolvedTarget[] = target ? [{ type: 'unit', unitId: target.id }] : [];
    engine.state.orderMgr.queueOrder(tickAt(at), { unitId: jailor.id, abilityId, targets });
}

/** The hero sets off for a spot at world second `at`, in a straight line, and walks until they are there. */
export function orderWalk(engine: GameEngine, hero: Unit, at: number, to: Point): void {
    engine.state.orderMgr.queueOrder(tickAt(at), {
        unitId: hero.id,
        abilityId: 'wait',
        abilityMode: 'far',
        targets: [],
        movePath: [{ col: Math.floor(to.x / CELL_SIZE), row: Math.floor(to.y / CELL_SIZE) }],
        moveTargetPixel: to,
        endTurn: true,
    });
}
