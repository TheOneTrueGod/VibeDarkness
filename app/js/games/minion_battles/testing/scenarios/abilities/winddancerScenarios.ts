/**
 * Winddancer Core (17xx) - one AbilityTest per card plus a loadout check, all played through the real
 * order path by a player built from `CORE_ITEM_IDS.WinddancerCore` and the tree's research nodes:
 *
 *  - Wind Blade: slide, then both curved blades meet at the aim point, so an enemy there is hit twice.
 *  - Swift Dash: an enemy that is mid-cast beside the dash is swept along by a wing and its cast completes.
 *  - Wind Slash: slide, slash, then exactly one chained follow-up (the Combo built into the card).
 *  - Gale Spin: three surrounding enemies are hit on each turn of the spin, after the windup, spun clockwise around the caster and stunned.
 *  - Whirling Edge: the disc hits an enemy on the way out and another on the way back.
 *  - Loadout: the core alone puts Wind Blade and Wind Slash in the hand and keeps Dodge (Swift Dash is its own node).
 *
 * Wind Slash's follow-up is queued from `onConditionalCancelPause` (see the ability-tests skill).
 */

import type { ScenarioDefinition } from '../../types';
import type { GameEngine } from '../../../game/GameEngine';
import type { EngineContext } from '../../../game/EngineContext';
import type { ResolvedTarget } from '../../../game/types';
import type { Unit } from '../../../game/units/Unit';
import { executeUnitAbility } from '../../../game/units/unitAbilityLifecycle';
import {
    buildTinyBattleEngine,
    placePlayerFromLoadout,
    placeTargetDummy,
    TINY_BATTLE_PLAYER_ID,
} from '../../harness/buildTinyBattleEngine';
import { CORE_ITEM_IDS } from '../../../character_defs/items';
import { Movement } from '../../../resources/Movement';
import {
    WINDDANCER_NODE_CORE,
    WINDDANCER_NODE_GALE_SPIN,
    WINDDANCER_NODE_SWIFT_DASH,
    WINDDANCER_NODE_WHIRLING_EDGE,
    WINDDANCER_TREE_ID,
} from '../../../../../researchTrees/trees/winddancer';
import {
    GALE_SPIN_ABILITY_ID,
    GALE_SPIN_DAMAGE,
    GALE_SPIN_DURATION,
    GALE_SPIN_KNOCKBACK_TIER,
    GALE_SPIN_MOMENTUM_COST,
    GALE_SPIN_REACH_PX,
    GALE_SPIN_TURNS,
    GALE_SPIN_WINDUP,
    SWIFT_DASH_ABILITY_ID,
    WHIRLING_EDGE_ABILITY_ID,
    WHIRLING_EDGE_DAMAGE,
    WHIRLING_EDGE_RANGE,
    WIND_BLADE_ABILITY_ID,
    WIND_BLADE_DAMAGE,
    WIND_BLADE_DURATION,
    WIND_BLADE_RANGE,
    WIND_SLASH_ABILITY_ID,
    WIND_SLASH_DAMAGE,
} from '../../../card_defs/17_winddancer_core/winddancerConstants';
import { WindBladeAbility_1701 } from '../../../card_defs/17_winddancer_core/1701_WindBlade/1701Ability';
import { windSlidePx } from '../../../card_defs/17_winddancer_core/windSlide';
import { clockwiseAroundCasterDirection, getKnockbackTierDef, KNOCKBACK_TOTAL_DISPLACEMENT_FACTOR } from '../../../crowdControl/knockbackKeywords';
import { giveMomentum } from '../../../card_defs/17_winddancer_core/winddancerTestHelpers';
import { WIND_WHIRL_PROJECTILE_TYPE } from '../../../game/projectiles/projectile_defs/windBladeDef';

const P = TINY_BATTLE_PLAYER_ID;

