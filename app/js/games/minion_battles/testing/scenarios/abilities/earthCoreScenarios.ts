import type { ScenarioDefinition } from '../../types';
import type { EngineContext } from '../../../game/EngineContext';
import { TerrainType } from '../../../terrain/TerrainType';
import { Resonance } from '../../../resources/Resonance';
import { Movement } from '../../../resources/Movement';
import { Rock } from '../../../resources/Rock';
import { BRAMBLE_SLOW_EFFECT_TYPE } from '../../../game/terrainEffects/terrainEffectDefs';
import {
    buildTinyBattleEngine,
    placePlayerAndDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../harness/buildTinyBattleEngine';
import { createUnitFromSpawnConfig } from '../../../game/units/index';
import { initializeAbilityRuntimeForUnit } from '../../../abilities/abilityUses';
import {
    EARTH_TREE_ID,
    EARTH_NODE_EARTH_CORE,
    EARTH_NODE_GATHER_STONE,
    EARTH_NODE_GATHER_STONE_RUBBLE_STRIKE,
} from '../../../../../researchTrees/trees/earth';
import {
    GATHER_STONE_ROCK_RESOURCE_PER_TILE,
    DIGGING_CLAWS_ROCK_GAIN_PER_TILE,
    GATHER_STONE_RUBBLE_DAMAGE,
    ROCK_SLIDE_DAMAGE,
    ROCK_SLIDE_ROCK_COST,
    STONE_TOMB_STAGE1_DAMAGE,
    STONE_TOMB_ROCK_COST,
} from '../../../card_defs/05_earth_core/earthCoreConstants';
import {
    grantEarthCoreArmourFromSource,
    getEarthCoreArmour as getEarthCoreArmourBySources,
} from '../../../abilities/earthCoreArmour';
import {
    addEarthCoreArmour,
    getEarthCoreArmour,
} from '../../../card_defs/05_earth_core/0527_EarthCoreShared/earthCoreArmour';
import {
    EARTHERN_PUNCH_ABILITY_ID,
    SHAKING_GROUND_ABILITY_ID,
    SHATTER_ABILITY_ID,
    IMPACT_CONVERSION_PASSIVE_ID,
    BEDROCK_SCAVENGER_PASSIVE_ID,
    DEEP_RESONANCE_PASSIVE_ID,
    getTremorsenseRadiusTilesForUnit,
} from '../../../abilities/earthCoreMeleePassives';

const P = TINY_BATTLE_PLAYER_ID;
const CELL = 40;
// Player at grid cell (3,5); dummy at cell (5,5) = 80px apart
const PLAYER_POS = { x: 3 * CELL + CELL / 2, y: 5 * CELL + CELL / 2 }; // (140, 220)
const DUMMY_POS  = { x: 5 * CELL + CELL / 2, y: 5 * CELL + CELL / 2 }; // (220, 220)

// ---------------------------------------------------------------------------
// 0524 â€” Earthern Punch
// ---------------------------------------------------------------------------

export const earthCoreEarthernPunchScenario: ScenarioDefinition = {
    id: 'earth_core_0524_earthern_punch',
    title: 'Earthern Punch (0524) deals 12 base damage',
    category: 'ability',
    maxDurationMs: 5000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: P, grass: true });
        placePlayerAndDummy(engine, {
            playerId: P,
            playerWorld: PLAYER_POS,
            dummyWorld: DUMMY_POS,
            abilities: [EARTHERN_PUNCH_ABILITY_ID],
        });
        return engine;
    },
    getInitialOrders(engine) {
        const u = engine.getLocalPlayerUnit()!;
        const d = engine.getUnit('target_dummy')!;
        return [{ unitId: u.id, abilityId: EARTHERN_PUNCH_ABILITY_ID, targets: [{ type: 'pixel' as const, position: { x: d.x, y: d.y } }] }];
    },
    assertPass(e) {
        const d = e.getUnit('target_dummy');
        return Boolean(d && d.maxHp - d.hp >= 12);
    },
    failureMessage(e) {
        const d = e.getUnit('target_dummy');
        return `dummy lost ${d ? d.maxHp - d.hp : 0} hp, expected â‰¥12`;
    },
};

// ---------------------------------------------------------------------------
// 0525 â€” Shaking Ground (requires Resonance â‰¥ 25)
// ---------------------------------------------------------------------------

export const earthCoreShakingGroundScenario: ScenarioDefinition = {
    id: 'earth_core_0525_shaking_ground',
    title: 'Shaking Ground (0525) deals 10 AoE damage',
    category: 'ability',
    maxDurationMs: 5000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: P, grass: true });
        placePlayerAndDummy(engine, {
            playerId: P,
            playerWorld: PLAYER_POS,
            dummyWorld: DUMMY_POS,
            abilities: [SHAKING_GROUND_ABILITY_ID],
        });
        const player = engine.getLocalPlayerUnit()!;
        const res = new Resonance();
        player.attachResource(res, engine.eventBus);
        res.add(50);
        return engine;
    },
    getInitialOrders(engine) {
        const u = engine.getLocalPlayerUnit()!;
        return [{ unitId: u.id, abilityId: SHAKING_GROUND_ABILITY_ID, targets: [] }];
    },
    assertPass(e) {
        const d = e.getUnit('target_dummy');
        return Boolean(d && d.maxHp - d.hp >= 10);
    },
    failureMessage(e) {
        const d = e.getUnit('target_dummy');
        return `dummy lost ${d ? d.maxHp - d.hp : 0} hp, expected â‰¥10`;
    },
};

// ---------------------------------------------------------------------------
// 0526 â€” Shatter (scales with caster armour; requires Resonance â‰¥ 35)
// ---------------------------------------------------------------------------

export const earthCoreShatterScenario: ScenarioDefinition = {
    id: 'earth_core_0526_shatter_armour_bonus',
    title: 'Shatter (0526) deals 6 + 2Ã— armour damage',
    category: 'ability',
    maxDurationMs: 5000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: P, grass: true });
        placePlayerAndDummy(engine, {
            playerId: P,
            playerWorld: PLAYER_POS,
            dummyWorld: DUMMY_POS,
            abilities: [SHATTER_ABILITY_ID],
        });
        const player = engine.getLocalPlayerUnit()!;
        const res = new Resonance();
        player.attachResource(res, engine.eventBus);
        res.add(50);
        // 5 armour â†’ 6 + 2Ã—5 = 16 damage expected
        grantEarthCoreArmourFromSource(player, 'test', 5, 10);
        return engine;
    },
    getInitialOrders(engine) {
        const u = engine.getLocalPlayerUnit()!;
        const d = engine.getUnit('target_dummy')!;
        return [{ unitId: u.id, abilityId: SHATTER_ABILITY_ID, targets: [{ type: 'pixel' as const, position: { x: d.x, y: d.y } }] }];
    },
    assertPass(e) {
        const d = e.getUnit('target_dummy');
        // Base 6 + 2Ã—5 armour = 16; assert more than plain base
        return Boolean(d && d.maxHp - d.hp >= 16);
    },
    failureMessage(e) {
        const d = e.getUnit('target_dummy');
        return `dummy lost ${d ? d.maxHp - d.hp : 0} hp, expected â‰¥16 (6 + 2Ã—5 armour)`;
    },
    describeState(e) {
        const p = e.getLocalPlayerUnit();
        const d = e.getUnit('target_dummy');
        const res = p?.getResource('resonance');
        const arm = p ? getEarthCoreArmourBySources(p) : '?';
        const rt = p?.abilityRuntime[SHATTER_ABILITY_ID];
        return `res=${res?.current ?? '?'} arm=${arm} rt.uses=${rt?.currentUses ?? '?'} dummy.hp=${d?.hp ?? '?'} ticks=${e.gameTick}`;
    },
};

// ---------------------------------------------------------------------------
// 0530 - Stone Tomb (stage 1: centre damage + centre rock; stage 2: plus damage + outer gravel)
// ---------------------------------------------------------------------------

