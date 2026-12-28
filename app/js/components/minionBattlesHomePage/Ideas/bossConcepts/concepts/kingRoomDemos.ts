/** Playable sketches of the king's fight, room by room: the one attack that belongs to each, and the last stand. */
import { CHESS_BISHOP_HP, CHESS_KNIGHT_HP, CHESS_PAWN_HP, CHESS_ROOK_HP } from '../../../../../games/minion_battles/constants/enemyConstants';
import { UNIT_SPRITE_URLS } from '../../../../../games/minion_battles/game/units/unit_defs/unitSprites';
import { HERO_RADIUS, TILE, type DemoDef, type DemoFoe, type DemoHero, type DemoInput, type Strike } from '../demo/demoWorld';
import type { Painter } from '../demo/painter';
import { angleDelta, clamp, dist, nearestOnSegment, tileShape, type TileCell, type Vec } from '../demo/shapes';
import type { Script } from './jailorArena';
import { GOLD, VIOLET, paintAltarLight, paintChandelier } from './kingArt';
import { devourCells, patch } from './kingDemos';
import { ALTAR, BOARD, PORTCULLIS } from './kingMaps';
import { BIG_DAMAGE, KingWorld, LATE_GUARD_SECONDS, centreOf } from './kingWorld';

const THRONE = [0, 5, 22, 17] as const;
const CHAPEL = [41, 46, 22, 17] as const;
const ALTAR_AT = centreOf(ALTAR.col - CHAPEL[0], ALTAR.row - CHAPEL[1]);

// --- Throne room: Decree ------------------------------------------------------------------------------------------

class DecreeDemo extends KingWorld {
    constructor(players = 1) {
        super({ ...patch(...THRONE), players, heroes: [centreOf(8.6, 5.6), centreOf(12.4, 6.4)], king: centreOf(10.5, 3) });
    }

    /** Far enough to take the next pair of crystals, and never a small step. */
    private get tilesNext(): number {
        const rows = this.crystals.filter((c) => c.k < 1).map((c) => c.y).sort((a, b) => a - b);
        return Math.max(3.6, ((rows[1] ?? 0) - 0.6 * TILE - this.front.at) / TILE);
    }

    protected override *script(): Script {
        const words = ['Back.', 'Out of my light.', 'Kneel further away.'];
        for (const [n, word] of words.entries()) {
            this.status = n ? 'Back into the fight, a little further on' : 'He fights as usual, just ahead of the dark';
            yield* this.stalk(0.8);
            if (n % 2) this.surge(this.nearestHero(this.king));
            else yield* this.sweep();
            yield* this.stalk(n ? 2.6 : 0.6);
            this.status = 'Decree: the gold line is where the dark will stop. Find a clear way back';
            yield* this.decree(this.tilesNext, word);
            this.status = 'It puts out the lights it passes, and carries you in front of it';
            yield* this.stalk(1.4);
        }
        this.status = 'Three of these, and the throne room is gone';
        for (;;) {
            yield* this.sweep();
            yield* this.stalk(1.6);
        }
    }
}

// --- The board ----------------------------------------------------------------------------------------------------

type PieceKind = 'pawn' | 'knight' | 'rook' | 'bishop';

interface Piece {
    foe: DemoFoe;
    kind: PieceKind;
    /** Square on the board. */
    file: number;
    rank: number;
    move: { file: number; rank: number; strike: Strike } | null;
    slide: { from: Vec; age: number } | null;
}

/** Half of what they have in the Great Hall mission. */
const PIECE_HP: Record<PieceKind, number> = { pawn: CHESS_PAWN_HP / 2, knight: CHESS_KNIGHT_HP / 2, bishop: CHESS_BISHOP_HP / 2, rook: CHESS_ROOK_HP / 2 };

const LINES: Record<'rook' | 'bishop', readonly (readonly [number, number])[]> = { rook: [[1, 0], [-1, 0], [0, 1], [0, -1]], bishop: [[1, 1], [1, -1], [-1, 1], [-1, -1]] };
const LEAPS: readonly (readonly [number, number])[] = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];

const CALLS: readonly PieceKind[] = ['knight', 'pawn', 'rook', 'pawn', 'bishop', 'pawn'];

class BoardDemo extends KingWorld {
    /** The board's top-left square in this patch. */
    private static readonly AT = { col: BOARD.col - 4, row: BOARD.row - 27 };
    private static readonly GATE = { col: PORTCULLIS.col - 4, row: PORTCULLIS.row - 27 };
    private readonly pieces: Piece[] = [];
    private beat = 0;
    private turn = 0;
    private called = 0;
    /** The gate at the back: 0 shut, 1 up. */
    private open = 0;
    private done = false;

    constructor(players = 1) {
        super({ ...patch(4, 27, 14, 13), players, heroes: [centreOf(5, 8), centreOf(8, 8)], king: centreOf(6.5, 2.6), front: 1.4 * TILE });
        this.lead = 70;
    }

    private square(file: number, rank: number): Vec {
        return centreOf(BoardDemo.AT.col + file, BoardDemo.AT.row + rank);
    }

    private squareOf(at: Vec): { file: number; rank: number } {
        return { file: Math.floor(at.x / TILE) - BoardDemo.AT.col, rank: Math.floor(at.y / TILE) - BoardDemo.AT.row };
    }

