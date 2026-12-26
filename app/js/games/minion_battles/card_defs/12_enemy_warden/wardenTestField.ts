/** Test only: an open field with heroes and a Warden on it, shared by the tests of this folder. */

// AbilityRegistry first (avoids the CastBehaviours import cycle).
import { getAbility } from '../../abilities/AbilityRegistry';
import { grantAbilityUses } from '../../abilities/abilityUses';
import type { Point } from '../../abilities/strikeShapes';
import type { GameEngine } from '../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../game/GameObject';
import { createUnitFromSpawnConfig } from '../../game/units';
import { chainOn } from '../../game/units/components/chainBind';
import type { Unit } from '../../game/units/Unit';
import { executeUnitAbility } from '../../game/units/unitAbilityLifecycle';
import type { EnemySpawnDef } from '../../storylines/types';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../testing/runner/SimulationRunner';
import { GAOL_STAKE_CHARACTER_ID } from '../19_enemy_jailor/jailorConstants';

export const GRID_COLS = 30;
const GRID_ROWS = 12;
/** The middle of a row of tiles, so a line along it runs through the middle of each. */
export const ROW = 6;
export const ROW_Y = (ROW + 0.5) * CELL_SIZE;
/** Enough to be past the tick a window opens or closes on, and past a hit's freeze. */
export const A_MOMENT = 0.3;

const engines: GameEngine[] = [];

/** For `afterEach`. */
export function clearFields(): void {
    for (const engine of engines.splice(0)) engine.destroy();
}

export function field(): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = buildTinyBattleEngine({ gridW: GRID_COLS, gridH: GRID_ROWS, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    return engine;
}

/** Hard to kill, so a test can watch several rounds. */
export function addHero(engine: GameEngine, at: Point, playerId = TINY_BATTLE_PLAYER_ID): Unit {
    const hero = spawnTinyPlayerUnit(engine, { playerId, x: at.x, y: at.y, abilities: [] });
    hero.maxHp = 5000;
    hero.hp = hero.maxHp;
    return hero;
}

export function addEnemy(engine: GameEngine, def: EnemySpawnDef, at: Point): Unit {
    const enemy = createUnitFromSpawnConfig({ ...def, x: at.x, y: at.y, ownerId: 'ai' }, engine.eventBus, engine);
    engine.addUnit(enemy, 'initialGameSpawn');
    return enemy;
}

export function step(engine: GameEngine, seconds: number, each?: () => void): void {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
        each?.();
    }
}

export function cast(engine: GameEngine, caster: Unit, abilityId: string, target: Unit): void {
    grantAbilityUses(caster, abilityId, 1);
    executeUnitAbility(caster, getAbility(abilityId)!, [{ type: 'unit', unitId: target.id }], engine);
}

export interface Cast {
    abilityId: string;
    targetId: string | undefined;
    time: number;
}

export function recordCasts(engine: GameEngine, casterId: string): Cast[] {
    const casts: Cast[] = [];
    engine.eventBus.on('ability_used', ({ unitId, abilityId }) => {
        if (unitId !== casterId) return;
        const active = engine.getUnit(casterId)?.activeAbilities.find((a) => a.abilityId === abilityId);
        casts.push({ abilityId, targetId: active?.targets[0]?.unitId, time: engine.gameTime });
    });
    return casts;
}

export const stakes = (engine: GameEngine): Unit[] =>
    engine.units.filter((u) => u.characterId === GAOL_STAKE_CHARACTER_ID && u.isAlive());
export const chained = (heroes: readonly Unit[]): Unit[] => heroes.filter((hero) => chainOn(hero) !== null);
