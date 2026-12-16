/**
 * Chapter 3 scavenging quest (Forage the Garden): it resolves its two quest missions, each mission
 * builds its castle terrain with no gaps, its objectives can be walked to, the last mission ends in
 * Hunger recovery plus a reward pick, and the quest has a dedicated chapter 3 bank on the castle map.
 */

import { describe, expect, it } from 'vitest';
import type { MissionResult } from '../../../../../types';
import { GameEngine } from '../../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../../game/GameObject';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { CELL_SIZE, type TerrainGrid } from '../../../terrain/TerrainGrid';
import { TERRAIN_PROPERTIES } from '../../../terrain/TerrainType';
import { questScripts } from '../../../../../storylines/worldOfDarkness/quests.script';
import { MISSION_MAP } from '../../index';
import { QUEST_MAP } from '../../questRegistry';
import { resolveQuestSlots } from '../../questSlotResolve';
import { isQuestSlotBankUnlocked } from '../../unlock';
import { registerWorldOfDarknessSegments } from '../registerSegments';
import {
    WOD_FORAGE_THE_GARDEN_BANK,
    WOD_FORAGE_THE_GARDEN_BANK_ID,
    WOD_PICK_THE_ORCHARD_BANK,
    WOD_PICK_THE_ORCHARD_BANK_ID,
    WOD_RAID_THE_ICE_HOUSE_BANK,
    WOD_RAID_THE_ICE_HOUSE_BANK_ID,
    WorldOfDarknessStoryline,
} from '../WorldOfDarkness';
import {
    castleMapPosition,
    WOD_CH3_MIN_NODE_GAP_PX,
    WOD_CH3_SIDE_QUEST_REGION,
} from '../chapter3Map';
import { CASTLE_REACH_RADIUS_TILES, type CastleMission } from '../missions/castle/castleMission';
import { CASTLE_SPAWN_PRESETS } from '../missions/castle/castleSpawnPresets';
import { THE_CASTLE_COURTYARD_MISSION_ID } from '../missions/012_the_castle_courtyard';
import { OVERGROWN_GARDEN, OVERGROWN_GARDEN_MISSION_ID } from '../missions/019_overgrown_garden';
import { FORAGE_THE_GARDEN, FORAGE_THE_GARDEN_QUEST_ID } from '../quests/forage_the_garden';
import { PICK_THE_ORCHARD } from '../quests/pick_the_orchard';
import { RAID_THE_ICE_HOUSE } from '../quests/raid_the_ice_house';
import { QUEST_CASTLE_HERB_BEDS } from './quest_castle_herb_beds';
import { QUEST_CASTLE_ICE_HOUSE } from './quest_castle_ice_house';
import { QUEST_CASTLE_ORCHARD } from './quest_castle_orchard';
import {
    CASTLE_ICE_HOUSE_HUNGER_RECOVERY,
    FORAGE_THE_GARDEN_COMPLETION_VIGOR,
    LOCATION_CASTLE_TAG,
} from './questMissionConstants';

registerWorldOfDarknessSegments();

type Cell = { col: number; row: number };

const QUESTS = [
    { quest: FORAGE_THE_GARDEN, missions: [QUEST_CASTLE_HERB_BEDS, QUEST_CASTLE_ICE_HOUSE] },
    { quest: PICK_THE_ORCHARD, missions: [QUEST_CASTLE_ORCHARD] },
    { quest: RAID_THE_ICE_HOUSE, missions: [QUEST_CASTLE_ICE_HOUSE] },
];
const MISSIONS: CastleMission[] = [...new Set(QUESTS.flatMap((q) => q.missions))];
/** Missions whose objectives are all walk-to-a-place (the orchard's are picking apples instead). */
const REACH_MISSIONS = MISSIONS.filter((m) => m !== QUEST_CASTLE_ORCHARD);

function initMission(mission: CastleMission): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 7 });
    const terrainManager = new TerrainManager(mission.createTerrain());
    const composed = mission.composeMap();
    mission.initializeGameState(engine, {
        playerUnits: [{ playerId: 'p1', name: 'P1', portraitId: 'warrior' }],
        localPlayerId: 'p1',
        eventBus: engine.eventBus,
        equippedItemsByPlayer: { p1: ['004'] },
        terrainManager,
        terrainSegmentPOIs: composed?.pois,
        terrainSegmentZones: composed?.zones,
    });
    engine.registerBattleObjectives(mission.battleObjectives ?? []);
    return engine;
}

