import { describe, expect, it } from 'vitest';
import {
    QUEST_CRYSTAL_CORRUPTION,
    QUEST_CRYSTAL_COUNT,
    QUEST_CRYSTAL_FIRST_PURIFY_ROUND,
    QUEST_CRYSTAL_LAST_HOLD_OUT_ROUND,
    QUEST_CRYSTAL_LAST_SPAWN_ROUND,
    QUEST_CRYSTAL_FINALE_SECONDS,
    QUEST_CRYSTAL_FINALE_WAVE_RADIUS,
    QUEST_CRYSTAL_FINALE_WAVE_SECONDS,
    QUEST_CRYSTAL_OBJECTIVE_HOLD_OUT,
    QUEST_CRYSTAL_PURIFY_ORDER,
} from './quest_crystal_corruption';
import {
    CRYSTAL_CORRUPTION,
    CRYSTAL_CORRUPTION_CAVE_COL,
    CRYSTAL_CORRUPTION_LAST_SPAWN_ROUND,
} from '../missions/004b_crystal_corruption';
import { CRYSTAL_POINTS } from '../MapSegments/50_50_crystal_cave';
import type { LevelEventContinuousSpawn, LevelEventConvertSpecialTile } from '../../types';
import { GameEngine } from '../../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../../game/GameObject';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { ROUND_DURATION } from '../../../game/gameConstants';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { UnitTag } from '../../../game/units/unitTag';
import { isDarkCreatureCharacterId } from '../../../game/units/unit_defs/unitDef';
import { registerWorldOfDarknessSegments } from '../registerSegments';
import '../../../abilities/AbilityRegistry';

registerWorldOfDarknessSegments();

function conversions(levelEvents: typeof CRYSTAL_CORRUPTION.levelEvents): LevelEventConvertSpecialTile[] {
    return (levelEvents ?? []).filter((e): e is LevelEventConvertSpecialTile => e.type === 'convertSpecialTile');
}

function startBattle(): { engine: GameEngine; messages: string[] } {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 7 });
    const terrainManager = new TerrainManager(QUEST_CRYSTAL_CORRUPTION.createTerrain());
    QUEST_CRYSTAL_CORRUPTION.initializeGameState(engine, {
        playerUnits: [{ playerId: 'p1', name: 'P1', portraitId: 'warrior' }],
        localPlayerId: 'p1',
        eventBus: engine.eventBus,
        equippedItemsByPlayer: { p1: ['004'] },
        terrainManager,
    });
    engine.registerBattleObjectives(QUEST_CRYSTAL_CORRUPTION.battleObjectives ?? []);
    const messages: string[] = [];
    engine.state.levelEventManager.setOnEmitMessage((text) => messages.push(text));
    return { engine, messages };
}

/** Jump the battle clock to `rounds` rounds in (fractional), then run level events and objectives. */
function setClock(engine: GameEngine, rounds: number): void {
    engine.gameTime = rounds * ROUND_DURATION;
    engine.roundNumber = Math.floor(rounds) + 1;
    engine.state.levelEventManager.processLevelEvents();
    engine.state.objectiveManager.processObjectives();
}

const tileAt = (engine: GameEngine, p: { col: number; row: number }) =>
    engine.specialTiles.find((t) => t.col === p.col + CRYSTAL_CORRUPTION_CAVE_COL && t.row === p.row && t.hp > 0);

const holdOutLabel = (engine: GameEngine) =>
    engine.getBattleObjectiveRows().find((r) => r.id === QUEST_CRYSTAL_OBJECTIVE_HOLD_OUT)?.label;