/** Rock-cost abilities (Stone Tomb, Rock Slide): give the local player a rock resource holding `amount`. */
function giveRock(engine: ReturnType<typeof buildTinyBattleEngine>, amount: number): void {
    const player = engine.getLocalPlayerUnit()!;
    const rock = new Rock();
    player.attachResource(rock, engine.eventBus);
    rock.add(amount);
}

export const earthCoreStoneTombScenario: ScenarioDefinition = {
    id: 'earth_core_0530_stone_tomb',
    title: 'Stone Tomb (0530) hits the centre tile and raises rock there, then leaves gravel on the outer tiles',
    category: 'ability',
    maxDurationMs: 5000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: P, grass: true });
        placePlayerAndDummy(engine, {
            playerId: P,
            playerWorld: PLAYER_POS,
            dummyWorld: DUMMY_POS,
            abilities: ['0530'],
        });
        giveRock(engine, STONE_TOMB_ROCK_COST);
        return engine;
    },
    getInitialOrders(engine) {
        const u = engine.getLocalPlayerUnit()!;
        const d = engine.getUnit('target_dummy')!;
        return [{ unitId: u.id, abilityId: '0530', targets: [{ type: 'pixel' as const, position: { x: d.x, y: d.y } }] }];
    },
    assertPass(e) {
        const d = e.getUnit('target_dummy');
        const tm = e.terrainManager;
        if (!d || !tm) return false;
        const outer = [[5, 4], [6, 5], [5, 6], [4, 5]];
        const centreRock = tm.getEffectiveTerrainType(5, 5) === TerrainType.Rock;
        const outerGravel = outer.every(([c, r]) => tm.getEffectiveTerrainType(c, r) === TerrainType.Gravel);
        const rockLeft = e.getLocalPlayerUnit()?.getResource('rock')?.current;
        return d.maxHp - d.hp >= 10 && centreRock && outerGravel && rockLeft === 0;
    },
    failureMessage(e) {
        const d = e.getUnit('target_dummy');
        const tm = e.terrainManager;
        const rockLeft = e.getLocalPlayerUnit()?.getResource('rock')?.current;
        const outer = [[5, 4], [6, 5], [5, 6], [4, 5]].map(([c, r]) => tm?.getEffectiveTerrainType(c!, r!));
        return `dummy lost ${d ? d.maxHp - d.hp : 0} hp (expected >=10); centre=${tm?.getEffectiveTerrainType(5, 5)} (want Rock); outer=${outer.join(',')} (want all Rubble); player rock=${rockLeft} (want 0 after the ${STONE_TOMB_ROCK_COST}-rock cost)`;
    },
};

// ---------------------------------------------------------------------------
// 0530 - Stone Tomb centre escape (a unit in the centre tile is knocked out of the rock that rises under it)
// ---------------------------------------------------------------------------

// South-east of the centre of tomb tile (5, 5), so the knockback (away from the tile centre) is
// diagonal and lands on tile (6, 6). That tile is outside the plus, so stage 2 neither damages the
// dummy nor raises rock under it.
const TOMB_ESCAPE_DUMMY_POS = { x: DUMMY_POS.x + 10, y: DUMMY_POS.y + 10 };

export const earthCoreStoneTombCentreEscapeScenario: ScenarioDefinition = {
    id: 'earth_core_0530_stone_tomb_centre_escape',
    title: 'Stone Tomb (0530) knocks a centre-tile dummy out of its rock, with no wall-unstick slingshot',
    category: 'ability',
    maxDurationMs: 5000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: P, grass: true });
        placePlayerAndDummy(engine, {
            playerId: P,
            playerWorld: PLAYER_POS,
            dummyWorld: TOMB_ESCAPE_DUMMY_POS,
            abilities: ['0530'],
        });
        giveRock(engine, STONE_TOMB_ROCK_COST);
        return engine;
    },
    getInitialOrders(engine) {
        const u = engine.getLocalPlayerUnit()!;
        const d = engine.getUnit('target_dummy')!;
        return [{ unitId: u.id, abilityId: '0530', targets: [{ type: 'pixel' as const, position: { x: d.x, y: d.y } }] }];
    },
    assertPass(e) {
        const d = e.getUnit('target_dummy');
        const tm = e.terrainManager;
        if (!d || !tm || !d.isAlive()) return false;
        const centreCol = 5;
        const centreRow = 5;
        const dCol = Math.floor(d.x / CELL);
        const dRow = Math.floor(d.y / CELL);
        const centreIsRock = tm.getEffectiveTerrainType(centreCol, centreRow) === TerrainType.Rock;
        const leftCentre = dCol !== centreCol || dRow !== centreRow;
        // Exactly the stage-1 damage: a wall-unstick slingshot would add 5 per bounce, and landing
        // back inside the plus would add the stage-2 damage.
        return centreIsRock
            && leftCentre
            && tm.isPassable(d.x, d.y)
            && d.maxHp - d.hp === STONE_TOMB_STAGE1_DAMAGE;
    },
    failureMessage(e) {
        const d = e.getUnit('target_dummy');
        const tm = e.terrainManager;
        const dCol = d ? Math.floor(d.x / CELL) : '?';
        const dRow = d ? Math.floor(d.y / CELL) : '?';
        return `dummy at tile (${dCol}, ${dRow}) lost ${d ? d.maxHp - d.hp : 0} hp (want exactly ${STONE_TOMB_STAGE1_DAMAGE}: more means a slingshot or stage 2 hit it); centre tile=${tm?.getEffectiveTerrainType(5, 5)} (want Rock)`;
    },
};

// ---------------------------------------------------------------------------
// Terrain clearing helpers (docs/plans/done/terrain-clearing-system.md)
// ---------------------------------------------------------------------------

type EarthEngine = ReturnType<typeof buildTinyBattleEngine>;

/**
 * Places a one-cell ground bramble owned by the enemy team, so the scenarios prove clearing ignores
 * team. Ids are unique per cell.
 */
function placeEnemyBramble(engine: EarthEngine, col: number, row: number): void {
    engine.terrainLayers.add({
        id: `scour_bramble_${col}_${row}`,
        layer: 'ground',
        effectType: BRAMBLE_SLOW_EFFECT_TYPE,
        placedAtGameTime: 0,
        teamId: 'enemy',
        area: { type: 'cell', col, row },
        params: { slowMult: 0.52 },
    });
}

function hasGroundEffect(engine: EarthEngine, col: number, row: number): boolean {
    return engine.terrainLayers.getGroundEffectAt(col, row) !== null;
}

// ---------------------------------------------------------------------------
// 0537 - Rock Slide scours the ground layer along its path (projectile sweep + scour preset + layer filter)
//
// Same geometry as earthCoreRockSlideScenario: the rock flies east along row 5 from (4, 5) and rests
// at (8, 5). Brambles sit on the spawn tile and two path tiles; one more sits on (6, 6), whose nearest
// edge is 20px from the path centre line (rock radius 18), so the sweep must not reach it.
// ---------------------------------------------------------------------------

const RS_SCOUR_PATH_TILES = [
    { col: 4, row: 5 },
    { col: 5, row: 5 },
    { col: 6, row: 5 },
];
const RS_SCOUR_SIDE_TILE = { col: 6, row: 6 };
/** Air-layer marker on a path tile: the scour preset must leave the air layer alone. */
const RS_SCOUR_AIR_TILE = { col: 6, row: 5 };
const RS_SCOUR_AIR_EFFECT_ID = 'scour_air_marker';

