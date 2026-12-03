/**
 * Wind Blade (1701): the opening slide, two curved blades that meet at the pick, the nudge on a hit and the
 * aim clamp.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { registerAbilityForTest } from '../../../abilities/AbilityRegistry';
import { getWindupMovementMultiplier, WINDUP_MOVEMENT_MULTIPLIERS } from '../../../abilities/windupMovement';
import { getSelectTargetDefsFromTimings } from '../../../abilities/targeting';
import type { GameEngine } from '../../../game/GameEngine';
import type { Unit } from '../../../game/units/Unit';
import type { ResolvedTarget } from '../../../game/types';
import {
    buildTinyBattleEngine,
    placePlayerAndDummy,
    placeTargetDummy,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import {
    WIND_BLADE_BACKWARD_RANGE,
    WIND_BLADE_COUNT,
    WIND_BLADE_CURVE_DEG,
    WIND_BLADE_DAMAGE,
    WIND_BLADE_EXTRA_ANGLE_BY_RANGE,
    WIND_BLADE_EXTRA_BLADES,
    WIND_BLADE_EXTRA_MEET_SHORT_PX,
    windBladeExtraMeetShortfall,
    WIND_BLADE_MAX_USES,
    WIND_BLADE_MIN_RANGE,
    WIND_BLADE_RANGE,
    WIND_BLADE_SPEED,
    WIND_SLIDE_DURATION,
} from '../winddancerConstants';
import { WIND_SLIDE_INTERVAL_ID, WIND_SLIDE_LABEL, hasCastSlid, windSlidePx } from '../windSlide';
import { WIND_BLADE_THROW_LABEL, WindBladeAbility_1701, clampWindBladeAim, windBladeExtraMeetPoint, windBladeLaunchAngleDeg } from './1701Ability';
import { curveLaunchAngleDeg, sampleCurve, solveCurveToPoint } from '../../../game/projectiles/projectileCurve';
import { WIND_CRESCENT_PROJECTILE_TYPE } from '../../../game/projectiles/projectile_defs/windBladeDef';

const ID = WindBladeAbility_1701.id;
const START = { x: 120, y: 200 };
const AIM = { x: 320, y: 200 };
const TICKS = 120;

const px = (x: number, y: number): ResolvedTarget => ({ type: 'pixel', position: { x, y } });

/**
 * The widest point of one blade's curve from START to AIM (`side` 1: the left blade, curving to -y; -1: the
 * right one), solved as the launch does it, so the dummy sits on the blade's path.
 */
function bulge(side: 1 | -1): { x: number; y: number } {
    const chord = Math.hypot(AIM.x - START.x, AIM.y - START.y);
    const angle = (windBladeLaunchAngleDeg(side * WIND_BLADE_CURVE_DEG, chord) * Math.PI) / 180;
    const sol = solveCurveToPoint(START, AIM, angle, WIND_BLADE_SPEED);
    return sampleCurve(START, sol, WIND_BLADE_SPEED, sol.arcLength / 2);
}

let engine: GameEngine | null = null;