    private free(file: number, rank: number, self?: Piece): boolean {
        return file >= 0 && rank >= 0 && file < 8 && rank < 8 && dist(this.square(file, rank), this.king) > 44 && !this.pieces.some((q) => q !== self && ((q.file === file && q.rank === rank) || (q.move?.file === file && q.move.rank === rank)));
    }

    private summon(kind: PieceKind, file: number): void {
        // Out of the dark: the first row it has not taken yet.
        const rank = Math.max(0, Math.ceil(this.front.at / TILE) - BoardDemo.AT.row);
        if (!this.free(file, rank)) return;
        const foe = this.addFoe(this.square(file, rank), UNIT_SPRITE_URLS[`chess_${kind}`], { r: 17, maxHp: PIECE_HP[kind], ring: VIOLET, ghost: false });
        this.burst(foe, VIOLET, 40, 10);
        this.pieces.push({ foe, kind, file, rank, move: null, slide: null });
    }

    protected override *script(): Script {
        this.status = 'All five crystals burn, and the gate at the back is shut. He stays here for two rounds';
        for (let n = 0; ; n++) {
            const lit = this.crystals.some((c) => c.k < 1);
            if (!lit) break;
            if (this.pieces.length < 2 + this.heroes.length) this.summon(CALLS[this.called++ % CALLS.length], (n * 3 + 1) % 8);
            yield* this.stalk(1.15, 30);
            const left = n % 2 === 0;
            const row = BoardDemo.AT.row + 2 + ((n * 5) % 6);
            // Slits in both side walls, right at the edge of the board.
            this.arrow({ x: (left ? BoardDemo.AT.col : BoardDemo.AT.col + 8) * TILE + (left ? 3 : -3), y: (row + 0.5) * TILE }, left ? 0 : Math.PI);
            if (n === 3) {
                this.status = 'Now and then he takes one colour. Step onto the other';
                this.devour(this.tilesFrom({ x: BoardDemo.AT.col * TILE, y: BoardDemo.AT.row * TILE }, 0, (a, s) => a >= 0 && s >= 2 && a < 8 && s < 8 && (Math.floor(a / 2) + Math.floor(s / 2)) % 2 === 0), 2);
            }
            if (n === 9) this.status = 'Then the lights go, one by one';
            if (n >= 9 && !this.feeding) this.feed(this.nextCrystal(), 2.6);
        }
        this.status = 'The room is done. The gate goes up';
        for (const q of this.pieces) q.foe.hp = 0;
        this.done = true;
        // The great hall is still lit, and shines in under the gate.
        this.lamps.push({ ...centreOf(6.5, 13), r: 230, strength: 0.95, glow: 'rgba(255,190,90,0.2)' });
        yield* this.stalk(1.2, 30);
        this.front.to = 9.4 * TILE;
        this.status = 'On to the great hall, and the dark comes after';
        yield* this.stalk(20, 40);
    }

    protected override errand(hero: DemoHero): { at: Vec; within: number } | null {
        return this.done ? { at: centreOf(hero.brave ? 6.1 : 6.9, hero.brave ? 11.6 : 12), within: 6 } : super.errand(hero);
    }

    /** Bars across the way out, until the room is done. */
    override extraBlocked(_x: number, y: number, body: number): boolean {
        return this.open < 0.8 && y + body > BoardDemo.GATE.row * TILE;
    }

    protected override target(hero: DemoHero): DemoFoe | undefined {
        const near = this.pieces.map((q) => q.foe).filter((f) => dist(f, hero) < 190).sort((a, b) => dist(a, hero) - dist(b, hero))[0];
        return near;
    }

    override update(dt: number, input: DemoInput): void {
        super.update(dt, input);
        if (this.done) this.open = Math.min(1, this.open + dt / 0.9);
        for (let i = this.pieces.length - 1; i >= 0; i--) {
            const q = this.pieces[i];
            if (q.slide && (q.slide.age += dt) >= 0.18) q.slide = null;
            const at = this.square(q.file, q.rank);
            const k = q.slide ? q.slide.age / 0.18 : 1;
            q.foe.x = q.slide ? q.slide.from.x + (at.x - q.slide.from.x) * k : at.x;
            q.foe.y = q.slide ? q.slide.from.y + (at.y - q.slide.from.y) * k : at.y;
            if (q.foe.hp > 0) continue;
            this.burst(q.foe, '#ffffff', 46, 10);
            this.removeFoe(q.foe);
            this.pieces.splice(i, 1);
        }
        if ((this.beat -= dt) > 0 || !this.pieces.length || this.done) return;
        this.beat = 1;
        this.wake(this.pieces[this.turn++ % this.pieces.length]);
    }

    /** Where this piece may go: along its lines or leaps, never onto its own side. */
    private moves(q: Piece): { file: number; rank: number }[] {
        if (q.kind === 'knight') return LEAPS.map(([f, r]) => ({ file: q.file + f, rank: q.rank + r })).filter((m) => this.free(m.file, m.rank, q));
        if (q.kind === 'pawn') return [[0, 1], [1, 1], [-1, 1]].map(([f, r]) => ({ file: q.file + f, rank: q.rank + r })).filter((m, i) => this.free(m.file, m.rank, q) && (i === 0 || this.heroOn(m)));
        return LINES[q.kind].flatMap(([f, r]) => {
            const line: { file: number; rank: number }[] = [];
            for (let n = 1; n <= 4 && this.free(q.file + f * n, q.rank + r * n, q); n++) line.push({ file: q.file + f * n, rank: q.rank + r * n });
            return line;
        });
    }

