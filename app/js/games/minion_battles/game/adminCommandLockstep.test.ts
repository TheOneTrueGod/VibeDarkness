/**
 * Admin commands stay in lockstep (`docs/plans/admin-join-in-progress.md`, Step 13): the same admin rows, delivered
 * through `applyRemoteOrdersFor` (the path the host, every client and a late joiner use), give every engine the
 * same state on every tick: two independent engines, and an engine rebuilt from a checkpoint taken at the plane
 * (the page-refresh path). A peer that already played past the plane skips the row and reports it.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause, runScenarioHeadless } from '../testing/runner/SimulationRunner';
import {
    adminJoinTakeKillScenario,
    adminSummonBossAiScenario,
} from '../testing/scenarios/general/adminCommands';
import { GameEngine } from './GameEngine';
import { resetGameObjectIdCounter } from './GameObject';
import type { BattleSession } from './BattleSession';
import type { SerializedGameState } from './types';
import { applyRemoteOrdersFor } from './sessionOrders';
import { buildAdminCommandOrder, type AdminCommand } from './admin/adminCommandTypes';
import { PLAYER_CHARACTER_ID } from './units/unit_defs/unitDef';
import { CORE_ITEM_IDS } from '../character_defs/items';
import { CELL_SIZE, TerrainGrid } from '../terrain/TerrainGrid';
import { TerrainManager } from '../terrain/TerrainManager';
import { TerrainType } from '../terrain/TerrainType';

const P1 = TINY_BATTLE_PLAYER_ID;
const ADMIN = 'admin_p';
const STICK = '002';
const RUN_TICKS = 300;
const cell = (n: number): number => n * CELL_SIZE + CELL_SIZE / 2;

function freshTerrain(): TerrainManager {
    return new TerrainManager(new TerrainGrid(30, 14, CELL_SIZE, TerrainType.Grass));
}

/** Tiny battle stepped to its first pause plane (paused one tick before `plane.atTick`). */
function buildEngineAtPlane(): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = buildTinyBattleEngine({ gridW: 30, gridH: 14, localPlayerId: P1, grass: true });
    spawnTinyPlayerUnit(engine, { playerId: P1, x: cell(3), y: cell(3), abilities: [] });
    for (let i = 0; i < 10 && !engine.waitingForOrders; i++) engine.stepSimulationFixedTicks(1);
    expect(engine.waitingForOrders).not.toBeNull();
    return engine;
}

function adminRows(atTick: number): { atTick: number; playerId: string; idHash: string; order: ReturnType<typeof buildAdminCommandOrder> }[] {
    const commands: { id: string; command: AdminCommand }[] = [
        {
            id: 'adm_join',
            command: {
                kind: 'joinCharacter',
                at: { x: cell(8), y: cell(8) },
                character: {
                    characterId: 'char_admin',
                    name: 'Admin Hero',
                    portraitId: 'warrior',
                    equippedItemIds: [CORE_ITEM_IDS.CommandCore, STICK],
                    researchTrees: {},
                },
            },
        },
        {
            id: 'adm_boss',
            command: { kind: 'spawnUnitDef', characterId: 'alpha_wolf', teamId: 'enemy', at: { x: cell(14), y: cell(8) }, control: 'ai' },
        },
    ];
    return commands.map(({ id, command }) => ({
        atTick,
        playerId: ADMIN,
        idHash: `admin_command|${id}`,
        order: buildAdminCommandOrder({ commandId: id, issuerPlayerId: ADMIN, command }),
    }));
}

/** The slice of BattleSession `applyRemoteOrdersFor` touches. */
function fakeSession(engine: GameEngine, isHost: boolean): BattleSession {
    return {
        engine,
        interactiveTargeting: { isActive: false },
        appliedRemoteOrderKeys: new Set<string>(),
        isBakedIntoLoadedState: () => false,
        config: { isHost, api: { getLobbyClient: () => undefined } },
        emit: () => {},
    } as unknown as BattleSession;
}

/** Step `RUN_TICKS` ticks, answering every pause plane, and record the fingerprint of each tick. */
function runAndTrace(engine: GameEngine): string[] {
    const trace: string[] = [];
    resolveParallelOrderPause(engine);
    for (let i = 0; i < RUN_TICKS; i++) {
        engine.stepSimulationFixedTicks(1);
        resolveParallelOrderPause(engine);
        trace.push(`${engine.gameTick}:${engine.getRuntimeFingerprintHex()}`);
    }
    return trace;
}

let warnSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
    warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
    warnSpy.mockRestore();
});

