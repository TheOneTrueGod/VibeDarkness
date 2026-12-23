import { describe, it, expect } from 'vitest';
import { GameEngine } from '../../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../../game/GameObject';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { registerWorldOfDarknessSegments } from '../registerSegments';
import { MISSION_MAP } from '../../index';
import { hasUnitTag, UnitTag } from '../../../game/units/unitTag';
import { WorldOfDarknessStoryline } from '../WorldOfDarkness';
import {
    COURT_CRYSTAL_COUNT,
    COURT_CRYSTAL_START_TILES,
    COURT_MAGICIAN_MISSION,
    COURT_MAGICIAN_MISSION_ID,
    COURT_MAGICIAN_PLAYER_SPAWN_POINTS,
} from './013_court_magician';
import { BOSS_ARENA_CENTER, BOSS_ARENA_SIZE } from '../MapSegments/0_0_boss_arena';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';

registerWorldOfDarknessSegments();

function initMission(): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 42 });
    COURT_MAGICIAN_MISSION.initializeGameState(engine, {
        playerUnits: [{ playerId: 'p1', name: 'P1', portraitId: 'warrior' }],
        localPlayerId: 'p1',
        eventBus: engine.eventBus,
        equippedItemsByPlayer: { p1: ['004'] },
        terrainManager: new TerrainManager(COURT_MAGICIAN_MISSION.createTerrain()),
    });
    return engine;
}

