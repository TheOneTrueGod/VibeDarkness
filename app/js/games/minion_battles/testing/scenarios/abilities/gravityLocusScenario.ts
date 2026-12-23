/**
 * Gravity Locus (0901) — push parts enemies sideways from the aim line; pull mode draws inward.
 *
 * Two-beat pattern: a push cast at tick 0 (aimed along +x) shoves the enemy, which starts just
 * below the aim line, further down (+y). Then a pull cast (after the ~1s cast lock ends) captures
 * the pushed position and draws the enemy to the second locus. The pull locus is placed so it can only
 * capture the enemy if the push actually moved it — the final assert covers both beats.
 *
 * Nudge non-interruption (enemy windups survive pulses) is covered by the co-located
 * 0901Ability.test.ts: the engine sweeps unknown ability ids from activeAbilities every
 * tick, so a stuck-windup probe cannot be observed in a full-engine scenario.
 */

import type { ScenarioDefinition } from '../../types';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../harness/buildTinyBattleEngine';
import { createTargetDummyAtWorld } from '../../fixtures/targetDummies';
import { initializeAbilityRuntimeForUnit } from '../../../abilities/abilityUses';
import { Gravity } from '../../../resources/Gravity';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import {
    GRAVITY_ABILITY_MODE_PULL,
    GRAVITY_ABILITY_MODE_PUSH,
    GRAVITY_LOCUS_GRAVITY_COST,
    GRAVITY_LOCUS_PREFIRE_TIME,
} from '../../../card_defs/09_gravity_core/gravityConstants';

const P = TINY_BATTLE_PLAYER_ID;
const GRAVITY_LOCUS_ID = '0901';

const PLAYER_POS = { x: 5 * CELL_SIZE + CELL_SIZE / 2, y: 3 * CELL_SIZE + CELL_SIZE / 2 };
/** Straight ahead of the player along +x, so the push square's aim line is the row y = PLAYER_POS.y. */
const PUSH_LOCUS_POS = { x: 7 * CELL_SIZE + CELL_SIZE / 2, y: PLAYER_POS.y };
/** Inside the push square, just below the aim line — push shoves it further down (+y). */
const ENEMY_START = { x: PUSH_LOCUS_POS.x, y: PUSH_LOCUS_POS.y + 30 };
/**
 * Below the push square. Within pull radius (82.5) of the enemy once two push pulses have moved it
 * (~start + 40) as the pull field lands, but OUT of reach of ENEMY_START (100 away): the pull can only land
 * if the push happened.
 */
const PULL_LOCUS_POS = { x: PUSH_LOCUS_POS.x, y: ENEMY_START.y + 100 };

/** Pull mode clamps at the locus center; small slack for pulse discreteness. */
const PULL_LAND_TOLERANCE = 6;
/** Cast lock is ~1s; queue the pull just after the player is free again. */
const PULL_CAST_TICK = Math.ceil(1.1 * 60);
/** After the pull cast ends (~2.1s): a wait order holds the battle non-idle through the final check. */
const POST_PULL_WAIT_TICK = Math.ceil(2.14 * 60);
/** Pull field deploys at cast + prefire; ~3 pulses later the enemy sits on the locus. */
const FINAL_CHECK_START_SECONDS = PULL_CAST_TICK / 60 + GRAVITY_LOCUS_PREFIRE_TIME + 1.2;

export const gravityLocusScenario: ScenarioDefinition = {
    id: 'gravity_locus_push_pull_e2e',
    title: 'Gravity Locus (0901): push parts enemies from the aim line; pull draws inward',
    category: 'ability',
    maxDurationMs: 8000,

    buildEngine() {
        const engine = buildTinyBattleEngine({
            gridW: 12,
            gridH: 8,
            localPlayerId: P,
            grass: true,
        });

        const player = spawnTinyPlayerUnit(engine, {
            playerId: P,
            x: PLAYER_POS.x,
            y: PLAYER_POS.y,
            abilities: [GRAVITY_LOCUS_ID],
        });
        const gravity = new Gravity();
        player.attachResource(gravity, engine.eventBus);
        gravity.add(GRAVITY_LOCUS_GRAVITY_COST * 2 + 10);

        // Shipping maxUses is 1 (recovered over a round); grant a second use so one
        // battle can exercise both modes without waiting for it to recover.
        const locusRuntime = player.abilityRuntime[GRAVITY_LOCUS_ID];
        if (locusRuntime) {
            locusRuntime.maxUses = 2;
            locusRuntime.currentUses = 2;
        }

        const enemy = createTargetDummyAtWorld(engine, ENEMY_START.x, ENEMY_START.y, {
            id: 'locus_enemy',
            hp: 100,
        });
        initializeAbilityRuntimeForUnit(enemy);
        engine.addUnit(enemy, 'initialGameSpawn');

        engine.state.orderMgr.queueOrder(PULL_CAST_TICK, {
            unitId: player.id,
            abilityId: GRAVITY_LOCUS_ID,
            abilityMode: GRAVITY_ABILITY_MODE_PULL,
            targets: [{ type: 'pixel', position: PULL_LOCUS_POS }],
        });
        engine.state.orderMgr.queueOrder(POST_PULL_WAIT_TICK, {
            unitId: player.id,
            abilityId: 'wait',
            targets: [],
        });

        return engine;
    },

    getInitialOrders(engine) {
        const player = engine.getLocalPlayerUnit()!;
        return [{
            unitId: player.id,
            abilityId: GRAVITY_LOCUS_ID,
            abilityMode: GRAVITY_ABILITY_MODE_PUSH,
            targets: [{ type: 'pixel', position: PUSH_LOCUS_POS }],
        }];
    },

    assertPass(engine) {
        if (engine.gameTime < FINAL_CHECK_START_SECONDS) return false;

        const enemy = engine.getUnit('locus_enemy');
        if (!enemy) return false;

        // Landing on the pull locus requires the push beat first (start pos is out of
        // the pull field's reach) and then the pull drawing the enemy to the center.
        const distToPullLocus = Math.hypot(enemy.x - PULL_LOCUS_POS.x, enemy.y - PULL_LOCUS_POS.y);
        return distToPullLocus < PULL_LAND_TOLERANCE;
    },

    failureMessage(engine) {
        const enemy = engine.getUnit('locus_enemy');
        const dist = enemy ? Math.hypot(enemy.x - PULL_LOCUS_POS.x, enemy.y - PULL_LOCUS_POS.y) : -1;
        return [
            `t=${engine.gameTime.toFixed(2)}s (final check from ${FINAL_CHECK_START_SECONDS.toFixed(2)}s)`,
            `enemy=(${enemy?.x?.toFixed(1) ?? '?'}, ${enemy?.y?.toFixed(1) ?? '?'}) start=(${ENEMY_START.x}, ${ENEMY_START.y})`,
            `distToPullLocus=${dist?.toFixed(1)} (expected <${PULL_LAND_TOLERANCE})`,
        ].join('; ');
    },
};
