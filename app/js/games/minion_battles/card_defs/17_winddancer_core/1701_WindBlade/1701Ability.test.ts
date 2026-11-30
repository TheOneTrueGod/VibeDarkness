/**
 * Wind Blade (1701): the opening slide, two curved blades that meet at the pick, the nudge on a hit and the
 * aim clamp.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { registerAbilityForTest } from '../../../abilities/AbilityRegistry';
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
    WIND_BLADE_DAMAGE,
    WIND_BLADE_MAX_USES,
    WIND_BLADE_MIN_RANGE,
    WIND_BLADE_RANGE,
    WIND_SLIDE_DURATION,
} from '../winddancerConstants';
import { WIND_SLIDE_LABEL, hasCastSlid, windSlidePx } from '../windSlide';
import { WIND_BLADE_THROW_LABEL, WindBladeAbility_1701, clampWindBladeAim } from './1701Ability';

const ID = WindBladeAbility_1701.id;
const START = { x: 120, y: 200 };
const AIM = { x: 320, y: 200 };
const TICKS = 120;

const px = (x: number, y: number): ResolvedTarget => ({ type: 'pixel', position: { x, y } });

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

    it('asks where to slide, then where to throw', () => {
        const labels = getSelectTargetDefsFromTimings(WindBladeAbility_1701).map((d) => d.label);
        expect(labels).toEqual([WIND_SLIDE_LABEL, WIND_BLADE_THROW_LABEL]);
    });

    it('slides its distance, then both blades meet at the pick from where it stopped', () => {
        // Slide east toward the dummy (stopping well short of it): the blades leave from closer in.
        const { engine: eng, player, dummy } = setup(AIM);
        const hp = dummy.hp;
        cast(eng, player, AIM, { x: 900, y: START.y });
        expect(player.x).toBeCloseTo(START.x + windSlidePx(player), 0);
        expect(hp - dummy.hp).toBe(2 * WIND_BLADE_DAMAGE);
    });

    it('hits an enemy at the aim point once per blade', () => {
        const { engine: eng, player, dummy } = setup(AIM);
        const hp = dummy.hp;
        cast(eng, player, AIM);
        expect(hp - dummy.hp).toBe(2 * WIND_BLADE_DAMAGE);
    });

    it('hits an enemy just off the straight line, inside one curve, once', () => {
        for (const side of [20, -20]) {
            const { engine: eng, player, dummy } = setup({ x: 220, y: 200 + side });
            const hp = dummy.hp;
            cast(eng, player, AIM);
            expect(hp - dummy.hp, `side ${side}`).toBe(WIND_BLADE_DAMAGE);
            engine?.destroy();
            engine = null;
            void eng;
        }
    });

    it('each blade pierces the first enemy it hits and flies on to the next', () => {
        // One enemy inside one curve, one at the aim point: the blade that hits the first still reaches the second.
        const { engine: eng, player, dummy } = setup({ x: 220, y: 220 });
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
        eng.stepSimulationFixedTicks(2);
        expect(hasCastSlid(player, ID, eng)).toBe(false);
        eng.stepSimulationFixedTicks(Math.ceil(WIND_SLIDE_DURATION * 60) + 2);
        expect(hasCastSlid(player, ID, eng)).toBe(true);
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
});
