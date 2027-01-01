/**
 * CastBehaviours.ShotArcs on a tiny engine: arc after arc, each in the gaps of the one before, told by its lines, aimed
 * when those show and not after, and the same through a checkpoint.
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { IAbilityPreviewGraphics } from '../Ability';
import { registerAbilityForTest } from '../AbilityRegistry';
import { AbilityPhase } from '../abilityTimings';
import { initializeAbilityRuntimeForUnit } from '../abilityUses';
import { defineAbility } from '../defineAbility';
import { CastBehaviours } from './index';
import { renderShotArcsTelegraph, shotArcAngles, shotArcsSeconds, type ShotArcsPlan } from './ShotArcsBehaviour';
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

const ARCS_ID = 'test_shot_arcs';
const PLAN: ShotArcsPlan = { shots: 5, spreadRad: 1.2, waves: 3, everySec: 0.4 };
const WARN = 0.5;
const STEP = PLAN.spreadRad / (PLAN.shots - 1);
const CASTER = { x: 220, y: 260 };
const HERO = { x: 620, y: 260 };

/** A shot as it left: when, from where and which way (radians). */
interface Fired { at: number; x: number; y: number; angle: number }

let engine: GameEngine | null = null;

function arcsAbility(plan = PLAN, windowSec = shotArcsSeconds(plan, WARN)) {
    const ability = defineAbility({
        id: ARCS_ID,
        name: ARCS_ID,
        image: '',
        resourceCost: null,
        rechargeTurns: 0,
        prefireTime: WARN,
        targets: [],
        abilityTimings: [{
            id: 'shoot',
            start: 0,
            end: windowSec,
            abilityPhase: AbilityPhase.Active,
            behaviour: CastBehaviours.ShotArcs({
                arcs: () => plan,
                projectile: { type: 'default', damage: 2, speed: 60, radius: 7 },
                warnSec: WARN,
            }),
        }],
        getTooltipText: () => [ARCS_ID],
        getRange: () => ({ minRange: 0, maxRange: 1000 }),
    });
    registerAbilityForTest(ability);
    return ability;
}