/** Cells reachable from `from` (4-neighbour, passable). */
function reachable(grid: TerrainGrid, from: Cell): Set<string> {
    const open = (c: number, r: number) =>
        c >= 0 && r >= 0 && c < grid.width && r < grid.height && TERRAIN_PROPERTIES[grid.get(c, r)].passable;
    const seen = new Set<string>([`${from.col},${from.row}`]);
    const queue: Cell[] = [from];
    for (let i = 0; i < queue.length; i++) {
        const { col, row } = queue[i]!;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
            const c = col + dc;
            const r = row + dr;
            if (!open(c, r) || seen.has(`${c},${r}`)) continue;
            seen.add(`${c},${r}`);
            queue.push({ col: c, row: r });
        }
    }
    return seen;
}

/** Objective cells of a castle mission (reach objectives use `allUnitsNearPosition`). */
function reachCells(mission: CastleMission): Cell[] {
    return (mission.battleObjectives ?? []).flatMap((o) =>
        o.toComplete.type === 'allUnitsNearPosition' ? [{ col: o.toComplete.col, row: o.toComplete.row }] : [],
    );
}

describe('chapter 3 scavenging quests', () => {
    it('registers both quests and resolves each to its two fixed quest missions', () => {
        for (const { quest, missions } of QUESTS) {
            expect(QUEST_MAP[quest.id], quest.id).toBe(quest);
            expect(resolveQuestSlots(quest, { runSeed: 42 })).toEqual(
                missions.map((m) => ({ kind: 'fixed', missionId: m.missionId })),
            );
            for (const m of missions) expect(MISSION_MAP[m.missionId], m.missionId).toBe(m);
        }
    });

    it('keeps the quest missions off the campaign map, with their own ids', () => {
        const onAChapter = new Set((WorldOfDarknessStoryline.chapters ?? []).flatMap((c) => c.missionIds));
        for (const m of MISSIONS) {
            expect(m.missionId.startsWith('quest_castle_'), m.missionId).toBe(true);
            expect(m.mapPosition, m.missionId).toBeUndefined();
            expect(onAChapter.has(m.missionId), m.missionId).toBe(false);
            expect(m.name).toBe(questScripts[m.missionId as keyof typeof questScripts].name);
        }
    });

    it('builds each mission from castle rooms with no empty slot, and every objective can be walked to from the entry', () => {
        for (const m of REACH_MISSIONS) {
            expect(m.mapLayout.flat().every((slot) => slot != null), m.missionId).toBe(true);
            const composed = m.composeMap()!;
            expect(composed.cols, m.missionId).toBe(m.rooms.cols * 22);
            expect(composed.rows, m.missionId).toBe(m.rooms.rows * 22);
            const grid = m.createTerrain();
            expect(TERRAIN_PROPERTIES[grid.get(m.entryCell.col, m.entryCell.row)].passable, m.missionId).toBe(true);
            const open = reachable(grid, m.entryCell);
            const cells = reachCells(m);
            expect(cells.length, m.missionId).toBe(m.battleObjectives.length);
            for (const c of cells) expect(open.has(`${c.col},${c.row}`), `${m.missionId} ${c.col},${c.row}`).toBe(true);
            // Objectives are a real walk, not at the party's feet.
            for (const c of cells) {
                expect(Math.max(Math.abs(c.col - m.entryCell.col), Math.abs(c.row - m.entryCell.row)), m.missionId)
                    .toBeGreaterThan(CASTLE_REACH_RADIUS_TILES);
            }
        }
    });

    it('forages the herb beds, then scavenges the ice house', () => {
        expect(QUEST_CASTLE_HERB_BEDS.segmentIds).toEqual(['62_48_herb_garden', '63_48_orchard']);
        expect(QUEST_CASTLE_ICE_HOUSE.segmentIds).toEqual(['63_49_ice_house']);
        for (const m of [QUEST_CASTLE_HERB_BEDS, QUEST_CASTLE_ICE_HOUSE]) {
            expect(m.spawnPreset, m.missionId).toBe(CASTLE_SPAWN_PRESETS.castle_explore);
        }
    });

    it('starts the party and the opening enemies on open ground', () => {
        for (const m of MISSIONS) {
            const engine = initMission(m);
            const grid = m.createTerrain();
            const open = reachable(grid, m.entryCell);
            const players = engine.units.filter((u) => u.teamId === 'player');
            expect(players.length, m.missionId).toBeGreaterThan(0);
            for (const u of engine.units) {
                const cell = `${Math.floor(u.x / CELL_SIZE)},${Math.floor(u.y / CELL_SIZE)}`;
                expect(open.has(cell), `${m.missionId} ${u.characterId} at ${cell}`).toBe(true);
            }
            // Scripted missions (the orchard) raise their first wave on the first tick instead.
            if (m.spawnPreset.openingMax > 0) expect(engine.units.some((u) => u.teamId !== 'player'), m.missionId).toBe(true);
            engine.destroy();
        }
    });

    it('ends the quest with a Hunger recovery beat and a food-or-resource pick', () => {
        const finales = [
            { mission: QUEST_CASTLE_ICE_HOUSE, hunger: CASTLE_ICE_HOUSE_HUNGER_RECOVERY, resource: 'vigor' },
        ] as const;
        for (const { mission, hunger, resource } of finales) {
            const phrases = mission.postMissionStory!.phrases;
            expect(phrases.map((p) => p.type), mission.missionId).toEqual(['dialogue', 'recover_hunger_auto', 'choice']);
            expect(phrases[1]).toEqual({ type: 'recover_hunger_auto', amount: hunger });
            const choice = phrases[2]!;
            if (choice.type !== 'choice') throw new Error('expected a choice');
            const actions = choice.options.map((o) => o.action);
            expect(actions.some((a) => a.type === 'recover_hunger'), mission.missionId).toBe(true);
            expect(actions.some((a) => a.type === 'grant_resources' && (a[resource] ?? 0) > 0), mission.missionId).toBe(true);
        }
        // The first mission of the quest has no reward beat.
        expect(QUEST_CASTLE_HERB_BEDS.postMissionStory).toBeUndefined();
    });

    it('gives a small completion reward and tags the quests castle only', () => {
        expect(FORAGE_THE_GARDEN.completionRewards).toEqual({ resourceDelta: { vigor: FORAGE_THE_GARDEN_COMPLETION_VIGOR } });
        for (const amount of [FORAGE_THE_GARDEN_COMPLETION_VIGOR]) {
            expect(amount).toBeGreaterThan(0);
            expect(amount).toBeLessThanOrEqual(5);
        }
        for (const quest of [FORAGE_THE_GARDEN]) {
            expect(quest.tags).toEqual([LOCATION_CASTLE_TAG]);
        }
    });

    it('places a dedicated bank on the chapter 3 castle map, unlocked by the garden', () => {
        const ch3 = WorldOfDarknessStoryline.chapters!.find((c) => c.id === 'wod_ch3')!;
        expect(ch3.questBankIds).toEqual([
            WOD_FORAGE_THE_GARDEN_BANK_ID,
            WOD_PICK_THE_ORCHARD_BANK_ID,
            WOD_RAID_THE_ICE_HOUSE_BANK_ID,
        ]);
        expect(WOD_FORAGE_THE_GARDEN_BANK.questDefId).toBe(FORAGE_THE_GARDEN_QUEST_ID);
        expect(WOD_FORAGE_THE_GARDEN_BANK.mapPosition).toEqual(castleMapPosition(63, 49));

        const banks = WorldOfDarknessStoryline.questSlotBanks ?? [];
        const victory = (missionId: string): MissionResult => ({ missionId, result: 'victory' });
        expect(isQuestSlotBankUnlocked(WOD_FORAGE_THE_GARDEN_BANK, [victory(THE_CASTLE_COURTYARD_MISSION_ID)], [], banks)).toBe(false);
        expect(isQuestSlotBankUnlocked(WOD_FORAGE_THE_GARDEN_BANK, [victory(OVERGROWN_GARDEN_MISSION_ID)], [], banks)).toBe(true);
    });

    it('offers two optional food side quests, never gating the main path', () => {
        const banks = WorldOfDarknessStoryline.questSlotBanks ?? [];
        const edges = WorldOfDarknessStoryline.edges ?? [];
        const ch3 = WorldOfDarknessStoryline.chapters!.find((c) => c.id === 'wod_ch3')!;
        const foodBanks = [
            { bank: WOD_PICK_THE_ORCHARD_BANK, mission: QUEST_CASTLE_ORCHARD },
            { bank: WOD_RAID_THE_ICE_HOUSE_BANK, mission: QUEST_CASTLE_ICE_HOUSE },
        ];
        for (const { bank, mission } of foodBanks) {
            expect(bank.isSideQuest, bank.id).toBe(true);
            expect(banks).toContain(bank);
            expect(ch3.questBankIds).toContain(bank.id);
            const quest = QUEST_MAP[bank.questDefId!]!;
            expect(quest.disabled, bank.id).toBeFalsy();
            expect(quest.completionRewards?.resourceDelta?.hunger, bank.id).toBeGreaterThan(0);
            expect(resolveQuestSlots(quest, { runSeed: 3 }), bank.id).toEqual([{ kind: 'fixed', missionId: mission.missionId }]);
            // No main-path edge waits on a side quest, and the party can enter the castle without one.
            expect(edges.some((e) => e.requiresQuestBankId === bank.id), bank.id).toBe(false);
            // Both drawn in the side-quest purple, apart from the red battle nodes.
            expect(bank.mapNodeKind, bank.id).toBe('optionalQuest');
        }
    });

    it('puts Raid the Ice House in the Side Quest box, open from the courtyard on', () => {
        const box = WOD_CH3_SIDE_QUEST_REGION;
        const banks = WorldOfDarknessStoryline.questSlotBanks ?? [];
        const ch3 = WorldOfDarknessStoryline.chapters!.find((c) => c.id === 'wod_ch3')!;
        expect(ch3.mapRegions).toEqual([box]);
        // Inside the box, with room for its title.
        const { x, y } = WOD_RAID_THE_ICE_HOUSE_BANK.mapPosition!;
        expect(x).toBeGreaterThan(box.x);
        expect(x).toBeLessThan(box.x + box.width);
        expect(y).toBeGreaterThan(box.y);
        expect(y).toBeLessThan(box.y + box.height);
        const victory = (missionId: string): MissionResult => ({ missionId, result: 'victory' });
        expect(isQuestSlotBankUnlocked(WOD_RAID_THE_ICE_HOUSE_BANK, [], [], banks)).toBe(false);
        expect(isQuestSlotBankUnlocked(WOD_RAID_THE_ICE_HOUSE_BANK, [victory(THE_CASTLE_COURTYARD_MISSION_ID)], [], banks)).toBe(true);
    });

    it('puts Pick the Orchard on its own purple node right of The Overgrown Garden, which opens it', () => {
        const box = WOD_CH3_SIDE_QUEST_REGION;
        const banks = WorldOfDarknessStoryline.questSlotBanks ?? [];
        const bank = WOD_PICK_THE_ORCHARD_BANK;
        // The Overgrown Garden sits at the herb garden's centre (the garden quadrant's bottom-left tile), the orchard
        // node one tile to its right, outside the Side Quest box.
        expect(OVERGROWN_GARDEN.mapPosition).toEqual(castleMapPosition(62, 48));
        expect(bank.mapPosition).toEqual(castleMapPosition(63, 48));
        const { x, y } = bank.mapPosition!;
        expect(x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height).toBe(false);
        expect(bank.mapNodeKind).toBe('optionalQuest');

        const victory = (missionId: string): MissionResult => ({ missionId, result: 'victory' });
        expect(isQuestSlotBankUnlocked(bank, [], [], banks)).toBe(false);
        expect(isQuestSlotBankUnlocked(bank, [victory(THE_CASTLE_COURTYARD_MISSION_ID)], [], banks)).toBe(false);
        expect(isQuestSlotBankUnlocked(bank, [victory(OVERGROWN_GARDEN_MISSION_ID)], [], banks)).toBe(true);
    });

    it('keeps every other chapter 3 node clear of the Side Quest box and of the side quest nodes', () => {
        const box = WOD_CH3_SIDE_QUEST_REGION;
        const ch3 = WorldOfDarknessStoryline.chapters!.find((c) => c.id === 'wod_ch3')!;
        const sideBankIds = [WOD_PICK_THE_ORCHARD_BANK_ID, WOD_RAID_THE_ICE_HOUSE_BANK_ID];
        const others = [
            ...ch3.missionIds.map((id) => ({ id, pos: MISSION_MAP[id]?.mapPosition })),
            ...(WorldOfDarknessStoryline.questSlotBanks ?? [])
                .filter((b) => ch3.questBankIds?.includes(b.id) && !sideBankIds.includes(b.id))
                .map((b) => ({ id: b.id, pos: b.mapPosition })),
        ];
        const mine = [WOD_PICK_THE_ORCHARD_BANK, WOD_RAID_THE_ICE_HOUSE_BANK].map((b) => b.mapPosition!);
        expect(others.filter((o) => o.pos != null).length).toBeGreaterThan(10);
        for (const { id, pos } of others) {
            if (!pos) continue;
            const inside = pos.x > box.x && pos.x < box.x + box.width && pos.y > box.y && pos.y < box.y + box.height;
            expect(inside, `${id} is inside the Side Quest box`).toBe(false);
            for (const m of mine) expect(Math.hypot(pos.x - m.x, pos.y - m.y), id).toBeGreaterThanOrEqual(WOD_CH3_MIN_NODE_GAP_PX);
        }
        const [a, b] = mine;
        expect(Math.hypot(a!.x - b!.x, a!.y - b!.y)).toBeGreaterThanOrEqual(WOD_CH3_MIN_NODE_GAP_PX);
    });

    it('is one orchard room whose single objective is picking the apples, with scripted spawns', () => {
        expect(QUEST_CASTLE_ORCHARD.segmentIds).toEqual(['63_48_orchard']);
        expect(QUEST_CASTLE_ORCHARD.spawnPreset).toBe(CASTLE_SPAWN_PRESETS.castle_scripted);
        expect(QUEST_CASTLE_ORCHARD.battleObjectives.map((o) => o.toComplete.type)).toEqual(['allSpecialTilesActive']);
    });
});