const CORE_ONLY_NODES = [WINDDANCER_NODE_CORE];
const ALL_NODES = [
    WINDDANCER_NODE_CORE,
    WINDDANCER_NODE_SWIFT_DASH,
    WINDDANCER_NODE_GALE_SPIN,
    WINDDANCER_NODE_WHIRLING_EDGE,
];

function pixel(x: number, y: number): ResolvedTarget {
    return { type: 'pixel', position: { x, y } };
}

function spawnWinddancer(
    engine: GameEngine,
    world: { x: number; y: number },
    nodes: string[] = ALL_NODES,
): Unit {
    const { player } = placePlayerFromLoadout(engine, {
        playerId: P,
        world,
        equipment: [CORE_ITEM_IDS.WinddancerCore],
        researchTrees: { [WINDDANCER_TREE_ID]: nodes },
    });
    return player;
}

function damageTaken(engine: GameEngine, unitId: string): number {
    const unit = engine.getUnit(unitId);
    return unit ? unit.maxHp - unit.hp : 0;
}

// ---------------------------------------------------------------------------
// 1701 - Wind Blade: slide, then both blades meet at the aim point
// ---------------------------------------------------------------------------

const BLADE_START = { x: 120, y: 200 };
const BLADE_AIM = { x: BLADE_START.x + Math.min(200, WIND_BLADE_RANGE), y: BLADE_START.y };

export const windBladeConvergeScenario: ScenarioDefinition = {
    id: 'winddancer_wind_blade_converge',
    title: 'Wind Blade (1701): slide toward the target, then both curved blades meet at the aim point and hit it twice',
    category: 'ability',
    maxDurationMs: Math.ceil((WIND_BLADE_DURATION + 1.5) * 1000),
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 16, gridH: 10, localPlayerId: P, grass: true });
        spawnWinddancer(engine, BLADE_START);
        placeTargetDummy(engine, BLADE_AIM, 'winddancer_blade_dummy');
        return engine;
    },
    getInitialOrders(engine) {
        const me = engine.getLocalPlayerUnit()!.id;
        // Slide toward the dummy (stopping 1.12 body lengths on, well short of it), then throw at it.
        const aim = pixel(BLADE_AIM.x, BLADE_AIM.y);
        return [{ unitId: me, abilityId: WIND_BLADE_ABILITY_ID, targets: [aim, aim] }];
    },
    assertPass(engine) {
        return damageTaken(engine, 'winddancer_blade_dummy') >= 2 * WIND_BLADE_DAMAGE;
    },
    failureMessage(engine) {
        return `the dummy at the aim point took ${damageTaken(engine, 'winddancer_blade_dummy')} damage, expected at least ${2 * WIND_BLADE_DAMAGE} (two blades)`;
    },
};

// ---------------------------------------------------------------------------
// 1702 - Swift Dash: a wing sweeps a casting enemy along and it keeps casting
// ---------------------------------------------------------------------------

const DASH_START = { x: 100, y: 200 };
const DASH_AIM = { x: DASH_START.x + 400, y: DASH_START.y };
const DASH_ENEMY_ID = 'winddancer_dash_enemy';
/** The swept enemy's own cast: Wind Blade, with no slide and aimed away from the dash. */
const ENEMY_CAST_SEC = WIND_BLADE_DURATION;

interface DashProgress {
    enemyStartX: number;
    enemyStartY: number;
    /** Game time the enemy's cast ended, once it has. */
    castClearedAt?: number;
}

const dashProgress = new WeakMap<GameEngine, DashProgress>();