    private heroOn(m: { file: number; rank: number }): boolean {
        return this.heroes.some((h) => {
            const s = this.squareOf(h);
            return s.file === m.file && s.rank === m.rank;
        });
    }

    private wake(q: Piece): void {
        if (q.move || q.slide) return;
        const options = this.moves(q);
        if (!options.length) {
            // A pawn at the end of the board has nowhere to go: it sinks back into the floor.
            if (q.kind === 'pawn' && q.rank === 7) q.foe.hp = 0;
            return;
        }
        const gap = (m: { file: number; rank: number }) => dist(this.square(m.file, m.rank), this.nearestHero(this.square(m.file, m.rank)));
        const best = options.reduce((a, b) => (this.heroOn(a) || (!this.heroOn(b) && gap(a) <= gap(b)) ? a : b));
        const cell: TileCell = [BoardDemo.AT.col + best.file, BoardDemo.AT.row + best.rank];
        const strike = this.strike(tileShape([cell], TILE), 1, {
            light: true,
            damage: 4,
            color: '#e2c4ff',
            onLand: () => {
                q.slide = { from: this.square(q.file, q.rank), age: 0 };
                Object.assign(q, { file: best.file, rank: best.rank, move: null });
            },
        });
        q.move = { ...best, strike };
    }

    protected override paintFloor(p: Painter): void {
        for (let f = 0; f < 8; f++) for (let r = 0; r < 8; r++) p.rect((BoardDemo.AT.col + f) * TILE, (BoardDemo.AT.row + r) * TILE, TILE, TILE, (f + r) % 2 ? '#4a3b4f' : '#b7a68c');
    }

    override paintUnder(p: Painter): void {
        super.paintUnder(p);
        const { col, row } = BoardDemo.GATE;
        if (this.open < 1) p.bars(col * TILE, row * TILE, PORTCULLIS.w * TILE, TILE * (1 - this.open));
        for (const q of this.pieces) if (q.move) p.line(q.foe, this.square(q.move.file, q.move.rank), 'rgba(226,196,255,0.8)', 4, [3, 8]);
    }
}

// --- The great hall ---------------------------------------------------------------------------------------------------

/** The chandelier's light, and how far a crystal's light counts as shelter. */
const POOL = 128;
const SHELTER = 165;
const HALL_ROLL = 80;
const YARD_ROLL = 34;
/** Up and down the hall and a little to the sides, once round in this many seconds. */
const SWING = 15;
const ECLIPSE = 2.6;

class ChandelierDemo extends KingWorld {
    private static readonly HOOK = { x: 11 * TILE, y: 10.8 * TILE };
    /** The end of this patch: the churchyard has a demo of its own. */
    private static readonly STOP = 27 * TILE;
    private flash = 0;
    /** When its chain gives, and when it starts to roll. */
    private breaks = Infinity;
    /** When the next eclipse lands. */
    private lands = Infinity;

    constructor(players = 1) {
        super({ ...patch(0, 44, 30, 22), players, heroes: [centreOf(9.6, 9), centreOf(11.4, 11)], king: centreOf(3, 10), axis: 'x', front: 0.6 * TILE });
        this.toChapel = 0;
        this.night = 0.9;
        this.crystalSize = 1.7;
        for (const c of this.crystals) c.r = SHELTER * 1.5;
        // Out of the west aisle's mouth, where the walls leave him room.
        this.aisle = [9.6 * TILE, 11.4 * TILE];
        this.hazards.push((x, y, ahead) => {
            const left = this.lands - this.time;
            if (this.loose) return dist({ x, y }, this.pool(this.time + ahead)) - (POOL - HERO_RADIUS - 10);
            return left < 0.7 && ahead > left - 0.12 && ahead < left + 0.2 ? this.outside({ x, y }, this.lands) + HERO_RADIUS + 10 : 0;
        });
    }

    /** An eclipse is on its way. */
    private get coming(): boolean {
        return Number.isFinite(this.lands) && this.lands > this.time;
    }

    /** From the moment the chain gives, its light is the only one. */
    private get loose(): boolean {
        return this.time >= this.breaks;
    }

    /** Where its light falls at time `t`: round the hall while it hangs, then rolling out of the door. */
    private pool(t: number): Vec {
        const { x, y } = ChandelierDemo.HOOK;
        const s = Math.min(t, this.breaks - 1.6) - 2;
        const calm = clamp((this.breaks - t) / 1.6, 0, 1);
        const a = (Math.max(0, s) / SWING) * Math.PI * 2;
        const at = { x: x + Math.sin(a * 2) * 84 * calm, y: y - Math.sin(a) * 150 * calm };
        const rolled = t - this.breaks - 2.2;
        // It takes a moment to get going.
        if (rolled > 0) at.x = Math.min(ChandelierDemo.STOP, at.x + HALL_ROLL * (rolled < 1 ? (rolled * rolled) / 2 : rolled - 0.5));
        return at;
    }

