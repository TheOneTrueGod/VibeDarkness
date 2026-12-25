/**
 * Arena fire director on a real GameEngine. Most tests move world time by hand and tick only the directors, so the
 * heroes stand where they are put and every announced shot can be read off; the ones about arrows in the air run
 * whole engine ticks.
 */
import { afterEach, describe, expect, it } from 'vitest';
// First, so the ability registry is whole before anything imports a card's constants (see courtCrystalDirectors.test).
import { GameEngine } from '../../GameEngine';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { registerAbilityForTest } from '../../../abilities/AbilityRegistry';
import { defineAbility } from '../../../abilities/defineAbility';
import { createDirectionalBlockingArc } from '../../../abilities/shieldHelpers';
import { strikeShapesTouch, type Point } from '../../../abilities/strikeShapes';
import {
    YARD_ARROW,
    YARD_ARROW_ID,
    YARD_LOB,
    YARD_LOB_ID,
} from '../../../card_defs/19_enemy_jailor/jailorConstants';
import { CELL_SIZE, TerrainGrid } from '../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../terrain/TerrainManager';
import { TerrainType } from '../../../terrain/TerrainType';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import { getClosingArea } from '../../arenas/closingAreaView';
import { getBattleVariable, setBattleVariable } from '../../battleVariables';
import { FIXED_DT } from '../../gameConstants';
import { resetGameObjectIdCounter } from '../../GameObject';
import { createUnitFromSpawnConfig } from '../../units';
import type { Unit } from '../../units/Unit';
import type { ClosingAreaDirectorConfig } from '../closingArea/closingAreaDirector';
import {
    ARENA_FIRE_DIRECTOR,
    type ArenaFireDirectorConfig,
    type ArenaFireState,
    type ArenaShot,
} from './arenaFireDirector';

const AREA_ID = 'yard';
const FIRE_ID = 'fire';
const OWNER = 'target_dummy';
const TILES = 20;
/** Tiles of ground left outside the area on every side. */
const MARGIN = 2;
const HP = 1000;
const CENTRE = (MARGIN + TILES / 2) * CELL_SIZE;
const QUIET_SEC = 2;
const TEST_SHIELD_ID = 'arena_fire_test_shield';

const CONFIG: ArenaFireDirectorConfig = {
    type: 'arenaFire',
    id: FIRE_ID,
    areaId: AREA_ID,
    ownerCharacterId: OWNER,
    // No heat: the walls only do what a test asks of them.
    heatStages: [],
    extraHeroRate: 0.5,
    arrow: { abilityId: YARD_ARROW_ID, ...YARD_ARROW },
    lob: { abilityId: YARD_LOB_ID, ...YARD_LOB },
};

const heatOf = (heat: number): Partial<ArenaFireDirectorConfig> => ({ heatStages: [{ healthBelow: 1, heat }] });

type ArrowShot = Extract<ArenaShot, { kind: 'arrow' }>;
const isArrow = (shot: ArenaShot): shot is ArrowShot => shot.kind === 'arrow';

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

interface Setup {
    fire?: Partial<ArenaFireDirectorConfig>;
    area?: Partial<ClosingAreaDirectorConfig>;
    heroes?: readonly Point[];
    ownerAt?: Point;
    seed?: number;
}

interface Yard {
    engine: GameEngine;
    owner: Unit;
    heroes: Unit[];
    hero: Unit;
    state: ArenaFireState;
}

