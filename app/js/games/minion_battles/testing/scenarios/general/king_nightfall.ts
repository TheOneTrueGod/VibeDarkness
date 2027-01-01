/**
 * The dark comes down the throne room. Two lights die one after the other, and the edge follows. Then the king says his
 * Decree: the dark rolls over the next two rows and carries the heroes along, until a pillar stops one of them.
 */
// First: the ability files need the registry to be loaded before them.
import '../../../abilities/AbilityRegistry';
import type { ScenarioDefinition } from '../../types';
import { KING_CHARACTER_ID, KING_DECREE, KING_DECREE_ID } from '../../../card_defs/21_enemy_king/kingConstants';
import { listBurningLights } from '../../../game/arenas/nightfallView';
import { cellCentre } from '../../../game/boardPieces/boardView';
import type { GameEngine } from '../../../game/GameEngine';
import type { Unit } from '../../../game/units/Unit';
import { WALL_CRYSTAL_TILE_DEFAULTS } from '../../../storylines/specialTileDefs';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { TerrainType } from '../../../terrain/TerrainType';
import { buildTinyBattleEngine, spawnTinyPlayerUnit, TINY_BATTLE_PLAYER_ID } from '../../harness/buildTinyBattleEngine';
import { KING_SCENARIO_SECTION, orderKing, spawnKing } from './king_stage';

const GRID = { gridW: 16, gridH: 22 };
/** In the order they die: two by the clock, then two rows the Decree takes, and one that is left. */
const BY_THE_CLOCK = [{ col: 2, row: 4 }, { col: 13, row: 6 }];
const BY_DECREE = [{ col: 2, row: 9 }, { col: 13, row: 9 }, { col: 2, row: 12 }];
const LEFT = { col: 13, row: 17 };
const LIGHTS = [...BY_THE_CLOCK, ...BY_DECREE, LEFT];
const EVERY_SEC = 1;
const DECREE_AT = 3.2;
/** Both stand in front of the dark when it rolls, one of them with a pillar behind. */
const HEROES_Y = 7.3 * CELL_SIZE;
const FREE_X = 9 * CELL_SIZE;
const PILLAR = { col: 5, row: 9 };
const BLOCKED_X = cellCentre(PILLAR).x;

interface NightRun {
    free: Unit;
    blocked: Unit;
    /** Cells of the lights that died, in that order. */
    died: string[];
}
const runs = new WeakMap<GameEngine, NightRun>();
const key = ({ col, row }: { col: number; row: number }): string => `${col},${row}`;
const lost = (unit: Unit): number => unit.maxHp - unit.hp;

export const kingNightfallScenario: ScenarioDefinition = {
    id: 'king_nightfall_edge_carries_heroes',
    title: 'Fallen King: lights die in order, and the edge carries a hero until a pillar stops them',
    category: 'general',
    generalSection: KING_SCENARIO_SECTION,
    maxDurationMs: 9000,
    renderLighting: true,
    buildEngine() {
        const engine = buildTinyBattleEngine({ ...GRID, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: false });
        engine.terrainManager!.grid.set(PILLAR.col, PILLAR.row, TerrainType.Rock);
        engine.terrainManager!.clearPathCache();
        for (const cell of LIGHTS) {
            engine.addSpecialTile({ ...WALL_CRYSTAL_TILE_DEFAULTS, id: `light_${key(cell)}`, ...cell, hp: 1, maxHp: 1, dormant: false });
        }
        engine.directorManager.add({
            type: 'nightfall',
            id: 'night',
            axis: 'y',
            startAtPx: CELL_SIZE,
            holdBackPx: 3.5 * CELL_SIZE,
            speedPxPerSec: 120,
            stages: [
                { id: 'clock', lights: BY_THE_CLOCK, pauseRounds: 0, everySec: EVERY_SEC, drainSec: 0.6, by: 'clock' },
                { id: 'decree', lights: [...BY_DECREE, LEFT], pauseRounds: 0, everySec: EVERY_SEC, drainSec: 0.6, by: 'rush' },
            ],
            stageVariable: 'stage',
            deadLightsVariable: 'dead',
        });
        const hero = (playerId: string, x: number): Unit =>
            spawnTinyPlayerUnit(engine, { playerId, x, y: HEROES_Y, abilities: [] });
        const free = hero(TINY_BATTLE_PLAYER_ID, FREE_X);
        const blocked = hero('tiny_p2', BLOCKED_X);
        const king = spawnKing(engine, KING_CHARACTER_ID, { x: 300, y: 340 });
        orderKing(engine, king, DECREE_AT, KING_DECREE_ID);
        runs.set(engine, { free, blocked, died: [] });
        return engine;
    },
    getInitialOrders: () => [],
    assertPass(engine) {
        const { free, blocked, died } = runs.get(engine)!;
        const burning = new Set(listBurningLights(engine).map(key));
        for (const cell of LIGHTS) {
            if (!burning.has(key(cell)) && !died.includes(key(cell))) died.push(key(cell));
        }
        if (engine.gameTime < DECREE_AT + KING_DECREE.windupSec + KING_DECREE.rushSec) return false;
        const edge = engine.getDarkEdge()!.atPx;
        return died.join(' ') === LIGHTS.slice(0, -1).map(key).join(' ')
            // Carried along in front of the dark, unhurt.
            && free.y > edge && free.y > HEROES_Y + 2 * CELL_SIZE && lost(free) === 0
            // The pillar held this one, and it hurt.
            && blocked.y < PILLAR.row * CELL_SIZE && lost(blocked) === KING_DECREE.blockedDamage;
    },
    failureMessage(engine) {
        const { free, blocked, died } = runs.get(engine)!;
        return `died=${died.join(' ')} edge=${engine.getDarkEdge()?.atPx.toFixed(0)}`
            + ` free at ${free.y.toFixed(0)} lost ${lost(free)}, blocked at ${blocked.y.toFixed(0)} lost ${lost(blocked)}, ${engine.gameTime.toFixed(1)}s`;
    },
};
