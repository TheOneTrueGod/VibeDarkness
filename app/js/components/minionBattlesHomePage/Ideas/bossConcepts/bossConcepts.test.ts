import { describe, expect, it } from 'vitest';
import { BOSS_CONCEPTS } from '.';
import { TerrainType } from '../../../../games/minion_battles/terrain/TerrainType';
import { DEMO_STEP, DemoWorld, NO_INPUT, TILE } from './demo/demoWorld';
import { depthInside, tileShape, type Shape } from './demo/shapes';
import { readPicks, writePicks } from './ConceptMechanics';

/** Every demo, with one hero and with two where the concept has both. */
const DEMOS = BOSS_CONCEPTS.flatMap((c) =>
    c.demos.flatMap((def) =>
        (c.parties?.filter((n) => n <= 2) ?? [undefined]).map((players) => ({ name: `${c.id} / ${def.id}${players ? ` x${players}` : ''}`, def, players })),
    ),
);

describe('boss concept demos', () => {
    it.each(DEMOS)('$name plays through, the same way every time, and its big attacks can be avoided', ({ def, players }) => {
        const play = () => {
            const world = def.create(players);
            for (let i = 0; i * DEMO_STEP < def.seconds; i++) {
                world.step(DEMO_STEP, NO_INPUT);
                for (const u of [...world.heroes, ...world.foes]) {
                    if (!Number.isFinite(u.x) || !Number.isFinite(u.y)) throw new Error(`${u.id} left the map at ${world.time.toFixed(2)} s`);
                }
            }
            return { hits: world.hits, light: world.lightHits, at: world.heroes.map((h) => [h.x, h.y]) };
        };
        const first = play();
        expect(first.hits).toBe(0);
        expect(play()).toEqual(first);
    });
});

describe('light attacks, shields and dodges', () => {
    const FLOOR = Array.from({ length: 12 }, () => Array.from({ length: 12 }, () => TerrainType.Dirt));
    const at = { x: 240, y: 240 };

    function stage(blocks: number, dodges: number) {
        const world = new DemoWorld(FLOOR.map((r) => [...r]));
        const hero = world.arm(world.addHero(at, 'warrior'), blocks, dodges);
        return { world, hero, run: (seconds: number) => { for (let t = 0; t < seconds; t += DEMO_STEP) world.step(DEMO_STEP, NO_INPUT); } };
    }
    /** Too big and too quick to walk out of. */
    const swamp = { kind: 'circle', ...at, r: 100 } as const;

    it('counts a light hit apart from a big one', () => {
        const { world, run } = stage(0, 0);
        world.strike(swamp, 0.3, { light: true });
        run(0.6);
        world.strike(swamp, 0.3);
        run(0.6);
        expect([world.lightHits, world.hits]).toEqual([1, 1]);
    });

    it('stops a hit with a shield, which counts as touched, and spends it', () => {
        const { world, hero, run } = stage(2, 0);
        const touched: boolean[] = [];
        world.strike(swamp, 0.3, { onDone: (t) => touched.push(t) });
        run(0.6);
        expect([world.hits, world.shielded, hero.blocks, touched]).toEqual([0, 1, 1, [true]]);
    });

    it('rolls through what it cannot walk out of, which is a clean miss', () => {
        const { world, hero, run } = stage(0, 1);
        const touched: boolean[] = [];
        world.strike(swamp, 0.3, { onDone: (t) => touched.push(t) });
        run(0.6);
        expect([world.hits, hero.dodges, touched]).toEqual([0, 0, [false]]);
    });

    it('takes a light hit to get out of a big one, and keeps the last block for later', () => {
        const { world, hero, run } = stage(1, 0);
        // Time enough to walk out of the middle, but not out of the wide ring round it.
        world.strike({ kind: 'circle', ...at, r: 60 }, 1.4);
        world.strike({ kind: 'ring', ...at, r0: 60, r1: 220 }, 1.4, { light: true });
        run(1.8);
        expect([world.hits, world.lightHits, hero.blocks]).toEqual([0, 1, 1]);
    });
});

describe('the end of a strike', () => {
    it('keeps a hero out until it is over', () => {
        const world = new DemoWorld(Array.from({ length: 12 }, () => Array.from({ length: 12 }, () => TerrainType.Dirt)));
        const hero = world.addHero({ x: 240, y: 240 }, 'warrior');
        hero.goal = { x: 240, y: 240 };
        world.strike({ kind: 'circle', x: 240, y: 240, r: 60 }, 1);
        for (let t = 0; t < 2.5; t += DEMO_STEP) world.step(DEMO_STEP, NO_INPUT);
        expect(world.hits).toBe(0);
        expect(Math.hypot(hero.x - 240, hero.y - 240)).toBeLessThan(10);
    });
});

