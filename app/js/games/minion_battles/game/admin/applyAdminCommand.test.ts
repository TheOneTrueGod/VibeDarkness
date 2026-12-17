/**
 * Admin commands in the engine (Design D2 of `docs/plans/admin-join-in-progress.md`): each kind's effect through
 * `applyAdminCommand`, and admin rows in the order queue (applied before unit orders, never clamped, applied once,
 * carried by checkpoints).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { GameEngine } from '../GameEngine';
import { resetGameObjectIdCounter } from '../GameObject';
import type { Unit } from '../units/Unit';
import type { BattleOrder } from '../types';
import { TerrainGrid } from '../../terrain/TerrainGrid';
import { TerrainManager } from '../../terrain/TerrainManager';
import { TerrainType } from '../../terrain/TerrainType';
import { PLAYER_CHARACTER_ID } from '../units/unit_defs/unitDef';
import { CORE_ITEM_IDS } from '../../character_defs/items';
import { KNOWLEDGE_REACTIONS } from '../../../../accountKnowledge';
import { buildAdminCommandOrder, type AdminCommand, type AdminCommandPayload } from './adminCommandTypes';
import { applyAdminCommand, validateAdminCommand } from './applyAdminCommand';

const P1 = TINY_BATTLE_PLAYER_ID;
const ADMIN = 'admin_p';
const GRID = 12;
const CELL = 40;
const STICK = '002';

let seq = 0;
function payload(command: AdminCommand, commandId = `cmd_${++seq}`): AdminCommandPayload {
    return { commandId, issuerPlayerId: ADMIN, command };
}

function cellCentre(engine: GameEngine, col: number, row: number): { x: number; y: number } {
    return engine.terrainManager!.grid.gridToWorld(col, row);
}

/** Tiny battle: P1 at (1,1) with a far-future marker order (so no pause plane forms), dummies A at (3,3), B at (6,6). */
function buildEngine(): { engine: GameEngine; p1: Unit; a: Unit; b: Unit } {
    resetGameObjectIdCounter(1);
    const engine = buildTinyBattleEngine({ gridW: GRID, gridH: GRID, cellSize: CELL, localPlayerId: P1 });
    const p1 = spawnTinyPlayerUnit(engine, { playerId: P1, ...cellCentre(engine, 1, 1), abilities: [] });
    const a = placeTargetDummy(engine, cellCentre(engine, 3, 3), 'dummy_a');
    const b = placeTargetDummy(engine, cellCentre(engine, 6, 6), 'dummy_b');
    keepRunning(engine, p1);
    return { engine, p1, a, b };
}

/** A pending order far ahead stops `p1` from owing an order, so ticks run without pause planes. */
function keepRunning(engine: GameEngine, unit: Unit): void {
    engine.state.orderMgr.queueOrder(10_000, { unitId: unit.id, abilityId: 'wait', targets: [], endTurn: true });
}

function waitOrder(unitId: string): BattleOrder {
    return { unitId, abilityId: 'wait', targets: [], endTurn: true };
}

function queueAdmin(engine: GameEngine, atTick: number, p: AdminCommandPayload): void {
    engine.state.orderMgr.queueOrder(atTick, buildAdminCommandOrder(p));
}

function isAliveById(engine: GameEngine, unitId: string): boolean {
    return engine.getUnit(unitId)?.isAlive() ?? false;
}

let warnSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
    warnSpy.mockRestore();
});

