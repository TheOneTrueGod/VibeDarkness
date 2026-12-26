/**
 * Playable sketches of the three missions before the Jailor. Each is a script over `PrisonWorld`: it shows the idea, not
 * the built mission's layout or timing.
 */
import { LIGHTS_OUT } from '../../../../../games/minion_battles/card_defs/20_castle_traps/bellConstants';
import { WALL_ARROW } from '../../../../../games/minion_battles/card_defs/20_castle_traps/trapConstants';
import { TerrainType } from '../../../../../games/minion_battles/terrain/TerrainType';
import { CONCEPT_SPRITES } from '../conceptSprites';
import { TILE, tile, type DemoDef, type DemoFoe, type DemoHero, type Rect } from '../demo/demoWorld';
import type { Painter } from '../demo/painter';
import { clamp, type Vec } from '../demo/shapes';
import { paint, room } from '../demo/rooms';
import { IRON, type Script } from './jailorArena';
import { PrisonWorld } from './prisonWorld';

const { Dirt, Brick } = TerrainType;
const DOWN = Math.PI / 2;

/** Part of the world given in tiles. */
function tiles(col: number, row: number, w: number, h: number): Rect {
    return { x: col * TILE, y: row * TILE, w: w * TILE, h: h * TILE };
}

// --- Mission 1: the chain ---------------------------------------------------------

const YARD = { cols: 18, rows: 11 };

class FirstChainDemo extends PrisonWorld {
    constructor(players = 1) {
        super(room(YARD.cols, YARD.rows, { floor: Dirt }));
        this.paved = [tiles(1, 1, YARD.cols - 2, YARD.rows - 2)];
        this.addParty(players, [tile(6, 6), tile(5, 3)]);
        this.addWarden(tile(13, 5));
    }

    protected override *script(): Script {
        const { hero } = this;
        const other = this.heroes[this.heroes.length - 1];
        this.status = 'An Iron Warden, on his own';
        yield* this.stalk(1);
        this.status = 'The iron circle follows one hero';
        yield* this.shackle(hero);
        this.teach(hero.leash ?? hero, ['You are chained', 'You can still move and fight, inside this circle.', 'Break the stake to get free, or hold out for a round.']);
        yield 0.1;
        this.status = 'Chained: step out of the red, inside the circle';
        yield* this.lane(hero);
        this.status = this.heroes.length > 1 ? 'Both break the stake' : 'A few hits break the stake';
        this.breaking = true;
        yield* this.until(() => this.links.length === 0, 6);
        this.breaking = false;
        this.status = 'Free';
        yield* this.stalk(1.6);
        this.status = 'Next time there is no tutorial';
        yield* this.shackle(other);
        yield* this.slam(other);
        yield* this.lane(other);
        this.status = 'Or wait: the chain falls off by itself';
        yield* this.until(() => this.links.length === 0, 6);
        yield* this.stalk(2);
    }
}

class ChainedWithHusksDemo extends PrisonWorld {
    constructor(players = 1) {
        super(paint(room(YARD.cols, YARD.rows, { floor: Dirt }), [0, 4, 1, 3, Dirt], [YARD.cols - 1, 4, 1, 3, Dirt]));
        this.paved = [tiles(1, 1, YARD.cols - 2, YARD.rows - 2)];
        this.addParty(players, [tile(8, 7), tile(11, 7)]);
        this.addWarden(tile(9, 2));
    }

    private husksIn(): void {
        this.addHusk(tile(0, 5));
        this.addHusk(tile(YARD.cols - 1, 5));
    }

    protected override *script(): Script {
        const { hero } = this;
        const other = this.heroes[this.heroes.length - 1];
        this.husksIn();
        this.status = 'Husks are slow. On open floor you just walk away';
        yield* this.stalk(3);
        this.status = 'On a chain you cannot';
        yield* this.shackle(hero);
        yield* this.lane(hero);
        this.breaking = this.heroes.length > 1;
        this.status = this.breaking ? 'Break the stake first, or clear the husks?' : 'Alone: thin out the husks, or break the stake?';
        yield* this.slam(hero);
        this.breaking = true;
        yield* this.until(() => this.links.length === 0, 6);
        this.breaking = false;
        this.status = 'Free again, so the husks are slow again';
        yield* this.until(() => this.husks.length === 0, 9);
        this.status = 'He bangs on the door: two more, never a crowd';
        this.husksIn();
        yield* this.stalk(1.5);
        yield* this.shackle(other);
        this.breaking = true;
        yield* this.lane(other);
        yield* this.until(() => this.links.length === 0, 6);
        yield* this.stalk(6);
    }

