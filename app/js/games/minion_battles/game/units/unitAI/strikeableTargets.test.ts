/** Who the AI goes for when some of its attacks cannot hit everybody: a husk (its one attack is a grab) and a nest. */
import { afterEach, describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import '../../../abilities/AbilityRegistry';
import { HUSK_GRASP_ABILITY_ID } from '../../../card_defs/11_enemy_husk/1101_HuskGrasp/1101Ability';
import { DISEASE_CLOUD_ABILITY_ID } from '../../../card_defs/11_enemy_husk/1103_DiseaseCloud/1103Ability';
import { ENEMY_HUSK } from '../../../constants/enemyConstants';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import type { GameEngine } from '../../GameEngine';
import { LANTERNITE_NEST_CHARACTER_ID } from '../../lanternite/lanterniteIds';
import { createUnitFromSpawnConfig } from '../index';
import { spawnScaledEnemy } from '../spawning/spawnScaledEnemy';
import type { Unit } from '../Unit';
import { addUnitTag, UnitTag } from '../unitTag';
import { findEnemies, pickBestAbility } from './utils';
import type { AIContext } from './types';

const ROW_Y = 240;
/** An attack that hits whatever it touches. */
const PLAIN_ATTACK_ID = '0001';

let engine: GameEngine | null = null;
afterEach(() => {
    engine?.destroy();
    engine = null;
});

function field(): GameEngine {
    engine = buildTinyBattleEngine({ gridW: 30, gridH: 12, localPlayerId: TINY_BATTLE_PLAYER_ID });
    return engine;
}

function addNest(eng: GameEngine): Unit {
    const nest = createUnitFromSpawnConfig(
        { characterId: LANTERNITE_NEST_CHARACTER_ID, name: 'Nest', x: 260, y: ROW_Y, teamId: 'player', ownerId: 'ai', abilities: [] },
        eng.eventBus,
        eng,
    );
    eng.addUnit(nest, 'initialGameSpawn');
    return nest;
}

const addHusk = (eng: GameEngine, abilities: string[] = ENEMY_HUSK.abilities): Unit =>
    spawnScaledEnemy(eng, { ...ENEMY_HUSK, abilities }, { x: 200, y: ROW_Y }, { spawnSource: 'initialGameSpawn' })!;
const addHero = (eng: GameEngine, x: number): Unit =>
    spawnTinyPlayerUnit(eng, { playerId: TINY_BATTLE_PLAYER_ID, x, y: ROW_Y, abilities: [] });

function step(eng: GameEngine, seconds: number, eachTick?: () => void): void {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
        resolveParallelOrderPause(eng);
        eng.stepSimulationFixedTicks(1);
        eachTick?.();
    }
}

describe('who a husk goes for', () => {
    it('walks past a nest it cannot grab, to the hero behind it', () => {
        const eng = field();
        const husk = addHusk(eng);
        const nest = addNest(eng);
        const hero = addHero(eng, 700);
        const hunted = new Set<string>();
        step(eng, 20, () => {
            if (husk.aiContext.targetUnitId) hunted.add(husk.aiContext.targetUnitId);
        });
        expect([...hunted]).toEqual([hero.id]);
        expect(nest.hp).toBe(nest.maxHp);
        expect(hero.hp).toBeLessThan(hero.maxHp);
    });
});

describe('who an enemy may go for', () => {
    const idsFor = (unit: Unit, eng: GameEngine): string[] => findEnemies(unit, eng.units).map((u) => u.id);

    it('is everybody at least one of its attacks can hit', () => {
        const eng = field();
        const nest = addNest(eng);
        const hero = addHero(eng, 700);
        const grabber = addHusk(eng);
        const slinger = addHusk(eng, [HUSK_GRASP_ABILITY_ID, PLAIN_ATTACK_ID]);
        expect(idsFor(grabber, eng)).toEqual([hero.id]);
        expect(idsFor(slinger, eng)).toEqual([nest.id, hero.id]);
    });

    it('goes by what the attack can do, not by what the target is', () => {
        const eng = field();
        const hero = addHero(eng, 300);
        const husk = addHusk(eng);
        expect(idsFor(husk, eng)).toEqual([hero.id]);
        addUnitTag(hero, UnitTag.CcImmune);
        expect(idsFor(husk, eng)).toEqual([]);
    });

    it('is everybody for a unit with no attack that hits anyone', () => {
        const eng = field();
        const nest = addNest(eng);
        const hero = addHero(eng, 700);
        expect(idsFor(addHusk(eng, []), eng)).toEqual([nest.id, hero.id]);
        expect(idsFor(addHusk(eng, [DISEASE_CLOUD_ABILITY_ID]), eng)).toEqual([nest.id, hero.id]);
    });

    it('never aims an attack at somebody only its other attacks can hit', () => {
        const eng = field();
        const nest = addNest(eng);
        const context = {
            gameTime: 0,
            gameTick: 0,
            hasLineOfSight: () => true,
            generateRandomInteger: (min: number) => min,
        } as unknown as AIContext;
        const pick = (abilities: string[]) => pickBestAbility(addHusk(eng, abilities), [nest], context)?.ability.id;
        expect(pick([HUSK_GRASP_ABILITY_ID])).toBeUndefined();
        expect(pick([HUSK_GRASP_ABILITY_ID, PLAIN_ATTACK_ID])).toBe(PLAIN_ATTACK_ID);
    });
});