describe('CourtMagicianMission', () => {
    it('is registered, sits in admin Chapter 0 and uses the circle arena', () => {
        expect(MISSION_MAP[COURT_MAGICIAN_MISSION_ID]).toBe(COURT_MAGICIAN_MISSION);
        const ch0 = WorldOfDarknessStoryline.chapters!.find((c) => c.id === 'wod_ch0')!;
        expect(ch0.missionIds).toContain(COURT_MAGICIAN_MISSION_ID);
        const terrain = COURT_MAGICIAN_MISSION.createTerrain();
        expect(terrain.width).toBe(BOSS_ARENA_SIZE);
        expect(terrain.height).toBe(BOSS_ARENA_SIZE);
        for (const t of [...COURT_CRYSTAL_START_TILES, ...COURT_MAGICIAN_PLAYER_SPAWN_POINTS]) {
            expect(terrain.isPassable((t.col + 0.5) * CELL_SIZE, (t.row + 0.5) * CELL_SIZE)).toBe(true);
        }
    });

    it('spawns the magician at the centre between two untouchable crystals, with the party on the west road', () => {
        const engine = initMission();
        const mage = engine.units.find((u) => u.characterId === 'court_magician')!;
        expect(mage).toBeDefined();
        expect(Math.floor(mage.x / CELL_SIZE)).toBe(BOSS_ARENA_CENTER.col);
        expect(hasUnitTag(mage, UnitTag.Boss)).toBe(true);
        const crystals = engine.units.filter((u) => u.characterId === 'court_crystal');
        expect(crystals).toHaveLength(COURT_CRYSTAL_COUNT);
        for (const c of crystals) {
            expect(hasUnitTag(c, UnitTag.Invincible)).toBe(true);
            expect(c.teamId).toBe(mage.teamId);
        }
        const player = engine.units.find((u) => u.teamId === 'player')!;
        expect(player.x).toBeLessThan(mage.x);
        engine.destroy();
    });

    it('AI smoke: the magician works through his kit, moves his crystals and blinks away from a player in his face', () => {
        const engine = initMission();
        const mage = engine.units.find((u) => u.characterId === 'court_magician')!;
        const player = engine.units.find((u) => u.teamId === 'player')!;
        const crystals = engine.units.filter((u) => u.characterId === 'court_crystal');
        const start = crystals.map((c) => ({ x: c.x, y: c.y }));
        const used = new Set<string>();
        engine.eventBus.on('ability_used', (e) => {
            if (engine.getUnit(e.unitId)?.characterId === 'court_crystal') used.add(e.abilityId);
        });
        let blinked = false;
        for (let i = 0; i < 40 * 60; i++) {
            // The "player" stands in his face (refreshed every tick so blinking away is the only escape).
            if (Math.hypot(player.x - mage.x, player.y - mage.y) > 60) {
                player.x = mage.x - 40;
                player.y = mage.y;
                player.hp = player.maxHp;
            }
            const before = { x: mage.x, y: mage.y };
            resolveParallelOrderPause(engine);
            engine.stepSimulationFixedTicks(1);
            if (Math.hypot(mage.x - before.x, mage.y - before.y) > 100) blinked = true;
        }
        expect([...used]).toEqual(expect.arrayContaining(['1404', '1408', '1409']));
        expect(blinked).toBe(true);
        expect(crystals.some((c, i) => Math.hypot(c.x - start[i]!.x, c.y - start[i]!.y) > CELL_SIZE)).toBe(true);
        engine.destroy();
    });

    /** Holds the player at mid range (no Blinks), records each crystal attack, and keeps his HP at `hpShare`. */
    function recordCrystalAttacks(hpShare: number, seconds: number, onTick?: (engine: GameEngine) => void) {
        const engine = initMission();
        const mage = engine.units.find((u) => u.characterId === 'court_magician')!;
        const player = engine.units.find((u) => u.teamId === 'player')!;
        const casts: { t: number; unitId: string; id: string }[] = [];
        engine.eventBus.on('ability_used', (e) => {
            if (engine.getUnit(e.unitId)?.characterId === 'court_crystal') {
                casts.push({ t: engine.gameTime, unitId: e.unitId, id: e.abilityId });
            }
        });
        mage.takeDamage(Math.round(mage.maxHp * (1 - hpShare)), player.id, engine.eventBus);
        for (let i = 0; i < seconds * 60; i++) {
            player.hp = player.maxHp;
            const d = Math.hypot(player.x - mage.x, player.y - mage.y);
            if (Math.abs(d - 230) > 30) {
                const a = Math.atan2(player.y - mage.y, player.x - mage.x);
                player.x = mage.x + Math.cos(a) * 230;
                player.y = mage.y + Math.sin(a) * 230;
            }
            resolveParallelOrderPause(engine);
            engine.stepSimulationFixedTicks(1);
            onTick?.(engine);
        }
        engine.destroy();
        return casts;
    }

    it('orders one crystal at a time, taking turns, with a gap that shrinks as he loses HP', () => {
        const gapsOf = (casts: { t: number }[]) => casts.slice(1).map((c, i) => c.t - casts[i]!.t);
        const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
        const fresh = recordCrystalAttacks(1, 20);
        expect(Math.min(...gapsOf(fresh))).toBeGreaterThan(1.45);
        for (let i = 1; i < fresh.length; i++) expect(fresh[i]!.unitId).not.toBe(fresh[i - 1]!.unitId);

        const worn = recordCrystalAttacks(0.1, 20);
        expect(Math.min(...gapsOf(worn))).toBeGreaterThan(0.55);
        expect(median(gapsOf(worn))).toBeLessThan(0.7);
        expect(new Set(worn.map((c) => c.unitId)).size).toBeGreaterThan(4);
    });

    it('the Crystal Laser cuts off every crystal attack, and none starts until it is over', () => {
        let lasers = 0;
        let wasFiring = false;
        recordCrystalAttacks(0.1, 25, (engine) => {
            const mage = engine.units.find((u) => u.characterId === 'court_magician')!;
            const cast = mage.activeAbilities.find((a) => a.abilityId === '1490');
            if (cast && !wasFiring) lasers++;
            if (cast && wasFiring) {
                const busy = engine.units.filter((u) => u.characterId === 'court_crystal' && u.activeAbilities.length > 0);
                expect(busy).toHaveLength(0);
            }
            wasFiring = cast !== undefined;
        });
        expect(lasers).toBeGreaterThan(0);
    });

    it('AI smoke: enraged, he stops time for the Crystal Laser', () => {
        const engine = initMission();
        const mage = engine.units.find((u) => u.characterId === 'court_magician')!;
        const player = engine.units.find((u) => u.teamId === 'player')!;
        player.x = mage.x - 200;
        player.y = mage.y;
        const used = new Set<string>();
        let sawTimeStop = false;
        engine.eventBus.on('ability_used', (e) => {
            if (e.unitId === mage.id) used.add(e.abilityId);
        });
        engine.eventBus.on('time_stop_started', () => {
            sawTimeStop = true;
        });
        mage.takeDamage(Math.ceil(mage.maxHp * 0.6), player.id, engine.eventBus);
        for (let i = 0; i < 25 * 60; i++) {
            player.hp = player.maxHp;
            resolveParallelOrderPause(engine);
            engine.stepSimulationFixedTicks(1);
        }
        expect(hasUnitTag(mage, UnitTag.Enraged)).toBe(true);
        expect(used.has('1490')).toBe(true);
        expect(sawTimeStop).toBe(true);
        engine.destroy();
    });
});
