/**
 * The king's blows on a real engine, with a target dummy standing in for him: what is marked is what is hit, a hero can
 * walk out of everything in time, the floor behind them goes dark, and the waves of his shadow hit, throw and leave room
 * as they should. Plus the ghosts' bite.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { getAbility, registerAbilityForTest } from '../../abilities/AbilityRegistry';
import type { IAbilityPreviewGraphics } from '../../abilities/Ability';
import { AbilityPhase } from '../../abilities/abilityTimings';
import { grantAbilityUses } from '../../abilities/abilityUses';
import { defineAbility } from '../../abilities/defineAbility';
import { strikeShapeCentre, strikeShapesTouch, type Point, type StrikeShape } from '../../abilities/strikeShapes';
import { tileCentre, worldToTile } from '../../abilities/tileAreaHelpers';
import { tilesToCells } from '../../abilities/tilePatterns';
import { getBattleVariable } from '../../game/battleVariables';
import type { GameEngine } from '../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../game/GameObject';
import type { Unit } from '../../game/units/Unit';
import { executeUnitAbility } from '../../game/units/unitAbilityLifecycle';
import type { AIContext } from '../../game/units/unitAI/types';
import { CROWD_SPACING_PLAYER_RADIUS_PADDING } from '../../game/crowdSpacing/crowdSpacingConstants';
import { getDefaultSpeed, PLAYER_CHARACTER_ID, resolvePlayerUnitRadius } from '../../game/units/unit_defs/unitDef';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { TerrainType } from '../../terrain/TerrainType';
import type { GridCell } from '../../terrain/playerMovePath';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../testing/runner/SimulationRunner';
import { GATHER_LIGHT_TILE_DARKNESS } from '../08_light_core/0804_GatherLight/0804Constants';
import {
    DARK_BURST,
    DARK_BURST_ID,
    GHOST_BITE,
    GHOST_BITE_ID,
    KING_ALTAR_AWAKE_VARIABLE,
    KING_BARRAGE,
    KING_BARRAGE_ID,
    KING_BIG_DAMAGE,
    KING_BODY_SHARE,
    KING_BURSTING_DARK_ID,
    KING_CHANDELIER_HITS_VARIABLE,
    KING_DEVOUR,
    KING_DEVOUR_ALTAR_ID,
    KING_DEVOUR_BOARD_ID,
    KING_DEVOUR_HALL_ID,
    KING_DEVOUR_NAVE_ID,
    KING_DEVOUR_THRONE_ID,
    KING_FALLING_DARK,
    KING_FALLING_DARK_ID,
    KING_GHOST_RADIUS,
    KING_LATE_FALLING_DARK_ID,
    KING_SWEEP,
    KING_SWEEP_ID,
    KING_WAVE,
    KING_WAVE_ID,
    KING_WAVES_AT_ONCE_ID,
    KING_WAVES_IN_TURN_ID,
} from './kingConstants';
import { KING_STRIKE_ABILITIES } from './kingStrikeAbilities';

const GRID = 24;
const TICKS_PER_SEC = 60;
/** As `spawnTinyPlayerUnit` makes them. */
const HERO_RADIUS = resolvePlayerUnitRadius('warrior');
/** So that nobody falls of the dark, or of a second blow, before a test has seen what it is after. */
const SPARE_HEALTH = 1000;
/** The speed heroes start with. */
const HERO_SPEED = getDefaultSpeed(PLAYER_CHARACTER_ID);
/** How long a player takes to see a mark and set off. */
const REACT_SEC = 0.2;
/** Enough to be past the tick a window opens or closes on, and too short for a shot of a burst to get anywhere. */
const A_MOMENT = 0.05;

const BOSS_AT = tileCentre({ col: 8, row: 12 });
/** Four tiles east of him: a usual distance, and in the middle of most of what he does. */
const HERO_AT = tileCentre({ col: 12, row: 12 });

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

// --- The scene ------------------------------------------------------------------------