function makeYard({ fire, area, heroes: spots = [{ x: CENTRE, y: CENTRE }], ownerAt, seed = 11 }: Setup = {}): Yard {
    resetGameObjectIdCounter(1);
    const engine = new GameEngine();
    engines.push(engine);
    const side = TILES + MARGIN * 2;
    engine.prepareForNewGame({
        localPlayerId: 'p1',
        randomSeed: seed,
        terrainManager: new TerrainManager(new TerrainGrid(side, side, CELL_SIZE, TerrainType.Grass)),
        aiControllerId: null,
    });
    engine.setMissionLightConfig(false, 0);
    const add = (config: Parameters<typeof createUnitFromSpawnConfig>[0]): Unit => {
        const unit = createUnitFromSpawnConfig(config, engine.eventBus, engine);
        engine.addUnit(unit, 'initialGameSpawn');
        return unit;
    };
    const owner = add({
        characterId: OWNER,
        name: 'Owner',
        hp: HP,
        ...(ownerAt ?? { x: CENTRE, y: CENTRE - 4 * CELL_SIZE }),
        teamId: 'enemy',
        ownerId: 'ai',
        abilities: [],
        unitAITreeId: 'static_test_no_ai',
    });
    const heroes = spots.map((at, i) =>
        add({ characterId: 'player', name: `P${i + 1}`, hp: HP, ...at, teamId: 'player', ownerId: `p${i + 1}`, abilities: [] }),
    );
    engine.directorManager.add({
        type: 'closingArea',
        id: AREA_ID,
        area: { col: MARGIN, row: MARGIN, cols: TILES, rows: TILES },
        ownerCharacterId: OWNER,
        steps: [],
        closeSeconds: 1,
        sealTerrain: TerrainType.SealedFloor,
        ...area,
    } satisfies ClosingAreaDirectorConfig);
    engine.directorManager.add({ ...CONFIG, ...fire });
    return { engine, owner, heroes, hero: heroes[0]!, state: fireState(engine) };
}

function fireState(engine: GameEngine): ArenaFireState {
    return engine.directorManager.getState(FIRE_ID, ARENA_FIRE_DIRECTOR)!;
}

/** Tick only the directors for `seconds` of world time. */
function advance(engine: GameEngine, seconds: number, beforeTick?: () => void): void {
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i++) {
        beforeTick?.();
        engine.gameTime += FIXED_DT;
        engine.directorManager.tick(FIXED_DT);
    }
}

/** Like `advance`, and returns every shot announced meanwhile, in order. */
function record(engine: GameEngine, seconds: number): ArenaShot[] {
    const shots: ArenaShot[] = [];
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i++) {
        advance(engine, FIXED_DT);
        shots.push(...structuredClone(fireState(engine).shots.filter((s) => s.announcedAt === engine.gameTime)));
    }
    return shots;
}

/** Whole engine ticks until `done`, for at most `seconds`. */
function stepUntil(engine: GameEngine, done: () => boolean, seconds: number): void {
    for (let i = 0; i < seconds / FIXED_DT && !done(); i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
    }
    expect(done()).toBe(true);
}

/** How far a point is from the line an arrow flies along. */
function offLine(shot: ArrowShot, p: Point): number {
    return Math.abs((p.x - shot.x) * Math.sin(shot.angle) - (p.y - shot.y) * Math.cos(shot.angle));
}

function lobAt(engine: GameEngine, at: Point, inSec = 0.5): void {
    const now = engine.gameTime;
    fireState(engine).shots.push({ kind: 'lob', x: at.x, y: at.y, r: YARD_LOB.radius, announcedAt: now, firesAt: now + inSec });
}

describe('Arena fire: cadence', () => {
    it('announces the same shots in the same order from the same seed', () => {
        const run = (seed: number) => record(makeYard({ fire: heatOf(0.85), seed }).engine, 20);
        const first = run(11);
        expect(first.some(isArrow)).toBe(true);
        expect(first.every(isArrow)).toBe(false);
        expect(run(11)).toEqual(first);
        expect(run(12)).not.toEqual(first);
    });

    it('stays quiet for the first two seconds', () => {
        const { engine } = makeYard({ fire: heatOf(0.85) });
        expect(record(engine, QUIET_SEC - 0.1)).toEqual([]);
        expect(record(engine, 5).length).toBeGreaterThan(0);
    });

    it('shoots more the hotter it is, the more marks there are and the more heroes there are', () => {
        const minute = (setup: Setup, marks = 0): number => {
            const { engine } = makeYard(setup);
            setBattleVariable(engine, 'marks', marks);
            return record(engine, 60).length;
        };
        const tally = { variable: 'marks', heatPer: 0.08, full: 5, volleys: 5, volleySeconds: 3 };
        const mild = minute({ fire: { ...heatOf(0.2), tally } });
        const warm = minute({ fire: { ...heatOf(0.5), tally } });
        const hot = minute({ fire: { ...heatOf(0.85), tally } });
        expect(mild).toBeGreaterThan(0);
        expect(warm).toBeGreaterThan(mild);
        expect(hot).toBeGreaterThan(warm);
        expect(minute({ fire: { ...heatOf(0.2), tally } }, 4)).toBeGreaterThan(mild);
        const pair = [
            { x: CENTRE - 100, y: CENTRE },
            { x: CENTRE + 100, y: CENTRE },
        ];
        expect(minute({ fire: { ...heatOf(0.2), tally }, heroes: pair })).toBeGreaterThan(mild);
    });

    it('takes the last heat stage the owner has reached', () => {
        const stages = [
            { healthBelow: 1, heat: 0 },
            { healthBelow: 0.5, heat: 0.85 },
        ];
        const { engine, owner } = makeYard({ fire: { heatStages: stages } });
        expect(record(engine, 20)).toEqual([]);
        owner.hp = HP / 2;
        expect(record(engine, 20).length).toBeGreaterThan(0);
    });

    it('stands still while world time does', () => {
        const { engine, state } = makeYard({ fire: heatOf(0.85) });
        advance(engine, 5);
        const before = structuredClone(state);
        for (let i = 0; i < 300; i++) engine.directorManager.tick(0);
        expect(state).toEqual(before);
    });
});