    override paintOver(p: Painter): void {
        super.paintOver(p);
        for (const x of [0, (YARD.cols - 1) * TILE]) p.rect(x, 4 * TILE, TILE, 3 * TILE, 'rgba(0,0,0,0.55)');
    }
}

// --- Mission 2: the long walk -------------------------------------------------------

const WALK = { cols: 58, rows: 7, view: 18 };
/** Arrows leave the north wall and fly straight down the lane's width. */
const slitAt = (col: number): { at: Vec; angle: number } => ({ at: { x: (col + 0.5) * TILE, y: TILE + 4 }, angle: DOWN });
const rowOf = (col: number, width = 5) => Array.from({ length: width }, (_, i) => slitAt(col - (width - 1) / 2 + i));

class LongWalkDemo extends PrisonWorld {
    private readonly beat = [9, 12, 15];

    constructor(players = 1) {
        super(room(WALK.cols, WALK.rows, { floor: Dirt }));
        this.paved = [tiles(1, 1, WALK.cols - 2, WALK.rows - 2)];
        this.addParty(players, [tile(3, 3), tile(2, 4)]);
        this.addPlate(tile(22, 3), rowOf(22));
        for (const [col, row] of [[29, 2], [31, 4], [33, 2]]) this.addPlate(tile(col, row), rowOf(col, 3));
        this.addPlate(tile(39, 3), rowOf(39));
        this.rings.push(tile(47, 3));
        // The first three slits keep a slow beat of their own.
        this.beat.forEach((col, i) => this.every(0.4 + i * 0.7, 2.1, () => this.fireSlit(slitAt(col).at, DOWN), 22));
    }

    /** Everyone walks to a column, the second hero half a step behind. */
    private *march(col: number, row = 3, atMost = 9): Script {
        this.heroes.forEach((h, i) => this.send(h, tile(col - i * 1.4, clamp(row + (i ? 1 : 0), 1, WALK.rows - 2))));
        yield* this.until(() => Math.abs(this.hero.x - tile(col, row).x) < 26, atMost);
    }

    private swarm(count: number, col: number): void {
        this.releaseRats(count + this.heroes.length - 1, (i) => ({ x: (col + (i % 3) * 0.5) * TILE, y: (1.6 + (i % 4) * 1.1) * TILE }));
    }

    protected override *script(): Script {
        this.status = 'One slit at a time, on a slow beat. The slit lights up first';
        yield* this.march(17.5, 3, 12);
        this.status = 'A pale plate in the floor. What does it do?';
        this.releaseRats(1, () => tile(29, 3));
        yield* this.until(() => this.rats.length === 0, 5);
        this.status = 'A rat shows you. The walls do not care who they hit';
        yield 1.4;
        yield* this.march(26);
        this.status = 'Now you know: step round them';
        yield* this.march(36);
        this.status = 'A swarm. Put a plate between you and them';
        this.swarm(6, 47);
        yield* this.march(34.5, 3, 4);
        yield* this.until(() => this.rats.length === 0, 7);
        yield 0.6;
        this.status = 'An iron ring in the floor: the chain again, without a Warden';
        yield* this.march(47, 3, 10);
        this.status = 'Rats go for whoever is chained';
        this.swarm(4, 55);
        yield 2.4;
        this.breaking = true;
        yield* this.until(() => this.links.length === 0 && this.rats.length === 0, 9);
        this.breaking = false;
        this.status = 'The door out';
        yield* this.march(55, 3, 8);
        yield 2;
    }

    override update(dt: number, input: Parameters<PrisonWorld['update']>[1]): void {
        super.update(dt, input);
        this.view.x = clamp(this.hero.x - WALK.view * TILE * 0.4, 0, this.width - WALK.view * TILE);
    }

    override paintOver(p: Painter): void {
        for (const col of this.beat) this.paintSlit(p, slitAt(col).at, 0);
        super.paintOver(p);
        p.bars((WALK.cols - 1) * TILE + 8, 2 * TILE, 10, 3 * TILE);
    }
}