function scene(heroAt: Point = HERO_AT): { engine: GameEngine; boss: Unit; hero: Unit } {
    resetGameObjectIdCounter(1);
    const engine = buildTinyBattleEngine({ gridW: GRID, gridH: GRID, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    const boss = placeTargetDummy(engine, BOSS_AT, 'boss');
    return { engine, boss, hero: addHero(engine, heroAt) };
}

function addHero(engine: GameEngine, at: Point, playerId = TINY_BATTLE_PLAYER_ID): Unit {
    const hero = spawnTinyPlayerUnit(engine, { playerId, x: at.x, y: at.y, abilities: [] });
    hero.maxHp += SPARE_HEALTH;
    hero.hp += SPARE_HEALTH;
    return hero;
}

function step(engine: GameEngine, seconds: number, eachTick?: () => void): void {
    for (let i = 0; i < Math.round(seconds * TICKS_PER_SEC); i++) {
        resolveParallelOrderPause(engine);
        eachTick?.();
        engine.stepSimulationFixedTicks(1);
    }
}

function cast(engine: GameEngine, boss: Unit, abilityId: string, target: Unit): void {
    grantAbilityUses(boss, abilityId, 1);
    executeUnitAbility(boss, getAbility(abilityId)!, [{ type: 'unit', unitId: target.id }], engine);
}

/** How long the whole cast takes. */
const castSeconds = (abilityId: string): number =>
    Math.max(...getAbility(abilityId)!.abilityTimings.map((t) => ('end' in t ? t.end : 0)));

function moveTo(unit: Unit, at: Point): void {
    unit.x = at.x;
    unit.y = at.y;
}

const apart = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const lost = (hero: Unit): number => hero.maxHp - hero.hp;

/** What the running cast has marked. */
function marked(boss: Unit): StrikeShape[] {
    return boss.activeAbilities.flatMap((active) =>
        Object.values(active.castBehaviourPayloads ?? {}).flatMap(
            (payload) => (payload as { shapes?: StrikeShape[] } | undefined)?.shapes ?? [],
        ),
    );
}

const markedCells = (boss: Unit): GridCell[] => marked(boss).flatMap(tilesToCells);
const keys = (cells: readonly GridCell[]): string[] => cells.map((c) => `${c.col},${c.row}`).sort();

const isHitAt = (marks: readonly StrikeShape[], { x, y }: Point): boolean =>
    strikeShapesTouch(marks, { x, y, radius: HERO_RADIUS }, KING_BODY_SHARE);

/** The lines the running cast draws right now. */
function drawnLines(engine: GameEngine, boss: Unit): { from: Point; to: Point }[] {
    const lines: { from: Point; to: Point }[] = [];
    let pen: Point = { x: 0, y: 0 };
    const nothing = (): void => {};
    const gr: IAbilityPreviewGraphics = {
        clear: nothing,
        circle: nothing,
        fill: nothing,
        stroke: nothing,
        moveTo: (x, y) => { pen = { x, y }; },
        lineTo: (x, y) => { lines.push({ from: pen, to: (pen = { x, y }) }); },
    };
    for (const active of boss.activeAbilities) {
        getAbility(active.abilityId)!.renderActivePreview!(gr, boss, active, engine.gameTime, engine);
    }
    return lines;
}

/** The nearest spot the marks leave alone. */
function wayOut(marks: readonly StrikeShape[], from: Point): Point {
    if (!isHitAt(marks, from)) return from;
    for (let px = 1; px < 400; px++) {
        for (let i = 0; i < 48; i++) {
            const angle = (i / 48) * Math.PI * 2;
            const spot = { x: from.x + Math.cos(angle) * px, y: from.y + Math.sin(angle) * px };
            if (!isHitAt(marks, spot)) return spot;
        }
    }
    throw new Error('no way out');
}

/** Moves the unit one tick of a hero's walk towards `to`. */
function walkTowards(unit: Unit, to: Point): void {
    const far = apart(unit, to);
    const go = Math.min(far, HERO_SPEED / TICKS_PER_SEC);
    if (far > 0) moveTo(unit, { x: unit.x + ((to.x - unit.x) / far) * go, y: unit.y + ((to.y - unit.y) / far) * go });
}

/** A shield all round for as long as anything here lasts. */
function holdShield(engine: GameEngine, hero: Unit): void {
    const ability = defineAbility({
        id: 'test_king_shield',
        name: 'shield',
        image: '',
        resourceCost: null,
        rechargeTurns: 0,
        prefireTime: 0,
        targets: [],
        abilityTimings: [{ id: 'hold', start: 0, end: 10, abilityPhase: AbilityPhase.Active }],
        getRange: () => null,
        getTooltipText: () => ['shield'],
        getBlockingArc: () => ({ arcStartAngle: -Math.PI, arcEndAngle: Math.PI }),
    });
    registerAbilityForTest(ability);
    executeUnitAbility(hero, ability, [], engine);
}

// --- The tests ------------------------------------------------------------------------

const DEVOURS = [KING_DEVOUR_THRONE_ID, KING_DEVOUR_BOARD_ID, KING_DEVOUR_HALL_ID, KING_DEVOUR_NAVE_ID, KING_DEVOUR_ALTAR_ID];
const FALLING = [KING_FALLING_DARK_ID, KING_BURSTING_DARK_ID, KING_LATE_FALLING_DARK_ID];
const damageOf = (id: string): number => (id === KING_SWEEP_ID ? KING_SWEEP.damage : KING_BIG_DAMAGE);
/** How long he marks the floor, and how long it takes him to get there first. */
const WINDUPS: [string, number, number][] = [
    [KING_SWEEP_ID, KING_SWEEP.windupSec, KING_SWEEP.dashSec + 2 / TICKS_PER_SEC],
    ...DEVOURS.map((id): [string, number, number] => [id, KING_DEVOUR.windupSec, 0]),
    ...FALLING.map((id): [string, number, number] => [id, KING_FALLING_DARK.windupSec, 0]),
];

describe('his big attacks', () => {
    it.each(WINDUPS)('%s hits inside its marks and not beside them', (id, windupSec, marksAt) => {
        for (const inside of [true, false]) {
            const { engine, boss, hero } = scene();
            cast(engine, boss, id, hero);
            step(engine, marksAt);
            step(engine, REACT_SEC);
            const marks = marked(boss);
            expect(marks.length).toBeGreaterThan(0);
            // The marked spot nearest the hero: a tile of a pattern, or right where they stand.
            const [tile] = markedCells(boss).map(tileCentre).sort((a, b) => apart(a, HERO_AT) - apart(b, HERO_AT));
            const [circle] = marks.filter((m) => m.kind === 'circle');
            const hit = tile ?? (circle && !isHitAt(marks, HERO_AT) ? strikeShapeCentre(circle) : HERO_AT);
            expect(isHitAt(marks, hit)).toBe(true);
            moveTo(hero, inside ? hit : wayOut(marks, hit));
            step(engine, windupSec - REACT_SEC - A_MOMENT);
            expect(lost(hero)).toBe(0);
            step(engine, A_MOMENT * 2);
            expect(lost(hero)).toBe(inside ? damageOf(id) : 0);
        }
    });

    it.each(WINDUPS)('%s leaves a walking hero the time to get out, each of its patterns', (id, windupSec, marksAt) => {
        const { engine, boss, hero } = scene();
        for (let i = 0; i < 2; i++) {
            moveTo(hero, HERO_AT);
            cast(engine, boss, id, hero);
            step(engine, marksAt + REACT_SEC);
            const out = wayOut(marked(boss), hero);
            step(engine, windupSec - REACT_SEC + A_MOMENT, () => walkTowards(hero, out));
            expect(lost(hero)).toBe(0);
            // The shots of a burst are not what this is about.
            for (const shot of engine.projectiles) shot.active = false;
            step(engine, castSeconds(id) - marksAt - windupSec + A_MOMENT);
        }
    });

    it('are all to be seen on dark floor', () => {
        expect(KING_STRIKE_ABILITIES.filter((a) => !a.warningSeenInDark)).toEqual([]);
    });
});

describe('the sweep', () => {
    /** From the cast until the floor is marked. */
    const MARKED_AT = KING_SWEEP.dashSec + A_MOMENT;
    const FAR = tileCentre({ col: 20, row: 4 });

    it('comes to a hero however far off, has them in the middle of it, and goes back to where he was', () => {
        const { engine, boss, hero } = scene(FAR);
        cast(engine, boss, KING_SWEEP_ID, hero);
        step(engine, MARKED_AT);
        const [sector] = marked(boss);
        if (sector?.kind !== 'sector') throw new Error('no sweep');
        expect(apart(sector, boss)).toBeLessThan(0.01);
        expect(Math.atan2(hero.y - sector.y, hero.x - sector.x)).toBeCloseTo((sector.from + sector.to) / 2);
        expect(Math.abs(apart(sector, hero) - sector.r1 / 2)).toBeLessThan(HERO_RADIUS);
        step(engine, castSeconds(KING_SWEEP_ID) - MARKED_AT + A_MOMENT);
        expect(lost(hero)).toBe(KING_SWEEP.damage);
        expect(boss.activeAbilities).toEqual([]);
        expect(apart(boss, BOSS_AT)).toBeLessThan(0.01);
    });

    it('has a hero who keeps walking in the middle of it as he marks it', () => {
        const { engine, boss, hero } = scene(FAR);
        const to = tileCentre({ col: 20, row: 20 });
        cast(engine, boss, KING_SWEEP_ID, hero);
        step(engine, MARKED_AT, () => walkTowards(hero, to));
        expect(isHitAt(marked(boss), hero)).toBe(true);
    });

    it('is never struck from inside a wall', () => {
        const { engine, boss, hero } = scene(FAR);
        // Rock all along the side he comes from.
        for (let row = 0; row < GRID; row++) engine.terrainManager!.grid.set(18, row, TerrainType.Rock);
        cast(engine, boss, KING_SWEEP_ID, hero);
        step(engine, MARKED_AT);
        expect(worldToTile(boss.x, boss.y).col).toBeGreaterThan(18);
        expect(isHitAt(marked(boss), hero)).toBe(true);
        step(engine, castSeconds(KING_SWEEP_ID) - MARKED_AT + A_MOMENT);
        expect(apart(boss, BOSS_AT)).toBeLessThan(0.01);
    });
});

describe('devoured light', () => {
    it('leaves its tiles pitch dark for a while, and thinly dark after that, however often he takes them', () => {
        const { engine, boss, hero } = scene();
        engine.setMissionLightConfig(true, 5);
        let cells: GridCell[] = [];
        for (let i = 0; i < 2; i++) {
            cast(engine, boss, KING_DEVOUR_HALL_ID, hero);
            step(engine, REACT_SEC);
            cells = markedCells(boss);
            step(engine, KING_DEVOUR.windupSec - REACT_SEC + A_MOMENT);
            expect(cells.every((c) => engine.isPitchDark(c.col, c.row))).toBe(true);
            step(engine, KING_DEVOUR.darkSec - 2 * A_MOMENT - 0.1);
            expect(cells.every((c) => engine.getLightAt(c.col, c.row) === 0)).toBe(true);
            step(engine, 0.3);
            expect(cells.some((c) => engine.isPitchDark(c.col, c.row))).toBe(false);
            expect(cells.every((c) => engine.getTileDarkness(c.col, c.row) === GATHER_LIGHT_TILE_DARKNESS)).toBe(true);
        }
        const spared = wayOut([{ kind: 'tiles', runs: cells.map((c) => ({ ...c, len: 1 })) }], HERO_AT);
        const { col, row } = worldToTile(spared.x, spared.y);
        expect(engine.getTileDarkness(col, row)).toBe(0);
    });

    it('takes floor only', () => {
        const { engine, boss, hero } = scene();
        cast(engine, boss, KING_DEVOUR_HALL_ID, hero);
        step(engine, REACT_SEC);
        const [wall, ...rest] = markedCells(boss);
        step(engine, castSeconds(KING_DEVOUR_HALL_ID));

        engine.terrainManager!.grid.set(wall!.col, wall!.row, TerrainType.Rock);
        cast(engine, boss, KING_DEVOUR_HALL_ID, hero);
        step(engine, REACT_SEC);
        expect(keys(markedCells(boss))).toEqual(keys(rest));
    });

    it('goes through its patterns in turn, and changes the colour of the squares each time', () => {
        const marksOf = (id: string): string[][] => {
            const { engine, boss, hero } = scene();
            return [0, 1, 2].map(() => {
                cast(engine, boss, id, hero);
                step(engine, REACT_SEC);
                const cells = keys(markedCells(boss));
                step(engine, castSeconds(id));
                return cells;
            });
        };
        const [rays, crown, raysAgain] = marksOf(KING_DEVOUR_THRONE_ID);
        expect(crown).not.toEqual(rays);
        expect(raysAgain).toEqual(rays);

        const [first, second, third] = marksOf(KING_DEVOUR_BOARD_ID);
        expect(second!.filter((cell) => first!.includes(cell))).toEqual([]);
        expect(third).toEqual(first);
    });
});

describe('falling dark', () => {
    it('comes down on every hero, and on where somebody is walking to', () => {
        const { engine, boss, hero } = scene();
        const walker = addHero(engine, tileCentre({ col: 12, row: 6 }), 'tiny_p2');
        cast(engine, boss, KING_FALLING_DARK_ID, hero);
        step(engine, REACT_SEC);
        expect(marked(boss)).toHaveLength(2);
        step(engine, castSeconds(KING_FALLING_DARK_ID));

        walker.setMovement([13, 14, 15, 16].map((col) => ({ col, row: 6 })), undefined, engine.gameTick);
        const from = { x: walker.x, y: walker.y };
        cast(engine, boss, KING_FALLING_DARK_ID, hero);
        step(engine, 1 / TICKS_PER_SEC);
        const spots = marked(boss).map((s) => (s.kind === 'circle' ? { x: s.x, y: s.y } : { x: 0, y: 0 }));
        expect(spots).toHaveLength(3);
        for (const at of [hero, from]) expect(Math.min(...spots.map((s) => apart(s, at)))).toBeLessThan(5);
        const ahead = Math.max(...spots.map((s) => s.x));
        expect(ahead - from.x).toBeGreaterThan(KING_FALLING_DARK.radius / 2);
        expect(ahead - from.x).toBeLessThanOrEqual(HERO_SPEED * KING_FALLING_DARK.leadSec + 5);
    });

    it.each([
        [KING_FALLING_DARK_ID, 0],
        [KING_BURSTING_DARK_ID, KING_FALLING_DARK.burst],
        [KING_LATE_FALLING_DARK_ID, KING_FALLING_DARK.late.burst],
    ])('%s leaves dark floor where it lands and bursts into %i shots', (id, shots) => {
        const { engine, boss, hero } = scene();
        cast(engine, boss, id, hero);
        step(engine, REACT_SEC);
        moveTo(hero, { x: BOSS_AT.x - 200, y: HERO_AT.y });
        const spots = marked(boss).map(strikeShapeCentre);
        step(engine, KING_FALLING_DARK.windupSec - REACT_SEC + A_MOMENT);
        for (const spot of spots) {
            const { col, row } = worldToTile(spot.x, spot.y);
            expect(engine.isPitchDark(col, row)).toBe(true);
            expect(engine.getTileDarkness(col, row)).toBe(GATHER_LIGHT_TILE_DARKNESS);
        }
        expect(engine.isPitchDark(8, 12)).toBe(false);
        const burst = engine.projectiles.filter((p) => p.active && p.sourceAbilityId === DARK_BURST_ID);
        expect(burst).toHaveLength(shots * spots.length);
    });

    describe.each([KING_BURSTING_DARK_ID, KING_LATE_FALLING_DARK_ID])('%s', (id) => {
        const { nearPx, farPx, apartPx } = KING_FALLING_DARK.beyond;

        it('comes down behind every hero, twice behind its target, and well apart', () => {
            const { engine, boss, hero } = scene();
            const other = addHero(engine, tileCentre({ col: 8, row: 6 }), 'tiny_p2');
            for (let i = 0; i < 12; i++) {
                cast(engine, boss, id, hero);
                step(engine, 1 / TICKS_PER_SEC);
                const spots = marked(boss).map(strikeShapeCentre);
                const [one, two, third] = spots;
                expect(spots).toHaveLength(3);
                for (const [spot, of] of [[one!, hero], [two!, hero], [third!, other]] as const) {
                    expect(apart(spot, of)).toBeGreaterThanOrEqual(nearPx - 1);
                    expect(apart(spot, of)).toBeLessThanOrEqual(farPx + 1);
                    expect(apart(spot, boss)).toBeGreaterThan(apart(of, boss));
                }
                expect(apart(one!, two!)).toBeGreaterThanOrEqual(apartPx - 1);
                expect(isHitAt(marked(boss), hero)).toBe(false);
                step(engine, castSeconds(id) + A_MOMENT);
            }
        });

        it('shows where its shots will fly as its marks appear, and a hero who walks does not change it', () => {
            const { engine, boss, hero } = scene();
            cast(engine, boss, id, hero);
            const aside = tileCentre({ col: 12, row: 18 });
            step(engine, 1 / TICKS_PER_SEC);
            const marks = marked(boss);
            const isOutside = ({ from }: { from: Point }): boolean =>
                marks.every((m) => m.kind === 'circle' && apart(from, m) > m.r + 1);
            const lines = drawnLines(engine, boss).filter(isOutside);
            step(engine, KING_FALLING_DARK.windupSec + A_MOMENT, () => walkTowards(hero, aside));
            const shots = engine.projectiles.filter((p) => p.active && p.sourceAbilityId === DARK_BURST_ID);
            expect(shots.length).toBeGreaterThan(0);
            expect(lines).toHaveLength(shots.length);
            const wayOf = (x: number, y: number): number => (Math.atan2(y, x) * 180) / Math.PI;
            for (const { velocityX, velocityY, x, y } of shots) {
                const fits = lines.some(({ from, to }) => {
                    const turn = Math.abs(wayOf(to.x - from.x, to.y - from.y) - wayOf(velocityX, velocityY)) % 360;
                    return Math.min(turn, 360 - turn) < 1 && apart(from, { x, y }) < 100;
                });
                expect(fits).toBe(true);
            }
        });

        it('hits a hero who stands still with its shots only', () => {
            const { engine, boss, hero } = scene();
            cast(engine, boss, id, hero);
            step(engine, castSeconds(id));
            expect(lost(hero)).toBe(0);
            step(engine, farPx / DARK_BURST.speed);
            expect(lost(hero)).toBe(2 * DARK_BURST.damage);
        });
    });
});

describe('the barrage', () => {
    /** Marks that have not landed yet. */
    const coming = (boss: Unit): StrikeShape[] =>
        boss.activeAbilities.flatMap((active) =>
            Object.values(active.castBehaviourPayloads ?? {}).flatMap((payload) => {
                const { shapes = [], done } = (payload ?? {}) as { shapes?: StrikeShape[]; done?: boolean };
                return done ? [] : shapes;
            }),
        );

    it('comes down all round what it is after, and breaks it with the last one only', () => {
        const { engine, boss, hero } = scene();
        cast(engine, boss, KING_BARRAGE_ID, hero);
        const spots = new Map<string, Point>();
        step(engine, castSeconds(KING_BARRAGE_ID) - KING_BARRAGE.recoverSec - 0.1, () => {
            for (const mark of coming(boss)) {
                const at = strikeShapeCentre(mark);
                spots.set(`${Math.round(at.x)},${Math.round(at.y)}`, at);
            }
            expect(getBattleVariable(engine, KING_ALTAR_AWAKE_VARIABLE)).toBe(0);
        });
        step(engine, 0.2);
        expect(getBattleVariable(engine, KING_ALTAR_AWAKE_VARIABLE)).toBe(1);
        expect(getBattleVariable(engine, KING_CHANDELIER_HITS_VARIABLE)).toBe(KING_BARRAGE.lumps + 1);
        expect(spots.size).toBe(KING_BARRAGE.lumps + 1);
        const around = [...spots.values()].filter((at) => apart(at, hero) > 1);
        expect(around).toHaveLength(KING_BARRAGE.lumps);
        for (const side of [(p: Point) => p.x - hero.x, (p: Point) => hero.x - p.x, (p: Point) => p.y - hero.y, (p: Point) => hero.y - p.y]) {
            expect(Math.max(...around.map(side))).toBeGreaterThan(KING_BARRAGE.radius);
        }
        expect(engine.projectiles.filter((p) => p.active)).toHaveLength(0);
    });

    it('costs a hero who starts right beside it and keeps walking out of the marks one lump at most', () => {
        for (const [dx, dy] of [[40, 0], [0, 40], [60, 60], [0, -90]] as const) {
            const { engine, boss, hero } = scene();
            const walker = addHero(engine, { x: hero.x + dx, y: hero.y + dy }, 'tiny_p2');
            cast(engine, boss, KING_BARRAGE_ID, hero);
            step(engine, castSeconds(KING_BARRAGE_ID), () => walkTowards(walker, wayOut(coming(boss), walker)));
            expect(getBattleVariable(engine, KING_ALTAR_AWAKE_VARIABLE)).toBe(1);
            expect(lost(walker), `from ${dx},${dy}`).toBeLessThanOrEqual(KING_BARRAGE.damage);
            expect(lost(hero)).toBeGreaterThanOrEqual(KING_BARRAGE.last.damage);
        }
    });
});

describe('the waves of his shadow', () => {
    /** Out of the lane from him over `through`, by the whole body. */
    const clearOfLane = (hero: Point, through: Point): boolean => {
        const angle = Math.atan2(through.y - BOSS_AT.y, through.x - BOSS_AT.x);
        const across = Math.abs((hero.y - BOSS_AT.y) * Math.cos(angle) - (hero.x - BOSS_AT.x) * Math.sin(angle));
        return across > KING_WAVE.widthPx / 2 + HERO_RADIUS;
    };

    it.each(['unprotected', 'shielded'])('throw an %s hero out of the lane, unless a shield holds them off', (how) => {
        const { engine, boss, hero } = scene();
        const shielded = how === 'shielded';
        if (shielded) holdShield(engine, hero);
        cast(engine, boss, KING_WAVE_ID, hero);
        step(engine, KING_WAVE.windupSec);
        expect(lost(hero)).toBe(0);
        step(engine, castSeconds(KING_WAVE_ID) - KING_WAVE.windupSec);
        expect(lost(hero)).toBe(shielded ? 0 : KING_WAVE.damage.first);
        expect(clearOfLane(hero, HERO_AT)).toBe(!shielded);
    });

    it('reach the edge of the map, and lie there while he is free to do something else', () => {
        const { engine, boss, hero } = scene();
        cast(engine, boss, KING_WAVE_ID, hero);
        step(engine, castSeconds(KING_WAVE_ID) + A_MOMENT);
        expect(boss.activeAbilities).toEqual([]);
        const [lane] = engine.state.laneSurges.list()[0]!.lanes;
        const { worldWidth, worldHeight } = engine.terrainManager!.grid;
        expect(Math.min(lane!.x1, lane!.y1, worldWidth - lane!.x1, worldHeight - lane!.y1)).toBeCloseTo(0, 5);

        // Back into it, seconds later: hit and thrown out again.
        step(engine, KING_WAVE.lingerSec - 1);
        const before = lost(hero);
        moveTo(hero, HERO_AT);
        step(engine, 0.5);
        expect(lost(hero)).toBeGreaterThan(before);
        expect(clearOfLane(hero, HERO_AT)).toBe(true);
    });

    it('break a stone pillar in their way by the time they are gone', () => {
        const { engine, boss, hero } = scene();
        const terrain = engine.terrainManager!;
        const { col, row } = worldToTile((BOSS_AT.x + HERO_AT.x) / 2, (BOSS_AT.y + HERO_AT.y) / 2);
        terrain.grid.set(col, row, TerrainType.Rock);
        cast(engine, boss, KING_WAVE_ID, hero);
        step(engine, castSeconds(KING_WAVE_ID) + KING_WAVE.lingerSec / 2);
        expect(terrain.getRockHealth(col, row)).toBeGreaterThan(0);
        step(engine, KING_WAVE.lingerSec / 2 + KING_WAVE.flowSec);
        expect(terrain.getRockHealth(col, row)).toBe(0);
    });

    it('are not for a hero in a passage too narrow to step out of them', () => {
        const { engine, boss } = scene();
        const terrain = engine.terrainManager!;
        const canUse = (): boolean =>
            getAbility(KING_WAVE_ID)!.aiSettings!.canUse!(boss, { getUnits: () => engine.units, terrainManager: terrain } as unknown as AIContext);
        expect(canUse()).toBe(true);
        // Two tiles wide, as on the way to the board.
        const { col, row } = worldToTile(HERO_AT.x, HERO_AT.y);
        for (const wall of [row - 1, row + 2]) for (let i = -2; i <= 2; i++) terrain.grid.set(col + i, wall, TerrainType.Rock);
        expect(canUse()).toBe(false);
    });

    it('leave room between two of three at once, in reach of a hero who walks', () => {
        const { engine, boss, hero } = scene();
        // The nearest spot with room for the whole body on both sides: hardly farther from him than the hero is now.
        const far = (KING_WAVE.widthPx / 2 + HERO_RADIUS + 2) / Math.sin(KING_WAVE.fanRad / 2);
        expect(far - apart(BOSS_AT, HERO_AT)).toBeLessThan(CELL_SIZE / 2);
        const between = {
            x: BOSS_AT.x + Math.cos(KING_WAVE.fanRad / 2) * far,
            y: BOSS_AT.y + Math.sin(KING_WAVE.fanRad / 2) * far,
        };
        cast(engine, boss, KING_WAVES_AT_ONCE_ID, hero);
        step(engine, REACT_SEC);
        step(engine, castSeconds(KING_WAVES_AT_ONCE_ID), () => walkTowards(hero, between));
        expect(lost(hero)).toBe(0);
    });

    it('reach whoever stays in a side lane too', () => {
        const { engine, boss, hero } = scene();
        cast(engine, boss, KING_WAVES_AT_ONCE_ID, hero);
        step(engine, REACT_SEC);
        moveTo(hero, { x: BOSS_AT.x + Math.cos(KING_WAVE.fanRad) * 200, y: BOSS_AT.y + Math.sin(KING_WAVE.fanRad) * 200 });
        step(engine, castSeconds(KING_WAVES_AT_ONCE_ID));
        expect(lost(hero)).toBeGreaterThanOrEqual(KING_WAVE.damage.first);
    });

    it('follow a hero in turn: each lane is aimed anew, and one step to the side gets out of it', () => {
        const { engine, boss, hero } = scene();
        cast(engine, boss, KING_WAVES_IN_TURN_ID, hero);
        const lanes: Point[] = [];
        let elapsed = 0;
        const total = castSeconds(KING_WAVES_IN_TURN_ID);
        step(engine, total, () => {
            const wave = Math.min(2, Math.floor(elapsed / KING_WAVE.turnDelaySec));
            if (lanes.length <= wave) lanes.push({ x: hero.x, y: hero.y });
            const aim = lanes[wave]!;
            if (elapsed - wave * KING_WAVE.turnDelaySec >= REACT_SEC && !clearOfLane(hero, aim)) {
                const angle = Math.atan2(aim.y - BOSS_AT.y, aim.x - BOSS_AT.x) + Math.PI / 2;
                walkTowards(hero, { x: hero.x + Math.cos(angle) * 100, y: hero.y + Math.sin(angle) * 100 });
            }
            elapsed += 1 / TICKS_PER_SEC;
        });
        expect(lost(hero)).toBe(0);

        // One step is not enough: the last lane finds a hero who stops there.
        const lazy = scene();
        cast(lazy.engine, lazy.boss, KING_WAVES_IN_TURN_ID, lazy.hero);
        step(lazy.engine, REACT_SEC);
        moveTo(lazy.hero, { x: HERO_AT.x, y: HERO_AT.y + 100 });
        step(lazy.engine, total);
        expect(lost(lazy.hero)).toBeGreaterThanOrEqual(KING_WAVE.damage.first);
    });
});

describe('the ghosts’ bite', () => {
    it('reaches a hero from as close as a ghost can get', () => {
        const contact = KING_GHOST_RADIUS + HERO_RADIUS + CROWD_SPACING_PLAYER_RADIUS_PADDING;
        const { aiSettings } = getAbility(GHOST_BITE_ID)!;
        expect(aiSettings!.maxRange).toBeGreaterThan(contact);

        const { engine, boss, hero } = scene({ x: BOSS_AT.x + contact, y: BOSS_AT.y });
        cast(engine, boss, GHOST_BITE_ID, hero);
        step(engine, castSeconds(GHOST_BITE_ID));
        expect(lost(hero)).toBe(GHOST_BITE.damage);
    });
});
