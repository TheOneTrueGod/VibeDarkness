/**
 * The bell, the key ring and the cell rats. The bell's floor is checked for every yard size on its own geometry, then
 * all of them run on a real engine with a target dummy standing in for the Jailor. The rats are the real `cell_rat`.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { getAbility } from '../../abilities/AbilityRegistry';
import { grantAbilityUses } from '../../abilities/abilityUses';
import { strikeShapesTouch, type Point, type WorldRect } from '../../abilities/strikeShapes';
import { sliceMiddle } from '../../game/arenas/areaSections';
import { closingAreaRect, getClosingArea } from '../../game/arenas/closingAreaView';
import { getBattleVariable } from '../../game/battleVariables';
import { CROWD_SPACING_PLAYER_RADIUS_PADDING } from '../../game/crowdSpacing/crowdSpacingConstants';
import type { GameEngine } from '../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../game/GameObject';
import type { Unit } from '../../game/units/Unit';
import { executeUnitAbility } from '../../game/units/unitAbilityLifecycle';
import { UNIT_SIZE_MAP } from '../../game/units/unit_defs/unitConstants';
import { getDefaultSpeed, PLAYER_CHARACTER_ID } from '../../game/units/unit_defs/unitDef';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { TerrainType } from '../../terrain/TerrainType';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../testing/runner/SimulationRunner';
import { grateSpots, RATS_PER_GRATE, ratsToRelease } from './1913_OpenTheCells/1913Ability';
import {
    bellSafeSpots,
    bellShapes,
    lastBellToll,
    longestWalkSec,
    pickBellThird,
    type BellRings,
    type BellToll,
} from './bell';
import {
    CELL_RAT_CHARACTER_ID,
    JAILOR_BELL,
    JAILOR_BELL_ID,
    JAILOR_BELL_VARIABLE,
    JAILOR_BIG_DAMAGE,
    JAILOR_DOUBLE_BELL_ID,
    JAILOR_KEYS,
    JAILOR_KEYS_ID,
    JAILOR_LAST_NAME_AT,
    JAILOR_LOCKDOWN_AT,
    JAILOR_POST_OFFSETS,
    JAILOR_RAT_PACKS,
    JAILOR_RATS_ID,
    JAILOR_TALLY_VARIABLE,
    JAILOR_YARD_AREA_ID,
    YARD_SECTIONS,
    YARD_STEPS,
    YARD_TILES,
} from './jailorConstants';

const HERO_RADIUS = UNIT_SIZE_MAP.Medium;
/** How far apart two heroes stand before they stop pushing each other. */
const HERO_ROOM = (HERO_RADIUS + CROWD_SPACING_PLAYER_RADIUS_PADDING) * 2;
const THIRDS = Array.from({ length: YARD_SECTIONS.slices }, (_, i) => i);
const RINGS: readonly BellRings[] = ['near', 'far'];
const MIDDLE = { x: 0, y: 0 };

interface Yard {
    tiles: number;
    floor: WorldRect;
    isOpen: (x: number, y: number) => boolean;
}

/** A yard round (0, 0), with the four posts standing once he is that far down. */
function yardOf(tiles: number, healthBelow: number): Yard {
    const size = tiles * CELL_SIZE;
    const posts = healthBelow <= JAILOR_LAST_NAME_AT ? JAILOR_POST_OFFSETS : [];
    return {
        tiles,
        floor: { x: -size / 2, y: -size / 2, w: size, h: size },
        isOpen: (x, y) =>
            !posts.some((p) => Math.floor(x / CELL_SIZE) === p.col && Math.floor(y / CELL_SIZE) === p.row),
    };
}

const ALL_YARDS = [yardOf(YARD_TILES, 1), ...YARD_STEPS.map((s) => yardOf(s.tilesAcross, s.healthBelow))];
/** He tolls from Lockdown on, so the bigger yards never hear it. */
const BELL_YARDS = YARD_STEPS.filter((s) => s.healthBelow <= JAILOR_LOCKDOWN_AT).map((s) =>
    yardOf(s.tilesAcross, s.healthBelow),
);

const apart = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

