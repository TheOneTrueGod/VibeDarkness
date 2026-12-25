/**
 * CastBehaviours.ShapeStrike on a tiny engine: lands once when its window closes, tells hits, blocks and dodges
 * apart, tracks only when asked, never lands after an interrupt, and keeps its area through a checkpoint. Plus the
 * telegraph drawn from the same shapes.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { IAbilityPreviewGraphics } from '../Ability';
import { registerAbilityForTest } from '../AbilityRegistry';
import { AbilityPhase, type AbilityTimingInterval } from '../abilityTimings';
import { initializeAbilityRuntimeForUnit } from '../abilityUses';
import type { CastBehaviourBaseContext } from '../castBehaviourTypes';
import { defineAbility, type AbilityDefInput } from '../defineAbility';
import type { StrikeShape } from '../strikeShapes';
import { CastBehaviours } from './index';
import { renderShapeStrikeTelegraph, type ShapeStrikeConfig, type ShapeStrikeResult } from './ShapeStrikeBehaviour';
import { closingAreaRect } from '../../game/arenas/closingAreaView';
import { GameEngine } from '../../game/GameEngine';
import { localNow } from '../../game/time/actorClock';
import type { Unit } from '../../game/units/Unit';
import { executeUnitAbility, interruptUnitAbilities } from '../../game/units/unitAbilityLifecycle';
import { TerrainType } from '../../terrain/TerrainType';
import { createTargetDummyAtWorld } from '../../testing/fixtures/targetDummies';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../testing/runner/SimulationRunner';

const STRIKE_ID = 'test_shape_strike';
const DAMAGE = 10;
const WINDOW = 0.5;
/** The caster stands west of the hero. */
const CASTER = { x: 200, y: 240 };
const HERO = { x: 400, y: 240 };

const onHero: StrikeShape = { kind: 'circle', ...HERO, r: 50 };

let engine: GameEngine | null = null;
let results: ShapeStrikeResult[] = [];

const ids = (units: readonly Unit[]) => units.map((u) => u.id);

function probe(id: string, abilityTimings: AbilityTimingInterval[], extra: Partial<AbilityDefInput> = {}) {
    const ability = defineAbility({
        id,
        name: id,
        image: '',
        resourceCost: null,
        rechargeTurns: 0,
        prefireTime: WINDOW,
        targets: [],
        abilityTimings,
        getTooltipText: () => [id],
        getRange: () => ({ minRange: 0, maxRange: 1000 }),
        ...extra,
    });
    registerAbilityForTest(ability);
    return ability;
}

const strikeOn = (config: ShapeStrikeConfig) =>
    CastBehaviours.ShapeStrike(config).withOnLand((_ctx, result) => { results.push(result); });

/** An ability that is one strike, landing at `WINDOW`, with a cooldown after it. */
function strikeAbility(config: Partial<ShapeStrikeConfig> = {}) {
    return probe(STRIKE_ID, [
        {
            id: 'windup',
            start: 0,
            end: WINDOW,
            abilityPhase: AbilityPhase.Windup,
            behaviour: strikeOn({ damage: DAMAGE, shapes: () => [onHero], ...config }),
        },
        { id: 'cooldown', start: WINDOW, end: WINDOW + 0.5, abilityPhase: AbilityPhase.Cooldown },
    ]);
}

