/** Playable sketches of the king's fight: how the light goes out, and the attacks he uses in every room. */
import { TerrainType } from '../../../../../games/minion_battles/terrain/TerrainType';
import { CONCEPT_SPRITES } from '../conceptSprites';
import { TILE, type DemoDef, type DemoFoe, type DemoHero, type DemoInput } from '../demo/demoWorld';
import type { Light, Painter } from '../demo/painter';
import { own, paint, room } from '../demo/rooms';
import { clamp, type TileCell, type Vec } from '../demo/shapes';
import type { Script } from './jailorArena';
import { GOLD, VIOLET, paintAltarLight, paintChandelier, paintDarkEdge } from './kingArt';
import { ALTAR, CHANDELIER, KING_ROOMS, TURN_ROW, crystalsIn, kingCrystals, kingPatch, kingTerrain, type KingRoomId } from './kingMaps';
import { KingWorld, centreOf, type KingWorldOptions, type VolleyPattern } from './kingWorld';

/** A corner of the castle for a demo: its floor, and the crystals that hang in it. `awake`: the altar has lit the chapel. */
export function patch(col: number, row: number, w: number, h: number, awake = false): Pick<KingWorldOptions, 'terrain' | 'crystals'> {
    return {
        terrain: kingPatch(col, row, w, h),
        crystals: kingCrystals()
            .filter((c) => c.col >= col && c.col < col + w && c.row >= row && c.row < row + h)
            .map((c) => ({ ...centreOf(c.col - col, c.row - row), dead: c.start === 'dark' || (c.start === 'wakes' && !awake) })),
    };
}

/** What is said before the first light goes. Stand-ins, to be rewritten. The Story tab shows the same lines. */
export const OPENING_LINES: readonly { who: 'king' | 'shadow'; text: string }[] = [
    { who: 'king', text: 'You kept to the light all the way here. So did I, for eleven years.' },
    { who: 'king', text: 'I locked up my cooks, my guards and my wizard. The traitor is still behind me.' },
    { who: 'shadow', text: 'He is tired. I will do the talking now.' },
];

// --- The throne room ------------------------------------------------------------------------------------

function paintThrone(p: Painter, x: number, y: number): void {
    p.rect(x - 40, y - 46, 80, 78, '#33204a', '#120a1d', 9, 4);
    p.rect(x - 27, y - 32, 54, 50, '#6b2740', '#d1a14c', 6, 3);
    for (const dx of [-34, 34]) p.disc({ x: x + dx, y: y - 44 }, 7, '#d1a14c', '#3a2a08', 2);
}

/** He sits, he talks, his shadow gets up before he does. */
class OpeningDemo extends KingWorld {
    private talking = true;

    constructor(players = 1) {
        super({ ...patch(0, 0, 22, 22), players, heroes: [centreOf(9.6, 19), centreOf(11.6, 19.4)], king: { x: 11 * TILE, y: 4.7 * TILE } });
        for (const h of this.heroes) h.goal = { x: h.x, y: h.y };
    }

    protected override errand(hero: DemoHero): { at: Vec; within: number } | null {
        return this.talking ? { at: centreOf(hero.brave ? 9.4 : 11.8, 10.5), within: 8 } : super.errand(hero);
    }

    protected override target(hero: DemoHero): DemoFoe | undefined {
        return this.talking ? undefined : super.target(hero);
    }

    protected override *script(): Script {
        const { king } = this;
        const shadow = { x: king.x, y: king.y - 60 };
        this.status = 'Every crystal is lit';
        yield 2.6;
        for (const { who, text } of OPENING_LINES) {
            const his = who === 'king';
            // Long enough to read twice.
            const seconds = 1.5 + text.length * 0.036;
            this.speak(his ? king : shadow, text, seconds, his ? undefined : VIOLET);
            if (!his) this.ring(king, 120, VIOLET, 1);
            yield seconds + 0.3;
        }
        this.talking = false;
        this.status = 'His shadow reaches for the northmost crystal, and drinks it';
        this.feed(this.nextCrystal(), 2.6);
        yield* this.stalk(0.7);
        yield* this.sweep();
        yield* this.stalk(1.2);
        this.status = 'Then he shows what this room is about, before any more lights go';
        this.surge(this.nearestHero(king));
        yield* this.stalk(2.6);
        yield* this.sweep();
        yield* this.stalk(1);
        this.status = 'Decree: the dark rolls out, and takes the lights with it';
        yield* this.decree(6.2, 'Back.');
        yield* this.stalk(1);
        yield* this.sweep();
        yield* this.stalk(20);
    }