describe('QuestCrystalCorruptionMission', () => {
    it('stays playable when the campaign map copy is disabled', () => {
        expect(QUEST_CRYSTAL_CORRUPTION.disabled).toBe(false);
    });

    it('turns off DayLight damage through a world modifier, and only in this mission', () => {
        const { engine } = startBattle();
        engine.state.worldModifierManager.install(QUEST_CRYSTAL_CORRUPTION.worldModifiers ?? []);
        expect(engine.state.worldModifierManager.getDayLightDamageMultiplier(1)).toBe(0);
        expect(CRYSTAL_CORRUPTION.worldModifiers ?? []).toHaveLength(0);
    });

    it('stops spawning enemies just before the last hold-out round; the side mission keeps its spawns', () => {
        const spawnEnds = (events: typeof CRYSTAL_CORRUPTION.levelEvents) =>
            (events ?? [])
                .filter((e): e is LevelEventContinuousSpawn => e.type === 'continuousSpawn')
                .map((e) => e.trigger.endRound);
        const lastPurifyRound = Math.max(...conversions(QUEST_CRYSTAL_CORRUPTION.levelEvents).map((e) => e.trigger.atRound));
        expect(QUEST_CRYSTAL_LAST_HOLD_OUT_ROUND).toBe(lastPurifyRound - 1);
        expect(QUEST_CRYSTAL_LAST_SPAWN_ROUND).toBe(QUEST_CRYSTAL_LAST_HOLD_OUT_ROUND - 1);

        const questEnds = spawnEnds(QUEST_CRYSTAL_CORRUPTION.levelEvents);
        expect(questEnds.length).toBeGreaterThan(0);
        expect(questEnds.every((r) => r === QUEST_CRYSTAL_LAST_SPAWN_ROUND)).toBe(true);
        expect(spawnEnds(CRYSTAL_CORRUPTION.levelEvents).every((r) => r === CRYSTAL_CORRUPTION_LAST_SPAWN_ROUND)).toBe(true);
    });

    it('purifies from the inside out: nearest the party spawn first, farthest last', () => {
        const spawns = QUEST_CRYSTAL_CORRUPTION.playerSpawnPoints ?? [];
        const centre = {
            col: spawns.reduce((s, p) => s + p.col, 0) / spawns.length - CRYSTAL_CORRUPTION_CAVE_COL,
            row: spawns.reduce((s, p) => s + p.row, 0) / spawns.length,
        };
        const dist = (p: { col: number; row: number }) => Math.hypot(p.col - centre.col, p.row - centre.row);
        const order = conversions(QUEST_CRYSTAL_CORRUPTION.levelEvents)
            .sort((a, b) => a.trigger.atRound - b.trigger.atRound)
            .map((e) => ({ col: e.col - CRYSTAL_CORRUPTION_CAVE_COL, row: e.row }));
        expect(order).toEqual(QUEST_CRYSTAL_PURIFY_ORDER);
        expect(order).toHaveLength(QUEST_CRYSTAL_COUNT);
        const distances = order.map(dist);
        expect(distances).toEqual([...distances].sort((a, b) => a - b));
        expect(order[0]).toEqual(CRYSTAL_POINTS.crystal_4);
        expect(order[order.length - 1]).toEqual(CRYSTAL_POINTS.crystal_3);
    });

    it('starts with every crystal corrupted, rings the next one, and purifies one per round without chat', () => {
        const { engine, messages } = startBattle();
        setClock(engine, 0);
        for (const p of QUEST_CRYSTAL_PURIFY_ORDER) expect(tileAt(engine, p)?.defId).toBe('DarkCrystal');
        expect(holdOutLabel(engine)?.endsWith(`(0/${QUEST_CRYSTAL_COUNT})`)).toBe(true);

        for (let i = 0; i < QUEST_CRYSTAL_COUNT; i++) {
            const round = QUEST_CRYSTAL_FIRST_PURIFY_ROUND + i;
            const current = QUEST_CRYSTAL_PURIFY_ORDER[i]!;
            // Halfway through the round before it purifies: only the current crystal shows progress.
            setClock(engine, round - 1.5);
            expect(tileAt(engine, current)?.defId).toBe('DarkCrystal');
            expect(tileAt(engine, current)?.activationProgress).toBeCloseTo(0.5);
            for (const later of QUEST_CRYSTAL_PURIFY_ORDER.slice(i + 1)) {
                expect(tileAt(engine, later)?.activationProgress ?? 0).toBe(0);
            }
            // Round start: it is a Crystal, with no ring left over.
            setClock(engine, round - 1);
            expect(tileAt(engine, current)?.defId).toBe('Crystal');
            expect(tileAt(engine, current)?.activationProgress).toBeUndefined();
            expect(holdOutLabel(engine)?.endsWith(`(${i + 1}/${QUEST_CRYSTAL_COUNT})`)).toBe(true);
            expect(engine.isObjectiveCompleted(QUEST_CRYSTAL_OBJECTIVE_HOLD_OUT)).toBe(i === QUEST_CRYSTAL_COUNT - 1);
        }

        expect(engine.getBattleObjectiveRows().map((r) => r.id)).toEqual([QUEST_CRYSTAL_OBJECTIVE_HOLD_OUT]);
        expect(messages).toEqual([]);
        engine.destroy();
    });

    it('finale: heroes enter a cutscene, each crystal light wave destroys dark creatures, and the mission ends a second later', () => {
        const { engine } = startBattle();
        for (let r = 0; r <= QUEST_CRYSTAL_LAST_HOLD_OUT_ROUND; r++) setClock(engine, r);
        expect(engine.isObjectiveCompleted(QUEST_CRYSTAL_OBJECTIVE_HOLD_OUT)).toBe(true);

        // Park a dark creature two tiles from a crystal and one far outside every wave.
        const darkCreatures = engine.units.filter((u) => u.isAlive() && isDarkCreatureCharacterId(u.characterId));
        expect(darkCreatures.length).toBeGreaterThanOrEqual(2);
        const crystal = tileAt(engine, QUEST_CRYSTAL_PURIFY_ORDER[0]!)!;
        const [near, far] = darkCreatures;
        near!.x = (crystal.col + 2.5) * CELL_SIZE;
        near!.y = (crystal.row + 0.5) * CELL_SIZE;
        far!.x = -10 * QUEST_CRYSTAL_FINALE_WAVE_RADIUS;
        far!.y = -10 * QUEST_CRYSTAL_FINALE_WAVE_RADIUS;

        const start = engine.gameTime;
        const step = (seconds: number) => {
            engine.gameTime = start + seconds;
            engine.state.levelEventManager.processLevelEvents();
        };
        step(0.01);
        const heroes = engine.units.filter((u) => u.isPlayerControlled());
        expect(heroes.length).toBeGreaterThan(0);
        for (const hero of heroes) {
            expect(hero.tags).toContain(UnitTag.Cutscene);
            const hp = hero.hp;
            hero.takeDamage(50, null, engine.eventBus);
            expect(hero.hp).toBe(hp);
            expect(engine.state.orderMgr.shouldPauseForOrders(hero)).toBe(false);
        }

        // The finale fired at +0.01s.
        step(0.01 + QUEST_CRYSTAL_FINALE_WAVE_SECONDS);
        expect(near!.isAlive()).toBe(false);
        expect(far!.isAlive()).toBe(true);
        expect(engine.state.levelEventManager.getTerminalOutcome()).toBeNull();

        step(0.01 + QUEST_CRYSTAL_FINALE_SECONDS);
        expect(engine.state.levelEventManager.getTerminalOutcome()).toEqual({ kind: 'victory', missionResult: 'victory' });
        engine.destroy();
    });
});
