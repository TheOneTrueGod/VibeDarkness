import { describe, expect, it } from 'vitest';
import { getAbility, registerAbilityForTest } from '../../../abilities/AbilityRegistry';
import { getTotalAbilityDuration } from '../../../abilities/abilityTimings';
import { SWIFT_KEYWORD_TOOLTIP_LINE, WINDUP_MOVEMENT_MULTIPLIERS } from '../../../abilities/windupMovement';
import { getAbilityTooltipLines } from '../../../abilities/abilityTooltipLines';
import { canAttackBeBlocked } from '../../../abilities/blockingHelpers';
import { SpellCircleBehaviour } from '../../../abilities/CastBehaviours/SpellCircleBehaviour';
import { WIND_CUT_EFFECT_TYPE, WIND_CUT_PRESETS, windCutColors, windCutOuterRadius, type WindCutSpec } from '../../../game/effects/windCut';
import { Projectile } from '../../../game/projectiles/Projectile';
import type { TeamId } from '../../../game/teams';
import { FIXED_DT } from '../../../game/gameConstants';
import { SPELL_CIRCLE_STYLE_WINDDANCER } from '../../../game/spellCircles/spellCircles';
import type { EngineContext } from '../../../game/EngineContext';
import type { GameEngine } from '../../../game/GameEngine';
import { executeUnitAbility, interruptUnitAbilities } from '../../../game/units/unitAbilityLifecycle';
import { getUnitEffectiveSpeed } from '../../../game/units/unitAbilityQueries';
import { getCastElapsed } from '../../../game/time/actorClock';
import type { Unit } from '../../../game/units/Unit';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import { getKnockbackTierDef, KNOCKBACK_TOTAL_DISPLACEMENT_FACTOR } from '../../../crowdControl/knockbackKeywords';
import {
    GALE_SPIN_ABILITY_ID,
    GALE_SPIN_DAMAGE,
    GALE_SPIN_EXTRA_TURNS,
    galeSpinSeconds,
    GALE_SPIN_DURATION,
    GALE_SPIN_KNOCKBACK_TIER,
    GALE_SPIN_MAX_USES,
    GALE_SPIN_REACH_PX,
    GALE_SPIN_SPELL_CIRCLE_INTENSITY,
    GALE_SPIN_SPIN_AT,
    GALE_SPIN_SPIN_SEC,
    GALE_SPIN_TURNS,
    GALE_SPIN_WINDUP,
} from '../winddancerConstants';
import { GALE_SPIN_CONFIRM_LABEL, GaleSpinAbility_1704, GaleSpinCard_1704 } from './1704Ability';
import { getInteractiveTargetDefsFromTimings } from '../../../abilities/targeting';
import { giveMomentum } from '../winddancerTestHelpers';

const P = TINY_BATTLE_PLAYER_ID;
/** Hitstop lets world time run ahead of the cast clock; this is enough ticks to catch the cast up. */
const MAX_CAST_CATCH_UP_TICKS = 600;
registerAbilityForTest(GaleSpinAbility_1704);