    protected override crystalDied(): void {
        this.volley('rows');
    }

    protected override paintFloor(p: Painter): void {
        paintThrone(p, 11 * TILE, 3.5 * TILE);
    }
}

// --- The whole way, sped up ----------------------------------------------------------------------------------

/** One room of the sped up run: he arrives, holds still for a while, and then its lights go. */
interface Stop {
    room: Exclude<KingRoomId, 'yard'>;
    from: number;
    dying: number;
    to: number;
}

const PAUSE = 2.4;
const EACH = 0.85;
const ROLL = 5.5;

/** When every light goes, in seconds, and how long he stays in each room. */
function schedule(): { stops: Stop[]; dies: Map<number, number>; rolls: number; wakes: number; end: number } {
    const all = kingCrystals();
    const dies = new Map<number, number>();
    const stops: Stop[] = [];
    let t = 2;
    let rolls = 0;
    for (const id of ['throne', 'board', 'hall', 'chapel'] as const) {
        const dying = t + PAUSE;
        let last = dying;
        crystalsIn(id).forEach((c, i) => {
            // A Decree takes them three at a time, his reach one by one.
            last = dying + (id === 'throne' ? Math.floor(i / 3) * 1.4 : i * EACH);
            dies.set(all.indexOf(c), last);
        });
        stops.push({ room: id, from: t, dying, to: last + 1 });
        t = last + 1;
        if (id !== 'hall') continue;
        rolls = t;
        t += ROLL;
    }
    return { stops, dies, rolls, wakes: rolls + ROLL, end: t };
}

/** Every crystal on the way, in order, on the castle's own floor. Tokens are drawn large so they can be seen. */
class CascadeDemo extends KingWorld {
    static readonly PLAN = schedule();
    private readonly lamp: Light = { ...centreOf(CHANDELIER.col, CHANDELIER.row), r: 330, strength: 1, glow: 'rgba(255,200,110,0.2)' };
    private readonly altar: Light = { ...centreOf(ALTAR.col, ALTAR.row), r: 470, strength: 0 };
    /** How far the dark has come: down the map, and then across. */
    private readonly dark = { down: 0, over: 0 };
    /** Its map is too big for the usual line in the corner. */
    private now = '';

    constructor(players = 1) {
        super({ terrain: kingTerrain(), crystals: kingCrystals().map((c) => ({ ...centreOf(c.col, c.row), dead: c.start !== 'lit' })), players, heroes: [centreOf(10.5, 12)], king: centreOf(10.5, 4) });
        this.crystalSize = 3.4;
        this.night = 0.9;
        this.king.r = 62;
        this.king.name = undefined;
        this.king.showBar = false;
        for (const h of this.heroes) Object.assign(h, { r: 44, held: true, ghost: true });
        this.lamps.push(this.lamp, this.altar);
        this.counts = false;
    }

