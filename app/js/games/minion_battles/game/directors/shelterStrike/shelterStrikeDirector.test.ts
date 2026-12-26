/**
 * Shelter Strike director on full engine ticks: a corridor with four cells along either side of it, real gates in their
 * doorways, a lamp in each and two in the corridor. Where fairness is the question, heroes really walk there.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { getAbility } from '../../../abilities/AbilityRegistry';
import { grantAbilityUses } from '../../../abilities/abilityUses';
import { applyTimeSlow } from '../../../buffs/TimeDilationBuff';
import { WARDEN_SHACKLE_ID } from '../../../card_defs/12_enemy_warden/wardenConstants';
import { LIGHTS_OUT_ID } from '../../../card_defs/20_castle_traps/bellConstants';
import { ENEMY_HUSK } from '../../../constants/enemyConstants';
import { GAOL_LAMP_TILE_DEFAULTS } from '../../../storylines/specialTileDefs';
import { buildPlayerPixelMove } from '../../../terrain/playerMovePath';
import { CELL_SIZE, TerrainGrid } from '../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TerrainType } from '../../../terrain/TerrainType';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import type { BattleRules } from '../../battleRules';
import { getBattleVariable, setBattleVariable } from '../../battleVariables';
import { cellCentre, unitCell } from '../../boardPieces/boardView';
import { chainUnit, releaseChain } from '../../chains/chainOps';
import type { DamageTakenEvent } from '../../EventBus';
import { GameEngine } from '../../GameEngine';
import { extinguishTile } from '../../specialTiles/wakeSpecialTile';
import { chainOn } from '../../units/components/chainBind';
import { spawnScaledEnemy } from '../../units/spawning/spawnScaledEnemy';
import type { Unit } from '../../units/Unit';
import { executeUnitAbility } from '../../units/unitAbilityLifecycle';
import { REAL_TIME_WARNING_FACTOR } from '../../warningTime';
import { touchesCellArea, type CellArea } from '../gate/gateDirector';
import { walkSecondsFrom } from './shelterChoice';
import {
    isStruckAt,
    safeShelters,
    SHELTER_STRIKE_DIRECTOR,
    type Shelter,
    type ShelterStrikeDirectorConfig,
    type ShelterStrikePhase,
    type ShelterStrikeState,
} from './shelterStrikeDirector';

type Cell = { col: number; row: number };

const COLS = 34;
const ROWS = 14;
const TICKS_PER_SEC = 60;
/** Room for a tick or two, so a time is not read off on the very tick something happens. */
const SLACK = 0.1;
const ID = 'bell';

const DAMAGE = 12;
/** Leaves four seconds of walking: from the middle between two cells to either, but not to the one after. */
const WARN = 5;
const LOCK = 2;
const MAX_WAIT = 3;
const GATE_SEC = 0.2;

const CUE = 'bell_rung';
const RUNNING = 'bell_running';
const LANDED = 'bell_landed';
const STOP = 'bell_over';

const CORRIDOR: CellArea = { col: 1, row: 5, cols: 32, rows: 4 };
/** The corridor's far end, which the strike does not reach. */
const QUIET: CellArea = { col: 30, row: 5, cols: 3, rows: 4 };

const shelter = (id: string, area: CellArea, doorway: CellArea): Required<Shelter> => ({
    id,
    area,
    doorway,
    gateVariable: `gate_${id}`,
    lampGroupId: `lamp_${id}`,
});
/** n0 to n3 along the north side and s0 to s3 along the south, eight columns apart, with doorways two cells wide. */
const SHELTERS = [2, 10, 18, 26].flatMap((col, i) => [
    shelter(`n${i}`, { col, row: 1, cols: 4, rows: 3 }, { col: col + 1, row: 4, cols: 2, rows: 1 }),
    shelter(`s${i}`, { col, row: 10, cols: 4, rows: 3 }, { col: col + 1, row: 9, cols: 2, rows: 1 }),
]);
const OPEN_FLOOR = [CORRIDOR, ...SHELTERS.flatMap((s) => [s.area, s.doorway])];

/** In front of n0 and s0 and too far from any other. */
const BY_0 = { col: 3, row: 6 };
/** Between the first cells and the second ones, a little nearer to the first. All four are within reach. */
const BETWEEN = { col: 7, row: 6 };
/** In front of n3 and s3. */
const BY_3 = { col: 27, row: 6 };
const IN_QUIET = { col: 31, row: 6 };
const IN_N0 = { col: 5, row: 1 };
const IN_N0_DOORWAY = { col: 3, row: 4 };
const IN_S0_DOORWAY = { col: 3, row: 9 };