function stepSeconds(engine: GameEngine, seconds: number): void {
    const ticks = Math.round(seconds / FIXED_DT);
    for (let i = 0; i < ticks; i++) {
        engine.waitingForOrders = null;
        engine.isPaused = false;
        (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
    }
}

function stepUntilCast(engine: GameEngine, player: Unit, castTime: number): void {
    const elapsed = () => {
        const active = player.activeAbilities.find((a) => a.abilityId === GALE_SPIN_ABILITY_ID);
        return active ? getCastElapsed(player, active, engine) : Number.POSITIVE_INFINITY;
    };
    for (let i = 0; i < MAX_CAST_CATCH_UP_TICKS && elapsed() < castTime; i++) stepSeconds(engine, FIXED_DT);
}

/** Caster at (200, 200) and one dummy on each side, plus a dummy well out of reach. */
function buildSpinEngine() {
    const engine = buildTinyBattleEngine({ gridW: 12, gridH: 12, localPlayerId: P, grass: true });
    const player = spawnTinyPlayerUnit(engine, { playerId: P, x: 200, y: 200, abilities: [GALE_SPIN_ABILITY_ID] });
    giveMomentum(engine, player);
    const east = placeTargetDummy(engine, { x: 260, y: 200 }, 'east');
    // Centre-to-centre gap that keeps a dummy's edge well inside the reach (measured from the caster's edge).
    const gap = player.radius + east.radius + GALE_SPIN_REACH_PX / 2;
    east.x = 200 + gap;
    const ring: Record<string, Unit> = {
        east,
        west: placeTargetDummy(engine, { x: 200 - gap, y: 200 }, 'west'),
        south: placeTargetDummy(engine, { x: 200, y: 200 + gap }, 'south'),
        north: placeTargetDummy(engine, { x: 200, y: 200 - gap }, 'north'),
    };
    const far = placeTargetDummy(engine, { x: 200 + 220, y: 200 }, 'far');
    stepSeconds(engine, FIXED_DT);
    return { engine, player, ring, far };
}

function cast(engine: GameEngine, player: Unit): void {
    executeUnitAbility(player, GaleSpinAbility_1704, [], engine as unknown as EngineContext);
}

describe('GaleSpinAbility_1704 definition', () => {
    it('has a 0.7 s heavy windup under the Eye of the storm circle', () => {
        expect(GaleSpinCard_1704.abilityId).toBe(GALE_SPIN_ABILITY_ID);
        expect(GaleSpinAbility_1704.windupMovement).toBe('heavy');
        expect(GaleSpinAbility_1704.windupMovementUntil).toBeCloseTo(GALE_SPIN_SPIN_AT + GALE_SPIN_SPIN_SEC);
        expect(GaleSpinAbility_1704.maxUses).toBe(GALE_SPIN_MAX_USES);
        const [windup] = GaleSpinAbility_1704.abilityTimings as Array<{
            id: string; start: number; end: number; castBehaviours?: Array<{ behaviour: unknown }>;
        }>;
        expect([windup.id, windup.start, windup.end]).toEqual(['windup', 0, GALE_SPIN_WINDUP]);
        const circle = windup.castBehaviours![0].behaviour as SpellCircleBehaviour;
        expect(circle).toBeInstanceOf(SpellCircleBehaviour);
        expect(circle.config.style).toBe(SPELL_CIRCLE_STYLE_WINDDANCER);
        expect(circle.config.intensity).toBe(GALE_SPIN_SPELL_CIRCLE_INTENSITY);
        expect(getTotalAbilityDuration(GaleSpinAbility_1704)).toBeCloseTo(GALE_SPIN_DURATION);
    });

    it('asks for a click to confirm right after the windup, just before the spin hits', () => {
        const defs = getInteractiveTargetDefsFromTimings(GaleSpinAbility_1704);
        expect(defs).toHaveLength(1);
        expect(defs[0]).toMatchObject({ kind: 'confirmRadius', label: GALE_SPIN_CONFIRM_LABEL });
        const timings = GaleSpinAbility_1704.abilityTimings as Array<{ id: string; start: number; end: number }>;
        const confirm = timings.find((t) => t.id === 'confirm')!;
        const spin = timings.find((t) => t.id === 'spin')!;
        expect(confirm.start).toBe(GALE_SPIN_WINDUP);
        expect(spin.start).toBeCloseTo(confirm.end);
    });

    it('shows the damage and how many times the spin hits', () => {
        const line = GaleSpinAbility_1704.getTooltipText()[0];
        expect(line).toContain(`{${GALE_SPIN_DAMAGE}} damage`);
        expect(line).toContain(`{${GALE_SPIN_TURNS}} times`);
    });

    it('does not show the Swift keyword', () => {
        expect(getAbilityTooltipLines(GaleSpinAbility_1704)).not.toContain(SWIFT_KEYWORD_TOOLTIP_LINE);
        expect(getAbility(GALE_SPIN_ABILITY_ID)).toBe(GaleSpinAbility_1704);
    });
});

describe('GaleSpinAbility_1704 in a battle', () => {
    it('destroys effects hostile to the caster within reach, leaving friendly and distant ones', () => {
        const { engine, player } = buildSpinEngine();
        const place = (effectType: string, layer: 'ground' | 'air', col: number, row: number, teamId: TeamId) =>
            engine.terrainLayers.add({
                id: `${effectType}_${col}_${row}`,
                layer,
                effectType,
                placedAtGameTime: 0,
                teamId,
                area: { type: 'cell', col, row },
                params: {},
            });
        place('dark_thorn', 'ground', 5, 4, 'enemy');
        place('miasma', 'air', 4, 5, 'enemy');
        place('miasma', 'air', 4, 4, 'player');
        place('bramble_slow', 'ground', 5, 5, 'player');
        place('dark_thorn', 'ground', 9, 5, 'enemy');
        cast(engine, player);
        stepUntilCast(engine, player, GALE_SPIN_SPIN_AT + 0.1);

        expect(engine.terrainLayers.getEffectAt('ground', 5, 4)).toBeFalsy();
        expect(engine.terrainLayers.getEffectAt('air', 4, 5)).toBeFalsy();
        expect(engine.terrainLayers.getEffectAt('air', 4, 4)?.effectType).toBe('miasma');
        expect(engine.terrainLayers.getEffectAt('ground', 5, 5)?.effectType).toBe('bramble_slow');
        expect(engine.terrainLayers.getEffectAt('ground', 9, 5)?.effectType).toBe('dark_thorn');
    });

    it('first turn hits every enemy in reach once, spins them clockwise around the caster and stuns them, leaving a far enemy alone', () => {
        const { engine, player, ring, far } = buildSpinEngine();
        const start = new Map(Object.entries(ring).map(([id, u]) => [id, { x: u.x, y: u.y, hp: u.hp }]));
        const farHp = far.hp;
        const push = getKnockbackTierDef(GALE_SPIN_KNOCKBACK_TIER)!.magnitude * KNOCKBACK_TOTAL_DISPLACEMENT_FACTOR;

        cast(engine, player);
        // Long enough for the knockback to finish, and still inside the stun.
        stepSeconds(engine, GALE_SPIN_WINDUP + 0.35);

        for (const [id, unit] of Object.entries(ring)) {
            const from = start.get(id)!;
            expect(unit.hp, `${id} hit once`).toBe(from.hp - GALE_SPIN_DAMAGE);
            expect(unit.hasBuff('stunned'), `${id} stunned`).toBe(true);
            const rx = from.x - player.x;
            const ry = from.y - player.y;
            const rlen = Math.hypot(rx, ry);
            // Clockwise on screen: perpendicular to the line from the caster to where the target was.
            const along = ((unit.x - from.x) * -ry + (unit.y - from.y) * rx) / rlen;
            expect(along, `${id} spun clockwise around the caster`).toBeGreaterThan(push * 0.5);
        }
        expect(far.hp).toBe(farHp);
        expect(far.hasBuff('stunned')).toBe(false);
    });

    it('hits enemies still in reach again on each later turn of the spin', () => {
        const { engine, player, ring, far } = buildSpinEngine();
        const startHp = new Map(Object.entries(ring).map(([id, u]) => [id, u.hp]));
        const farHp = far.hp;

        cast(engine, player);
        stepSeconds(engine, GALE_SPIN_SPIN_AT + GALE_SPIN_SPIN_SEC + 0.05);

        for (const [id, unit] of Object.entries(ring)) {
            expect(unit.hp, `${id} hit on every turn`).toBe(startHp.get(id)! - GALE_SPIN_DAMAGE * GALE_SPIN_TURNS);
        }
        expect(far.hp).toBe(farHp);
    });

    it('spawns a wind cut that follows the caster when the spin lands', () => {
        const { engine, player } = buildSpinEngine();
        cast(engine, player);
        stepSeconds(engine, GALE_SPIN_WINDUP - 0.05);
        const cuts = () => engine.effects.filter((e) => e.effectType === WIND_CUT_EFFECT_TYPE);
        expect(cuts()).toHaveLength(0);
        stepSeconds(engine, 0.1);
        expect(cuts()).toHaveLength(1);
        expect(cuts()[0].effectData.followUnitId).toBe(player.id);
    });

    it('walks at a quarter speed through the windup and the spin, and at full speed once it cools down', () => {
        const { engine, player } = buildSpinEngine();
        cast(engine, player);
        expect(player.activeAbilities).toHaveLength(1);
        const heavy = player.speed * WINDUP_MOVEMENT_MULTIPLIERS.heavy;
        const speed = () => getUnitEffectiveSpeed(player, engine.gameTime);
        const elapsed = () => {
            const active = player.activeAbilities.find((a) => a.abilityId === GALE_SPIN_ABILITY_ID);
            return active ? getCastElapsed(player, active, engine) : Number.POSITIVE_INFINITY;
        };
        // Each cut hitstops the caster, so world time runs ahead of the cast clock.
        const stepUntil = (castTime: number) => {
            for (let i = 0; i < MAX_CAST_CATCH_UP_TICKS && elapsed() < castTime; i++) stepSeconds(engine, FIXED_DT);
        };
        stepSeconds(engine, 0.1);
        expect(speed()).toBeCloseTo(heavy);
        stepUntil(GALE_SPIN_SPIN_AT + 0.05);
        expect(speed()).toBeCloseTo(heavy);
        stepUntil(GALE_SPIN_SPIN_AT + GALE_SPIN_SPIN_SEC + 0.05);
        expect(speed()).toBe(player.speed);
    });

    it('spins the blade round the caster three times', () => {
        const { engine, player } = buildSpinEngine();
        cast(engine, player);
        stepSeconds(engine, GALE_SPIN_WINDUP + 0.05);
        const cut = engine.effects.find((e) => e.effectType === WIND_CUT_EFFECT_TYPE);
        const spec = (cut?.effectData as { spec: WindCutSpec } | undefined)?.spec;
        expect(spec?.sweep).toMatchObject({ kind: 'spin', turns: GALE_SPIN_TURNS });
        expect(GALE_SPIN_TURNS).toBe(3);
    });

    it('Longer Gale adds two turns, hits on each, and keeps the caster heavy until the longer spin ends', () => {
        const turns = GALE_SPIN_TURNS + GALE_SPIN_EXTRA_TURNS;
        const { engine, player, ring } = buildSpinEngine();
        player.abilityModifiers = { [GALE_SPIN_ABILITY_ID]: { repeatCountFlat: GALE_SPIN_EXTRA_TURNS } };
        const startHp = new Map(Object.entries(ring).map(([id, u]) => [id, u.hp]));
        cast(engine, player);
        stepUntilCast(engine, player, GALE_SPIN_WINDUP + 0.05);
        const cut = engine.effects.find((e) => e.effectType === WIND_CUT_EFFECT_TYPE);
        const spec = (cut?.effectData as { spec: WindCutSpec } | undefined)?.spec;
        expect(spec?.sweep).toMatchObject({ kind: 'spin', turns });
        stepUntilCast(engine, player, GALE_SPIN_SPIN_AT + galeSpinSeconds(turns) + 0.05);

        for (const [id, unit] of Object.entries(ring)) {
            expect(unit.hp, `${id} hit on every extra turn`).toBe(startHp.get(id)! - GALE_SPIN_DAMAGE * turns);
        }
        expect(getUnitEffectiveSpeed(player, engine.gameTime)).toBe(player.speed);
        expect(GaleSpinAbility_1704.getWindupMovementUntil!(player)).toBeCloseTo(GALE_SPIN_SPIN_AT + galeSpinSeconds(turns));
        expect(getTotalAbilityDuration(GaleSpinAbility_1704)).toBeCloseTo(GALE_SPIN_DURATION);
    });

    it('blocks attacks from every direction while the spin is turning, and not during the windup', () => {
        const { engine, player } = buildSpinEngine();
        cast(engine, player);
        stepUntilCast(engine, player, GALE_SPIN_WINDUP * 0.5);
        expect(canAttackBeBlocked(player, player.x + 80, player.y, engine.gameTime)).toBe(false);
        stepUntilCast(engine, player, GALE_SPIN_SPIN_AT + 0.05);
        for (const [dx, dy] of [[80, 0], [-80, 0], [0, 80], [0, -80]] as const) {
            expect(canAttackBeBlocked(player, player.x + dx, player.y + dy, engine.gameTime)).toBe(true);
        }
    });

    it('wipes enemy projectiles inside the slash, from the caster out to its outside edge', () => {
        const { engine, player } = buildSpinEngine();
        const reach = player.radius + GALE_SPIN_REACH_PX;
        const outer = windCutOuterRadius({
            ...WIND_CUT_PRESETS.cycloneSpin(reach, GALE_SPIN_TURNS),
            durationSec: GALE_SPIN_SPIN_SEC,
            facing: 0,
            colors: windCutColors(),
        });
        const shot = (angle: number, dist: number, team: TeamId) => {
            const p = new Projectile({
                x: player.x + Math.cos(angle) * dist,
                y: player.y + Math.sin(angle) * dist,
                velocityX: 0,
                velocityY: 0,
                damage: 1,
                sourceTeamId: team,
                sourceUnitId: 'shooter',
                sourceAbilityId: 'test_shot',
                maxDistance: 1000,
            });
            engine.addProjectile(p);
            return p;
        };
        // Close to the caster, between the north and east dummies: inside the opening wedge of the spin
        // (it starts pointing up and turns clockwise).
        const inside = shot(-0.4, player.radius + 10, 'enemy');
        const friendly = shot(-0.4, player.radius + 18, 'player');
        // South-west, which the opening wedge has not reached yet.
        const notYet = shot(2.2, player.radius + 10, 'enemy');
        const pastEdge = shot(-0.4, outer + 40, 'enemy');

        cast(engine, player);
        stepUntilCast(engine, player, GALE_SPIN_SPIN_AT + 0.05);
        expect(inside.active).toBe(false);
        expect(friendly.active).toBe(true);
        expect(notYet.active).toBe(true);
        expect(pastEdge.active).toBe(true);

        stepUntilCast(engine, player, GALE_SPIN_SPIN_AT + GALE_SPIN_SPIN_SEC);
        expect(notYet.active).toBe(false);
        expect(friendly.active).toBe(true);
        expect(pastEdge.active).toBe(true);
    });

    it('blocks enemy projectiles the blade head passes over, and leaves friendly and far ones', () => {
        const { engine, player } = buildSpinEngine();
        const headAt = player.radius + GALE_SPIN_REACH_PX;
        const shot = (angle: number, dist: number, team: TeamId) => {
            const p = new Projectile({
                x: player.x + Math.cos(angle) * dist,
                y: player.y + Math.sin(angle) * dist,
                velocityX: 0,
                velocityY: 0,
                damage: 1,
                sourceTeamId: team,
                sourceUnitId: 'shooter',
                sourceAbilityId: 'test_shot',
                maxDistance: 1000,
            });
            engine.addProjectile(p);
            return p;
        };
        // Hanging in the air where the head passes, round the whole circle.
        const onPath = [0.5, 2.2, 3.6, 5].map((a) => shot(a, headAt, 'enemy'));
        // Inside the disk, close to the caster, so a dummy spun around the ring cannot run into it.
        const friendly = shot(0.8, player.radius + 12, 'player');
        const far = shot(0.8, headAt * 3, 'enemy');

        cast(engine, player);
        stepSeconds(engine, GALE_SPIN_WINDUP - 0.05);
        expect(onPath.every((p) => p.active), 'nothing blocked during the windup').toBe(true);
        stepSeconds(engine, GALE_SPIN_DURATION);

        expect(onPath.map((p) => p.active)).toEqual([false, false, false, false]);
        expect(friendly.active).toBe(true);
        expect(far.active).toBe(true);
    });

    it('does nothing when the windup is interrupted', () => {
        const { engine, player, ring } = buildSpinEngine();
        const hp = Object.fromEntries(Object.entries(ring).map(([id, u]) => [id, u.hp]));
        cast(engine, player);
        stepSeconds(engine, 0.3);
        interruptUnitAbilities(player, engine as unknown as EngineContext);
        expect(player.activeAbilities).toHaveLength(0);

        stepSeconds(engine, GALE_SPIN_DURATION);
        for (const [id, unit] of Object.entries(ring)) expect(unit.hp, id).toBe(hp[id]);
        expect(engine.effects.some((e) => e.effectType === WIND_CUT_EFFECT_TYPE)).toBe(false);
    });
});