    override update(dt: number, _input: DemoInput): void {
        const { time, crystals, king, dark, lamp, altar } = this;
        const { stops, dies, rolls, wakes } = CascadeDemo.PLAN;
        const all = kingCrystals();
        const had = this.feeding?.crystal;
        this.feeding = null;
        for (const [i, c] of crystals.entries()) {
            const at = dies.get(i);
            if (at === undefined) continue;
            const waking = all[i].start === 'wakes' ? clamp((time - wakes) / 0.8, 0, 1) : 1;
            c.k = Math.max(1 - waking, clamp((time - at) / 0.6, 0, 1));
            if (all[i].room !== 'throne' && time > at - 0.5 && time < at + 0.6) this.feeding = { crystal: c, seconds: 1.1, age: time - at + 0.5 };
        }
        // Typed as a read of the field: the loop above has just set it again.
        const now = this.feeding as KingWorld['feeding'];
        if (had && had !== now?.crystal) this.letGo(had);
        const stop = stops.filter((s) => time >= s.from).pop() ?? stops[0];
        const lit = (id: KingRoomId) => crystals.filter((c, i) => all[i].room === id && dies.has(i) && c.k < 1);
        const across = stop.room === 'hall' || stop.room === 'chapel';
        // The dark: up to the next light of this room, and never past the lamp.
        const left = lit(stop.room).map((c) => (across ? c.x : c.y) / TILE);
        const ends = { throne: 21, board: TURN_ROW, hall: 6.5, chapel: ALTAR.col - 6.5 }[stop.room];
        const want = time < stop.dying ? 0 : left.length ? Math.min(...left) - 2 : ends;
        const rolled = clamp((time - rolls - 0.6) / (ROLL - 0.6), 0, 1);
        if (!across) dark.down += clamp(want - dark.down, 0, dt * 7);
        else {
            dark.down = TURN_ROW;
            const chased = rolled > 0 ? CHANDELIER.col + (ALTAR.col - CHANDELIER.col) * rolled - 13 : 0;
            dark.over += clamp(Math.max(want === ends || stop.room === 'hall' ? Math.min(want, ends) : want, Math.min(chased, 27)) - dark.over, 0, dt * 11);
        }
        // Down through the board's gate he goes into the dark, and comes out of it at the hall's west wall.
        const lead = across ? { x: Math.max(1.8, dark.over + 2.6), y: 54.5 } : { x: 11, y: Math.max(4.6, dark.down + 2.6) };
        Object.assign(king, { x: lead.x * TILE, y: Math.min(lead.y, across ? 99 : TURN_ROW - 1.4) * TILE });
        // The chandelier swings while there are crystals, then rolls to the altar and hands its light over.
        const swing = across && time < rolls ? Math.min(1, time - stop.from) : 0;
        lamp.x = (CHANDELIER.col + 0.5 + Math.sin(time * 2.2) * 2 * swing + (ALTAR.col - 1.6 - CHANDELIER.col) * rolled) * TILE;
        lamp.y = (CHANDELIER.row + 0.5 - Math.sin(time * 1.1) * 4.5 * swing) * TILE;
        const given = clamp((time - wakes) / 0.8, 0, 1);
        lamp.strength = 1 - given;
        Object.assign(altar, { strength: given, glow: given > 0 ? `rgba(255,214,140,${0.22 * given})` : undefined });
        this.heroes.forEach((h, i) => {
            const side = i ? 1.1 : -1.1;
            const to = !across
                ? { x: 11 + side * 0.75, y: Math.min(TURN_ROW + 2, king.y / TILE + 6.6) }
                : stop.room === 'chapel' || rolled > 0.02
                  ? { x: Math.min(ALTAR.col - 2.4, Math.max(lamp.x / TILE - 2.4, king.x / TILE + 5)), y: 54.5 + side }
                  : { x: lamp.x / TILE + side * 1.3, y: lamp.y / TILE + 1.4 };
            const go = Math.min(1, (dt * 13) / Math.max(0.01, Math.hypot(to.x * TILE - h.x, to.y * TILE - h.y) / TILE));
            Object.assign(h, { x: h.x + (to.x * TILE - h.x) * go, y: h.y + (to.y * TILE - h.y) * go });
        });
        const name = KING_ROOMS.find((r) => r.id === stop.room)!.name;
        const gone = [...dies.keys()].filter((i) => all[i].room === stop.room && crystals[i].k >= 1).length;
        const total = crystalsIn(stop.room).length;
        this.now =
            time < 2
                ? 'Every crystal lit, as far as the great hall'
                : time < stop.dying
                  ? `${name}: he holds still, and shows this room’s attack`
                  : gone < total
                    ? `${name}: ${gone} of ${total} crystals out`
                    : stop.room === 'hall'
                      ? 'All out: the chandelier rolls for the altar'
                      : stop.room === 'board'
                        ? 'All out: the gate goes up'
                        : stop.room === 'chapel'
                          ? 'Only the altar is left, and it stays lit'
                          : `${name}: all out`;
    }