    /** Every light that will still burn at time `t`, and how far it shelters. */
    private shelters(t: number): (Vec & { r: number })[] {
        const { feeding } = this;
        const safe = this.crystals.filter((c) => c.k === 0 || (c === feeding?.crystal && feeding.seconds - feeding.age > t - this.time + 0.2));
        return [{ ...this.pool(t), r: POOL }, ...(this.loose ? [] : safe.map(({ x, y }) => ({ x, y, r: SHELTER })))];
    }

    /** How far outside every light this is. Zero or less is sheltered. */
    private outside(at: Vec, t = this.time): number {
        return Math.min(...this.shelters(t).map((l) => dist(l, at) - l.r));
    }

    /** The dark stops short of the chandelier, wherever it is. */
    protected override holdLine(): void {
        super.holdLine();
        this.front.to = Math.min(this.front.to, 5 * TILE);
    }

    protected override crystalDied(crystal: Vec): void {
        this.volley('shatter', { crystal });
    }

    protected override errand(hero: DemoHero): { at: Vec; within: number } | null {
        if (!this.loose) return super.errand(hero);
        const rolls = this.time > this.breaks + 2.2;
        const c = this.pool(this.time + (rolls ? 0.05 : 0.4));
        // One on each side of it while it falls, one before and one behind while it rolls.
        const apart = rolls ? 66 : 84;
        return { at: { x: c.x + (hero.brave ? apart : -apart), y: c.y }, within: 8 };
    }

    protected override stand(hero: DemoHero, at: Vec): number {
        const soon = this.coming && !this.loose;
        const astray = this.loose ? 0 : Math.max(0, dist(at, this.pool(this.time + 0.5)) - 170) * 0.6;
        return super.stand(hero, at) + astray + (soon ? Math.max(0, this.outside(at, this.lands) + 46) * 5 : 0);
    }

    protected override *script(): Script {
        this.status = 'A hall full of light. He gives the chandelier a push, and stays a while';
        yield* this.stalk(2);
        yield* this.eclipse();
        this.status = 'Eclipse: all dark floor is hit at once. Any light will do for shelter';
        yield* this.sweep();
        yield* this.stalk(0.8);
        yield* this.eclipse();
        this.status = 'Now the crystals go, from the west. Less shelter every time';
        for (let n = 0; this.nextCrystal(); n++) {
            this.feed(this.nextCrystal(), 2.5);
            if (n % 2) yield* this.eclipse();
            else {
                yield* this.stalk(0.6);
                yield* this.sweep();
            }
            yield* this.until(() => !this.feeding, 3);
        }
        this.status = 'The last crystal is out. Only the chandelier is left';
        yield* this.stalk(2.2);
        yield* this.eclipse();
        this.breaks = this.time + 1.6;
        this.status = 'The chain gives. Out from under it!';
        yield 1.6;
        const under = ChandelierDemo.HOOK;
        this.big({ kind: 'circle', x: under.x, y: under.y, r: 54 }, 1.5, { onLand: () => this.burst(under, GOLD, 130, 26) });
        yield 2.2;
        this.status = 'It lands on its rim, and rolls for the door. Run with the light';
        this.aisle = null;
        this.front.speed = 90;
        for (;;) yield* this.eclipse(80);
    }

    /** Everything outside the light is hit at once. */
    private *eclipse(speed = this.king.speed): Script {
        this.lands = this.time + ECLIPSE;
        this.strike({ kind: 'circle', x: 0, y: 0, r: 1 }, ECLIPSE, {
            // Checked against the lights as it lands, and drawn by `paintEclipse`.
            damage: 0,
            foretold: true,
            quiet: true,
            color: 'transparent',
            onLand: () => {
                this.flash = 1;
                for (const h of this.heroes) if (this.outside(h) > 0 && !this.saved(h, undefined)) this.hurtHero(h, BIG_DAMAGE);
            },
        });
        yield* this.stalk(ECLIPSE + 0.3, speed);
        this.lands = Infinity;
    }

    override update(dt: number, input: DemoInput): void {
        super.update(dt, input);
        const c = this.pool(this.time);
        // In its light you are quick: enough to keep up with it, not enough to be careless.
        for (const h of this.heroes) h.tempo = dist(h, c) < POOL ? 1.25 : 1;
        this.lamps.length = 0;
        this.lamps.push({ ...c, r: POOL * 1.5, strength: 1, glow: 'rgba(255,190,90,0.28)' });
        if (this.time > this.breaks + 2.2) this.front.to = Math.max(this.front.to, c.x - 5 * TILE);
        this.flash = Math.max(0, this.flash - dt * 3);
    }

    /** The dark itself goes red: faintly at first, and all of it at once when it lands. */
    private paintEclipse(p: Painter): void {
        const k = this.coming ? 1 - (this.lands - this.time) / ECLIPSE : 0;
        const lights = this.shelters(this.time);
        const alpha = Math.max(k * k * 0.34, this.flash * 0.5);
        if (alpha > 0.01) {
            p.darkness(alpha, lights.map((l) => ({ x: l.x, y: l.y, r: l.r * 1.02, strength: 1 })), (shade) => {
                shade.fillStyle = '#000';
                for (const l of lights) {
                    shade.beginPath();
                    shade.arc(l.x, l.y, l.r, 0, Math.PI * 2);
                    shade.fill();
                }
            }, '#d6303c');
        }
        for (const l of lights.slice(1)) p.limit(l, l.r, GOLD, { alpha: 0.25 + 0.65 * k, dash: [6, 8] });
    }