describe('applyAdminCommand: each kind', () => {
    it('healUnit restores a damaged unit to its effective max hp', () => {
        const { engine, a } = buildEngine();
        a.hp = 10;
        expect(applyAdminCommand(engine, payload({ kind: 'healUnit', unitId: a.id }))).toBe(true);
        expect(a.hp).toBe(a.getEffectiveMaxHp());
        engine.destroy();
    });

    it('killUnit sets hp 0, deactivates the unit and emits unit_died with no killer', () => {
        const { engine, a } = buildEngine();
        const died: { unitId: string; killerUnitId: string | null }[] = [];
        engine.eventBus.on('unit_died', (e) => died.push({ unitId: e.unitId, killerUnitId: e.killerUnitId ?? null }));
        expect(applyAdminCommand(engine, payload({ kind: 'killUnit', unitId: a.id }))).toBe(true);
        expect(a.hp).toBe(0);
        expect(a.active).toBe(false);
        expect(died).toEqual([{ unitId: a.id, killerUnitId: null }]);
        engine.destroy();
    });

    it('moveUnit places the unit on the open cell nearest the point and clears its movement', () => {
        const { engine, a } = buildEngine();
        engine.terrainManager!.grid.set(9, 9, TerrainType.Rock);
        const click = cellCentre(engine, 9, 9);
        expect(applyAdminCommand(engine, payload({ kind: 'moveUnit', unitId: a.id, at: click }))).toBe(true);
        // Ring 1 around the rock cell starts at its top-left neighbour.
        expect({ x: a.x, y: a.y }).toEqual(cellCentre(engine, 8, 8));
        expect(a.movement).toBeFalsy();
        engine.destroy();
    });

    it("takeControl gives the unit to the issuer, records its previous owner and drops its queued orders", () => {
        const { engine, a } = buildEngine();
        engine.state.orderMgr.queueOrder(50, waitOrder(a.id));
        expect(applyAdminCommand(engine, payload({ kind: 'takeControl', unitId: a.id }))).toBe(true);
        expect(a.ownerId).toBe(ADMIN);
        expect(engine.npcControl.getControlOverride(a.id)).toEqual({ previousOwnerId: 'ai' });
        expect(engine.state.orderMgr.hasAnyPendingOrderForUnit(a.id, 0)).toBe(false);
        engine.destroy();
    });

    it('releaseControl restores the previous owner; without a take-over it is rejected', () => {
        const { engine, a } = buildEngine();
        const release = payload({ kind: 'releaseControl', unitId: a.id });
        expect(validateAdminCommand(engine, release)).toEqual({ ok: false, reason: 'not_taken_over' });
        applyAdminCommand(engine, payload({ kind: 'takeControl', unitId: a.id }));
        expect(applyAdminCommand(engine, release)).toBe(true);
        expect(a.ownerId).toBe('ai');
        expect(engine.npcControl.getControlOverride(a.id)).toBeUndefined();
        engine.destroy();
    });

    it('spawnUnitDef summons the def from its base template under AI or under the issuer', () => {
        const { engine } = buildEngine();
        const at = cellCentre(engine, 9, 2);
        const before = new Set(engine.units.map((u) => u.id));
        applyAdminCommand(
            engine,
            payload({ kind: 'spawnUnitDef', characterId: 'alpha_wolf', teamId: 'enemy', at, control: 'ai' }),
        );
        const aiWolf = engine.units.find((u) => !before.has(u.id))!;
        expect(aiWolf.characterId).toBe('alpha_wolf');
        expect(aiWolf.teamId).toBe('enemy');
        expect(aiWolf.ownerId).toBe('ai');
        expect({ x: aiWolf.x, y: aiWolf.y }).toEqual(at);

        before.add(aiWolf.id);
        applyAdminCommand(
            engine,
            payload({ kind: 'spawnUnitDef', characterId: 'alpha_wolf', teamId: 'enemy', at, control: 'issuer' }),
        );
        const myWolf = engine.units.find((u) => !before.has(u.id))!;
        expect(myWolf.ownerId).toBe(ADMIN);
        expect(myWolf.id).not.toBe(aiWolf.id);
        // Summoned under the issuer = summoned under AI and taken over, so it can be released back to its AI.
        expect(engine.npcControl.getControlOverride(myWolf.id)).toEqual({ previousOwnerId: 'ai' });

        expect(
            validateAdminCommand(
                engine,
                payload({ kind: 'spawnUnitDef', characterId: 'not_a_unit_def', teamId: 'enemy', at, control: 'ai' }),
            ),
        ).toEqual({ ok: false, reason: 'unknown_unit_def' });
        engine.destroy();
    });

    it('joinCharacter spawns the issuer\'s character at the clicked tile and registers its research and knowledge', () => {
        const { engine } = buildEngine();
        const at = cellCentre(engine, 8, 3);
        const ok = applyAdminCommand(
            engine,
            payload({
                kind: 'joinCharacter',
                at,
                character: {
                    characterId: 'char_admin',
                    name: 'Admin Hero',
                    portraitId: 'warrior',
                    equippedItemIds: [CORE_ITEM_IDS.CommandCore, STICK],
                    researchTrees: { weapons: ['throw_rock'] },
                    knowledgeKeys: [KNOWLEDGE_REACTIONS],
                },
            }),
        );
        expect(ok).toBe(true);
        const hero = engine.units.find((u) => u.ownerId === ADMIN && u.characterId === PLAYER_CHARACTER_ID)!;
        expect(hero).toBeDefined();
        expect(hero.teamId).toBe('player');
        expect(hero.name).toBe('Admin Hero');
        expect({ x: hero.x, y: hero.y }).toEqual(at);
        expect(engine.playerResearchTreesByPlayer[ADMIN]).toBeDefined();
        expect(engine.playerKnowledgeKeysByPlayer[ADMIN]).toContain(KNOWLEDGE_REACTIONS);
        engine.destroy();
    });

    it('joinCharacter without a name or portrait is rejected', () => {
        const { engine } = buildEngine();
        const character = {
            characterId: 'c',
            name: '',
            portraitId: 'warrior',
            equippedItemIds: [],
            researchTrees: {},
        };
        const at = cellCentre(engine, 8, 3);
        expect(validateAdminCommand(engine, payload({ kind: 'joinCharacter', at, character }))).toEqual({
            ok: false,
            reason: 'missing_name',
        });
        expect(
            validateAdminCommand(
                engine,
                payload({ kind: 'joinCharacter', at, character: { ...character, name: 'A', portraitId: '' } }),
            ),
        ).toEqual({ ok: false, reason: 'missing_portrait' });
        expect(
            validateAdminCommand(
                engine,
                payload({ kind: 'joinCharacter', at: { x: -5, y: 10 }, character: { ...character, name: 'A' } }),
            ),
        ).toEqual({ ok: false, reason: 'out_of_bounds' });
        engine.destroy();
    });

    it('addWorldModifier adds a preset, setWorldModifierDisabled toggles it, unknown ids are rejected', () => {
        const { engine } = buildEngine();
        expect(applyAdminCommand(engine, payload({ kind: 'addWorldModifier', presetId: 'rainyStorm' }))).toBe(true);
        const storm = engine.getWorldModifiersDebugSnapshot().find((m) => m.id === 'rainy_storm');
        expect(storm?.disabled).toBe(false);

        expect(
            applyAdminCommand(
                engine,
                payload({ kind: 'setWorldModifierDisabled', modifierId: 'rainy_storm', disabled: true }),
            ),
        ).toBe(true);
        expect(engine.getWorldModifiersDebugSnapshot().find((m) => m.id === 'rainy_storm')?.disabled).toBe(true);

        expect(
            validateAdminCommand(
                engine,
                payload({ kind: 'setWorldModifierDisabled', modifierId: 'no_such_modifier', disabled: true }),
            ),
        ).toEqual({ ok: false, reason: 'unknown_modifier' });
        engine.destroy();
    });
});