/** Every hit of the strike, in order. */
const hits = new WeakMap<GameEngine, DamageTakenEvent[]>();
const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

function watch(engine: GameEngine): GameEngine {
    engines.push(engine);
    const taken: DamageTakenEvent[] = [];
    hits.set(engine, taken);
    engine.eventBus.on('damage_taken', (event) => {
        if (event.source?.kind === 'ability' && event.source.abilityId === LIGHTS_OUT_ID) taken.push(event);
    });
    return engine;
}
const hitUnits = (engine: GameEngine): string[] => hits.get(engine)!.map((h) => h.unitId);

function addHero(engine: GameEngine, at: Cell, playerId = TINY_BATTLE_PLAYER_ID): Unit {
    const hero = spawnTinyPlayerUnit(engine, { playerId, ...cellCentre(at), abilities: [] });
    hero.maxHp = 1e6;
    hero.hp = hero.maxHp;
    return hero;
}

function addLamp(engine: GameEngine, id: string, at: Cell, groupId?: string): void {
    engine.addSpecialTile({
        ...GAOL_LAMP_TILE_DEFAULTS,
        id,
        ...at,
        hp: 1,
        maxHp: 1,
        ...(groupId !== undefined ? { groupId } : {}),
    });
}

function setup(
    config: Partial<ShelterStrikeDirectorConfig> = {},
    { heroAt = BY_0, battleRules }: { heroAt?: Cell; battleRules?: Partial<BattleRules> } = {},
): { engine: GameEngine; hero: Unit } {
    const engine = watch(
        buildTinyBattleEngine({
            gridW: COLS,
            gridH: ROWS,
            localPlayerId: TINY_BATTLE_PLAYER_ID,
            ...(battleRules ? { battleRules } : {}),
        }),
    );
    for (let row = 0; row < ROWS; row++) {
        for (let col = 0; col < COLS; col++) {
            const isOpen = OPEN_FLOOR.some((area) => touchesCellArea(area, cellCentre({ col, row })));
            if (!isOpen) engine.terrainManager!.replaceFloorTile(col, row, TerrainType.Rock);
        }
    }
    const hero = addHero(engine, heroAt);
    for (const { id, area, doorway, gateVariable, lampGroupId } of SHELTERS) {
        addLamp(engine, `tile_${id}`, { col: area.col, row: area.row < CORRIDOR.row ? 0 : ROWS - 1 }, lampGroupId);
        setBattleVariable(engine, gateVariable, 1);
        engine.directorManager.add({
            type: 'gate',
            id: `gate_${id}`,
            area: doorway,
            startsOpen: true,
            openVariable: gateVariable,
            moveSeconds: GATE_SEC,
        });
    }
    addLamp(engine, 'corridor_1', { col: 8, row: 4 }, 'corridor');
    addLamp(engine, 'corridor_2', { col: 16, row: 4 }, 'corridor');
    addLamp(engine, 'not_ours', { col: 24, row: 4 });
    engine.directorManager.add({
        type: 'shelterStrike',
        id: ID,
        area: [{ ...CORRIDOR, cols: 28 }, ...SHELTERS.flatMap((s) => [s.area, s.doorway])],
        shelters: SHELTERS,
        safeCount: 2,
        strike: { abilityId: LIGHTS_OUT_ID, damage: DAMAGE, warnSec: WARN },
        lockSec: LOCK,
        lampGroupIds: ['corridor'],
        cueVariable: CUE,
        quietAreas: [QUIET],
        maxWaitSec: MAX_WAIT,
        runningVariable: RUNNING,
        landedVariable: LANDED,
        stopWhenVariable: STOP,
        ...config,
    });
    return { engine, hero };
}

const stateOf = (engine: GameEngine): ShelterStrikeState => engine.directorManager.getState(ID, SHELTER_STRIKE_DIRECTOR)!;
const phaseOf = (engine: GameEngine): ShelterStrikePhase => stateOf(engine).phase;
/** Ids of the safe shelters, sorted. */
const safeIn = (engine: GameEngine): string[] => [...stateOf(engine).safe].sort();
const read = (engine: GameEngine, variable: string): number => getBattleVariable(engine, variable);
const litLamps = (engine: GameEngine): string[] => engine.specialTiles.filter((t) => !t.dormant).map((t) => t.id).sort();
const ALL_LAMPS = [...SHELTERS.map((s) => `tile_${s.id}`), 'corridor_1', 'corridor_2', 'not_ours'].sort();
/** Ids of the shelters whose doorway can be walked through. */
const openShelters = (engine: GameEngine): string[] =>
    SHELTERS.filter(({ doorway }) => {
        const { x, y } = cellCentre(doorway);
        return engine.terrainManager!.isPassable(x, y);
    }).map((s) => s.id);