function dashProblem(engine: GameEngine): string | null {
    const p = dashProgress.get(engine);
    const player = engine.getLocalPlayerUnit();
    const enemy = engine.getUnit(DASH_ENEMY_ID);
    if (!p || !player || !enemy) return 'scene missing';
    if (p.castClearedAt === undefined) return 'the enemy is still casting';
    if (p.castClearedAt < ENEMY_CAST_SEC - 0.1) {
        return `the enemy's cast ended at ${p.castClearedAt.toFixed(2)}s, before its ${ENEMY_CAST_SEC}s were up (interrupted)`;
    }
    if (enemy.x < p.enemyStartX + 40) return `the enemy was not swept along (x ${p.enemyStartX.toFixed(0)} -> ${enemy.x.toFixed(0)})`;
    // Slid straight along the dash: still off to the side, not pulled in behind the caster.
    if (Math.abs(enemy.y - p.enemyStartY) > 1) return `the swept enemy left its lane (y ${p.enemyStartY.toFixed(0)} -> ${enemy.y.toFixed(0)})`;
    return null;
}

export const swiftDashWingsScenario: ScenarioDefinition = {
    id: 'winddancer_swift_dash_wings',
    title: 'Swift Dash (1702): an enemy mid-cast beside the dash is swept along by a wing and its cast completes',
    category: 'ability',
    maxDurationMs: 4000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 20, gridH: 10, localPlayerId: P, grass: true });
        const player = spawnWinddancer(engine, DASH_START);
        // Swift Dash spends a Movement Point; missions give them, the harness does not.
        player.attachResource(new Movement(), engine.eventBus);
        const enemy = placeTargetDummy(engine, { x: DASH_START.x + 30, y: DASH_START.y }, DASH_ENEMY_ID);
        // On a wing: one caster radius of clear space between the two edges.
        enemy.y = DASH_START.y + player.radius * 2 + enemy.radius;
        // The enemy winds up its own cast, aimed away from the dash, and must still finish it.
        executeUnitAbility(
            enemy,
            WindBladeAbility_1701,
            [pixel(enemy.x, enemy.y), pixel(enemy.x, enemy.y + 100)],
            engine as unknown as EngineContext,
        );
        dashProgress.set(engine, { enemyStartX: enemy.x, enemyStartY: enemy.y });
        return engine;
    },
    getInitialOrders(engine) {
        const me = engine.getLocalPlayerUnit()!.id;
        return [{ unitId: me, abilityId: SWIFT_DASH_ABILITY_ID, targets: [pixel(DASH_AIM.x, DASH_AIM.y)] }];
    },
    assertPass(engine) {
        const p = dashProgress.get(engine);
        const enemy = engine.getUnit(DASH_ENEMY_ID);
        if (!p || !enemy) return false;
        if (p.castClearedAt === undefined && enemy.activeAbilities.length === 0) p.castClearedAt = engine.gameTime;
        return dashProblem(engine) === null;
    },
    failureMessage(engine) {
        return dashProblem(engine) ?? 'not finished';
    },
};

// ---------------------------------------------------------------------------
// 1703 - Wind Slash: slide, slash, one chained follow-up and no more
// ---------------------------------------------------------------------------

const SLASH_START = { x: 120, y: 200 };
const SLASH_ROW_Y = SLASH_START.y;
const SLASH_PICK_SLIDE = { x: 500, y: SLASH_ROW_Y };
const SLASH_PICK_CUT = { x: 700, y: SLASH_ROW_Y };
const SLASH_FIRST_ID = 'winddancer_slash_first';
const SLASH_SECOND_ID = 'winddancer_slash_second';

interface SlashProgress {
    pauses: number;
    followUpCast: boolean;
    firstStart: { x: number; y: number };
}

const slashProgress = new WeakMap<GameEngine, SlashProgress>();

function slashOrder(unitId: string) {
    return {
        unitId,
        abilityId: WIND_SLASH_ABILITY_ID,
        targets: [pixel(SLASH_PICK_SLIDE.x, SLASH_PICK_SLIDE.y), pixel(SLASH_PICK_CUT.x, SLASH_PICK_CUT.y)],
    };
}