    override paintUnder(p: Painter): void {
        super.paintUnder(p);
        const { ctx } = p;
        const { down, over } = this.dark;
        for (const [axis, at, x, y, w, h] of [['y', down, 0, 0, 22, TURN_ROW], ['x', over, 0, TURN_ROW, 66, 22]] as const) {
            if (at <= 0) continue;
            ctx.save();
            ctx.beginPath();
            ctx.rect(x * TILE, y * TILE, w * TILE, h * TILE);
            ctx.clip();
            paintDarkEdge(p, axis, at * TILE, { w: this.width, h: this.height }, this.time, 0.8);
            ctx.restore();
        }
        const { stops } = CascadeDemo.PLAN;
        const open = clamp((this.time - stops[1].to + 0.6) / 0.6, 0, 1);
        if (open < 1) p.bars(10 * TILE, 37 * TILE, 2 * TILE, TILE * (1 - open));
    }

    override paintOver(p: Painter): void {
        const { lamp, altar, time } = this;
        if ((lamp.strength ?? 0) > 0) paintChandelier(p, lamp, { fallen: time > CascadeDemo.PLAN.rolls ? 1 : 0, turn: lamp.x / 60, size: 2.4 });
        if ((altar.strength ?? 0) > 0) paintAltarLight(p, altar, time, 2);
        p.line({ x: 0, y: TURN_ROW * TILE }, { x: 22 * TILE, y: TURN_ROW * TILE }, GOLD, 9, [26, 20]);
        const label = (text: string, col: number, row: number, size = 62, color = '#e5e7eb') => p.text(col * TILE, row * TILE, text, { size, color, align: 'left' });
        label(this.now, 23, 4, 68, '#d9ccff');
        label('Throne room', 23, 11);
        label('Checkered hall', 23, 33);
        label('Great hall', 0.8, 42.4, 54);
        label('Chapel', 44, 42.4);
        label('here the way turns, and part two starts', 13, 42.4, 44, GOLD);
    }
}

// --- What comes with a dying light -------------------------------------------------------------------------------

const VOLLEYS: readonly { id: VolleyPattern; says: string }[] = [
    { id: 'rows', says: 'Two rows, straight ahead. Stand in a gap, then step across' },
    { id: 'slant', says: 'Slanting. The next slanting one comes from the other side' },
    { id: 'cross', says: 'From both ends towards the middle. Stay near a wall' },
    { id: 'shatter', says: 'Out of the crystal itself, all round it' },
    { id: 'run', says: 'One after another along the edge. Walk against it' },
    { id: 'fans', says: 'Fans from two places, one after the other' },
];

class EdgeDemo extends KingWorld {
    private deaths = 0;

    constructor(players = 1) {
        super({ ...patch(0, 5, 22, 17), players, heroes: [centreOf(9, 8), centreOf(13, 9)], king: centreOf(10.5, 3) });
    }

    protected override *script(): Script {
        this.status = 'A crystal dies, and the dark behind him moves up';
        for (let n = 0; n < VOLLEYS.length; n++) {
            this.feed(this.nextCrystal(), 2.5);
            yield* this.stalk(0.8);
            yield* this.sweep();
            yield* this.stalk(2.9);
        }
        yield* this.stalk(20);
    }

    protected override crystalDied(crystal: Vec): void {
        const { id, says } = VOLLEYS[this.deaths++ % VOLLEYS.length];
        this.status = `${this.deaths}. ${says}`;
        this.volley(id, { crystal });
        if (this.deaths % 2 === 0) this.after(1.2, () => this.spawnShades(this.edgeSpots(1 + this.heroes.length)));
    }
}

// --- His reach ------------------------------------------------------------------------------------------------------

/** Nobody fights here: what his ribbons do to a crystal, to someone in the open, and to someone with nowhere to go. */
class RibbonsDemo extends KingWorld {
    private static readonly OPEN = centreOf(12, 10);
    private static readonly BOXED = centreOf(12, 6);

    constructor() {
        const [first, last] = [11, 3] as const;
        super({
            terrain: paint(room(19, 14), [first, 5, last, 1, TerrainType.Brick], [first, 7, last, 1, TerrainType.Brick]),
            crystals: [centreOf(14, 0)],
            players: 0,
            heroes: [],
            king: centreOf(3, 6),
        });
        this.counts = false;
        this.lamps.push({ ...centreOf(9, 9), r: 520, strength: 0.95 });
        Object.assign(this.king, { showBar: false, name: undefined });
        for (const at of [RibbonsDemo.OPEN, RibbonsDemo.BOXED]) this.straw.push(this.addFoe(at, CONCEPT_SPRITES.straw, { r: 19, maxHp: 999, ring: '#d8b46a', showBar: false }));
    }

