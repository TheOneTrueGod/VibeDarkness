/**
 * Admin command scenarios (`docs/plans/admin-join-in-progress.md`, Step 13).
 *
 * The rows are pre-queued as `BattleOrder`s carrying `adminCommand`, exactly what the order stream delivers, so
 * these also cover the queue → `applyAdminCommand` path (not just the handlers).
 *
 * - `admin_join_take_kill`: a joined character spawns from a self-contained payload at a snapped click point,
 *   take-over hands an AI dummy to the admin, and kill deactivates another.
 * - `admin_summon_boss_ai`: a summoned Boss under AI control behaves like a spawned enemy.
 */

import type { ScenarioDefinition } from '../../types';
import {
    buildTinyBattleEngine,
    MOVE_ONLY_ABILITY_ID,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../harness/buildTinyBattleEngine';
import type { GameEngine } from '../../../game/GameEngine';
import type { Unit } from '../../../game/units/Unit';
import { buildAdminCommandOrder, type AdminCommand } from '../../../game/admin/adminCommandTypes';
import { PLAYER_CHARACTER_ID } from '../../../game/units/unit_defs/unitDef';
import { hasUnitTag, UnitTag } from '../../../game/units/unitTag';
import { CORE_ITEM_IDS } from '../../../character_defs/items';
import { TerrainType } from '../../../terrain/TerrainType';

const P = TINY_BATTLE_PLAYER_ID;
const ADMIN = 'admin_p';
const GRID_W = 14;
const GRID_H = 10;
const STICK = '002';

const DUMMY_A = 'admin_dummy_a';
const DUMMY_B = 'admin_dummy_b';

function cell(engine: GameEngine, col: number, row: number): { x: number; y: number } {
    return engine.terrainManager!.grid.gridToWorld(col, row);
}

/** Zigzag along `row` so P1 keeps walking (stops the runner's idle exit). */
function zigzag(row: number): { col: number; row: number }[] {
    const path: { col: number; row: number }[] = [];
    for (let leg = 0; leg < 3; leg++) {
        if (leg % 2 === 0) for (let col = 0; col < GRID_W; col++) path.push({ col, row });
        else for (let col = GRID_W - 1; col >= 0; col--) path.push({ col, row });
    }
    return path;
}

function queueAdmin(engine: GameEngine, atTick: number, commandId: string, command: AdminCommand): void {
    engine.state.orderMgr.queueOrder(
        atTick,
        buildAdminCommandOrder({ commandId, issuerPlayerId: ADMIN, command }),
    );
}

// ============================================================================
// admin_join_take_kill
// ============================================================================

const JOIN_CLICK = { col: 9, row: 3 };

function findJoinedHero(engine: GameEngine): Unit | undefined {
    return engine.units.find(
        (u) => u.ownerId === ADMIN && u.characterId === PLAYER_CHARACTER_ID && u.teamId === 'player',
    );
}

export const adminJoinTakeKillScenario: ScenarioDefinition = {
    id: 'admin_join_take_kill',
    title: 'Admin commands: join a character at a snapped click, take over a dummy, kill another',
    category: 'general',
    generalSection: 'Admin Commands',
    maxDurationMs: 3000,

    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: GRID_W, gridH: GRID_H, localPlayerId: P });
        // The click lands on a wall: the join snaps to the nearest open cell.
        engine.terrainManager!.grid.set(JOIN_CLICK.col, JOIN_CLICK.row, TerrainType.Rock);
        spawnTinyPlayerUnit(engine, { playerId: P, ...cell(engine, 1, 1), abilities: [] });
        placeTargetDummy(engine, cell(engine, 4, 6), DUMMY_A);
        placeTargetDummy(engine, cell(engine, 7, 6), DUMMY_B);

        queueAdmin(engine, 1, 'adm_join', {
            kind: 'joinCharacter',
            at: cell(engine, JOIN_CLICK.col, JOIN_CLICK.row),
            character: {
                characterId: 'char_admin',
                name: 'Admin Hero',
                portraitId: 'warrior',
                equippedItemIds: [CORE_ITEM_IDS.CommandCore, STICK],
                researchTrees: {},
            },
        });
        queueAdmin(engine, 1, 'adm_take', { kind: 'takeControl', unitId: DUMMY_A });
        queueAdmin(engine, 1, 'adm_kill', { kind: 'killUnit', unitId: DUMMY_B });
        return engine;
    },

    getInitialOrders(engine) {
        const player = engine.getLocalPlayerUnit()!;
        return [{ unitId: player.id, abilityId: MOVE_ONLY_ABILITY_ID, targets: [], movePath: zigzag(8) }];
    },

    assertPass(engine) {
        const hero = findJoinedHero(engine);
        if (!hero || !hero.isAlive()) return false;
        const grid = engine.terrainManager!.grid;
        const clicked = grid.gridToWorld(JOIN_CLICK.col, JOIN_CLICK.row);
        if (hero.x === clicked.x && hero.y === clicked.y) return false;
        if (!grid.isPassable(hero.x, hero.y)) return false;
        const a = engine.getUnit(DUMMY_A);
        const b = engine.getUnit(DUMMY_B);
        if (!a || a.ownerId !== ADMIN || !a.isAlive()) return false;
        if (engine.npcControl.getControlOverride(DUMMY_A)?.previousOwnerId !== 'ai') return false;
        // A dead unit may already be swept out of the engine.
        return b === undefined || (!b.active && b.hp === 0);
    },

    failureMessage(engine) {
        const hero = findJoinedHero(engine);
        const a = engine.getUnit(DUMMY_A);
        const b = engine.getUnit(DUMMY_B);
        return (
            `hero=${hero ? `${hero.x},${hero.y}` : 'none'}` +
            ` | dummyA.owner=${a?.ownerId ?? 'none'}` +
            ` | dummyB.active=${b?.active} hp=${b?.hp}`
        );
    },
};