describe('Arena fire: arrows', () => {
    it('fires on time and hits a hero who stays on the line', () => {
        const { engine, hero, state } = makeYard({ fire: heatOf(0.2) });
        stepUntil(engine, () => state.shots.length > 0, 10);
        const shot = state.shots[0]!;
        expect(isArrow(shot) && offLine(shot, hero)).toBeCloseTo(0);
        expect(shot.firesAt).toBeCloseTo(shot.announcedAt + YARD_ARROW.warnSec);

        stepUntil(engine, () => engine.projectiles.length > 0, 2);
        expect(Math.abs(engine.gameTime - shot.firesAt)).toBeLessThan(FIXED_DT * 1.5);
        expect(hero.hp).toBe(HP);
        stepUntil(engine, () => hero.hp < HP, 4);
        expect(hero.hp).toBe(HP - YARD_ARROW.damage);
    });

    it('stops at the far bars when it hits nobody', () => {
        const { engine, state } = makeYard();
        const { rect } = getClosingArea(engine, AREA_ID)!;
        const at = { x: rect.x + 6, y: rect.y + CELL_SIZE };
        state.shots.push({ kind: 'arrow', ...at, angle: 0, announcedAt: 0, firesAt: 0 });
        stepUntil(engine, () => engine.projectiles.length > 0, 1);
        const bolt = engine.projectiles[0]!;
        stepUntil(engine, () => !bolt.active, rect.w / YARD_ARROW.speed + 1);
        expect(bolt.x).toBeCloseTo(rect.x + rect.w, 0);
        expect(bolt.y).toBeCloseTo(at.y, 0);
    });

    it('aims some arrows at a walking hero and some ahead of them', () => {
        const { engine, hero, state } = makeYard({ fire: heatOf(0.2) });
        let step = hero.speed * 0.5 * FIXED_DT;
        let behind = 0;
        let ahead = 0;
        let straight = 0;
        for (let i = 0; i < 90 / FIXED_DT; i++) {
            if (Math.abs(hero.x + step - CENTRE) > 3 * CELL_SIZE) step = -step;
            advance(engine, FIXED_DT, () => {
                hero.x += step;
            });
            for (const shot of state.shots.filter(isArrow)) {
                if (shot.announcedAt !== engine.gameTime) continue;
                // Where the arrow's line crosses the path the hero is walking along.
                const crossing = shot.x + (hero.y - shot.y) / Math.tan(shot.angle);
                const lead = (crossing - hero.x) * Math.sign(step);
                if (Math.abs(lead) < 0.5) straight++;
                else if (lead > 0) ahead++;
                else behind++;
            }
        }
        expect(straight).toBeGreaterThan(0);
        expect(ahead).toBeGreaterThan(0);
        expect(behind).toBe(0);
    });

    it('keeps its line but starts from the bars where they are when a side moves in', () => {
        const { engine, owner, state } = makeYard({
            fire: { ...heatOf(0.2), arrow: { ...CONFIG.arrow, warnSec: 5 } },
            area: { steps: [{ healthBelow: 0.5, insetTiles: 2 }] },
        });
        while (state.shots.length === 0) advance(engine, FIXED_DT);
        const before = { ...(state.shots[0] as ArrowShot) };
        owner.hp = HP * 0.4;
        advance(engine, 1.5);
        const { rect, startRect } = getClosingArea(engine, AREA_ID)!;
        expect(rect.w).toBeLessThan(startRect.w);

        const after = state.shots[0] as ArrowShot;
        expect(after.announcedAt).toBe(before.announcedAt);
        expect(after.angle).toBe(before.angle);
        expect(offLine(before, after)).toBeCloseTo(0);
        const depth = Math.min(after.x - rect.x, rect.x + rect.w - after.x, after.y - rect.y, rect.y + rect.h - after.y);
        expect(depth).toBeGreaterThan(0);
        expect(depth).toBeLessThan(CELL_SIZE / 2);
    });
});