describe('the bell: the floor it leaves alone', () => {
    it.each(ALL_YARDS)('has room for two heroes that nothing touches ($tiles tiles, every third and ring set)', ({ floor, isOpen }) => {
        for (const third of THIRDS) {
            for (const rings of RINGS) {
                const toll: BellToll = { third, rings };
                const spots = bellSafeSpots(MIDDLE, toll, floor, isOpen);
                const struck = bellShapes(MIDDLE, toll);
                const touched = spots.filter((s) => strikeShapesTouch(struck, { ...s, radius: HERO_RADIUS }, JAILOR_BELL.bodyShare));
                expect(touched).toEqual([]);
                expect(spots.some((a) => spots.some((b) => apart(a, b) >= HERO_ROOM))).toBe(true);
            }
        }
    });

    it.each(BELL_YARDS)('is a walk a lone hero can make from anywhere ($tiles tiles)', ({ floor, isOpen }) => {
        // The speed heroes start with (90 px per second), no dash.
        const speed = getDefaultSpeed(PLAYER_CHARACTER_ID);
        const warning = JAILOR_BELL.showSec + JAILOR_BELL.windupSec;
        for (const rings of RINGS) {
            const spots = THIRDS.map((third) => bellSafeSpots(MIDDLE, { third, rings }, floor, isOpen));
            for (let x = floor.x + HERO_RADIUS; x <= floor.x + floor.w - HERO_RADIUS; x += CELL_SIZE) {
                for (let y = floor.y + HERO_RADIUS; y <= floor.y + floor.h - HERO_RADIUS; y += CELL_SIZE) {
                    const walks = spots.map((s) => longestWalkSec([{ x, y, speed }], s));
                    for (const last of THIRDS) {
                        for (const random of [0, 0.999]) {
                            const third = pickBellThird({ third: last, rings }, JAILOR_BELL.windupSec, (t) => walks[t]!, () => random);
                            expect(third).not.toBe(last);
                            expect(walks[third]!).toBeLessThanOrEqual(warning);
                        }
                    }
                }
            }
        }
    });
});

describe('the bell: which third it leaves alone', () => {
    const pick = (last: number, walks: readonly number[], random: number) =>
        pickBellThird({ third: last, rings: 'near' }, 2, (third) => walks[third]!, () => random);

    it('is one that everybody can still reach, never the last one', () => {
        for (const random of [0, 0.5, 0.999]) {
            expect(pick(0, [1, 3, 1.5], random)).toBe(2);
            expect([1, 2]).toContain(pick(0, [1, 1, 1], random));
        }
    });

    it('is the shortest walk when none is in reach', () => {
        for (const random of [0, 0.999]) expect(pick(0, [1, 5, 4], random)).toBe(2);
    });

    it('goes by the hero with the longest walk', () => {
        const spots = [{ x: 0, y: 0 }];
        const near = { x: 90, y: 0, speed: 90 };
        const far = { x: 0, y: 270, speed: 90 };
        expect(longestWalkSec([near, far], spots)).toBeCloseTo(3);
        expect(longestWalkSec([{ ...near, speed: 45 }], spots)).toBeCloseTo(2);
    });
});

describe('open the cells: which rats, where', () => {
    it('lets out the pack of his health and one more per hero', () => {
        const [first, ...later] = JAILOR_RAT_PACKS;
        expect(ratsToRelease(first!.healthBelow, 1)).toBe(first!.count + 1);
        for (const pack of later) expect(ratsToRelease(pack.healthBelow - 0.01, 3)).toBe(pack.count + 3);
    });

    it('opens the side farthest from the heroes, and a second one for a big pack', () => {
        const { floor } = yardOf(10, 1);
        const hero = { x: 0, y: floor.y + 40 };
        const inside = (at: Point) => Math.abs(at.x) < floor.w / 2 && Math.abs(at.y) < floor.h / 2;

        const few = grateSpots(floor, [hero], RATS_PER_GRATE);
        expect(few).toHaveLength(RATS_PER_GRATE);
        // The hero is at the top, so they come from the bottom.
        expect(few.every((at) => inside(at) && at.y > floor.h / 4)).toBe(true);

        const many = grateSpots(floor, [hero], RATS_PER_GRATE * 2);
        expect(many).toHaveLength(RATS_PER_GRATE * 2);
        expect(many.every(inside)).toBe(true);
        expect(many.filter((at) => at.y > floor.h / 4)).toHaveLength(RATS_PER_GRATE);
        many.forEach((a, i) => many.slice(i + 1).forEach((b) => {
            expect(apart(a, b)).toBeGreaterThanOrEqual(UNIT_SIZE_MAP.Tiny * 2);
        }));
    });
});

