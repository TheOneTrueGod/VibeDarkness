import '../AbilityRegistry';
import { describe, expect, it } from 'vitest';
import {
    groundTrailDueCount,
    groundTrailLayFraction,
    groundTrailSchedule,
    planGroundTrail,
    readGroundTrailPlan,
    GroundTrailPlanner,
    type GroundTrailConfig,
    type GroundTrailPlan,
} from './GroundTrailBehaviour';
import { drawGroundTilesTelegraph, groundTileTellProgress } from '../groundTilesTelegraph';
import { ROOTBREAK_GARDEN_STYLE, ROOTBREAK_LEAD_SEC } from '../rootbreakTelegraph';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import type { CastBehaviourBaseContext, CastBehaviourSetupContext } from '../castBehaviourTypes';

const tiles = (n: number) => Array.from({ length: n }, (_, i) => ({ col: 10 + i, row: 3 }));

describe('groundTrailSchedule', () => {
    it('lays the first tile at the window start and the rest evenly, all before the window ends', () => {
        const s = groundTrailSchedule({ tiles: tiles(4) }, 0.8, 2.4);
        expect(s.map((e) => e.layAt)).toEqual([0.8, 1.2, 1.6, 2.0].map((v) => expect.closeTo(v, 9)));
        expect(s.map((e) => e.index)).toEqual([0, 1, 2, 3]);
        expect(s.every((e) => e.layAt < 2.4)).toBe(true);
    });

    it('is the same rule the layer uses: a tile is due exactly once the window reaches its lay time', () => {
        for (const total of [4, 5, 6]) {
            const s = groundTrailSchedule({ tiles: tiles(total) }, 0, 1);
            for (let i = 0; i < total; i++) {
                expect(groundTrailLayFraction(i, total)).toBeCloseTo(s[i]!.layAt, 9);
                expect(groundTrailDueCount(total, s[i]!.layAt)).toBe(i + 1);
                if (i > 0) expect(groundTrailDueCount(total, s[i]!.layAt - 0.01)).toBe(i);
            }
            expect(groundTrailDueCount(total, 1)).toBe(total);
            expect(groundTrailDueCount(total, 0.999, true)).toBe(total);
        }
    });

    it('is deterministic and an empty plan has an empty schedule', () => {
        const plan = { tiles: tiles(5) };
        expect(groundTrailSchedule(plan, 1, 3)).toEqual(groundTrailSchedule(plan, 1, 3));
        expect(groundTrailSchedule({ tiles: [] }, 0, 1)).toEqual([]);
        expect(groundTrailDueCount(0, 0)).toBe(0);
    });

    it('the tell windows of consecutive tiles overlap when they are laid closer together than the lead', () => {
        const s = groundTrailSchedule({ tiles: tiles(5) }, 0.8, 2.4);
        // Just before tile 2 lands (1.6 s with 5 tiles = 1.12): tells 0, 1 are over, 2 and later are running.
        const now = s[2]!.layAt - 0.1;
        const running = s.filter((e) => groundTileTellProgress(e.layAt, now, ROOTBREAK_LEAD_SEC) !== null);
        expect(running.length).toBeGreaterThanOrEqual(2);
        // Each tile's tell ends exactly when it is laid: progress is just under 1 before, gone at layAt.
        for (const e of s) {
            expect(groundTileTellProgress(e.layAt, e.layAt - ROOTBREAK_LEAD_SEC - 0.001, ROOTBREAK_LEAD_SEC)).toBeNull();
            expect(groundTileTellProgress(e.layAt, e.layAt - ROOTBREAK_LEAD_SEC, ROOTBREAK_LEAD_SEC)).toBe(0);
            expect(groundTileTellProgress(e.layAt, e.layAt - 0.001, ROOTBREAK_LEAD_SEC)!).toBeGreaterThan(0.99);
            expect(groundTileTellProgress(e.layAt, e.layAt, ROOTBREAK_LEAD_SEC)).toBeNull();
        }
    });
});