function slashProblem(engine: GameEngine): string | null {
    const p = slashProgress.get(engine);
    const player = engine.getLocalPlayerUnit();
    if (!p || !player) return 'scene missing';
    if (p.pauses === 0) return 'the first cast never opened its Combo window';
    if (p.pauses > 1) return `the chain went on: ${p.pauses} Combo windows opened, expected exactly 1`;
    if (damageTaken(engine, SLASH_FIRST_ID) < WIND_SLASH_DAMAGE) return 'the first slash hit nothing';
    if (damageTaken(engine, SLASH_SECOND_ID) < WIND_SLASH_DAMAGE) return 'the chained follow-up hit nothing';
    const first = engine.getUnit(SLASH_FIRST_ID);
    if (!first || Math.hypot(first.x - p.firstStart.x, first.y - p.firstStart.y) < 3) return 'the hit enemy was not nudged';
    if (player.activeAbilities.length > 0) return 'the chain has not finished';
    return null;
}

export const windSlashComboScenario: ScenarioDefinition = {
    id: 'winddancer_wind_slash_combo',
    title: 'Wind Slash (1703): slide, slash, then exactly one chained follow-up (built-in Combo)',
    category: 'ability',
    maxDurationMs: 6000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 20, gridH: 10, localPlayerId: P, grass: true });
        const player = spawnWinddancer(engine, SLASH_START);
        const slide = windSlidePx(player);
        const firstEnd = SLASH_START.x + slide;
        const secondEnd = firstEnd + slide;
        // Ahead and just off the slide line: inside the first arc, then behind the second slide's end.
        const first = placeTargetDummy(engine, { x: firstEnd + 20, y: SLASH_ROW_Y + 45 }, SLASH_FIRST_ID);
        // Straight ahead of the second slide's end, and out of the first arc's reach.
        placeTargetDummy(engine, { x: secondEnd + 50, y: SLASH_ROW_Y }, SLASH_SECOND_ID);
        slashProgress.set(engine, { pauses: 0, followUpCast: false, firstStart: { x: first.x, y: first.y } });
        return engine;
    },
    getInitialOrders(engine) {
        return [slashOrder(engine.getLocalPlayerUnit()!.id)];
    },
    onConditionalCancelPause(engine) {
        const player = engine.getLocalPlayerUnit();
        const p = slashProgress.get(engine);
        if (!player || !p) return;
        const paused = player.activeAbilities.find((a) => a.conditionalCancelPaused);
        if (!paused) return;
        p.pauses++;
        if (p.pauses === 1) {
            p.followUpCast = true;
            engine.state.orderMgr.applyOrder({ ...slashOrder(player.id), endTurn: true });
            return;
        }
        // A second window means the chain did not end: stop waiting so the run can fail cleanly.
        engine.state.orderMgr.applyOrder({ unitId: player.id, abilityId: 'wait', targets: [], endTurn: true });
    },
    assertPass(engine) {
        return slashProblem(engine) === null;
    },
    failureMessage(engine) {
        return slashProblem(engine) ?? 'not finished';
    },
};

// ---------------------------------------------------------------------------
// 1704 - Gale Spin: three surrounding enemies, each hit on every turn and spun around the caster
// ---------------------------------------------------------------------------

const SPIN_CENTRE = { x: 240, y: 200 };
const SPIN_IDS = ['winddancer_spin_a', 'winddancer_spin_b', 'winddancer_spin_c'] as const;

interface SpinProgress {
    start: Record<string, { x: number; y: number }>;
    /** Set if anyone was hurt before the windup ended. */
    hitEarly: boolean;
}

const spinProgress = new WeakMap<GameEngine, SpinProgress>();

