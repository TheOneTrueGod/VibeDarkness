/**
 * Winddancer Core (17xx) - one AbilityTest per card plus a loadout check, all played through the real
 * order path by a player built from `CORE_ITEM_IDS.WinddancerCore` and the tree's research nodes:
 *
 *  - Wind Blade: slide, then both curved blades meet at the aim point, so an enemy there is hit twice.
 *  - Swift Dash: an enemy that is mid-cast beside the dash is swept along by a wing and its cast completes.
 *  - Wind Slash: Slash -> Wind Blade -> Slash through the combo classes; the second Slash ends the chain (built-in Combo 1).
 *  - Gale Spin: three surrounding enemies are hit on each turn of the spin, after the windup, spun clockwise around the caster and stunned.
 *  - Whirling Edge: the disc flies straight, cuts an enemy on the way, then spins at the aim.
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
    WHIRLING_EDGE_MOMENTUM_COST,
    WHIRLING_EDGE_RANGE,
    WHIRLING_EDGE_STATION_RADIUS_SCALE,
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
import { WIND_WHIRL_PROJECTILE_TYPE } from '../../../game/projectiles/projectile_defs/windBladeDef';
import { WHIRLING_EDGE_PROJECTILE_RADIUS } from '../../../card_defs/17_winddancer_core/1705_WhirlingEdge/1705Ability';
import { giveMomentum } from '../../../card_defs/17_winddancer_core/winddancerTestHelpers';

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
// 1703 - Wind Slash: Slash -> Blade -> Slash, and the second Slash ends the chain
// ---------------------------------------------------------------------------

const SLASH_START = { x: 120, y: 200 };
const SLASH_ROW_Y = SLASH_START.y;
const SLASH_PICK_SLIDE = { x: 700, y: SLASH_ROW_Y };
const SLASH_PICK_CUT = { x: 900, y: SLASH_ROW_Y };
const SLASH_FIRST_ID = 'winddancer_slash_first';
const SLASH_BLADE_ID = 'winddancer_slash_blade';
const SLASH_SECOND_ID = 'winddancer_slash_second';
/** How far ahead of the Blade's slide end its dummy stands: inside Blade's range, far past a slash's reach. */
const SLASH_BLADE_AHEAD_PX = 200;

interface SlashProgress {
    pauses: number;
    firstStart: { x: number; y: number };
    bladeAim: { x: number; y: number };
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
    if (p.pauses === 0) return 'the first Slash never opened its Combo window';
    if (p.pauses === 1) return 'Wind Blade (class B) never opened its own Combo window';
    if (p.pauses > 2) return `the chain went on: ${p.pauses} Combo windows opened, expected 2 (the second Slash ends it)`;
    if (damageTaken(engine, SLASH_FIRST_ID) < WIND_SLASH_DAMAGE) return 'the first Slash hit nothing';
    if (damageTaken(engine, SLASH_BLADE_ID) < WIND_BLADE_DAMAGE) return 'the chained Wind Blade hit nothing';
    if (damageTaken(engine, SLASH_SECOND_ID) < WIND_SLASH_DAMAGE) return 'the second Slash hit nothing';
    const first = engine.getUnit(SLASH_FIRST_ID);
    if (!first || Math.hypot(first.x - p.firstStart.x, first.y - p.firstStart.y) < 3) return 'the hit enemy was not nudged';
    if (player.activeAbilities.length > 0) return 'the chain has not finished';
    return null;
}

export const windSlashComboScenario: ScenarioDefinition = {
    id: 'winddancer_wind_slash_combo',
    title: 'Wind Slash (1703): Slash -> Wind Blade -> Slash, and its built-in Combo 1 ends the chain on the second Slash',
    category: 'ability',
    maxDurationMs: 8000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 24, gridH: 10, localPlayerId: P, grass: true });
        const player = spawnWinddancer(engine, SLASH_START);
        const slide = windSlidePx(player);
        // Every cast in the chain slides one slide length along the row first.
        const firstEnd = SLASH_START.x + slide;
        const bladeEnd = firstEnd + slide;
        const secondEnd = bladeEnd + slide;
        // Ahead and just off the slide line: inside the first arc only.
        const first = placeTargetDummy(engine, { x: firstEnd + 20, y: SLASH_ROW_Y + 45 }, SLASH_FIRST_ID);
        const bladeAim = { x: bladeEnd + SLASH_BLADE_AHEAD_PX, y: SLASH_ROW_Y };
        placeTargetDummy(engine, bladeAim, SLASH_BLADE_ID);
        // Straight ahead of the second Slash's slide end, out of the first arc's reach.
        placeTargetDummy(engine, { x: secondEnd + 50, y: SLASH_ROW_Y }, SLASH_SECOND_ID);
        slashProgress.set(engine, { pauses: 0, firstStart: { x: first.x, y: first.y }, bladeAim });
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
            // Slash is class A and combos into B or C: follow it with Wind Blade (class B).
            const aim = pixel(p.bladeAim.x, p.bladeAim.y);
            engine.state.orderMgr.applyOrder({ unitId: player.id, abilityId: WIND_BLADE_ABILITY_ID, targets: [aim, aim], endTurn: true });
            return;
        }
        if (p.pauses === 2) {
            // Blade is class B and combos into A: Slash again, its second appearance in the chain.
            engine.state.orderMgr.applyOrder({ ...slashOrder(player.id), endTurn: true });
            return;
        }
        // A third window means the chain did not end: stop waiting so the run can fail cleanly.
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
// 1705 - Whirling Edge: straight throw, a cut on the way, a spin at the aim
// ---------------------------------------------------------------------------