export const earthCoreRockSlideScoursGroundScenario: ScenarioDefinition = {
    id: 'earth_core_0537_rock_slide_scours_ground',
    title: 'Rock Slide (0537) erases ground effects along its path, leaving a side tile and the air layer alone',
    category: 'ability',
    maxDurationMs: 6000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: P, grass: true });
        const grid = engine.terrainManager!.grid;
        grid.set(ROCK_SLIDE_SCENARIO_ROCK_TILE.col, ROCK_SLIDE_SCENARIO_ROCK_TILE.row, TerrainType.Rock);
        grid.set(ROCK_SLIDE_SCENARIO_WALL_TILE.col, ROCK_SLIDE_SCENARIO_WALL_TILE.row, TerrainType.Rock);
        for (const t of RS_SCOUR_PATH_TILES) placeEnemyBramble(engine, t.col, t.row);
        placeEnemyBramble(engine, RS_SCOUR_SIDE_TILE.col, RS_SCOUR_SIDE_TILE.row);
        engine.terrainLayers.add({
            id: RS_SCOUR_AIR_EFFECT_ID,
            layer: 'air',
            effectType: 'scour_test_air_marker',
            placedAtGameTime: 0,
            area: { type: 'cell', col: RS_SCOUR_AIR_TILE.col, row: RS_SCOUR_AIR_TILE.row },
            params: {},
        });
        placePlayerAndDummy(engine, {
            playerId: P,
            playerWorld: RS_PLAYER_POS,
            dummyWorld: RS_DUMMY_POS,
            abilities: ['0537'],
        });
        giveRock(engine, ROCK_SLIDE_ROCK_COST);
        return engine;
    },
    getInitialOrders(engine) {
        const u = engine.getLocalPlayerUnit()!;
        return [{
            unitId: u.id,
            abilityId: '0537',
            targets: [
                { type: 'pixel' as const, position: RS_ROCK_PICK },
                { type: 'pixel' as const, position: RS_EAST_PICK },
            ],
        }];
    },
    assertPass(e) {
        const tm = e.terrainManager!;
        const { col: lc, row: lr } = ROCK_SLIDE_SCENARIO_LANDING_TILE;
        return RS_SCOUR_PATH_TILES.every((t) => !hasGroundEffect(e, t.col, t.row))
            && hasGroundEffect(e, RS_SCOUR_SIDE_TILE.col, RS_SCOUR_SIDE_TILE.row)
            && e.terrainLayers.getAirEffectAt(RS_SCOUR_AIR_TILE.col, RS_SCOUR_AIR_TILE.row)?.id === RS_SCOUR_AIR_EFFECT_ID
            && tm.getEffectiveTerrainType(lc, lr) === TerrainType.Rock
            && e.projectiles.every((p) => !p.active);
    },
    failureMessage(e) {
        const tm = e.terrainManager!;
        const { col: lc, row: lr } = ROCK_SLIDE_SCENARIO_LANDING_TILE;
        const path = RS_SCOUR_PATH_TILES.map((t) => `(${t.col},${t.row})=${hasGroundEffect(e, t.col, t.row) ? 'bramble' : 'clear'}`).join(' ');
        return `path tiles (want all clear): ${path}; side tile (${RS_SCOUR_SIDE_TILE.col},${RS_SCOUR_SIDE_TILE.row}) bramble=${hasGroundEffect(e, RS_SCOUR_SIDE_TILE.col, RS_SCOUR_SIDE_TILE.row)} (want true); air marker kept=${e.terrainLayers.getAirEffectAt(RS_SCOUR_AIR_TILE.col, RS_SCOUR_AIR_TILE.row)?.id === RS_SCOUR_AIR_EFFECT_ID} (want true); landing tile=${tm.getEffectiveTerrainType(lc, lr)} (want Rock); live projectiles=${e.projectiles.filter((p) => p.active).length}`;
    },
};

// ---------------------------------------------------------------------------
// 0530 - Stone Tomb scours the ground layer on every tile it affects (ability clear + rock rule)
//
// Same layout as earthCoreStoneTombScenario: the plus is centred on (5, 5). Brambles sit on all five
// plus tiles and on the diagonal tile (6, 6), which is outside the plus.
// ---------------------------------------------------------------------------

const TOMB_SCOUR_PLUS_TILES = [
    { col: 5, row: 5 },
    { col: 5, row: 4 },
    { col: 6, row: 5 },
    { col: 5, row: 6 },
    { col: 4, row: 5 },
];
const TOMB_SCOUR_OUTSIDE_TILE = { col: 6, row: 6 };

export const earthCoreStoneTombScoursGroundScenario: ScenarioDefinition = {
    id: 'earth_core_0530_stone_tomb_scours_ground',
    title: 'Stone Tomb (0530) erases ground effects on its plus and leaves the centre as rock; a tile outside keeps its effect',
    category: 'ability',
    maxDurationMs: 5000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: P, grass: true });
        for (const t of TOMB_SCOUR_PLUS_TILES) placeEnemyBramble(engine, t.col, t.row);
        placeEnemyBramble(engine, TOMB_SCOUR_OUTSIDE_TILE.col, TOMB_SCOUR_OUTSIDE_TILE.row);
        placePlayerAndDummy(engine, {
            playerId: P,
            playerWorld: PLAYER_POS,
            dummyWorld: DUMMY_POS,
            abilities: ['0530'],
        });
        giveRock(engine, STONE_TOMB_ROCK_COST);
        return engine;
    },
    getInitialOrders(engine) {
        const u = engine.getLocalPlayerUnit()!;
        const d = engine.getUnit('target_dummy')!;
        return [{ unitId: u.id, abilityId: '0530', targets: [{ type: 'pixel' as const, position: { x: d.x, y: d.y } }] }];
    },
    assertPass(e) {
        const tm = e.terrainManager;
        if (!tm) return false;
        return TOMB_SCOUR_PLUS_TILES.every((t) => !hasGroundEffect(e, t.col, t.row))
            && hasGroundEffect(e, TOMB_SCOUR_OUTSIDE_TILE.col, TOMB_SCOUR_OUTSIDE_TILE.row)
            && tm.getEffectiveTerrainType(5, 5) === TerrainType.Rock;
    },
    failureMessage(e) {
        const tm = e.terrainManager;
        const plus = TOMB_SCOUR_PLUS_TILES.map((t) => `(${t.col},${t.row})=${hasGroundEffect(e, t.col, t.row) ? 'bramble' : 'clear'}`).join(' ');
        return `plus tiles (want all clear): ${plus}; outside tile (${TOMB_SCOUR_OUTSIDE_TILE.col},${TOMB_SCOUR_OUTSIDE_TILE.row}) bramble=${hasGroundEffect(e, TOMB_SCOUR_OUTSIDE_TILE.col, TOMB_SCOUR_OUTSIDE_TILE.row)} (want true); centre=${tm?.getEffectiveTerrainType(5, 5)} (want Rock)`;
    },
};

// ---------------------------------------------------------------------------
// 0531 â€” Knock (stonephase projectile deals 6 damage)
// ---------------------------------------------------------------------------

export const earthCoreKnockScenario: ScenarioDefinition = {
    id: 'earth_core_0531_knock',
    title: 'Knock (0531) projectile deals 6 damage',
    category: 'ability',
    maxDurationMs: 5000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: P, grass: true });
        placePlayerAndDummy(engine, {
            playerId: P,
            playerWorld: PLAYER_POS,
            dummyWorld: DUMMY_POS,
            abilities: ['0531'],
        });
        return engine;
    },
    getInitialOrders(engine) {
        const u = engine.getLocalPlayerUnit()!;
        const d = engine.getUnit('target_dummy')!;
        return [{ unitId: u.id, abilityId: '0531', targets: [{ type: 'pixel' as const, position: { x: d.x, y: d.y } }] }];
    },
    assertPass(e) {
        const d = e.getUnit('target_dummy');
        return Boolean(d && d.maxHp - d.hp >= 6);
    },
    failureMessage(e) {
        const d = e.getUnit('target_dummy');
        return `dummy lost ${d ? d.maxHp - d.hp : 0} hp, expected â‰¥6`;
    },
    describeState(e) {
        const p = e.getLocalPlayerUnit();
        const d = e.getUnit('target_dummy');
        const rt = p?.abilityRuntime['0531'];
        return `rt.uses=${rt?.currentUses ?? '?'} dummy.hp=${d?.hp ?? '?'} projs=${e.projectiles.length} ticks=${e.gameTick}`;
    },
};