function spinProblem(engine: GameEngine): string | null {
    const p = spinProgress.get(engine);
    if (!p) return 'scene missing';
    if (p.hitEarly) return 'an enemy was hurt before the windup ended';
    if (engine.gameTime < GALE_SPIN_DURATION) return 'the spin has not finished';
    const player = engine.getLocalPlayerUnit();
    if (!player) return 'no caster';
    for (const id of SPIN_IDS) {
        const hurt = damageTaken(engine, id);
        const expected = GALE_SPIN_DAMAGE * GALE_SPIN_TURNS;
        if (hurt !== expected) return `${id} took ${hurt} damage, expected exactly ${expected}`;
        const unit = engine.getUnit(id);
        const start = p.start[id];
        if (!unit || !start) return `${id} missing`;
        const dir = clockwiseAroundCasterDirection(player, start);
        if (!dir) return `${id} started on the caster`;
        const along = (unit.x - start.x) * dir.x + (unit.y - start.y) * dir.y;
        const push = getKnockbackTierDef(GALE_SPIN_KNOCKBACK_TIER)!.magnitude * KNOCKBACK_TOTAL_DISPLACEMENT_FACTOR;
        if (along < push * 0.5) return `${id} spun ${along.toFixed(1)} px around the caster, expected about ${push.toFixed(0)}`;
    }
    return null;
}

export const galeSpinClearsScenario: ScenarioDefinition = {
    id: 'winddancer_gale_spin_clears',
    title: 'Gale Spin (1704): after the windup, three surrounding enemies are hit on each turn, spun around the caster and stunned',
    category: 'ability',
    maxDurationMs: Math.ceil((GALE_SPIN_DURATION + 1) * 1000),
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: P, grass: true });
        const player = spawnWinddancer(engine, SPIN_CENTRE);
        // Momentum starts empty. Gale Spin spends it, so the scenario has to fill the cost first.
        giveMomentum(engine, player, GALE_SPIN_MOMENTUM_COST);
        const start: Record<string, { x: number; y: number }> = {};
        SPIN_IDS.forEach((id, i) => {
            const angle = (i * 2 * Math.PI) / SPIN_IDS.length + 0.4;
            const dummy = placeTargetDummy(engine, SPIN_CENTRE, id);
            // Edge-to-edge gap of half the reach: well inside it, so later turns still connect.
            const gap = player.radius + dummy.radius + GALE_SPIN_REACH_PX / 2;
            dummy.x = SPIN_CENTRE.x + Math.cos(angle) * gap;
            dummy.y = SPIN_CENTRE.y + Math.sin(angle) * gap;
            start[id] = { x: dummy.x, y: dummy.y };
        });
        spinProgress.set(engine, { start, hitEarly: false });
        return engine;
    },
    getInitialOrders(engine) {
        const me = engine.getLocalPlayerUnit()!.id;
        return [{ unitId: me, abilityId: GALE_SPIN_ABILITY_ID, targets: [] }];
    },
    assertPass(engine) {
        const p = spinProgress.get(engine);
        if (p && engine.gameTime < GALE_SPIN_WINDUP - 0.05 && SPIN_IDS.some((id) => damageTaken(engine, id) > 0)) {
            p.hitEarly = true;
        }
        return spinProblem(engine) === null;
    },
    failureMessage(engine) {
        return spinProblem(engine) ?? 'not finished';
    },
};

// ---------------------------------------------------------------------------
// 1705 - Whirling Edge: hit on the way out, hit again on the way back
// ---------------------------------------------------------------------------

const LOOP_FROM = { x: 120, y: 240 };
const LOOP_AIM = { x: LOOP_FROM.x + WHIRLING_EDGE_RANGE, y: LOOP_FROM.y };
const LOOP_CENTRE = { x: LOOP_FROM.x + WHIRLING_EDGE_RANGE / 2, y: LOOP_FROM.y };
const LOOP_RADIUS = WHIRLING_EDGE_RANGE / 2;
const LOOP_OUT_ID = 'winddancer_loop_out';
const LOOP_BACK_ID = 'winddancer_loop_back';

/** A point on the loop by clockwise-on-screen angle from its centre (0 = the aim point, 90 = south). */
function onLoop(deg: number): { x: number; y: number } {
    const a = (deg * Math.PI) / 180;
    return { x: LOOP_CENTRE.x + LOOP_RADIUS * Math.cos(a), y: LOOP_CENTRE.y + LOOP_RADIUS * Math.sin(a) };
}

