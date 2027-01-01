/**
 * The Fallen King cuts a hero's shadow loose. The hero goes after it, keeps the ghosts off while the darkness holds on
 * to it, and stands by it until it is home. That is what the altar waits for: it pulses, and the pulse ends the ghosts.
 */
// First: the ability files need the registry to be loaded before them.
import '../../../abilities/AbilityRegistry';
import type { ScenarioDefinition } from '../../types';
import { grantAbilityUses } from '../../../abilities/abilityUses';
import { giveMomentum } from '../../../card_defs/17_winddancer_core/winddancerTestHelpers';
import { GALE_SPIN_ABILITY_ID, GALE_SPIN_MOMENTUM_COST } from '../../../card_defs/17_winddancer_core/winddancerConstants';
import {
    ALTAR_PULSES_VARIABLE,
    KING_GHOST_CHARACTER_ID,
    KING_LAST_CHARACTER_ID,
    KING_LONG_SEVER_ID,
    KING_SHADOWS_EATEN_VARIABLE,
    KING_SHADOWS_HOME_VARIABLE,
    KING_SHADOWS_OUT_VARIABLE,
    KING_TORN_SHADOW_LONG,
} from '../../../card_defs/21_enemy_king/kingConstants';
import { getBattleVariable } from '../../../game/battleVariables';
import type { GameEngine } from '../../../game/GameEngine';
import { listTornShadows } from '../../../game/tornShadows/tornShadowOps';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../harness/buildTinyBattleEngine';
import { orderWalk, tickAt } from './jailor_yard';
import { KING_SCENARIO_SECTION, orderKing, spawnKing } from './king_stage';

const GRID = { gridW: 24, gridH: 14 };
const ROW_Y = 280;
const HERO_X = 280;
const ALTAR = { col: 20, row: 6 };
const SEVER_AT = 0.1;
/** The shadow is down by then. They stand where it will have drifted to by the time it can be won back. */
const FOLLOW_AT = 2.6;
const SHADOW_X = HERO_X + KING_TORN_SHADOW_LONG.flingPx + 110;
/** One spin after the other, from when the first ghosts are there until the shadow is home. */
const SPINS_AT = [6.8, 9.2, 11.6];

interface ShadowRun {
    wasCut: boolean;
    mostGhosts: number;
}
const runs = new WeakMap<GameEngine, ShadowRun>();
const ghostsIn = (engine: GameEngine): number =>
    engine.units.filter((u) => u.characterId === KING_GHOST_CHARACTER_ID && u.isAlive()).length;

export const kingShadowScenario: ScenarioDefinition = {
    id: 'king_shadow_won_back_altar_answers',
    title: 'Fallen King: a torn shadow is guarded and won back, and the altar answers',
    category: 'general',
    generalSection: KING_SCENARIO_SECTION,
    maxDurationMs: 18000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ ...GRID, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: false });
        // The dark comes from the west, so the shadow is thrown east.
        engine.setDarkEdge({ axis: 'x', atPx: CELL_SIZE });
        engine.addSpecialTile({ defId: 'Crystal', id: 'altar', ...ALTAR, hp: 1, maxHp: 1, dormant: false });
        engine.registerTriggers([
            {
                id: 'pulse',
                events: [{ type: 'everyTick' }],
                conditions: [
                    { type: 'battleVariableAtLeast', variable: KING_SHADOWS_HOME_VARIABLE, value: 1 },
                    { type: 'not', condition: { type: 'battleVariableAtLeast', variable: KING_SHADOWS_OUT_VARIABLE, value: 1 } },
                ],
                actions: [
                    { type: 'addBattleVariable', variable: ALTAR_PULSES_VARIABLE, amount: 1 },
                    { type: 'lightWave', fromSpecialTiles: 'Crystal', radiusPx: 20 * CELL_SIZE, durationSeconds: 1, destroysDarkCreatures: true },
                ],
            },
        ]);
        const king = spawnKing(engine, KING_LAST_CHARACTER_ID, { x: 120, y: ROW_Y });
        const hero = spawnTinyPlayerUnit(engine, {
            playerId: TINY_BATTLE_PLAYER_ID,
            x: HERO_X,
            y: ROW_Y,
            abilities: [GALE_SPIN_ABILITY_ID],
        });
        orderKing(engine, king, SEVER_AT, KING_LONG_SEVER_ID, hero);
        orderWalk(engine, hero, FOLLOW_AT, { x: SHADOW_X, y: ROW_Y });
        grantAbilityUses(hero, GALE_SPIN_ABILITY_ID, SPINS_AT.length);
        giveMomentum(engine, hero, GALE_SPIN_MOMENTUM_COST * SPINS_AT.length);
        for (const at of SPINS_AT) {
            engine.state.orderMgr.queueOrder(tickAt(at), { unitId: hero.id, abilityId: GALE_SPIN_ABILITY_ID, targets: [] });
        }
        runs.set(engine, { wasCut: false, mostGhosts: 0 });
        return engine;
    },
    getInitialOrders: () => [],
    assertPass(engine) {
        const run = runs.get(engine)!;
        run.wasCut ||= listTornShadows(engine).length === 1;
        run.mostGhosts = Math.max(run.mostGhosts, ghostsIn(engine));
        return run.wasCut
            && run.mostGhosts > 0
            && listTornShadows(engine).length === 0
            && getBattleVariable(engine, KING_SHADOWS_EATEN_VARIABLE) === 0
            && getBattleVariable(engine, ALTAR_PULSES_VARIABLE) === 1
            && ghostsIn(engine) === 0;
    },
    failureMessage(engine) {
        const run = runs.get(engine)!;
        const [shadow] = listTornShadows(engine);
        const hero = engine.units.find((u) => u.isPlayerControlled());
        return `cut=${run.wasCut} ghosts=${ghostsIn(engine)} (most ${run.mostGhosts}) eaten=${getBattleVariable(engine, KING_SHADOWS_EATEN_VARIABLE)}`
            + ` pulses=${getBattleVariable(engine, ALTAR_PULSES_VARIABLE)}`
            + ` shadow=${shadow ? `${shadow.state.phase} at ${shadow.unit.x.toFixed(0)}, ${shadow.state.bitesLeft} bites left` : 'none'}`
            + ` hero at ${hero?.x.toFixed(0)}, ${engine.gameTime.toFixed(1)}s`;
    },
};