// ---------------------------------------------------------------------------
// 0532 â€” Anchored Tremor (ramping pulse damage; 4 pulses = 3+5+7+9 = 24)
// ---------------------------------------------------------------------------

export const earthCoreAnchoredTremorScenario: ScenarioDefinition = {
    id: 'earth_core_0532_anchored_tremor',
    title: 'Anchored Tremor (0532) deals ramping pulse damage',
    category: 'ability',
    maxDurationMs: 5000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: P, grass: true });
        placePlayerAndDummy(engine, {
            playerId: P,
            playerWorld: PLAYER_POS,
            dummyWorld: DUMMY_POS,
            abilities: ['0532'],
        });
        return engine;
    },
    getInitialOrders(engine) {
        const u = engine.getLocalPlayerUnit()!;
        const d = engine.getUnit('target_dummy')!;
        // Target the pulse center at the dummy so all pulses hit it
        return [{ unitId: u.id, abilityId: '0532', targets: [{ type: 'pixel' as const, position: { x: d.x, y: d.y } }] }];
    },
    assertPass(e) {
        const d = e.getUnit('target_dummy');
        // 4 pulses: 3+5+7+9 = 24 total; assert at least 2 pulses landed (>= 8)
        return Boolean(d && d.maxHp - d.hp >= 8);
    },
    failureMessage(e) {
        const d = e.getUnit('target_dummy');
        return `dummy lost ${d ? d.maxHp - d.hp : 0} hp, expected â‰¥8 (at least 2 ramping pulses)`;
    },
};

// ---------------------------------------------------------------------------
// 0533 â€” Stoney Punch (baseline: 4 damage with no armour)
// ---------------------------------------------------------------------------

export const earthCoreStoneyPunchBaselineScenario: ScenarioDefinition = {
    id: 'earth_core_0533_stoney_punch_baseline',
    title: 'Stoney Punch (0533) baseline 4 damage (no armour)',
    category: 'ability',
    maxDurationMs: 5000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: P, grass: true });
        placePlayerAndDummy(engine, {
            playerId: P,
            playerWorld: PLAYER_POS,
            dummyWorld: DUMMY_POS,
            abilities: ['0533'],
        });
        return engine;
    },
    getInitialOrders(engine) {
        const u = engine.getLocalPlayerUnit()!;
        const d = engine.getUnit('target_dummy')!;
        return [{ unitId: u.id, abilityId: '0533', targets: [{ type: 'unit' as const, unitId: d.id }] }];
    },
    assertPass(e) {
        const d = e.getUnit('target_dummy');
        return Boolean(d && d.maxHp - d.hp === 4);
    },
    failureMessage(e) {
        const d = e.getUnit('target_dummy');
        return `dummy lost ${d ? d.maxHp - d.hp : 0} hp, expected exactly 4 (base, no armour)`;
    },
};

// ---------------------------------------------------------------------------
// 0533 â€” Stoney Punch (with armour: consumes 4 armour for +8 bonus = 12 total)
// ---------------------------------------------------------------------------

export const earthCoreStoneyPunchArmourScenario: ScenarioDefinition = {
    id: 'earth_core_0533_stoney_punch_armour',
    title: 'Stoney Punch (0533) consumes armour for bonus damage',
    category: 'ability',
    maxDurationMs: 5000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: P, grass: true });
        placePlayerAndDummy(engine, {
            playerId: P,
            playerWorld: PLAYER_POS,
            dummyWorld: DUMMY_POS,
            abilities: ['0533'],
        });
        const player = engine.getLocalPlayerUnit()!;
        addEarthCoreArmour(player, 4); // 4 Ã— 2 = 8 bonus â†’ 4 + 8 = 12 total
        return engine;
    },
    getInitialOrders(engine) {
        const u = engine.getLocalPlayerUnit()!;
        const d = engine.getUnit('target_dummy')!;
        return [{ unitId: u.id, abilityId: '0533', targets: [{ type: 'unit' as const, unitId: d.id }] }];
    },
    assertPass(e) {
        const player = e.getLocalPlayerUnit();
        const d = e.getUnit('target_dummy');
        return Boolean(d && d.maxHp - d.hp >= 12 && player && getEarthCoreArmour(player) === 0);
    },
    failureMessage(e) {
        const player = e.getLocalPlayerUnit();
        const d = e.getUnit('target_dummy');
        return `dummy lost ${d ? d.maxHp - d.hp : 0} hp (expected â‰¥12), armour remaining=${player ? getEarthCoreArmour(player) : '?'} (expected 0)`;
    },
};

// ---------------------------------------------------------------------------
// 0534 - Digging Claws: dash through an enemy into a rock wall, breaking the rock it enters
//
// Layout: player (col 2) -> enemy (col 4) -> large rock block (cols 5-6, rows 2-8).
// Player targets the centre of the first rock column. Expected behaviour:
//   1. Enemy takes >=5 damage and is knocked back without landing in the rock.
//   2. Player bores into the rock, breaking the tile it enters (it becomes Gravel).
//   3. Player ends on passable ground, and banks rock for the tile it broke.
//
// Digging Claws can no longer leave itself inside a wall (it breaks the rock it enters and stops at
// walls it cannot break), so the conditional-cancel scenarios below start the caster entombed in a
// Brick tile it has no access to (`buildDiggingClawsEntombedEngine`).
// ---------------------------------------------------------------------------

const DC_ROCK_START_COL = 5;
const DC_ROCK_END_COL   = 6; // inclusive - 2 cells wide
const DC_ROCK_START_ROW = 2;
const DC_ROCK_END_ROW   = 8; // inclusive - 7 cells tall
export const DC_ROCK_LEFT_X = DC_ROCK_START_COL * CELL; // x=200, left edge of rock (entry side)

const DC_PLAYER_POS = { x: 2 * CELL + CELL / 2, y: 5 * CELL + CELL / 2 }; // (100, 220)
const DC_ENEMY_POS  = { x: 4 * CELL + CELL / 2, y: 5 * CELL + CELL / 2 }; // (180, 220)
// Target is the centre of the first rock column - 20 px inside the wall
const DC_TARGET_POS = { x: DC_ROCK_START_COL * CELL + CELL / 2, y: 5 * CELL + CELL / 2 }; // (220, 220)
const DC_TARGET_TILE = { col: DC_ROCK_START_COL, row: 5 };

/** Fills the Digging Claws rock block. */
function fillDiggingClawsRock(engine: ReturnType<typeof buildTinyBattleEngine>): void {
    for (let col = DC_ROCK_START_COL; col <= DC_ROCK_END_COL; col++) {
        for (let row = DC_ROCK_START_ROW; row <= DC_ROCK_END_ROW; row++) {
            engine.terrainManager!.grid.set(col, row, TerrainType.Rock);
        }
    }
}

/** The Brick tile the entombed caster starts in: the first rock column, middle row. */
export const DC_ENTOMB_TILE = { col: DC_ROCK_START_COL, row: 5 };
/** Where the entombed caster starts (the Brick tile's centre). */
export const DC_ENTOMB_POS = { x: DC_ENTOMB_TILE.col * CELL + CELL / 2, y: DC_ENTOMB_TILE.row * CELL + CELL / 2 };
/**
 * A dash target inside the caster's own Brick tile, toward the open side, so the dash ends there
 * (still entombed) about where a dash that dug in from the left would have stopped.
 */
export const DC_ENTOMB_DASH_TARGET = { x: DC_ENTOMB_POS.x - 10, y: DC_ENTOMB_POS.y };

