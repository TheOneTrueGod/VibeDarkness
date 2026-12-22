/**
 * The parts both halves of The Wizard's Tower share, on a real east-half battle: breaking either seal first
 * plays the scenes in the same order, drains only that seal's channel and unlocks only that attack.
 */
import { describe, expect, it } from 'vitest';
import { getBattleVariable } from '../../../../game/battleVariables';
import { ECHO_LINE_EFFECT_TYPE, type EchoLineData } from '../../../../game/effect_defs/echoEffects';
import { GameEngine } from '../../../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../../../game/GameObject';
import { wakeSpecialTile } from '../../../../game/specialTiles/wakeSpecialTile';
import type { EchoDef } from '../../../../game/triggers/triggerTypes';
import { TerrainManager } from '../../../../terrain/TerrainManager';
import { TerrainType } from '../../../../terrain/TerrainType';
import { resolveParallelOrderPause } from '../../../../testing/runner/SimulationRunner';
import { SEAL_TILE_DEFAULTS } from '../../../specialTileDefs';
import { SEGMENT_63_44_ALCHEMY_LAB } from '../../MapSegments/castle/63_44_alchemy_lab';
import { registerWorldOfDarknessSegments } from '../../registerSegments';
import { castlePoi, defineCastleMission } from './castleMission';
import { sealBrokenTriggers, sealedWizard, sealObjective } from './wizardsTowerCast';
import {
    channelCells,
    WIZARDS_TOWER_CENTRE_PX,
    WIZARDS_TOWER_ROOMS,
    wizardsTowerTerrain,
    WT_BINDING_SEAL_CELL,
    WT_GROUP_SEAL_BINDING,
    WT_GROUP_SEAL_LAB,
    WT_LAB_SEAL_CELL,
    WT_SEALS_BROKEN,
    WT_UNLOCK_NOVA,
    WT_UNLOCK_RAM,
} from './wizardsTowerLayout';

registerWorldOfDarknessSegments();

const ECHOES: readonly EchoDef[] = ['first', 'second'].map((id) => ({ id, line: id, seconds: 1, figures: [] }));

const SEALS = {
    lab: { cell: WT_LAB_SEAL_CELL, group: WT_GROUP_SEAL_LAB, unlock: WT_UNLOCK_RAM },
    binding: { cell: WT_BINDING_SEAL_CELL, group: WT_GROUP_SEAL_BINDING, unlock: WT_UNLOCK_NOVA },
} as const;
type EastSeal = keyof typeof SEALS;

const MISSION = defineCastleMission({
    id: 'test_wizards_tower_cast',
    name: 'Test Cast',
    description: 'Shared tower parts.',
    rooms: WIZARDS_TOWER_ROOMS,
    terrainOverrides: wizardsTowerTerrain('east'),
    entry: castlePoi(SEGMENT_63_44_ALCHEMY_LAB, '63_44_entry_east'),
    spawnPreset: 'castle_scripted',
    wallCrystals: false,
    placedEnemies: [sealedWizard()],
    specialTiles: Object.values(SEALS).map((s) => ({ ...SEAL_TILE_DEFAULTS, ...s.cell, groupId: s.group })),
    objectives: Object.entries(SEALS).map(([id, s]) => sealObjective(id, id, s.group, s.cell)),
    triggers: (Object.keys(SEALS) as EastSeal[]).flatMap((seal) =>
        sealBrokenTriggers({ seal, unlock: SEALS[seal].unlock, echoes: ECHOES, echoAt: { x: 0, y: 0 } }),
    ),
});

function startBattle(): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    const terrainManager = new TerrainManager(MISSION.createTerrain());
    // As `sessionLoad` does: the floor layer (`paintTerrain`) is wired to this terrain here.
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 7, terrainManager });
    const composed = MISSION.composeMap();
    MISSION.initializeGameState(engine, {
        playerUnits: [{ playerId: 'p1', name: 'P1', portraitId: 'warrior' }],
        localPlayerId: 'p1',
        eventBus: engine.eventBus,
        equippedItemsByPlayer: { p1: ['004'] },
        terrainManager,
        terrainSegmentPOIs: composed?.pois,
        terrainSegmentZones: composed?.zones,
    });
    engine.registerBattleObjectives(MISSION.battleObjectives ?? []);
    return engine;
}

function step(engine: GameEngine, ticks: number): void {
    for (let i = 0; i < ticks; i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
}

/** Wakes the seal and returns the echo lines that started because of it. */
function breakSeal(engine: GameEngine, seal: EastSeal): string[] {
    const before = new Set(engine.effects);
    const tile = engine.specialTiles.find((t) => t.groupId === SEALS[seal].group)!;
    wakeSpecialTile(engine.eventBus, tile);
    step(engine, 90);
    return engine.effects
        .filter((e) => e.effectType === ECHO_LINE_EFFECT_TYPE && !before.has(e))
        .map((e) => (e.effectData as unknown as EchoLineData).line);
}

function channelTerrain(engine: GameEngine, seal: EastSeal): Set<TerrainType> {
    return new Set(channelCells(seal).map((c) => engine.terrainManager!.getEffectiveTerrainType(c.col, c.row)));
}

describe("wizard's tower shared parts", () => {
    it('keeps the sealed figure on the exact centre of the circle', () => {
        const engine = startBattle();
        step(engine, 30);
        const figure = engine.units.find((u) => u.characterId === sealedWizard().template.characterId)!;
        expect({ x: figure.x, y: figure.y }).toEqual(WIZARDS_TOWER_CENTRE_PX);
        engine.destroy();
    });

    it.each([
        ['lab', 'binding'],
        ['binding', 'lab'],
    ] as const)('breaking the %s seal first: scenes in order, only its channel and attack', (first, second) => {
        const engine = startBattle();
        step(engine, 2);
        expect(getBattleVariable(engine, WT_SEALS_BROKEN)).toBe(0);

        expect(breakSeal(engine, first)).toEqual(['first']);
        expect(getBattleVariable(engine, WT_SEALS_BROKEN)).toBe(1);
        expect(getBattleVariable(engine, SEALS[first].unlock)).toBe(1);
        expect(getBattleVariable(engine, SEALS[second].unlock)).toBe(0);
        expect(channelTerrain(engine, first)).toEqual(new Set([TerrainType.Gravel]));
        expect(channelTerrain(engine, second)).toEqual(new Set([TerrainType.ShallowWater]));

        expect(breakSeal(engine, second)).toEqual(['second']);
        expect(getBattleVariable(engine, WT_SEALS_BROKEN)).toBe(2);
        expect(getBattleVariable(engine, SEALS[second].unlock)).toBe(1);
        expect(channelTerrain(engine, second)).toEqual(new Set([TerrainType.Gravel]));
        engine.destroy();
    });
});