function activeDisc(engine: GameEngine): boolean {
    return engine.projectiles.some((p) => p.active && p.projectileType === WIND_WHIRL_PROJECTILE_TYPE);
}

const discSeen = new WeakSet<GameEngine>();

function loopProblem(engine: GameEngine): string | null {
    if (!discSeen.has(engine)) return 'the disc has not been thrown';
    if (activeDisc(engine)) return 'the disc is still flying';
    for (const id of [LOOP_OUT_ID, LOOP_BACK_ID]) {
        const hurt = damageTaken(engine, id);
        if (hurt !== WHIRLING_EDGE_DAMAGE) return `${id} took ${hurt} damage, expected exactly ${WHIRLING_EDGE_DAMAGE} (one hit)`;
    }
    return null;
}

export const whirlingEdgeLoopScenario: ScenarioDefinition = {
    id: 'winddancer_whirling_edge_loop',
    title: 'Whirling Edge (1705): the disc hits an enemy on the way out and another on the way back, once each',
    category: 'ability',
    maxDurationMs: 5000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 16, gridH: 10, localPlayerId: P, grass: true });
        spawnWinddancer(engine, LOOP_FROM);
        placeTargetDummy(engine, onLoop(0), LOOP_OUT_ID);
        placeTargetDummy(engine, onLoop(90), LOOP_BACK_ID);
        return engine;
    },
    getInitialOrders(engine) {
        const me = engine.getLocalPlayerUnit()!.id;
        // No slide (the pick is the caster's own spot), then loop through the aim.
        return [{
            unitId: me,
            abilityId: WHIRLING_EDGE_ABILITY_ID,
            targets: [pixel(LOOP_FROM.x, LOOP_FROM.y), pixel(LOOP_AIM.x, LOOP_AIM.y)],
        }];
    },
    assertPass(engine) {
        if (activeDisc(engine)) discSeen.add(engine);
        return loopProblem(engine) === null;
    },
    failureMessage(engine) {
        return loopProblem(engine) ?? 'not finished';
    },
};

// ---------------------------------------------------------------------------
// Loadout: the core alone gives Wind Blade and Wind Slash, and Dodge stays
// ---------------------------------------------------------------------------

function loadoutProblem(engine: GameEngine): string | null {
    const abilities = engine.getLocalPlayerUnit()?.abilities ?? [];
    if (!abilities.includes(WIND_BLADE_ABILITY_ID)) return `Wind Blade (${WIND_BLADE_ABILITY_ID}) is not in the hand`;
    if (!abilities.includes(WIND_SLASH_ABILITY_ID)) return `Wind Slash (${WIND_SLASH_ABILITY_ID}) is not in the hand`;
    if (!abilities.includes('0101')) return 'Dodge (0101) is missing from the hand';
    if (abilities.includes(SWIFT_DASH_ABILITY_ID)) return `Swift Dash (${SWIFT_DASH_ABILITY_ID}) came with the core, not its own node`;
    return null;
}

export const winddancerLoadoutScenario: ScenarioDefinition = {
    id: 'winddancer_loadout',
    title: 'Winddancer Core loadout: the core alone gives Wind Blade and Wind Slash, and Dodge stays',
    category: 'ability',
    maxDurationMs: 2000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 8, gridH: 6, localPlayerId: P, grass: true });
        spawnWinddancer(engine, { x: 120, y: 120 }, CORE_ONLY_NODES);
        return engine;
    },
    getInitialOrders() {
        return [];
    },
    assertPass(engine) {
        return loadoutProblem(engine) === null;
    },
    failureMessage(engine) {
        return loadoutProblem(engine) ?? 'not finished';
    },
};

export const WINDDANCER_SCENARIOS: ScenarioDefinition[] = [
    windBladeConvergeScenario,
    swiftDashWingsScenario,
    windSlashComboScenario,
    galeSpinClearsScenario,
    whirlingEdgeLoopScenario,
    winddancerLoadoutScenario,
];