const ALL_SHELTERS = SHELTERS.map((s) => s.id);

function step(engine: GameEngine, seconds: number, eachTick?: () => void): void {
    for (let i = 0; i < Math.round(seconds * TICKS_PER_SEC); i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
        eachTick?.();
    }
}

function put(unit: Unit, at: Cell): void {
    unit.clearMovement();
    Object.assign(unit, cellCentre(at));
}

/** Ring it, and let it take notice. */
function ring(engine: GameEngine): void {
    setBattleVariable(engine, CUE, read(engine, CUE) + 1);
    step(engine, SLACK);
}

/** From the warning to the gates being open again. */
const finish = (engine: GameEngine): void => step(engine, WARN + LOCK + GATE_SEC + SLACK);

/** Chain a unit to a stake at this cell. */
function chain(engine: GameEngine, unit: Unit, stake: Unit, at: Cell, lengthPx: number): void {
    put(stake, at);
    chainUnit(engine, unit, {
        anchorUnitId: stake.id,
        sourceUnitId: stake.id,
        abilityId: WARDEN_SHACKLE_ID,
        lengthPx,
        startedAt: engine.gameTime,
        expiresAt: null,
    });
}

describe('shelter strike: whom it hits', () => {
    it('hits every hero in the area but not in a safe shelter, once', () => {
        const { engine, hero: inside } = setup({ firstSafe: [['n0', 's0']] });
        const corridor = addHero(engine, { col: 15, row: 6 }, 'p2');
        const doorway = addHero(engine, { col: 15, row: 8 }, 'p3');
        const outside = addHero(engine, IN_QUIET, 'p4');
        const unsafeCell = addHero(engine, { col: 27, row: 2 }, 'p5');
        ring(engine);
        put(inside, IN_N0);
        put(doorway, IN_N0_DOORWAY);
        step(engine, WARN - 2 * SLACK);
        expect(hitUnits(engine)).toEqual([]);

        step(engine, 2 * SLACK);
        expect(hitUnits(engine).sort()).toEqual([corridor, doorway, unsafeCell].map((u) => u.id).sort());
        expect(hits.get(engine)!.every((h) => h.amount === DAMAGE)).toBe(true);
        expect(outside.hp).toBe(outside.maxHp);
        step(engine, LOCK + 1);
        expect(hitUnits(engine)).toHaveLength(3);
    });

    it('spares whoever is no hero, on any side', () => {
        const { engine, hero } = setup({ firstSafe: [['n0', 's0']] });
        const others = (['allied', 'nature', 'enemy'] as const).map((teamId, i) => {
            const other = placeTargetDummy(engine, cellCentre({ col: 13 + 3 * i, row: 6 }), `other_${teamId}`);
            other.teamId = teamId;
            return other;
        });
        ring(engine);
        put(hero, { col: 9, row: 6 });
        finish(engine);
        expect(hitUnits(engine)).toEqual([hero.id]);
        for (const other of others) expect(other.hp).toBe(other.maxHp);
    });

    it('never touches an enemy, in a safe cell or out of one', () => {
        const { engine, hero } = setup({ firstSafe: [['n0', 's0']] });
        const husks = [IN_N0, { col: 15, row: 6 }].map((at) => {
            const husk = spawnScaledEnemy(engine, ENEMY_HUSK, cellCentre(at), { spawnSource: 'nestSpawn' })!;
            husk.unitAITreeId = 'boundFixture';
            return husk;
        });
        ring(engine);
        put(hero, { col: 9, row: 6 });
        finish(engine);
        expect(hitUnits(engine)).toEqual([hero.id]);
        for (const husk of husks) expect(husk.hp).toBe(husk.maxHp);
    });

    it('is avoided by a dodge, and names the one who rings when there is one', () => {
        const { engine, hero } = setup({ clockOverCharacterId: 'target_dummy' });
        const dodging = addHero(engine, { col: 15, row: 6 }, 'p2');
        const ringer = placeTargetDummy(engine, cellCentre(IN_QUIET), 'ringer');
        dodging.hasIFrames = () => true;
        ring(engine);
        put(hero, { col: 9, row: 6 });
        step(engine, WARN + SLACK);
        expect(hits.get(engine)!.map((h) => [h.unitId, h.sourceUnitId])).toEqual([[hero.id, ringer.id]]);
    });

    it('says beforehand where it will strike', () => {
        const { engine } = setup({ firstSafe: [['n0', 's0']] });
        ring(engine);
        const struck = (at: Cell): boolean => isStruckAt(stateOf(engine), cellCentre(at));
        expect(safeShelters(stateOf(engine)).map((s) => s.id)).toEqual(['n0', 's0']);
        expect([IN_N0, IN_N0_DOORWAY, BY_0, { col: 11, row: 2 }, IN_QUIET].map(struck)).toEqual([false, true, true, true, false]);
    });
});