/**
 * The rock block with its (col 5, row 5) tile turned to Brick, a Digging Claws caster entombed in that
 * Brick (no access, so it cannot break it), and the dummy just outside the wall. Digging Claws cast at
 * {@link DC_ENTOMB_DASH_TARGET} ends still inside the Brick, so its conditional cancel pauses. With
 * `throwRockEntombed`, the caster also has Throw Rock with the Entombed tag (the chain target).
 */
export function buildDiggingClawsEntombedEngine(opts: { throwRockEntombed?: boolean } = {}): ReturnType<typeof buildTinyBattleEngine> {
    const engine = buildTinyBattleEngine({ gridW: 14, gridH: 10, localPlayerId: P, grass: true });
    fillDiggingClawsRock(engine);
    engine.terrainManager!.grid.set(DC_ENTOMB_TILE.col, DC_ENTOMB_TILE.row, TerrainType.Brick);
    const { player } = placePlayerAndDummy(engine, {
        playerId: P,
        playerWorld: DC_ENTOMB_POS,
        dummyWorld: DC_ENEMY_POS,
        abilities: opts.throwRockEntombed ? ['0534', 'throw_rock'] : ['0534'],
    });
    if (opts.throwRockEntombed) player.abilityModifiers = { throw_rock: { addTags: ['Entombed'] } };
    // Wall-unstick pushes the caster back out the way it would have come in (the wall's open face).
    player.wallEntryPoint = { x: DC_ROCK_LEFT_X - 1, y: DC_ENTOMB_POS.y };
    player.attachResource(new Movement(), engine.eventBus);
    return engine;
}

export const earthCoreDiggingClawsScenario: ScenarioDefinition = {
    id: 'earth_core_0534_digging_claws',
    title: 'Digging Claws (0534): dash through enemy into rock, breaking the rock it enters',
    category: 'ability',
    maxDurationMs: 5000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 14, gridH: 10, localPlayerId: P, grass: true });
        fillDiggingClawsRock(engine);
        const { player } = placePlayerAndDummy(engine, {
            playerId: P,
            playerWorld: DC_PLAYER_POS,
            dummyWorld: DC_ENEMY_POS,
            abilities: ['0534'],
        });
        player.attachResource(new Movement(), engine.eventBus);
        player.attachResource(new Rock(), engine.eventBus);
        return engine;
    },
    getInitialOrders(engine) {
        const u = engine.getLocalPlayerUnit()!;
        return [{ unitId: u.id, abilityId: '0534', targets: [{ type: 'pixel' as const, position: DC_TARGET_POS }] }];
    },
    assertPass(engine) {
        const player = engine.getLocalPlayerUnit();
        const dummy  = engine.getUnit('target_dummy');
        const tm     = engine.terrainManager;
        if (!player || !dummy || !tm) return false;
        const enemyDamaged    = dummy.maxHp - dummy.hp >= 5;
        const enemyNotInRock  = tm.isPassable(dummy.x, dummy.y);
        const rockBroken      = tm.getEffectiveTerrainType(DC_TARGET_TILE.col, DC_TARGET_TILE.row) === TerrainType.Gravel;
        const playerInTheHole = player.x > DC_ROCK_LEFT_X;
        const playerNotInRock = tm.isPassable(player.x, player.y);
        const rockBanked      = (player.getResource('rock')?.current ?? 0) >= DIGGING_CLAWS_ROCK_GAIN_PER_TILE;
        return enemyDamaged && enemyNotInRock && rockBroken && playerInTheHole && playerNotInRock && rockBanked;
    },
    failureMessage(engine) {
        const player = engine.getLocalPlayerUnit();
        const dummy  = engine.getUnit('target_dummy');
        const tm     = engine.terrainManager;
        if (!player || !dummy || !tm) return 'units or terrain missing';
        const parts: string[] = [];
        if (dummy.maxHp - dummy.hp < 5)      parts.push(`dummy lost ${(dummy.maxHp - dummy.hp).toFixed(0)} hp (expected >=5)`);
        if (!tm.isPassable(dummy.x, dummy.y)) parts.push(`dummy stuck in wall at x=${dummy.x.toFixed(0)}`);
        const target = tm.getEffectiveTerrainType(DC_TARGET_TILE.col, DC_TARGET_TILE.row);
        if (target !== TerrainType.Gravel)   parts.push(`target tile is ${target} (want Gravel)`);
        if (!(player.x > DC_ROCK_LEFT_X))     parts.push(`player at x=${player.x.toFixed(0)}, expected inside the broken rock (x>${DC_ROCK_LEFT_X})`);
        if (!tm.isPassable(player.x, player.y)) parts.push(`player stuck in wall at x=${player.x.toFixed(0)}`);
        parts.push(`rock=${player.getResource('rock')?.current ?? '?'} (want >= ${DIGGING_CLAWS_ROCK_GAIN_PER_TILE})`);
        return parts.join('; ');
    },
};

/** Tracks pause Y for {@link earthCoreDiggingClawsRetargetScenario} assertions. */
export const diggingClawsRetargetScenarioState = { pauseY: null as number | null };

/**
 * The caster starts entombed in Brick ({@link buildDiggingClawsEntombedEngine}); on conditional cancel
 * it re-casts Digging Claws upward, boring through the rock above instead of being slingshot out.
 */
export const earthCoreDiggingClawsRetargetScenario: ScenarioDefinition = {
    id: 'earth_core_0534_digging_claws_retarget',
    title: 'Digging Claws (0534): conditional cancel retarget dashes through rock instead of slingshot',
    category: 'ability',
    maxDurationMs: 4000,
    buildEngine() {
        diggingClawsRetargetScenarioState.pauseY = null;
        const engine = buildDiggingClawsEntombedEngine();
        return engine;
    },
    getInitialOrders(engine) {
        const u = engine.getLocalPlayerUnit()!;
        return [{ unitId: u.id, abilityId: '0534', targets: [{ type: 'pixel' as const, position: DC_ENTOMB_DASH_TARGET }] }];
    },
    onConditionalCancelPause(engine) {
        const player = engine.getLocalPlayerUnit();
        if (!player) return;
        diggingClawsRetargetScenarioState.pauseY = player.y;
        engine.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: '0534',
            targets: [{ type: 'pixel', position: { x: player.x, y: player.y - 100 } }],
            endTurn: true,
        });
    },
    assertPass(engine) {
        const player = engine.getLocalPlayerUnit();
        const pauseY = diggingClawsRetargetScenarioState.pauseY;
        if (!player || pauseY == null) return false;
        const movedUpThroughRock = player.y < pauseY - 15;
        const didNotSlingLeft = player.x >= DC_ROCK_LEFT_X - 5;
        return movedUpThroughRock && didNotSlingLeft;
    },
    failureMessage(engine) {
        const player = engine.getLocalPlayerUnit();
        const pauseY = diggingClawsRetargetScenarioState.pauseY;
        if (!player) return 'player missing';
        if (pauseY == null) return 'conditional cancel pause never fired';
        const parts: string[] = [];
        if (!(player.y < pauseY - 15)) {
            parts.push(`player y=${player.y.toFixed(0)} expected < ${(pauseY - 15).toFixed(0)} after upward retarget`);
        }
        if (!(player.x >= DC_ROCK_LEFT_X - 5)) {
            parts.push(`player x=${player.x.toFixed(0)} slingshot left instead of retarget dash`);
        }
        return parts.join('; ');
    },
};

/** Tracks whether conditional cancel fired for {@link earthCoreDiggingClawsThrowRockEntombScenario}. */
export const diggingClawsThrowRockEntombScenarioState = { cancelFired: false };

/**
 * Entombed in Brick ({@link buildDiggingClawsEntombedEngine}), Digging Claws' conditional cancel
 * switches to Entombed Throw Rock, then the caster is ejected from the wall once Throw Rock enters its
 * cooldown phase.
 */