    override paintUnder(p: Painter): void {
        super.paintUnder(p);
        const c = this.pool(this.time);
        this.paintEclipse(p);
        p.limit(c, POOL, GOLD, { alpha: 0.9, dash: [10, 7] });
        if (this.time < this.breaks) {
            // Out to it, a push, and on.
            const push = ((this.time - 1.4) * 0.267) % 2;
            if (push > 0 && push < 1 && !this.feeding) this.reach(p, this.king, { x: c.x, y: c.y - 60 }, push / 0.35, clamp((push - 0.6) / 0.4, 0, 1) ** 1.3);
        }
    }

    override paintOver(p: Painter): void {
        super.paintOver(p);
        const c = this.pool(this.time);
        const hook = { x: ChandelierDemo.HOOK.x, y: -30 };
        const fallen = clamp((this.time - this.breaks) / 1.5, 0, 1);
        const at = { x: c.x, y: c.y - 84 * (1 - fallen * fallen) };
        if (fallen <= 0) p.chain(hook, { x: at.x, y: at.y - 14 }, { alpha: 0.8 });
        else p.chain(hook, { x: hook.x + Math.sin(this.time * 4) * 16 * (1 - fallen * 0.5), y: at.y * 0.5 + 60 }, { alpha: 0.7 });
        paintChandelier(p, at, { fallen, turn: this.time > this.breaks + 2.2 ? (c.x - ChandelierDemo.HOOK.x) / 34 : Math.sin(this.time * 9) * 0.12 });
    }
}

// --- The churchyard ----------------------------------------------------------------------------------------------

interface Vine {
    root: Vec;
    aim: number;
    /** Seconds into its bite: it gapes, lunges, holds on, then comes back. Negative while it rests. */
    age: number;
    strike: Strike | null;
    caught: DemoHero | null;
}

const GAPE = 2;
const LUNGE = 0.2;
const LATCH = 1;
const REEL = 0.5;
const VINE_REACH = 200;

class VinesDemo extends KingWorld {
    private readonly vines: Vine[] = [[23.6, 49.2], [27, 50.6], [27, 57.4], [23, 58.4]].map(([c, r], i) => ({ root: centreOf(c - 19, r - 46), aim: r < 54 ? Math.PI / 2 : -Math.PI / 2, age: -0.8 - i * 1.1, strike: null, caught: null }));
    private readonly from = centreOf(3.4, 8);
    private static readonly WAITS = 5;

    constructor(players = 1) {
        super({ ...patch(19, 46, 18, 15), players, heroes: [centreOf(4.6, 7.6), centreOf(3.2, 8.8)], king: centreOf(1.2, 8), axis: 'x', front: 1 });
        this.toChapel = 0;
        this.night = 0.93;
        this.lead = 90;
        this.hazards.push((x, y, ahead) => Math.hypot(x - this.pool(this.time + ahead).x, y - this.from.y) - (POOL - HERO_RADIUS - 6));
    }

    /** The chandelier on its rim. It rolls slower on grass, and lies still for a moment before it goes on. */
    private pool(t: number): Vec {
        return { x: this.from.x + YARD_ROLL * (clamp(t, 0, 5) + Math.max(0, t - 5 - VinesDemo.WAITS)), y: this.from.y };
    }

    /** No light but this one: outside it the darkness ring starts to fill. */
    protected override inDark(at: Vec): boolean {
        return super.inDark(at) || dist(at, this.pool(this.time)) > POOL;
    }

    protected override errand(): { at: Vec; within: number } | null {
        return { at: this.pool(this.time + 0.6), within: 46 };
    }

    protected override *script(): Script {
        this.status = 'The chandelier rolls through the churchyard. Every crystal here is dead';
        yield* this.stalk(3);
        this.spawnShades([centreOf(4.4, 3), centreOf(4.4, 13)]);
        yield* this.stalk(2.4);
        this.status = 'It catches on a root. Hungry things grow on both sides of the path';
        yield* this.stalk(2);
        this.spawnShades([centreOf(8, 2), centreOf(8, 13)]);
        yield* this.stalk(2.6);
        this.status = 'They bite whatever is nearest: ghosts too';
        yield* this.stalk(1.5);
        for (let n = 0; ; n++) {
            this.spawnShades(this.heroes.map((_, i) => centreOf(6.4 + n * 1.5, (n + i) % 2 ? 2.4 : 12.6)));
            if (n === 1) this.status = 'On to the chapel. The dark comes through the hall door behind you';
            yield* this.stalk(2.8, 40);
        }
    }