function setup(dummyWorld: { x: number; y: number }): { engine: GameEngine; player: Unit; dummy: Unit } {
    engine = buildTinyBattleEngine({ gridW: 16, gridH: 10, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    const { player, dummy } = placePlayerAndDummy(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        playerWorld: START,
        dummyWorld,
        abilities: [ID],
        dummyId: 'target',
    });
    return { engine, player, dummy };
}

/** Slides toward `slideTo` (the caster's own spot = no slide), then throws at `at`. */
function cast(eng: GameEngine, player: Unit, at: { x: number; y: number }, slideTo = START): void {
    eng.state.orderMgr.applyOrder({
        unitId: player.id,
        abilityId: ID,
        targets: [px(slideTo.x, slideTo.y), px(at.x, at.y)],
    });
    // The turn ends when the cast does, with the blades still in flight: keep waiting so they land.
    for (let i = 0; i < TICKS; i++) {
        const batch = eng.waitingForOrders;
        if (batch) {
            for (const w of batch.waiters) eng.state.orderMgr.applyOrder({ unitId: w.unitId, abilityId: 'wait', targets: [], endTurn: true });
            eng.tryResumeParallel();
        }
        eng.stepSimulationFixedTicks(1);
    }
}

describe('Wind Blade (1701)', () => {
    beforeEach(() => {
        registerAbilityForTest(WindBladeAbility_1701);
    });

    afterEach(() => {
        engine?.destroy();
        engine = null;
    });

    it('walks during the slide and stands still from the end of the slide until the combo plane', () => {
        const ability = WindBladeAbility_1701;
        expect(ability.windupMovement).toBe('stopped');
        expect(ability.windupMovementFrom).toBe(WIND_SLIDE_DURATION);
        const lockEnd = ability.windupMovementUntil!;
        expect(lockEnd).toBeGreaterThan(WIND_SLIDE_DURATION);
        expect(getWindupMovementMultiplier(ability, WIND_SLIDE_DURATION / 2)).toBe(1);
        expect(getWindupMovementMultiplier(ability, WIND_SLIDE_DURATION)).toBe(WINDUP_MOVEMENT_MULTIPLIERS.stopped);
        expect(getWindupMovementMultiplier(ability, lockEnd - 0.01)).toBe(WINDUP_MOVEMENT_MULTIPLIERS.stopped);
        expect(getWindupMovementMultiplier(ability, lockEnd)).toBe(1);
    });

    it('asks where to slide, then where to throw', () => {
        const labels = getSelectTargetDefsFromTimings(WindBladeAbility_1701).map((d) => d.label);
        expect(labels).toEqual([WIND_SLIDE_LABEL, WIND_BLADE_THROW_LABEL]);
    });

    it('slides its full distance even when the slide pick is closer', () => {
        const { engine: eng, player } = setup(AIM);
        cast(eng, player, AIM, { x: START.x + 12, y: START.y });
        expect(player.x).toBeCloseTo(START.x + windSlidePx(player), 0);
        expect(player.y).toBeCloseTo(START.y, 0);
    });

    it('slides its distance, then both blades meet at the pick from where it stopped', () => {
        // Slide east toward the dummy (stopping well short of it): the blades leave from closer in.
        const { engine: eng, player, dummy } = setup(AIM);
        const hp = dummy.hp;
        cast(eng, player, AIM, { x: 900, y: START.y });
        expect(player.x).toBeCloseTo(START.x + windSlidePx(player), 0);
        expect(hp - dummy.hp).toBe(2 * WIND_BLADE_DAMAGE);
    });

    it('only starts out backwards (past 90 degrees) at close range', () => {
        const angle = (chord: number) => windBladeLaunchAngleDeg(WIND_BLADE_CURVE_DEG, chord);
        for (const chord of [WIND_BLADE_MIN_RANGE, 55]) expect(angle(chord)).toBeGreaterThan(90);
        expect(angle(WIND_BLADE_BACKWARD_RANGE)).toBeCloseTo(90);
        for (const chord of [90, 120, 160, WIND_BLADE_RANGE]) expect(angle(chord)).toBeLessThan(90);
        // Sideways at the switch, and the right blade mirrors the left.
        expect(windBladeLaunchAngleDeg(-WIND_BLADE_CURVE_DEG, 55)).toBeCloseTo(-angle(55));
    });

    it('a closer aim opens a wider arc, and both blades still meet at the aim', () => {
        expect(windBladeLaunchAngleDeg(WIND_BLADE_CURVE_DEG, 80)).toBeGreaterThan(windBladeLaunchAngleDeg(WIND_BLADE_CURVE_DEG, 200));
        expect(windBladeLaunchAngleDeg(WIND_BLADE_CURVE_DEG, WIND_BLADE_RANGE)).toBeCloseTo(WIND_BLADE_CURVE_DEG);
        const close = { x: START.x + 80, y: START.y };
        const { engine: eng, player, dummy } = setup(close);
        const hp = dummy.hp;
        cast(eng, player, close);
        expect(hp - dummy.hp).toBe(2 * WIND_BLADE_DAMAGE);
    });

    it('hits an enemy at the aim point once per blade', () => {
        const { engine: eng, player, dummy } = setup(AIM);
        const hp = dummy.hp;
        cast(eng, player, AIM);
        expect(hp - dummy.hp).toBe(2 * WIND_BLADE_DAMAGE);
    });

    it('hits an enemy on one blade curve (at its widest), once', () => {
        for (const side of [1, -1] as const) {
            const { engine: eng, player, dummy } = setup(bulge(side));
            const hp = dummy.hp;
            cast(eng, player, AIM);
            expect(hp - dummy.hp, `side ${side}`).toBe(WIND_BLADE_DAMAGE);
            engine?.destroy();
            engine = null;
            void eng;
        }
    });

    it('each blade pierces the first enemy it hits and flies on to the next', () => {
        // One enemy on one blade's curve, one at the aim point: the blade that hits the first still reaches the second.
        const { engine: eng, player, dummy } = setup(bulge(-1));
        const atAim = placeTargetDummy(eng, AIM, 'at_aim');
        const hp = dummy.hp;
        const aimHp = atAim.hp;
        cast(eng, player, AIM);
        expect(hp - dummy.hp).toBe(WIND_BLADE_DAMAGE);
        expect(aimHp - atAim.hp).toBe(2 * WIND_BLADE_DAMAGE);
    });

    it('counts as slid (for the targeting indicator) once the live cast is past its slide', () => {
        const { engine: eng, player } = setup(AIM);
        expect(hasCastSlid(player, ID, eng)).toBe(false);
        eng.state.orderMgr.applyOrder({ unitId: player.id, abilityId: ID, targets: [px(900, START.y), px(AIM.x, AIM.y)] });
        const origin = { x: player.x, y: player.y };
        eng.stepSimulationFixedTicks(2);
        expect(hasCastSlid(player, ID, eng)).toBe(false);
        eng.stepSimulationFixedTicks(Math.ceil(WIND_SLIDE_DURATION * 60) + 2);
        expect(hasCastSlid(player, ID, eng)).toBe(true);
        const slide = player.activeAbilities.find((a) => a.abilityId === ID)?.castBehaviourPayloads?.[`${WIND_SLIDE_INTERVAL_ID}_0`] as
            { startX: number; startY: number; endX: number; endY: number } | undefined;
        expect(slide?.startX).toBeCloseTo(origin.x);
        expect(slide?.startY).toBeCloseTo(origin.y);
        expect(slide?.endX).toBeCloseTo(player.x);
        expect(slide?.endY).toBeCloseTo(player.y);
    });

    it('nudges an enemy it hits along the flight', () => {
        const { engine: eng, player, dummy } = setup(AIM);
        const startX = dummy.x;
        cast(eng, player, AIM);
        expect(dummy.x).toBeGreaterThan(startX + 3);
    });

    it('clamps the pick to 40..220 px', () => {
        const near = clampWindBladeAim(START, { x: START.x + 5, y: START.y });
        expect(near.x - START.x).toBeCloseTo(WIND_BLADE_MIN_RANGE);
        const far = clampWindBladeAim(START, { x: START.x + 900, y: START.y });
        expect(far.x - START.x).toBeCloseTo(WIND_BLADE_RANGE);
        const mid = clampWindBladeAim(START, { x: START.x, y: START.y + 100 });
        expect(mid.y - START.y).toBeCloseTo(100);
    });

    it('starts the round with all 3 uses', () => {
        const { player } = setup(AIM);
        expect(player.abilityRuntime[ID]?.currentUses).toBe(WIND_BLADE_MAX_USES);
    });

    it('More Blades throws two wider blades that meet short of the aim, and the caster stays stopped until they leave', () => {
        const { engine: eng, player } = setup({ x: 40, y: 40 });
        player.abilityModifiers = { [ID]: { repeatCountFlat: WIND_BLADE_EXTRA_BLADES } };
        const chord = AIM.x - START.x;
        const baseAngle = windBladeLaunchAngleDeg(WIND_BLADE_CURVE_DEG, chord);
        const wideAngle = curveLaunchAngleDeg(
            { launchAngleDeg: WIND_BLADE_CURVE_DEG, launchAngleByChord: WIND_BLADE_EXTRA_ANGLE_BY_RANGE },
            chord,
        );
        const meet = windBladeExtraMeetPoint(START, AIM);
        expect(START.x + chord - meet.x).toBeCloseTo(windBladeExtraMeetShortfall(chord));
        expect(windBladeExtraMeetShortfall(chord)).toBeCloseTo(WIND_BLADE_EXTRA_MEET_SHORT_PX * chord / WIND_BLADE_RANGE);

        const seen = new Map<string, { turnRate: number; vy: number }>();
        eng.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: ID,
            targets: [px(START.x, START.y), px(AIM.x, AIM.y)],
        });
        for (let i = 0; i < TICKS; i++) {
            for (const p of eng.projectiles) {
                if (p.projectileType !== WIND_CRESCENT_PROJECTILE_TYPE || seen.has(p.id)) continue;
                seen.set(p.id, { turnRate: p.turnRate, vy: p.velocityY });
            }
            const batch = eng.waitingForOrders;
            if (batch) {
                for (const w of batch.waiters) eng.state.orderMgr.applyOrder({ unitId: w.unitId, abilityId: 'wait', targets: [], endTurn: true });
                eng.tryResumeParallel();
            }
            eng.stepSimulationFixedTicks(1);
        }
        expect(seen.size).toBe(WIND_BLADE_COUNT + WIND_BLADE_EXTRA_BLADES);
        const shots = [...seen.values()];
        const baseSol = solveCurveToPoint(START, AIM, (baseAngle * Math.PI) / 180, WIND_BLADE_SPEED);
        const wideSol = solveCurveToPoint(START, meet, (wideAngle * Math.PI) / 180, WIND_BLADE_SPEED);
        const near = (rate: number, expected: number) => Math.abs(rate - expected) < 0.05 || Math.abs(rate + expected) < 0.05;
        expect(shots.filter((s) => near(s.turnRate, baseSol.turnRate))).toHaveLength(WIND_BLADE_COUNT);
        expect(shots.filter((s) => near(s.turnRate, wideSol.turnRate))).toHaveLength(WIND_BLADE_EXTRA_BLADES);
        expect(shots.filter((s) => s.vy < 0)).toHaveLength(2);
        expect(shots.filter((s) => s.vy > 0)).toHaveLength(2);

        const throwEnd = WindBladeAbility_1701.getWindupMovementUntil!(player)!;
        expect(throwEnd).toBeGreaterThan(WindBladeAbility_1701.windupMovementUntil!);
        expect(getWindupMovementMultiplier(WindBladeAbility_1701, throwEnd - 0.01, player)).toBe(WINDUP_MOVEMENT_MULTIPLIERS.stopped);
        expect(getWindupMovementMultiplier(WindBladeAbility_1701, throwEnd, player)).toBe(1);
    });
});
