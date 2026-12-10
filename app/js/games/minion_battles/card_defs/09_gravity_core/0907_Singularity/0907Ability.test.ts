import { describe, expect, it } from 'vitest';
import { getAbility, registerAbilityForTest } from '../../../abilities/AbilityRegistry';
import { getTotalAbilityDuration, isAbilityTimingInterval } from '../../../abilities/abilityTimings';
import { getWindupMovementMultiplier } from '../../../abilities/windupMovement';
import { SpellCircleBehaviour } from '../../../abilities/CastBehaviours/SpellCircleBehaviour';
import { FIXED_DT } from '../../../game/gameConstants';
import type { EngineContext } from '../../../game/EngineContext';
import type { GameEngine } from '../../../game/GameEngine';
import type { Projectile } from '../../../game/projectiles/Projectile';
import { SINGULARITY_PROJECTILE_TYPE } from '../../../game/projectiles/projectile_defs/singularityDef';
import { executeUnitAbility } from '../../../game/units/unitAbilityLifecycle';
import type { Unit } from '../../../game/units/Unit';
import { Gravity } from '../../../resources/Gravity';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import { CARD_DEF_MAP } from '../../index';
import {
    GRAVITY_CAST_MOVE_MULT,
    SINGULARITY_ABILITY_ID,
    SINGULARITY_COOLDOWN_DURATION,
    SINGULARITY_DAMAGE,
    SINGULARITY_END_RADIUS,
    SINGULARITY_GRAVITY_COST,
    SINGULARITY_KNOCKBACK_TIER,
    SINGULARITY_HELD_SHARE,
    SINGULARITY_LAUNCH_DURATION,
    SINGULARITY_LIFETIME,
    SINGULARITY_MAX_HITS,
    SINGULARITY_PREFIRE_TIME,
    SINGULARITY_PULL_DAMAGE,
    SINGULARITY_PULL_NUDGES,
    SINGULARITY_PULL_REACH,
    SINGULARITY_SPEED,
    SINGULARITY_SPELL_CIRCLE_INTENSITY,
    SINGULARITY_START_RADIUS,
    SINGULARITY_USES_PER_ROUND,
} from '../gravityConstants';
import { SINGULARITY_AIM_LABEL, SINGULARITY_DESCRIPTION, SingularityAbility_0907, singularityHeldOrb } from './0907Ability';
import type { ActiveAbility } from '../../../game/types';
import type { IAbilityPreviewGraphics } from '../../../abilities/Ability';
import {
    GRAVITY_NODE_CORE,
    GRAVITY_NODE_SINGULARITY,
    gravityTree,
} from '../../../../../researchTrees/trees/gravity';

registerAbilityForTest(SingularityAbility_0907);

const P = TINY_BATTLE_PLAYER_ID;
const CASTER = { x: 120, y: 300 };