    protected override *script(): Script {
        yield 0.8;
        this.status = 'They hold on to the crystal until it breaks. Then they let go of him and flow into it';
        this.feed(this.crystals[0], 2.6);
        yield 4.4;
        this.status = 'As an attack: to the end of the lane, and then all of it flows after';
        this.surge(RibbonsDemo.OPEN);
        yield 1.8;
        this.status = 'One hit of 6, thrown out to the side, and safe for 0.2 seconds';
        yield 2.4;
        this.status = 'Between two pillars there is no way out: 6, and then 3 every 0.2 seconds';
        this.surge(RibbonsDemo.BOXED);
        yield 4;
    }
}

class WaveDemo extends KingWorld {
    constructor(players = 1) {
        const at = [[4, 0], [10, 0], [16, 0], [0, 7], [20, 7], [4, 14], [16, 14]] as const;
        super({ terrain: own(room(21, 15)), crystals: at.map(([c, r]) => centreOf(c, r)), players, heroes: [centreOf(8, 9), centreOf(13, 9)], king: centreOf(10, 3) });
    }

    /** One lane straight at somebody, turned by `turn`. */
    private lane(turn = 0, windup = 1.3): void {
        const { king } = this;
        const near = this.nearestHero(king);
        const angle = Math.atan2(near.y - king.y, near.x - king.x) + turn;
        this.surge({ x: king.x + Math.cos(angle) * 100, y: king.y + Math.sin(angle) * 100 }, { windup });
    }

    protected override *script(): Script {
        for (;;) {
            this.status = 'One lane, straight at you. It hits until the last ribbon has passed';
            for (let i = 0; i < 2; i++) {
                this.lane();
                yield* this.stalk(2.5);
            }
            this.status = 'Three at once: stand between two of them';
            for (const turn of [-0.62, 0, 0.62]) this.lane(turn, 1.7);
            yield* this.stalk(3.1);
            this.status = 'One after the other, so the first way out is not the last';
            for (const [turn, late] of [[-0.35, 1.3], [0.35, 2.1], [0, 2.9]] as const) this.lane(turn, late);
            yield* this.stalk(4.2);
            this.status = 'With shots from the dark in between, which a shield can take';
            this.front.to = this.front.at = 1.1 * TILE;
            this.volley('slant');
            yield* this.stalk(0.7);
            this.lane();
            yield* this.stalk(3);
        }
    }
}

// --- Devoured light ----------------------------------------------------------------------------------------------

export type DevourPattern = 'rays' | 'crown' | 'crescent' | 'maw' | 'squares' | 'spiral';

/**
 * His patterns, drawn on tiles: how far ahead of him, and how far to the side. A pattern faces its target in quarter
 * turns and sits square on the grid, so it always looks as it was drawn.
 */
const STENCILS: Record<DevourPattern, (ahead: number, side: number, turn: number) => boolean> = {
    // Five beams with him as the sun: two along the wall, two slanting, one straight on.
    rays: (a, s) => a >= 0 && Math.hypot(a, s) > 1.3 && a < 10 && (Math.abs(s) <= (a > 5 ? 1 : 0.5) || Math.abs(Math.abs(s) - a * 0.95) <= (a > 3 ? 1 : 0.6) || (a <= 1 && Math.abs(s) > 1)),
    // A band across his path, with three points on it and a ball on each.
    crown: (a, s) => {
        const w = Math.abs(s);
        return w <= 5 && a >= 3 && (a < 4.5 || (a < 9 && [0, 5].some((c) => Math.abs(w - c) <= Math.max(0.4, 1.9 - (a - 4.5) * 0.55))));
    },
    // Round the target, and open on the side away from him.
    crescent: (a, s) => {
        const d = Math.hypot(a, s);
        return d > 1.6 && d < 3.9 && !(a > 0 && Math.abs(s) < 1.6);
    },
    // Teeth from both sides, one after the other, and a crooked way down the middle.
    maw: (a, s) => a >= 1 && a < 10 && Math.abs(s) < 6.5 && (s > 0 ? 6.5 - s : 6.5 + s) < [6, 5, 3.4][(Math.floor(a) + (s > 0 ? 0 : 1)) % 3],
    squares: (a, s, turn) => (Math.floor(a / 2) + Math.floor(s / 2) + turn) % 2 === 0,
    // One arm, one and a half times round him.
    spiral: (a, s) => {
        const d = Math.hypot(a, s);
        const lap = (Math.atan2(s, a) + Math.PI) / (Math.PI * 2);
        return [0, 1].some((n) => Math.abs(d - 1.9 - (lap + n) * 3.3) < 0.85);
    },
};

