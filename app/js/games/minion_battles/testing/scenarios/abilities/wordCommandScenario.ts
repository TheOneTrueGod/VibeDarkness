/**
 * Word: Command (0807) through the real order path: the caster speaks at a Lanternite Nest, three shielded bound
 * Lanternites appear, the caster walks right and they trail behind (to the left), and they strike an enemy in
 * reach no more than once each quarter round within the first round.
 */

import type { ScenarioDefinition } from '../../types';
import {
    buildTinyBattleEngine,
    MOVE_ONLY_ABILITY_ID,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../harness/buildTinyBattleEngine';
import { createTargetDummyAtWorld } from '../../fixtures/targetDummies';
import { createUnitFromSpawnConfig } from '../../../game/units/index';
import { peekPetState } from '../../../game/units/components/petComponent';
import { SHIELD_BUFF_TYPE } from '../../../buffs/ShieldBuff';
import { Light } from '../../../resources/Light';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { ROUND_DURATION } from '../../../game/gameConstants';
import type { GameEngine } from '../../../game/GameEngine';
import type { Unit } from '../../../game/units/Unit';
import { LANTERNITE_STRIKE_ATTACKS_PER_ROUND } from '../../../card_defs/0010_LanterniteStrike/0010Constants';
import {
    WORD_COMMAND_ABILITY_ID,
    WORD_COMMAND_ACTIVE,
    WORD_COMMAND_COOLDOWN,
    WORD_COMMAND_LIGHT_COST,
    WORD_COMMAND_NEST_CHARACTER_ID,
    WORD_COMMAND_PET_COUNT,
    WORD_COMMAND_PET_DEF_ID,
    WORD_COMMAND_WINDUP,
} from '../../../card_defs/08_light_core/0807_WordCommand/0807Constants';

const P = TINY_BATTLE_PLAYER_ID;
const GRID_W = 16;
const GRID_H = 8;
const WALK_ROW = 4;
const PLAYER_START_COL = 3;
const PLAYER_END_COL = 10;
const NEST_ID = 'word_command_nest';
const DUMMY_ID = 'word_command_dummy';
/** Lanternite Strike deals 2; three Lanternites at four strikes each is the most the first round may deal. */
const STRIKE_DAMAGE = 2;
const DUMMY_HP = 500;

const CAST_END = WORD_COMMAND_WINDUP + WORD_COMMAND_ACTIVE + WORD_COMMAND_COOLDOWN;
const WALK_AT = CAST_END + 0.2;
/** 7 cells at ~90 px/s is about 3.1 s; the Lanternites need a moment more to settle. */
const CHECK_AT = WALK_AT + 5;
const KEEP_ALIVE_AT = CHECK_AT + 1;

function cellCentre(col: number, row: number): { x: number; y: number } {
    return { x: col * CELL_SIZE + CELL_SIZE / 2, y: row * CELL_SIZE + CELL_SIZE / 2 };
}

function toTick(seconds: number): number {
    return Math.ceil(seconds * 60);
}

function boundLanternites(engine: GameEngine): Unit[] {
    const player = engine.getLocalPlayerUnit();
    if (!player) return [];
    return engine.units.filter((u) => {
        const s = peekPetState(u);
        return u.isAlive() && s?.ownerUnitId === player.id && s.defId === WORD_COMMAND_PET_DEF_ID;
    });
}

let sawShieldedBatch = false;
let firstRoundDamage = 0;

export const wordCommandScenario: ScenarioDefinition = {
    id: 'word_command_bind_follow_strike',
    title: 'Word: Command (0807): binds three shielded Lanternites that trail behind and strike once each quarter round',
    category: 'ability',
    maxDurationMs: Math.ceil((KEEP_ALIVE_AT + 1) * 1000),

    buildEngine() {
        sawShieldedBatch = false;
        firstRoundDamage = 0;
        const engine = buildTinyBattleEngine({ gridW: GRID_W, gridH: GRID_H, localPlayerId: P, grass: true });

        const start = cellCentre(PLAYER_START_COL, WALK_ROW);
        const player = spawnTinyPlayerUnit(engine, { playerId: P, x: start.x, y: start.y, abilities: [WORD_COMMAND_ABILITY_ID] });
        const light = new Light();
        player.attachResource(light, engine.eventBus);
        light.add(WORD_COMMAND_LIGHT_COST + 2);

        const nestAt = cellCentre(7, 1);
        const nest = createUnitFromSpawnConfig(
            {
                id: NEST_ID,
                characterId: WORD_COMMAND_NEST_CHARACTER_ID,
                name: 'Lanternite Nest',
                x: nestAt.x,
                y: nestAt.y,
                teamId: 'nature',
                ownerId: 'ai',
                abilities: [],
                unitAITreeId: 'static_test_no_ai',
                aiSettings: { minRange: 0, maxRange: 0 },
            },
            engine.eventBus,
            engine,
        );
        engine.addUnit(nest, 'initialGameSpawn');

        const dummyAt = cellCentre(13, WALK_ROW);
        engine.addUnit(createTargetDummyAtWorld(engine, dummyAt.x, dummyAt.y, { id: DUMMY_ID, hp: DUMMY_HP }), 'initialGameSpawn');

        const path: { col: number; row: number }[] = [];
        for (let col = PLAYER_START_COL; col <= PLAYER_END_COL; col++) path.push({ col, row: WALK_ROW });
        engine.state.orderMgr.queueOrder(toTick(WALK_AT), { unitId: player.id, abilityId: MOVE_ONLY_ABILITY_ID, targets: [], movePath: path });
        engine.state.orderMgr.queueOrder(toTick(KEEP_ALIVE_AT), { unitId: player.id, abilityId: 'wait', targets: [] });
        return engine;
    },

    getInitialOrders(engine) {
        const player = engine.getLocalPlayerUnit()!;
        return [{ unitId: player.id, abilityId: WORD_COMMAND_ABILITY_ID, targets: [{ type: 'unit' as const, unitId: NEST_ID }] }];
    },

    assertPass(engine) {
        const pets = boundLanternites(engine);
        if (
            pets.length === WORD_COMMAND_PET_COUNT
            && pets.every((p) => p.buffs.some((b) => b._type === SHIELD_BUFF_TYPE))
        ) {
            sawShieldedBatch = true;
        }
        const dummy = engine.getUnit(DUMMY_ID);
        if (dummy && engine.gameTime < ROUND_DURATION) firstRoundDamage = DUMMY_HP - dummy.hp;

        if (engine.gameTime < CHECK_AT) return false;
        const player = engine.getLocalPlayerUnit();
        if (!player) return false;
        const maxFirstRound = WORD_COMMAND_PET_COUNT * LANTERNITE_STRIKE_ATTACKS_PER_ROUND * STRIKE_DAMAGE;
        return sawShieldedBatch
            && pets.length === WORD_COMMAND_PET_COUNT
            && pets.every((p) => p.x < player.x)
            && firstRoundDamage > 0
            && firstRoundDamage <= maxFirstRound;
    },

    failureMessage(engine) {
        const player = engine.getLocalPlayerUnit();
        const pets = boundLanternites(engine);
        return [
            `t=${engine.gameTime.toFixed(2)}s`,
            `shieldedBatch=${sawShieldedBatch}`,
            `pets=${pets.length}`,
            `player=(${player?.x.toFixed(0)},${player?.y.toFixed(0)})`,
            `petXs=[${pets.map((p) => p.x.toFixed(0)).join(',')}]`,
            `firstRoundDamage=${firstRoundDamage}`,
        ].join('; ');
    },
};