describe('shelter strike: which shelters are safe', () => {
    it('are the nearest ones, and others the next time as long as there are others within reach', () => {
        const { engine } = setup({}, { heroAt: BETWEEN });
        const seen: string[][] = [];
        for (let i = 0; i < 3; i++) {
            ring(engine);
            seen.push(safeIn(engine));
            finish(engine);
        }
        expect(seen).toEqual([['n0', 's0'], ['n1', 's1'], ['n0', 's0']]);
    });

    it('are one of the last ones again when a hero can get to no other', () => {
        const { engine } = setup({}, { heroAt: BY_0 });
        ring(engine);
        expect(safeIn(engine)).toEqual(['n0', 's0']);
        finish(engine);
        ring(engine);
        expect(safeIn(engine)).toContain('n0');
        expect(safeIn(engine)).not.toContain('s0');
    });

    it('are one for each of two heroes who are far apart', () => {
        const { engine } = setup({}, { heroAt: BY_0 });
        addHero(engine, BY_3, 'p2');
        ring(engine);
        expect(safeIn(engine)).toEqual(['n0', 'n3']);
    });

    it('do not depend on a hero who is in no danger', () => {
        const { engine } = setup({}, { heroAt: BY_0 });
        addHero(engine, IN_QUIET, 'p2');
        ring(engine);
        expect(safeIn(engine)).toEqual(['n0', 's0']);
    });

    it('are never behind a gate that is shut', () => {
        const { engine } = setup({}, { heroAt: BY_0 });
        setBattleVariable(engine, 'gate_n0', 0);
        step(engine, GATE_SEC + SLACK);
        ring(engine);
        expect(safeIn(engine)).toContain('s0');
        expect(safeIn(engine)).not.toContain('n0');
    });

    it('are none with an enemy in the doorway, except for a hero who is in there already', () => {
        const { engine, hero } = setup({}, { heroAt: BY_0 });
        placeTargetDummy(engine, cellCentre(IN_N0_DOORWAY), 'in the way');
        ring(engine);
        expect(phaseOf(engine)).toBe('warning');
        expect(safeIn(engine)).toContain('s0');
        expect(safeIn(engine)).not.toContain('n0');
        finish(engine);

        put(hero, IN_N0);
        ring(engine);
        expect(safeIn(engine)).toContain('n0');
    });

    it('are within the chain of a hero who is on one', () => {
        const { engine, hero } = setup({}, { heroAt: BETWEEN });
        const stake = placeTargetDummy(engine, cellCentre(BETWEEN), 'stake');
        chain(engine, hero, stake, { col: 10, row: 6 }, 4.2 * CELL_SIZE);
        ring(engine);
        expect(phaseOf(engine)).toBe('warning');
        expect(safeIn(engine)).toEqual(['n1', 's1']);
    });

    it('are the ones set by hand first, then the ones it picks', () => {
        const { engine } = setup({ firstSafe: [['n1', 's0'], ['n0', 'n3']] }, { heroAt: BETWEEN });
        const seen: string[][] = [];
        for (let i = 0; i < 3; i++) {
            ring(engine);
            seen.push(safeIn(engine));
            finish(engine);
        }
        expect(seen.slice(0, 2)).toEqual([['n1', 's0'], ['n0', 'n3']]);
        // n0 and n3 were safe last time.
        expect(seen[2]).not.toContain('n0');
        expect(seen[2]).not.toContain('n3');
    });

    it('are not the ones set by hand when nobody can get to them', () => {
        const { engine } = setup({ firstSafe: [['n3', 's3']] }, { heroAt: BY_0 });
        ring(engine);
        expect(safeIn(engine)).toEqual(['n0', 's0']);
    });

    it('are not the ones set by hand when a chain keeps a hero from them', () => {
        const { engine, hero } = setup({ firstSafe: [['n0', 's0']] }, { heroAt: BETWEEN });
        addHero(engine, BY_0, 'p2');
        const stake = placeTargetDummy(engine, cellCentre(BETWEEN), 'stake');
        chain(engine, hero, stake, { col: 10, row: 6 }, 4.2 * CELL_SIZE);
        ring(engine);
        const [p1, p2] = [['n1', 's1'], ['n0', 's0']].map((ids) => safeIn(engine).filter((id) => ids.includes(id)));
        expect(p1).toHaveLength(1);
        expect(p2).toHaveLength(1);
    });

    it('are never two of those that must not be safe together, however near they are', () => {
        const pair = ['n0', 's0'];
        const { engine } = setup({ neverTogether: pair }, { heroAt: BY_0 });
        for (let i = 0; i < 3; i++) {
            ring(engine);
            expect(safeIn(engine)).toHaveLength(2);
            expect(safeIn(engine).filter((id) => pair.includes(id))).toHaveLength(1);
            finish(engine);
        }
    });

    it('still leave each of two heroes a way out when the nearest two must not be safe together', () => {
        const { engine } = setup({ neverTogether: ['n0', 'n3'] }, { heroAt: BY_0 });
        addHero(engine, BY_3, 'p2');
        ring(engine);
        // One by each of them, on either side of the corridor.
        expect(safeIn(engine).map((id) => id.slice(1)).sort()).toEqual(['0', '3']);
        expect(safeIn(engine)).not.toEqual(['n0', 'n3']);
    });

    it('are as many as ever when there are not enough others', () => {
        const { engine } = setup({ neverTogether: ALL_SHELTERS }, { heroAt: BY_0 });
        ring(engine);
        expect(safeIn(engine)).toEqual(['n0', 's0']);
    });

    it('refuses a config that names a shelter it does not have', () => {
        expect(() => setup({ firstSafe: [['n0', 'nowhere']] })).toThrow(/nowhere/);
        expect(() => setup({ neverTogether: ['n0', 'nowhere'] })).toThrow(/nowhere/);
    });
});

