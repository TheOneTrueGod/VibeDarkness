/**
 * The Wizard's Tower, part 1, on its real map: the sealed figure is out of reach, lab rams crack the braces that
 * break the lab seal, and both seals in either order lead to victory only once the closing beat is over.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { getBattleVariable } from '../../../game/battleVariables';
import { GameEngine } from '../../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../../game/GameObject';
import { wakeSpecialTile } from '../../../game/specialTiles/wakeSpecialTile';
import type { Unit } from '../../../game/units/Unit';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import { registerWorldOfDarknessSegments } from '../registerSegments';
import { WIZARDS_TOWER } from './023_wizards_tower';
import { cellCentre } from './castle/castleSpawnPresets';
import { sealedWizard } from './castle/wizardsTowerCast';
import {
    WIZARDS_TOWER_CENTRE_PX,
    WT_CRUCIBLE_BRACE_CELLS,
    WT_ENDING_DONE,
    WT_GROUP_BRACES,
    WT_GROUP_SEAL_BINDING,
    WT_GROUP_SEAL_LAB,
    WT_UNLOCK_RAM,
} from './castle/wizardsTowerLayout';

registerWorldOfDarknessSegments();

const TICKS_PER_SEC = 60;
/** More than enough to outlive the rams, rings and bolts of a whole test. */
const TEST_HERO_HP = 100000;

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

function startBattle(): { engine: GameEngine; hero: Unit } {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engines.push(engine);
    const terrainManager = new TerrainManager(WIZARDS_TOWER.createTerrain());
    // As `sessionLoad` does: the floor layer (`paintTerrain`) is wired to this terrain here.
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: 7, terrainManager });
    const composed = WIZARDS_TOWER.composeMap();
    WIZARDS_TOWER.initializeGameState(engine, {
        playerUnits: [{ playerId: 'p1', name: 'P1', portraitId: 'warrior' }],
        localPlayerId: 'p1',
        eventBus: engine.eventBus,
        equippedItemsByPlayer: { p1: ['004'] },
        terrainManager,
        terrainSegmentPOIs: composed?.pois,
        terrainSegmentZones: composed?.zones,
    });
    engine.registerBattleObjectives(WIZARDS_TOWER.battleObjectives ?? []);
    const hero = engine.units.find((u) => u.isPlayerControlled())!;
    hero.maxHp = TEST_HERO_HP;
    hero.hp = TEST_HERO_HP;
    return { engine, hero };
}

function step(engine: GameEngine, seconds: number, eachTick?: () => void): void {
    for (let i = 0; i < Math.round(seconds * TICKS_PER_SEC); i++) {
        eachTick?.();
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
}

const tilesOf = (engine: GameEngine, groupId: string) => engine.specialTiles.filter((t) => t.groupId === groupId);

function wake(engine: GameEngine, groupId: string): void {
    for (const tile of tilesOf(engine, groupId)) wakeSpecialTile(engine.eventBus, tile);
}

const outcome = (engine: GameEngine) => engine.state.levelEventManager.getTerminalOutcome();

describe("The Wizard's Tower, part 1", () => {
    it('starts with the sealed figure at the centre, with no open ground near him', () => {
        const { engine } = startBattle();
        step(engine, 0.5);

        const figure = engine.units.find((u) => u.characterId === sealedWizard().template.characterId)!;
        expect({ x: figure.x, y: figure.y }).toEqual(WIZARDS_TOWER_CENTRE_PX);
        const grid = engine.terrainManager!.grid;
        const reach = 3 * CELL_SIZE;
        for (let dx = -reach; dx <= reach; dx += CELL_SIZE / 2) {
            for (let dy = -reach; dy <= reach; dy += CELL_SIZE / 2) {
                if (Math.hypot(dx, dy) > reach) continue;
                expect(grid.isPassable(figure.x + dx, figure.y + dy)).toBe(false);
            }
        }
    });

    it('lab rams crack each brace a hero stands by, which breaks the lab seal', () => {
        const { engine, hero } = startBattle();
        const braces = tilesOf(engine, WT_GROUP_BRACES);
        const seal = tilesOf(engine, WT_GROUP_SEAL_LAB)[0]!;
        expect(braces).toHaveLength(WT_CRUCIBLE_BRACE_CELLS.length);

        for (const brace of braces) {
            expect(seal.dormant).toBe(true);
            // Held on the brace's cell until a ram comes for them.
            for (let second = 0; second < 30 && brace.dormant; second++) {
                step(engine, 1, () => Object.assign(hero, cellCentre(brace)));
            }
            expect(brace.dormant).toBe(false);
        }
        step(engine, 0.5);

        expect(seal.dormant).toBe(false);
        expect(getBattleVariable(engine, WT_UNLOCK_RAM)).toBe(1);
    });

    it.each([
        ['lab first', [WT_GROUP_BRACES, WT_GROUP_SEAL_BINDING]],
        ['binding circle first', [WT_GROUP_SEAL_BINDING, WT_GROUP_BRACES]],
    ])('is won after the closing beat (%s)', (_name, order) => {
        const { engine } = startBattle();
        step(engine, 0.1);
        for (const group of order) {
            expect(outcome(engine)).toBeNull();
            wake(engine, group);
            step(engine, 8);
        }

        for (let second = 0; second < 10 && !outcome(engine); second++) step(engine, 1);

        expect(getBattleVariable(engine, WT_ENDING_DONE)).toBe(1);
        expect(outcome(engine)).toEqual({ kind: 'victory', missionResult: 'victory' });
    });

    it('is not won while the closing beat is still to play', () => {
        const { engine } = startBattle();
        step(engine, 0.1);
        wake(engine, WT_GROUP_BRACES);
        wake(engine, WT_GROUP_SEAL_BINDING);
        // Past the echo's Time Stop, short of the delay before his eyes open.
        step(engine, 5);

        expect(engine.isObjectiveCompleted('break_lab_seal')).toBe(true);
        expect(engine.isObjectiveCompleted('break_binding_seal')).toBe(true);
        expect(getBattleVariable(engine, WT_ENDING_DONE)).toBe(0);
        expect(outcome(engine)).toBeNull();
    });
});
