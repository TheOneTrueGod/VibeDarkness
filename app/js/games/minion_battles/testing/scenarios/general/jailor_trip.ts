/** The Jailor runs down a lane with a tight chain across it: he goes down at the chain and the hero is not hurt. */
import { buildYard, JAILOR_SCENARIO_SECTION, orderJailor, orderWalk, YARD_MIDDLE } from './jailor_yard';
import type { ScenarioDefinition } from '../../types';
import type { GameEngine } from '../../../game/GameEngine';
import type { Unit } from '../../../game/units/Unit';
import { EXPOSED_BUFF_TYPE } from '../../../buffs/ExposedBuff';
import { chainOn } from '../../../game/units/components/chainBind';
import { JAILOR_CHARGE_ID, JAILOR_SHACKLE_ID } from '../../../card_defs/19_enemy_jailor/jailorConstants';
import { spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../harness/buildTinyBattleEngine';

/** Where the hero is chained: beside the lane. */
const STAKE_AT = { x: YARD_MIDDLE.x + 100, y: YARD_MIDDLE.y - 50 };
/** Where they stand when he lowers his head, so the lane runs through here. */
const AIMED_AT = { x: STAKE_AT.x, y: YARD_MIDDLE.y };
/** Across the lane from the stake, the chain pulled straight. */
const PULL_TO = { x: STAKE_AT.x, y: YARD_MIDDLE.y + 100 };

const runs = new WeakMap<GameEngine, { jailor: Unit; hero: Unit; tripped: boolean }>();

export const jailorTripScenario: ScenarioDefinition = {
    id: 'jailor_tight_chain_trips_the_charge',
    title: 'Jailor: a chain pulled tight across his lane trips the charge and leaves him open',
    category: 'general',
    generalSection: JAILOR_SCENARIO_SECTION,
    maxDurationMs: 9000,
    buildEngine() {
        const { engine, jailor } = buildYard({ x: YARD_MIDDLE.x - 260, y: YARD_MIDDLE.y });
        const hero = spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, ...STAKE_AT, abilities: [] });
        orderJailor(engine, jailor, 0.1, JAILOR_SHACKLE_ID, hero);
        orderWalk(engine, hero, 1.2, AIMED_AT);
        orderJailor(engine, jailor, 2.4, JAILOR_CHARGE_ID, hero);
        orderWalk(engine, hero, 2.6, PULL_TO);
        orderWalk(engine, hero, 4, PULL_TO);
        runs.set(engine, { jailor, hero, tripped: false });
        return engine;
    },
    getInitialOrders: () => [],
    assertPass(engine) {
        const run = runs.get(engine)!;
        if (run.jailor.hasBuff(EXPOSED_BUFF_TYPE)) run.tripped = true;
        // He lies at the chain, short of the bars behind it, and the chain is gone.
        return run.tripped && Math.abs(run.jailor.x - STAKE_AT.x) < 30 && chainOn(run.hero) === null && run.hero.hp === run.hero.maxHp;
    },
    failureMessage(engine) {
        const { jailor, hero, tripped } = runs.get(engine)!;
        return `tripped=${tripped} jailor.x=${jailor.x.toFixed(0)} (chain at ${STAKE_AT.x}) chained=${chainOn(hero) !== null} hero at ${hero.x.toFixed(0)},${hero.y.toFixed(0)} hp ${hero.hp}/${hero.maxHp}`;
    },
};
