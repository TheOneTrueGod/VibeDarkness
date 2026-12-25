/**
 * The Jailor's shackle, his big attacks and the chains in his own hand, on a real engine inside a closing yard. A
 * target dummy stands in for him, so nothing but the cast under test happens. The stake of the shackle is the one the
 * ability raises itself (`gaol_stake`); where a test only needs a hero on a chain, a second dummy is the stake.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { getAbility, registerAbilityForTest } from '../../abilities/AbilityRegistry';
import type { IAbilityPreviewGraphics } from '../../abilities/Ability';
import { AbilityPhase } from '../../abilities/abilityTimings';
import { grantAbilityUses } from '../../abilities/abilityUses';
import { defineAbility } from '../../abilities/defineAbility';
import type { Point, StrikeShape } from '../../abilities/strikeShapes';
import { closingAreaRect } from '../../game/arenas/closingAreaView';
import { getBattleVariable } from '../../game/battleVariables';
import { chainUnit } from '../../game/chains/chainOps';
import type { GameEngine } from '../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../game/GameObject';
import { localNow } from '../../game/time/actorClock';
import { chainOn } from '../../game/units/components/chainBind';
import type { Unit } from '../../game/units/Unit';
import { executeUnitAbility, interruptUnitAbilities } from '../../game/units/unitAbilityLifecycle';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { TerrainType } from '../../terrain/TerrainType';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../testing/runner/SimulationRunner';
import { POSTS_WINDUP_SEC } from './1910_LastName/1910Ability';
import {
    GAOL_STAKE_CHARACTER_ID,
    GAOL_STAKE_HP_PARTY,
    GAOL_STAKE_HP_SOLO,
    JAILOR_BELL,
    JAILOR_BIG_DAMAGE,
    JAILOR_CHAIN_LANE,
    JAILOR_CHAIN_LANE_ID,
    JAILOR_CHAIN_RING,
    JAILOR_CHAIN_RING_ID,
    JAILOR_CHARGE,
    JAILOR_CHARGE_ID,
    JAILOR_DEAD_WEIGHT,
    JAILOR_DEAD_WEIGHT_ID,
    JAILOR_IRON,
    JAILOR_LAST_NAME_ID,
    JAILOR_LOCKDOWN_AT,
    JAILOR_POST_OFFSETS,
    JAILOR_REEL_ID,
    JAILOR_REINS,
    JAILOR_SHACKLE,
    JAILOR_SHACKLE_ID,
    JAILOR_SLAM,
    JAILOR_SLAM_ID,
    JAILOR_TALLY_VARIABLE,
    JAILOR_TWIN_LANES,
    JAILOR_TWIN_LANES_ID,
    JAILOR_YARD_AREA_ID,
} from './jailorConstants';
import { OPEN_GROUND_REACH_PX, yardWallPoint } from './jailorStrikes';

const GRID = 24;
const YARD_AREA = { col: 4, row: 4, cols: 16, rows: 16 };
const YARD = closingAreaRect(YARD_AREA, 0);
const YARD_RIGHT = YARD.x + YARD.w;
const MIDDLE = { x: YARD.x + YARD.w / 2, y: YARD.y + YARD.h / 2 };
/** West of the middle, on its row. */
const BOSS_WEST = { x: YARD.x + 40, y: MIDDLE.y };
/** Enough to be past the tick a window opens or closes on, and past a hit's freeze. */
const A_MOMENT = 0.3;

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

// --- The scene ------------------------------------------------------------------------