export const earthCoreDiggingClawsThrowRockEntombScenario: ScenarioDefinition = {
    id: 'earth_core_0534_entomb_chain_throw_rock',
    title: 'Entomb Chain (Digging Claws & Throw Rock)',
    category: 'ability',
    maxDurationMs: 6000,
    buildEngine() {
        diggingClawsThrowRockEntombScenarioState.cancelFired = false;
        const engine = buildDiggingClawsEntombedEngine({ throwRockEntombed: true });
        return engine;
    },
    getInitialOrders(engine) {
        const u = engine.getLocalPlayerUnit()!;
        return [{ unitId: u.id, abilityId: '0534', targets: [{ type: 'pixel' as const, position: DC_ENTOMB_DASH_TARGET }] }];
    },
    onConditionalCancelPause(engine) {
        const player = engine.getLocalPlayerUnit();
        const dummy = engine.getUnit('target_dummy');
        if (!player || !dummy) return;
        const paused = player.activeAbilities.find((a) => a.conditionalCancelPaused);
        if (!paused) return;

        diggingClawsThrowRockEntombScenarioState.cancelFired = true;

        if (paused.abilityId === '0534') {
            engine.state.orderMgr.applyOrder({
                unitId: player.id,
                abilityId: 'throw_rock',
                targets: [{ type: 'pixel', position: { x: dummy.x, y: dummy.y } }],
                endTurn: true,
            });
            return;
        }

        if (paused.abilityId === 'throw_rock') {
            // Resume the slingshot sequence when throw_rock triggers its own entombed wall cancel.
            engine.state.orderMgr.applyOrder({
                unitId: player.id,
                abilityId: 'wait',
                targets: [],
                endTurn: true,
            });
        }
    },
    assertPass(engine) {
        const player = engine.getLocalPlayerUnit();
        const tm = engine.terrainManager;
        if (!player || !tm) return false;
        if (!diggingClawsThrowRockEntombScenarioState.cancelFired) return false;
        if (!tm.isPassable(player.x, player.y)) return false;
        if (player.isInKnockback()) return false;
        if (!player.canAct()) return false;
        if (engine.waitingForOrders == null) return false;
        return engine.state.orderMgr.getActiveOrderWaiterForPlayer(player.ownerId) != null;
    },
    failureMessage(engine) {
        const player = engine.getLocalPlayerUnit();
        const tm = engine.terrainManager;
        if (!player || !tm) return 'units or terrain missing';
        if (!diggingClawsThrowRockEntombScenarioState.cancelFired) {
            return 'conditional cancel pause never fired';
        }
        if (!tm.isPassable(player.x, player.y)) {
            return `player stuck in wall at (${player.x.toFixed(0)}, ${player.y.toFixed(0)}) after throw rock cooldown`;
        }
        if (player.isInKnockback()) {
            return `player still in slingshot knockback at (${player.x.toFixed(0)}, ${player.y.toFixed(0)})`;
        }
        if (!player.canAct()) {
            const abilities = player.activeAbilities.map((a) => a.abilityId).join(', ') || 'none';
            return `player cannot act (active abilities: ${abilities})`;
        }
        if (engine.waitingForOrders == null) {
            return 'game did not pause for player orders after slingshot landing';
        }
        if (engine.state.orderMgr.getActiveOrderWaiterForPlayer(player.ownerId) == null) {
            return 'no active order waiter for local player after slingshot landing';
        }
        return 'unknown failure';
    },
};

// ---------------------------------------------------------------------------
// 0521 â€” Impact Conversion (resonance gained when armour is removed by damage)
// ---------------------------------------------------------------------------

export const earthCoreImpactConversionScenario: ScenarioDefinition = {
    id: 'earth_core_0521_impact_conversion',
    title: 'Impact Conversion (0521) gains resonance when armour is removed',
    category: 'ability',
    maxDurationMs: 5000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: P, grass: true });

        const player = spawnTinyPlayerUnit(engine, {
            playerId: P,
            x: PLAYER_POS.x,
            y: PLAYER_POS.y,
            abilities: [IMPACT_CONVERSION_PASSIVE_ID],
        });
        // Attach resonance so the listener can add to it
        const res = new Resonance();
        player.attachResource(res, engine.eventBus);
        // Give player 5 armour (sources system â€” consumed by takeDamage)
        grantEarthCoreArmourFromSource(player, 'test', 5, 10);

        // Attacker positioned close enough to punch
        const attacker = createUnitFromSpawnConfig(
            {
                id: 'attacker',
                characterId: 'alpha_wolf',
                name: 'Attacker',
                x: PLAYER_POS.x + 40,
                y: PLAYER_POS.y,
                teamId: 'enemy',
                ownerId: 'ai',
                abilities: ['0120'],
            },
            engine.eventBus,
            engine,
        );
        initializeAbilityRuntimeForUnit(attacker);
        engine.addUnit(attacker, 'initialGameSpawn');

        return engine;
    },
    getInitialOrders(engine) {
        const attacker = engine.getUnit('attacker')!;
        return [{ unitId: attacker.id, abilityId: '0120', targets: [{ type: 'pixel' as const, position: PLAYER_POS }] }];
    },
    assertPass(e) {
        const player = e.getLocalPlayerUnit();
        if (!player) return false;
        const res = player.getResource('resonance');
        return Boolean(res && res.current > 0);
    },
    failureMessage(e) {
        const player = e.getLocalPlayerUnit();
        const res = player?.getResource('resonance');
        const armourLeft = player ? getEarthCoreArmourBySources(player) : '?';
        return `resonance=${res?.current ?? 0} (expected >0), armour remaining=${armourLeft}`;
    },
};

// ---------------------------------------------------------------------------
// 0522 â€” Bedrock Scavenger (armour granted at round start from nearby stone)
// ---------------------------------------------------------------------------

export const earthCoreBedrockScavengerScenario: ScenarioDefinition = {
    id: 'earth_core_0522_bedrock_scavenger',
    title: 'Bedrock Scavenger (0522) grants armour from nearby stone at round start',
    category: 'ability',
    maxDurationMs: 5000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: P, grass: true });
        placePlayerAndDummy(engine, {
            playerId: P,
            playerWorld: PLAYER_POS,
            dummyWorld: DUMMY_POS,
            abilities: [BEDROCK_SCAVENGER_PASSIVE_ID],
        });
        // Player at grid cell (3,5); set two adjacent cells to Rock (within 1.5-tile tremorsense)
        engine.terrainManager!.grid.set(3, 4, TerrainType.Rock); // dx=0, dy=-1 â†’ dist=1
        engine.terrainManager!.grid.set(4, 4, TerrainType.Rock); // dx=1, dy=-1 â†’ distâ‰ˆ1.41

        // Manually fire round-start on the player to trigger the passive
        const player = engine.getLocalPlayerUnit()!;
        player.onRoundStart(1, engine as unknown as EngineContext);
        return engine;
    },
    getInitialOrders() {
        return [];
    },
    assertPass(e) {
        const player = e.getLocalPlayerUnit();
        return Boolean(player && getEarthCoreArmourBySources(player) >= 1);
    },
    failureMessage(e) {
        const player = e.getLocalPlayerUnit();
        return `armour=${player ? getEarthCoreArmourBySources(player) : '?'}, expected â‰¥1 from bedrock_scavenger`;
    },
};

// ---------------------------------------------------------------------------
// 0523 â€” Deep Resonance (extends tremorsense radius by 1 tile)
// ---------------------------------------------------------------------------

export const earthCoreDeepResonanceScenario: ScenarioDefinition = {
    id: 'earth_core_0523_deep_resonance',
    title: 'Deep Resonance (0523) increases tremorsense radius to 2.5 tiles',
    category: 'ability',
    maxDurationMs: 5000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: P, grass: true });
        placePlayerAndDummy(engine, {
            playerId: P,
            playerWorld: PLAYER_POS,
            dummyWorld: DUMMY_POS,
            abilities: [DEEP_RESONANCE_PASSIVE_ID],
        });
        return engine;
    },
    getInitialOrders() {
        return [];
    },
    assertPass(e) {
        const player = e.getLocalPlayerUnit();
        if (!player) return false;
        // Base radius = 1.5 tiles; Deep Resonance adds 1 â†’ 2.5
        return getTremorsenseRadiusTilesForUnit(player) === 2.5;
    },
    failureMessage(e) {
        const player = e.getLocalPlayerUnit();
        return `tremorsense radius=${player ? getTremorsenseRadiusTilesForUnit(player) : '?'}, expected 2.5`;
    },
};

