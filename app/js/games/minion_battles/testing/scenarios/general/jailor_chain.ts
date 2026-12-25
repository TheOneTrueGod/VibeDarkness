/**
 * The Jailor's shackle on a hero who walks away: the chain holds them in its circle, and breaking the stake sets them
 * free to walk on.
 */
import { buildYard, JAILOR_SCENARIO_SECTION, orderJailor, orderWalk, tickAt, YARD_MIDDLE } from './jailor_yard';
import type { ScenarioDefinition } from '../../types';
import { grantAbilityUses } from '../../../abilities/abilityUses';
import type { GameEngine } from '../../../game/GameEngine';
import type { Unit } from '../../../game/units/Unit';
import { chainOn } from '../../../game/units/components/chainBind';
import { GAOL_STAKE_HP_SOLO, JAILOR_SHACKLE, JAILOR_SHACKLE_ID } from '../../../card_defs/19_enemy_jailor/jailorConstants';
import { spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../harness/buildTinyBattleEngine';

const PUNCH_ID = '0120';
const PUNCH_DAMAGE = 8;
const JAILOR_AT = { x: YARD_MIDDLE.x, y: YARD_MIDDLE.y - 240 };
const HERO_AT = { x: YARD_MIDDLE.x - 140, y: YARD_MIDDLE.y + 100 };
/** The stake comes up beside the hero, on his side: about this far off. */
const STAKE_OFF_PX = 40;
const HERO_TO_JAILOR = Math.hypot(JAILOR_AT.x - HERO_AT.x, JAILOR_AT.y - HERO_AT.y);
const STAKE_AT = {
    x: HERO_AT.x + ((JAILOR_AT.x - HERO_AT.x) / HERO_TO_JAILOR) * STAKE_OFF_PX,
    y: HERO_AT.y + ((JAILOR_AT.y - HERO_AT.y) / HERO_TO_JAILOR) * STAKE_OFF_PX,
};
/** Much farther than the chain is long. */
const WALK_TO = { x: YARD_MIDDLE.x + 260, y: HERO_AT.y };
const WALK_BACK_AT = 2.7;
const FIRST_PUNCH_AT = 3.8;
const PUNCH_EVERY = 1.3;
/** Enough bare punches for the stake's health. */
const PUNCHES = Math.ceil(GAOL_STAKE_HP_SOLO / PUNCH_DAMAGE);
const WALK_ON_AT = FIRST_PUNCH_AT + PUNCHES * PUNCH_EVERY - 0.5;

interface ChainRun {
    hero: Unit;
    stake: { x: number; y: number } | null;
    /** Farthest from the stake while the chain was on. */
    reached: number;
}
const runs = new WeakMap<GameEngine, ChainRun>();

function awayFromStake({ hero, stake }: ChainRun): number {
    return stake ? Math.hypot(hero.x - stake.x, hero.y - stake.y) : 0;
}

export const jailorChainScenario: ScenarioDefinition = {
    id: 'jailor_chain_holds_until_stake_breaks',
    title: 'Jailor: a chained hero cannot walk out of the chain\'s circle; breaking the stake frees them',
    category: 'general',
    generalSection: JAILOR_SCENARIO_SECTION,
    maxDurationMs: 12000,
    buildEngine() {
        const { engine, jailor } = buildYard(JAILOR_AT);
        const hero = spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, ...HERO_AT, abilities: [PUNCH_ID] });
        orderJailor(engine, jailor, 0.1, JAILOR_SHACKLE_ID, hero);
        orderWalk(engine, hero, 1.2, WALK_TO);
        // The stake is behind them, out of reach at the end of the chain.
        orderWalk(engine, hero, WALK_BACK_AT, { x: STAKE_AT.x + 60, y: STAKE_AT.y });
        grantAbilityUses(hero, PUNCH_ID, PUNCHES);
        for (let i = 0; i < PUNCHES; i++) {
            engine.state.orderMgr.queueOrder(tickAt(FIRST_PUNCH_AT + i * PUNCH_EVERY), {
                unitId: hero.id,
                abilityId: PUNCH_ID,
                targets: [{ type: 'pixel', position: STAKE_AT }],
            });
        }
        orderWalk(engine, hero, WALK_ON_AT, WALK_TO);
        runs.set(engine, { hero, stake: null, reached: 0 });
        return engine;
    },
    getInitialOrders: () => [],
    assertPass(engine) {
        const run = runs.get(engine)!;
        const chain = chainOn(run.hero);
        if (chain) {
            const anchor = engine.getUnit(chain.anchorUnitId);
            if (anchor) run.stake = { x: anchor.x, y: anchor.y };
            run.reached = Math.max(run.reached, awayFromStake(run));
            return false;
        }
        const wasHeld = run.reached > JAILOR_SHACKLE.lengthPx * 0.95 && run.reached < JAILOR_SHACKLE.lengthPx + 2;
        // Before the chain would have run out by itself.
        const isFree = engine.gameTime < JAILOR_SHACKLE.holdSec && awayFromStake(run) > JAILOR_SHACKLE.lengthPx + 20;
        return wasHeld && isFree;
    },
    failureMessage(engine) {
        const run = runs.get(engine)!;
        return `chained=${chainOn(run.hero) !== null} reached=${run.reached.toFixed(1)} of ${JAILOR_SHACKLE.lengthPx} away=${awayFromStake(run).toFixed(1)} at ${engine.gameTime.toFixed(1)}s`;
    },
};