function scene(): { eng: GameEngine; caster: Unit; hero: Unit } {
    const eng = buildTinyBattleEngine({ gridW: 20, gridH: 12, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engine?.destroy();
    engine = eng;
    results = [];
    const caster = createTargetDummyAtWorld(eng, CASTER.x, CASTER.y, { id: 'caster' });
    initializeAbilityRuntimeForUnit(caster);
    eng.addUnit(caster, 'initialGameSpawn');
    const hero = spawnTinyPlayerUnit(eng, { playerId: TINY_BATTLE_PLAYER_ID, ...HERO, abilities: [] });
    return { eng, caster, hero };
}

function seconds(eng: GameEngine, sec: number): void {
    for (let i = 0; i < Math.round(sec * 60); i++) {
        resolveParallelOrderPause(eng);
        eng.stepSimulationFixedTicks(1);
    }
}

/** A cast that keeps the hero safe one way or the other for longer than the strike's window. */
function defend(eng: GameEngine, hero: Unit, how: 'dodge' | 'block', arc: [number, number] = [-Math.PI, Math.PI]): void {
    const ability = probe(
        `test_shape_strike_${how}`,
        [{ id: how, start: 0, end: 3, abilityPhase: AbilityPhase.Active, ...(how === 'dodge' ? { tags: ['iframe' as const] } : {}) }],
        how === 'block' ? { getBlockingArc: () => ({ arcStartAngle: arc[0], arcEndAngle: arc[1] }) } : {},
    );
    executeUnitAbility(hero, ability, [], eng);
}

afterEach(() => {
    engine?.destroy();
    engine = null;
});

describe('CastBehaviours.ShapeStrike', () => {
    it('lands once, when its window closes, on a unit two shapes cover, and not on one outside', () => {
        const { eng, caster, hero } = scene();
        const outside = spawnTinyPlayerUnit(eng, { playerId: 'tiny_p2', x: 640, y: 240, abilities: [] });
        const lane: StrikeShape = { kind: 'lane', x0: 300, y0: 240, x1: 500, y1: 240, width: 40 };
        executeUnitAbility(caster, strikeAbility({ shapes: () => [onHero, lane] }), [], eng);
        const heroHp = hero.hp;

        seconds(eng, WINDOW - 0.05);
        expect(results).toHaveLength(0);
        expect(hero.hp).toBe(heroHp);

        seconds(eng, 0.6);
        expect(results).toHaveLength(1);
        expect(ids(results[0]!.hit)).toEqual([hero.id]);
        expect(ids(results[0]!.touched)).toEqual([hero.id]);
        expect(hero.hp).toBe(heroHp - DAMAGE);
        expect(outside.hp).toBe(outside.maxHp);
    });

    it('reports a blocked hit as touched, and a dodged one as neither', () => {
        for (const how of ['block', 'dodge'] as const) {
            const { eng, caster, hero } = scene();
            defend(eng, hero, how);
            executeUnitAbility(caster, strikeAbility(), [], eng);
            seconds(eng, WINDOW + 0.1);
            expect(results).toHaveLength(1);
            expect(results[0]!.hit).toEqual([]);
            expect(ids(results[0]!.touched)).toEqual(how === 'block' ? [hero.id] : []);
            expect(hero.hp).toBe(hero.maxHp);
        }
    });

    it('goes through a block with beatsBlocks, but not through a dodge', () => {
        for (const how of ['block', 'dodge'] as const) {
            const { eng, caster, hero } = scene();
            defend(eng, hero, how);
            executeUnitAbility(caster, strikeAbility({ beatsBlocks: true }), [], eng);
            seconds(eng, WINDOW + 0.1);
            expect(ids(results[0]!.hit)).toEqual(how === 'block' ? [hero.id] : []);
        }
    });

    it('is blocked by facing the caster, or the shape with blockFrom', () => {
        // The hero's shield covers the east only: the caster is west of the hero, the shape's middle east.
        const eastOfHero: StrikeShape = { kind: 'circle', x: HERO.x + 40, y: HERO.y, r: 50 };
        for (const blockFrom of ['caster', 'shape'] as const) {
            const { eng, caster, hero } = scene();
            defend(eng, hero, 'block', [-Math.PI / 4, Math.PI / 4]);
            executeUnitAbility(caster, strikeAbility({ shapes: () => [eastOfHero], blockFrom }), [], eng);
            seconds(eng, WINDOW + 0.1);
            expect(ids(results[0]!.touched)).toEqual([hero.id]);
            expect(ids(results[0]!.hit)).toEqual(blockFrom === 'caster' ? [hero.id] : []);
        }
    });

    it('follows its target with tracking, and stays where the window opened without', () => {
        for (const tracking of [true, false]) {
            const { eng, caster, hero } = scene();
            const underHero = (ctx: CastBehaviourBaseContext): StrikeShape[] => {
                const target = ctx.engine.getUnit(hero.id)!;
                return [{ kind: 'circle', x: target.x, y: target.y, r: 30 }];
            };
            executeUnitAbility(caster, strikeAbility({ shapes: underHero, tracking }), [], eng);
            seconds(eng, WINDOW / 2);
            hero.x += 200;
            seconds(eng, WINDOW / 2 + 0.1);
            expect(results).toHaveLength(1);
            expect(ids(results[0]!.hit)).toEqual(tracking ? [hero.id] : []);
        }
    });

    it('counts only the given share of a body', () => {
        for (const bodyShare of [1, 0]) {
            const { eng, caster, hero } = scene();
            // The hero's edge is 5 px inside, the centre is not.
            const beside: StrikeShape = { kind: 'circle', x: HERO.x, y: HERO.y + 40 + hero.radius - 5, r: 40 };
            executeUnitAbility(caster, strikeAbility({ shapes: () => [beside], bodyShare }), [], eng);
            seconds(eng, WINDOW + 0.1);
            expect(ids(results[0]!.hit)).toEqual(bodyShare === 1 ? [hero.id] : []);
        }
    });

    it('shoves whoever it hits away from the caster', () => {
        const { eng, caster, hero } = scene();
        executeUnitAbility(caster, strikeAbility({ shovePx: 34 }), [], eng);
        seconds(eng, WINDOW + 1);
        expect(Math.abs(hero.x - HERO.x - 34)).toBeLessThan(2);
        expect(hero.y).toBeCloseTo(HERO.y, 3);
    });

    it('does not land when its cast is interrupted, nor without shapes', () => {
        const interrupted = scene();
        executeUnitAbility(interrupted.caster, strikeAbility(), [], interrupted.eng);
        seconds(interrupted.eng, WINDOW / 2);
        interruptUnitAbilities(interrupted.caster, interrupted.eng);
        seconds(interrupted.eng, WINDOW + 0.5);
        expect(results).toHaveLength(0);
        expect(interrupted.hero.hp).toBe(interrupted.hero.maxHp);

        const empty = scene();
        executeUnitAbility(empty.caster, strikeAbility({ shapes: () => [] }), [], empty.eng);
        seconds(empty.eng, WINDOW + 0.1);
        expect(results).toHaveLength(0);
    });

    it('keeps the shapes of several strikes in one cast apart', () => {
        const { eng, caster, hero } = scene();
        const elsewhere: StrikeShape = { kind: 'circle', x: 640, y: 240, r: 30 };
        const strikes = [elsewhere, onHero].map((shape, i): AbilityTimingInterval => ({
            id: `strike${i}`,
            start: i * WINDOW,
            end: (i + 1) * WINDOW,
            abilityPhase: AbilityPhase.Windup,
            behaviour: strikeOn({ damage: DAMAGE, shapes: () => [shape] }),
        }));
        executeUnitAbility(caster, probe('test_shape_strike_twice', strikes), [], eng);
        seconds(eng, 2 * WINDOW + 0.1);
        expect(results.map((r) => r.shapes)).toEqual([[elsewhere], [onHero]]);
        expect(results.map((r) => ids(r.hit))).toEqual([[], [hero.id]]);
    });

    it('lands on the same area after a checkpoint mid-window', () => {
        const { eng, caster, hero } = scene();
        let shape = onHero;
        executeUnitAbility(caster, strikeAbility({ shapes: () => [shape] }), [], eng);
        seconds(eng, WINDOW / 2);
        // Asked again, it would answer somewhere else.
        shape = { kind: 'circle', x: 640, y: 240, r: 30 };
        const json = JSON.parse(JSON.stringify(eng.toJSON()));
        const restored = GameEngine.fromJSON(json, TINY_BATTLE_PLAYER_ID, eng.terrainManager, { inferMissingOrderPause: false });
        seconds(restored, WINDOW / 2 + 0.1);
        expect(results).toHaveLength(1);
        expect(results[0]!.shapes).toEqual([onHero]);
        expect(restored.getUnit(hero.id)!.hp).toBe(hero.maxHp - DAMAGE);
        restored.destroy();
    });
});

describe('renderShapeStrikeTelegraph', () => {
    function draw(eng: GameEngine, caster: Unit): { points: { x: number; y: number }[]; widths: number[] } {
        const points: { x: number; y: number }[] = [];
        const widths: number[] = [];
        const gr: IAbilityPreviewGraphics = {
            clear: () => undefined,
            moveTo: (x, y) => { points.push({ x, y }); },
            lineTo: (x, y) => { points.push({ x, y }); },
            circle: () => undefined,
            fill: () => undefined,
            stroke: ({ width }) => { widths.push(width); },
        };
        for (const active of caster.activeAbilities) {
            renderShapeStrikeTelegraph(gr, caster, active, localNow(caster, eng.gameTime), eng);
        }
        return { points, widths };
    }

    it('draws the area while the window is open and not after, thinner for a light strike', () => {
        const widths = [false, true].map((light) => {
            const { eng, caster } = scene();
            executeUnitAbility(caster, strikeAbility({ light }), [], eng);
            seconds(eng, WINDOW / 2);
            const open = draw(eng, caster);
            expect(open.points.length).toBeGreaterThan(0);
            seconds(eng, WINDOW / 2 + 0.1);
            expect(caster.activeAbilities).toHaveLength(1);
            expect(draw(eng, caster).points).toHaveLength(0);
            return Math.max(...open.widths);
        });
        expect(widths[1]!).toBeLessThan(widths[0]!);
    });

    it("trims it to the battle's closing area, unless told not to", () => {
        // The area's right side runs through the middle of the circle.
        const area = { col: 4, row: 2, cols: 6, rows: 8 };
        const rect = closingAreaRect(area, 0);
        for (const clipToArea of [undefined, false]) {
            const { eng, caster } = scene();
            executeUnitAbility(caster, strikeAbility({ clipToArea }), [], eng);
            seconds(eng, WINDOW / 2);
            eng.directorManager.add({
                type: 'closingArea', id: 'yard', area, ownerCharacterId: 'nobody', steps: [], closeSeconds: 1, sealTerrain: TerrainType.Brick,
            });
            const right = Math.max(...draw(eng, caster).points.map((p) => p.x));
            expect(right).toBeCloseTo(clipToArea === false ? HERO.x + 50 : rect.x + rect.w, 0);
        }
    });
});