// ---------------------------------------------------------------------------
// 0536 — Gather Stone: harvest rock tiles + (research) grind rubble
//
// Player at cell (3,5). Region center targeted at cell (4,5) => 3x3 covers
// cols 3..5, rows 4..6.
// ---------------------------------------------------------------------------

const GS_PLAYER_POS = { x: 3 * CELL + CELL / 2, y: 5 * CELL + CELL / 2 }; // (140, 220)
const GS_DUMMY_POS = { x: 4 * CELL + CELL / 2, y: 5 * CELL + CELL / 2 }; // (180, 220)
const GS_TARGET_POS = { x: 4 * CELL + CELL / 2, y: 5 * CELL + CELL / 2 }; // region center at cell (4,5)
const GS_ROCK_CELLS: Array<[number, number]> = [[3, 4], [4, 4], [5, 4], [4, 6]];
/** Every tile breaks (its full health lost), at GATHER_STONE_ROCK_RESOURCE_PER_TILE rock per full tile. */
const GS_EXPECTED_ROCK = GS_ROCK_CELLS.length * GATHER_STONE_ROCK_RESOURCE_PER_TILE;

export const earthCoreGatherStoneRockHarvestScenario: ScenarioDefinition = {
    id: 'earth_core_0536_gather_stone_rock_harvest',
    // The Throw Rock use refund per 2 tiles is covered by 0536Ability.test.ts: round-start recovery
    // refills every use on a scenario's first tick, so a scenario cannot start with spent throws.
    title: 'Gather Stone (0536) breaks every rock tile in the patch and banks rock',
    category: 'ability',
    maxDurationMs: 5000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: P, grass: true });
        for (const [col, row] of GS_ROCK_CELLS) {
            engine.terrainManager!.grid.set(col, row, TerrainType.Rock);
        }
        const { player } = placePlayerAndDummy(engine, {
            playerId: P,
            playerWorld: GS_PLAYER_POS,
            dummyWorld: GS_DUMMY_POS,
            abilities: ['0536'],
        });
        player.attachResource(new Rock(), engine.eventBus);
        return engine;
    },
    getInitialOrders(engine) {
        const u = engine.getLocalPlayerUnit()!;
        return [{ unitId: u.id, abilityId: '0536', targets: [{ type: 'pixel' as const, position: GS_TARGET_POS }] }];
    },
    assertPass(e) {
        const player = e.getLocalPlayerUnit();
        const tm = e.terrainManager!;
        return Boolean(
            player
            && Math.abs((player.getResource('rock')?.current ?? 0) - GS_EXPECTED_ROCK) < 1e-9
            && GS_ROCK_CELLS.every(([col, row]) => tm.getEffectiveTerrainType(col, row) === TerrainType.Gravel),
        );
    },
    failureMessage(e) {
        const player = e.getLocalPlayerUnit();
        const tm = e.terrainManager!;
        const tiles = GS_ROCK_CELLS.map(([col, row]) => tm.getEffectiveTerrainType(col, row)).join(',');
        return `rock resource = ${player?.getResource('rock')?.current ?? '?'} (want ${GS_EXPECTED_ROCK}); `
            + `tiles = ${tiles} (want all Gravel)`;
    },
};

export const earthCoreGatherStoneRubbleStrikeScenario: ScenarioDefinition = {
    id: 'earth_core_0536_gather_stone_rubble_strike',
    title: 'Gather Stone (0536) + Grinding Debris hits an enemy on rubble for 6',
    category: 'ability',
    maxDurationMs: 5000,
    buildEngine() {
        const researchByPlayer = {
            [P]: { [EARTH_TREE_ID]: [EARTH_NODE_EARTH_CORE, EARTH_NODE_GATHER_STONE, EARTH_NODE_GATHER_STONE_RUBBLE_STRIKE] },
        };
        const engine = buildTinyBattleEngine({
            gridW: 12,
            gridH: 10,
            localPlayerId: P,
            grass: true,
            playerResearchTreesByPlayer: researchByPlayer,
        });
        engine.terrainManager!.grid.set(4, 5, TerrainType.Gravel);
        placePlayerAndDummy(engine, {
            playerId: P,
            playerWorld: GS_PLAYER_POS,
            dummyWorld: GS_DUMMY_POS,
            abilities: ['0536'],
            playerResearchTreesByPlayer: researchByPlayer,
        });
        return engine;
    },
    getInitialOrders(engine) {
        const u = engine.getLocalPlayerUnit()!;
        return [{ unitId: u.id, abilityId: '0536', targets: [{ type: 'pixel' as const, position: GS_TARGET_POS }] }];
    },
    assertPass(e) {
        const d = e.getUnit('target_dummy');
        return Boolean(d && d.maxHp - d.hp === GATHER_STONE_RUBBLE_DAMAGE);
    },
    failureMessage(e) {
        const d = e.getUnit('target_dummy');
        return `dummy lost ${d ? d.maxHp - d.hp : 0} hp, expected exactly ${GATHER_STONE_RUBBLE_DAMAGE}`;
    },
};

export const earthCoreGatherStoneNoRubbleStrikeWithoutResearchScenario: ScenarioDefinition = {
    id: 'earth_core_0536_gather_stone_no_rubble_without_research',
    title: 'Gather Stone (0536) without Grinding Debris leaves rubble-standing enemies unharmed',
    category: 'ability',
    maxDurationMs: 5000,
    buildEngine() {
        const researchByPlayer = {
            [P]: { [EARTH_TREE_ID]: [EARTH_NODE_EARTH_CORE, EARTH_NODE_GATHER_STONE] },
        };
        const engine = buildTinyBattleEngine({
            gridW: 12,
            gridH: 10,
            localPlayerId: P,
            grass: true,
            playerResearchTreesByPlayer: researchByPlayer,
        });
        engine.terrainManager!.grid.set(4, 5, TerrainType.Gravel);
        placePlayerAndDummy(engine, {
            playerId: P,
            playerWorld: GS_PLAYER_POS,
            dummyWorld: GS_DUMMY_POS,
            abilities: ['0536'],
            playerResearchTreesByPlayer: researchByPlayer,
        });
        return engine;
    },
    getInitialOrders(engine) {
        const u = engine.getLocalPlayerUnit()!;
        return [{ unitId: u.id, abilityId: '0536', targets: [{ type: 'pixel' as const, position: GS_TARGET_POS }] }];
    },
    assertPass(e) {
        const d = e.getUnit('target_dummy');
        return Boolean(d && d.hp === d.maxHp);
    },
    failureMessage(e) {
        const d = e.getUnit('target_dummy');
        return `dummy lost ${d ? d.maxHp - d.hp : 0} hp, expected 0 (no Grinding Debris research)`;
    },
};

// ---------------------------------------------------------------------------
// 0537 - Rock Slide (rip up a rock, punch it east along row 5 into a wall)
// ---------------------------------------------------------------------------

export const ROCK_SLIDE_SCENARIO_ROCK_TILE = { col: 3, row: 3 };
export const ROCK_SLIDE_SCENARIO_WALL_TILE = { col: 9, row: 5 };
export const ROCK_SLIDE_SCENARIO_LANDING_TILE = { col: 8, row: 5 };
const RS_PLAYER_POS = { x: 3 * CELL + CELL / 2, y: 5 * CELL + CELL / 2 };
const RS_DUMMY_POS = { x: 7 * CELL + CELL / 2, y: 5 * CELL + CELL / 2 };
const RS_ROCK_PICK = {
    x: ROCK_SLIDE_SCENARIO_ROCK_TILE.col * CELL + CELL / 2,
    y: ROCK_SLIDE_SCENARIO_ROCK_TILE.row * CELL + CELL / 2,
};
const RS_EAST_PICK = { x: 4 * CELL + CELL / 2, y: 5 * CELL + CELL / 2 };