describe('Arena fire: lobs', () => {
    it('hits everybody its circle touches, once, and nobody beside it', () => {
        const at = { x: CENTRE, y: CENTRE };
        const { engine, heroes } = makeYard({ heroes: [at, at, at] });
        const [middle, edge, beside] = heroes as [Unit, Unit, Unit];
        edge.x += YARD_LOB.radius + edge.radius - 2;
        beside.x -= YARD_LOB.radius + beside.radius + 2;
        lobAt(engine, at, 0.5);
        advance(engine, 0.4);
        expect(middle.hp).toBe(HP);
        advance(engine, 1);
        expect(middle.hp).toBe(HP - YARD_LOB.damage);
        expect(edge.hp).toBe(HP - YARD_LOB.damage);
        expect(beside.hp).toBe(HP);
    });

    it('is blocked by a shield held towards the middle of the circle', () => {
        registerAbilityForTest(
            defineAbility({
                id: TEST_SHIELD_ID,
                name: 'Test Shield',
                image: '',
                resourceCost: null,
                rechargeTurns: 0,
                prefireTime: 0,
                abilityTimings: [{ id: 'hold', start: 0, end: 60, abilityPhase: AbilityPhase.Active }],
                targets: [],
                getRange: () => null,
                getBlockingArc: createDirectionalBlockingArc({ blockDuration: 60 }),
                getTooltipText: () => ['Blocks'],
            }),
        );
        const hpWithShieldTowards = (dx: number): number => {
            const { engine, hero } = makeYard();
            const aim = { x: hero.x + dx, y: hero.y };
            hero.activeAbilities.push({
                abilityId: TEST_SHIELD_ID,
                startTime: hero.localTime,
                targets: [{ type: 'pixel', position: aim }],
            });
            lobAt(engine, { x: hero.x + 30, y: hero.y });
            advance(engine, 1);
            return hero.hp;
        };
        expect(hpWithShieldTowards(100)).toBe(HP);
        expect(hpWithShieldTowards(-100)).toBe(HP - YARD_LOB.damage);
    });

    it('lands inside the bars, however close to them its hero is', () => {
        const corner = (MARGIN + 0.5) * CELL_SIZE;
        const { engine } = makeYard({ fire: heatOf(0.85), heroes: [{ x: corner, y: corner }] });
        const { rect } = getClosingArea(engine, AREA_ID)!;
        const lobs = record(engine, 60).filter((s) => !isArrow(s));
        expect(lobs.length).toBeGreaterThan(0);
        for (const { x, y } of lobs) {
            expect(x).toBeGreaterThan(rect.x);
            expect(y).toBeGreaterThan(rect.y);
        }
    });
});