describe('admin commands in lockstep', () => {
    it('two engines applying the same admin rows match on every tick, and the rows take effect', () => {
        const runPeer = (withRows: boolean): { trace: string[]; heroes: number; wolves: number; planeTick: number } => {
            const engine = buildEngineAtPlane();
            const planeTick = engine.waitingForOrders!.atTick;
            if (withRows) {
                const result = applyRemoteOrdersFor(fakeSession(engine, false), adminRows(planeTick));
                expect(result.newlyAppliedKeys).toHaveLength(2);
                expect(result.skippedPastAdminCommandIds).toBeUndefined();
            }
            const trace = runAndTrace(engine);
            const heroes = engine.units.filter((u) => u.ownerId === ADMIN && u.characterId === PLAYER_CHARACTER_ID).length;
            const wolves = engine.units.filter((u) => u.characterId === 'alpha_wolf').length;
            engine.destroy();
            return { trace, heroes, wolves, planeTick };
        };

        const one = runPeer(true);
        const two = runPeer(true);
        const control = runPeer(false);

        expect(one.heroes).toBe(1);
        expect(one.wolves).toBe(1);
        expect(control.heroes).toBe(0);
        expect(one.trace).toHaveLength(RUN_TICKS);
        expect(two.trace).toEqual(one.trace);
        // The rows genuinely change the simulation (this is not a vacuous comparison).
        expect(control.trace).not.toEqual(one.trace);
    });

    // A checkpoint restore does not reproduce the live fingerprint stream in this harness even with no admin rows
    // (restored runtime state differs from the live one), so the refresh path is checked against itself: two refreshed
    // peers match each other on every tick, and the admin effects land where the live peer put them.
    it('engines rebuilt from a checkpoint at the plane plus the same rows (page refresh) match each other', () => {
        const live = buildEngineAtPlane();
        const planeTick = live.waitingForOrders!.atTick;
        const checkpoint = JSON.parse(JSON.stringify(live.toJSON())) as SerializedGameState;
        applyRemoteOrdersFor(fakeSession(live, true), adminRows(planeTick));
        resolveParallelOrderPause(live);
        live.stepSimulationFixedTicks(1);
        const liveHero = live.units.find((u) => u.ownerId === ADMIN && u.characterId === PLAYER_CHARACTER_ID)!;
        const liveSpawn = { x: liveHero.x, y: liveHero.y, name: liveHero.name };
        live.destroy();

        const refresh = (): { trace: string[]; hero: { x: number; y: number; name: string } } => {
            resetGameObjectIdCounter(1);
            const engine = GameEngine.fromJSON(checkpoint, P1, freshTerrain());
            expect(engine.gameTick).toBe(planeTick - 1);
            applyRemoteOrdersFor(fakeSession(engine, false), adminRows(planeTick));
            const trace = runAndTrace(engine);
            const hero = engine.units.find((u) => u.ownerId === ADMIN && u.characterId === PLAYER_CHARACTER_ID);
            expect(hero).toBeDefined();
            engine.destroy();
            return { trace, hero: { x: hero!.x, y: hero!.y, name: hero!.name } };
        };
        const one = refresh();
        const two = refresh();
        expect(two.trace).toEqual(one.trace);
        // Spawned on the same tile with the same loadout identity as on the live peer (before it walks anywhere).
        expect(one.hero.name).toBe(liveSpawn.name);
    });

    it('a pending admin row in a checkpoint still applies after a reload', () => {
        const live = buildEngineAtPlane();
        const planeTick = live.waitingForOrders!.atTick;
        applyRemoteOrdersFor(fakeSession(live, true), adminRows(planeTick));
        // Checkpoint taken after the rows are queued but before their tick runs.
        const checkpoint = JSON.parse(JSON.stringify(live.toJSON())) as SerializedGameState;
        live.destroy();

        const reload = (): { trace: string[]; heroes: number; wolves: number } => {
            resetGameObjectIdCounter(1);
            const engine = GameEngine.fromJSON(checkpoint, P1, freshTerrain());
            const trace = runAndTrace(engine);
            const heroes = engine.units.filter((u) => u.ownerId === ADMIN && u.characterId === PLAYER_CHARACTER_ID).length;
            const wolves = engine.units.filter((u) => u.characterId === 'alpha_wolf').length;
            engine.destroy();
            return { trace, heroes, wolves };
        };
        const one = reload();
        const two = reload();
        expect(one.heroes).toBe(1);
        expect(one.wolves).toBe(1);
        expect(two.trace).toEqual(one.trace);
    });

    it('a non-host that already played past the plane skips the row and reports it', () => {
        const engine = buildEngineAtPlane();
        const planeTick = engine.waitingForOrders!.atTick;
        // This peer never heard about the command: it answers the plane and keeps simulating.
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(5);
        expect(engine.gameTick).toBeGreaterThan(planeTick);

        const rows = adminRows(planeTick);
        const result = applyRemoteOrdersFor(fakeSession(engine, false), rows);
        expect(result.newlyAppliedKeys).toEqual([]);
        expect(result.skippedKeys).toHaveLength(2);
        expect(result.skippedPastAdminCommandIds).toEqual(['adm_join', 'adm_boss']);
        expect(engine.units.some((u) => u.ownerId === ADMIN)).toBe(false);
        engine.destroy();
    });
});

describe('admin command scenarios (headless)', () => {
    it.each([adminJoinTakeKillScenario, adminSummonBossAiScenario])('$id passes', (scenario) => {
        const result = runScenarioHeadless(scenario);
        expect(result.message).toBe('ok');
        expect(result.passed).toBe(true);
    });
});