export const earthCoreRockSlideScenario: ScenarioDefinition = {
    id: 'earth_core_0537_rock_slide',
    title: `Rock Slide (0537) destroys the rock, hits the dummy for ${ROCK_SLIDE_DAMAGE}, and lands as rock at the wall`,
    category: 'ability',
    maxDurationMs: 6000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: P, grass: true });
        const grid = engine.terrainManager!.grid;
        grid.set(ROCK_SLIDE_SCENARIO_ROCK_TILE.col, ROCK_SLIDE_SCENARIO_ROCK_TILE.row, TerrainType.Rock);
        grid.set(ROCK_SLIDE_SCENARIO_WALL_TILE.col, ROCK_SLIDE_SCENARIO_WALL_TILE.row, TerrainType.Rock);
        placePlayerAndDummy(engine, {
            playerId: P,
            playerWorld: RS_PLAYER_POS,
            dummyWorld: RS_DUMMY_POS,
            abilities: ['0537'],
        });
        giveRock(engine, ROCK_SLIDE_ROCK_COST);
        return engine;
    },
    getInitialOrders(engine) {
        const u = engine.getLocalPlayerUnit()!;
        return [{
            unitId: u.id,
            abilityId: '0537',
            targets: [
                { type: 'pixel' as const, position: RS_ROCK_PICK },
                { type: 'pixel' as const, position: RS_EAST_PICK },
            ],
        }];
    },
    assertPass(e) {
        const tm = e.terrainManager!;
        const d = e.getUnit('target_dummy');
        const { col: rc, row: rr } = ROCK_SLIDE_SCENARIO_ROCK_TILE;
        const { col: lc, row: lr } = ROCK_SLIDE_SCENARIO_LANDING_TILE;
        return Boolean(
            d
            && d.maxHp - d.hp === ROCK_SLIDE_DAMAGE
            && tm.getEffectiveTerrainType(rc, rr) === TerrainType.Gravel
            && tm.getEffectiveTerrainType(lc, lr) === TerrainType.Rock
            && e.projectiles.every((p) => !p.active),
        );
    },
    failureMessage(e) {
        const tm = e.terrainManager!;
        const d = e.getUnit('target_dummy');
        const { col: rc, row: rr } = ROCK_SLIDE_SCENARIO_ROCK_TILE;
        const { col: lc, row: lr } = ROCK_SLIDE_SCENARIO_LANDING_TILE;
        return `dummy lost ${d ? d.maxHp - d.hp : '?'} hp (want ${ROCK_SLIDE_DAMAGE}); source tile=${tm.getEffectiveTerrainType(rc, rr)} (want Rubble); landing tile=${tm.getEffectiveTerrainType(lc, lr)} (want Rock); live projectiles=${e.projectiles.filter((p) => p.active).length}`;
    },
};

// ---------------------------------------------------------------------------
// 0537 - Rock Slide lands on an enemy (the wall stop raises rock under a dummy, which is then freed)
// ---------------------------------------------------------------------------

// The dummy stands on the resting tile, one tile short of the wall at (9, 5).
const RS_LANDING_DUMMY_POS = {
    x: ROCK_SLIDE_SCENARIO_LANDING_TILE.col * CELL + CELL / 2,
    y: ROCK_SLIDE_SCENARIO_LANDING_TILE.row * CELL + CELL / 2,
};

/**
 * Rock boxing in the resting tile's north and south sides and its eastern diagonals. The rock's
 * side knockback (45 degrees off its travel, to either side) is blocked, so the dummy is still on
 * the resting tile when the rock settles there. Only the west side (7, 5) is open.
 */
const RS_LANDING_BOX_TILES = [
    { col: 8, row: 4 },
    { col: 8, row: 6 },
    { col: 9, row: 4 },
    { col: 9, row: 6 },
];

/** Damage from one controlled wall-unstick bounce (`tickControlledSlingshot`) or generic eject. */
const WALL_UNSTICK_BOUNCE_DAMAGE = 5;

export const earthCoreRockSlideLandsOnEnemyScenario: ScenarioDefinition = {
    id: 'earth_core_0537_rock_slide_lands_on_enemy',
    title: 'Rock Slide (0537) settles as rock under a dummy on its resting tile, and wall-unstick frees the dummy',
    category: 'ability',
    maxDurationMs: 6000,
    buildEngine() {
        const engine = buildTinyBattleEngine({ gridW: 12, gridH: 10, localPlayerId: P, grass: true });
        const grid = engine.terrainManager!.grid;
        grid.set(ROCK_SLIDE_SCENARIO_ROCK_TILE.col, ROCK_SLIDE_SCENARIO_ROCK_TILE.row, TerrainType.Rock);
        grid.set(ROCK_SLIDE_SCENARIO_WALL_TILE.col, ROCK_SLIDE_SCENARIO_WALL_TILE.row, TerrainType.Rock);
        for (const t of RS_LANDING_BOX_TILES) grid.set(t.col, t.row, TerrainType.Rock);
        placePlayerAndDummy(engine, {
            playerId: P,
            playerWorld: RS_PLAYER_POS,
            dummyWorld: RS_LANDING_DUMMY_POS,
            abilities: ['0537'],
        });
        giveRock(engine, ROCK_SLIDE_ROCK_COST);
        return engine;
    },
    getInitialOrders(engine) {
        const u = engine.getLocalPlayerUnit()!;
        return [{
            unitId: u.id,
            abilityId: '0537',
            targets: [
                { type: 'pixel' as const, position: RS_ROCK_PICK },
                { type: 'pixel' as const, position: RS_EAST_PICK },
            ],
        }];
    },
    assertPass(e) {
        const tm = e.terrainManager;
        const d = e.getUnit('target_dummy');
        if (!tm || !d || !d.isAlive()) return false;
        const { col: lc, row: lr } = ROCK_SLIDE_SCENARIO_LANDING_TILE;
        const dCol = Math.floor(d.x / CELL);
        const dRow = Math.floor(d.y / CELL);
        // The rock's hit plus at least one wall-unstick bounce: proves the dummy was inside the
        // settled rock and the unstick hand-off freed it.
        return d.maxHp - d.hp >= ROCK_SLIDE_DAMAGE + WALL_UNSTICK_BOUNCE_DAMAGE
            && tm.getEffectiveTerrainType(lc, lr) === TerrainType.Rock
            && tm.isPassable(d.x, d.y)
            && (dCol !== lc || dRow !== lr)
            && e.projectiles.every((p) => !p.active);
    },
    failureMessage(e) {
        const tm = e.terrainManager;
        const d = e.getUnit('target_dummy');
        const { col: lc, row: lr } = ROCK_SLIDE_SCENARIO_LANDING_TILE;
        const dCol = d ? Math.floor(d.x / CELL) : '?';
        const dRow = d ? Math.floor(d.y / CELL) : '?';
        return `dummy alive=${d?.isAlive() ?? false} lost ${d ? d.maxHp - d.hp : '?'} hp (want >=${ROCK_SLIDE_DAMAGE + WALL_UNSTICK_BOUNCE_DAMAGE}: the hit plus a wall-unstick bounce) tile=(${dCol}, ${dRow}) terrain=${d ? tm?.getEffectiveTerrainType(Number(dCol), Number(dRow)) : '?'} (want passable, off the resting tile); resting tile=${tm?.getEffectiveTerrainType(lc, lr)} (want Rock); live projectiles=${e.projectiles.filter((p) => p.active).length}`;
    },
};
