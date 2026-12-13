/**
 * Whirling Edge (1705): a straight throw to the aim, a one-second spin there at triple size, the flight
 * hit and the spin's extra copy of the damage, the Momentum cost and the spell circle.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { registerAbilityForTest } from '../../../abilities/AbilityRegistry';
import { getDerivedAbilityTooltipLines } from '../../../abilities/abilityTooltipLines';
import { getWindupMovementMultiplier, SWIFT_KEYWORD_TOOLTIP_LINE, WINDUP_MOVEMENT_MULTIPLIERS } from '../../../abilities/windupMovement';
import { getSelectTargetDefsFromTimings } from '../../../abilities/targeting';
import { isAbilityTimingInterval } from '../../../abilities/abilityTimings';
import { findPreviewDeferredSelectLabel } from '../../../game/interaction/selectTargetLookahead';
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
    WHIRLING_EDGE_EXTRA_THROWS,
    WHIRLING_EDGE_FLIGHT_BEFORE_COMBO,
    WHIRLING_EDGE_SECOND_THROW_COMBO_ABOVE,
    WHIRLING_EDGE_SECOND_THROW_DELAY,
    WHIRLING_EDGE_MOMENTUM_COST,
    WHIRLING_EDGE_RANGE,
    WHIRLING_EDGE_SPELL_CIRCLE_INTENSITY,
    WHIRLING_EDGE_WINDUP,
    WHIRLING_EDGE_STATION_RADIUS_SCALE,
} from '../winddancerConstants';
import { SpellCircleBehaviour } from '../../../abilities/CastBehaviours/SpellCircleBehaviour';
import { SPELL_CIRCLE_STYLE_WINDDANCER } from '../../../game/spellCircles/spellCircles';
import { ResourceId } from '../../../resources/resourceIds';
import { giveMomentum } from '../winddancerTestHelpers';
import { WindSlashAbility_1703 } from '../1703_WindSlash/1703Ability';
import {
    WHIRLING_EDGE_PROJECTILE_RADIUS,
    WHIRLING_EDGE_SECOND_THROW_LABEL,
    WHIRLING_EDGE_THROW_LABEL,
    WhirlingEdgeAbility_1705,
    WhirlingEdgeCard_1705,
} from './1705Ability';

const ID = WhirlingEdgeAbility_1705.id;
const THROW_FROM = { x: 120, y: 240 };
/** Aim point: the full range east. A closer aim is used to check the disc stops at the target. */
const AIM = { x: THROW_FROM.x + WHIRLING_EDGE_RANGE, y: THROW_FROM.y };
const MAX_TICKS = 400;