describe('GroundTrailPlanner', () => {
    const config = (rolls: number[]): GroundTrailConfig => ({
        effectType: 'x',
        tiles: () => rolls.push(5) && 5,
        lifetimeSec: 1,
        idPrefix: 'test-trail',
    });
    const ctx = (castPayload: unknown): CastBehaviourSetupContext =>
        ({
            caster: { x: 5 * CELL_SIZE + 10, y: 3.5 * CELL_SIZE },
            allTargets: [{ type: 'pixel', position: { x: 30 * CELL_SIZE, y: 3.5 * CELL_SIZE } }],
            castPayload,
        }) as unknown as CastBehaviourSetupContext;

    it('stores the plan on the cast payload once, locking origin, heading and the rolled count', () => {
        const rolls: number[] = [];
        const planner = GroundTrailPlanner(config(rolls));
        const payload: Record<string, unknown> = {};
        planner.onSetup(ctx(payload));
        planner.onSetup(ctx(payload)); // a second start does not roll again
        expect(rolls).toHaveLength(1);
        const plan = readGroundTrailPlan(payload, 'test-trail')!;
        expect(plan.count).toBe(5);
        expect(plan.tiles).toHaveLength(5);
        expect(plan.tiles.map((t) => t.row)).toEqual([3, 3, 3, 3, 3]);
        expect(plan.dir.x).toBeCloseTo(1, 6);
        // JSON-safe: survives a snapshot round trip unchanged.
        expect(readGroundTrailPlan(JSON.parse(JSON.stringify(payload)), 'test-trail')).toEqual(plan);
    });

    it('does nothing (and rolls nothing) without an object payload or without a heading', () => {
        const rolls: number[] = [];
        GroundTrailPlanner(config(rolls)).onSetup(ctx(undefined));
        expect(rolls).toHaveLength(0);
        const noAim = { ...ctx({}), allTargets: [] } as unknown as CastBehaviourBaseContext;
        expect(planGroundTrail(config(rolls), noAim)).toBeUndefined();
        expect(rolls).toHaveLength(0);
    });
});

describe('drawGroundTilesTelegraph', () => {
    function recorder() {
        const calls: string[] = [];
        const circles: Array<{ x: number; y: number }> = [];
        return {
            calls,
            circles,
            gr: {
                clear() {},
                moveTo() { calls.push('moveTo'); },
                lineTo() { calls.push('lineTo'); },
                circle(x: number, y: number) { calls.push('circle'); circles.push({ x, y }); },
                fill() { calls.push('fill'); },
                stroke() { calls.push('stroke'); },
            },
        };
    }
    const telegraph = { kind: 'groundTiles', style: ROOTBREAK_GARDEN_STYLE } as const;
    const plan: GroundTrailPlan = { origin: { x: 0, y: 0 }, dir: { x: 1, y: 0 }, count: 3, tiles: tiles(3) };

    it('draws nothing before any tell starts or after every tile is laid, and only the running tiles in between', () => {
        const schedule = groundTrailSchedule(plan, 1, 2.2); // lay at 1.0, 1.4, 1.8
        const before = recorder();
        drawGroundTilesTelegraph(before.gr, telegraph, schedule, 0.2, 0);
        expect(before.calls).toEqual([]);

        const after = recorder();
        drawGroundTilesTelegraph(after.gr, telegraph, schedule, 1.8, 0);
        expect(after.calls).toEqual([]);

        // At 1.3 s tile 0 (laid at 1.0) is done; tiles 1 and 2 (1.4, 1.8) are inside their 0.75 s tells.
        const mid = recorder();
        drawGroundTilesTelegraph(mid.gr, telegraph, schedule, 1.3, 0);
        const onlyRunning = recorder();
        drawGroundTilesTelegraph(onlyRunning.gr, telegraph, schedule.slice(1), 1.3, 0);
        expect(mid.calls.length).toBeGreaterThan(0);
        expect(mid.calls).toEqual(onlyRunning.calls);
        const tile2Only = recorder();
        drawGroundTilesTelegraph(tile2Only.gr, telegraph, schedule.slice(2), 1.3, 0);
        expect(mid.calls.length).toBeGreaterThan(tile2Only.calls.length);
    });

    it('draws something at each beat of one tile and never outside its lead', () => {
        const schedule = groundTrailSchedule({ tiles: tiles(1) }, 1, 2);
        for (const p of [0.05, 0.3, 0.6, 0.9, 0.99]) {
            const r = recorder();
            drawGroundTilesTelegraph(r.gr, telegraph, schedule, 1 - ROOTBREAK_LEAD_SEC + p * ROOTBREAK_LEAD_SEC, 1.23);
            expect(r.calls, `progress ${p}`).toContain('stroke');
        }
        for (const t of [1 - ROOTBREAK_LEAD_SEC - 0.01, 1, 1.5]) {
            const r = recorder();
            drawGroundTilesTelegraph(r.gr, telegraph, schedule, t, 1.23);
            expect(r.calls, `t ${t}`).toEqual([]);
        }
    });

    it('honours leadSec', () => {
        const schedule = groundTrailSchedule({ tiles: tiles(1) }, 1, 2);
        const r = recorder();
        drawGroundTilesTelegraph(r.gr, { ...telegraph, leadSec: 0.2 }, schedule, 0.7, 0);
        expect(r.calls).toEqual([]);
        drawGroundTilesTelegraph(r.gr, { ...telegraph, leadSec: 0.2 }, schedule, 0.9, 0);
        expect(r.calls.length).toBeGreaterThan(0);
    });
});
