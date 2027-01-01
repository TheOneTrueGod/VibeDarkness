import { describe, expect, it } from 'vitest';
import { estimateAbilityDamagePerRound, estimateUnitDamagePerRound } from '../../abilities/abilityDamagePerRound';
import { GameEngine } from '../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../game/GameObject';
import { getEnemyHealthMultiplier } from '../../constants/enemyConstants';
import { getDefaultHp } from '../../game/units/unit_defs/unitDef';
import { CELL_SIZE, TerrainGrid } from '../../terrain/TerrainGrid';
import { TerrainManager } from '../../terrain/TerrainManager';
import { TerrainType } from '../../terrain/TerrainType';
import type { SpawnWaveEntry } from '../types';
import { ObjectiveType } from '../objectiveTypes';
import { MISSION_MAP, STORYLINES } from '..';
import {
    groupMissionsByChapter,
    missionsInItem,
    NO_CHAPTER_GROUP_KEY,
    type MissionListItem,
    type QuestListEntry,
} from './missionChapterGroups';
import { collectMissionOverlayShapes } from './missionOverlayShapes';
import { placeMissionSpawns } from './placeMissionSpawns';
import { summarizeMissionSpawns } from './missionSpawnSummary';

const wolf = (spawnCount = 1): SpawnWaveEntry => ({ characterId: 'dark_wolf', spawnCount, unitAITreeId: 'defensePoints' });

describe('abilityDamagePerRound', () => {
    it('estimates damage per round from getDamage and the cast cycle, and null when unknown', () => {
        expect(estimateAbilityDamagePerRound('0003')).toBeGreaterThan(0); // Dark Wolf Bite
        expect(estimateAbilityDamagePerRound('0005')).toBeNull(); // Alpha Wolf Summon: no damage
        expect(estimateUnitDamagePerRound(['0005'])).toBeNull();
        expect(estimateUnitDamagePerRound(['0005', '0003'])).toBe(estimateAbilityDamagePerRound('0003'));
    });
});