// ============================================================================
// admin_summon_boss_ai
// ============================================================================

/** A Boss-tagged enemy def with a base spawn template (see the Step 2 notes of the plan). */
const SUMMONED_BOSS_DEF = 'alpha_wolf';
const BOSS_CELL = { col: 9, row: 5 };

function findSummonedBoss(engine: GameEngine): Unit | undefined {
    return engine.units.find((u) => u.characterId === SUMMONED_BOSS_DEF);
}

export const adminSummonBossAiScenario: ScenarioDefinition = {
    id: 'admin_summon_boss_ai',
    title: 'Admin commands: a summoned boss under AI control acts like a spawned enemy',
    category: 'general',
    generalSection: 'Admin Commands',
    maxDurationMs: 6000,

    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: GRID_W, gridH: GRID_H, localPlayerId: P, grass: true });
        spawnTinyPlayerUnit(engine, { playerId: P, ...cell(engine, 3, 5), abilities: [] });
        queueAdmin(engine, 1, 'adm_boss', {
            kind: 'spawnUnitDef',
            characterId: SUMMONED_BOSS_DEF,
            teamId: 'enemy',
            at: cell(engine, BOSS_CELL.col, BOSS_CELL.row),
            control: 'ai',
        });
        return engine;
    },

    getInitialOrders(engine) {
        const player = engine.getLocalPlayerUnit()!;
        return [{ unitId: player.id, abilityId: MOVE_ONLY_ABILITY_ID, targets: [], movePath: zigzag(5) }];
    },

    assertPass(engine) {
        const boss = findSummonedBoss(engine);
        if (!boss || !boss.isAlive()) return false;
        if (!hasUnitTag(boss, UnitTag.Boss) || boss.teamId !== 'enemy' || boss.ownerId !== 'ai') return false;
        const spawn = engine.terrainManager!.grid.gridToWorld(BOSS_CELL.col, BOSS_CELL.row);
        const moved = Math.hypot(boss.x - spawn.x, boss.y - spawn.y) > 1;
        return moved || boss.activeAbilities.length > 0;
    },

    failureMessage(engine) {
        const boss = findSummonedBoss(engine);
        return boss
            ? `boss at ${boss.x.toFixed(0)},${boss.y.toFixed(0)} owner=${boss.ownerId} abilities=${boss.activeAbilities.length}`
            : 'boss was not summoned';
    },
};