/** The tiles of one of his patterns, facing from him to `mark`. */
export function devourCells(tilesFrom: (from: Vec, angle: number, test: (ahead: number, side: number) => boolean) => TileCell[], king: Vec, mark: Vec, pattern: DevourPattern, turn = 0): TileCell[] {
    const middle = (v: Vec): Vec => ({ x: (Math.floor(v.x / TILE) + 0.5) * TILE, y: (Math.floor(v.y / TILE) + 0.5) * TILE });
    const angle = Math.round(Math.atan2(mark.y - king.y, mark.x - king.x) / (Math.PI / 2)) * (Math.PI / 2);
    const from = pattern === 'squares' ? { x: 0, y: 0 } : middle(pattern === 'crescent' ? mark : king);
    const test = STENCILS[pattern];
    // Quarter turns leave crumbs like 1e-16 behind, which would tip a tile over an edge.
    const tidy = (v: number) => Math.round(v * 1000) / 1000;
    return tilesFrom(from, pattern === 'squares' ? 0 : angle, (a, s) => test(tidy(a), tidy(s), turn));
}

const PATTERN_NAMES: Record<DevourPattern, string> = {
    rays: 'Rays: he is the sun, and the beams are dark. Stand between two',
    crown: 'Crown: three points across the way ahead. Stand between them, or behind',
    crescent: 'Crescent: round you, and open on the far side. Run away from him',
    maw: 'Maw: teeth from both sides. The way out is crooked',
    squares: 'Squares: one colour now, and the other one next time',
    spiral: 'Spiral: walk along the arm, not across it',
};

/** Daylight in one half of a room: the thin dark goes there, and stays everywhere else. */
const DAYLIT = { ...centreOf(3.5, 7), r: 6.2 * TILE };

class DevourDemo extends KingWorld {
    private static readonly HOME = centreOf(10, 3);

    constructor(players = 1) {
        const at = [[4, 0], [10, 0], [16, 0], [20, 7], [10, 14], [16, 14]] as const;
        super({ terrain: own(room(21, 15)), crystals: at.map(([c, r]) => centreOf(c, r)), players, heroes: [centreOf(8, 8), centreOf(12, 9)], king: DevourDemo.HOME });
        this.daylight.push(DAYLIT);
        this.lamps.push({ x: DAYLIT.x, y: DAYLIT.y, r: DAYLIT.r * 1.3, strength: 0.98, glow: 'rgba(255,250,225,0.10)' });
    }

    /** Everyone goes back to the middle between patterns, so each one can be seen whole. */
    protected override errand(hero: DemoHero): { at: Vec; within: number } | null {
        return { at: centreOf(hero.brave ? 9 : 12, hero.brave ? 7.4 : 8.4), within: 20 };
    }

    private cells(pattern: DevourPattern, turn = 0): TileCell[] {
        return devourCells((...q) => this.tilesFrom(...q), this.king, pattern === 'crescent' ? this.hero : { x: this.king.x, y: this.height }, pattern, turn);
    }

    protected override *script(): Script {
        const order: DevourPattern[] = ['rays', 'crown', 'crescent', 'maw', 'squares', 'spiral'];
        for (let n = 0; ; n++) {
            const pattern = order[n % order.length];
            this.status = PATTERN_NAMES[pattern];
            this.devour(this.cells(pattern, Math.floor(n / order.length)), 2);
            yield 3.6;
            if (n < 2) this.status = n ? 'Left, in daylight, the thin dark is gone after a round. Right, it stays' : 'Pitch black for five seconds, then a thin dark stays behind';
            yield 3.5;
        }
    }
}

