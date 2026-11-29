/**
 * CastBehaviours.Tow on a real tiny-battle engine: a dash that tows enemies near its path along behind the
 * caster with one-tick nudges (no interrupt), leaving far units and allies alone.
 */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { defineAbility } from '../defineAbility';
import { registerAbilityForTest } from '../AbilityRegistry';
import { AbilityPhase } from '../abilityTimings';
import { CastBehaviours } from './index';
import { readTowedUnitIds, TowBehaviour } from './TowBehaviour';
import { initializeAbilityRuntimeForUnit } from '../abilityUses';
import { executeUnitAbility } from '../../game/units/unitAbilityLifecycle';
import {
    buildTinyBattleEngine,
    placePlayerAndDummy,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { createTargetDummyAtWorld } from '../../testing/fixtures/targetDummies';
import { resolveParallelOrderPause } from '../../testing/runner/SimulationRunner';
import type { GameEngine } from '../../game/GameEngine';
import type { Unit } from '../../game/units/Unit';
import type { CastBehaviourInterruptContext, CastBehaviourTickContext } from '../castBehaviourTypes';
import type { AbilityEngineContext } from '../AbilityEngineContext';

const TOW_DASH_ID = 'test_tow_dash';
const CHANNEL_ID = 'test_tow_channel';
const RADIUS = 15;
const DASH_DISTANCE = 140;
const DASH_DURATION = 0.4;
const CHANNEL_DURATION = 5;
const START = { x: 100, y: 200 };
const AIM = { x: 500, y: 200 };
const DASH_END = { x: START.x + DASH_DISTANCE, y: START.y };
/** Ticks run after the dash window, so a nudge queued on its last tick lands. */
const SETTLE_TICKS = 10;

const TowDashAbility = defineAbility({
    id: TOW_DASH_ID,
    name: 'Tow Dash Probe',
    image: '',
    resourceCost: null,
    rechargeTurns: 0,
    prefireTime: 0,
    targets: [],
    abilityTimings: [
        {
            id: 'dash',
            start: 0,
            end: DASH_DURATION,
            abilityPhase: AbilityPhase.Active,
            castBehaviours: [
                {
                    timingStart: 'start',
                    timingEnd: 'end',
                    behaviour: CastBehaviours.Dash().withMaxDistance(DASH_DISTANCE).withCollisionStep(4),
                },
                {
                    timingStart: 'start',
                    timingEnd: 'end',
                    behaviour: CastBehaviours.Tow({ reachBodyLengths: 1.25, followFraction: 0.5, filter: 'enemy' }),
                },
            ],
        },
    ],
    getTooltipText: () => ['Tow probe'],
    getRange: () => ({ minRange: 0, maxRange: 1000 }),
});

/** A long windup the enemy is in the middle of while it is towed. */
const ChannelAbility = defineAbility({
    id: CHANNEL_ID,
    name: 'Channel Probe',
    image: '',
    resourceCost: null,
    rechargeTurns: 0,
    prefireTime: CHANNEL_DURATION,
    targets: [],
    abilityTimings: [{ id: 'windup', start: 0, end: CHANNEL_DURATION, abilityPhase: AbilityPhase.Windup }],
    getTooltipText: () => ['Channel probe'],
    getRange: () => ({ minRange: 0, maxRange: 100 }),
});

let engine: GameEngine | null = null;

interface Scene {
    engine: GameEngine;
    player: Unit;
    /** Enemy just beside the start of the dash path, casting the channel. */
    beside: Unit;
    /** Enemy well off the path. */
    far: Unit;
    /** Ally just beside the start of the dash path, mirroring `beside`. */
    ally: Unit;
}

function addDummy(eng: GameEngine, id: string, x: number, y: number): Unit {
    const dummy = createTargetDummyAtWorld(eng, x, y, { id });
    dummy.radius = RADIUS;
    initializeAbilityRuntimeForUnit(dummy);
    eng.addUnit(dummy, 'initialGameSpawn');
    return dummy;
}

function buildScene(): Scene {
    const eng = buildTinyBattleEngine({ gridW: 20, gridH: 12, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    engine = eng;
    const { player, dummy: beside } = placePlayerAndDummy(eng, {
        playerId: TINY_BATTLE_PLAYER_ID,
        playerWorld: START,
        // Edge 16 px from the caster's edge: inside 1.25 body lengths (37.5 px).
        dummyWorld: { x: START.x + 30, y: START.y + 35 },
        dummyId: 'beside',
        abilities: [TOW_DASH_ID],
    });
    player.radius = RADIUS;
    beside.radius = RADIUS;
    initializeAbilityRuntimeForUnit(player);
    // 130 px off the path line at its closest: never in reach.
    const far = addDummy(eng, 'far', START.x + 70, START.y + 130);
    const ally = addDummy(eng, 'ally', START.x + 30, START.y - 35);
    ally.teamId = 'player';
    return { engine: eng, player, beside, far, ally };
}

function tick(eng: GameEngine, n: number): void {
    for (let i = 0; i < n; i++) {
        resolveParallelOrderPause(eng);
        eng.stepSimulationFixedTicks(1);
    }
}

/** Casts the tow dash toward `AIM` and runs it to the end, plus a few settle ticks. */
function runDash(scene: Scene): void {
    executeUnitAbility(scene.player, TowDashAbility, [{ type: 'pixel', position: AIM }], scene.engine);
    expect(scene.player.activeAbilities.some((a) => a.abilityId === TOW_DASH_ID)).toBe(true);
    tick(scene.engine, Math.ceil(DASH_DURATION * 60) + SETTLE_TICKS);
}

const distTo = (u: Unit, p: { x: number; y: number }): number => Math.hypot(u.x - p.x, u.y - p.y);

describe('CastBehaviours.Tow', () => {
    beforeAll(() => {
        registerAbilityForTest(TowDashAbility);
        registerAbilityForTest(ChannelAbility);
    });

    afterEach(() => {
        engine?.destroy();
        engine = null;
    });

    it('pulls an enemy beside the dash path along behind the caster, toward the dash end', () => {
        const scene = buildScene();
        const { player, beside } = scene;
        const startDist = distTo(beside, DASH_END);
        const startOffLine = Math.abs(beside.y - START.y);
        runDash(scene);

        expect(player.x).toBeGreaterThan(DASH_END.x - 5);
        // Behind the caster along the dash heading (+x), and pulled in toward the path line.
        expect(beside.x).toBeLessThan(player.x - player.radius);
        expect(beside.x).toBeGreaterThan(START.x + 30 + 10);
        expect(Math.abs(beside.y - START.y)).toBeLessThan(startOffLine);
        expect(distTo(beside, DASH_END)).toBeLessThan(startDist);
        // Let go once the dash ended: no tow nudge left running.
        expect(beside.nudge).toBeNull();
    });

    it('does not interrupt an enemy that is mid-cast', () => {
        const scene = buildScene();
        const { beside } = scene;
        executeUnitAbility(beside, ChannelAbility, [], scene.engine);
        expect(beside.activeAbilities.map((a) => a.abilityId)).toEqual([CHANNEL_ID]);
        const startX = beside.x;
        runDash(scene);

        expect(beside.x).toBeGreaterThan(startX + 10);
        expect(beside.activeAbilities.map((a) => a.abilityId)).toEqual([CHANNEL_ID]);
    });

    it('leaves an enemy out of reach in place', () => {
        const scene = buildScene();
        const { far } = scene;
        const { x, y } = far;
        runDash(scene);

        expect(far.x).toBeCloseTo(x, 6);
        expect(far.y).toBeCloseTo(y, 6);
    });

    it('does not tow an ally', () => {
        const scene = buildScene();
        const { ally } = scene;
        const { x, y } = ally;
        runDash(scene);

        expect(ally.x).toBeCloseTo(x, 6);
        expect(ally.y).toBeCloseTo(y, 6);
    });

    it('keeps the towed set as sorted ids and empties it when the cast is cut', () => {
        const scene = buildScene();
        const { player } = scene;
        const second = addDummy(scene.engine, 'another', START.x - 30, START.y + 35);
        const tow = new TowBehaviour({ reachBodyLengths: 1.25, followFraction: 0.5, filter: 'enemy' });
        let payload: unknown;
        const base = {
            caster: player,
            abilityId: TOW_DASH_ID,
            target: { type: 'pixel' as const, position: AIM },
            allTargets: [],
            castPayload: undefined,
            setBehaviourPayload: (d: unknown) => { payload = d; },
            engine: scene.engine as unknown as AbilityEngineContext,
        };
        tow.onSetup({ ...base, behaviourPayload: undefined });
        player.x += 6;
        tow.onTick({
            ...base, behaviourPayload: payload, windowProgress: 0.1, prevWindowProgress: 0, isFirstTick: true, isLastTick: false,
        } as CastBehaviourTickContext);

        expect(readTowedUnitIds(payload)).toEqual([second.id, 'beside'].sort());
        expect(JSON.parse(JSON.stringify(payload))).toEqual(payload);

        tow.onInterrupt({ ...base, behaviourPayload: payload } as CastBehaviourInterruptContext);
        expect(readTowedUnitIds(payload)).toEqual([]);
    });
});
