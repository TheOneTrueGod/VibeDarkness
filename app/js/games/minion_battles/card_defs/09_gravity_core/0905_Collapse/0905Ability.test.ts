import { describe, expect, it, vi } from 'vitest';
import { GRAVITY_SPELL_CIRCLE_EFFECT_TYPE } from '../../../game/effect_defs/gravitySpellCircle';
import { resetGameObjectIdCounter } from '../../../game/GameObject';
import {
    buildTinyBattleEngine,
    placePlayerAndDummy,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import { EventBus } from '../../../game/EventBus';
import { Unit } from '../../../game/units/Unit';
import type { EngineContext } from '../../../game/EngineContext';
import { executeUnitAbility, interruptUnitAbilities } from '../../../game/units/unitAbilityLifecycle';
import { tickUnitActiveAbilities } from '../../../game/units/unitAbilityTick';
import { getUnitEffectiveSpeed } from '../../../game/units/unitAbilityQueries';
import { updateUnit } from '../../../game/units/unitMovementTick';
import { DEFAULT_UNIT_RADIUS } from '../../../game/units/unit_defs/unitConstants';
import type { TeamId } from '../../../game/teams';
import { UnitTag } from '../../../game/units/unitTag';
import { STAGGERED_BUFF_TYPE } from '../../../buffs/StaggeredBuff';
import { ExposedBuff, EXPOSED_BUFF_TYPE } from '../../../buffs/ExposedBuff';
import { GRAVITY_DEFAULT_MAX, Gravity } from '../../../resources/Gravity';
import type { Effect } from '../../../game/effects/Effect';
import type { ResolvedTarget } from '../../../game/types';
import {
    COLLAPSE_ARC_SPACING,
    COLLAPSE_COMBO_COOLDOWN,
    COLLAPSE_CONE_LENGTH,
    COLLAPSE_CONE_INNER_GAP,
    COLLAPSE_COMBO_COOLDOWN_MOVE_MULT,
    COLLAPSE_COOLDOWN_DURATION,
    COLLAPSE_DAMAGE,
    COLLAPSE_FLING_DURATION,
    COLLAPSE_FOLLOW_UP_OVERLAP,
    COLLAPSE_GRAVITY_COST,
    COLLAPSE_MAX_TARGETS,
    COLLAPSE_PREFIRE_TIME,
    COLLAPSE_RELEASE_DURATION,
    COLLAPSE_TARGET_LABEL,
} from '../gravityConstants';
import { CollapseAbility } from './0905Ability';
import { computeAbilityModifiersFromResearch } from '../../../../../researchTrees/evaluator';
import {
    GRAVITY_NODE_COLLAPSE,
    GRAVITY_NODE_CORE,
    GRAVITY_NODE_LANDSLIDE,
    GRAVITY_TREE_ID,
} from '../../../../../researchTrees/trees/gravity';
import { NODE_KNIFE_COMBO, WEAPONS_TREE_ID } from '../../../../../researchTrees/trees/weaponTreeIds';
import { getAbilityTagsForId } from '../../../abilities/Ability';
import { ensureAbilityRuntimeState } from '../../../abilities/abilityUses';
import { WAIT_ABILITY_MODE_MEDIUM } from '../../../abilities/WaitAbility';

const CARD_ID = CollapseAbility.id;
const TICK_DT = 0.01;
const SHARED_Y = 100;
const CURSOR = { x: 130, y: SHARED_Y };
/** A full bar. */
const START_GRAVITY = GRAVITY_DEFAULT_MAX;

function makeUnit(id: string, x: number, y: number, teamId: TeamId): Unit {
    return new Unit({
        id,
        x,
        y,
        hp: 100,
        maxHp: 100,
        speed: 100,
        teamId,
        ownerId: teamId === 'player' ? 'p1' : 'ai',
        characterId: teamId === 'player' ? 'player' : 'dark_wolf',
        name: id,
        radius: DEFAULT_UNIT_RADIUS,
        ...(teamId === 'player' ? { abilities: [CARD_ID] } : {}),
    });
}

function makeCaster(): Unit {
    const unit = makeUnit('caster', 50, SHARED_Y, 'player');
    unit.abilityRuntime[CARD_ID] = {
        currentUses: 1,
        maxUses: 1,
        recoveryChargesByType: {},
        active: true,
        replacedAbilityId: null,
    };
    const gravity = new Gravity();
    gravity.add(START_GRAVITY);
    gravity.attach(unit, new EventBus());
    unit.resources.push(gravity);
    return unit;
}

/** A melee follow-up (0115) so the combo decision point has a real choice and pauses. */
const MELEE_FOLLOW_UP_ID = '0115';
function makeCasterWithMeleeFollowUp(): Unit {
    const unit = makeCaster();
    unit.abilities.push(MELEE_FOLLOW_UP_ID);
    return unit;
}

function makeEngine(units: Unit[]): { engine: EngineContext; effects: Effect[] } {
    const eventBus = new EventBus();
    const effects: Effect[] = [];
    const engine = {
        gameTime: 0,
        gameTick: 0,
        roundNumber: 1,
        eventBus,
        units,
        getUnit: (id: string) => units.find((u) => u.id === id),
        trackAbilityUse: vi.fn(),
        addEffectEmitter: vi.fn(),
        addEffect: (e: Effect) => { effects.push(e); },
        requestConditionalCancelPause: vi.fn(),
        interruptUnitAndRefundAbilities: (u: Unit) => interruptUnitAbilities(u, engine as unknown as EngineContext),
    } as unknown as EngineContext;
    return { engine, effects };
}

function advance(units: Unit[], engine: EngineContext, seconds: number, tickers: Unit[]): void {
    const steps = Math.round(seconds / TICK_DT);
    for (let i = 0; i < steps; i++) {
        engine.gameTime += TICK_DT;
        for (const u of tickers) tickUnitActiveAbilities(u, TICK_DT, engine, vi.fn());
        for (const u of units) updateUnit(u, TICK_DT, engine);
    }
}

function cast(caster: Unit, engine: EngineContext): void {
    executeUnitAbility(caster, CollapseAbility, [{ type: 'pixel', position: { ...CURSOR } }], engine);
}

/** Pre-landing: release has fired, flung enemies are airborne. */
const AFTER_RELEASE = COLLAPSE_PREFIRE_TIME + COLLAPSE_RELEASE_DURATION + 0.01;
const COMBO_POINT = COLLAPSE_PREFIRE_TIME + COLLAPSE_RELEASE_DURATION + COLLAPSE_COOLDOWN_DURATION;
const CAST_END = COMBO_POINT + COLLAPSE_COMBO_COOLDOWN;
const AFTER_LANDING = COLLAPSE_PREFIRE_TIME + COLLAPSE_FLING_DURATION + 0.1;

describe('CollapseAbility', () => {
    it('is named Collapse and costs gravity', () => {
        expect(CollapseAbility.name).toBe('Collapse');
        expect(CollapseAbility.resourceCost).toEqual({ resourceId: 'gravity', amount: COLLAPSE_GRAVITY_COST });
    });

    it('timing: the combo decision point is exactly the follow-up overlap before the fling lands', () => {
        const comboPoint = COLLAPSE_PREFIRE_TIME + COLLAPSE_RELEASE_DURATION + COLLAPSE_COOLDOWN_DURATION;
        const landing = COLLAPSE_PREFIRE_TIME + COLLAPSE_FLING_DURATION;
        expect(landing - comboPoint).toBeCloseTo(COLLAPSE_FOLLOW_UP_OVERLAP, 10);
        expect(comboPoint).toBeCloseTo(0.35, 10);
        expect(comboPoint + COLLAPSE_COMBO_COOLDOWN).toBeCloseTo(0.75, 10);
    });

    it('pulls only the 3 enemies nearest the cursor, ignoring allies and out-of-cone enemies', () => {
        const caster = makeCaster();
        const a = makeUnit('a', 130, SHARED_Y, 'enemy');
        const b = makeUnit('b', 120, 112, 'enemy');
        const c = makeUnit('c', 140, 90, 'enemy');
        const far = makeUnit('far', 85, SHARED_Y, 'enemy'); // in cone, 4th nearest to the cursor
        const outOfCone = makeUnit('out', 50, 170, 'enemy'); // 70 away but ~90 degrees off axis
        const ally = makeUnit('ally', 128, SHARED_Y, 'player');
        const units = [caster, a, b, c, far, outOfCone, ally];
        const { engine } = makeEngine(units);
        const start = new Map(units.map((u) => [u.id, { x: u.x, y: u.y }]));

        cast(caster, engine);
        advance(units, engine, AFTER_LANDING, [caster]);

        const pulled = [a, b, c].filter((u) => Math.hypot(u.x - start.get(u.id)!.x, u.y - start.get(u.id)!.y) > 1);
        expect(pulled).toHaveLength(COLLAPSE_MAX_TARGETS);
        for (const u of [far, outOfCone, ally]) {
            expect(u.x).toBeCloseTo(start.get(u.id)!.x, 5);
            expect(u.y).toBeCloseTo(start.get(u.id)!.y, 5);
            expect(u.hp).toBe(100);
        }
    });

    /** Order targets for a click at CURSOR that locked onto `lockedIds` (select lock-on convention). */
    function lockedOrderTargets(lockedIds: string[]): ResolvedTarget[] {
        return [
            {
                type: 'unit',
                unitId: lockedIds[0]!,
                lockRole: 'primary',
                stepAim: { ...CURSOR },
                ...(lockedIds.length > 1 ? { stepLockOnUnitIds: lockedIds.slice(1) } : {}),
            },
            ...lockedIds.slice(1).map((unitId) => ({ type: 'unit' as const, unitId, lockRole: 'primary' as const })),
            { type: 'pixel', position: { ...CURSOR } },
        ];
    }

    function releaseDirection(effects: Effect[]): number | undefined {
        const release = effects.find((e) => e.effectType === 'ConeCollapse');
        return (release?.effectData as { direction?: number } | undefined)?.direction;
    }

    it('aims at the clicked point (not the locked unit) and pulls the locked unit first', () => {
        const caster = makeCaster();
        const locked = makeUnit('locked', 110, 125, 'enemy'); // in cone, 4th nearest to the cursor
        const a = makeUnit('a', 130, SHARED_Y, 'enemy');
        const b = makeUnit('b', 140, SHARED_Y, 'enemy');
        const c = makeUnit('c', 120, SHARED_Y, 'enemy');
        const units = [caster, locked, a, b, c];
        const { engine, effects } = makeEngine(units);

        executeUnitAbility(caster, CollapseAbility, lockedOrderTargets(['locked']), engine);
        advance(units, engine, AFTER_LANDING, [caster]);

        expect(releaseDirection(effects)).toBeCloseTo(0, 5);
        expect(locked.hp).toBe(100 - COLLAPSE_DAMAGE);
        expect(a.hp).toBe(100 - COLLAPSE_DAMAGE);
        // b and c tie on distance to the cursor; the id tie-break picks b.
        expect(b.hp).toBe(100 - COLLAPSE_DAMAGE);
        expect(c.hp).toBe(100);
    });

    it('ignores a locked unit that left the cone and fills from the others', () => {
        const caster = makeCaster();
        const locked = makeUnit('locked', 50, 170, 'enemy'); // ~90 degrees off the aim line
        const a = makeUnit('a', 130, SHARED_Y, 'enemy');
        const b = makeUnit('b', 140, SHARED_Y, 'enemy');
        const units = [caster, locked, a, b];
        const { engine, effects } = makeEngine(units);

        executeUnitAbility(caster, CollapseAbility, lockedOrderTargets(['locked', 'a']), engine);
        advance(units, engine, AFTER_LANDING, [caster]);

        expect(releaseDirection(effects)).toBeCloseTo(0, 5);
        expect(locked.hp).toBe(100);
        expect(locked.x).toBeCloseTo(50, 5);
        expect(a.hp).toBe(100 - COLLAPSE_DAMAGE);
        expect(b.hp).toBe(100 - COLLAPSE_DAMAGE);
    });

    it('skips an enemy whose whole body sits within the inner gap of the cone', () => {
        const caster = makeCaster();
        const tiny = makeUnit('tiny', caster.x + caster.radius + 5, SHARED_Y, 'enemy');
        tiny.radius = 3; // far edge at caster edge + 8, short of the 10px gap
        const justPast = makeUnit('past', caster.x + caster.radius + COLLAPSE_CONE_INNER_GAP + 30, SHARED_Y, 'enemy');
        const units = [caster, tiny, justPast];
        const { engine } = makeEngine(units);

        cast(caster, engine);
        advance(units, engine, AFTER_LANDING, [caster]);

        expect(tiny.hp).toBe(100);
        expect(justPast.hp).toBe(100 - COLLAPSE_DAMAGE);
    });

    it('pulls an enemy whose body reaches past the inner gap, even with its centre inside it', () => {
        const caster = makeCaster();
        const hugging = makeUnit('hug', caster.x + caster.radius + COLLAPSE_CONE_INNER_GAP - 2, SHARED_Y, 'enemy');
        const units = [caster, hugging];
        const { engine } = makeEngine(units);

        cast(caster, engine);
        advance(units, engine, AFTER_LANDING, [caster]);

        expect(hugging.hp).toBe(100 - COLLAPSE_DAMAGE);
    });

    it('pulls an enemy whose body crosses the far edge of the cone, even with its centre outside it', () => {
        const caster = makeCaster();
        const edge = makeUnit('edge', caster.x + COLLAPSE_CONE_LENGTH + DEFAULT_UNIT_RADIUS - 2, SHARED_Y, 'enemy');
        const units = [caster, edge];
        const { engine } = makeEngine(units);

        cast(caster, engine);
        advance(units, engine, AFTER_LANDING, [caster]);

        expect(edge.hp).toBe(100 - COLLAPSE_DAMAGE);
    });

    it('lands pulled enemies in an arc in front of the caster, centre slot for the nearest, with damage and stagger', () => {
        const caster = makeCaster();
        const a = makeUnit('a', 130, SHARED_Y, 'enemy');
        const b = makeUnit('b', 120, 112, 'enemy');
        const c = makeUnit('c', 140, 88, 'enemy');
        const units = [caster, a, b, c];
        const { engine } = makeEngine(units);

        cast(caster, engine);
        advance(units, engine, AFTER_LANDING, [caster]);

        const radius = caster.radius + a.radius + COLLAPSE_ARC_SPACING;
        for (const u of [a, b, c]) {
            expect(Math.hypot(u.x - caster.x, u.y - caster.y)).toBeCloseTo(radius, 0);
            expect(u.hp).toBe(100 - COLLAPSE_DAMAGE);
            expect(u.x).toBeGreaterThan(caster.x);
        }
        // Nearest-to-cursor target takes the centre slot (on the aim line).
        expect(a.y).toBeCloseTo(SHARED_Y, 0);
        expect(a.x).toBeCloseTo(caster.x + radius, 0);
        // The others split to either side of the aim line.
        expect(Math.sign(b.y - SHARED_Y)).not.toBe(Math.sign(c.y - SHARED_Y));
    });

    it('damages a structure in the cone without pulling it or taking a pulled enemy\'s slot', () => {
        const caster = makeCaster();
        const structure = makeUnit('nest', 125, SHARED_Y, 'enemy');
        structure.tags = [UnitTag.Structure];
        const movers = ['a', 'b', 'c'].map((id, i) => makeUnit(id, 130 + i * 5, SHARED_Y + (i - 1) * 12, 'enemy'));
        const units = [caster, structure, ...movers];
        const { engine } = makeEngine(units);

        cast(caster, engine);
        advance(units, engine, AFTER_LANDING, [caster]);

        expect(structure.x).toBe(125);
        expect(structure.y).toBe(SHARED_Y);
        expect(structure.hp).toBe(100 - COLLAPSE_DAMAGE);
        expect(structure.hasBuff(STAGGERED_BUFF_TYPE)).toBe(false);
        // The structure is nearest the cursor but does not use up one of the 3 pull slots.
        for (const m of movers) {
            expect(m.hp).toBe(100 - COLLAPSE_DAMAGE);
            expect(Math.hypot(m.x - caster.x, m.y - caster.y)).toBeCloseTo(caster.radius + m.radius + COLLAPSE_ARC_SPACING, 0);
        }
    });

    it('staggers pulled enemies (cannot act) and the stagger outlasts the landing', () => {
        const caster = makeCaster();
        const a = makeUnit('a', 130, SHARED_Y, 'enemy');
        const units = [caster, a];
        const { engine } = makeEngine(units);

        cast(caster, engine);
        advance(units, engine, AFTER_RELEASE, [caster]);
        expect(a.hasBuff(STAGGERED_BUFF_TYPE)).toBe(true);
        expect(a.canAct()).toBe(false);

        advance(units, engine, COLLAPSE_FLING_DURATION + 0.1, [caster]);
        expect(a.knockback).toBeFalsy();
        expect(a.canAct()).toBe(false);
    });

    it('on a hit, pauses at the 0.40s decision point offering only melee abilities', () => {
        const caster = makeCasterWithMeleeFollowUp();
        const a = makeUnit('a', 130, SHARED_Y, 'enemy');
        const units = [caster, a];
        const { engine } = makeEngine(units);
        cast(caster, engine);

        advance(units, engine, COMBO_POINT - 0.03, [caster]);
        expect(caster.activeAbilities[0]?.conditionalCancelPaused).toBeFalsy();

        advance(units, engine, 0.05, [caster]);
        const active = caster.activeAbilities[0]!;
        expect(active.conditionalCancelPaused).toBe(true);
        expect(active.conditionalCancelTagFilter).toEqual(['melee']);
        expect(engine.requestConditionalCancelPause).toHaveBeenCalledTimes(1);
        // Landing is still ~0.1s away.
        expect(a.knockback).toBeTruthy();
    });

    it('with Flurry, opens one Combo pause (any ability, Collapse again by default) at the same in-air point', () => {
        const caster = makeCasterWithMeleeFollowUp();
        caster.abilityModifiers = computeAbilityModifiersFromResearch(
            { [WEAPONS_TREE_ID]: [NODE_KNIFE_COMBO] },
            getAbilityTagsForId,
            caster.abilities,
        );
        const a = makeUnit('a', 130, SHARED_Y, 'enemy');
        const units = [caster, a];
        const { engine } = makeEngine(units);
        cast(caster, engine);

        advance(units, engine, COMBO_POINT - 0.03, [caster]);
        expect(caster.activeAbilities[0]?.conditionalCancelPaused).toBeFalsy();

        advance(units, engine, 0.05, [caster]);
        const active = caster.activeAbilities[0]!;
        expect(active.conditionalCancelPaused).toBe(true);
        expect(active.conditionalCancelTagFilter).toBeUndefined();
        expect(active.conditionalCancelFollowUp).toBe('same_ability');
        expect(engine.requestConditionalCancelPause).toHaveBeenCalledTimes(1);
        // The pulled enemy is still in the air beside the caster.
        expect(a.knockback).toBeTruthy();
    });

    it('on a hit with no usable melee ability, auto-passes the decision point and runs the full 0.80s', () => {
        const caster = makeCaster();
        const a = makeUnit('a', 130, SHARED_Y, 'enemy');
        const units = [caster, a];
        const { engine } = makeEngine(units);
        cast(caster, engine);

        advance(units, engine, COMBO_POINT + 0.05, [caster]);
        expect(caster.activeAbilities[0]?.conditionalCancelPaused).toBeFalsy();
        expect(engine.requestConditionalCancelPause).not.toHaveBeenCalled();

        advance(units, engine, CAST_END - 0.03 - (COMBO_POINT + 0.05), [caster]);
        expect(caster.activeAbilities).toHaveLength(1);
        advance(units, engine, 0.06, [caster]);
        expect(caster.activeAbilities).toHaveLength(0);
    });

    it('on a hit, auto-passes when the melee ability has no uses left', () => {
        const caster = makeCasterWithMeleeFollowUp();
        ensureAbilityRuntimeState(caster, MELEE_FOLLOW_UP_ID);
        caster.abilityRuntime[MELEE_FOLLOW_UP_ID]!.currentUses = 0;
        const a = makeUnit('a', 130, SHARED_Y, 'enemy');
        const units = [caster, a];
        const { engine } = makeEngine(units);
        cast(caster, engine);

        advance(units, engine, COMBO_POINT + 0.05, [caster]);
        expect(caster.activeAbilities[0]?.conditionalCancelPaused).toBeFalsy();
        expect(engine.requestConditionalCancelPause).not.toHaveBeenCalled();
    });

    it('on a miss, never pauses and the cast lasts the full 0.80s', () => {
        const caster = makeCaster();
        const units = [caster];
        const { engine } = makeEngine(units);
        cast(caster, engine);

        advance(units, engine, COMBO_POINT + 0.05, [caster]);
        expect(caster.activeAbilities[0]?.conditionalCancelPaused).toBeFalsy();
        expect(engine.requestConditionalCancelPause).not.toHaveBeenCalled();

        advance(units, engine, CAST_END - 0.03 - (COMBO_POINT + 0.05), [caster]);
        expect(caster.activeAbilities).toHaveLength(1);
        advance(units, engine, 0.06, [caster]);
        expect(caster.activeAbilities).toHaveLength(0);
    });

    it('Wait resumes into the 0.4s slow recovery at 0.8x speed, ending at 0.80s', () => {
        const caster = makeCasterWithMeleeFollowUp();
        const a = makeUnit('a', 130, SHARED_Y, 'enemy');
        const units = [caster, a];
        const { engine } = makeEngine(units);
        cast(caster, engine);
        advance(units, engine, COMBO_POINT + 0.03, [caster]);
        const active = caster.activeAbilities[0]!;
        expect(active.conditionalCancelPaused).toBe(true);
        // Wait order handling (OrderManager) clears the pause flag.
        active.conditionalCancelPaused = false;
        active.conditionalCancelTagFilter = undefined;

        expect(getUnitEffectiveSpeed(caster, engine.gameTime)).toBeCloseTo(caster.speed * COLLAPSE_COMBO_COOLDOWN_MOVE_MULT, 5);
        advance(units, engine, CAST_END - COMBO_POINT - 0.06, [caster]);
        expect(caster.activeAbilities).toHaveLength(1);
        advance(units, engine, 0.06, [caster]);
        expect(caster.activeAbilities).toHaveLength(0);
        expect(getUnitEffectiveSpeed(caster, engine.gameTime)).toBe(caster.speed);
    });

    it('has no movement penalty before the combo decision point', () => {
        const caster = makeCaster();
        const units = [caster];
        const { engine } = makeEngine(units);
        cast(caster, engine);
        advance(units, engine, COMBO_POINT - 0.05, [caster]);
        expect(getUnitEffectiveSpeed(caster, engine.gameTime)).toBe(caster.speed);
    });

    it('spawns delayed arrival effects at each landing slot', () => {
        const caster = makeCaster();
        const a = makeUnit('a', 130, SHARED_Y, 'enemy');
        const units = [caster, a];
        const { engine, effects } = makeEngine(units);

        cast(caster, engine);
        advance(units, engine, AFTER_RELEASE, [caster]);

        const types = effects.map((e) => e.effectType);
        expect(types).toEqual(expect.arrayContaining(['ConeCollapse', 'TetherRibbon', 'HowlShockwave', 'TerrainImpact']));
        for (const e of effects.filter((x) => x.effectType === 'HowlShockwave' || x.effectType === 'TerrainImpact')) {
            expect(e.delay).toBe(COLLAPSE_FLING_DURATION);
        }
    });

    it('never staggers an armoured boss', () => {
        const caster = makeCaster();
        const boss = makeUnit('boss', 130, SHARED_Y, 'enemy');
        boss.ccArmour.hardFloor = 3;
        boss.ccArmour.bonusHard = 0;
        boss.ccArmour.chainResist = 0;
        const units = [caster, boss];
        const { engine } = makeEngine(units);

        cast(caster, engine);
        advance(units, engine, AFTER_LANDING, [caster]);

        expect(boss.hasBuff(STAGGERED_BUFF_TYPE)).toBe(false);
        expect(boss.canAct()).toBe(true);
    });

    it('on an Exposed boss, extends Exposed (suppressed event) instead of staggering', () => {
        const caster = makeCaster();
        const boss = makeUnit('boss', 130, SHARED_Y, 'enemy');
        boss.ccArmour.hardFloor = 3;
        boss.ccArmour.bonusHard = 0;
        boss.ccArmour.chainResist = 0;
        boss.addBuff(new ExposedBuff(5), 0, 1);
        const units = [caster, boss];
        const { engine } = makeEngine(units);
        const suppressed = vi.fn();
        engine.eventBus.on('boss_exposed_cc_suppressed', suppressed);

        cast(caster, engine);
        advance(units, engine, AFTER_RELEASE, [caster]);

        expect(boss.hasBuff(STAGGERED_BUFF_TYPE)).toBe(false);
        expect(boss.hasBuff(EXPOSED_BUFF_TYPE)).toBe(true);
        expect(suppressed).toHaveBeenCalled();
    });

    it('an interrupt during windup refunds gravity and has no effect', () => {
        const caster = makeCaster();
        const a = makeUnit('a', 130, SHARED_Y, 'enemy');
        const units = [caster, a];
        const { engine, effects } = makeEngine(units);
        const gravity = caster.resources.find((r) => r instanceof Gravity) as Gravity;

        cast(caster, engine);
        advance(units, engine, COLLAPSE_PREFIRE_TIME / 2, [caster]);
        interruptUnitAbilities(caster, engine);
        advance(units, engine, AFTER_LANDING, [caster]);

        expect(gravity.current).toBe(START_GRAVITY);
        expect(a.hp).toBe(100);
        expect(a.x).toBeCloseTo(130, 5);
        expect(a.hasBuff(STAGGERED_BUFF_TYPE)).toBe(false);
        // Only the windup's spell circle was drawn; the collapse itself never fired.
        expect(effects.filter((e) => e.effectType !== GRAVITY_SPELL_CIRCLE_EFFECT_TYPE)).toHaveLength(0);
    });

    describe('Combos to melee (real order flow)', () => {
        function setup(withTarget: boolean) {
            resetGameObjectIdCounter(1);
            const engine = buildTinyBattleEngine({ gridW: 12, gridH: 12, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
            const y = 6 * 32 + 16;
            const { player } = placePlayerAndDummy(engine, {
                playerId: TINY_BATTLE_PLAYER_ID,
                playerWorld: { x: 100, y },
                dummyWorld: withTarget ? { x: 180, y } : { x: 100, y: y + 300 },
                abilities: [CARD_ID, '0115'],
            });
            const gravity = new Gravity();
            player.attachResource(gravity, engine.eventBus);
            gravity.add(START_GRAVITY);
            engine.state.orderMgr.applyOrder({
                unitId: player.id,
                abilityId: CARD_ID,
                targets: [{ type: 'pixel', position: { x: 180, y } }],
            });
            let paused = false;
            for (let i = 0; i < 90 && !paused; i++) {
                engine.stepSimulationFixedTicks(1);
                paused = player.activeAbilities.some((a) => a.conditionalCancelPaused);
            }
            return { engine, player, paused, y };
        }

        it('picking a melee ability at the decision point cancels Collapse and starts the melee', () => {
            const { engine, player, paused, y } = setup(true);
            expect(paused).toBe(true);
            expect(player.activeAbilities.find((a) => a.abilityId === CARD_ID)?.conditionalCancelTagFilter).toEqual(['melee']);
            engine.state.orderMgr.applyOrder({
                unitId: player.id,
                abilityId: '0115',
                targets: [{ type: 'pixel', position: { x: 180, y } }],
                endTurn: true,
            });
            for (let i = 0; i < 10 && !player.activeAbilities.some((a) => a.abilityId === '0115'); i++) {
                engine.stepSimulationFixedTicks(1);
            }
            expect(player.activeAbilities.some((a) => a.abilityId === CARD_ID)).toBe(false);
            expect(player.activeAbilities.some((a) => a.abilityId === '0115')).toBe(true);
            engine.destroy();
        });

        it('a miss never pauses', () => {
            const { engine, player, paused } = setup(false);
            expect(paused).toBe(false);
            expect(engine.gameTime).toBeGreaterThan(COMBO_POINT);
            expect(player.activeAbilities.some((a) => a.abilityId === CARD_ID)).toBe(false);
            engine.destroy();
        });

        it('pulls and damages when cast mid-fight, after the game clock has drifted', () => {
            // Live lobby 297262: a cast started at tick 110 (gameTime is a long `+= dt` sum) hit the
            // select gate a hair before 0.25s, so the release window entered and exited on one tick.
            resetGameObjectIdCounter(1);
            const engine = buildTinyBattleEngine({ gridW: 12, gridH: 12, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
            const y = 6 * 32 + 16;
            const { player, dummy } = placePlayerAndDummy(engine, {
                playerId: TINY_BATTLE_PLAYER_ID,
                playerWorld: { x: 100, y },
                dummyWorld: { x: 180, y },
                abilities: [CARD_ID],
            });
            const gravity = new Gravity();
            player.attachResource(gravity, engine.eventBus);
            gravity.add(START_GRAVITY);
            // A 'medium' wait runs the clock forward (a long `+= dt` sum) before the cast starts.
            engine.state.orderMgr.applyOrder({ unitId: player.id, abilityId: 'wait', targets: [], abilityMode: WAIT_ABILITY_MODE_MEDIUM });
            engine.stepSimulationFixedTicks(1);
            for (let i = 0; i < 400 && !engine.waitingForOrders; i++) engine.stepSimulationFixedTicks(1);
            expect(engine.waitingForOrders).not.toBeNull();
            expect(engine.gameTime).toBeGreaterThan(1);
            const hpBefore = dummy.hp;
            engine.state.orderMgr.applyOrder({
                unitId: player.id,
                abilityId: CARD_ID,
                targets: [{ type: 'unit', unitId: dummy.id }, { type: 'pixel', position: { x: 180, y } }],
                targetsByLabel: { [COLLAPSE_TARGET_LABEL]: { type: 'unit', unitId: dummy.id } },
                endTurn: true,
            });
            for (let i = 0; i < 30; i++) engine.stepSimulationFixedTicks(1);
            expect(dummy.hp).toBe(hpBefore - COLLAPSE_DAMAGE);
            engine.destroy();
        });
    });

    describe('Landslide research', () => {
        const research = { [GRAVITY_TREE_ID]: [GRAVITY_NODE_CORE, GRAVITY_NODE_COLLAPSE, GRAVITY_NODE_LANDSLIDE] };

        function upgradedCaster(): Unit {
            const caster = makeCaster();
            caster.abilityModifiers = computeAbilityModifiersFromResearch(research, undefined, [CARD_ID]);
            return caster;
        }

        it('pulls 5 enemies for 12 damage each, from up to 1.5x the cone length', () => {
            const caster = upgradedCaster();
            // All on the aim line; the farthest sits past the base cone but inside the upgraded one.
            const beyondBase = caster.x + COLLAPSE_CONE_LENGTH * 1.3;
            const enemies = [
                makeUnit('e1', 120, SHARED_Y, 'enemy'),
                makeUnit('e2', 140, SHARED_Y, 'enemy'),
                makeUnit('e3', 160, SHARED_Y, 'enemy'),
                makeUnit('e4', 180, SHARED_Y, 'enemy'),
                makeUnit('e5', beyondBase, SHARED_Y, 'enemy'),
                makeUnit('sixth', 200, SHARED_Y, 'enemy'),
            ];
            const units = [caster, ...enemies];
            const { engine } = makeEngine(units);

            // Cursor on the far enemy so the 5 nearest it include it and leave the closest (e1) behind.
            executeUnitAbility(caster, CollapseAbility, [{ type: 'pixel', position: { x: beyondBase, y: SHARED_Y } }], engine);
            advance(units, engine, AFTER_LANDING, [caster]);

            const hit = enemies.filter((u) => u.hp < 100);
            expect(hit).toHaveLength(5);
            for (const u of hit) expect(u.hp).toBe(100 - 12);
            expect(enemies[4].hp).toBe(100 - 12);
            expect(enemies[0].hp).toBe(100);
        });

        it('reports the longer range and the upgraded tooltip numbers', () => {
            const caster = upgradedCaster();
            expect(CollapseAbility.getRange!(caster)!.maxRange).toBeCloseTo(COLLAPSE_CONE_LENGTH * 1.5, 5);
            const text = CollapseAbility.getTooltipText({ getLocalPlayerUnit: () => caster }).join(' ');
            expect(text).toContain('{5} enemies');
            expect(text).toContain('{12} damage');
        });
    });
});