    override update(dt: number, input: DemoInput): void {
        super.update(dt, input);
        const c = this.pool(this.time);
        this.front.to = Math.max(this.front.to, c.x - 4.6 * TILE);
        this.lamps.length = 0;
        this.lamps.push({ ...c, r: POOL * 1.5, strength: 1, glow: 'rgba(255,190,90,0.28)' });
        for (const v of this.vines) {
            v.age += dt;
            if (v.age < 0) continue;
            if (!v.strike && v.age < GAPE) {
                const at = this.preyOf(v);
                if (!at) {
                    v.age = 0;
                    continue;
                }
                v.aim = Math.atan2(at.y - v.root.y, at.x - v.root.x);
                v.strike = this.strike({ kind: 'lane', x0: v.root.x, y0: v.root.y, ...this.tip(v), w: 44 }, GAPE, {
                    damage: 8,
                    active: 0.15,
                    quiet: true,
                    from: v.root,
                    track: (s, step) => this.follow(v, s, step),
                    onLand: () => this.snap(v),
                    onHit: (hero) => {
                        v.caught = hero;
                        hero.held = true;
                    },
                });
            }
            if (v.caught && v.age > GAPE + LUNGE + LATCH) {
                // Reeled in two tiles towards the root.
                const d = Math.max(1, dist(v.caught, v.root));
                const go = (2 * TILE * dt) / REEL;
                if (d > 60) Object.assign(v.caught, this.walk(v.caught, v.caught, ((v.root.x - v.caught.x) / d) * go, ((v.root.y - v.caught.y) / d) * go));
            }
            if (v.age < GAPE + LUNGE + LATCH + REEL) continue;
            if (v.caught) v.caught.held = false;
            Object.assign(v, { age: -1.4, strike: null, caught: null });
        }
    }

    private tip(v: Vine): { x1: number; y1: number } {
        return { x1: v.root.x + Math.cos(v.aim) * VINE_REACH, y1: v.root.y + Math.sin(v.aim) * VINE_REACH };
    }

    private preyOf(v: Vine): Vec | undefined {
        return [...this.heroes, ...this.shades.map((s) => s.foe)].filter((u) => dist(u, v.root) < VINE_REACH + 20).sort((a, b) => dist(a, v.root) - dist(b, v.root))[0];
    }

    /** It keeps turning to whoever is nearest until its jaws are nearly open. */
    private follow(v: Vine, s: Strike, dt: number): void {
        const at = this.preyOf(v);
        if (!at || s.windup - s.age < 0.85) return;
        const turn = angleDelta(v.aim, Math.atan2(at.y - v.root.y, at.x - v.root.x));
        v.aim += clamp(turn, -2.4 * dt, 2.4 * dt);
        Object.assign(s.shape, this.tip(v));
    }

    private snap(v: Vine): void {
        for (const { foe } of this.shades) {
            const q = nearestOnSegment(foe.x, foe.y, v.root.x, v.root.y, this.tip(v).x1, this.tip(v).y1);
            if (dist(q, foe) < 36) {
                foe.hp = 0;
                this.say(foe, 'snapped', '#bef264', 14);
            }
        }
    }

    override paintUnder(p: Painter): void {
        super.paintUnder(p);
        p.limit(this.pool(this.time), POOL, GOLD, { alpha: 0.9, dash: [10, 7] });
    }

    override paintOver(p: Painter): void {
        const c = this.pool(this.time);
        paintChandelier(p, c, { fallen: 1, turn: (c.x - this.from.x) / 34 });
        for (const v of this.vines) this.paintVine(p, v);
        super.paintOver(p);
    }

    private paintVine(p: Painter, v: Vine): void {
        const { ctx } = p;
        const gape = clamp(v.age / GAPE, 0, 1);
        const out = v.age < GAPE ? 0 : v.age < GAPE + LUNGE ? (v.age - GAPE) / LUNGE : v.age < GAPE + LUNGE + LATCH ? 1 : 1 - (v.age - GAPE - LUNGE - LATCH) / REEL;
        const reach = 26 + clamp(out, 0, 1) * (VINE_REACH - 36);
        const head = { x: v.root.x + Math.cos(v.aim) * reach, y: v.root.y + Math.sin(v.aim) * reach };
        p.disc(v.root, 12, '#26361c', '#0d1408', 3);
        p.line(v.root, head, '#1c2a14', 11);
        p.line(v.root, head, '#5b8f3a', 6);
        ctx.save();
        ctx.translate(head.x, head.y);
        ctx.rotate(v.aim);
        const open = v.age < GAPE ? 0.15 + gape * 0.75 : v.age < GAPE + LUNGE ? 0.9 : 0.08;
        for (const side of [-1, 1]) {
            ctx.save();
            ctx.rotate(side * open);
            ctx.beginPath();
            ctx.moveTo(-6, 0);
            ctx.quadraticCurveTo(12, side * 26, 38, side * 3);
            ctx.lineTo(-2, side * 1);
            ctx.closePath();
            ctx.fillStyle = '#7bb04b';
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#1c2a14';
            ctx.stroke();
            for (let i = 0; i < 4; i++) p.poly([{ x: 8 + i * 7, y: side * 2 }, { x: 12 + i * 7, y: side * -5 }, { x: 15 + i * 7, y: side * 2 }], '#fef9c3');
            ctx.restore();
        }
        ctx.restore();
    }
}

// --- The nave ----------------------------------------------------------------------------------------------------------

/** One shadow from each hero, and twice the guarding: the last ones do not let go of the dark as easily. */
class TornLongDemo extends KingWorld {
    constructor(players = 1) {
        super({ ...patch(...CHAPEL, true), players, heroes: [centreOf(9, 7.2), centreOf(9, 9)], king: centreOf(5.4, 8), axis: 'x', front: 1.5 * TILE });
        this.toChapel = 0;
        this.guardSeconds = LATE_GUARD_SECONDS;
        this.haunting = { every: 1.8, each: 1 };
        this.lamps.push({ ...ALTAR_AT, r: 420, strength: 1, glow: 'rgba(255,214,140,0.2)' });
    }