describe('an attack that lasts', () => {
    const at = { x: 240, y: 240 };
    /** A hero who cannot walk out of it, so only the timer decides how often they are hit. */
    function stage(terrain = Array.from({ length: 12 }, () => Array.from({ length: 12 }, () => TerrainType.Dirt))) {
        const world = new DemoWorld(terrain);
        const hero = world.addHero(at, 'warrior');
        hero.held = true;
        return { world, hero, run: (seconds: number) => { for (let t = 0; t < seconds; t += DEMO_STEP) world.step(DEMO_STEP, NO_INPUT); } };
    }
    const pool = { kind: 'circle', ...at, r: 60 } as const;

    it('hits the same hero again only once their time is up', () => {
        const { world, run } = stage();
        world.strike(pool, 0.1, { active: 0.5, again: { every: 0.2, last: new Map() } });
        run(1);
        expect(world.hits).toBe(3);
    });

    it('can do less with every hit after the first, for each hero apart', () => {
        const { world, hero, run } = stage();
        const other = world.addHero(at, 'ranger');
        other.held = true;
        world.strike(pool, 0.1, { damage: 6, active: 0.5, again: { every: 0.2, last: new Map(), damage: 3 } });
        run(1);
        expect([hero, other].map((h) => h.maxHp - h.hp)).toEqual([12, 12]);
    });

    it('times every hero apart from the others', () => {
        const { world, run } = stage();
        const late = world.addHero({ x: 440, y: 240 }, 'ranger');
        late.held = true;
        const last = new Map<string, number>();
        world.strike(pool, 0.1, { active: 0.5, again: { every: 0.2, last } });
        run(0.2);
        // Walks in while the first one is still safe, and is hit at once.
        Object.assign(late, at);
        run(0.05);
        expect(world.hits).toBe(2);
        expect(last.get(late.id)).toBeGreaterThan(last.get(world.hero.id)!);
    });

    it('counts strikes that share a timer as one', () => {
        const { world, run } = stage();
        const again = { every: 0.2, last: new Map<string, number>() };
        for (let i = 0; i < 3; i++) world.strike(pool, 0.1, { again });
        run(0.5);
        expect(world.hits).toBe(1);
    });

    it('a throw carries a hero out, and a wall stops it', () => {
        const open = stage();
        open.world.knock(open.hero, { x: 90, y: 0 });
        open.run(0.5);
        expect(open.hero.x).toBeCloseTo(330, 0);

        const walled = stage(Array.from({ length: 12 }, () => Array.from({ length: 12 }, (_, col) => (col === 7 ? TerrainType.Rock : TerrainType.Dirt))));
        walled.world.knock(walled.hero, { x: 90, y: 0 });
        walled.run(0.5);
        expect(walled.hero.x).toBeGreaterThan(240);
        expect(walled.hero.x).toBeLessThan(7 * TILE);
    });
});

describe('demo shapes', () => {
    it.each<[string, Shape, [number, number], [number, number]]>([
        ['circle', { kind: 'circle', x: 0, y: 0, r: 50 }, [30, 0], [60, 0]],
        ['ring (its middle is safe)', { kind: 'ring', x: 0, y: 0, r0: 40, r1: 80 }, [60, 0], [10, 0]],
        ['cone', { kind: 'cone', x: 0, y: 0, angle: 0, half: 0.4, range: 100 }, [60, 0], [0, 60]],
        ['slice of a ring (near is safe)', { kind: 'cone', x: 0, y: 0, angle: 0, half: 0.4, range: 100, from: 50 }, [60, 0], [30, 0]],
        ['lane', { kind: 'lane', x0: 0, y0: 0, x1: 100, y1: 0, w: 20 }, [50, 5], [50, 15]],
        ['set of tiles (the gap in it is safe)', tileShape([[0, 0], [2, 0]], 40), [100, 20], [60, 20]],
    ])('%s', (_name, shape, inside, outside) => {
        expect(depthInside(shape, ...inside)).toBeGreaterThan(0);
        expect(depthInside(shape, ...outside)).toBeLessThanOrEqual(0);
    });
});

describe('mechanic picks in the URL', () => {
    const { mechanics } = BOSS_CONCEPTS[0];

    it('read back what they write, and leave the URL bare when nothing changed', () => {
        const own = readPicks(mechanics, '');
        expect(writePicks(mechanics, own)).toBe('');
        const changed = new Set([...own].slice(1));
        expect(readPicks(mechanics, writePicks(mechanics, changed))).toEqual(changed);
        expect(readPicks(mechanics, writePicks(mechanics, new Set())).size).toBe(0);
    });
});
