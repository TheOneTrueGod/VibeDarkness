/**
 * Whirling Edge (1705): the returning clockwise loop, one hit per enemy, the four-hit cap and the nudge.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { registerAbilityForTest } from '../../../abilities/AbilityRegistry';
import { getSelectTargetDefsFromTimings } from '../../../abilities/targeting';
import type { GameEngine } from '../../../game/GameEngine';
import type { Projectile } from '../../../game/projectiles/Projectile';
import type { ResolvedTarget } from '../../../game/types';
import type { Unit } from '../../../game/units/Unit';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import { WIND_WHIRL_PROJECTILE_TYPE } from '../../../game/projectiles/projectile_defs/windBladeDef';
import { WHIRLING_EDGE_DAMAGE, WHIRLING_EDGE_MAX_HITS, WHIRLING_EDGE_NUDGE_PX, WHIRLING_EDGE_RANGE } from '../winddancerConstants';
import { WIND_SLIDE_LABEL, windSlidePx } from '../windSlide';
import { WHIRLING_EDGE_THROW_LABEL, WhirlingEdgeAbility_1705, WhirlingEdgeCard_1705 } from './1705Ability';

const ID = WhirlingEdgeAbility_1705.id;
const THROW_FROM = { x: 120, y: 240 };
/** Aim point: the full range east, so the loop is a circle of radius RANGE / 2 centred between the two. */
const AIM = { x: THROW_FROM.x + WHIRLING_EDGE_RANGE, y: THROW_FROM.y };
const CENTER = { x: THROW_FROM.x + WHIRLING_EDGE_RANGE / 2, y: THROW_FROM.y };
const RADIUS = WHIRLING_EDGE_RANGE / 2;
const MAX_TICKS = 400;

const px = (x: number, y: number): ResolvedTarget => ({ type: 'pixel', position: { x, y } });

/** A point on the loop, by clockwise-on-screen angle from the centre (0 = east / the aim point, 90 = south). */
function onLoop(deg: number): { x: number; y: number } {
    const a = (deg * Math.PI) / 180;
    return { x: CENTER.x + RADIUS * Math.cos(a), y: CENTER.y + RADIUS * Math.sin(a) };
}

let engine: GameEngine | null = null;

