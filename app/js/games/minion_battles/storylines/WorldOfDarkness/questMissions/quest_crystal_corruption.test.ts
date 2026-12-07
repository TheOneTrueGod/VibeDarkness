import { describe, expect, it } from 'vitest';
import {
    QUEST_CRYSTAL_CORRUPTION,
    QUEST_CRYSTAL_COUNT,
    QUEST_CRYSTAL_FIRST_PURIFY_ROUND,
    QUEST_CRYSTAL_OBJECTIVE_ELIMINATE,
    QUEST_CRYSTAL_OBJECTIVE_HOLD_OUT,
    QUEST_CRYSTAL_PURIFY_ORDER,
} from './quest_crystal_corruption';
import { CRYSTAL_CORRUPTION, CRYSTAL_CORRUPTION_CAVE_COL } from '../missions/004b_crystal_corruption';
import { CRYSTAL_POINTS } from '../MapSegments/50_50_crystal_cave';
import type { LevelEventConvertSpecialTile } from '../../types';
import { GameEngine } from '../../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../../game/GameObject';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { ROUND_DURATION } from '../../../game/gameConstants';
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

        expect(engine.getBattleObjectiveRows().some((r) => r.id === QUEST_CRYSTAL_OBJECTIVE_ELIMINATE)).toBe(true);
        expect(messages).toEqual([]);
        engine.destroy();
    });
});
