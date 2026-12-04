import { afterEach, describe, expect, it } from 'vitest';
import { getAbility, registerAbilityForTest } from '../../../abilities/AbilityRegistry';
import { getTotalAbilityDuration } from '../../../abilities/abilityTimings';
import { initializeAbilityRuntimeForUnit } from '../../../abilities/abilityUses';
import { getAbilityTooltipLines } from '../../../abilities/abilityTooltipLines';
import { DashWingsBehaviour, dashWingRects } from '../../../abilities/CastBehaviours/DashWingsBehaviour';
import { unitOverlapsOrientedRect } from '../../../hitboxes/OrientedRectHitbox';
import { SWIFT_KEYWORD_TOOLTIP_LINE } from '../../../abilities/windupMovement';
import { BUFF_PARTICLE_AURA_PRESETS } from '../../../game/effects/buffParticleAura';
import { resolveCastParticleAura } from '../../../game/effects/castParticleAura';
import type { EngineContext } from '../../../game/EngineContext';
import type { GameEngine } from '../../../game/GameEngine';
import type { TeamId } from '../../../game/teams';
import { executeUnitAbility } from '../../../game/units/unitAbilityLifecycle';
import { unitHasIFrames } from '../../../game/units/unitAbilityQueries';
import type { Unit } from '../../../game/units/Unit';
import { Movement } from '../../../resources/Movement';
import { createTargetDummyAtWorld } from '../../../testing/fixtures/targetDummies';
import {
    buildTinyBattleEngine,
    placePlayerAndDummy,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../../testing/runner/SimulationRunner';
import {
    SWIFT_DASH_ABILITY_ID,
    SWIFT_DASH_DISTANCE,
    SWIFT_DASH_DURATION,
    SWIFT_DASH_MAX_USES,
    SWIFT_DASH_WING_LENGTH_BODY_LENGTHS,
    SWIFT_DASH_WING_WIDTH_BODY_LENGTHS,
} from '../winddancerConstants';
import { SwiftDashAbility_1702, SwiftDashCard_1702 } from './1702Ability';

/** The DashWings hitbox sizes: the aura's wind lines are blown through the same rectangles. */
const WING_SIZES = { lengthBodyLengths: SWIFT_DASH_WING_LENGTH_BODY_LENGTHS, widthBodyLengths: SWIFT_DASH_WING_WIDTH_BODY_LENGTHS };

registerAbilityForTest(SwiftDashAbility_1702);

const RADIUS = 15;
const START = { x: 100, y: 200 };
const AIM = { x: 500, y: 200 };
/** Ticks run after the dash window, so a nudge queued on its last tick lands. */
const SETTLE_TICKS = 10;

let engine: GameEngine | null = null;

function tick(eng: GameEngine, n: number): void {
    for (let i = 0; i < n; i++) {
        resolveParallelOrderPause(eng);
        eng.stepSimulationFixedTicks(1);
    }
}

function buildScene() {
    const eng = buildTinyBattleEngine({ gridW: 20, gridH: 12, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    engine = eng;
    const { player, dummy: adjacent } = placePlayerAndDummy(eng, {
        playerId: TINY_BATTLE_PLAYER_ID,
        playerWorld: START,
        // Beside the start, on the right-hand wing (35 px off the dash line, within the 30 px-wide wing).
        dummyWorld: { x: START.x + 30, y: START.y + 35 },
        dummyId: 'adjacent',
        abilities: [SWIFT_DASH_ABILITY_ID],
    });
    // Every mission player carries Movement Points; the harness does not attach them.
    player.attachResource(new Movement(), eng.eventBus);
    player.radius = RADIUS;
    adjacent.radius = RADIUS;
    initializeAbilityRuntimeForUnit(player);
    // 130 px off the path line at its closest: never in reach.
    const far: Unit = createTargetDummyAtWorld(eng, START.x + 70, START.y + 130, { id: 'far' });
    far.radius = RADIUS;
    initializeAbilityRuntimeForUnit(far);
    eng.addUnit(far, 'initialGameSpawn');
    return { eng, player, adjacent, far };
}

function cast(eng: GameEngine, player: Unit): void {
    executeUnitAbility(player, SwiftDashAbility_1702, [{ type: 'pixel', position: AIM }], eng as unknown as EngineContext);
}

function placeEffect(eng: GameEngine, effectType: string, layer: 'ground' | 'air', col: number, row: number, teamId?: TeamId): void {
    eng.terrainLayers.add({
        id: `${effectType}_${col}_${row}`,
        layer,
        effectType,
        placedAtGameTime: 0,
        teamId,
        area: { type: 'cell', col, row },
        params: {},
    });
}

afterEach(() => {
    engine?.destroy();
    engine = null;
});

describe('SwiftDashAbility_1702 definition', () => {
    it('is a Swift dash with 2 uses, a Movement Point cost, a breeze aura and Dash then DashWings on one interval', () => {
        expect(SwiftDashCard_1702.abilityId).toBe(SWIFT_DASH_ABILITY_ID);
        expect(getAbility(SWIFT_DASH_ABILITY_ID)).toBe(SwiftDashAbility_1702);
        expect(SwiftDashAbility_1702.windupMovement).toBe('swift');
        expect(SwiftDashAbility_1702.maxUses).toBe(SWIFT_DASH_MAX_USES);
        expect(SwiftDashAbility_1702.resourceCost).toEqual({ resourceId: 'movement_points', amount: 1 });
        expect(SwiftDashAbility_1702.activeParticleAura).toEqual(BUFF_PARTICLE_AURA_PRESETS.breeze(WING_SIZES));
        expect(getTotalAbilityDuration(SwiftDashAbility_1702)).toBeCloseTo(SWIFT_DASH_DURATION);

        const [interval] = SwiftDashAbility_1702.abilityTimings as Array<{
            tags?: readonly string[]; castBehaviours?: Array<{ behaviour: unknown }>;
        }>;
        expect(interval.tags).toContain('iframe');
        expect(interval.castBehaviours).toHaveLength(3);
        expect(interval.castBehaviours![1].behaviour).toBeInstanceOf(DashWingsBehaviour);
    });

    it('shows the Swift keyword in its tooltip', () => {
        expect(getAbilityTooltipLines(SwiftDashAbility_1702)).toContain(SWIFT_KEYWORD_TOOLTIP_LINE);
    });

    it('puts one wing on each side of the caster, touching its edge, lined up with the dash', () => {
        const caster = { x: 0, y: 0, radius: 10 };
        const opts = { lengthBodyLengths: SWIFT_DASH_WING_LENGTH_BODY_LENGTHS, widthBodyLengths: SWIFT_DASH_WING_WIDTH_BODY_LENGTHS };
        const [left, right] = dashWingRects(caster, 1, 0, opts);
        // Heading east: the wings sit north and south, each from the caster's edge out one body length.
        expect([left.centerX, left.centerY]).toEqual([0, -20]);
        expect([right.centerX, right.centerY]).toEqual([0, 20]);
        expect(left.halfLength).toBe(20);
        const beside = (x: number, y: number) => [left, right].some((w) => unitOverlapsOrientedRect(w, { x, y, radius: 1 }));
        expect(beside(0, 25)).toBe(true);
        expect(beside(15, -25)).toBe(true);
        expect(beside(0, 50)).toBe(false);
        expect(beside(40, 0)).toBe(false);
    });
});

describe('SwiftDashAbility_1702 in a battle', () => {
    it('moves the caster up to 140 px with iframes while dashing, and wears the breeze aura', () => {
        const { eng, player } = buildScene();
        cast(eng, player);
        expect(player.activeAbilities.some((a) => a.abilityId === SWIFT_DASH_ABILITY_ID)).toBe(true);

        tick(eng, 10);
        expect(unitHasIFrames(player, eng.gameTime)).toBe(true);
        expect(resolveCastParticleAura(player, eng as unknown as EngineContext)).toEqual(BUFF_PARTICLE_AURA_PRESETS.breeze(WING_SIZES));

        tick(eng, Math.ceil(SWIFT_DASH_DURATION * 60) + SETTLE_TICKS);
        const travelled = player.x - START.x;
        expect(travelled).toBeGreaterThan(SWIFT_DASH_DISTANCE - 5);
        expect(travelled).toBeLessThanOrEqual(SWIFT_DASH_DISTANCE + 1);
        expect(unitHasIFrames(player, eng.gameTime)).toBe(false);
    });

    it('slides an enemy on a wing straight along the dash direction, without interrupting it', () => {
        const { eng, player, adjacent } = buildScene();
        const { x: startX, y: startY } = adjacent;
        cast(eng, player);
        tick(eng, Math.ceil(SWIFT_DASH_DURATION * 60) + SETTLE_TICKS);

        // Swept a long way east with the caster, and kept in its own lane beside the dash.
        expect(adjacent.x).toBeGreaterThan(startX + 40);
        expect(adjacent.x).toBeLessThan(player.x + player.radius);
        expect(adjacent.y).toBeCloseTo(startY, 6);
        expect(adjacent.nudge).toBeNull();
        expect(adjacent.activeAbilities).toHaveLength(0);
        expect(adjacent.hp).toBe(adjacent.maxHp);
    });

    it('destroys hostile effects ahead and on its wings before suffering them, leaving friendly and distant ones', () => {
        const { eng, player } = buildScene();
        placeEffect(eng, 'dark_thorn', 'ground', 4, 5);
        placeEffect(eng, 'miasma', 'air', 5, 4, 'enemy');
        placeEffect(eng, 'bramble_slow', 'ground', 3, 5);
        placeEffect(eng, 'dark_thorn', 'ground', 4, 8);
        tick(eng, 1);
        cast(eng, player);
        tick(eng, Math.ceil(SWIFT_DASH_DURATION * 60) + SETTLE_TICKS);

        expect(eng.terrainLayers.getEffectAt('ground', 4, 5)).toBeFalsy();
        expect(eng.terrainLayers.getEffectAt('air', 5, 4)).toBeFalsy();
        expect(eng.terrainLayers.getEffectAt('ground', 3, 5)?.effectType).toBe('bramble_slow');
        expect(eng.terrainLayers.getEffectAt('ground', 4, 8)?.effectType).toBe('dark_thorn');
        expect(player.hp).toBe(player.maxHp);
    });

    it('leaves a far enemy in place', () => {
        const { eng, player, far } = buildScene();
        const { x, y } = far;
        cast(eng, player);
        tick(eng, Math.ceil(SWIFT_DASH_DURATION * 60) + SETTLE_TICKS);

        expect(far.x).toBeCloseTo(x, 6);
        expect(far.y).toBeCloseTo(y, 6);
    });
});