// --- Mission 3: the bell --------------------------------------------------------------

const BLOCK = { cols: 20, rows: 12 };
/** First column of each three-wide cell along the north side. */
const CELLS = [1, 6, 11, 16];
/** The dark comes this long after the bell. */
const TOLL_SECONDS = 4;

class BellDemo extends PrisonWorld {
    private readonly jailor: DemoFoe;
    /** Cells whose lamp stays lit through the toll that is coming. */
    private lit: readonly number[] = [];
    private toll = 0;
    private shut = 0;

    constructor(players = 1) {
        super(
            paint(
                room(BLOCK.cols, BLOCK.rows, { floor: Brick }),
                [1, 3, 18, 4, Dirt],
                [1, 8, 18, 3, Dirt],
                ...CELLS.map((c) => [c, 1, 3, 2, Dirt] as const),
            ),
        );
        this.paved = [tiles(1, 3, 18, 4), tiles(1, 8, 18, 3), ...CELLS.map((c) => tiles(c, 1, 3, 2))];
        this.addParty(players, [tile(4, 5), tile(3, 4)]);
        this.jailor = this.addFoe(tile(16, 9), CONCEPT_SPRITES.jailor, { r: 30, showBar: false, ghost: true });
        for (const col of [6, 8]) this.addHusk(tile(col, 1), false);
    }

    /** Everything goes dark but the lit cells, all at once. */
    private *tollFor(cells: readonly number[], text: string): Script {
        this.lit = cells;
        this.toll = TOLL_SECONDS;
        this.status = text;
        this.burst(this.jailor, IRON, 90, 16);
        // Everyone has been told which cell to run for, near or far.
        const dark = { damage: 12, color: '#ff4d3d', foretold: true };
        this.strike({ kind: 'lane', x0: TILE, y0: 5 * TILE, x1: 19 * TILE, y1: 5 * TILE, w: 4 * TILE }, TOLL_SECONDS, dark);
        CELLS.forEach((c, i) => {
            if (!cells.includes(i)) this.strike({ kind: 'lane', x0: c * TILE, y0: 2 * TILE, x1: (c + 3) * TILE, y1: 2 * TILE, w: 2 * TILE }, TOLL_SECONDS, dark);
        });
        yield TOLL_SECONDS;
        this.shut = 2;
        yield 2;
        this.lit = [];
    }

    /** Out of the cell they are in, along the corridor, and into this one. */
    private enter(cell: number, row = 1.35): void {
        this.heroes.forEach((h, i) => {
            const x = (CELLS[cell] + 1.5 + (i ? 0.8 : this.heroes.length > 1 ? -0.7 : 0)) * TILE;
            this.send(h, ...this.outOfCell(h), { x, y: 3.7 * TILE }, { x, y: row * TILE });
        });
    }

    private outOfCell(h: DemoHero): Vec[] {
        return h.y < 3 * TILE ? [{ x: h.x, y: 3.9 * TILE }] : [];
    }

    private regroup(col: number): void {
        this.heroes.forEach((h, i) => this.send(h, ...this.outOfCell(h), tile(col - i, 4 + i)));
    }

    protected override *script(): Script {
        this.status = 'Behind the bars the Jailor walks his round';
        this.regroup(5);
        yield 1.6;
        this.enter(0);
        yield* this.tollFor([0, 2], 'The bell. Two lamps stay lit: be under one when the dark comes');
        this.status = 'The cells open again';
        this.regroup(12);
        yield 5.6;
        this.enter(3);
        yield* this.tollFor([1, 3], 'The near cell is taken. The far one is a run');
        this.status = 'A Warden on his rounds';
        this.addWarden(tile(3, 5));
        this.regroup(12.5);
        yield 3.4;
        yield* this.shackle(this.hero);
        this.enter(2, 2.1);
        yield* this.tollFor([2, 0], 'Chained when it rings: one lit cell is always within reach');
        this.dismiss(...this.heroes);
        yield* this.stalk(3);
    }

    override update(dt: number, input: Parameters<PrisonWorld['update']>[1]): void {
        super.update(dt, input);
        this.toll = Math.max(0, this.toll - dt);
        this.shut = Math.max(0, this.shut - dt);
        // He walks up and down, and stands still to ring.
        if (this.toll <= 0) this.jailor.x = (10 + 7 * Math.cos(this.time * 0.16)) * TILE;
    }

