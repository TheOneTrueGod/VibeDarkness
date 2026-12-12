/**
 * Hunger E2E scenario — hunger_fight_start_max_hp_tiers.
 *
 * Three player units are spawned and run through the same `applyFightStartHunger` step
 * `BaseMissionDef` uses at fight start: one well fed, one low on food and one with none.
 * Only the unit with no food loses the food health bonus.
 */

import type { ScenarioDefinition } from '../../types';
import { buildTinyBattleEngine, spawnTinyPlayerUnit } from '../../harness/buildTinyBattleEngine';
import { PLAYER_FOOD_HP, applyFightStartHunger } from '../../../character_defs/hungerHealth';
import type { GameEngine } from '../../../game/GameEngine';
import type { Unit } from '../../../game/units/Unit';

const CELL = 40;
const MAX_HUNGER = 100;
const FED_ID = 'hunger_fed';
const HUNGRY_ID = 'hunger_hungry';
const STARVING_ID = 'hunger_starving';

const SETUP: { id: string; col: number; hunger: number }[] = [
    { id: FED_ID, col: 1, hunger: 100 },
    { id: HUNGRY_ID, col: 3, hunger: 1 }, // any food keeps the bonus
    { id: STARVING_ID, col: 5, hunger: 0 },
];

function unitFor(engine: GameEngine, id: string): Unit | undefined {
    return engine.getUnits().find((u) => u.id === id || u.ownerId === id);
}

export const hungerFightStartMaxHpTiersScenario: ScenarioDefinition = {
    id: 'hunger_fight_start_max_hp_tiers',
    title: 'Hunger: having no food costs the max HP food bonus',
    category: 'general',
    generalSection: 'Hunger',
    maxDurationMs: 2000,

    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 8, gridH: 4, localPlayerId: FED_ID });
        for (const s of SETUP) {
            const unit = spawnTinyPlayerUnit(engine, {
                playerId: s.id,
                x: s.col * CELL + CELL / 2,
                y: 1 * CELL + CELL / 2,
                abilities: [],
            });
            applyFightStartHunger(unit, s.hunger, MAX_HUNGER);
        }
        return engine;
    },

    getInitialOrders() {
        return [{ unitId: FED_ID, abilityId: 'wait', targets: [] }];
    },

    assertPass(engine) {
        const fed = unitFor(engine, FED_ID);
        const hungry = unitFor(engine, HUNGRY_ID);
        const starving = unitFor(engine, STARVING_ID);
        if (!fed || !hungry || !starving) return false;
        const full = fed.maxHp;
        return (
            fed.hungerPenalty === 0 &&
            fed.hp === full &&
            hungry.hungerPenalty === 0 &&
            hungry.maxHp === full &&
            hungry.hp === hungry.maxHp &&
            starving.hungerPenalty === PLAYER_FOOD_HP &&
            starving.maxHp === full - PLAYER_FOOD_HP &&
            starving.hp === starving.maxHp
        );
    },

    failureMessage(engine) {
        return [FED_ID, HUNGRY_ID, STARVING_ID]
            .map((id) => {
                const u = unitFor(engine, id);
                return u ? `${id}: hp ${u.hp}/${u.maxHp} penalty ${u.hungerPenalty}` : `${id}: missing`;
            })
            .join('; ');
    },
};

export const HUNGER_SCENARIOS: ScenarioDefinition[] = [hungerFightStartMaxHpTiersScenario];