describe('applyAdminCommand: invalid commands', () => {
    it('an invalid command still mixes the fingerprint and changes nothing else', () => {
        const { engine } = buildEngine();
        const stateBefore = JSON.stringify(engine.toJSON());
        const hashBefore = engine.getRuntimeFingerprintHex();
        expect(applyAdminCommand(engine, payload({ kind: 'killUnit', unitId: 'no_such_unit' }))).toBe(false);
        expect(engine.getRuntimeFingerprintHex()).not.toBe(hashBefore);
        expect(JSON.stringify(engine.toJSON())).toBe(stateBefore);
        engine.destroy();
    });

    it('a dead unit cannot be healed, moved or taken over', () => {
        const { engine, a } = buildEngine();
        applyAdminCommand(engine, payload({ kind: 'killUnit', unitId: a.id }));
        for (const command of [
            { kind: 'healUnit', unitId: a.id },
            { kind: 'takeControl', unitId: a.id },
            { kind: 'moveUnit', unitId: a.id, at: cellCentre(engine, 5, 5) },
        ] as AdminCommand[]) {
            expect(validateAdminCommand(engine, payload(command))).toEqual({ ok: false, reason: 'unit_dead' });
        }
        engine.destroy();
    });

    it('two engines applying the same command reach the same fingerprint', () => {
        const one = buildEngine();
        const two = buildEngine();
        const p = payload({ kind: 'killUnit', unitId: 'dummy_b' });
        applyAdminCommand(one.engine, p);
        applyAdminCommand(two.engine, structuredClone(p));
        expect(one.engine.getRuntimeFingerprintHex()).toBe(two.engine.getRuntimeFingerprintHex());
        one.engine.destroy();
        two.engine.destroy();
    });
});

