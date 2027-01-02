/**
 * CastBehaviours.LaneSurge on a tiny engine: hits what stands between tail and front, again after a while, throws it out
 * of the lane the short way (or the other when that is walled), shares one memory between lanes and surges of a cast,
 * and runs on the same through a checkpoint. Plus its warning and what a renderer reads.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { IAbilityPreviewGraphics } from '../Ability';
import { registerAbilityForTest } from '../AbilityRegistry';
import { AbilityPhase, type AbilityTimingInterval } from '../abilityTimings';
import { initializeAbilityRuntimeForUnit } from '../abilityUses';
import { defineAbility, type AbilityDefInput } from '../defineAbility';
import { CastBehaviours } from './index';
import {
    getLaneSurges,
    laneAcrossMap,
    laneSurgeLifeSeconds,
    laneSurgeSeconds,
    renderLaneSurgeTelegraph,
    type LaneSurgeConfig,
    type SurgeLane,
} from './LaneSurgeBehaviour';
import { GameEngine } from '../../game/GameEngine';
import { localNow } from '../../game/time/actorClock';
import type { Unit } from '../../game/units/Unit';
import { executeUnitAbility, interruptUnitAbilities } from '../../game/units/unitAbilityLifecycle';
import { UnitTag } from '../../game/units/unitTag';
import { TerrainType } from '../../terrain/TerrainType';
import { createTargetDummyAtWorld } from '../../testing/fixtures/targetDummies';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../testing/runner/SimulationRunner';

const SURGE_ID = 'test_lane_surge';
const WARN = 0.3;
/** Along the middle of row 6 (y 240 to 280). */
const LANE_Y = 260;
const LANE: SurgeLane = { x0: 200, y0: LANE_Y, x1: 600, y1: LANE_Y };
/** In the middle of the lane's length, a little south of its middle line. */
const HERO = { x: 400, y: 270 };
const NUMBERS = {
    widthPx: 100,
    runOutSec: 0.45,
    flowSec: 0.6,
    damage: { first: 6, next: 3 },
    againEverySec: 0.2,
    throwSec: 0.18,
};
const RUN = laneSurgeSeconds(NUMBERS);

let engine: GameEngine | null = null;

function probe(id: string, abilityTimings: AbilityTimingInterval[], extra: Partial<AbilityDefInput> = {}) {
    const ability = defineAbility({
        id,
        name: id,
        image: '',
        resourceCost: null,
        rechargeTurns: 0,
        prefireTime: WARN,
        targets: [],
        abilityTimings,
        getTooltipText: () => [id],
        getRange: () => ({ minRange: 0, maxRange: 1000 }),
        hitImpact: { hitstopSeconds: 0, hitstunSeconds: 0 },
        ...extra,
    });
    registerAbilityForTest(ability);
    return ability;
}

/** The two intervals of one surge that begins to warn at `at`. */
function surgeIntervals(config: Partial<LaneSurgeConfig>, at = 0, run = RUN): AbilityTimingInterval[] {
    const surge = CastBehaviours.LaneSurge({ ...NUMBERS, lanes: () => [LANE], ...config });
    return [
        { id: `warn${at}`, start: at, end: at + WARN, abilityPhase: AbilityPhase.Windup, behaviour: surge.warning() },
        { id: `run${at}`, start: at + WARN, end: at + WARN + run, abilityPhase: AbilityPhase.Active, behaviour: surge },
    ];
}

const surgeAbility = (config: Partial<LaneSurgeConfig> = {}, extra: Partial<AbilityDefInput> = {}) =>
    probe(SURGE_ID, surgeIntervals(config), extra);

const setRow = (eng: GameEngine, row: number, fromCol: number, toCol: number): void => {
    for (let col = fromCol; col <= toCol; col++) eng.terrainManager!.grid.set(col, row, TerrainType.Rock);
};