const EDGE_FROM = { x: 120, y: 240 };
const EDGE_AIM = { x: EDGE_FROM.x + WHIRLING_EDGE_RANGE, y: EDGE_FROM.y };
const EDGE_PATH_ID = 'winddancer_edge_path';
const EDGE_SPIN_ID = 'winddancer_edge_spin';
/** Beside the aim, outside the flying disc and inside the tripled spin. */
const EDGE_SPIN_OFFSET = WHIRLING_EDGE_PROJECTILE_RADIUS + 28;

function activeDisc(engine: GameEngine): boolean {
    return engine.projectiles.some((p) => p.active && p.projectileType === WIND_WHIRL_PROJECTILE_TYPE);
}

const discSeen = new WeakSet<GameEngine>();

function edgeProblem(engine: GameEngine): string | null {
    if (!discSeen.has(engine)) return 'the disc has not been thrown';
    if (activeDisc(engine)) return 'the disc is still flying';
    const onPath = damageTaken(engine, EDGE_PATH_ID);
    const inSpin = damageTaken(engine, EDGE_SPIN_ID);
    if (Math.abs(onPath - WHIRLING_EDGE_DAMAGE) > 0.05) {
        return `${EDGE_PATH_ID} took ${onPath} damage, expected ${WHIRLING_EDGE_DAMAGE} from the flight`;
    }
    if (Math.abs(inSpin - WHIRLING_EDGE_DAMAGE) > 0.05) {
        return `${EDGE_SPIN_ID} took ${inSpin} damage, expected ${WHIRLING_EDGE_DAMAGE} from the spin`;
    }
    const disc = engine.projectiles.find((p) => p.projectileType === WIND_WHIRL_PROJECTILE_TYPE);
    if (disc && disc.radius < WHIRLING_EDGE_PROJECTILE_RADIUS * WHIRLING_EDGE_STATION_RADIUS_SCALE - 0.5) {
        return `the disc radius is ${disc.radius}, expected it to have grown for the spin`;
    }
    return null;
}

export const whirlingEdgeLoopScenario: ScenarioDefinition = {
    id: 'winddancer_whirling_edge_loop',
    title: 'Whirling Edge (1705): the disc flies straight, cuts once on the way, then spins at the aim',
    category: 'ability',
    maxDurationMs: 5000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 16, gridH: 10, localPlayerId: P, grass: true });
        const player = spawnWinddancer(engine, EDGE_FROM);
        // Momentum starts empty. Whirling Edge spends it, so the scenario has to fill the cost first.
        giveMomentum(engine, player, WHIRLING_EDGE_MOMENTUM_COST);
        // On the line, short of the aim, so the spin (which sits at the aim) cannot reach it.
        placeTargetDummy(engine, { x: EDGE_FROM.x + 50, y: EDGE_FROM.y }, EDGE_PATH_ID);
        placeTargetDummy(engine, { x: EDGE_AIM.x, y: EDGE_AIM.y + EDGE_SPIN_OFFSET }, EDGE_SPIN_ID);
        return engine;
    },
    getInitialOrders(engine) {
        const me = engine.getLocalPlayerUnit()!.id;
        // One pick: throw to the aim. The extra pixel is ignored; the trailing aim is the throw.
        return [{
            unitId: me,
            abilityId: WHIRLING_EDGE_ABILITY_ID,
            targets: [pixel(EDGE_FROM.x, EDGE_FROM.y), pixel(EDGE_AIM.x, EDGE_AIM.y)],
        }];
    },
    assertPass(engine) {
        if (activeDisc(engine)) discSeen.add(engine);
        return edgeProblem(engine) === null;
    },
    failureMessage(engine) {
        return edgeProblem(engine) ?? 'not finished';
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