describe('shelter strike: how long a walk is', () => {
    const secondsTo = (engine: GameEngine, hero: Unit, id: string): number =>
        walkSecondsFrom(engine, hero)(SHELTERS.find((s) => s.id === id)!.area);

    it('is no time for who is there already, and longer the farther it is', () => {
        const { engine, hero } = setup({}, { heroAt: IN_N0 });
        const walks = ['n0', 's0', 'n1', 'n2'].map((id) => secondsTo(engine, hero, id));
        expect(walks[0]).toBe(0);
        expect([...walks].sort((a, b) => a - b)).toEqual(walks);
    });

    it('counts a slow', () => {
        const { engine, hero } = setup();
        const before = secondsTo(engine, hero, 'n1');
        applyTimeSlow(hero, { sourceId: 'mud', tempo: 0.5, durationSec: 5 }, engine.gameTime, engine.roundNumber, engine.eventBus);
        expect(secondsTo(engine, hero, 'n1')).toBeCloseTo(before * 2, 1);
    });

    it('is endless behind a shut gate', () => {
        const { engine, hero } = setup();
        setBattleVariable(engine, 'gate_n1', 0);
        step(engine, GATE_SEC + SLACK);
        expect(secondsTo(engine, hero, 'n1')).toBe(Infinity);
        expect(secondsTo(engine, hero, 's1')).toBeLessThan(Infinity);
    });
});

/** The spot well inside a safe shelter that is the shortest way off, within the unit's chain if it is on one. */
function nearestSafeSpot(engine: GameEngine, unit: Unit): { x: number; y: number } {
    const bind = chainOn(unit);
    const stake = bind && engine.getUnit(bind.anchorUnitId)!;
    let best = { x: unit.x, y: unit.y, px: Infinity };
    for (const { area } of safeShelters(stateOf(engine))) {
        for (let i = 0; i < area.cols * area.rows; i++) {
            const cell = { col: area.col + (i % area.cols), row: area.row + Math.floor(i / area.cols) };
            const spot = cellCentre(cell);
            if (bind && Math.hypot(spot.x - stake!.x, spot.y - stake!.y) > bind.lengthPx) continue;
            const path = engine.terrainManager!.pathQuery.findPath(unit.x, unit.y, cell.col, cell.row, 'default', 0);
            if (!path) continue;
            let at = { x: unit.x, y: unit.y };
            let px = 0;
            for (const next of [...path.map(cellCentre), spot]) {
                px += Math.hypot(next.x - at.x, next.y - at.y);
                at = next;
            }
            if (px < best.px) best = { ...spot, px };
        }
    }
    return { x: best.x, y: best.y };
}