function scene(): { eng: GameEngine; caster: Unit; hero: Unit } {
    const eng = buildTinyBattleEngine({ gridW: 20, gridH: 12, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engine?.destroy();
    engine = eng;
    const caster = createTargetDummyAtWorld(eng, CASTER.x, CASTER.y, { id: 'caster' });
    initializeAbilityRuntimeForUnit(caster);
    eng.addUnit(caster, 'initialGameSpawn');
    const hero = spawnTinyPlayerUnit(eng, { playerId: TINY_BATTLE_PLAYER_ID, ...HERO, abilities: [] });
    return { eng, caster, hero };
}

const cast = (eng: GameEngine, caster: Unit, hero: Unit, ability = arcsAbility()): void =>
    executeUnitAbility(caster, ability, [{ type: 'unit', unitId: hero.id }], eng);

/** Plays `sec` and notes every new projectile, the ones there at the start not counted. */
function shotsIn(eng: GameEngine, sec: number): Fired[] {
    const seen = new Set(eng.projectiles.map((p) => p.id));
    const fired: Fired[] = [];
    for (let i = 0; i < Math.round(sec * 60); i++) {
        resolveParallelOrderPause(eng);
        eng.stepSimulationFixedTicks(1);
        for (const p of eng.projectiles) {
            if (seen.has(p.id)) continue;
            seen.add(p.id);
            fired.push({ at: eng.gameTime, x: p.x, y: p.y, angle: Math.atan2(p.velocityY, p.velocityX) });
        }
    }
    return fired;
}

/** Shots that left together. */
function arcsOf(fired: readonly Fired[]): Fired[][] {
    const arcs = new Map<number, Fired[]>();
    for (const shot of fired) arcs.set(shot.at, [...(arcs.get(shot.at) ?? []), shot]);
    return [...arcs.values()];
}

const expectAngles = (arc: readonly Fired[], angles: readonly number[]): void => {
    expect(arc).toHaveLength(angles.length);
    arc.forEach((shot, i) => expect(shot.angle).toBeCloseTo(angles[i]!, 4));
};

afterEach(() => {
    engine?.destroy();
    engine = null;
});

describe('shotArcAngles', () => {
    it('spreads the shots evenly round the aim, every other arc half a step on', () => {
        const [first, second, third] = [0, 1, 2].map((wave) => shotArcAngles(PLAN, wave, 1));
        expect(first).toHaveLength(PLAN.shots);
        expect(first![0]).toBeCloseTo(1 - PLAN.spreadRad / 2);
        expect(first![PLAN.shots - 1]).toBeCloseTo(1 + PLAN.spreadRad / 2);
        second!.forEach((angle, i) => expect(angle - first![i]!).toBeCloseTo(STEP / 2));
        expect(third).toEqual(first);
    });

    it('sends a single shot straight at the aim', () => {
        expect(shotArcAngles({ shots: 1, spreadRad: 1 }, 1, 0.3)).toEqual([0.3]);
        expect(shotArcAngles({ shots: 0, spreadRad: 1 }, 0, 0.3)).toEqual([]);
    });
});

describe('CastBehaviours.ShotArcs', () => {
    it('shoots every arc after its warning, one after another', () => {
        const { eng, caster, hero } = scene();
        cast(eng, caster, hero);
        const start = eng.gameTime;
        const arcs = arcsOf(shotsIn(eng, shotArcsSeconds(PLAN, WARN) + 0.3));
        expect(arcs).toHaveLength(PLAN.waves);
        arcs.forEach((arc, wave) => {
            expect(Math.abs(arc[0]!.at - start - WARN - wave * PLAN.everySec)).toBeLessThan(0.05);
            expectAngles(arc, shotArcAngles(PLAN, wave, 0));
        });
    });

    it('turns between two arcs, but not within the warning of one', () => {
        const { eng, caster, hero } = scene();
        cast(eng, caster, hero);
        // The first arc's lines show; the second's do not yet.
        const before = shotsIn(eng, 0.2);
        Object.assign(hero, { x: CASTER.x, y: CASTER.y + 160 });
        const arcs = arcsOf([...before, ...shotsIn(eng, shotArcsSeconds(PLAN, WARN))]);
        expectAngles(arcs[0]!, shotArcAngles(PLAN, 0, 0));
        expectAngles(arcs[1]!, shotArcAngles(PLAN, 1, Math.PI / 2));
    });

    it('shoots from where its lines were when the caster has been moved', () => {
        const { eng, caster, hero } = scene();
        cast(eng, caster, hero);
        shotsIn(eng, 0.2);
        caster.y -= 120;
        const first = arcsOf(shotsIn(eng, 0.4))[0]!;
        // It has flown for a tick at most.
        for (const shot of first) expect(Math.hypot(shot.x - CASTER.x, shot.y - CASTER.y)).toBeLessThan(5);
    });

    it('leaves out an arc that has no time to fly', () => {
        const { eng, caster, hero } = scene();
        cast(eng, caster, hero, arcsAbility(PLAN, shotArcsSeconds(PLAN, WARN) - 0.1));
        expect(arcsOf(shotsIn(eng, 2))).toHaveLength(PLAN.waves - 1);
    });

    it('shoots no more once its cast is interrupted', () => {
        const { eng, caster, hero } = scene();
        cast(eng, caster, hero);
        expect(arcsOf(shotsIn(eng, WARN + 0.1))).toHaveLength(1);
        interruptUnitAbilities(caster, eng);
        expect(shotsIn(eng, 1.5)).toEqual([]);
    });

    it('shoots the same arcs after a checkpoint in the middle', () => {
        const play = (restore: boolean): Fired[] => {
            const { eng, caster, hero } = scene();
            cast(eng, caster, hero);
            const before = shotsIn(eng, WARN + 0.1);
            // The second arc is told by now, and stays where it is.
            hero.y += 100;
            if (!restore) return [...before, ...shotsIn(eng, 1.5)];
            const json = JSON.parse(JSON.stringify(eng.toJSON()));
            const restored = GameEngine.fromJSON(json, TINY_BATTLE_PLAYER_ID, eng.terrainManager, { inferMissingOrderPause: false });
            const after = shotsIn(restored, 1.5);
            restored.destroy();
            return [...before, ...after];
        };
        const [whole, restored] = [play(false), play(true)];
        expect(whole).toHaveLength(PLAN.waves * PLAN.shots);
        expect(restored).toHaveLength(whole.length);
        restored.forEach((shot, i) => {
            expect(shot.at).toBeCloseTo(whole[i]!.at, 5);
            expect(shot.angle).toBeCloseTo(whole[i]!.angle, 5);
        });
    });
});

describe('renderShotArcsTelegraph', () => {
    /** The far ends of the lines drawn right now. */
    function lineEnds(eng: GameEngine, caster: Unit): { x: number; y: number }[] {
        const ends: { x: number; y: number }[] = [];
        const gr: IAbilityPreviewGraphics = {
            clear: () => undefined,
            moveTo: () => undefined,
            lineTo: (x, y) => { ends.push({ x, y }); },
            circle: () => undefined,
            fill: () => undefined,
            stroke: () => undefined,
        };
        for (const active of caster.activeAbilities) {
            renderShotArcsTelegraph(gr, caster, active, localNow(caster, eng.gameTime), eng);
        }
        return ends;
    }

    it('shows a line for each shot of an arc until it flies, and ends it at a wall', () => {
        const { eng, caster, hero } = scene();
        const wallCol = 12;
        for (let row = 0; row < 12; row++) eng.terrainManager!.grid.set(wallCol, row, TerrainType.Rock);
        cast(eng, caster, hero, arcsAbility({ ...PLAN, waves: 1 }, WARN + 0.5));
        shotsIn(eng, WARN / 2);
        const ends = lineEnds(eng, caster);
        const angles = ends.map((end) => Math.atan2(end.y - CASTER.y, end.x - CASTER.x));
        for (const angle of shotArcAngles(PLAN, 0, 0)) {
            expect(angles.some((a) => Math.abs(a - angle) < 1e-6)).toBe(true);
        }
        const reach = Math.max(...ends.map((end) => end.x));
        expect(reach).toBeLessThanOrEqual(wallCol * 40);
        expect(reach).toBeGreaterThan(wallCol * 40 - 20);

        shotsIn(eng, WARN / 2 + 0.1);
        expect(caster.activeAbilities).toHaveLength(1);
        expect(lineEnds(eng, caster)).toEqual([]);
    });
});
