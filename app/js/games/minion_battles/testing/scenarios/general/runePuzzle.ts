/**
 * Rune puzzle, end to end on a tiny map: a hero hits a familiar raven four times, reads the four symbols from the
 * shouted runes, then wakes those four rune stones by standing next to them, starting from the second symbol (the
 * answer is a loop). Covers `shoutOnHit`, the `orderedActivation` director and proximity activation together.
 *
 * Harness notes (same as `gardenNodesStandalone.ts`): hits and hero placement are scripted by a driver called at the
 * top of `assertPass`; a far-future `wait` order keeps the runner from treating a quiet battle as idle.
 */
import type { ScenarioDefinition } from '../../types';
import type { GameEngine } from '../../../game/GameEngine';
import type { Unit } from '../../../game/units/Unit';
import type { Effect } from '../../../game/effects/Effect';
import { SHOUT_EFFECT_TYPE, type ShoutData } from '../../../game/effect_defs/shoutEffects';
import { getBattleVariable } from '../../../game/battleVariables';
import { createUnitFromSpawnConfig } from '../../../game/units/index';
import { ENEMY_FAMILIAR_RAVEN, FAMILIAR_SHOUT_SEQUENCE_VARIABLE } from '../../../constants/enemyConstants';
import { RUNE_STONE_TILE_DEFAULTS } from '../../../storylines/specialTileDefs';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../harness/buildTinyBattleEngine';
import '../../../abilities/AbilityRegistry';

const P1 = TINY_BATTLE_PLAYER_ID;
const TPS = 60;
const cell = (n: number): number => n * CELL_SIZE + CELL_SIZE / 2;

const RUNE_GROUP = 'scenario_runes';
const SOLVED = 'scenario_runes_solved';
const WRONG = 'scenario_runes_wrong';
const ANSWER_LENGTH = 4;
/** Ticks between two hits: longer than the shout spacing, so each shout comes at once. */
const HIT_EVERY_TICKS = TPS;
/** Eight stones far enough apart that the hero is only ever next to one; index 0 carries symbol 1. */
const RUNE_CELLS = [3, 8, 13, 18].flatMap((col) => [
    { col, row: 2 },
    { col, row: 9 },
]);

interface PuzzleRun {
    hero: Unit;
    raven: Unit;
    hits: number;
    /** Shout effects already read, so each counts once. */
    seen: Set<Effect>;
    /** Symbols read from the shouts, in the order they appeared. */
    heard: number[];
    /** The symbols to wake, in order; empty until all have been heard. */
    plan: number[];
}
const runs = new WeakMap<GameEngine, PuzzleRun>();

function readShouts(engine: GameEngine, run: PuzzleRun): void {
    for (const effect of engine.effects) {
        if (effect.effectType !== SHOUT_EFFECT_TYPE || run.seen.has(effect)) continue;
        run.seen.add(effect);
        const { content } = effect.effectData as unknown as ShoutData;
        if (content.kind === 'rune') run.heard.push(content.symbol);
    }
}

/** The heard loop started at its second symbol (one further on if that happens to be the answer as published). */
function planFrom(engine: GameEngine, heard: readonly number[]): number[] {
    const rotate = (by: number): number[] => heard.map((_, i) => heard[(i + by) % heard.length]!);
    const second = rotate(1);
    const isAsPublished = second.every(
        (symbol, i) => symbol === getBattleVariable(engine, `${FAMILIAR_SHOUT_SEQUENCE_VARIABLE}_${i}`),
    );
    return isAsPublished ? rotate(2) : second;
}

function drive(engine: GameEngine): PuzzleRun {
    const run = runs.get(engine)!;
    readShouts(engine, run);
    if (run.hits < ANSWER_LENGTH) {
        if (engine.gameTick >= (run.hits + 1) * HIT_EVERY_TICKS) {
            run.raven.takeDamage(10, run.hero.id, engine.eventBus);
            run.hits++;
        }
        return run;
    }
    if (run.heard.length < ANSWER_LENGTH) return run;
    if (run.plan.length === 0) run.plan = planFrom(engine, run.heard);
    // Stand next to the first planned stone still asleep.
    const next = run.plan.find((symbol) =>
        engine.specialTiles.some((t) => t.groupId === RUNE_GROUP && t.symbol === symbol && t.dormant),
    );
    if (next !== undefined && getBattleVariable(engine, SOLVED) === 0) {
        const { col, row } = RUNE_CELLS[next - 1]!;
        run.hero.x = cell(col + 1);
        run.hero.y = cell(row);
    }
    return run;
}

export const runePuzzleFromShoutsScenario: ScenarioDefinition = {
    id: 'rune_puzzle_from_shouts',
    title: 'Rune puzzle: hit the raven for the four runes, then wake them in loop order from the second one',
    category: 'general',
    generalSection: 'Puzzles',
    // Four hits a second apart, then four stones at 2 s each.
    maxDurationMs: 20000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 22, gridH: 12, localPlayerId: P1, grass: true });
        engine.enemyScalingPlayerCount = 1;
        // Between the two rows of stones, next to none of them.
        const hero = spawnTinyPlayerUnit(engine, { playerId: P1, x: cell(1), y: cell(5), abilities: [] });
        hero.maxHp = hero.hp = 9999; // the raven shoots
        RUNE_CELLS.forEach(({ col, row }, i) => {
            engine.addSpecialTile({
                ...RUNE_STONE_TILE_DEFAULTS,
                id: `${RUNE_GROUP}_${i + 1}`,
                col,
                row,
                hp: 1,
                maxHp: 1,
                groupId: RUNE_GROUP,
                symbol: i + 1,
            });
        });
        engine.directorManager.add({
            type: 'orderedActivation',
            id: 'scenario_rune_order',
            tileGroup: RUNE_GROUP,
            length: ANSWER_LENGTH,
            cyclic: true,
            answerVariable: FAMILIAR_SHOUT_SEQUENCE_VARIABLE,
            solvedVariable: SOLVED,
            wrongVariable: WRONG,
        });
        const raven = createUnitFromSpawnConfig(
            { ...ENEMY_FAMILIAR_RAVEN, x: cell(11), y: cell(5), ownerId: 'ai' },
            engine.eventBus,
            engine,
        );
        engine.addUnit(raven, 'initialGameSpawn');
        runs.set(engine, { hero, raven, hits: 0, seen: new Set(), heard: [], plan: [] });
        engine.state.orderMgr.queueOrder(19 * TPS, { unitId: hero.id, abilityId: 'wait', targets: [] });
        return engine;
    },
    getInitialOrders: (engine) => [{ unitId: engine.getLocalPlayerUnit()!.id, abilityId: 'wait', targets: [] }],
    assertPass(engine) {
        const run = drive(engine);
        return (
            run.plan.length === ANSWER_LENGTH &&
            getBattleVariable(engine, SOLVED) === 1 &&
            getBattleVariable(engine, WRONG) === 0
        );
    },
    failureMessage(engine) {
        const run = runs.get(engine);
        if (!run) return 'no run';
        const awake = engine.specialTiles.filter((t) => t.groupId === RUNE_GROUP && !t.dormant).map((t) => t.symbol);
        return `hits=${run.hits} ravenHp=${run.raven.hp} heard=[${run.heard}] plan=[${run.plan}] awake=[${awake}] solved=${getBattleVariable(engine, SOLVED)} wrong=${getBattleVariable(engine, WRONG)}`;
    },
};

export const RUNE_PUZZLE_SCENARIOS: ScenarioDefinition[] = [runePuzzleFromShoutsScenario];