const px = (x: number, y: number): ResolvedTarget => ({ type: 'pixel', position: { x, y } });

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

    it('is a two-use card with one pick, where to throw (no slide), heavy in the windup and stopped until the combo plane', () => {
        expect(WhirlingEdgeCard_1705.abilityId).toBe(ID);
        const ability = WhirlingEdgeAbility_1705;
        const throwEnd = WHIRLING_EDGE_WINDUP + WHIRLING_EDGE_FLIGHT_BEFORE_COMBO;
        expect(ability.windupMovement).toBe('heavy');
        expect(ability.movementSpans).toEqual([{ preset: 'stopped', from: WHIRLING_EDGE_WINDUP, until: throwEnd }]);
        expect(getDerivedAbilityTooltipLines(ability)).not.toContain(SWIFT_KEYWORD_TOOLTIP_LINE);
        expect(getWindupMovementMultiplier(ability, WHIRLING_EDGE_WINDUP / 2)).toBe(WINDUP_MOVEMENT_MULTIPLIERS.heavy);
        expect(getWindupMovementMultiplier(ability, WHIRLING_EDGE_WINDUP)).toBe(WINDUP_MOVEMENT_MULTIPLIERS.stopped);
        expect(getWindupMovementMultiplier(ability, throwEnd - 0.01)).toBe(WINDUP_MOVEMENT_MULTIPLIERS.stopped);
        expect(getWindupMovementMultiplier(ability, throwEnd)).toBe(1);
        const labels = getSelectTargetDefsFromTimings(ability).map((d) => d.label);
        expect(labels).toEqual([WHIRLING_EDGE_THROW_LABEL]);
    });

    function selectLabels(player: Unit): string[] {
        const timings = WhirlingEdgeAbility_1705.getAbilityTimings!(player);
        return timings.filter(isAbilityTimingInterval).filter((t) => t.targetDef?.kind === 'select').map((t) => (
            t.targetDef && 'label' in t.targetDef ? t.targetDef.label : ''
        ));
    }

    it('Second Edge throws once unless this cast\'s combo count is above the threshold', () => {
        const { eng, player } = build();
        player.abilityModifiers = { [ID]: { repeatCountFlat: WHIRLING_EDGE_EXTRA_THROWS } };
        expect(selectLabels(player)).toEqual([WHIRLING_EDGE_THROW_LABEL]);

        player.pendingComboCount = WHIRLING_EDGE_SECOND_THROW_COMBO_ABOVE;
        expect(selectLabels(player)).toEqual([WHIRLING_EDGE_THROW_LABEL]);
        const shallowTip = WhirlingEdgeAbility_1705.getTooltipText!({ getLocalPlayerUnit: () => player }).join(' ');
        expect(shallowTip).not.toContain('blades');

        throwDisc(eng, player);
        const seen = new Set<string>();
        let castCombo: number | undefined;
        let pausedForSecond = false;
        for (let i = 0; i < MAX_TICKS; i++) {
            const cast = player.activeAbilities.find((a) => a.abilityId === ID);
            if (cast) castCombo = cast.comboCount;
            if (cast?.awaitingPickLabel === WHIRLING_EDGE_SECOND_THROW_LABEL) pausedForSecond = true;
            for (const p of eng.projectiles) {
                if (p.projectileType === WIND_WHIRL_PROJECTILE_TYPE) seen.add(p.id);
            }
            if (!cast && seen.size > 0) break;
            if (eng.waitingForOrders) {
                for (const w of eng.waitingForOrders.waiters) {
                    eng.state.orderMgr.applyOrder({ unitId: w.unitId, abilityId: 'wait', targets: [], endTurn: true });
                }
                eng.tryResumeParallel();
            }
            eng.stepSimulationFixedTicks(1);
        }
        expect(castCombo).toBe(WHIRLING_EDGE_SECOND_THROW_COMBO_ABOVE);
        expect(pausedForSecond).toBe(false);
        expect(seen.size).toBe(1);
    });

    it('Second Edge pauses for a second aim just after the first disc leaves, then throws another, when the combo count is above the threshold', () => {
        const { eng, player } = build();
        player.abilityModifiers = { [ID]: { repeatCountFlat: WHIRLING_EDGE_EXTRA_THROWS } };
        player.pendingComboCount = WHIRLING_EDGE_SECOND_THROW_COMBO_ABOVE + 1;
        const deepTip = WhirlingEdgeAbility_1705.getTooltipText!({ getLocalPlayerUnit: () => player }).join(' ');
        expect(deepTip).toContain(`Throw {${1 + WHIRLING_EDGE_EXTRA_THROWS}} blades`);
        const timings = WhirlingEdgeAbility_1705.getAbilityTimings!(player);
        const selects = timings.filter(isAbilityTimingInterval).filter((t) => t.targetDef?.kind === 'select');
        expect(selects.map((t) => t.targetDef && 'label' in t.targetDef ? t.targetDef.label : '')).toEqual([
            WHIRLING_EDGE_THROW_LABEL,
            WHIRLING_EDGE_SECOND_THROW_LABEL,
        ]);
        expect(selects[1]!.start - selects[0]!.start).toBeCloseTo(WHIRLING_EDGE_SECOND_THROW_DELAY);
        const stoppedUntil = WHIRLING_EDGE_WINDUP + WHIRLING_EDGE_SECOND_THROW_DELAY + WHIRLING_EDGE_FLIGHT_BEFORE_COMBO;
        expect(getWindupMovementMultiplier(WhirlingEdgeAbility_1705, stoppedUntil - 0.01, player)).toBe(WINDUP_MOVEMENT_MULTIPLIERS.stopped);
        expect(getWindupMovementMultiplier(WhirlingEdgeAbility_1705, stoppedUntil, player)).toBe(1);

        const secondAim = { x: THROW_FROM.x, y: THROW_FROM.y - WHIRLING_EDGE_RANGE };
        eng.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: ID,
            targets: [px(AIM.x, AIM.y)],
            targetsByLabel: { [WHIRLING_EDGE_THROW_LABEL]: px(AIM.x, AIM.y) },
            missingSelectLabels: [WHIRLING_EDGE_SECOND_THROW_LABEL],
            endTurn: true,
        });
        let spawnedAt: number | undefined;
        let pausedAt: number | undefined;
        const seen = new Set<string>();
        for (let i = 0; i < MAX_TICKS && pausedAt === undefined; i++) {
            const cast = player.activeAbilities.find((a) => a.abilityId === ID);
            for (const p of eng.projectiles) {
                if (p.projectileType === WIND_WHIRL_PROJECTILE_TYPE) seen.add(p.id);
            }
            if (spawnedAt === undefined && seen.size > 0) spawnedAt = eng.tickTime;
            if (eng.waitingForOrders && cast?.awaitingPickLabel === WHIRLING_EDGE_SECOND_THROW_LABEL) {
                pausedAt = eng.tickTime;
                break;
            }
            if (eng.waitingForOrders) {
                for (const w of eng.waitingForOrders.waiters) {
                    eng.state.orderMgr.applyOrder({ unitId: w.unitId, abilityId: 'wait', targets: [], endTurn: true });
                }
                eng.tryResumeParallel();
            }
            eng.stepSimulationFixedTicks(1);
        }
        expect(seen.size).toBe(1);
        expect(spawnedAt).toBeDefined();
        expect(pausedAt).toBeDefined();
        expect(Math.abs(pausedAt! - spawnedAt! - WHIRLING_EDGE_SECOND_THROW_DELAY)).toBeLessThan(3 * FIXED_DT);

        eng.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: ID,
            targets: [px(AIM.x, AIM.y), px(secondAim.x, secondAim.y)],
            targetsByLabel: {
                [WHIRLING_EDGE_THROW_LABEL]: px(AIM.x, AIM.y),
                [WHIRLING_EDGE_SECOND_THROW_LABEL]: px(secondAim.x, secondAim.y),
            },
            updateTargets: true,
            endTurn: true,
        });
        for (let i = 0; i < MAX_TICKS && seen.size < 2; i++) {
            for (const p of eng.projectiles) {
                if (p.projectileType === WIND_WHIRL_PROJECTILE_TYPE) {
                    seen.add(p.id);
                    if (p.velocityY < 0) expect(Math.abs(p.velocityX)).toBeLessThan(Math.abs(p.velocityY));
                }
            }
            if (eng.waitingForOrders) {
                for (const w of eng.waitingForOrders.waiters) {
                    eng.state.orderMgr.applyOrder({ unitId: w.unitId, abilityId: 'wait', targets: [], endTurn: true });
                }
                eng.tryResumeParallel();
            }
            eng.stepSimulationFixedTicks(1);
        }
        expect(seen.size).toBe(1 + WHIRLING_EDGE_EXTRA_THROWS);
    });

    it('asks for the aim after the windup, just before the disc leaves, not before the cast', () => {
        const { eng, player } = build();
        expect(findPreviewDeferredSelectLabel(WhirlingEdgeAbility_1705, player, eng)).toBeNull();
        eng.state.orderMgr.applyOrder({
            unitId: player.id,
            abilityId: ID,
            targets: [],
            targetsByLabel: {},
            endTurn: true,
        });
        const startedAt = eng.tickTime;
        let pausedAt: number | undefined;
        for (let i = 0; i < MAX_TICKS && pausedAt === undefined; i++) {
            eng.stepSimulationFixedTicks(1);
            const cast = player.activeAbilities.find((a) => a.abilityId === ID);
            if (cast?.awaitingPickLabel === WHIRLING_EDGE_THROW_LABEL || eng.waitingForTargetInput) pausedAt = eng.tickTime;
        }
        expect(pausedAt).toBeDefined();
        expect(Math.abs(pausedAt! - startedAt - WHIRLING_EDGE_WINDUP)).toBeLessThan(3 * FIXED_DT);
        expect(disc(eng)).toBeUndefined();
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
        // Paid its cost, and the cast gives nothing back.
        expect(player.getResource(ResourceId.Momentum)!.current).toBe(0);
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

    it('throws from where the caster stands', () => {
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

    it('flies straight to the aim, sits there at triple size, then expires', () => {
        const { eng, player } = build();
        throwDisc(eng, player);
        const path: Array<{ x: number; y: number }> = [];
        let thrown: Projectile | undefined;
        let sat = false;
        for (let i = 0; i < MAX_TICKS; i++) {
            run(eng, 1);
            thrown = thrown ?? disc(eng);
            if (!thrown) continue;
            path.push({ x: thrown.x, y: thrown.y });
            if (thrown.station?.started) {
                sat = true;
                expect(Math.hypot(thrown.x - AIM.x, thrown.y - AIM.y)).toBeLessThan(8);
                expect(thrown.radius).toBeCloseTo(WHIRLING_EDGE_PROJECTILE_RADIUS * WHIRLING_EDGE_STATION_RADIUS_SCALE);
                break;
            }
        }
        expect(sat).toBe(true);
        for (const p of path) expect(Math.abs(p.y - THROW_FROM.y)).toBeLessThan(4);
        // It stays for the second, then is gone.
        run(eng, MAX_TICKS);
        expect(disc(eng)?.active ?? false).toBe(false);
    });

    it('stops at a closer aim instead of flying the whole range', () => {
        const close = { x: THROW_FROM.x + 70, y: THROW_FROM.y };
        const { eng, player } = build();
        throwDisc(eng, player, close);
        let satAt: { x: number; y: number } | undefined;
        for (let i = 0; i < MAX_TICKS && !satAt; i++) {
            run(eng, 1);
            const d = disc(eng);
            if (d?.station?.started) satAt = { x: d.x, y: d.y };
        }
        expect(satAt).toBeDefined();
        expect(Math.hypot(satAt!.x - close.x, satAt!.y - close.y)).toBeLessThan(8);
        expect(Math.hypot(satAt!.x - AIM.x, satAt!.y - AIM.y)).toBeGreaterThan(40);
    });

    it('deals its damage on the way, then the same amount again to enemies in the spin', () => {
        const { eng, player } = build();
        // On the line, well short of where the disc sits, so the spin cannot reach it.
        const onPath = placeTargetDummy(eng, { x: THROW_FROM.x + 50, y: THROW_FROM.y }, 'on_path');
        // Beside the aim: outside the flying disc, inside the tripled spin.
        const beside = placeTargetDummy(eng, { x: AIM.x, y: AIM.y + 40 }, 'beside');
        const atAim = placeTargetDummy(eng, AIM, 'at_aim');
        const pathHp = onPath.hp;
        const besideHp = beside.hp;
        const aimHp = atAim.hp;

        throwDisc(eng, player);
        run(eng, MAX_TICKS);

        expect(pathHp - onPath.hp).toBeCloseTo(WHIRLING_EDGE_DAMAGE);
        expect(besideHp - beside.hp).toBeCloseTo(WHIRLING_EDGE_DAMAGE);
        expect(aimHp - atAim.hp).toBeCloseTo(WHIRLING_EDGE_DAMAGE * 2);
    });
});
