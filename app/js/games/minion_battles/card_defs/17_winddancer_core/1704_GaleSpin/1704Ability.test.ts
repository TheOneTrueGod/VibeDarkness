import { describe, expect, it } from 'vitest';
import { getAbility, registerAbilityForTest } from '../../../abilities/AbilityRegistry';
import { getTotalAbilityDuration } from '../../../abilities/abilityTimings';
import { SWIFT_KEYWORD_TOOLTIP_LINE } from '../../../abilities/windupMovement';
import { getAbilityTooltipLines } from '../../../abilities/abilityTooltipLines';
import { SpellCircleBehaviour } from '../../../abilities/CastBehaviours/SpellCircleBehaviour';
import { WIND_CUT_EFFECT_TYPE, type WindCutSpec } from '../../../game/effects/windCut';
import { Projectile } from '../../../game/projectiles/Projectile';
import type { TeamId } from '../../../game/teams';
import { FIXED_DT } from '../../../game/gameConstants';
import { SPELL_CIRCLE_STYLE_WINDDANCER } from '../../../game/spellCircles/spellCircles';
import type { EngineContext } from '../../../game/EngineContext';
import type { GameEngine } from '../../../game/GameEngine';
import { executeUnitAbility, interruptUnitAbilities } from '../../../game/units/unitAbilityLifecycle';
import { getUnitEffectiveSpeed } from '../../../game/units/unitAbilityQueries';
import type { Unit } from '../../../game/units/Unit';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import {
    GALE_SPIN_ABILITY_ID,
    GALE_SPIN_DAMAGE,
    GALE_SPIN_DURATION,
    GALE_SPIN_MAX_USES,
    GALE_SPIN_NUDGE_PX,
    GALE_SPIN_REACH_PX,
    GALE_SPIN_SPELL_CIRCLE_INTENSITY,
    GALE_SPIN_TURNS,
    GALE_SPIN_WINDUP,
} from '../winddancerConstants';
import { GALE_SPIN_CONFIRM_LABEL, GaleSpinAbility_1704, GaleSpinCard_1704 } from './1704Ability';
import { getInteractiveTargetDefsFromTimings } from '../../../abilities/targeting';
import { giveMomentum } from '../winddancerTestHelpers';

const P = TINY_BATTLE_PLAYER_ID;
registerAbilityForTest(GaleSpinAbility_1704);

function stepSeconds(engine: GameEngine, seconds: number): void {
    const ticks = Math.round(seconds / FIXED_DT);
    for (let i = 0; i < ticks; i++) {
        engine.waitingForOrders = null;
        engine.isPaused = false;
        (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
    }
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
    it('has a 0.7 s Swift windup under the Eye of the storm circle', () => {
        expect(GaleSpinCard_1704.abilityId).toBe(GALE_SPIN_ABILITY_ID);
        expect(GaleSpinAbility_1704.windupMovement).toBe('swift');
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

    it('shows the Swift keyword line in its tooltip', () => {
        expect(getAbilityTooltipLines(GaleSpinAbility_1704)).toContain(SWIFT_KEYWORD_TOOLTIP_LINE);
        expect(getAbility(GALE_SPIN_ABILITY_ID)).toBe(GaleSpinAbility_1704);
    });
});

describe('GaleSpinAbility_1704 in a battle', () => {
    it('hits every enemy in reach once and pushes each one outward, leaving a far enemy alone', () => {
        const { engine, player, ring, far } = buildSpinEngine();
        const start = new Map(Object.entries(ring).map(([id, u]) => [id, { x: u.x, y: u.y, hp: u.hp }]));
        const farHp = far.hp;

        cast(engine, player);
        stepSeconds(engine, GALE_SPIN_DURATION + 0.3);

        for (const [id, unit] of Object.entries(ring)) {
            const from = start.get(id)!;
            expect(unit.hp, `${id} hit once`).toBe(from.hp - GALE_SPIN_DAMAGE);
            const before = Math.hypot(from.x - player.x, from.y - player.y);
            const after = Math.hypot(unit.x - player.x, unit.y - player.y);
            expect(after - before, `${id} pushed outward`).toBeGreaterThan(GALE_SPIN_NUDGE_PX * 0.8);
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

    it('lets the caster walk at full speed through the windup, and not slower after it', () => {
        const { engine, player } = buildSpinEngine();
        cast(engine, player);
        expect(player.activeAbilities).toHaveLength(1);
        const castStart = player.activeAbilities[0].startTime;
        expect(getUnitEffectiveSpeed(player, castStart + 0.1)).toBe(player.speed);
        expect(getUnitEffectiveSpeed(player, castStart + GALE_SPIN_WINDUP - 0.05)).toBe(player.speed);
        expect(getUnitEffectiveSpeed(player, castStart + GALE_SPIN_WINDUP + 0.05)).toBe(player.speed);
    });

    it('spins the blade round the caster twice', () => {
        const { engine, player } = buildSpinEngine();
        cast(engine, player);
        stepSeconds(engine, GALE_SPIN_WINDUP + 0.05);
        const cut = engine.effects.find((e) => e.effectType === WIND_CUT_EFFECT_TYPE);
        const spec = (cut?.effectData as { spec: WindCutSpec } | undefined)?.spec;
        expect(spec?.sweep).toMatchObject({ kind: 'spin', turns: GALE_SPIN_TURNS });
        expect(GALE_SPIN_TURNS).toBe(2);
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
        // Hanging in the air where the head passes, round the whole circle (head on its first turn and its second).
        const onPath = [0.5, 2.2, 3.6, 5].map((a) => shot(a, headAt, 'enemy'));
        // Between the east and south dummies, so a friendly shot does not hang on one of them.
        const friendly = shot(0.8, headAt, 'player');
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