describe('summarizeMissionSpawns', () => {
    const mission = {
        battleObjectives: [],
        levelEvents: [
            { type: 'spawnWave' as const, trigger: { atRound: 3 }, spawns: [wolf(2)] },
            { type: 'spawnWave' as const, trigger: { afterSeconds: 25 }, spawns: [wolf(1)] },
            { type: 'continuousSpawn' as const, trigger: { intervalRounds: 0.5, startRound: 2, endRound: 6 }, spawns: [wolf(1)] },
            { type: 'spawnWave' as const, trigger: { atRound: 1 }, afterTrigger: 'gate', spawns: [wolf(1)] },
        ],
        triggers: [
            {
                id: 'gate',
                events: [{ type: 'unitEntersRegion' as const, region: { type: 'rect' as const, col: 1, row: 2, width: 3, height: 4 } }],
                actions: [{ type: 'spawnWave' as const, spawns: [wolf(4)] }, { type: 'message' as const, text: 'Ambush!' }],
            },
        ],
    };

    it('groups waves by round, rates continuous spawns per round and labels triggered spawns', () => {
        const summary = summarizeMissionSpawns(mission, { startingUnits: [], playerCount: 1 });
        const hp = getDefaultHp('dark_wolf');

        expect(summary.rounds.map((r) => r.round)).toEqual([3]);
        // atRound 3 (2 wolves) and afterSeconds 25 (round 3) merge.
        expect(summary.rounds[0].units[0].count).toBe(3);
        expect(summary.rounds[0].placements).toEqual([{ spawns: [wolf(2)] }, { spawns: [wolf(1)] }]);
        expect(summary.rounds[0].totalHp).toBe(3 * hp);
        expect(summary.rounds[0].totalDamagePerRound).toBeGreaterThan(0);

        expect(summary.continuous).toHaveLength(1);
        expect(summary.continuous[0].units[0].count).toBe(2); // every 0.5 rounds = 2 per round
        // Spawn places one interval, not the per-round rate.
        expect(summary.continuous[0].placements).toEqual([{ spawns: [wolf(1)] }]);

        expect(summary.triggered.map((g) => g.kind)).toEqual(['triggered', 'triggered']);
        expect(summary.triggered[0].detail).toContain('after trigger "gate"');
        expect(summary.triggered[1].label).toBe('Trigger "gate"');
        expect(summary.triggered[1].units[0].count).toBe(4);
        expect(summary.triggered[0].placements[0].spawns).toEqual([wolf(1)]);
        expect(summary.triggered[1].placements[0].spawns).toEqual([wolf(4)]);
        expect(summary.otherEffects).toContain('Trigger "gate": message "Ambush!"');
    });

    it('describes lines over heads, defeating units and throwing the dark back', () => {
        const summary = summarizeMissionSpawns(
            {
                levelEvents: [],
                battleObjectives: [],
                triggers: [
                    {
                        id: 'end',
                        events: [{ type: 'everyTick' as const }],
                        actions: [
                            {
                                type: 'speak' as const,
                                holdBattle: true,
                                lines: [{ characterId: 'dark_wolf', text: 'First' }, { characterId: 'dark_wolf', text: 'Second' }],
                            },
                            { type: 'defeatUnits' as const, characterId: 'dark_wolf' },
                            { type: 'pushDarkEdge' as const, tiles: 2, seconds: 1 },
                        ],
                    },
                ],
            },
            { startingUnits: [], playerCount: 1 },
        );
        const [speak, defeat, push, ...rest] = summary.otherEffects;
        expect(rest).toEqual([]);
        expect(speak).toContain('First');
        expect(speak).toContain('Second');
        expect(defeat).toContain('defeats');
        expect(push).toContain('dark edge');
    });

    it('scales enemy HP by player count', () => {
        const one = summarizeMissionSpawns(mission, { startingUnits: [], playerCount: 1 });
        const three = summarizeMissionSpawns(mission, { startingUnits: [], playerCount: 3 });
        expect(three.rounds[0].totalHp).toBe(one.rounds[0].totalHp * 3);
    });

    it('counts starting units, excluding non-enemy teams from the totals', () => {
        const summary = summarizeMissionSpawns(
            { levelEvents: [], triggers: [], battleObjectives: [] },
            {
                playerCount: 1,
                startingUnits: [
                    { characterId: 'dark_wolf', name: 'Wolf', teamId: 'enemy', baseHp: 10, stackSize: 1, abilities: ['0003'] },
                    { characterId: 'dark_wolf', name: 'Wolf', teamId: 'enemy', baseHp: 10, stackSize: 1, abilities: ['0003'] },
                    { characterId: 'dark_wolf', name: 'Pet', teamId: 'allied', baseHp: 50, stackSize: 1, abilities: ['0003'] },
                ],
            },
        );
        expect(summary.starting.units.find((u) => u.teamId === 'enemy')?.count).toBe(2);
        expect(summary.starting.totalHp).toBe(20);
        expect(summary.starting.placements).toEqual([]);
    });
});

describe('placeMissionSpawns', () => {
    it('places the wave at full size, scaled for the player count, and visible immediately', () => {
        resetGameObjectIdCounter(1);
        const grid = new TerrainGrid(10, 10, CELL_SIZE, TerrainType.Grass);
        const engine = new GameEngine();
        engine.prepareForNewGame({
            localPlayerId: 'p1',
            randomSeed: 1,
            terrainManager: new TerrainManager(grid),
        });
        const spawned = placeMissionSpawns(engine, [{ spawns: [wolf(2)] }], 3);
        expect(spawned).toHaveLength(2);
        const hp = Math.round(getDefaultHp('dark_wolf') * getEnemyHealthMultiplier(3));
        for (const unit of spawned) {
            expect(unit.maxHp).toBe(hp);
            expect(unit.spawnTimer).toBe(0);
            expect(unit.teamId).toBe('enemy');
        }
        engine.destroy();
    });
});

describe('collectMissionOverlayShapes', () => {
    it('puts trigger regions, objective areas and enemy spawn points on their layers', () => {
        const shapes = collectMissionOverlayShapes(
            {
                levelEvents: [],
                triggers: [
                    {
                        id: 't1',
                        events: [{ type: 'unitEntersRegion', region: { type: 'rect', col: 2, row: 3, width: 4, height: 5 } }],
                        actions: [],
                    },
                ],
                battleObjectives: [
                    {
                        id: 'reach',
                        label: 'Reach the gate',
                        objectiveType: ObjectiveType.ReachLocation,
                        toComplete: { type: 'allUnitsNearPosition', col: 10, row: 10, maxDistance: 2 },
                    },
                ],
            },
            { pois: [{ id: 'e1', label: 'North', col: 5, row: 6, type: 'enemySpawn' }], zones: [] },
        );
        expect(shapes.find((s) => s.layer === 'triggerZones')?.geometry).toEqual({
            type: 'rect',
            x: 2 * CELL_SIZE,
            y: 3 * CELL_SIZE,
            width: 4 * CELL_SIZE,
            height: 5 * CELL_SIZE,
        });
        expect(shapes.find((s) => s.layer === 'objectiveAreas')?.geometry).toMatchObject({ x: 8 * CELL_SIZE, width: 5 * CELL_SIZE });
        expect(shapes.find((s) => s.layer === 'spawnAreas')?.label).toContain('North');
    });
});