class LobDemo extends KingWorld {
    constructor(players = 1) {
        const at = [[10, 0], [16, 0], [20, 7], [4, 13], [16, 13]] as const;
        super({ terrain: own(room(21, 14)), crystals: at.map(([c, r]) => centreOf(c, r)), players, heroes: [centreOf(7, 9), centreOf(14, 9)], king: centreOf(10, 3) });
        this.lead = 190;
        this.daylight.push(DAYLIT);
        this.lamps.push({ x: DAYLIT.x, y: DAYLIT.y, r: DAYLIT.r * 1.3, strength: 0.98, glow: 'rgba(255,250,225,0.10)' });
    }

    protected override *script(): Script {
        for (let n = 0; ; n++) {
            const late = n % 4 >= 2;
            this.status = late ? 'Later: each one bursts into shots as it lands' : 'A hard landing, five seconds of pitch black, then a thin dark that stays';
            const count = this.heroes.length + 1;
            for (let i = 0; i < count; i++) {
                const mark = this.heroes[i % this.heroes.length];
                const lead = i < this.heroes.length ? 0 : 1;
                this.lob({ x: clamp(mark.x + mark.vx * 0.8 * lead, 80, this.width - 80), y: clamp(mark.y + mark.vy * 0.8 * lead, 80, this.height - 80) }, { burst: late ? 8 : 0 });
                yield* this.stalk(0.75);
            }
            yield* this.stalk(3.2);
        }
    }
}

// --- Torn shadows ----------------------------------------------------------------------------------------------------

class TornDemo extends KingWorld {
    constructor(players = 1) {
        super({ ...patch(0, 5, 22, 17), players, heroes: [centreOf(8, 6), centreOf(13, 6.5)], king: centreOf(10.5, 2.6) });
    }

    protected override *script(): Script {
        for (let n = 0; ; n++) {
            yield* this.stalk(0.7);
            this.status = 'He cuts your shadow loose. You cannot stop it, only choose where you stand';
            yield* this.sever();
            this.status = 'It flies off, then drifts towards the chapel. The ghosts want it';
            yield 0.7;
            for (let i = 0; i < 4; i++) {
                if (i === 2) this.lob(this.heroes[(n + i) % this.heroes.length], { r: 50 });
                yield* this.stalk(1.2);
            }
            this.status = 'Guarded for five seconds: now stand with it for two. The ghosts do not stop';
            yield* this.until(() => this.torn.length === 0, 9);
            this.status = 'Back in one piece';
            yield* this.sweep();
            yield* this.stalk(1);
        }
    }
}