    protected override *script(): Script {
        for (let n = 0; ; n++) {
            yield* this.stalk(0.6);
            this.status = 'So close to the altar, the dark holds on to your shadow for longer';
            yield* this.sever();
            yield 0.7;
            this.status = 'Ten seconds of guarding, twice as long as before. He does not wait';
            yield* this.stalk(2.6);
            if (n % 2) this.lob(this.nearestHero(this.king), { r: 50, burst: 8 });
            else this.surge(this.nearestHero(this.king));
            yield* this.stalk(3.4);
            this.volley(n % 2 ? 'fans' : 'slant');
            yield* this.stalk(3);
            this.status = 'Then stand with it for two seconds';
            yield* this.until(() => this.torn.length === 0, 9);
            yield* this.sweep();
            yield* this.stalk(1);
        }
    }

    protected override paintFloor(p: Painter): void {
        paintAltarLight(p, ALTAR_AT, this.time);
    }
}

// --- The last stand -----------------------------------------------------------------------------------------------------------------

/** The altar's own light, which nothing puts out: the only safe floor in an eclipse. */
const ALTAR_POOL = 168;

/** The altar has to answer this often. */
const PULSES = 3;

class LastStandDemo extends KingWorld {
    private flare = 0;
    private press = 4;
    private eclipsing = 0;
    private pulses = 0;
    /** Shadows of this wave that are home. */
    private home = 0;

    constructor(players = 1) {
        super({ ...patch(...CHAPEL), players, heroes: [centreOf(11.5, 7.2), centreOf(11.5, 9.4)], king: centreOf(5.6, 8), axis: 'x', front: 1.4 * TILE });
        for (const c of this.crystals) c.k = 1;
        this.toChapel = 0;
        this.night = 0.86;
        this.lead = 170;
        this.guardSeconds = LATE_GUARD_SECONDS;
        this.haunting = { every: 2, each: 1 };
    }

    protected override *script(): Script {
        const { king } = this;
        this.status = 'Every light in the castle is out but one';
        this.speak({ x: king.x + 30, y: king.y - 30 }, 'One left. Put it out and we can both sleep.', 2.8, VIOLET);
        yield 1.4;
        for (let n = 0; this.pulses < PULSES; n++) {
            // The dark never stops for long now. Only the altar can send it back.
            this.front.to = this.press * TILE;
            this.press = Math.min(8, this.press + 1.6);
            this.status = 'He throws the dark in waves now. Stand in a gap, then step into the next one';
            this.barrage(3 + n);
            yield* this.stalk(3.4 + n * 0.8);
            this.status = 'He cuts your shadow loose, and it drifts to the altar. Guard it for ten seconds';
            this.home = 0;
            yield* this.sever();
            yield 0.7;
            for (let i = 0; this.torn.length > 0 && i < 12; i++) {
                if (i === 1) this.lob(this.heroes[n % this.heroes.length], { r: 50, burst: 6 });
                if (i === 3) this.barrage(2, { shots: 7 });
                if (i === 6) this.devour(devourCells((...q) => this.tilesFrom(...q), king, { x: king.x + 1, y: king.y }, n % 2 ? 'maw' : 'rays'), 1.8);
                yield* this.stalk(1.25);
            }
            yield* this.until(() => this.reeling <= 0, 4);
            if (this.pulses >= PULSES) break;
            this.status = 'Eclipse: only the altar’s own light is safe';
            this.eclipsing = 2.6;
            this.big({ kind: 'ring', ...ALTAR_AT, r0: ALTAR_POOL, r1: 1400 }, 2.6, { from: undefined, color: '#e0445a' });
            yield 2.8;
            this.status = 'And straight on: a shadow wave, with shots beside it';
            this.volley('run');
            this.surge(this.nearestHero(king));
            yield* this.stalk(2.4);
        }
        this.status = 'The third pulse. He goes down, and his shadow lies flat on the floor behind him';
        this.reeling = 0;
        this.front.speed = 120;
        this.front.to = 0;
        this.speak(king, 'Oh. There you are.', 4);
        yield Infinity;
    }

    protected override errand(hero: DemoHero): { at: Vec; within: number } | null {
        return this.eclipsing > 0 ? { at: ALTAR_AT, within: ALTAR_POOL - 50 } : super.errand(hero);
    }

    protected override shadowBack(): void {
        this.home++;
        this.answer();
    }

    protected override shadowLost(): void {
        if (this.home === 0 && this.torn.length === 0) this.status = 'The ghosts ate it: no pulse. He will have to cut another';
        this.answer();
    }

    /** Once no shadow is loose any more, the altar pulses for the ones that came home. */
    private answer(): void {
        if (this.torn.length > 0 || this.home === 0) return;
        this.pulses++;
        this.status = `The altar pulses, ${this.pulses} of ${PULSES}: nothing else can hurt him`;
        this.flare = 1;
        for (const [i, r] of [260, 420, 620].entries()) this.after(i * 0.16, () => this.ring(ALTAR_AT, r, GOLD, 0.9));
        this.burst(ALTAR_AT, GOLD, 200, 34);
        this.burst(this.king, GOLD, 90, 20);
        this.front.speed = 160;
        this.press = Math.max(2.4, this.press - 2.4);
        this.front.to = Math.max(TILE, this.front.at - 2.4 * TILE);
        this.after(1.2, () => (this.front.speed = 34));
        this.reeling = 3;
        for (const { foe } of this.shades) foe.hp = 0;
    }