function build(): { eng: GameEngine; player: Unit } {
    engine = buildTinyBattleEngine({ gridW: 16, gridH: 10, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    const player = spawnTinyPlayerUnit(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        x: THROW_FROM.x,
        y: THROW_FROM.y,
        abilities: [ID],
    });
    return { eng: engine, player };
}

/** Slides toward `slideTo` (the caster's own spot = no slide), then loops through `aim`. */
function throwDisc(eng: GameEngine, player: Unit, slideTo = THROW_FROM, aim = AIM): void {
    eng.state.orderMgr.applyOrder({
        unitId: player.id,
        abilityId: ID,
        targets: [px(slideTo.x, slideTo.y), px(aim.x, aim.y)],
    });
}

/** Steps the sim, answering the end-of-turn wait with a confirmed wait so the disc keeps flying. */
function run(eng: GameEngine, ticks: number): void {
    for (let i = 0; i < ticks; i++) {
        const batch = eng.waitingForOrders;
        if (batch) {
            for (const w of batch.waiters) eng.state.orderMgr.applyOrder({ unitId: w.unitId, abilityId: 'wait', targets: [], endTurn: true });
            eng.tryResumeParallel();
        }
        eng.stepSimulationFixedTicks(1);
    }
}

function disc(eng: GameEngine): Projectile | undefined {
    return eng.projectiles.find((p) => p.projectileType === WIND_WHIRL_PROJECTILE_TYPE);
}

describe('Whirling Edge (1705)', () => {
    beforeEach(() => {
        registerAbilityForTest(WhirlingEdgeAbility_1705);
    });

    afterEach(() => {
        engine?.destroy();
        engine = null;
    });

    it('is a swift two-use card that asks where to slide, then where to loop through', () => {
        expect(WhirlingEdgeCard_1705.abilityId).toBe(ID);
        expect(WhirlingEdgeAbility_1705.windupMovement).toBe('swift');
        const labels = getSelectTargetDefsFromTimings(WhirlingEdgeAbility_1705).map((d) => d.label);
        expect(labels).toEqual([WIND_SLIDE_LABEL, WHIRLING_EDGE_THROW_LABEL]);
    });

    it('slides two body lengths first, then throws the loop from where it stopped', () => {
        const { eng, player } = build();
        // Slide west, then loop through a point the full range east of the slide's end.
        const slideEnd = { x: THROW_FROM.x - windSlidePx(player), y: THROW_FROM.y };
        throwDisc(eng, player, { x: 0, y: THROW_FROM.y }, { x: slideEnd.x + WHIRLING_EDGE_RANGE, y: THROW_FROM.y });
        let thrown: Projectile | undefined;
        let firstSeen: { x: number; y: number } | undefined;
        for (let i = 0; i < MAX_TICKS && !(thrown && !thrown.active); i++) {
            run(eng, 1);
            thrown = thrown ?? disc(eng);
            if (thrown && !firstSeen) firstSeen = { x: thrown.x, y: thrown.y };
        }
        expect(player.x).toBeCloseTo(slideEnd.x, 0);
        expect(firstSeen).toBeDefined();
        expect(Math.hypot(firstSeen!.x - slideEnd.x, firstSeen!.y - slideEnd.y)).toBeLessThan(30);
    });

    it('leaves to the left of the throw line and loops clockwise on screen, ending back at the throw point', () => {
        const { eng, player } = build();
        throwDisc(eng, player);
        const path: Array<{ x: number; y: number }> = [];
        let thrown: Projectile | undefined;
        for (let i = 0; i < MAX_TICKS; i++) {
            run(eng, 1);
            thrown = thrown ?? disc(eng);
            if (thrown) path.push({ x: thrown.x, y: thrown.y });
            if (thrown && !thrown.active) break;
        }
        expect(thrown).toBeDefined();
        expect(thrown!.active).toBe(false);
        // Aiming east, "left" is north (smaller y): the first part of the flight is above the throw line.
        const quarter = path[Math.floor(path.length * 0.25)];
        expect(quarter.y).toBeLessThan(THROW_FROM.y - RADIUS * 0.5);
        // It passes the aim point, then returns along the south side.
        const nearAim = path.some((p) => Math.hypot(p.x - AIM.x, p.y - AIM.y) < 8);
        expect(nearAim).toBe(true);
        const threeQuarter = path[Math.floor(path.length * 0.75)];
        expect(threeQuarter.y).toBeGreaterThan(THROW_FROM.y + RADIUS * 0.5);
        // The disc ends close to where it was thrown (a projectile radius short of closing the circle).
        const end = path[path.length - 1];
        expect(Math.hypot(end.x - THROW_FROM.x, end.y - THROW_FROM.y)).toBeLessThan(30);
    });

    it('hits an enemy at the aim point and one on the return leg once each, and nudges them', () => {
        const { eng, player } = build();
        const atAim = placeTargetDummy(eng, onLoop(0), 'at_aim');
        const onReturn = placeTargetDummy(eng, onLoop(90), 'on_return');
        const aimHp = atAim.hp;
        const returnHp = onReturn.hp;
        const aimStart = { x: atAim.x, y: atAim.y };

        throwDisc(eng, player);
        run(eng, MAX_TICKS);

        const damage = aimHp - atAim.hp;
        expect(damage).toBeGreaterThan(0);
        expect(returnHp - onReturn.hp).toBe(damage);
        // Hit once each: a second pass or a double hit would at least double the damage.
        expect(damage).toBeLessThanOrEqual(WHIRLING_EDGE_DAMAGE);
        expect(Math.hypot(atAim.x - aimStart.x, atAim.y - aimStart.y)).toBeGreaterThan(WHIRLING_EDGE_NUDGE_PX / 2);
    });

    it('stops after four hits, so a fifth enemy further round the loop is untouched', () => {
        const { eng, player } = build();
        // In order of flight (clockwise from the throw point at 180 degrees): 240, 300, 0 (aim), 60, 120.
        const angles = [240, 300, 0, 60, 120];
        const dummies = angles.map((deg, i) => placeTargetDummy(eng, onLoop(deg), `loop_${i}`));
        const startHp = dummies.map((d) => d.hp);

        throwDisc(eng, player);
        run(eng, MAX_TICKS);

        const hit = dummies.filter((d, i) => d.hp < startHp[i]);
        expect(hit).toHaveLength(WHIRLING_EDGE_MAX_HITS);
        expect(dummies[4].hp).toBe(startHp[4]);
    });
});