/** Walk there, taking the walk up again when something ended it. */
function walk(engine: GameEngine, unit: Unit, to: { x: number; y: number }): void {
    if (unit.movement || Math.hypot(unit.x - to.x, unit.y - to.y) < 2) return;
    const move = buildPlayerPixelMove(engine.terrainManager!, unit.x, unit.y, to);
    if (move) unit.setMovement(move.path, undefined, engine.gameTick, move.targetPixel);
}

/** The warning has begun: the hero goes to the nearest safe spot on foot and is not hit. */
function expectWayOut(engine: GameEngine, hero: Unit): void {
    const from = unitCell(hero);
    const to = nearestSafeSpot(engine, hero);
    step(engine, WARN + SLACK, () => walk(engine, hero, to));
    expect({ from, hits: hitUnits(engine) }).toEqual({ from, hits: [] });
    step(engine, LOCK + GATE_SEC + SLACK);
    expect(phaseOf(engine)).toBe('idle');
}

describe('shelter strike: there is always a way out', () => {
    /** Cells all over the struck area, in an order that jumps about. */
    const PLACES = [...SHELTERS.map((s) => ({ ...s.area, cols: 4 })), { ...CORRIDOR, cols: 28 }]
        .flatMap((area) => Array.from({ length: area.cols * area.rows }, (_, i) => ({ col: area.col + (i % area.cols), row: area.row + Math.floor(i / area.cols) })))
        .map((cell, i, all) => all[(i * 47) % all.length]!)
        .slice(0, 18);

    it('on foot, from anywhere in the area', () => {
        const { engine, hero } = setup();
        for (const place of PLACES) {
            put(hero, place);
            ring(engine);
            expect(phaseOf(engine)).toBe('warning');
            expectWayOut(engine, hero);
        }
    });

    it('on a chain: it waits when the chain is too short, and warns when it is not', () => {
        const { engine, hero } = setup({ maxWaitSec: 60 });
        const stake = placeTargetDummy(engine, cellCentre(IN_QUIET), 'stake');
        let waited = 0;
        const cols = [2, 5, 8, 11, 14, 17, 20, 23, 26];
        for (const col of cols) {
            put(hero, { col, row: 6 });
            chain(engine, hero, stake, { col: col + 1, row: 6 }, 4 * CELL_SIZE);
            ring(engine);
            if (phaseOf(engine) === 'waiting') {
                waited++;
                releaseChain(engine, hero);
                step(engine, SLACK);
            }
            expect(phaseOf(engine)).toBe('warning');
            expectWayOut(engine, hero);
            releaseChain(engine, hero);
        }
        expect(waited).toBeGreaterThan(0);
        expect(waited).toBeLessThan(cols.length);
    });
});

