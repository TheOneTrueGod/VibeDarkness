/**
 * CastBehaviours.KinematicTravel on a tiny engine: carries a Structure (which refuses knockback) through its
 * waypoints, ends exactly on the last one, reports waypoints and the landing, survives a JSON round trip of its
 * payload mid-window, and snaps to the nearest path point when interrupted. Plus the pure path / hop maths.
 */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { defineAbility } from '../defineAbility';
import { registerAbilityForTest } from '../AbilityRegistry';
import { AbilityPhase } from '../abilityTimings';
import { CastBehaviours } from './index';
import { readKinematicTravelPayload } from './KinematicTravelBehaviour';
import {
    applyKinematicEase,
    cumulativeLengths,
    kinematicHopHeight,
    pointAlongPolyline,
} from './kinematicTravelMath';
import { initializeAbilityRuntimeForUnit } from '../abilityUses';
import { executeUnitAbility, interruptUnitAbilities } from '../../game/units/unitAbilityLifecycle';
import {
    buildTinyBattleEngine,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { createTargetDummyAtWorld } from '../../testing/fixtures/targetDummies';
import { resolveParallelOrderPause } from '../../testing/runner/SimulationRunner';
import { addUnitTag, UnitTag } from '../../game/units/unitTag';
import { TerrainType } from '../../terrain/TerrainType';
import type { GameEngine } from '../../game/GameEngine';
import type { Unit } from '../../game/units/Unit';

const TRAVEL_ID = 'test_kinematic_travel';
const WINDOW = 0.4;
const START = { x: 60, y: 60 };
const WAYPOINTS = [
    { x: 140, y: 60 },
    { x: 140, y: 140 },
];

const log: string[] = [];

const travelAbility = (id: string, overWalls = false) => defineAbility({
    id,
    name: 'Kinematic Travel Probe',
    image: '',
    resourceCost: null,
    rechargeTurns: 0,
    prefireTime: 0,
    targets: [],
    abilityTimings: [
        {
            id: 'travel',
            start: 0,
            end: WINDOW,
            abilityPhase: AbilityPhase.Active,
            castBehaviours: [
                {
                    timingStart: 'start',
                    timingEnd: 'end',
                    behaviour: CastBehaviours.KinematicTravel({
                        waypoints: () => WAYPOINTS,
                        overWalls,
                        ease: 'easeInOutCubic',
                        hop: { heightPx: 30, profile: 'arc' },
                        onWaypoint: (_ctx, i) => log.push(`waypoint ${i}`),
                        onLand: (_ctx, p) => log.push(`land ${p.x},${p.y}`),
                    }),
                },
            ],
        },
    ],
    getTooltipText: () => ['Travel probe'],
    getRange: () => ({ minRange: 0, maxRange: 1000 }),
});
const TravelAbility = travelAbility(TRAVEL_ID);
const OverWallsAbility = travelAbility('test_kinematic_travel_over_walls', true);

let engine: GameEngine | null = null;

function scene(): { engine: GameEngine; piece: Unit } {
    const eng = buildTinyBattleEngine({ gridW: 8, gridH: 8, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    engine = eng;
    const piece = createTargetDummyAtWorld(eng, START.x, START.y, { id: 'piece' });
    addUnitTag(piece, UnitTag.Structure);
    initializeAbilityRuntimeForUnit(piece);
    eng.addUnit(piece, 'initialGameSpawn');
    // A player keeps the engine ticking (with none it halts for orders).
    spawnTinyPlayerUnit(eng, { playerId: TINY_BATTLE_PLAYER_ID, x: 280, y: 280, abilities: [] });
    log.length = 0;
    return { engine: eng, piece };
}

function tick(eng: GameEngine, n: number): void {
    for (let i = 0; i < n; i++) {
        resolveParallelOrderPause(eng);
        eng.stepSimulationFixedTicks(1);
    }
}

const travelPayload = (piece: Unit) => {
    const active = piece.activeAbilities.find((a) => a.abilityId === TRAVEL_ID);
    return active ? readKinematicTravelPayload(active.castBehaviourPayloads?.['travel_0']) : null;
};

describe('CastBehaviours.KinematicTravel', () => {
    beforeAll(() => {
        registerAbilityForTest(TravelAbility);
        registerAbilityForTest(OverWallsAbility);
    });
    afterEach(() => {
        engine?.destroy();
        engine = null;
    });

    it('carries a Structure through every waypoint and ends exactly on the last', () => {
        const { engine: eng, piece } = scene();
        executeUnitAbility(piece, TravelAbility, [], eng);
        tick(eng, Math.round(WINDOW * 60 * 0.5));
        // Mid-way: moved off the start, on the path (first leg y = 60, or second leg x = 140).
        expect(piece.x !== START.x || piece.y !== START.y).toBe(true);
        expect(Math.abs(piece.y - 60) < 1e-6 || Math.abs(piece.x - 140) < 1e-6).toBe(true);
        tick(eng, Math.round(WINDOW * 60 * 0.5) + 5);
        expect(piece.x).toBe(140);
        expect(piece.y).toBe(140);
        expect(log).toEqual(['waypoint 0', 'waypoint 1', 'land 140,140']);
    });

    it('goes over a wall in its way when told to', () => {
        const { engine: eng } = scene();
        // Not a Structure: those are not thrown out of walls.
        const walker = createTargetDummyAtWorld(eng, START.x, START.y, { id: 'walker' });
        initializeAbilityRuntimeForUnit(walker);
        eng.addUnit(walker, 'initialGameSpawn');
        for (const row of [1, 2]) eng.terrainManager!.grid.set(2, row, TerrainType.Rock);
        const { hp } = walker;
        executeUnitAbility(walker, OverWallsAbility, [], eng);
        tick(eng, Math.round(WINDOW * 60) + 5);
        expect([walker.x, walker.y]).toEqual([140, 140]);
        expect(log).toContain('land 140,140');
        expect(walker.hp).toBe(hp);
    });

    it('keeps a JSON round trip of its payload mid-window and still lands exactly', () => {
        const { engine: eng, piece } = scene();
        executeUnitAbility(piece, TravelAbility, [], eng);
        tick(eng, 6);
        const active = piece.activeAbilities.find((a) => a.abilityId === TRAVEL_ID)!;
        const payload = travelPayload(piece)!;
        expect(payload.points[0]).toEqual(START);
        expect(payload.points.slice(1)).toEqual(WAYPOINTS);
        expect(payload.hopPx).toBe(30);
        expect(payload.ease).toBe('easeInOutCubic');
        const copy = JSON.parse(JSON.stringify(payload));
        expect(copy).toEqual(payload);
        active.castBehaviourPayloads!['travel_0'] = copy;
        tick(eng, Math.round(WINDOW * 60) + 5);
        expect({ x: piece.x, y: piece.y }).toEqual(WAYPOINTS[1]);
    });

    it('snaps to the nearest point of its path when interrupted', () => {
        const { engine: eng, piece } = scene();
        executeUnitAbility(piece, TravelAbility, [], eng);
        tick(eng, Math.round(WINDOW * 60 * 0.4));
        interruptUnitAbilities(piece, eng);
        const onPoint = [START, ...WAYPOINTS].some((p) => p.x === piece.x && p.y === piece.y);
        expect(onPoint).toBe(true);
        expect(piece.activeAbilities).toHaveLength(0);
        const { x, y } = piece;
        tick(eng, 10);
        expect({ x: piece.x, y: piece.y }).toEqual({ x, y });
        expect(log.some((l) => l.startsWith('land'))).toBe(false);
    });
});

describe('kinematicTravelMath', () => {
    const points = [START, ...WAYPOINTS];
    const cum = cumulativeLengths(points);

    it('measures and walks a polyline', () => {
        expect(cum).toEqual([0, 80, 160]);
        expect(pointAlongPolyline(points, cum, 40)).toMatchObject({ x: 100, y: 60, segment: 0 });
        expect(pointAlongPolyline(points, cum, 120)).toMatchObject({ x: 140, y: 100, segment: 1 });
        expect(pointAlongPolyline(points, cum, 999)).toMatchObject({ x: 140, y: 140 });
    });

    it('eases from 0 to 1 and hops on the chosen profile', () => {
        for (const ease of ['linear', 'easeInQuad', 'easeOutCubic', 'easeInOutQuad', 'easeInOutCubic', 'easeInOutSine'] as const) {
            expect(applyKinematicEase(ease, 0)).toBeCloseTo(0, 9);
            expect(applyKinematicEase(ease, 1)).toBeCloseTo(1, 9);
        }
        expect(kinematicHopHeight('arc', 40, 0.5)).toBe(40);
        expect(kinematicHopHeight('arc', 40, 1)).toBe(0);
        expect(kinematicHopHeight('hopPerSegment', 10, 0.3, { segmentT: 0.5 })).toBe(10);
        expect(kinematicHopHeight('hover', 8, 0.5)).toBeCloseTo(8, 9);
        expect(kinematicHopHeight('hover', 8, 0)).toBe(0);
    });
});