describe('admin rows in the order queue', () => {
    it('applies at its tick, and hasAdminCommand is true while queued and after apply', () => {
        const { engine, b } = buildEngine();
        const kill = payload({ kind: 'killUnit', unitId: b.id });
        queueAdmin(engine, 3, kill);
        expect(engine.state.orderMgr.hasAdminCommand(kill.commandId)).toBe(true);
        engine.stepSimulationFixedTicks(2);
        expect(engine.gameTick).toBe(2);
        expect(isAliveById(engine, b.id)).toBe(true);
        engine.stepSimulationFixedTicks(1);
        expect(isAliveById(engine, b.id)).toBe(false);
        expect(engine.state.orderMgr.hasAdminCommand(kill.commandId)).toBe(true);
        expect(engine.pendingOrders.some((o) => o.order.adminCommand !== undefined)).toBe(false);
        engine.destroy();
    });

    it('applies before the unit orders of its tick (a killed unit\'s order no-ops)', () => {
        const run = (withKill: boolean): Unit => {
            const { engine, a } = buildEngine();
            engine.state.orderMgr.queueOrder(3, waitOrder(a.id));
            if (withKill) queueAdmin(engine, 3, payload({ kind: 'killUnit', unitId: a.id }));
            engine.stepSimulationFixedTicks(3);
            engine.destroy();
            return a;
        };
        // Control: without the kill, the wait order starts its wait window.
        expect(run(false).waitMinEndTime).not.toBeNull();
        const killed = run(true);
        expect(killed.isAlive()).toBe(false);
        expect(killed.waitMinEndTime).toBeNull();
    });

    it('at a pause plane, a row for the plane tick applies before the waiter\'s confirmed order', () => {
        resetGameObjectIdCounter(1);
        const engine = buildTinyBattleEngine({ gridW: GRID, gridH: GRID, cellSize: CELL, localPlayerId: P1 });
        const p1 = spawnTinyPlayerUnit(engine, { playerId: P1, ...cellCentre(engine, 1, 1), abilities: [] });
        for (let i = 0; i < 10 && !engine.waitingForOrders; i++) engine.stepSimulationFixedTicks(1);
        const plane = engine.waitingForOrders!;
        expect(plane.waiters.map((w) => w.unitId)).toEqual([p1.id]);
        expect(engine.gameTick).toBe(plane.atTick - 1);

        queueAdmin(engine, plane.atTick, payload({ kind: 'killUnit', unitId: p1.id }));
        // Still paused: the row waits for the plane tick.
        expect(p1.isAlive()).toBe(true);
        engine.state.orderMgr.applyOrder(waitOrder(p1.id));
        engine.stepSimulationFixedTicks(1);
        expect(engine.gameTick).toBe(plane.atTick);
        expect(p1.isAlive()).toBe(false);
        expect(p1.waitMinEndTime).toBeNull();
        engine.destroy();
    });

    it('a take-over on the same tick drops the unit\'s due order', () => {
        const { engine, a } = buildEngine();
        engine.state.orderMgr.queueOrder(3, waitOrder(a.id));
        queueAdmin(engine, 3, payload({ kind: 'takeControl', unitId: a.id }));
        engine.stepSimulationFixedTicks(3);
        expect(a.ownerId).toBe(ADMIN);
        expect(a.waitMinEndTime).toBeNull();
        engine.destroy();
    });

    it('applies rows of the same tick in commandId order', () => {
        const { engine, a } = buildEngine();
        // 'cmd_a_move' runs before 'cmd_b_kill' whatever the queue order: the unit moves, then dies.
        const moveTo = cellCentre(engine, 9, 2);
        queueAdmin(engine, 2, payload({ kind: 'killUnit', unitId: a.id }, 'cmd_b_kill'));
        queueAdmin(engine, 2, payload({ kind: 'moveUnit', unitId: a.id, at: moveTo }, 'cmd_a_move'));
        engine.stepSimulationFixedTicks(2);
        expect({ x: a.x, y: a.y }).toEqual(moveTo);
        expect(a.isAlive()).toBe(false);
        engine.destroy();
    });

    it('a row for a tick already passed is dropped, not clamped', () => {
        const { engine, b } = buildEngine();
        engine.stepSimulationFixedTicks(5);
        const kill = payload({ kind: 'killUnit', unitId: b.id });
        queueAdmin(engine, 3, kill);
        expect(engine.state.orderMgr.hasAdminCommand(kill.commandId)).toBe(false);
        engine.stepSimulationFixedTicks(3);
        expect(isAliveById(engine, b.id)).toBe(true);
        engine.destroy();
    });

    it('a row for the current tick applies immediately', () => {
        const { engine, b } = buildEngine();
        engine.stepSimulationFixedTicks(2);
        queueAdmin(engine, engine.gameTick, payload({ kind: 'killUnit', unitId: b.id }));
        expect(b.isAlive()).toBe(false);
        engine.destroy();
    });

    it('a repeated row is applied once (same tick, another tick, or after it applied)', () => {
        const { engine } = buildEngine();
        const at = cellCentre(engine, 9, 9);
        const spawn = payload({ kind: 'spawnUnitDef', characterId: 'alpha_wolf', teamId: 'enemy', at, control: 'ai' });
        queueAdmin(engine, 2, spawn);
        queueAdmin(engine, 2, structuredClone(spawn));
        queueAdmin(engine, 3, structuredClone(spawn));
        engine.stepSimulationFixedTicks(2);
        queueAdmin(engine, engine.gameTick, structuredClone(spawn));
        queueAdmin(engine, engine.gameTick + 1, structuredClone(spawn));
        engine.stepSimulationFixedTicks(2);
        expect(engine.units.filter((u) => u.characterId === 'alpha_wolf')).toHaveLength(1);
        engine.destroy();
    });

    it('a malformed admin row is dropped and never reaches a unit', () => {
        const { engine } = buildEngine();
        engine.state.orderMgr.queueOrder(2, {
            unitId: 'admin:bad',
            abilityId: 'admin_command',
            targets: [],
            endTurn: false,
            adminCommand: { commandId: 'bad id!', issuerPlayerId: ADMIN, command: { kind: 'killUnit', unitId: 'dummy_a' } },
        } as BattleOrder);
        expect(engine.pendingOrders.some((o) => o.order.unitId === 'admin:bad')).toBe(false);
        engine.destroy();
    });

    it('a pending row survives toJSON -> fromJSON and still applies', () => {
        const { engine, b } = buildEngine();
        const kill = payload({ kind: 'killUnit', unitId: b.id });
        queueAdmin(engine, 4, kill);
        engine.stepSimulationFixedTicks(1);
        // Through JSON text, as a checkpoint travels.
        const json = JSON.parse(JSON.stringify(engine.toJSON())) as ReturnType<GameEngine['toJSON']>;
        engine.destroy();

        const restored = GameEngine.fromJSON(
            json,
            P1,
            new TerrainManager(new TerrainGrid(GRID, GRID, CELL, TerrainType.Grass)),
        );
        expect(restored.state.orderMgr.hasAdminCommand(kill.commandId)).toBe(true);
        restored.stepSimulationFixedTicks(2);
        expect(isAliveById(restored, b.id)).toBe(true);
        restored.stepSimulationFixedTicks(1);
        expect(restored.gameTick).toBe(4);
        expect(isAliveById(restored, b.id)).toBe(false);
        restored.destroy();
    });
});