describe('shelter strike: waiting', () => {
    it('waits for as long as everybody is in a quiet area, and begins when one of them leaves', () => {
        const { engine, hero } = setup({}, { heroAt: IN_QUIET });
        const other = addHero(engine, { col: 30, row: 8 }, 'p2');
        ring(engine);
        step(engine, MAX_WAIT * 2);
        expect(phaseOf(engine)).toBe('waiting');
        expect(litLamps(engine)).toEqual(ALL_LAMPS);
        expect(read(engine, RUNNING)).toBe(0);

        put(other, BY_3);
        step(engine, SLACK);
        expect(phaseOf(engine)).toBe('warning');
        expect(hero.isAlive()).toBe(true);
    });

    it('waits while a hero is being chained, and then looks at where the chain lets them go', () => {
        const { engine, hero } = setup({ waitsForCasts: [WARDEN_SHACKLE_ID] }, { heroAt: BY_0 });
        // The stake comes up between the two, on the way to n0.
        const gaoler = placeTargetDummy(engine, cellCentre({ col: 3, row: 2 }), 'gaoler');
        grantAbilityUses(gaoler, WARDEN_SHACKLE_ID, 1);
        executeUnitAbility(gaoler, getAbility(WARDEN_SHACKLE_ID)!, [{ type: 'unit', unitId: hero.id }], engine);
        const isCasting = (): boolean => gaoler.activeAbilities.some((a) => a.abilityId === WARDEN_SHACKLE_ID);
        ring(engine);
        expect(isCasting()).toBe(true);
        expect(phaseOf(engine)).toBe('waiting');
        step(engine, 2, () => {
            if (isCasting()) expect(phaseOf(engine)).toBe('waiting');
        });
        expect(isCasting()).toBe(false);
        expect(chainOn(hero)).not.toBeNull();
        expect(phaseOf(engine)).toBe('warning');
        expect(safeIn(engine)).toContain('n0');
    });

    it('waits for a chain no longer than it may, and does not wait for one in a quiet area', () => {
        const { engine, hero } = setup({}, { heroAt: BETWEEN });
        const stake = placeTargetDummy(engine, cellCentre(BETWEEN), 'stake');
        chain(engine, hero, stake, { col: BETWEEN.col + 1, row: BETWEEN.row }, 1.5 * CELL_SIZE);
        ring(engine);
        step(engine, MAX_WAIT - 2 * SLACK);
        expect(phaseOf(engine)).toBe('waiting');
        step(engine, 2 * SLACK);
        expect(phaseOf(engine)).toBe('warning');
        finish(engine);

        releaseChain(engine, hero);
        put(hero, IN_QUIET);
        chain(engine, hero, stake, { col: IN_QUIET.col, row: IN_QUIET.row + 1 }, 1.5 * CELL_SIZE);
        addHero(engine, BY_0, 'p2');
        ring(engine);
        expect(phaseOf(engine)).toBe('warning');
    });

    it('waits while enemies stand in every doorway that a hero could get to, no longer than it may', () => {
        const { engine } = setup({}, { heroAt: BY_0 });
        const [, southern] = [IN_N0_DOORWAY, IN_S0_DOORWAY].map((at, i) => placeTargetDummy(engine, cellCentre(at), `in the way ${i}`));
        ring(engine);
        step(engine, 1);
        expect(phaseOf(engine)).toBe('waiting');
        put(southern!, BETWEEN);
        step(engine, SLACK);
        expect(phaseOf(engine)).toBe('warning');
        expect(safeIn(engine)).toContain('s0');
        finish(engine);

        put(southern!, IN_S0_DOORWAY);
        ring(engine);
        step(engine, MAX_WAIT - 2 * SLACK);
        expect(phaseOf(engine)).toBe('waiting');
        step(engine, 2 * SLACK);
        // Then one of them will have to do.
        expect(phaseOf(engine)).toBe('warning');
        expect(safeIn(engine)).toContain('n0');
    });

    it('drops a cue that comes while one is under way', () => {
        const { engine } = setup();
        ring(engine);
        ring(engine);
        step(engine, WARN);
        expect(phaseOf(engine)).toBe('locked');
        ring(engine);
        step(engine, LOCK + 1);
        expect(stateOf(engine)).toMatchObject({ phase: 'idle', begun: 1 });
        expect(read(engine, LANDED)).toBe(1);

        ring(engine);
        expect(stateOf(engine)).toMatchObject({ phase: 'warning', begun: 2 });
    });
});

describe('shelter strike: lamps and gates', () => {
    const SAFE_LAMPS = ['not_ours', 'tile_n0', 'tile_s0'];
    const OTHERS = ALL_SHELTERS.filter((id) => id !== 'n0' && id !== 's0');

    it('puts the lamps out for the warning, shuts the safe shelters after the strike, and gives everything back', () => {
        const { engine } = setup({ firstSafe: [['n0', 's0']] });
        extinguishTile(engine.specialTiles.find((t) => t.id === 'corridor_2')!, false);
        ring(engine);
        expect(litLamps(engine)).toEqual(SAFE_LAMPS);
        expect(openShelters(engine)).toEqual(ALL_SHELTERS);
        expect(read(engine, RUNNING)).toBe(1);
        expect(read(engine, LANDED)).toBe(0);

        step(engine, WARN);
        expect(phaseOf(engine)).toBe('locked');
        expect(litLamps(engine)).toEqual(SAFE_LAMPS);
        expect(openShelters(engine)).toEqual(OTHERS);
        expect(read(engine, RUNNING)).toBe(1);
        expect(read(engine, LANDED)).toBe(1);

        step(engine, LOCK + GATE_SEC + SLACK);
        expect(phaseOf(engine)).toBe('idle');
        // The one that was out before stays out.
        expect(litLamps(engine)).toEqual(ALL_LAMPS.filter((id) => id !== 'corridor_2'));
        expect(openShelters(engine)).toEqual(ALL_SHELTERS);
        expect(read(engine, RUNNING)).toBe(0);
    });

    it('does not shut anybody in a doorway in', () => {
        const { engine, hero } = setup({ firstSafe: [['n0', 's0']] });
        ring(engine);
        put(hero, IN_N0_DOORWAY);
        step(engine, WARN);
        expect(hitUnits(engine)).toEqual([hero.id]);
        expect(openShelters(engine)).toEqual([...OTHERS, 'n0'].sort((a, b) => ALL_SHELTERS.indexOf(a) - ALL_SHELTERS.indexOf(b)));
    });

    it.each(['idle', 'waiting', 'warning', 'locked'] as const)('leaves nothing behind when it is stopped while %s', (phase) => {
        const { engine, hero } = setup({}, { heroAt: phase === 'waiting' ? IN_QUIET : BY_0 });
        if (phase !== 'idle') ring(engine);
        if (phase === 'locked') step(engine, WARN);
        expect(phaseOf(engine)).toBe(phase);
        const before = hitUnits(engine).length;

        setBattleVariable(engine, STOP, 1);
        step(engine, GATE_SEC + SLACK);
        expect(phaseOf(engine)).toBe('over');
        expect(engine.directorManager.get(ID)!.finished).toBe(true);
        expect(litLamps(engine)).toEqual(ALL_LAMPS);
        expect(openShelters(engine)).toEqual(ALL_SHELTERS);
        expect(read(engine, RUNNING)).toBe(0);

        put(hero, BY_0);
        ring(engine);
        step(engine, WARN + 1);
        expect(phaseOf(engine)).toBe('over');
        expect(hitUnits(engine)).toHaveLength(before);
    });
});