describe('Arena fire: company', () => {
    const company = { abilityIds: ['big_attack'], healthBelow: 0.85, delaySec: 0.3 };

    function cast(owner: Unit, startTime: number, target: Unit, abilityId = 'big_attack'): void {
        owner.activeAbilities = [{ abilityId, startTime, targets: [{ type: 'unit', unitId: target.id }] }];
    }

    it('sends one light shot with each big attack: a lob behind its hero, then an arrow', () => {
        const { engine, owner, heroes } = makeYard({
            fire: { company },
            heroes: [
                { x: CENTRE - 200, y: CENTRE },
                { x: CENTRE + 100, y: CENTRE + 60 },
            ],
        });
        const marked = heroes[1]!;
        owner.hp = HP * 0.8;
        advance(engine, QUIET_SEC);

        cast(owner, 2, marked);
        const castAt = engine.gameTime;
        const [lob, ...more] = record(engine, 3);
        expect(more).toEqual([]);
        expect(lob).toMatchObject({ kind: 'lob' });
        expect(lob!.announcedAt - castAt).toBeCloseTo(company.delaySec, 1);
        // On the far side of the hero, clear of where they stand.
        const away = { x: marked.x - owner.x, y: marked.y - owner.y };
        expect((lob!.x - marked.x) * away.x + (lob!.y - marked.y) * away.y).toBeGreaterThan(0);
        expect(Math.hypot(lob!.x - marked.x, lob!.y - marked.y)).toBeLessThan(2 * YARD_LOB.radius);
        expect(strikeShapesTouch([{ kind: 'circle', x: lob!.x, y: lob!.y, r: YARD_LOB.radius }], marked)).toBe(false);

        cast(owner, 5, marked);
        const second = record(engine, 3);
        expect(second).toHaveLength(1);
        const arrow = second[0]!;
        expect(isArrow(arrow) && offLine(arrow, marked)).toBeCloseTo(0);
    });

    it('leaves other attacks alone, and every attack while the owner is still healthy', () => {
        const { engine, owner, hero } = makeYard({ fire: { company } });
        advance(engine, QUIET_SEC);
        cast(owner, 2, hero);
        expect(record(engine, 2)).toEqual([]);
        // Crossing the line halfway through a cast does not join it late.
        owner.hp = HP * 0.8;
        expect(record(engine, 2)).toEqual([]);
        cast(owner, 6, hero, 'small_attack');
        expect(record(engine, 2)).toEqual([]);
    });
});

describe('Arena fire: tally', () => {
    it('wipes a full tally and pays it out in rows with room for the hero', () => {
        const tally = { variable: 'marks', heatPer: 0, full: 3, volleys: 5, volleySeconds: 3 };
        const { engine, hero } = makeYard({ fire: { tally } });
        advance(engine, QUIET_SEC);
        setBattleVariable(engine, tally.variable, tally.full - 1);
        expect(record(engine, 2)).toEqual([]);

        setBattleVariable(engine, tally.variable, tally.full);
        const from = engine.gameTime;
        const shots = record(engine, tally.volleySeconds + 0.1).filter(isArrow);
        expect(getBattleVariable(engine, tally.variable)).toBe(0);
        const times = [...new Set(shots.map((s) => s.announcedAt))];
        expect(times).toHaveLength(tally.volleys);
        expect(times[times.length - 1]! - from).toBeCloseTo(tally.volleySeconds, 1);

        const rows = times.map((t) => shots.filter((s) => s.announcedAt === t));
        rows.forEach((row, i) => {
            expect(row).toHaveLength(4);
            expect(new Set(row.map((s) => s.angle)).size).toBe(1);
            if (i > 0) expect(row[0]!.angle).not.toBe(rows[i - 1]![0]!.angle);
            for (const shot of row) expect(offLine(shot, hero)).toBeGreaterThan(hero.radius + YARD_ARROW.radius);
        });
        expect(record(engine, 5)).toEqual([]);
    });
});

describe('Arena fire: the end, and checkpoints', () => {
    it('drops every announced shot when the owner dies, and stays silent', () => {
        const { engine, owner, hero, state } = makeYard({ fire: heatOf(0.85) });
        advance(engine, 5);
        lobAt(engine, hero);
        const hp = hero.hp;
        const inTheAir = engine.projectiles.length;
        owner.hp = 0;
        expect(record(engine, 20)).toEqual([]);
        expect(state.shots).toEqual([]);
        expect(engine.projectiles).toHaveLength(inTheAir);
        expect(hero.hp).toBe(hp);
    });

    it('carries on the same from a checkpoint', () => {
        const { engine, owner } = makeYard({ fire: heatOf(0.85) });
        owner.hp = HP * 0.8;
        advance(engine, 8);
        const saved = JSON.parse(JSON.stringify(engine.directorManager.toJSON())) as ReturnType<
            typeof engine.directorManager.toJSON
        >;
        const { gameTime, randomSeed } = engine;
        const first = record(engine, 15);
        expect(first.length).toBeGreaterThan(0);

        engine.gameTime = gameTime;
        engine.randomSeed = randomSeed;
        engine.directorManager.restoreFromJSON(saved);
        expect(engine.directorManager.toJSON()).toEqual(saved);
        expect(record(engine, 15)).toEqual(first);
    });
});