export const KING_DEMOS: readonly DemoDef[] = [
    {
        id: 'opening',
        title: '1. The throne room',
        caption: 'The party walks into a room with every crystal lit. The king talks, then his shadow does. It drinks one crystal to show what is coming. Then he fights for a while, and the first Decree takes the next ones.',
        notes: [
            'The words are stand-ins. They show on the map, over whoever says them, and nobody has to stop walking.',
            'His shadow always lies towards the dark. When it stretches out for a crystal, everyone can see which one is next.',
        ],
        cols: 22,
        rows: 22,
        seconds: 38,
        create: (players) => new OpeningDemo(players),
    },
    {
        id: 'cascade',
        title: '2. The way the light goes out',
        caption: 'The whole route, many times too fast, on the castle’s own floor. Down the map until the great hall’s door, then across it. He holds still in every room before its lights start to go.',
        howTo: 'Nothing to play here: watch the light go.',
        notes: [
            `Lit when you walk in: ${crystalsIn('throne').length} in the throne room, ${crystalsIn('board').length} round the board, ${crystalsIn('hall').length} in the great hall. Two crystals moved from the great hall’s bottom left corner to the board.`,
            `The churchyard and the chapel are dark. The chandelier lights the altar when it gets there, and the altar lights the ${crystalsIn('chapel').length} crystals inside the chapel walls.`,
            'The pauses even the rooms out: with few crystals he stays longer before he starts.',
        ],
        cols: 66,
        rows: 66,
        seconds: Math.ceil(CascadeDemo.PLAN.end + 3),
        create: (players) => new CascadeDemo(players),
    },
    {
        id: 'edge',
        title: '3. When a light dies',
        caption: 'The dark moves up to the light of the next crystal, and he walks just in front of it. Each time one dies, the edge fires, in one of six ways.',
        notes: [
            'The six ways: straight rows, slanting, crossing, out of the crystal itself, one after another, and fans. All light damage, all shown by their lines first.',
            'He never stands more than about four tiles from the dark, and always on the lit side. Nothing you do can hurt him, so there is no need to go near him.',
            'Every second light also lets a few ghosts out. In each room it is that room’s own creatures.',
        ],
        cols: 22,
        rows: 17,
        seconds: 35,
        create: (players) => new EdgeDemo(players),
    },
    {
        id: 'reach',
        title: '4. His reach: ribbons',
        caption: 'The same black silk for everything his shadow does. It runs out from him, and when it is done it lets go of him and flows on to the far end.',
        howTo: 'Nothing to play here: two straw dummies stand in for you.',
        notes: [
            'Reaching for a crystal, the ribbons hold on until it breaks.',
            'As an attack they stay dangerous all the way: from the moment they leave him until the last of them has flowed past.',
            'Whoever they hit is thrown out to the side, and nothing of his ribbons can hit them again for 0.2 seconds. Each unit has its own timer.',
            'The first hit is 6, and every one after that 3. It only goes on hitting where a wall or a pillar on both sides keeps you in: four hits, 15 in all.',
        ],
        cols: 19,
        rows: 14,
        seconds: 15,
        create: () => new RibbonsDemo(),
    },
    {
        id: 'wave',
        title: '5. Shadow wave',
        caption: 'His long range attack. A red lane first, as with the Jailor. Then his ribbons run out along it, and flow after to the far end. The lane near him is free first.',
        notes: [
            'It lasts about a second. A roll through it is safe, and so is waiting for the end to pass.',
            'A shield takes the hit but not the push, so one block is enough.',
            'All lanes share the 0.2 seconds, so three at once never hit you three times in one go.',
            'A pillar in the lane stops it. Alone, three at once, and one after the other: the later rooms use the harder ones.',
        ],
        cols: 21,
        rows: 15,
        seconds: 32,
        create: (players) => new WaveDemo(players),
    },
    {
        id: 'devour',
        title: '6. Devoured light, in shapes',
        caption: 'He marks a pattern and it hits as it lands. The floor is pitch black for five seconds, with the darkness ring you already know. After that a thin dark stays, like one use of Gather Light.',
        notes: [
            'Six patterns: rays, crown, crescent, maw, squares and spiral. Each asks for a different step.',
            'The ring takes 2.5 seconds to fill, as everywhere in the game. So there is time to walk out, but not to stay.',
            'On the left there is daylight, and the thin dark is gone after a round. That part is already in the game, for every mission. Fire light does not do it, and the castle’s wall crystals are fire light.',
        ],
        cols: 21,
        rows: 15,
        seconds: 43,
        create: (players) => new DevourDemo(players),
    },
    {
        id: 'lob',
        title: '7. Falling dark',
        caption: 'Lumps of darkness thrown high. They land hard and leave the same floor behind: five seconds of pitch black, then the thin dark. In the second half of the demo they burst into eight shots as well.',
        notes: ['One for each hero, and one more where somebody is running to.', 'The burst is light damage. It punishes only just stepping out.'],
        cols: 21,
        rows: 14,
        seconds: 20,
        create: (players) => new LobDemo(players),
    },
    {
        id: 'torn',
        title: '8. Your shadow, torn loose',
        caption: 'He cuts your shadow off. It flies about five tiles, then drifts towards the chapel. Keep the ghosts off for five seconds, then stand beside it for two. The ghosts keep coming until it is yours again.',
        notes: [
            'One hit kills a ghost. Three bites, and the shadow is gone. The dots under it count them.',
            'The clock over it empties while you guard, then fills while you stand there.',
            'It always flies the way the fight is going, so fetching it moves everyone along and away from him.',
            'It never flies over a wall, so there is always a way to it.',
        ],
        cols: 22,
        rows: 17,
        seconds: 34,
        create: (players) => new TornDemo(players),
    },
];