describe('shelter strike: clocks', () => {
    it.each([
        ['turn based', false, 1],
        ['real time', true, REAL_TIME_WARNING_FACTOR],
    ] as const)('warns long enough in %s', (_mode, realTime, factor) => {
        const { engine } = setup({}, { battleRules: { realTime } });
        setBattleVariable(engine, CUE, 1);
        engine.directorManager.tick(1 / TICKS_PER_SEC);
        const { phase, since, until } = stateOf(engine);
        expect(phase).toBe('warning');
        expect(until - since).toBeCloseTo(WARN * factor);
    });

    it('stands still while world time does', () => {
        const { engine } = setup();
        setBattleVariable(engine, CUE, 1);
        for (let i = 0; i < 10; i++) engine.directorManager.tick(0);
        expect(phaseOf(engine)).toBe('idle');
        step(engine, SLACK);
        expect(phaseOf(engine)).toBe('warning');
    });
});

describe('shelter strike: checkpoint', () => {
    function restore(from: GameEngine): GameEngine {
        const terrain = new TerrainManager(new TerrainGrid(COLS, ROWS, CELL_SIZE, TerrainType.Grass));
        const json = JSON.parse(JSON.stringify(from.toJSON()));
        const restored = watch(GameEngine.fromJSON(json, TINY_BATTLE_PLAYER_ID, terrain, { inferMissingOrderPause: false }));
        expect(restored.directorManager.toJSON()).toEqual(from.directorManager.toJSON());
        return restored;
    }

    it.each([
        ['idle', 0],
        ['waiting', 0.5],
        ['warning', 1 + WARN / 2],
        ['locked', 1 + WARN + LOCK / 2],
        ['idle', 1 + WARN + LOCK + 1],
        ['over', 1 + WARN + LOCK + 2],
    ] as const)('plays on the same from %s (%s s in)', (phase, at) => {
        const { engine, hero } = setup({}, { heroAt: IN_QUIET });
        step(engine, SLACK);
        // In the quiet area for a second, then in the corridor.
        if (at > 0) setBattleVariable(engine, CUE, 1);
        step(engine, Math.min(at, 1));
        if (at > 1) {
            put(hero, BETWEEN);
            step(engine, at - 1);
        }
        if (phase === 'over') {
            setBattleVariable(engine, STOP, 1);
            step(engine, SLACK);
        }
        expect(phaseOf(engine)).toBe(phase);

        const restored = restore(engine);
        const hitsBefore = hitUnits(engine).length;
        for (const each of [engine, restored]) {
            const same = each.getUnit(hero.id)!;
            step(each, SLACK);
            put(same, BETWEEN);
            // Through whatever is left of this one, and a whole one after it.
            finish(each);
            ring(each);
            finish(each);
        }
        expect(restored.directorManager.toJSON()).toEqual(engine.directorManager.toJSON());
        expect(litLamps(restored)).toEqual(litLamps(engine));
        expect(restored.battleVariables).toEqual(engine.battleVariables);
        expect(hitUnits(restored)).toEqual(hitUnits(engine).slice(hitsBefore));
    });
});
