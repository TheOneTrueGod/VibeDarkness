/**
 * Whirling Edge (1705): the returning clockwise loop, one hit per enemy, the four-hit cap, the nudge, the
 * Momentum cost and the spell circle.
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
import { FIXED_DT } from '../../../game/gameConstants';
import { WIND_WHIRL_PROJECTILE_TYPE } from '../../../game/projectiles/projectile_defs/windBladeDef';
import {
    WHIRLING_EDGE_DAMAGE,
    WHIRLING_EDGE_FLIGHT_BEFORE_COMBO,
    WHIRLING_EDGE_MAX_HITS,
    WHIRLING_EDGE_MOMENTUM_COST,
    WHIRLING_EDGE_NUDGE_PX,
    WHIRLING_EDGE_RANGE,
    WHIRLING_EDGE_SPELL_CIRCLE_INTENSITY,
} from '../winddancerConstants';
import { SpellCircleBehaviour } from '../../../abilities/CastBehaviours/SpellCircleBehaviour';
import { SPELL_CIRCLE_STYLE_WINDDANCER } from '../../../game/spellCircles/spellCircles';
import { ResourceId } from '../../../resources/resourceIds';
import { giveMomentum } from '../winddancerTestHelpers';
import { WindSlashAbility_1703 } from '../1703_WindSlash/1703Ability';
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

function build(extraAbilities: string[] = []): { eng: GameEngine; player: Unit } {
    engine = buildTinyBattleEngine({ gridW: 16, gridH: 10, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    const player = spawnTinyPlayerUnit(engine, {
        playerId: TINY_BATTLE_PLAYER_ID,
        x: THROW_FROM.x,
        y: THROW_FROM.y,
        abilities: [ID, ...extraAbilities],
    });
    giveMomentum(engine, player);
    return { eng: engine, player };
}

/** Loops through `aim` from where the caster stands. */
function throwDisc(eng: GameEngine, player: Unit, aim = AIM): void {
    eng.state.orderMgr.applyOrder({ unitId: player.id, abilityId: ID, targets: [px(aim.x, aim.y)] });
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

    it('is a swift two-use card with one pick, where to loop through (no slide)', () => {
        expect(WhirlingEdgeCard_1705.abilityId).toBe(ID);
        expect(WhirlingEdgeAbility_1705.windupMovement).toBe('swift');
        const labels = getSelectTargetDefsFromTimings(WhirlingEdgeAbility_1705).map((d) => d.label);
        expect(labels).toEqual([WHIRLING_EDGE_THROW_LABEL]);
    });

    it('draws a light Winddancer spell circle over its windup', () => {
        const [windup] = WhirlingEdgeAbility_1705.abilityTimings as Array<{
            id: string; castBehaviours?: Array<{ behaviour: unknown }>;
        }>;
        expect(windup.id).toBe('windup');
        const circle = windup.castBehaviours![0].behaviour as SpellCircleBehaviour;
        expect(circle).toBeInstanceOf(SpellCircleBehaviour);
        expect(circle.config.style).toBe(SPELL_CIRCLE_STYLE_WINDDANCER);
        expect(circle.config.intensity).toBe(WHIRLING_EDGE_SPELL_CIRCLE_INTENSITY);
    });

    it('spends Momentum, and cannot be cast without enough', () => {
        const { eng, player } = build();
        const momentum = giveMomentum(eng, player, WHIRLING_EDGE_MOMENTUM_COST - 1);
        throwDisc(eng, player);
        run(eng, 5);
        expect(player.activeAbilities.some((a) => a.abilityId === ID)).toBe(false);

        momentum.current = WHIRLING_EDGE_MOMENTUM_COST;
        throwDisc(eng, player);
        run(eng, 5);
        expect(player.activeAbilities.some((a) => a.abilityId === ID)).toBe(true);
        // Paid 2, then the cast (combo count 1) is above the emptied pool, so it gains 1 back.
        expect(player.getResource(ResourceId.Momentum)!.current).toBe(1);
    });

    it('lets the disc fly for a short beat before the combo pause', () => {
        // The pause opens only when a legal follow-up exists. Whirling Edge combos into class A.
        registerAbilityForTest(WindSlashAbility_1703);
        const { eng, player } = build([WindSlashAbility_1703.id]);
        throwDisc(eng, player);
        let spawnedAt: number | undefined;
        let pausedAt: number | undefined;
        for (let i = 0; i < MAX_TICKS && pausedAt === undefined; i++) {
            const comboPaused = player.activeAbilities.some((a) => a.abilityId === ID && a.conditionalCancelPaused);
            if (eng.waitingForOrders) {
                if (comboPaused) {
                    pausedAt = eng.tickTime;
                    break;
                }
                for (const w of eng.waitingForOrders.waiters) {
                    eng.state.orderMgr.applyOrder({ unitId: w.unitId, abilityId: 'wait', targets: [], endTurn: true });
                }
                eng.tryResumeParallel();
            }
            eng.stepSimulationFixedTicks(1);
            if (spawnedAt === undefined && disc(eng)) spawnedAt = eng.tickTime;
        }
        expect(spawnedAt).toBeDefined();
        expect(pausedAt).toBeDefined();
        // The combo linger exits one tick after the flight window, so the pause lands about then.
        expect(Math.abs(pausedAt! - spawnedAt! - WHIRLING_EDGE_FLIGHT_BEFORE_COMBO)).toBeLessThan(3 * FIXED_DT);
    });

    it('throws the loop from where the caster stands', () => {
        const { eng, player } = build();
        throwDisc(eng, player);
        let firstSeen: { x: number; y: number } | undefined;
        for (let i = 0; i < MAX_TICKS && !firstSeen; i++) {
            run(eng, 1);
            const d = disc(eng);
            if (d) firstSeen = { x: d.x, y: d.y };
        }
        expect(player.x).toBeCloseTo(THROW_FROM.x, 0);
        expect(firstSeen).toBeDefined();
        expect(Math.hypot(firstSeen!.x - THROW_FROM.x, firstSeen!.y - THROW_FROM.y)).toBeLessThan(30);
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