function scene(bossAt: Point = BOSS_WEST): { engine: GameEngine; boss: Unit } {
    resetGameObjectIdCounter(1);
    const engine = buildTinyBattleEngine({ gridW: GRID, gridH: GRID, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    const boss = placeTargetDummy(engine, bossAt, 'boss');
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

/** A hero on a chain of the shackle's length, fixed to a stake at `stakeAt`. */
function chainTo(engine: GameEngine, boss: Unit, hero: Unit, stakeAt: Point): Unit {
    const stake = placeTargetDummy(engine, stakeAt, `stake_of_${hero.id}`);
    chainUnit(engine, hero, {
        anchorUnitId: stake.id,
        sourceUnitId: boss.id,
        abilityId: JAILOR_SHACKLE_ID,
        lengthPx: JAILOR_SHACKLE.lengthPx,
        startedAt: engine.gameTime,
        expiresAt: null,
        dropsAnchor: true,
    });
    return stake;
}

function step(engine: GameEngine, seconds: number): void {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
}

function cast(engine: GameEngine, boss: Unit, abilityId: string, target?: Unit): void {
    grantAbilityUses(boss, abilityId, 1);
    executeUnitAbility(boss, getAbility(abilityId)!, target ? [{ type: 'unit', unitId: target.id }] : [], engine);
}

function moveTo(unit: Unit, at: Point): void {
    unit.x = at.x;
    unit.y = at.y;
}

type Defence = 'dodge' | 'block';

/** The hero dodges or holds a shield up all round for `seconds`. Returns how often the shield has been hit. */
function defend(engine: GameEngine, hero: Unit, how: Defence, seconds = 10): () => number {
    let blocked = 0;
    const ability = defineAbility({
        id: `test_jailor_${how}`,
        name: how,
        image: '',
        resourceCost: null,
        rechargeTurns: 0,
        prefireTime: 0,
        targets: [],
        abilityTimings: [
            { id: how, start: 0, end: seconds, abilityPhase: AbilityPhase.Active, ...(how === 'dodge' ? { tags: ['iframe' as const] } : {}) },
        ],
        getRange: () => null,
        getTooltipText: () => [how],
        ...(how === 'block'
            ? {
                getBlockingArc: () => ({ arcStartAngle: -Math.PI, arcEndAngle: Math.PI }),
                onBlockSuccess: () => { blocked++; },
            }
            : {}),
    });
    registerAbilityForTest(ability);
    executeUnitAbility(hero, ability, [], engine);
    return () => blocked;
}

const apart = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const tally = (engine: GameEngine): number => getBattleVariable(engine, JAILOR_TALLY_VARIABLE);
const isStanding = (engine: GameEngine, id: string): boolean => engine.getUnit(id)?.isAlive() ?? false;
const stakes = (engine: GameEngine): Unit[] =>
    engine.units.filter((u) => u.characterId === GAOL_STAKE_CHARACTER_ID && u.isAlive());

/** What the running cast has marked. */
function marked(boss: Unit): StrikeShape[] {
    return boss.activeAbilities.flatMap((active) =>
        Object.values(active.castBehaviourPayloads ?? {}).flatMap(
            (payload) => (payload as { shapes?: StrikeShape[] } | undefined)?.shapes ?? [],
        ),
    );
}

/** What the running cast draws: how far right it reaches, and its line colours. */
function drawing(engine: GameEngine, boss: Unit): { right: number; colours: Set<number> } {
    let right = -Infinity;
    const colours = new Set<number>();
    const point = (x: number): void => { right = Math.max(right, x); };
    const gr: IAbilityPreviewGraphics = {
        clear: () => undefined,
        moveTo: point,
        lineTo: point,
        circle: () => undefined,
        fill: () => undefined,
        stroke: ({ color }) => { colours.add(color); },
    };
    for (const active of boss.activeAbilities) {
        getAbility(active.abilityId)?.renderActivePreview?.(gr, boss, active, localNow(boss, engine.gameTime), engine);
    }
    return { right, colours };
}

// --- The tests ------------------------------------------------------------------------

describe('where the yard ends', () => {
    it('is on the bars, through the point aimed at, and a long way off without a yard', () => {
        const { engine } = scene();
        expect(yardWallPoint(engine, MIDDLE, { x: MIDDLE.x + 1, y: MIDDLE.y })).toEqual({ x: YARD_RIGHT, y: MIDDLE.y });
        const corner = yardWallPoint(engine, MIDDLE, { x: MIDDLE.x - 50, y: MIDDLE.y - 50 });
        expect(corner.x).toBeCloseTo(YARD.x);
        expect(corner.y).toBeCloseTo(YARD.y);
        expect(apart(MIDDLE, yardWallPoint(null, MIDDLE, corner))).toBeCloseTo(OPEN_GROUND_REACH_PX);
    });
});

describe('shackle', () => {
    const CAST_SEC = JAILOR_SHACKLE.windupSec + A_MOMENT;

    it.each<[string, Defence | null]>([['stands still', null], ['blocks', 'block']])(
        'chains a hero who %s to a stake beside them, unhurt, for as long as it holds',
        (_name, how) => {
            const { engine, boss } = scene();
            const hero = addHero(engine, MIDDLE);
            if (how) defend(engine, hero, how);
            cast(engine, boss, JAILOR_SHACKLE_ID, hero);
            step(engine, CAST_SEC);

            const [stake] = stakes(engine);
            expect(stake!.hp).toBe(GAOL_STAKE_HP_SOLO);
            // Within reach, but not on top of the hero.
            expect(apart(stake!, MIDDLE)).toBeLessThan(JAILOR_SHACKLE.lengthPx / 2);
            expect(apart(stake!, MIDDLE)).toBeGreaterThan(stake!.radius);
            expect(chainOn(hero)?.anchorUnitId).toBe(stake!.id);
            expect(hero.hp).toBe(hero.maxHp);

            moveTo(hero, { x: MIDDLE.x + JAILOR_SHACKLE.lengthPx * 2, y: MIDDLE.y });
            step(engine, A_MOMENT);
            expect(apart(hero, stake!)).toBeLessThan(JAILOR_SHACKLE.lengthPx + 1);

            step(engine, JAILOR_SHACKLE.holdSec);
            expect(chainOn(hero)).toBeNull();
            expect(isStanding(engine, stake!.id)).toBe(false);
        },
    );

    it('follows a hero who walks, and stays behind with one who dodges', () => {
        for (const dodges of [false, true]) {
            const { engine, boss } = scene();
            const hero = addHero(engine, MIDDLE);
            cast(engine, boss, JAILOR_SHACKLE_ID, hero);
            step(engine, JAILOR_SHACKLE.windupSec / 4);
            // The dodge is long over when the shackle closes.
            if (dodges) defend(engine, hero, 'dodge', 0.1);
            step(engine, 0.05);
            moveTo(hero, { x: MIDDLE.x + 90, y: MIDDLE.y });
            step(engine, JAILOR_SHACKLE.windupSec);
            expect(chainOn(hero) === null).toBe(dodges);
            expect(stakes(engine)).toHaveLength(dodges ? 0 : 1);
            // It is not one of his big attacks: no mark for a miss.
            expect(tally(engine)).toBe(0);
        }
    });

    it('raises a tougher stake for a party', () => {
        const { engine, boss } = scene();
        engine.enemyScalingPlayerCount = 2;
        const hero = addHero(engine, MIDDLE);
        cast(engine, boss, JAILOR_SHACKLE_ID, hero);
        step(engine, CAST_SEC);
        expect(stakes(engine).map((s) => s.hp)).toEqual([GAOL_STAKE_HP_PARTY]);
    });

    it('goes for a second hero from Lockdown on, but never for more than half of a big group', () => {
        const corners = [-150, 150].flatMap((dx) => [-150, 150].map((dy) => ({ x: MIDDLE.x + dx, y: MIDDLE.y + dy })));
        const chainedAfter = (heroCount: number, health: number, alreadyChained: number): number => {
            const { engine, boss } = scene(MIDDLE);
            const heroes = corners.slice(0, heroCount).map((at, i) => addHero(engine, at, `tiny_p${i + 1}`));
            heroes.slice(0, alreadyChained).forEach((hero) => chainTo(engine, boss, hero, hero));
            boss.hp = Math.floor(boss.maxHp * health);
            cast(engine, boss, JAILOR_SHACKLE_ID, heroes[alreadyChained]);
            step(engine, CAST_SEC);
            return heroes.filter((hero) => chainOn(hero) !== null).length;
        };
        expect(chainedAfter(2, 1, 0)).toBe(1);
        expect(chainedAfter(2, JAILOR_LOCKDOWN_AT, 0)).toBe(2);
        expect(chainedAfter(4, JAILOR_LOCKDOWN_AT, 0)).toBe(2);
        expect(chainedAfter(4, JAILOR_LOCKDOWN_AT, 1)).toBe(2);
    });
});

describe('iron slam', () => {
    it('lands where the hero stood when he started', () => {
        const { engine, boss } = scene();
        const hero = addHero(engine, MIDDLE);
        cast(engine, boss, JAILOR_SLAM_ID, hero);
        step(engine, A_MOMENT);
        moveTo(hero, { x: MIDDLE.x, y: MIDDLE.y + JAILOR_SLAM.radius + hero.radius });
        step(engine, JAILOR_SLAM.windupSec);
        expect(hero.hp).toBe(hero.maxHp);
        expect(tally(engine)).toBe(1);
    });

    it.each<[string, Defence | null, number, number]>([
        ['a hit', null, JAILOR_BIG_DAMAGE, 0],
        ['a block', 'block', 0, 0],
        ['a dodge', 'dodge', 0, 1],
    ])('%s: only a clean miss goes on the tally', (_name, how, damage, marks) => {
        const { engine, boss } = scene();
        const hero = addHero(engine, MIDDLE);
        if (how) defend(engine, hero, how);
        cast(engine, boss, JAILOR_SLAM_ID, hero);
        step(engine, JAILOR_SLAM.windupSec + A_MOMENT);
        expect(hero.maxHp - hero.hp).toBe(damage);
        expect(tally(engine)).toBe(marks);
    });
});

describe('attacks round a stake', () => {
    /** A spot `along` the first marked lane from the stake and `across` it. */
    const besideLane = (shapes: StrikeShape[], along: number, across: number): Point => {
        const lane = shapes[0] as Extract<StrikeShape, { kind: 'lane' }>;
        const a = Math.atan2(lane.y1 - lane.y0, lane.x1 - lane.x0);
        return {
            x: MIDDLE.x + Math.cos(a) * along - Math.sin(a) * across,
            y: MIDDLE.y + Math.sin(a) * along + Math.cos(a) * across,
        };
    };
    const attacks: { name: string; id: string; windupSec: number; safe: (s: StrikeShape[]) => Point; struck: (s: StrikeShape[]) => Point }[] = [
        {
            name: 'chain lane (beside the lane)',
            id: JAILOR_CHAIN_LANE_ID,
            windupSec: JAILOR_CHAIN_LANE.windupSec,
            safe: (shapes) => besideLane(shapes, 0, 80),
            struck: (shapes) => besideLane(shapes, 80, 0),
        },
        {
            name: 'chain ring (beside the stake)',
            id: JAILOR_CHAIN_RING_ID,
            windupSec: JAILOR_CHAIN_RING.windupSec,
            safe: () => ({ x: MIDDLE.x, y: MIDDLE.y - 40 }),
            struck: () => ({ x: MIDDLE.x, y: MIDDLE.y - 100 }),
        },
        {
            name: 'twin lanes (between the lanes)',
            id: JAILOR_TWIN_LANES_ID,
            windupSec: JAILOR_TWIN_LANES.windupSec,
            safe: (shapes) => besideLane(shapes, 100, 0),
            struck: (shapes) => besideLane(shapes, 0, JAILOR_TWIN_LANES.offsetPx),
        },
    ];

    it.each(attacks)('$name: leaves its safe spot safe and hits the marked one', ({ id, windupSec, safe, struck }) => {
        for (const [spot, damage, marks] of [[safe, 0, 1], [struck, JAILOR_BIG_DAMAGE, 0]] as const) {
            const { engine, boss } = scene();
            const hero = addHero(engine, { x: MIDDLE.x + 60, y: MIDDLE.y });
            chainTo(engine, boss, hero, MIDDLE);
            cast(engine, boss, id, hero);
            step(engine, A_MOMENT);
            const at = spot(marked(boss));
            moveTo(hero, at);
            step(engine, windupSec);
            // Inside the chain's reach, so it was theirs to walk to.
            expect(apart(hero, at)).toBeLessThan(1);
            expect(hero.maxHp - hero.hp).toBe(damage);
            expect(tally(engine)).toBe(marks);
        }
    });

    it('strike round the target itself when it is not chained', () => {
        const { engine, boss } = scene();
        const hero = addHero(engine, { x: MIDDLE.x + 60, y: MIDDLE.y + 40 });
        cast(engine, boss, JAILOR_CHAIN_RING_ID, hero);
        step(engine, A_MOMENT);
        expect(marked(boss)).toMatchObject([{ kind: 'ring', x: MIDDLE.x + 60, y: MIDDLE.y + 40 }]);
    });
});

describe('dead weight', () => {
    it('comes down on every chained hero, or on the nearest one when nobody is chained', () => {
        for (const chained of [true, false]) {
            const { engine, boss } = scene(MIDDLE);
            const heroes = [
                { x: MIDDLE.x - 200, y: MIDDLE.y - 200 },
                { x: MIDDLE.x + 200, y: MIDDLE.y - 200 },
                { x: MIDDLE.x, y: MIDDLE.y + 150 },
            ].map((at, i) => addHero(engine, at, `tiny_p${i + 1}`));
            if (chained) heroes.slice(0, 2).forEach((hero) => chainTo(engine, boss, hero, hero));
            cast(engine, boss, JAILOR_DEAD_WEIGHT_ID);
            step(engine, JAILOR_DEAD_WEIGHT.windupSec + A_MOMENT);
            expect(heroes.map((hero) => hero.hp < hero.maxHp)).toEqual(chained ? [true, true, false] : [false, false, true]);
        }
    });
});

describe('run down', () => {
    /** Time for the longest run, with room for a hit's freeze. */
    const CAST_SEC = JAILOR_CHARGE.windupSec + JAILOR_CHARGE.runSec + A_MOMENT;
    const STAKE = { x: MIDDLE.x, y: MIDDLE.y - 60 };

    /** He aims at a hero on a stake just beside the lane, who then goes `below` px past the lane's middle. */
    function runAtChained(below: number) {
        const { engine, boss } = scene();
        const hero = addHero(engine, MIDDLE);
        const stake = chainTo(engine, boss, hero, STAKE);
        cast(engine, boss, JAILOR_CHARGE_ID, hero);
        step(engine, A_MOMENT);
        moveTo(hero, { x: MIDDLE.x, y: MIDDLE.y + below });
        step(engine, A_MOMENT);
        return { engine, boss, hero, stake };
    }
    /** Out of the lane both times; the chain is 110 px and 99 px of its 120 out. */
    const TIGHT = 50;
    const SLACK = 39;

    it('is tripped by a tight chain across the lane, and takes double damage on the ground', () => {
        const { engine, boss, hero, stake } = runAtChained(TIGHT);
        step(engine, CAST_SEC - A_MOMENT * 2);
        expect(boss.x).toBeCloseTo(MIDDLE.x, 0);
        expect(boss.maxHp - boss.hp).toBe(JAILOR_CHARGE.tripDamage);
        expect(chainOn(hero)).toBeNull();
        expect(isStanding(engine, stake.id)).toBe(false);
        // A fall is not a miss.
        expect(tally(engine)).toBe(0);

        const hit = 10;
        const before = boss.hp;
        boss.takeDamage(hit, hero.id, engine.eventBus);
        expect(before - boss.hp).toBe(hit * JAILOR_CHARGE.downDamageMultiplier);
        step(engine, JAILOR_CHARGE.downSec);
        const later = boss.hp;
        boss.takeDamage(hit, hero.id, engine.eventBus);
        expect(later - boss.hp).toBe(hit);
    });

    it('runs through a slack one, and missing everybody is a mark on the tally', () => {
        const { engine, boss, hero } = runAtChained(SLACK);
        step(engine, CAST_SEC - A_MOMENT * 2);
        expect(boss.x).toBeCloseTo(YARD_RIGHT - boss.radius, 0);
        expect(boss.hp).toBe(boss.maxHp);
        expect(chainOn(hero)).not.toBeNull();
        expect(hero.hp).toBe(hero.maxHp);
        expect(tally(engine)).toBe(1);
    });

    it('shows its whole run, and where a chain would trip him only while one would', () => {
        for (const [below, wouldTrip] of [[TIGHT, true], [SLACK, false]] as const) {
            const { engine, boss } = runAtChained(below);
            const { right, colours } = drawing(engine, boss);
            expect(right).toBeCloseTo(YARD_RIGHT, 0);
            expect(colours.has(JAILOR_IRON)).toBe(wouldTrip);
        }
    });

    it.each<[string, Defence | null, number]>([['a hero in the way', null, JAILOR_BIG_DAMAGE], ['a shield in the way', 'block', 0]])(
        '%s is hit once and does not stop him',
        (_name, how, damage) => {
            const { engine, boss } = scene();
            const hero = addHero(engine, MIDDLE);
            const timesBlocked = how ? defend(engine, hero, how) : () => 0;
            cast(engine, boss, JAILOR_CHARGE_ID, hero);
            step(engine, CAST_SEC);
            expect(boss.x).toBeCloseTo(YARD_RIGHT - boss.radius, 0);
            expect(hero.maxHp - hero.hp).toBe(damage);
            expect(timesBlocked()).toBe(how ? 1 : 0);
            expect(tally(engine)).toBe(0);
        },
    );
});

describe('the chains in his own hand', () => {
    const LAST_NAME_SEC = JAILOR_BELL.walkSec + POSTS_WINDUP_SEC + A_MOMENT;
    const postCentres = JAILOR_POST_OFFSETS.map(({ col, row }) => ({
        x: MIDDLE.x + (col + 0.5) * CELL_SIZE,
        y: MIDDLE.y + (row + 0.5) * CELL_SIZE,
    }));

    it('the last name: he walks to the middle, four posts rise, and every hero is chained to him', () => {
        const { engine, boss } = scene({ x: MIDDLE.x - 180, y: MIDDLE.y + 120 });
        const inTheWay = addHero(engine, postCentres[3]!);
        const stake = chainTo(engine, boss, inTheWay, { x: MIDDLE.x, y: MIDDLE.y + 160 });
        const farOff = addHero(engine, { x: YARD_RIGHT - 20, y: MIDDLE.y }, 'tiny_p2');
        const isOpen = (at: Point): boolean => engine.terrainManager!.isPassable(at.x, at.y);
        cast(engine, boss, JAILOR_LAST_NAME_ID);
        step(engine, LAST_NAME_SEC - A_MOMENT * 2);
        expect(postCentres.every(isOpen)).toBe(true);

        step(engine, A_MOMENT * 2);
        expect(apart(boss, MIDDLE)).toBeLessThan(1);
        expect(postCentres.some(isOpen)).toBe(false);
        expect(engine.state.doodadManager.doodads).toHaveLength(postCentres.length);
        for (const hero of [inTheWay, farOff]) {
            expect(chainOn(hero)).toMatchObject({ anchorUnitId: boss.id, expiresAt: null });
            expect(hero.hp).toBe(hero.maxHp);
            expect(isOpen(hero)).toBe(true);
        }
        expect(isStanding(engine, stake.id)).toBe(false);

        // The hero who stood too far out is brought in to the length of the chain, not yanked.
        expect(apart(farOff, MIDDLE)).toBeGreaterThan(JAILOR_REINS.lengthPx);
        step(engine, 1);
        expect(apart(farOff, MIDDLE)).toBeLessThan(JAILOR_REINS.lengthPx + 1);
        expect(tally(engine)).toBe(0);
    });

    it('reel in: pulls a hero into the slam, but not one with a post in between', () => {
        const { engine, boss } = scene(MIDDLE);
        const open = addHero(engine, { x: MIDDLE.x + 240, y: MIDDLE.y });
        // Straight behind the post at (2, 2).
        const behindPost = { x: MIDDLE.x + 170, y: MIDDLE.y + 170 };
        const sheltered = addHero(engine, behindPost, 'tiny_p2');
        cast(engine, boss, JAILOR_LAST_NAME_ID);
        step(engine, LAST_NAME_SEC + JAILOR_REINS.recoverSec);
        moveTo(sheltered, behindPost);

        cast(engine, boss, JAILOR_REEL_ID);
        step(engine, JAILOR_REINS.pullSec - 0.05);
        expect(apart(open, boss)).toBeLessThan(JAILOR_REINS.minLengthPx + 1);
        expect(apart(sheltered, behindPost)).toBeLessThan(1);

        step(engine, JAILOR_REINS.slamWindupSec + A_MOMENT);
        expect(open.maxHp - open.hp).toBe(JAILOR_BIG_DAMAGE);
        expect(sheltered.hp).toBe(sheltered.maxHp);
        expect(tally(engine)).toBe(0);
        // The chains have run out again, so a dodge gets clear of the slam.
        expect(chainOn(open)!.lengthPx).toBeCloseTo(JAILOR_REINS.lengthPx);
    });

    it('reel in: chains a hero who has no chain yet, and lets go of the pull when he is stopped', () => {
        const { engine, boss } = scene(MIDDLE);
        const hero = addHero(engine, { x: MIDDLE.x + 200, y: MIDDLE.y });
        cast(engine, boss, JAILOR_REEL_ID);
        step(engine, JAILOR_REINS.pullSec / 2);
        expect(chainOn(hero)?.anchorUnitId).toBe(boss.id);
        expect(chainOn(hero)!.lengthPx).toBeLessThan(JAILOR_REINS.lengthPx);

        interruptUnitAbilities(boss, engine);
        step(engine, 1);
        expect(chainOn(hero)!.lengthPx).toBeCloseTo(JAILOR_REINS.lengthPx);
    });
});
