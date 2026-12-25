/**
 * Charge cast behaviour: `withStopCheck` (something in the way ends the lunge on the spot) and `withOnFinish` (how it
 * went, told once). Driven with hand-built tick contexts, like ChargeBehaviour.test.ts.
 */
import { describe, it, expect } from 'vitest';
import { ShieldBuff } from '../../buffs/ShieldBuff';
import { EventBus } from '../../game/EventBus';
import type { TeamId } from '../../game/teams';
import { Unit } from '../../game/units/Unit';
import type { AbilityEngineContext } from '../AbilityEngineContext';
import type { LungeSegment } from '../behaviors/LungeMovement';
import type { CastBehaviourTickContext } from '../castBehaviourTypes';
import { createCharge, type ChargeFinish, type ChargeNoteLike } from './ChargeBehaviour';

const RANGE = 200;
/** Where the line across the way lies. */
const LINE_X = 120;

function makeUnit(id: string, teamId: string, x: number): Unit {
    return new Unit({
        id, x, y: 0, hp: 100, maxHp: 100, speed: 100,
        teamId: teamId as TeamId, ownerId: teamId === 'enemy' ? 'ai' : 'p1', characterId: 'player', name: id,
    });
}

function makeEngine(units: Unit[]): AbilityEngineContext {
    return {
        units,
        gameTime: 5,
        roundNumber: 1,
        eventBus: new EventBus(),
        terrainManager: null,
        getUnit: (id: string) => units.find((u) => u.id === id),
        addEffect: () => {},
        generateRandomInteger: () => 0,
    } as unknown as AbilityEngineContext;
}

function makeNote(): ChargeNoteLike {
    return {
        lungeStartX: 0, lungeStartY: 0, targetX: 500, targetY: 0, chargeDirX: 1, chargeDirY: 0, hitTargetIds: [],
    };
}

/** A charge from x = 0 to x = 200, with a runner that plays its window up to the given progresses. */
function scene(...others: Unit[]) {
    const caster = makeUnit('c', 'enemy', 0);
    const engine = makeEngine([caster, ...others]);
    const note = makeNote();
    const finishes: ChargeFinish[] = [];
    const charge = createCharge({
        maxRange: RANGE, lungeDuration: 0.4, capsuleRadiusMultiplier: 1, damage: 5, getNote: () => note,
    }).withOnFinish((_ctx, finish) => { finishes.push(finish); });
    let progress = 0;
    const runTo = (next: number) => {
        const ctx: CastBehaviourTickContext = {
            caster,
            abilityId: 'test_charge',
            target: { type: 'pixel', position: { x: 500, y: 0 } },
            allTargets: [],
            castPayload: note,
            behaviourPayload: undefined,
            setBehaviourPayload: () => {},
            engine,
            windowProgress: next,
            prevWindowProgress: progress,
            isFirstTick: progress === 0,
            isLastTick: next >= 1,
        };
        progress = next;
        charge.onTick(ctx);
    };
    return { caster, charge, note, finishes, runTo };
}

const lineAcross = (s: LungeSegment) => (s.fromX < LINE_X && s.toX >= LINE_X ? { x: LINE_X, y: 0 } : null);

describe('ChargeBehaviour stop check', () => {
    it('stops exactly on the point, tells the ability once, and neither moves nor hits afterwards', () => {
        const reach = makeUnit('probe', 'player', 0).radius * 2;
        // Both are first reached on the tick that meets the line, one of them only from beyond it.
        const before = makeUnit('before', 'player', LINE_X + reach - 10);
        const beyond = makeUnit('beyond', 'player', LINE_X + reach + 20);
        const { caster, charge, runTo } = scene(before, beyond);
        const stops: { x: number; y: number }[] = [];
        charge.withStopCheck(lineAcross, (point) => { stops.push(point); });

        runTo(0.5);
        expect(caster.x).toBeCloseTo(100);
        expect(before.hp).toBe(100);

        runTo(0.8);
        expect(caster.x).toBe(LINE_X);
        expect(stops).toEqual([{ x: LINE_X, y: 0 }]);
        expect(before.hp).toBe(95);

        runTo(1);
        expect(caster.x).toBe(LINE_X);
        expect(stops).toHaveLength(1);
        expect(before.hp).toBe(95);
        expect(beyond.hp).toBe(100);
    });

    it('is asked about each stretch in turn, and runs to the end when nothing is in the way', () => {
        const { caster, charge, runTo } = scene();
        const asked: [number, number][] = [];
        charge.withStopCheck((s) => { asked.push([Math.round(s.fromX), Math.round(s.toX)]); return null; }, () => { throw new Error('stopped'); });
        runTo(0.25);
        runTo(0.5);
        runTo(1);
        expect(asked).toEqual([[0, 50], [50, 100], [100, 200]]);
        expect(caster.x).toBeCloseTo(RANGE);
    });

    it('does not reach the point when the first hit ends the lunge before it', () => {
        const inTheWay = makeUnit('near', 'player', 80);
        const { caster, charge, finishes, runTo } = scene(inTheWay);
        const stops: unknown[] = [];
        charge.withStopOnFirstHit().withStopCheck(lineAcross, (point) => { stops.push(point); });
        runTo(0.75);
        expect(caster.x).toBeLessThan(inTheWay.x);
        expect(stops).toHaveLength(0);
        expect(finishes).toEqual([{ hitAnyone: true, touchedAnyone: true, stopped: false }]);
    });
});

describe('ChargeBehaviour on finish', () => {
    it('comes on the tick the lunge is stopped, and only once', () => {
        const { charge, finishes, runTo } = scene();
        charge.withStopCheck(lineAcross, () => undefined);
        runTo(0.5);
        expect(finishes).toHaveLength(0);
        runTo(0.75);
        expect(finishes).toEqual([{ hitAnyone: false, touchedAnyone: false, stopped: true }]);
        runTo(1);
        expect(finishes).toHaveLength(1);
    });

    it('comes on the last tick otherwise, and tells a hit, a block and a miss apart', () => {
        const run = (...others: Unit[]) => {
            const { finishes, runTo } = scene(...others);
            runTo(0.5);
            expect(finishes).toHaveLength(0);
            runTo(1);
            return finishes;
        };
        expect(run(makeUnit('u', 'player', 80))).toEqual([{ hitAnyone: true, touchedAnyone: true, stopped: false }]);

        const shielded = makeUnit('u', 'player', 80);
        shielded.addBuff(new ShieldBuff(50, 0), 5, 1);
        expect(run(shielded)).toEqual([{ hitAnyone: false, touchedAnyone: true, stopped: false }]);

        expect(run()).toEqual([{ hitAnyone: false, touchedAnyone: false, stopped: false }]);
    });
});