function stepSeconds(engine: GameEngine, seconds: number): void {
    const ticks = Math.round(seconds / FIXED_DT);
    for (let i = 0; i < ticks; i++) {
        engine.waitingForOrders = null;
        engine.isPaused = false;
        (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
    }
}

function giveGravity(engine: GameEngine, unit: Unit, amount: number): Gravity {
    const gravity = new Gravity();
    gravity.add(amount);
    gravity.attach(unit, engine.eventBus);
    unit.resources.push(gravity);
    return gravity;
}

function buildEngine() {
    const engine = buildTinyBattleEngine({ gridW: 24, gridH: 16, localPlayerId: P, grass: true });
    const player = spawnTinyPlayerUnit(engine, { playerId: P, ...CASTER, abilities: [SINGULARITY_ABILITY_ID] });
    const gravity = giveGravity(engine, player, 12);
    return { engine, player, gravity };
}

/** Casts east along y = CASTER.y. */
function castEast(engine: GameEngine, player: Unit): void {
    executeUnitAbility(
        player,
        SingularityAbility_0907,
        [{ type: 'pixel', position: { x: CASTER.x + 400, y: CASTER.y } }],
        engine as unknown as EngineContext,
    );
}

function singularities(engine: GameEngine): Projectile[] {
    return engine.projectiles.filter((p) => p.projectileType === SINGULARITY_PROJECTILE_TYPE);
}

describe('Singularity (0907)', () => {
    it('is registered, costs 4 Gravity, and is unlocked by a tier-11 node after Gravity Core', () => {
        expect(getAbility(SINGULARITY_ABILITY_ID)).toBe(SingularityAbility_0907);
        expect(CARD_DEF_MAP.get(SINGULARITY_ABILITY_ID)).toBeDefined();
        expect(SingularityAbility_0907.resourceCost).toEqual({ resourceId: 'gravity', amount: SINGULARITY_GRAVITY_COST });
        expect(SINGULARITY_GRAVITY_COST).toBe(4);
        expect(SingularityAbility_0907.getTooltipText?.()[0]).toContain(`{${SINGULARITY_DAMAGE}}`);
        expect(SingularityAbility_0907.getTooltipText?.()[0]).toContain(`{Knockback ${SINGULARITY_KNOCKBACK_TIER}}`);

        const node = gravityTree.nodes.find((n) => n.id === GRAVITY_NODE_SINGULARITY);
        expect(node?.title).toBe('Singularity');
        expect(node?.description).toBe(SINGULARITY_DESCRIPTION);
        expect(node?.tier).toBe(11);
        expect(node?.prereqNodeIds).toEqual([GRAVITY_NODE_CORE]);
        expect(node?.effects).toContainEqual({ type: 'addCard', cardId: SINGULARITY_ABILITY_ID });
        const taken = gravityTree.nodes.filter((n) => n.id !== GRAVITY_NODE_SINGULARITY).map((n) => `${n.position?.x},${n.position?.y}`);
        expect(taken).not.toContain(`${node?.position?.x},${node?.position?.y}`);
    });

    it('charges 1.1 s under the spell circle, launches, then cools down 0.6 s, slowed throughout', () => {
        const castEnd = SINGULARITY_PREFIRE_TIME + SINGULARITY_LAUNCH_DURATION + SINGULARITY_COOLDOWN_DURATION;
        expect(SingularityAbility_0907.prefireTime).toBe(1.1);
        expect(getTotalAbilityDuration(SingularityAbility_0907)).toBeCloseTo(castEnd, 6);
        const intervals = SingularityAbility_0907.abilityTimings.filter(isAbilityTimingInterval);
        const windup = intervals.find((t) => t.id === 'windup');
        expect(windup?.end).toBe(SINGULARITY_PREFIRE_TIME);
        const circle = windup?.castBehaviours?.[0]?.behaviour;
        expect(circle).toBeInstanceOf(SpellCircleBehaviour);
        expect(SINGULARITY_SPELL_CIRCLE_INTENSITY).toBeLessThan(0.5);
        const cooldown = intervals.find((t) => t.id === 'cooldown');
        expect(cooldown).toBeDefined();
        expect(cooldown!.end - cooldown!.start).toBeCloseTo(SINGULARITY_COOLDOWN_DURATION, 6);

        expect(getWindupMovementMultiplier(SingularityAbility_0907, 0)).toBe(GRAVITY_CAST_MOVE_MULT);
        expect(getWindupMovementMultiplier(SingularityAbility_0907, SINGULARITY_PREFIRE_TIME - 0.01)).toBe(GRAVITY_CAST_MOVE_MULT);
        expect(getWindupMovementMultiplier(SingularityAbility_0907, castEnd)).toBe(1);
    });

    it('spends 4 Gravity and launches nothing until the charge ends', () => {
        const { engine, player, gravity } = buildEngine();
        castEast(engine, player);
        expect(gravity.current).toBe(12 - SINGULARITY_GRAVITY_COST);
        stepSeconds(engine, SINGULARITY_PREFIRE_TIME - 0.1);
        expect(singularities(engine)).toHaveLength(0);
        stepSeconds(engine, 0.15);
        expect(singularities(engine)).toHaveLength(1);
    });

    it('drifts very slowly along the aim and shrinks to half its radius over its life', () => {
        const { engine, player } = buildEngine();
        castEast(engine, player);
        stepSeconds(engine, SINGULARITY_PREFIRE_TIME + 0.02);
        const orb = singularities(engine)[0]!;
        expect(orb.radius).toBeCloseTo(SINGULARITY_START_RADIUS, 0);
        expect(Math.hypot(orb.velocityX, orb.velocityY)).toBeCloseTo(SINGULARITY_SPEED, 6);
        expect(orb.velocityY).toBeCloseTo(0, 6);

        const x0 = orb.x;
        stepSeconds(engine, 1);
        expect(orb.x - x0).toBeCloseTo(SINGULARITY_SPEED, 0);
        const midRadius = orb.radius;
        expect(midRadius).toBeLessThan(SINGULARITY_START_RADIUS);
        expect(midRadius).toBeGreaterThan(SINGULARITY_END_RADIUS);

        stepSeconds(engine, SINGULARITY_LIFETIME - 1 - 0.05);
        expect(orb.active).toBe(true);
        expect(orb.radius).toBeCloseTo(SINGULARITY_END_RADIUS, 0);
        stepSeconds(engine, 0.2);
        expect(orb.active).toBe(false);
        expect(orb.radius).toBeCloseTo(SINGULARITY_END_RADIUS, 6);
    });

    it('deals its contact damage to each enemy it touches once, plus 1 per pulse that reaches it (at most 4)', () => {
        const { engine, player } = buildEngine();
        const dummy = placeTargetDummy(engine, { x: CASTER.x + 80, y: CASTER.y }, 'dummy');
        const hp0 = dummy.hp;
        castEast(engine, player);
        stepSeconds(engine, SINGULARITY_PREFIRE_TIME + 0.05);
        const orb = singularities(engine)[0]!;
        stepSeconds(engine, SINGULARITY_LIFETIME);
        const pulses = orb.gravityWell?.nudgeCounts[dummy.id] ?? 0;
        expect(pulses).toBeGreaterThan(0);
        expect(pulses).toBeLessThanOrEqual(SINGULARITY_PULL_NUDGES.length);
        expect(hp0 - dummy.hp).toBe(SINGULARITY_DAMAGE + pulses * SINGULARITY_PULL_DAMAGE);
    });

    it('after its fifth hit keeps going, knocking later enemies back without contact damage', () => {
        const { engine, player } = buildEngine();
        const dummies = [0, 1, 2, 3, 4, 5].map((i) =>
            placeTargetDummy(engine, { x: CASTER.x + 70 + i * 22, y: CASTER.y }, `dummy_${i}`));
        const hp0 = dummies.map((d) => d.hp);
        castEast(engine, player);
        stepSeconds(engine, SINGULARITY_PREFIRE_TIME + 0.05);
        const orb = singularities(engine)[0]!;
        let activeAfterFifth = false;
        for (let i = 0; i < Math.round((SINGULARITY_LIFETIME - 0.3) / FIXED_DT); i++) {
            stepSeconds(engine, FIXED_DT);
            if (orb.hitUnitIds.size >= SINGULARITY_MAX_HITS && orb.active) activeAfterFifth = true;
        }
        stepSeconds(engine, 1.1);

        const struck = dummies.filter((d) => orb.hitUnitIds.has(d.id));
        expect(struck).toHaveLength(SINGULARITY_MAX_HITS);
        expect(activeAfterFifth).toBe(true);
        // The rest were only knocked back: no contact damage.
        const shoved = dummies.filter((d) => orb.knockbackOnlyUnitIds.has(d.id));
        expect(shoved.length).toBeGreaterThan(0);
        for (const d of shoved) expect(struck).not.toContain(d);
        // Contact damage on the five it struck; every dummy also takes its pulses' damage.
        dummies.forEach((d, i) => {
            const pulses = orb.gravityWell?.nudgeCounts[d.id] ?? 0;
            const contact = struck.includes(d) ? SINGULARITY_DAMAGE : 0;
            expect(hp0[i]! - d.hp).toBe(contact + pulses * SINGULARITY_PULL_DAMAGE);
        });
        expect(singularities(engine).every((p) => !p.active)).toBe(true);
    });

    it('tugs a nearby enemy toward its centre at most 4 times, each tug weaker', () => {
        const { engine, player } = buildEngine();
        // Beside the flight path: its edge 25 px from the orb's edge at launch, so in reach but not touching.
        const probe = placeTargetDummy(engine, { x: 0, y: 0 }, 'probe');
        const offset = SINGULARITY_START_RADIUS + probe.radius + 25;
        probe.x = CASTER.x + player.radius + 40;
        probe.y = CASTER.y + offset;
        expect(25).toBeLessThan(SINGULARITY_PULL_REACH);

        castEast(engine, player);
        stepSeconds(engine, SINGULARITY_PREFIRE_TIME - 0.05);

        const nudges: { len: number; towardY: number }[] = [];
        let seen: Unit['nudge'] = null;
        let orb: Projectile | undefined;
        for (let i = 0; i < Math.round((SINGULARITY_LIFETIME + 0.3) / FIXED_DT); i++) {
            stepSeconds(engine, FIXED_DT);
            orb ??= singularities(engine)[0];
            const n = probe.nudge;
            // Each tug is a fresh nudge object; record it once.
            if (n && n !== seen) {
                nudges.push({ len: Math.hypot(n.nudgeVector.x, n.nudgeVector.y), towardY: n.nudgeVector.y });
            }
            seen = n;
        }

        expect(nudges.length).toBeGreaterThan(0);
        expect(nudges.length).toBeLessThanOrEqual(SINGULARITY_PULL_NUDGES.length);
        for (let i = 1; i < nudges.length; i++) expect(nudges[i]!.len).toBeLessThan(nudges[i - 1]!.len);
        expect(nudges.map((n) => Math.round(n.len))).toEqual(SINGULARITY_PULL_NUDGES.slice(0, nudges.length));
        // Pulled up toward the orb's path, never pushed away.
        for (const n of nudges) expect(n.towardY).toBeLessThan(0);
        expect(probe.y).toBeLessThan(CASTER.y + offset);
        expect(orb?.gravityWell?.nudgeCounts.probe).toBe(nudges.length);
        // Each tug's pulse also dealt its damage.
        expect(probe.maxHp - probe.hp).toBe(nudges.length * SINGULARITY_PULL_DAMAGE);
    });

    it('knocks an enemy it hits back along its travel, then stops pulling it but keeps pulsing damage on it', () => {
        const { engine, player } = buildEngine();
        const dummy = placeTargetDummy(engine, { x: CASTER.x + 80, y: CASTER.y }, 'dummy');
        const x0 = dummy.x;
        castEast(engine, player);

        let orb: Projectile | undefined;
        let hit = false;
        let countAtHit = 0;
        let seen: Unit['nudge'] = null;
        let tugsAfterHit = 0;
        for (let i = 0; i < Math.round((SINGULARITY_PREFIRE_TIME + SINGULARITY_LIFETIME) / FIXED_DT); i++) {
            stepSeconds(engine, FIXED_DT);
            orb ??= singularities(engine)[0];
            if (orb && !hit && orb.hitUnitIds.has(dummy.id)) {
                hit = true;
                countAtHit = orb.gravityWell?.nudgeCounts[dummy.id] ?? 0;
                seen = dummy.nudge;
            }
            const n = dummy.nudge;
            // Knockback is its own state (not a nudge), so any new nudge after the hit is a tug.
            if (hit && n && n !== seen) tugsAfterHit++;
            seen = n;
        }
        expect(hit).toBe(true);
        // Heavy knockback east (the orb's travel), well beyond any tug.
        expect(dummy.x - x0).toBeGreaterThan(40);
        // Let go once hit: no tugs after the hit, even though the slow orb catches up with it.
        expect(tugsAfterHit).toBe(0);
        // Its remaining pulses still land damage.
        const pulses = orb?.gravityWell?.nudgeCounts[dummy.id] ?? 0;
        expect(pulses).toBeGreaterThan(countAtHit);
        expect(pulses).toBeLessThanOrEqual(SINGULARITY_PULL_NUDGES.length);
        expect(dummy.maxHp - dummy.hp).toBe(SINGULARITY_DAMAGE + pulses * SINGULARITY_PULL_DAMAGE);
    });

    it('has 2 uses per round', () => {
        expect(SingularityAbility_0907.maxUses).toBe(SINGULARITY_USES_PER_ROUND);
        expect(SINGULARITY_USES_PER_ROUND).toBe(2);
        expect(SingularityAbility_0907.recoveries).toEqual([
            { chargeType: 'roundCharge', chargesPerRecovery: 1, usesRecovered: SINGULARITY_USES_PER_ROUND },
        ]);
    });

    it('holds the orb inside the caster, growing to full size just short of the launch point', () => {
        const caster = { x: 100, y: 200, radius: 20 };
        const dir = { x: 3, y: 4 };
        const start = singularityHeldOrb(caster, dir, 0);
        expect(start).toMatchObject({ x: 100, y: 200, radius: 0 });
        const mid = singularityHeldOrb(caster, dir, 0.5);
        expect(mid.radius).toBeCloseTo(SINGULARITY_START_RADIUS / 2);
        const full = singularityHeldOrb(caster, dir, 1);
        expect(full.radius).toBe(SINGULARITY_START_RADIUS);
        expect(full.pullRadius).toBe(SINGULARITY_START_RADIUS + SINGULARITY_PULL_REACH);
        // Along the aim, short of the launch point (the caster's edge).
        const out = Math.hypot(full.x - caster.x, full.y - caster.y);
        expect(out).toBeCloseTo(caster.radius * SINGULARITY_HELD_SHARE);
        expect(out).toBeLessThan(caster.radius);
        expect((full.x - caster.x) / out).toBeCloseTo(0.6);
        expect((full.y - caster.y) / out).toBeCloseTo(0.8);
    });

    it("keeps the orb on the caster's centre when there is no aim yet", () => {
        const caster = { x: 100, y: 200, radius: 20 };
        expect(singularityHeldOrb(caster, null, 1)).toMatchObject({ x: 100, y: 200, radius: SINGULARITY_START_RADIUS });
    });

    describe('windup preview', () => {
        /** The void core is the last filled circle the orb painter draws: report its centre. */
        function windupCoreCentre(active: Partial<ActiveAbility>): { x: number; y: number } {
            const caster = { id: 'c', x: 100, y: 200, radius: 20 } as unknown as Unit;
            let last = { x: NaN, y: NaN };
            let pending = { x: NaN, y: NaN };
            const gr = {
                clear() {},
                moveTo() {},
                lineTo() {},
                stroke() {},
                circle(x: number, y: number) { pending = { x, y }; },
                fill() { last = pending; },
            } as unknown as IAbilityPreviewGraphics;
            const cast = { abilityId: SINGULARITY_ABILITY_ID, startTime: 0, targets: [], ...active } as ActiveAbility;
            SingularityAbility_0907.renderActivePreview?.(gr, caster, cast, SINGULARITY_PREFIRE_TIME * 0.99);
            return last;
        }

        it("grows on the caster's centre while the aim is still to be picked (ITS)", () => {
            const centre = windupCoreCentre({ missingSelectLabels: [SINGULARITY_AIM_LABEL] });
            expect(centre.x).toBeCloseTo(100);
            expect(centre.y).toBeCloseTo(200);
        });

        it('grows out toward an aim picked with the order', () => {
            const centre = windupCoreCentre({ targets: [{ type: 'pixel', position: { x: 300, y: 200 } }] });
            expect(centre.x).toBeGreaterThan(110);
            expect(centre.y).toBeCloseTo(200);
        });
    });
});
