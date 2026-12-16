/**
 * Charge cast behaviour: `withHitRule` (Wild sweeps) and `withStopOnFirstHit` (the lunge ends at the first
 * unit it touches). Driven with hand-built tick contexts, like ChargeBehaviour.test.ts.
 */
import { describe, it, expect } from 'vitest';
import { Unit } from '../../game/units/Unit';
import { UnitTag } from '../../game/units/unitTag';
import { wildHitRule } from '../../game/hitRule';
import type { TeamId } from '../../game/teams';
import type { AbilityEngineContext } from '../AbilityEngineContext';
import type { CastBehaviourTickContext } from '../castBehaviourTypes';
import { createCharge, type ChargeNoteLike } from './ChargeBehaviour';

const RANGE = 200;
const DURATION = 0.4;

function makeUnit(id: string, teamId: string, x: number, y = 0): Unit {
    return new Unit({
        id, x, y, hp: 100, maxHp: 100, speed: 100,
        teamId: teamId as TeamId, ownerId: teamId === 'enemy' ? 'ai' : 'p1', characterId: 'player', name: id,
    });
}

function makeEngine(units: Unit[]): AbilityEngineContext {
    return {
        units,
        gameTime: 5,
        roundNumber: 1,
        eventBus: { emit: () => {} },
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

function tick(
    caster: Unit,
    engine: AbilityEngineContext,
    note: unknown,
    windowProgress: number,
    prevWindowProgress: number,
): CastBehaviourTickContext {
    return {
        caster,
        abilityId: 'test_charge',
        target: { type: 'pixel', position: { x: 500, y: 0 } },
        allTargets: [],
        castPayload: note,
        behaviourPayload: undefined,
        setBehaviourPayload: () => {},
        engine,
        windowProgress,
        prevWindowProgress,
        isFirstTick: prevWindowProgress <= 0 && windowProgress > 0,
        isLastTick: windowProgress >= 1,
    };
}

function config(note: ChargeNoteLike) {
    return {
        maxRange: RANGE,
        lungeDuration: DURATION,
        capsuleRadiusMultiplier: 1,
        damage: 5,
        getNote: () => note,
    };
}

describe('ChargeBehaviour hit rule', () => {
    it('with a Wild rule hits a same-team unit but skips kin', () => {
        const caster = makeUnit('c', 'enemy', 0);
        const mate = makeUnit('mate', 'enemy', 60);
        const kin = makeUnit('kin', 'enemy', 90);
        kin.tags.push(UnitTag.GardenKin);
        const engine = makeEngine([caster, mate, kin]);
        const note = makeNote();
        const charge = createCharge(config(note)).withHitRule(wildHitRule(UnitTag.GardenKin));
        charge.onTick(tick(caster, engine, note, 1, 0));
        expect(mate.hp).toBe(95);
        expect(kin.hp).toBe(100);
        expect(note.hitTargetIds).toEqual(['mate']);
    });

    it('with no rule never hits same-team units', () => {
        const caster = makeUnit('c', 'enemy', 0);
        const mate = makeUnit('mate', 'enemy', 60);
        const foe = makeUnit('foe', 'player', 90);
        const engine = makeEngine([caster, mate, foe]);
        const note = makeNote();
        const charge = createCharge(config(note));
        charge.onTick(tick(caster, engine, note, 1, 0));
        expect(mate.hp).toBe(100);
        expect(foe.hp).toBe(95);
    });
});

describe('ChargeBehaviour stop on first hit', () => {
    it('hits only the nearer of two enemies, stops in contact with it, and stays put afterwards', () => {
        const caster = makeUnit('c', 'enemy', 0);
        const near = makeUnit('near', 'player', 100);
        const far = makeUnit('far', 'player', 150);
        const engine = makeEngine([caster, near, far]);
        const note = makeNote();
        const charge = createCharge(config(note)).withStopOnFirstHit();
        charge.onTick(tick(caster, engine, note, 0.75, 0));
        expect(near.hp).toBe(95);
        expect(far.hp).toBe(100);
        expect(note.lungeStopped).toBe(true);
        const dist = Math.hypot(caster.x - near.x, caster.y - near.y);
        expect(Math.abs(dist - (caster.radius + near.radius))).toBeLessThan(1);
        expect(caster.x).toBeLessThan(near.x);

        const stoppedX = caster.x;
        charge.onTick(tick(caster, engine, note, 1, 0.75));
        expect(caster.x).toBe(stoppedX);
        expect(far.hp).toBe(100);
        expect(note.hitTargetIds).toEqual(['near']);
    });

    it('without it the charge carries on and hits both', () => {
        const caster = makeUnit('c', 'enemy', 0);
        const near = makeUnit('near', 'player', 100);
        const far = makeUnit('far', 'player', 150);
        const engine = makeEngine([caster, near, far]);
        const note = makeNote();
        createCharge(config(note)).onTick(tick(caster, engine, note, 1, 0));
        expect(near.hp).toBe(95);
        expect(far.hp).toBe(95);
    });
});