    override update(dt: number, input: DemoInput): void {
        super.update(dt, input);
        this.flare = Math.max(0, this.flare - dt * 0.6);
        this.eclipsing = Math.max(0, this.eclipsing - dt);
        this.lamps.length = 0;
        this.lamps.push({ ...ALTAR_AT, r: 400 + this.flare * 420, strength: 1, glow: `rgba(255,214,140,${0.2 + this.flare * 0.35})` });
    }

    protected override paintFloor(p: Painter): void {
        paintAltarLight(p, ALTAR_AT, this.time);
    }

    override paintUnder(p: Painter): void {
        super.paintUnder(p);
        if (this.eclipsing > 0) p.limit(ALTAR_AT, ALTAR_POOL, GOLD, { alpha: 1, dash: [], fill: 0.12, width: 4 });
    }

    override paintOver(p: Painter): void {
        super.paintOver(p);
        for (let i = 0; i < PULSES; i++) p.disc({ x: ALTAR_AT.x + (i - (PULSES - 1) / 2) * 20, y: ALTAR_AT.y - 46 }, 7, i < this.pulses ? GOLD : '#2a2238', '#000', 2);
    }
}

export const KING_ROOM_DEMOS: readonly DemoDef[] = [
    {
        id: 'decree',
        title: '9. Throne room: Decree',
        caption: 'One word, and the dark rolls out over the floor. It puts out every light it passes and carries you along in front of it. This is how the throne room’s lights die, and only this room’s.',
        notes: [
            'The gold line shows where the dark will stop, and the dashes where you end up. You have two seconds to find a clear way back.',
            'A pillar in your way stops you. That is a light hit, and then you are in the dark and have to run after the others.',
            'It has the look of New Tide: the edge breaks like a wave while it moves.',
        ],
        cols: 22,
        rows: 17,
        seconds: 34,
        create: (players) => new DecreeDemo(players),
    },
    {
        id: 'board',
        title: '10. The checkered hall',
        caption: 'The gate at the back is shut. For two rounds he only plays chess, then the five lights go one by one. When the last is out, the gate opens. Pieces move once a second, and the walls shoot arrows across the ranks.',
        notes: [
            `Pieces have half the health of the Great Hall mission: pawn ${PIECE_HP.pawn}, knight and bishop ${PIECE_HP.knight}, rook ${PIECE_HP.rook}.`,
            'The timer is the mission’s first and easiest one: one piece a second, shown a second ahead. It never speeds up here.',
            'Two of these lights came from the great hall: one in each side wall.',
        ],
        cols: 14,
        rows: 13,
        seconds: 36,
        create: (players) => new BoardDemo(players),
    },
    {
        id: 'chandelier',
        title: '11. Great hall: eclipse, and the chandelier',
        caption: 'He pushes the chandelier around the hall from the start. Every few seconds all dark floor is hit at once, and any light is shelter. Then the crystals go, from west to east, until only the chandelier is left. Its chain gives, and it rolls out of the east door with you beside it.',
        notes: [
            'The churchyard and the altar are dark, so nobody can go on without the chandelier.',
            'The gold rings are shelter. There are eight at first, and one at the end.',
            'You are quicker in its light, so keeping up is easy as long as you do keep up.',
        ],
        cols: 30,
        rows: 22,
        seconds: 45,
        create: (players) => new ChandelierDemo(players),
    },
    {
        id: 'vines',
        title: '12. The churchyard',
        caption: 'The chandelier rolls along the path, and it is the only light. Outside it, the darkness ring starts to fill. The garden’s biting vines grow on both sides and reach right into the light.',
        notes: [
            'These are the garden’s Snapjaws with their real numbers. Players know them from the Overgrown Garden.',
            'They bite anything near them. Lead the ghosts past them.',
            'It gets stuck once, right between them. That is this room’s pause.',
        ],
        cols: 18,
        rows: 15,
        seconds: 26,
        create: (players) => new VinesDemo(players),
    },
    {
        id: 'torn-long',
        title: '13. The nave: guard it for twice as long',
        caption: 'The altar has caught the chandelier’s light, and the chapel’s own crystals with it. Here the dark holds on to a torn shadow for ten seconds before you can take it back. That is twice as long as in the rooms before.',
        notes: ['Still one shadow for each hero. Only the guarding is longer.', 'He goes on attacking while you guard, so nobody can just stand on the spot.', 'It is practice for the altar, where the same shadows decide the fight.'],
        cols: 22,
        rows: 17,
        seconds: 36,
        create: (players) => new TornLongDemo(players),
    },
    {
        id: 'laststand',
        title: '14. The last stand',
        caption: 'Nothing you carry can hurt him. The altar can. When every shadow he has cut loose is home again, it pulses: the dark falls back, the ghosts burn and he staggers. The third pulse ends him.',
        notes: [
            'The lights over the altar count the pulses.',
            'He throws the dark in waves now: broad arcs of shots, each one in the gaps of the one before.',
            'A shadow the ghosts eat gives no pulse. He cuts new ones, and the dark has come closer meanwhile.',
            'One pulse for each time he cuts, however many heroes there are. So it takes three rounds of this alone or together.',
            'In an eclipse the altar’s light is the only shelter.',
        ],
        cols: 22,
        rows: 17,
        seconds: 78,
        create: (players) => new LastStandDemo(players),
    },
];