// --- On a real engine -----------------------------------------------------------------

const GRID = 24;
const YARD_AREA = { col: 4, row: 4, cols: 16, rows: 16 };
const YARD_RECT = closingAreaRect(YARD_AREA, 0);
const YARD_MIDDLE = { x: YARD_RECT.x + YARD_RECT.w / 2, y: YARD_RECT.y + YARD_RECT.h / 2 };
/** Enough to be past the tick a window opens or closes on, and past a hit's freeze. */
const A_MOMENT = 0.3;
const TO_THE_MARK = JAILOR_BELL.walkSec + JAILOR_BELL.showSec;

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

function scene(bossAt: Point = YARD_MIDDLE): { engine: GameEngine; boss: Unit } {
    resetGameObjectIdCounter(1);
    const engine = buildTinyBattleEngine({ gridW: GRID, gridH: GRID, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    const boss = placeTargetDummy(engine, bossAt);
    engine.directorManager.add({
        type: 'closingArea',
        id: JAILOR_YARD_AREA_ID,
        area: YARD_AREA,
        ownerCharacterId: boss.characterId,
        steps: [],
        closeSeconds: 1,
        sealTerrain: TerrainType.SealedFloor,
    });
    return { engine, boss };
}

function addHero(engine: GameEngine, at: Point, playerId = TINY_BATTLE_PLAYER_ID): Unit {
    return spawnTinyPlayerUnit(engine, { playerId, x: at.x, y: at.y, abilities: [] });
}

function step(engine: GameEngine, seconds: number): void {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
}

function cast(engine: GameEngine, caster: Unit, abilityId: string): void {
    grantAbilityUses(caster, abilityId, 1);
    executeUnitAbility(caster, getAbility(abilityId)!, [], engine);
}

function moveTo(unit: Unit, at: Point): void {
    unit.x = at.x;
    unit.y = at.y;
}

const safeSpot = (toll: BellToll): Point => {
    const spots = bellSafeSpots(YARD_MIDDLE, toll, YARD_RECT);
    return spots[Math.floor(spots.length / 2)]!;
};

/** Halfway out in the middle of a third. */
function inThird(third: number): Point {
    const a = sliceMiddle(YARD_SECTIONS, third);
    return { x: YARD_MIDDLE.x + Math.cos(a) * 200, y: YARD_MIDDLE.y + Math.sin(a) * 200 };
}

describe('the bell on a real engine', () => {
    it('walks to the middle, marks nothing until the floor has been shown, then spares only the safe floor', () => {
        const { engine, boss } = scene({ x: YARD_MIDDLE.x - 200, y: YARD_MIDDLE.y + 120 });
        const safe = addHero(engine, inThird(0));
        const caught = addHero(engine, inThird(1), 'tiny_p2');
        cast(engine, boss, JAILOR_BELL_ID);

        step(engine, TO_THE_MARK - A_MOMENT);
        expect(apart(boss, YARD_MIDDLE)).toBeLessThan(1);
        expect(lastBellToll(engine)).toBeNull();

        step(engine, A_MOMENT * 2);
        const toll = lastBellToll(engine)!;
        moveTo(safe, safeSpot(toll));
        moveTo(caught, inThird((toll.third + 1) % YARD_SECTIONS.slices));
        const before = caught.hp;
        step(engine, JAILOR_BELL.windupSec + JAILOR_BELL.recoverSec + A_MOMENT);
        expect(safe.hp).toBe(safe.maxHp);
        expect(caught.hp).toBe(before - JAILOR_BIG_DAMAGE);
        expect(boss.activeAbilities).toEqual([]);
    });

    it('tolls twice in 1909, the second time on another third and the other rings', () => {
        const { engine, boss } = scene();
        const hero = addHero(engine, inThird(0));
        cast(engine, boss, JAILOR_DOUBLE_BELL_ID);
        step(engine, TO_THE_MARK + A_MOMENT);
        const first = lastBellToll(engine)!;
        moveTo(hero, safeSpot(first));
        step(engine, JAILOR_BELL.windupSec);
        const second = lastBellToll(engine)!;
        expect(second.third).not.toBe(first.third);
        expect(second.rings).not.toBe(first.rings);
        expect(hero.hp).toBe(hero.maxHp);
        // Not over yet: one cast is one bell.
        expect(getBattleVariable(engine, JAILOR_BELL_VARIABLE)).toBe(0);

        moveTo(hero, safeSpot(second));
        step(engine, JAILOR_BELL.secondWindupSec + JAILOR_BELL.recoverSec + A_MOMENT);
        expect(hero.hp).toBe(hero.maxHp);
        expect(getBattleVariable(engine, JAILOR_BELL_VARIABLE)).toBe(1);
    });

    it('never leaves the same third or the same rings alone twice in a row', () => {
        const { engine, boss } = scene();
        const hero = addHero(engine, inThird(0));
        const tolls: BellToll[] = [];
        const casts = 5;
        for (let i = 0; i < casts; i++) {
            cast(engine, boss, JAILOR_BELL_ID);
            step(engine, TO_THE_MARK + A_MOMENT);
            const toll = lastBellToll(engine)!;
            tolls.push(toll);
            moveTo(hero, safeSpot(toll));
            step(engine, JAILOR_BELL.windupSec + JAILOR_BELL.recoverSec + A_MOMENT);
        }
        for (let i = 1; i < casts; i++) {
            expect(tolls[i]!.third).not.toBe(tolls[i - 1]!.third);
            expect(tolls[i]!.rings).not.toBe(tolls[i - 1]!.rings);
        }
        expect(getBattleVariable(engine, JAILOR_BELL_VARIABLE)).toBe(casts);
    });
});

describe('the key ring on a real engine', () => {
    it('comes round where he is when it lands, shoves whoever it hits and marks no tally', () => {
        const { engine, boss } = scene();
        const left = addHero(engine, { x: boss.x - 80, y: boss.y });
        const reached = addHero(engine, { x: boss.x + 200, y: boss.y }, 'tiny_p2');
        cast(engine, boss, JAILOR_KEYS_ID);
        step(engine, JAILOR_KEYS.windupSec / 2);
        boss.x += 120;
        const from = apart(reached, boss);
        step(engine, JAILOR_KEYS.windupSec / 2 + JAILOR_KEYS.recoverSec);
        expect(left.hp).toBe(left.maxHp);
        expect(reached.hp).toBe(reached.maxHp - JAILOR_KEYS.damage);
        expect(apart(reached, boss)).toBeGreaterThan(from + JAILOR_KEYS.shovePx / 2);

        // Nobody near: a swing at nothing is not one of his misses.
        moveTo(reached, inThird(1));
        cast(engine, boss, JAILOR_KEYS_ID);
        step(engine, JAILOR_KEYS.windupSec + JAILOR_KEYS.recoverSec);
        expect(getBattleVariable(engine, JAILOR_TALLY_VARIABLE)).toBe(0);
    });
});

describe('open the cells on a real engine', () => {
    it('releases the pack and one rat per living hero inside the bars', () => {
        const { engine, boss } = scene();
        const pack = JAILOR_RAT_PACKS[JAILOR_RAT_PACKS.length - 1]!;
        boss.hp = boss.maxHp * pack.healthBelow;
        const heroes = [addHero(engine, inThird(0)), addHero(engine, inThird(1), 'tiny_p2')];
        cast(engine, boss, JAILOR_RATS_ID);
        step(engine, 0.6);

        const rats = engine.units.filter((u) => u.characterId === CELL_RAT_CHARACTER_ID);
        expect(rats).toHaveLength(pack.count + heroes.length);
        const { rect } = getClosingArea(engine)!;
        for (const rat of rats) {
            expect(rat.teamId).toBe(boss.teamId);
            expect(rat.x - rat.radius).toBeGreaterThanOrEqual(rect.x);
            expect(rat.y - rat.radius).toBeGreaterThanOrEqual(rect.y);
            expect(rat.x + rat.radius).toBeLessThanOrEqual(rect.x + rect.w);
            expect(rat.y + rat.radius).toBeLessThanOrEqual(rect.y + rect.h);
        }
    });
});