    override paintOver(p: Painter): void {
        const counting = this.lit.length > 0;
        const k = this.toll > 0 ? 1 - this.toll / TOLL_SECONDS : this.shut / 2;
        const lamps = CELLS.map((c, i) => ({ x: (c + 1.5) * TILE, y: 1.15 * TILE, on: !counting || this.lit.includes(i) }));
        p.darkness(counting ? 0.25 + 0.6 * k : 0.25, [
            ...lamps.filter((l) => l.on).map(({ x, y }) => ({ x, y: y + 20, r: 120, glow: 'rgba(255,180,77,0.22)' })),
            { x: this.jailor.x, y: this.jailor.y, r: 110, glow: 'rgba(255,180,77,0.16)' },
            ...this.heroes.map((h) => ({ x: h.x, y: h.y, r: 70, strength: 0.75 })),
        ]);
        for (const { x, y, on } of lamps) p.disc({ x, y: y - 14 }, 7, on ? '#ffd36b' : '#2a2d35', on ? '#fff4d0' : '#4b5060', 2.5);
        p.bars(TILE, 7 * TILE + 12, 18 * TILE, 12);
        if (this.shut > 0) for (const i of this.lit) p.bars(CELLS[i] * TILE, 3 * TILE - 6, 3 * TILE, 10);
        if (this.toll > 0) {
            p.clock({ x: this.jailor.x, y: this.jailor.y - 46 }, 12, this.toll / TOLL_SECONDS, IRON);
        }
        super.paintOver(p);
    }
}

export const PRISON_DEMOS: readonly DemoDef[] = [
    {
        id: 'chain',
        title: 'Mission 1: the first chain',
        caption: 'An Iron Warden with nobody to help him. He marks one hero, and the mark becomes a chain three tiles long. This is the one place in the wing with a tutorial: the game stops for the player it happened to.',
        notes: ['The chain lasts 6 seconds. The Jailor’s lasts 10.', 'His other attacks are the chain strip, the slam and a short flick for anyone who stays close. All smaller than the Jailor’s.', 'The tutorial shows once for each player, ever.'],
        ...YARD,
        seconds: 27,
        create: (players) => new FirstChainDemo(players),
    },
    {
        id: 'husks',
        title: 'Mission 1: chained, with two husks',
        caption: 'The same Warden, now with husks coming in from two doors. A husk is slow and easy to walk away from. That stops being true the moment you are on a chain.',
        notes: ['A new pair comes a while after the last one is dead, until he falls. Never two called pairs, also with a bigger group.', 'Clear the husks or break the stake? Neither is always right.'],
        ...YARD,
        seconds: 34,
        create: (players) => new ChainedWithHusksDemo(players),
    },
    {
        id: 'walk',
        title: 'Mission 2: the long walk',
        caption: 'A sketch of the lane’s pieces, laid out in a straight line: a slow slit with nothing else around, a rat that runs over a plate before you do, then a plate used against a swarm. The mission’s lane is longer, with three winches to hold.',
        notes: [`Arrows are light hits: ${WALL_ARROW.damage} damage to a hero, ${WALL_ARROW.creatureDamage} to anything else. One is enough for a rat.`, `A plate gives you ${WALL_ARROW.warnSec} seconds to step out of its row.`, 'The iron ring uses the chain from mission 1, so it needs no tutorial.'],
        cols: WALK.view,
        rows: WALK.rows,
        seconds: 46,
        create: (players) => new LongWalkDemo(players),
    },
    {
        id: 'bell',
        title: 'Mission 3: the bell',
        caption: `A sketch on a small block. The Jailor rings it from his yard, where you can see him. Every lamp goes out but two, and only the lit cells are safe. In the mission the dark comes ${LIGHTS_OUT.warnSec} seconds after the bell, ${LIGHTS_OUT.lastWarnSec} once the winch is turned.`,
        notes: [`${LIGHTS_OUT.damage} damage, as much as his own big attacks, with far more warning. Only heroes are hurt by it.`, 'The nearest lit cell may have somebody in it.', 'A chain never keeps you from safety: one lit cell is always in reach.'],
        ...BLOCK,
        seconds: 37,
        create: (players) => new BellDemo(players),
    },
];