describe('groupMissionsByChapter', () => {
    const allMissions = Object.values(MISSION_MAP);
    const battles = allMissions.filter((m) => !m.skipBattle);
    const groups = groupMissionsByChapter(allMissions, STORYLINES);
    const items = groups.flatMap((g) => g.items);
    const listedIds = (g: { items: MissionListItem[] }) => g.items.flatMap((i) => missionsInItem(i).map((m) => m.missionId));
    const groupOf = (id: string) => groups.find((g) => listedIds(g).includes(id))?.key;
    const questItem = (questId: string) =>
        items.find((i): i is QuestListEntry => i.kind === 'quest' && i.quest.id === questId);
    const missionCategory = (id: string) =>
        items.find((i) => i.kind === 'mission' && i.mission.missionId === id)?.category;

    it('lists every battle mission and no non-combat mission outside quests, admin-only chapters last', () => {
        expect(new Set(groups.flatMap(listedIds))).toEqual(new Set(battles.map((m) => m.missionId)));
        const standalone = items.filter((i) => i.kind === 'mission').map((i) => i.mission.missionId);
        expect(new Set(standalone).size).toBe(standalone.length);
        expect(groups[0].key).toBe('world_of_darkness/wod_ch1');
        expect(listedIds(groups[0])[0]).toBe('dark_awakening');
        const keys = groups.map((g) => g.key);
        expect(keys.indexOf('world_of_darkness/wod_ch3')).toBeLessThan(keys.indexOf('world_of_darkness/wod_ch0'));
        expect(groups.find((g) => g.key === 'world_of_darkness/wod_ch0')?.adminOnly).toBe(true);
    });

    it('orders a chapter by its missionIds, with quests after the mission that unlocks their bank', () => {
        const ch3 = groups.find((g) => g.key === 'world_of_darkness/wod_ch3')!;
        const chapter = STORYLINES.flatMap((s) => s.chapters ?? []).find((c) => c.id === 'wod_ch3')!;
        const ids = listedIds(ch3);
        const standalone = ids.filter((id) => chapter.missionIds.includes(id));
        expect(standalone).toEqual(chapter.missionIds.filter((id) => battles.some((m) => m.missionId === id)));
        const orchard = ids.indexOf('quest_castle_orchard');
        const unlockAfter = STORYLINES[0].questSlotBanks!.find((b) => b.questDefId === questItem('pick_the_orchard')?.quest.id)
            ?.unlockAfterMissionId;
        expect(orchard).toBe(ids.indexOf(unlockAfter!) + 1);
    });

    it('groups a quest into one item with its non-combat slots as placeholders', () => {
        expect(groupOf('quest_castle_orchard')).toBe('world_of_darkness/wod_ch3');
        expect(groupOf('quest_castle_herb_beds')).toBe('world_of_darkness/wod_ch0');
        expect(groupOf('quest_push_north')).toBe('world_of_darkness/wod_ch2');
        expect(groupOf('swarm_pressure')).toBe('bunker_at_the_end/bunker_ch1');
        const swarmling = items.find(
            (i): i is QuestListEntry => i.kind === 'quest' && missionsInItem(i).some((m) => m.missionId === 'quest_push_north'),
        )!;
        expect(swarmling.category).toBe('sideQuest');
        expect(swarmling.slots.map((s) => s.kind)).toEqual(['mission', 'nonCombat', 'mission']);
        const last = groups[groups.length - 1];
        if (last.key === NO_CHAPTER_GROUP_KEY) expect(last.label).toBe('Not in a chapter');
    });

    it('tags boss fights and side missions', () => {
        expect(missionCategory('monster')).toBe('boss');
        expect(missionCategory('the_kings_court')).toBe('boss');
        expect(missionCategory('the_last_light')).toBe('boss');
        expect(missionCategory('training_grounds')).toBe('sideQuest'); // isSideMission
        expect(missionCategory('dark_awakening')).toBe('main');
    });
});