/** Walls along both sides of the lane where the hero stands: there is no way out. */
const boxIn = (eng: GameEngine): void => {
    setRow(eng, 5, 0, 19);
    setRow(eng, 7, 0, 19);
};

function scene(prepare?: (eng: GameEngine) => void): { eng: GameEngine; caster: Unit; hero: Unit } {
    const eng = buildTinyBattleEngine({ gridW: 20, gridH: 12, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engine?.destroy();
    engine = eng;
    prepare?.(eng);
    const caster = createTargetDummyAtWorld(eng, LANE.x0, LANE_Y, { id: 'caster' });
    initializeAbilityRuntimeForUnit(caster);
    eng.addUnit(caster, 'initialGameSpawn');
    const hero = spawnTinyPlayerUnit(eng, { playerId: TINY_BATTLE_PLAYER_ID, ...HERO, abilities: [] });
    return { eng, caster, hero };
}

/** Nothing can push it: it stands in the lane until the surge is over. */
const hold = (hero: Unit): void => { hero.tags = [...hero.tags, UnitTag.CcImmune]; };

function seconds(eng: GameEngine, sec: number, eachTick?: () => void): void {
    for (let i = 0; i < Math.round(sec * 60); i++) {
        resolveParallelOrderPause(eng);
        eng.stepSimulationFixedTicks(1);
        eachTick?.();
    }
}

/** Plays `sec` and notes every loss of health of the unit: when, and how much. */
function hitsOn(eng: GameEngine, unitId: string, sec: number): { at: number; damage: number }[] {
    const hits: { at: number; damage: number }[] = [];
    let hp = eng.getUnit(unitId)!.hp;
    seconds(eng, sec, () => {
        const now = eng.getUnit(unitId)!.hp;
        if (now < hp) hits.push({ at: eng.gameTime, damage: hp - now });
        hp = now;
    });
    return hits;
}

const damages = (hits: readonly { damage: number }[]): number[] => hits.map((h) => h.damage);
const smallestGap = (hits: readonly { at: number }[]): number =>
    Math.min(...hits.slice(1).map((hit, i) => hit.at - hits[i]!.at));

/** The south (1) or north (-1) side of the lane, clear of it by the whole body. */
const isOutOfLane = (unit: Unit, side: 1 | -1): boolean =>
    (unit.y - LANE_Y) * side >= NUMBERS.widthPx / 2 + unit.radius;

function defend(eng: GameEngine, hero: Unit, how: 'dodge' | 'block' | 'braced block'): void {
    const tags = { dodge: ['iframe' as const], block: [], 'braced block': ['juggernaut' as const] }[how];
    const ability = probe(
        `test_lane_surge_${how}`,
        [{ id: 'hold', start: 0, end: 3, abilityPhase: AbilityPhase.Active, tags }],
        how === 'dodge' ? {} : { getBlockingArc: () => ({ arcStartAngle: -Math.PI, arcEndAngle: Math.PI }) },
    );
    executeUnitAbility(hero, ability, [], eng);
}

afterEach(() => {
    engine?.destroy();
    engine = null;
});

describe('CastBehaviours.LaneSurge', () => {
    it('hits a unit in the lane once and throws it out on the side it stands', () => {
        const { eng, caster, hero } = scene();
        executeUnitAbility(caster, surgeAbility(), [], eng);
        expect(hitsOn(eng, hero.id, WARN - 0.05)).toEqual([]);
        expect(damages(hitsOn(eng, hero.id, RUN + 0.2))).toEqual([6]);
        expect(hero.x).toBeCloseTo(HERO.x, 3);
        expect(isOutOfLane(hero, 1)).toBe(true);
    });

    it('does not hit again on the way out, however long the strike pauses are', () => {
        const { eng, caster, hero } = scene();
        executeUnitAbility(caster, surgeAbility({}, { hitImpact: undefined }), [], eng);
        expect(damages(hitsOn(eng, hero.id, WARN + RUN + 0.3))).toEqual([6]);
    });

    it('hits a unit that stays in it again and again, less hard and never too soon', () => {
        const { eng, caster, hero } = scene();
        hold(hero);
        executeUnitAbility(caster, surgeAbility(), [], eng);
        const hits = hitsOn(eng, hero.id, WARN + RUN + 0.2);
        expect(damages(hits).slice(0, 3)).toEqual([6, 3, 3]);
        expect(new Set(damages(hits).slice(1))).toEqual(new Set([3]));
        for (let i = 1; i < hits.length; i++) expect(hits[i]!.at - hits[i - 1]!.at).toBeCloseTo(0.2, 2);
        expect(hero.y).toBeCloseTo(HERO.y, 3);
    });

    it('comes to the far end later, and lets go of the near end first', () => {
        const near = { x: 260, y: LANE_Y };
        const far = { x: 580, y: LANE_Y };
        const spans = [near, far].map((spot) => {
            const { eng, caster, hero } = scene();
            // Enough health to be hit at every tick.
            Object.assign(hero, spot, { maxHp: 1000, hp: 1000 });
            hold(hero);
            executeUnitAbility(caster, surgeAbility({ againEverySec: 0 }), [], eng);
            const hits = hitsOn(eng, hero.id, WARN + RUN + 0.2);
            return { from: hits[0]!.at, to: hits[hits.length - 1]!.at };
        });
        expect(spans[1]!.from).toBeGreaterThan(spans[0]!.from + 0.1);
        expect(spans[1]!.to).toBeGreaterThan(spans[0]!.to + 0.1);
    });

    it('shares one memory between the lanes of a surge', () => {
        const other: SurgeLane = { x0: HERO.x, y0: 60, x1: HERO.x, y1: 460 };
        const { eng, caster, hero } = scene();
        hold(hero);
        executeUnitAbility(caster, surgeAbility({ lanes: () => [LANE, other] }), [], eng);
        const hits = hitsOn(eng, hero.id, WARN + RUN + 0.2);
        expect(damages(hits).filter((d) => d === 6)).toHaveLength(1);
        expect(smallestGap(hits)).toBeGreaterThan(0.19);
    });

    it('shares the time between hits with other surges of a cast, each aimed when its own warning begins and hard at first', () => {
        const { eng, caster, hero } = scene();
        hold(hero);
        const aimedAt: number[] = [];
        const aim = () => { aimedAt.push(eng.gameTime); return [LANE]; };
        const later = 0.6;
        const ability = probe(SURGE_ID, [
            ...surgeIntervals({ id: 'a', lanes: aim }),
            ...surgeIntervals({ id: 'b', lanes: aim }, later),
        ]);
        executeUnitAbility(caster, ability, [], eng);
        const hits = hitsOn(eng, hero.id, later + WARN + RUN + 0.2);
        expect(aimedAt).toHaveLength(2);
        expect(aimedAt[1]! - aimedAt[0]!).toBeCloseTo(later, 1);
        expect(damages(hits)[0]).toBe(6);
        expect(damages(hits).filter((d) => d === 6)).toHaveLength(2);
        expect(damages(hits).filter((d) => d !== 6).every((d) => d === 3)).toBe(true);
        expect(smallestGap(hits)).toBeGreaterThan(0.19);
        // One of them alone is over him for about 0.6 s.
        expect(hits[hits.length - 1]!.at - hits[0]!.at).toBeGreaterThan(0.8);
    });

    it('starts a delayed lane later', () => {
        const delaySec = 0.5;
        const starts = [0, delaySec].map((delay) => {
            const { eng, caster, hero } = scene();
            const run = laneSurgeSeconds(NUMBERS, delaySec);
            const ability = probe(SURGE_ID, surgeIntervals({ lanes: () => [{ ...LANE, delaySec: delay }] }, 0, run));
            executeUnitAbility(caster, ability, [], eng);
            return hitsOn(eng, hero.id, WARN + run + 0.2)[0]!.at;
        });
        expect(starts[1]! - starts[0]!).toBeCloseTo(delaySec, 1);
    });

    it('is stopped by a block, damage and throw', () => {
        for (const how of ['block', 'braced block'] as const) {
            const { eng, caster, hero } = scene();
            defend(eng, hero, how);
            executeUnitAbility(caster, surgeAbility(), [], eng);
            expect(hitsOn(eng, hero.id, WARN + RUN + 0.2)).toEqual([]);
            expect(hero.activeAbilities).toHaveLength(1);
            expect(hero.y).toBeCloseTo(HERO.y, 3);
        }
    });

    it('does not reach whoever is behind a raised shield, only who is beside them', () => {
        // Behind the bearer, and in the same lane on the other side of its middle.
        for (const [y, covered] of [[HERO.y, true], [LANE_Y - 30, false]] as const) {
            for (const shield of [true, false]) {
                const { eng, caster, hero } = scene();
                if (shield) defend(eng, hero, 'block');
                const friend = spawnTinyPlayerUnit(eng, { playerId: 'friend', x: HERO.x + 100, y, abilities: [] });
                executeUnitAbility(caster, surgeAbility(), [], eng);
                expect(hitsOn(eng, friend.id, WARN + RUN + 0.2).length === 0).toBe(shield && covered);
            }
        }
    });

    it('does not touch a dodging unit', () => {
        const { eng, caster, hero } = scene();
        defend(eng, hero, 'dodge');
        executeUnitAbility(caster, surgeAbility(), [], eng);
        expect(hitsOn(eng, hero.id, WARN + RUN + 0.2)).toEqual([]);
        expect(hero.y).toBeCloseTo(HERO.y, 3);
    });

    it('throws to the other side when the near one is walled, and never into a wall', () => {
        const { eng, caster, hero } = scene((e) => setRow(e, 7, 0, 19));
        executeUnitAbility(caster, surgeAbility(), [], eng);
        seconds(eng, WARN + RUN + 0.2, () => {
            expect(eng.terrainManager!.isPassable(hero.x, hero.y)).toBe(true);
        });
        expect(isOutOfLane(hero, -1)).toBe(true);
    });

    it('leaves a unit where it is when both sides are walled', () => {
        const { eng, caster, hero } = scene(boxIn);
        executeUnitAbility(caster, surgeAbility(), [], eng);
        expect(damages(hitsOn(eng, hero.id, WARN + RUN + 0.2)).slice(0, 3)).toEqual([6, 3, 3]);
        expect(hero.y).toBeCloseTo(HERO.y, 3);
    });

    it('does not reach whoever is behind a pillar', () => {
        const { eng, caster, hero } = scene((e) => setRow(e, 6, 11, 11));
        hero.x = 560;
        executeUnitAbility(caster, surgeAbility(), [], eng);
        expect(hitsOn(eng, hero.id, WARN + RUN + 0.2)).toEqual([]);
    });

    it('runs on past a pillar, and hits who is not behind it', () => {
        const { eng, caster, hero } = scene((e) => setRow(e, 6, 11, 11));
        Object.assign(hero, { x: 560, y: LANE_Y + 35 });
        executeUnitAbility(caster, surgeAbility(), [], eng);
        expect(damages(hitsOn(eng, hero.id, WARN + RUN + 0.2))[0]).toBe(6);
    });

    it('stops with its cast', () => {
        for (const at of [WARN / 2, WARN + 0.05]) {
            const { eng, caster, hero } = scene();
            executeUnitAbility(caster, surgeAbility(), [], eng);
            seconds(eng, at);
            interruptUnitAbilities(caster, eng);
            expect(caster.activeAbilities.flatMap(getLaneSurges)).toEqual([]);
            expect(hitsOn(eng, hero.id, WARN + RUN)).toEqual([]);
        }
    });

    it('goes on the same after a checkpoint in the middle of the run', () => {
        const play = (restore: boolean) => {
            const { eng, caster, hero } = scene(boxIn);
            let lane = LANE;
            executeUnitAbility(caster, surgeAbility({ lanes: () => [lane] }), [], eng);
            const before = hitsOn(eng, hero.id, WARN + 0.3);
            // Asked again, it would answer somewhere else.
            lane = { x0: 200, y0: 60, x1: 600, y1: 60 };
            if (!restore) return [...before, ...hitsOn(eng, hero.id, RUN)];
            const json = JSON.parse(JSON.stringify(eng.toJSON()));
            const restored = GameEngine.fromJSON(json, TINY_BATTLE_PLAYER_ID, eng.terrainManager, { inferMissingOrderPause: false });
            const after = hitsOn(restored, hero.id, RUN);
            restored.destroy();
            return [...before, ...after];
        };
        const [whole, restored] = [play(false), play(true)];
        expect(damages(restored)).toEqual(damages(whole));
        restored.forEach((hit, i) => expect(hit.at).toBeCloseTo(whole[i]!.at, 5));
    });
});

describe('a LaneSurge that lingers', () => {
    const LINGER = 1;
    const LIFE = laneSurgeLifeSeconds({ ...NUMBERS, lingerSec: LINGER });
    const lingering = (config: Partial<LaneSurgeConfig> = {}) =>
        probe(SURGE_ID, surgeIntervals({ lingerSec: LINGER, ...config }, 0, laneSurgeSeconds({ ...NUMBERS, lingerSec: LINGER })));

    it('sets the caster free once its front has run out, and lies there by itself', () => {
        const { eng, caster, hero } = scene(boxIn);
        executeUnitAbility(caster, lingering(), [], eng);
        seconds(eng, WARN + NUMBERS.runOutSec + 0.05);
        expect(caster.activeAbilities).toEqual([]);
        const hits = hitsOn(eng, hero.id, LIFE);
        expect(damages(hits).every((d) => d === NUMBERS.damage.next)).toBe(true);
        expect(smallestGap(hits)).toBeGreaterThanOrEqual(NUMBERS.againEverySec - 1e-6);
        // To the end of its stay, and not for ever.
        expect(hits[hits.length - 1]!.at).toBeGreaterThan(WARN + NUMBERS.runOutSec + LINGER - NUMBERS.againEverySec);
        expect(eng.state.laneSurges.isEmpty()).toBe(true);
    });

    it('hits whoever walks into it later, hard at first, and throws them out again', () => {
        const { eng, caster, hero } = scene();
        hero.y = LANE_Y + 150;
        executeUnitAbility(caster, lingering(), [], eng);
        expect(hitsOn(eng, hero.id, WARN + NUMBERS.runOutSec + 0.3)).toEqual([]);
        hero.y = HERO.y;
        expect(damages(hitsOn(eng, hero.id, LIFE))).toEqual([NUMBERS.damage.first]);
        expect(hero.y - LANE_Y).toBeGreaterThan(NUMBERS.widthPx / 2 + hero.radius);
    });

    it('stays when its caster is interrupted after it has started, and never comes when that happens before', () => {
        for (const [at, hurts] of [[WARN / 2, false], [WARN + 0.05, true]] as const) {
            const { eng, caster, hero } = scene();
            executeUnitAbility(caster, lingering(), [], eng);
            seconds(eng, at);
            interruptUnitAbilities(caster, eng);
            expect(hitsOn(eng, hero.id, WARN + LIFE).length > 0).toBe(hurts);
        }
    });

    it('goes on the same after a checkpoint', () => {
        const play = (restore: boolean) => {
            const { eng, caster, hero } = scene(boxIn);
            executeUnitAbility(caster, lingering(), [], eng);
            const before = hitsOn(eng, hero.id, WARN + 0.9);
            if (!restore) return [...before, ...hitsOn(eng, hero.id, LIFE)];
            const json = JSON.parse(JSON.stringify(eng.toJSON()));
            const restored = GameEngine.fromJSON(json, TINY_BATTLE_PLAYER_ID, eng.terrainManager, { inferMissingOrderPause: false });
            const after = hitsOn(restored, hero.id, LIFE);
            restored.destroy();
            return [...before, ...after];
        };
        const [whole, restored] = [play(false), play(true)];
        expect(whole.length).toBeGreaterThan(5);
        expect(damages(restored)).toEqual(damages(whole));
        restored.forEach((hit, i) => expect(hit.at).toBeCloseTo(whole[i]!.at, 5));
    });
});

describe('a LaneSurge that breaks rock', () => {
    const ROW = 6;
    const PILLAR = 12;
    /** Right behind the pillar, and beside the lane. */
    const SPARED = [[PILLAR + 1, ROW], [PILLAR, ROW + 3]] as const;
    const LINGER = 1;

    /** Health of the pillar, and whether all that is not in the way still stands. */
    function play({ type = TerrainType.Rock, lingers = true, breaksRock = true, restoreAt }: { type?: TerrainType; lingers?: boolean; breaksRock?: boolean; restoreAt?: number } = {}) {
        const { eng, caster } = scene((e) => {
            e.terrainManager!.grid.set(PILLAR, ROW, type);
            for (const [col, row] of SPARED) e.terrainManager!.grid.set(col, row, TerrainType.Rock);
        });
        const course = { ...NUMBERS, lingerSec: lingers ? LINGER : 0 };
        executeUnitAbility(caster, probe(SURGE_ID, surgeIntervals({ ...course, breaksRock }, 0, laneSurgeSeconds(course))), [], eng);
        let now = eng;
        const total = Math.ceil((WARN + laneSurgeLifeSeconds(course) + 0.1) * 60);
        const health: number[] = [];
        for (let i = 0; i < total; i++) {
            if (restoreAt !== undefined && i === Math.round(restoreAt * 60)) {
                now = GameEngine.fromJSON(JSON.parse(JSON.stringify(eng.toJSON())), TINY_BATTLE_PLAYER_ID, eng.terrainManager, { inferMissingOrderPause: false });
            }
            seconds(now, 1 / 60);
            health.push(now.terrainManager!.getRockHealth(PILLAR, ROW));
        }
        const spared = SPARED.every(([col, row]) => now.terrainManager!.getRockHealth(col, row) === now.terrainManager!.getRockMaxHealth(col, row) && !now.terrainManager!.isPassable((col + 0.5) * 40, (row + 0.5) * 40));
        if (now !== eng) now.destroy();
        return { health, spared };
    }

    it.each([true, false])('wears down what is in its way bit by bit, and nothing else (lingers: %s)', (lingers) => {
        const { health, spared } = play({ lingers });
        const full = health[0]!;
        expect(full).toBeGreaterThan(0);
        // It is there until the surge is about to go, and loses a little at a time.
        const lay = health.filter((h) => h < full && h > 0);
        expect(lay.length / 60).toBeGreaterThan(lingers ? LINGER : 0.2);
        health.slice(1).forEach((h, i) => expect(h).toBeLessThanOrEqual(health[i]!));
        expect(health[Math.floor(health.length / 2)]).toBeGreaterThan(0);
        expect(health[health.length - 1]).toBe(0);
        expect(spared).toBe(true);
    });

    it('leaves Brick alone, and everything when it is not told to', () => {
        for (const setup of [{ type: TerrainType.Brick }, { breaksRock: false }]) {
            const { health } = play(setup);
            expect(health[0]).toBeGreaterThan(0);
            expect(new Set(health).size).toBe(1);
        }
    });

    it('goes on the same after a checkpoint', () => {
        const whole = play().health;
        play({ restoreAt: WARN + 0.9 }).health.forEach((h, i) => expect(h).toBeCloseTo(whole[i]!, 5));
    });
});

describe('laneAcrossMap', () => {
    it('ends at the edge of the map in every direction', () => {
        const { eng } = scene();
        const { worldWidth, worldHeight } = eng.terrainManager!.grid;
        for (let i = 0; i < 8; i++) {
            const { x1, y1 } = laneAcrossMap(eng, { x: 200, y: 260 }, (i * Math.PI) / 4);
            const gaps = [x1, y1, worldWidth - x1, worldHeight - y1];
            expect(Math.min(...gaps)).toBeCloseTo(0, 5);
        }
    });
});

describe('drawing a LaneSurge', () => {
    function warningOf(eng: GameEngine, caster: Unit): { x: number; y: number }[] {
        const points: { x: number; y: number }[] = [];
        const gr: IAbilityPreviewGraphics = {
            clear: () => undefined,
            moveTo: (x, y) => { points.push({ x, y }); },
            lineTo: (x, y) => { points.push({ x, y }); },
            circle: () => undefined,
            fill: () => undefined,
            stroke: () => undefined,
        };
        for (const active of caster.activeAbilities) {
            renderLaneSurgeTelegraph(gr, caster, active, localNow(caster, eng.gameTime), eng);
        }
        return points;
    }

    it('warns of the whole lane, but not of what is behind a pillar, until it runs', () => {
        const { eng, caster } = scene((e) => setRow(e, 6, 11, 11));
        executeUnitAbility(caster, surgeAbility(), [], eng);
        seconds(eng, WARN / 2);
        const warning = warningOf(eng, caster);
        const xs = warning.map((p) => p.x);
        expect(Math.min(...xs)).toBeCloseTo(LANE.x0, 3);
        expect(Math.max(...xs)).toBeCloseTo(LANE.x1, 3);
        const atPillar = Math.max(...warning.filter((p) => Math.abs(p.y - LANE_Y) < 12).map((p) => p.x));
        expect(atPillar).toBeLessThanOrEqual(440);
        expect(atPillar).toBeGreaterThan(430);
        seconds(eng, WARN / 2 + 0.1);
        expect(warningOf(eng, caster)).toEqual([]);
    });

    it('keeps the warning of a delayed lane up until that one runs', () => {
        const { eng, caster } = scene();
        const run = laneSurgeSeconds(NUMBERS, 0.4);
        const lanes = () => [LANE, { x0: 200, y0: 60, x1: 600, y1: 60, delaySec: 0.4 }];
        executeUnitAbility(caster, probe(SURGE_ID, surgeIntervals({ lanes }, 0, run)), [], eng);
        seconds(eng, WARN + 0.2);
        const ys = warningOf(eng, caster).map((p) => p.y);
        expect(ys.length).toBeGreaterThan(0);
        expect(Math.max(...ys)).toBeLessThan(LANE_Y - NUMBERS.widthPx / 2);
        seconds(eng, 0.3);
        expect(warningOf(eng, caster)).toEqual([]);
    });

    it('says where front and tail are while it runs, and only then', () => {
        const { eng, caster } = scene();
        executeUnitAbility(caster, surgeAbility(), [], eng);
        const live = () => caster.activeAbilities.flatMap(getLaneSurges);
        seconds(eng, WARN / 2);
        expect(live()).toEqual([]);
        seconds(eng, WARN / 2 + 0.1);
        const early = live()[0]!;
        expect(early.widthPx).toBe(NUMBERS.widthPx);
        expect(early.lanes[0]).toMatchObject({ x0: LANE.x0, x1: LANE.x1, tail: 0 });
        expect(early.lanes[0]!.front).toBeGreaterThan(0);
        expect(early.lanes[0]!.front).toBeLessThan(1);
        seconds(eng, 0.6);
        const late = live()[0]!.lanes[0]!;
        expect(late.front).toBe(1);
        expect(late.tail).toBeGreaterThan(0);
        expect(late.tail).toBeLessThan(1);
        seconds(eng, RUN);
        expect(live()).toEqual([]);
    });
});
