/**
 * The Jailor's yard, as one sketch every demo of his fight is cut from: a square of bars that closes in, walls that
 * shoot, the floor split in three, and everything he does in it. A demo subclasses {@link JailorArena} and scripts
 * the parts it wants to show in `script()`; the full fight scripts all of them.
 *
 * Big attacks are red and can always be walked out of. Light ones are pale or violet, come from the walls as well as
 * from him, and do not wait for a quiet moment.
 */
import { TerrainType } from '../../../../../games/minion_battles/terrain/TerrainType';
import { CONCEPT_SPRITES } from '../conceptSprites';
import { DEMO_STEP, DemoWorld, TILE, type DemoFoe, type DemoHero, type DemoInput, type Rect, type Strike } from '../demo/demoWorld';
import type { Painter } from '../demo/painter';
import { clamp, depthInside, dist, nearestOnSegment, type Shape, type Vec } from '../demo/shapes';
import { own, room } from '../demo/rooms';

export const ROUND = 10;
/** Three tiles of chain. */
export const LEASH = 3 * TILE;
export const IRON = '#ffb44d';
const DARK = '#b18cff';
const STEEL = '#dbe4f0';
const SLOW_BLUE = '#7aa8ff';

const JAILOR_RADIUS = 30;
const JAILOR_SPEED = 42;
/** How close his key ring reaches. */
const KEYS_REACH = 104;
/** Time in the slow third runs at this share of normal, for heroes only: shots keep their speed. */
export const SLOW = 0.5;
export const TALLY_FULL = 5;
const ARROW_SPEED = 250;
const ARROW_WARNING = 0.75;
const RAT_SPEED = 72;
const RAT_WINDUP = 0.55;
const RAT_REACH = 36;
/** Seconds the teeth stay on screen after they meet. */
const RAT_SNAP = 0.28;
const PORTRAITS = ['warrior', 'ranger', 'healer', 'mage'];

/** A script hands back how long to wait before its next line. Zero waits for the next step. */
export type Script = Generator<number, void>;

interface Chain {
    hero: DemoHero;
    anchor: Vec;
    left: number;
    total: number;
    stake: DemoFoe;
}

interface Rat {
    foe: DemoFoe;
    /** Which side of its target it runs to, so a pack spreads out. */
    side: number;
    bite: { hero: DemoHero; age: number; done: boolean } | null;
    rest: number;
}

export interface ArenaOptions {
    /** Tiles across between the walls. Even, so his spot is the middle of the floor. */
    size: number;
    players?: number;
    seed?: number;
    /** His health for each hero. */
    hp?: number;
}

function lerp(a: number, b: number, k: number): number {
    return a + (b - a) * k;
}

/** Rat's teeth meeting on something: two long front teeth above, two below. `k` is 0 (wide open) to 1 (shut). */
export function paintRatBite(p: Painter, at: Vec, k: number, fade = 1, size = 1): void {
    const { ctx } = p;
    const open = (1 - k) * 21 * size;
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.globalAlpha *= fade;
    for (const up of [1, -1]) {
        ctx.save();
        ctx.scale(1, up);
        ctx.translate(0, -open);
        // Gum, then the teeth hanging from it.
        ctx.beginPath();
        ctx.moveTo(-15 * size, -13 * size);
        ctx.quadraticCurveTo(0, -23 * size, 15 * size, -13 * size);
        ctx.quadraticCurveTo(0, -8 * size, -15 * size, -13 * size);
        ctx.fillStyle = '#7f2d3a';
        ctx.fill();
        ctx.lineWidth = 1.5 * size;
        ctx.strokeStyle = '#1a0a0e';
        ctx.stroke();
        const long = up === 1 ? 14 : 10;
        for (const [x, w, h] of [[-4.6, 8, long], [4.6, 8, long], [-11.5, 4, 5], [11.5, 4, 5]] as const) {
            ctx.beginPath();
            ctx.moveTo((x - w / 2) * size, -12 * size);
            ctx.lineTo((x + w / 2) * size, -12 * size);
            ctx.lineTo((x + w / 2 - 1.2) * size, (-12 + h) * size);
            ctx.lineTo((x - w / 2 + 1.2) * size, (-12 + h) * size);
            ctx.closePath();
            ctx.fillStyle = '#f6e7b8';
            ctx.fill();
            ctx.lineWidth = 1.4 * size;
            ctx.strokeStyle = '#3a2a12';
            ctx.stroke();
        }
        ctx.restore();
    }
    ctx.restore();
}

export class JailorArena extends DemoWorld {
    readonly centre: Vec;
    readonly jailor: DemoFoe;
    /** Half the open floor in px; shrinks smoothly while the walls move. */
    half: number;
    /** How hard the walls shoot, 0 to 1. Tally marks add to it. */
    fire = 0;
    /** Whether his clean misses are written down. */
    counting = false;
    tally = 0;
    /** The third where time crawls, and the one it moves to next. */
    slowed: number | null = null;
    nextSlowed: number | null = null;
    /** Seconds he stays down after a trip. */
    downFor = 0;
    /** He swings his keys at whoever stays close. */
    keys = true;
    /** Heroes answer his charge with their chain when they can. */
    protected readonly chains: Chain[] = [];
    protected readonly rats: Rat[] = [];
    private closing: { from: number; to: number; age: number; time: number } | null = null;
    private readonly slits: { at: Vec; angle: number; age: number }[] = [];
    private readonly orbs: { at: Vec; strike: Strike; lean: number }[] = [];
    private arrowIn = 0.6;
    private lobIn = 1.4;
    private keysIn = 2;
    private closeFor = 0;
    private swing: number | null = null;
    /** Where the three lines point: this angle, and a third of a turn on from it, twice. */
    turn = -Math.PI / 2;
    /** 0 hidden, 1 the lines and rings glow. */
    private lines = 0;
    protected charge: { from: Vec; to: Vec; strike: Strike | null; running: boolean } | null = null;
    /** Chains held in his hands, the last phase. */
    protected reins: { length: number; reeling: boolean } | null = null;
    private readonly posts: Vec[] = [];
    private readonly play: Script;
    private wait = 0;
    private goalIn = 0;
    private tallyFlash = 0;
    /** He is calling in five marks: nothing new is written down until the wall is clean. */
    private paying = false;
    /** Light shots sent along with big attacks so far. */
    private woven = 0;

    constructor({ size, players = 1, seed, hp = 200 }: ArenaOptions) {
        super(own(room(size + 2, size + 2, { floor: TerrainType.Dirt })), seed);
        this.centre = { x: this.width / 2, y: this.height / 2 };
        this.half = (size * TILE) / 2;
        this.jailor = this.addFoe({ x: this.centre.x, y: this.centre.y - 60 }, CONCEPT_SPRITES.jailor, { name: 'The Jailor', r: JAILOR_RADIUS, maxHp: hp * players, speed: JAILOR_SPEED });
        for (let i = 0; i < players; i++) {
            const a = Math.PI / 2 + ((i + 0.5) / players - 0.5) * 2.4;
            this.arm(this.addHero({ x: this.centre.x + Math.cos(a) * 150, y: this.centre.y + Math.sin(a) * 150 }, PORTRAITS[i % PORTRAITS.length], { brave: i === 0 && players > 1 }));
        }
        this.hazards.push((x, y, ahead) => this.crushed(x, y, ahead));
        this.play = this.script();
    }

    /** What happens, one line at a time. */
    protected *script(): Script {
        yield 1;
    }

    // --- The yard -------------------------------------------------------------

    get open(): Rect {
        return { x: this.centre.x - this.half, y: this.centre.y - this.half, w: this.half * 2, h: this.half * 2 };
    }

    /** The bars grind in until the floor is `size` tiles across. */
    *close(size: number, seconds = 2.6): Script {
        this.status = 'The bars grind inwards';
        this.closing = { from: this.half, to: (size * TILE) / 2, age: 0, time: seconds };
        yield seconds + 0.1;
    }

    private stepWalls(dt: number): void {
        const { closing } = this;
        if (!closing) return;
        closing.age += dt;
        this.half = lerp(closing.from, closing.to, clamp(closing.age / closing.time, 0, 1));
        this.pushIn(this.jailor, JAILOR_RADIUS + 4);
        if (closing.age < closing.time) return;
        this.closing = null;
        const edge = Math.round(this.centre.x / TILE - this.half / TILE);
        const last = this.terrain.length - 1 - edge;
        for (let r = 0; r < this.terrain.length; r++) {
            for (let c = 0; c < this.terrain.length; c++) if (r < edge || c < edge || r > last || c > last) this.setTerrain(c, r, TerrainType.Brick);
        }
    }

    /** How far behind the moving bars a spot will be. */
    private crushed(x: number, y: number, ahead: number): number {
        if (!this.closing) return 0;
        const { from, to, age, time } = this.closing;
        const half = lerp(from, to, clamp((age + ahead + 0.4) / time, 0, 1));
        return Math.max(Math.abs(x - this.centre.x), Math.abs(y - this.centre.y)) + 24 - half;
    }

    override extraBlocked(x: number, y: number, body: number): boolean {
        return Math.max(Math.abs(x - this.centre.x), Math.abs(y - this.centre.y)) > this.half - body;
    }

    private pushIn(u: Vec, r: number): void {
        const reach = this.half - r;
        u.x = clamp(u.x, this.centre.x - reach, this.centre.x + reach);
        u.y = clamp(u.y, this.centre.y - reach, this.centre.y + reach);
    }

    // --- The floor in three -----------------------------------------------------

    /** The angle through the middle of a third. */
    middleOf(third: number): number {
        return this.turn + ((third + 0.5) * Math.PI * 2) / 3;
    }

    thirdAt(at: Vec): number {
        const a = Math.atan2(at.y - this.centre.y, at.x - this.centre.x) - this.turn;
        return Math.floor((((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / ((Math.PI * 2) / 3)) % 3;
    }

    override groundSpeed(at: Vec): number {
        return super.groundSpeed(at) * (this.slowed !== null && this.thirdAt(at) === this.slowed ? SLOW : 1);
    }

    /** Time crawls in one third until the next call moves it. */
    *serveTime(third: number): Script {
        this.nextSlowed = third;
        this.status = this.slowed === null ? 'Serving time: one third of the yard is about to slow down' : 'The slow third is about to move';
        yield 2;
        this.slowed = third;
        this.nextSlowed = null;
    }

    // --- Arena fire ---------------------------------------------------------------

    /** Arena fire with what his tally adds. */
    get heat(): number {
        return this.fire <= 0 ? 0 : clamp(this.fire + this.tally * 0.08, 0, 1.2);
    }

    private stepFire(dt: number): void {
        const k = this.heat;
        for (let i = this.slits.length - 1; i >= 0; i--) {
            const s = this.slits[i];
            if ((s.age += dt) < ARROW_WARNING) continue;
            this.slits.splice(i, 1);
            this.shoot(s.at, s.angle, ARROW_SPEED, { r: 5, color: STEEL, look: 'arrow', light: true, damage: 2, life: 6 });
        }
        for (let i = this.orbs.length - 1; i >= 0; i--) if (this.orbs[i].strike.landed) this.orbs.splice(i, 1);
        if (k <= 0) return;
        // More heroes draw more fire, but less than their share, so it never becomes a wall of it.
        const crowd = 1 + (this.heroes.length - 1) * 0.5;
        if ((this.arrowIn -= dt * crowd) <= 0) {
            this.arrowIn = lerp(2.6, 0.8, k) * (0.75 + this.rng() * 0.5);
            const mark = this.anyHero();
            if (k > 0.55 && this.rng() < 0.3) this.volley(Math.floor(this.rng() * 4), mark);
            else this.arrow(Math.floor(this.rng() * 4), mark);
        }
        if (k > 0.2 && (this.lobIn -= dt * crowd) <= 0) {
            this.lobIn = lerp(3.6, 1, k) * (0.75 + this.rng() * 0.5);
            const mark = this.anyHero();
            this.lob({ x: mark.x + mark.vx * 0.5 + (this.rng() - 0.5) * 110, y: mark.y + mark.vy * 0.5 + (this.rng() - 0.5) * 110 });
        }
    }

    private anyHero(): DemoHero {
        return this.heroes[Math.floor(this.rng() * this.heroes.length)];
    }

    /** A spot `along` (-1 to 1) one of the four walls, and the way into the yard from it. */
    private wall(side: number, along: number): { at: Vec; angle: number } {
        const a = (side * Math.PI) / 2;
        const reach = this.half - 6;
        const nx = Math.round(Math.cos(a));
        const ny = Math.round(Math.sin(a));
        return { at: { x: this.centre.x + nx * reach - ny * along * reach, y: this.centre.y + ny * reach + nx * along * reach }, angle: a + Math.PI };
    }

    /** One arrow at one hero, told by a line from its slit. Half of them aim at where the hero is going. */
    arrow(side: number, mark: DemoHero): void {
        const { at } = this.wall(side, (this.rng() - 0.5) * 1.5);
        const lead = this.rng() < 0.5 ? 0.7 * (ARROW_WARNING + dist(at, mark) / ARROW_SPEED) : 0;
        this.slits.push({ at, angle: Math.atan2(mark.y + mark.vy * lead - at.y, mark.x + mark.vx * lead - at.x), age: 0 });
    }

    /** Four in a row, straight across, with room to stand between them. */
    volley(side: number, mark: Vec): void {
        const probe = this.wall(side, 0);
        const across = probe.at.x === this.centre.x ? mark.x - this.centre.x : mark.y - this.centre.y;
        for (let i = 0; i < 4; i++) {
            const want = (across + (i - 1.5) * 78) / (this.half - 6);
            if (Math.abs(want) > 0.95) continue;
            const { at, angle } = this.wall(side, probe.at.x === this.centre.x ? want * -Math.sin(probe.angle + Math.PI) : want * Math.cos(probe.angle + Math.PI));
            this.slits.push({ at, angle, age: 0 });
        }
    }

    /** Darkness thrown over the wall: a circle on the floor says where it comes down. */
    lob(at: Vec, warning = 1.25): void {
        const spot = { x: at.x, y: at.y };
        this.pushIn(spot, 30);
        const strike = this.strike({ kind: 'circle', ...spot, r: 46 }, warning, {
            light: true,
            damage: 3,
            color: DARK,
            onLand: () => this.burst(spot, DARK, 52, 9, 0.4),
        });
        this.orbs.push({ at: spot, strike, lean: this.rng() < 0.5 ? -1 : 1 });
    }

    // --- His attacks --------------------------------------------------------------

    /** One big attack, however many shapes it takes to draw. A clean miss goes on the tally. */
    big(shapes: readonly Shape[], windup: number, opts: { damage?: number; onLand?: () => void; onDone?: (touched: boolean) => void } = {}): Strike[] {
        let left = shapes.length;
        let touched = false;
        this.weave(windup);
        return shapes.map((shape, i) =>
            this.strike(shape, windup, {
                damage: opts.damage ?? 12,
                from: this.jailor,
                onLand: i === 0 ? opts.onLand : undefined,
                onDone: (t) => {
                    touched ||= t;
                    if (--left > 0) return;
                    this.judge(touched);
                    opts.onDone?.(touched);
                },
            }),
        );
    }

    /**
     * The walls help him: a light shot comes down with every big attack, on or across the ground someone is running
     * to. Taking it is the price of the way out.
     */
    private weave(windup: number): void {
        if (this.fire < 0.3) return;
        const n = this.woven++;
        const mark = this.heroes[n % this.heroes.length];
        // By then the hero has picked a way out, as a player would have.
        const settle = 0.3;
        this.after(settle, () => {
            if (n % 2 === 0) this.lob(mark.goal ?? mark, Math.max(0.9, windup - settle + 0.05));
            else this.arrow(Math.floor(this.rng() * 4), mark);
        });
    }

    private judge(touched: boolean): void {
        if (!this.counting || this.paying) return;
        if (touched) {
            this.say(this.jailor, 'landed', '#9ca3af', 14);
            return;
        }
        this.tally++;
        this.tallyFlash = 0.8;
        this.say(this.jailor, 'missed: one mark', IRON, 16, 1.4);
        if (this.tally >= TALLY_FULL) this.payUp();
    }

    /** Five marks: every slit fires, and the wall is wiped. Light hits, but a lot of them. */
    private payUp(): void {
        this.paying = true;
        this.status = 'Five marks: every slit fires, then he starts again';
        for (let n = 0; n < 5; n++) this.after(0.6 + n * 0.55, () => this.volley(n % 4, this.anyHero()));
        this.after(3.6, () => {
            this.tally = 0;
            this.paying = false;
        });
    }

    *slam(mark: DemoHero, r = 70, windup = 1.25): Script {
        this.big([{ kind: 'circle', x: mark.x, y: mark.y, r }], windup);
        yield windup + 0.3;
    }

    /** Chain a hero to the floor. `hits` is how much the stake takes: less when they are alone with it. */
    *shackle(hero: DemoHero, seconds = ROUND, hits = this.heroes.length > 1 ? 16 : 9): Script {
        this.status = 'The shackle: three tiles of chain, for one round';
        this.strike({ kind: 'circle', x: hero.x, y: hero.y, r: 26 }, 0.8, {
            damage: 0,
            color: IRON,
            track: (s) => Object.assign(s.shape, { x: hero.x, y: hero.y }),
            onLand: () => {
                const anchor = { x: hero.x, y: hero.y };
                hero.leash = { ...anchor, length: LEASH };
                hero.goal = { ...anchor };
                this.ring(anchor, LEASH, IRON);
                const stake = this.addFoe(anchor, CONCEPT_SPRITES.stake, { r: 13, maxHp: hits, ring: '#c4cad4', ghost: true });
                this.chains.push({ hero, anchor, left: seconds, total: seconds, stake });
            },
        });
        yield 1.2;
    }

    protected chainOf(hero: DemoHero): Chain | undefined {
        return this.chains.find((c) => c.hero === hero);
    }

    protected unchain(chain: Chain): void {
        const i = this.chains.indexOf(chain);
        if (i < 0) return;
        this.chains.splice(i, 1);
        chain.hero.leash = null;
        this.burst(chain.stake, '#c4cad4', 46);
        this.removeFoe(chain.stake);
    }

    /** A slam on every chained hero at once: with two chains out, nobody's gap may be someone else's hit. */
    *slamChained(windup = 1.4): Script {
        this.big(this.chains.map(({ hero }) => ({ kind: 'circle', x: hero.x, y: hero.y, r: 62 })), windup);
        yield windup + 0.5;
    }

    /** One of the four big attacks made for someone on a chain. Each covers part of their circle, never all of it. */
    *chainAttack(hero: DemoHero, kind: number): Script {
        const { jailor } = this;
        const at = hero.leash ?? hero;
        const shapes: Shape[][] = [
            [{ kind: 'circle', x: hero.x, y: hero.y, r: 66 }],
            [this.lane(jailor, at, 96)],
            [{ kind: 'ring', x: at.x, y: at.y, r0: 62, r1: LEASH + 30 }],
            [-74, 74].map((dy) => ({ kind: 'lane', x0: at.x - 190, y0: at.y + dy, x1: at.x + 190, y1: at.y + dy, w: 88 })),
        ];
        const windup = [1.35, 1.45, 1.55, 1.55][kind];
        this.big(shapes[kind], windup);
        yield windup + 0.45;
    }

    /** A strip from `from`, through `to`, as far as the walls. */
    private lane(from: Vec, to: Vec, w: number): Shape & { kind: 'lane' } {
        const a = Math.atan2(to.y - from.y, to.x - from.x);
        const reach = this.half - 34;
        const far = [Math.cos(a), Math.sin(a)].map((d, i) => {
            const c = i ? this.centre.y : this.centre.x;
            const p = i ? from.y : from.x;
            return Math.abs(d) < 1e-6 ? Infinity : (d > 0 ? c + reach - p : c - reach - p) / d;
        });
        const go = Math.max(60, Math.min(...far));
        return { kind: 'lane', x0: from.x, y0: from.y, x1: from.x + Math.cos(a) * go, y1: from.y + Math.sin(a) * go, w };
    }

    /** He runs through someone. A tight chain across his way brings him down. */
    *rush(mark: DemoHero, windup = 1.8): Script {
        const { jailor } = this;
        this.status = 'He lowers his head: he is about to charge';
        const chain = this.chainOf(mark);
        // Stand off to one side of the stake first, so that his line passes beside it.
        if (chain) {
            const a = Math.atan2(chain.anchor.y - jailor.y, chain.anchor.x - jailor.x) + Math.PI / 2;
            const [one, other] = [46, -46].map((d) => ({ x: chain.anchor.x + Math.cos(a) * d, y: chain.anchor.y + Math.sin(a) * d }));
            mark.goal = dist(one, this.centre) < dist(other, this.centre) ? one : other;
            this.goalIn = 1;
            yield 0.8;
        }
        const lane = this.lane(jailor, mark, 60);
        const to = { x: lane.x1, y: lane.y1 };
        const travel = dist(jailor, to) / 360;
        this.charge = { from: { x: jailor.x, y: jailor.y }, to, strike: null, running: false };
        this.charge.strike = this.big([lane], windup, { onLand: () => this.charge && (this.charge.running = true) })[0];
        this.charge.strike.quiet = true;
        this.charge.strike.active = travel;
        yield windup;
        while (this.charge?.running) yield 0;
        if (this.downFor > 0) yield this.downFor + 0.6;
        else yield 0.8;
    }

    private stepCharge(dt: number): void {
        const { charge, jailor } = this;
        if (!charge?.running) return;
        const arrived = this.moveFoe(jailor, charge.to, 360, dt);
        for (const { hero, anchor } of this.chains) {
            const cross = nearestOnSegment(jailor.x, jailor.y, anchor.x, anchor.y, hero.x, hero.y);
            if (dist(cross, jailor) > 14 || dist(cross, anchor) < 10 || dist(cross, hero) < 14 || dist(hero, anchor) < LEASH * 0.85) continue;
            this.trip(charge.strike);
            return;
        }
        if (!arrived) return;
        this.charge = null;
        this.ring(jailor, 70, '#ff4d3d');
        this.burst(jailor, '#c4cad4', 50);
    }

    private trip(strike: Strike | null): void {
        const { jailor } = this;
        if (strike) {
            const i = this.strikes.indexOf(strike);
            if (i >= 0) this.strikes.splice(i, 1);
        }
        this.charge = null;
        this.downFor = 4;
        this.status = 'Tripped: four seconds on the floor, double damage';
        this.say(jailor, 'TRIPPED', '#ffe08a', 24, 1.6);
        this.burst(jailor, IRON, 80, 18);
        this.hurtFoe(jailor, 20, '');
    }

    /**
     * The bell tolls: he walks to the middle, the three lines and the rings light up, then two thirds and every other
     * ring of the last one are marked together, and hit together. `near` leaves the first ring round him safe,
     * otherwise the second.
     */
    *bell(safe: number, near: boolean, windup = 2.6): Script {
        this.status = 'The bell tolls: he walks to the middle';
        yield* this.walkTo(this.centre, 170);
        this.lines = 1;
        this.status = 'Three thirds, and rings round him';
        this.ring(this.centre, 120, IRON, 0.8);
        yield 1.1;
        this.toll(safe, near, windup);
        yield windup + 0.35;
        this.lines = 0;
    }

    /** The second toll of the last phase: another third, the other ring, straight after the first. */
    *doubleBell(safe: number, near: boolean): Script {
        yield* this.bell(safe, near);
        this.lines = 1;
        this.toll((safe + 1) % 3, !near, 2.4);
        yield 2.75;
        this.lines = 0;
    }

    /** Edges of the rings round him, in px. */
    static readonly RINGS = [0, 95, 185, 275, 365, 640];

    private toll(safe: number, near: boolean, windup: number): void {
        this.status = 'All of it is marked at once: find your third and your ring';
        const { x, y } = this.centre;
        const half = Math.PI / 3 - 0.015;
        const shapes: Shape[] = [0, 1, 2].filter((i) => i !== safe).map((i) => ({ kind: 'cone', x, y, angle: this.middleOf(i), half, range: 640 }));
        const R = JailorArena.RINGS;
        const angle = this.middleOf(safe);
        if (near) shapes.push({ kind: 'cone', x, y, angle, half, range: R[1] }, { kind: 'cone', x, y, angle, half, from: R[2], range: R[3] }, { kind: 'cone', x, y, angle, half, from: R[4], range: R[5] });
        else shapes.push({ kind: 'cone', x, y, angle, half, range: R[2] }, { kind: 'cone', x, y, angle, half, from: R[3], range: R[4] });
        this.big(shapes, windup, { onLand: () => this.burst(this.centre, IRON, 160, 26) });
        this.goalIn = 0;
    }

    /** Four posts rise, and everyone's chain is in his hands from now on. */
    takeReins(): void {
        this.reins = { length: 260, reeling: false };
        for (const chain of [...this.chains]) this.unchain(chain);
        const mid = Math.round(this.centre.x / TILE);
        for (const [c, r] of [[-3, -3], [2, -3], [-3, 2], [2, 2]]) {
            this.setTerrain(mid + c, mid + r, TerrainType.Rock);
            const at = { x: (mid + c + 0.5) * TILE, y: (mid + r + 0.5) * TILE };
            this.posts.push(at);
            this.burst(at, '#c4cad4', 40);
        }
    }

    /** The post a hero's chain has caught on, if any. */
    protected snag(at: Vec): Vec | null {
        const { jailor } = this;
        for (const post of this.posts) {
            const p = nearestOnSegment(post.x, post.y, jailor.x, jailor.y, at.x, at.y);
            if (dist(p, post) < 19 && dist(at, jailor) > dist(post, jailor)) return post;
        }
        return null;
    }

    *reel(): Script {
        if (!this.reins) return;
        this.status = 'He reels everyone in: get a post between you and him';
        this.reins.reeling = true;
        yield 3.2;
        this.big([{ kind: 'circle', x: this.jailor.x, y: this.jailor.y, r: 138 }], 1.8, { onLand: () => this.burst(this.jailor, IRON, 140, 22) });
        this.reins.reeling = false;
        yield 2.2;
    }

    private stepReins(dt: number): void {
        const { reins, jailor } = this;
        if (!reins) return;
        for (const h of this.heroes) {
            const caught = this.snag(h);
            const length = h.leash?.length ?? reins.length;
            const next = reins.reeling ? (caught ? length : Math.max(92, length - 58 * dt)) : Math.min(reins.length, length + 200 * dt);
            h.leash = { x: jailor.x, y: jailor.y, length: next };
        }
    }

    *walkTo(to: Vec, speed = JAILOR_SPEED): Script {
        while (!this.moveFoe(this.jailor, to, speed, DEMO_STEP)) yield 0;
    }

    /** Walk after the nearest hero for a while. */
    *stalk(seconds: number): Script {
        for (let t = 0; t < seconds; t += DEMO_STEP) {
            const near = this.nearestHero(this.jailor);
            if (dist(near, this.jailor) > 120) this.moveFoe(this.jailor, near, JAILOR_SPEED, DEMO_STEP);
            yield 0;
        }
    }

    /** He does not like company: stay close and the keys come round. Light, but it shoves. */
    private stepKeys(dt: number): void {
        if (this.swing !== null && (this.swing += dt) > 0.35) this.swing = null;
        this.keysIn -= dt;
        if (!this.keys || this.downFor > 0 || this.charge || this.lines) return;
        this.closeFor = this.heroes.some((h) => dist(h, this.jailor) < KEYS_REACH) ? this.closeFor + dt : 0;
        if (this.closeFor < 0.6 || this.keysIn > 0) return;
        this.keysIn = 3.4;
        const { jailor } = this;
        this.strike({ kind: 'circle', x: jailor.x, y: jailor.y, r: KEYS_REACH }, 0.85, {
            light: true,
            damage: 3,
            color: IRON,
            from: jailor,
            quiet: true,
            track: (s) => Object.assign(s.shape, { x: jailor.x, y: jailor.y }),
            onLand: () => (this.swing = 0),
            onHit: (h) => {
                const d = Math.max(1, dist(h, jailor));
                Object.assign(h, this.walk(h, h, ((h.x - jailor.x) / d) * 34, ((h.y - jailor.y) / d) * 34));
            },
        });
    }

    // --- Cell rats ------------------------------------------------------------------

    /** Open the grates in one wall. */
    releaseRats(count: number, side: number): void {
        this.status = 'He opens the grates: cell rats';
        for (let i = 0; i < count; i++) {
            const { at } = this.wall(side, ((i + 0.5) / count - 0.5) * 1.2);
            this.pushIn(at, 14);
            const foe = this.addFoe(at, CONCEPT_SPRITES.rat, { r: 12, maxHp: 4, ring: '#a78bfa', showBar: false });
            this.rats.push({ foe, side: (i / count) * Math.PI * 2, bite: null, rest: 0.2 * i });
        }
    }

    private stepRats(dt: number): void {
        for (let i = this.rats.length - 1; i >= 0; i--) {
            const rat = this.rats[i];
            const { foe } = rat;
            if (foe.hp <= 0) {
                this.burst(foe, '#6d3fc4', 26, 8, 0.4);
                this.removeFoe(foe);
                this.rats.splice(i, 1);
                continue;
            }
            this.pushIn(foe, 12);
            rat.rest -= dt;
            if (rat.bite) {
                const { bite } = rat;
                bite.age += dt;
                if (!bite.done && bite.age >= RAT_WINDUP) {
                    bite.done = true;
                    if (dist(foe, bite.hero) < RAT_REACH + 16 && !this.saved(bite.hero, foe)) this.hurtHero(bite.hero, 1, true, true);
                }
                if (bite.age > RAT_WINDUP + RAT_SNAP) {
                    rat.bite = null;
                    rat.rest = 1.3;
                }
                continue;
            }
            // Chained heroes first: they cannot run.
            const prey = this.chains[0]?.hero ?? this.nearestHero(foe);
            const d = dist(foe, prey);
            if (d < RAT_REACH) {
                if (rat.rest <= 0) rat.bite = { hero: prey, age: 0, done: false };
                continue;
            }
            this.moveFoe(foe, { x: prey.x + Math.cos(rat.side) * 26, y: prey.y + Math.sin(rat.side) * 26 }, RAT_SPEED, dt);
        }
    }

    // --- Heroes -----------------------------------------------------------------------

    /** Heroes hit what is nearest and most pressing. Override to have them do something in particular. */
    protected target(hero: DemoHero): DemoFoe {
        const rat = this.rats.map((r) => r.foe).filter((f) => dist(f, hero) < 150).sort((a, b) => dist(a, hero) - dist(b, hero))[0];
        if (rat) return rat;
        const friend = this.chains.find((c) => c.hero !== hero && c.left > 3 && c.total - c.left > 1 && this.frees(c));
        return friend?.stake ?? this.jailor;
    }

    /** Whether friends go for this chain's stake, or leave it for the trip. */
    protected frees(_chain: Chain): boolean {
        return false;
    }

    /** Where this hero would like to stand, as a cost. */
    private stand(hero: DemoHero, x: number, y: number): number {
        const at = { x, y };
        const { jailor } = this;
        let cost = dist(hero, at) * 0.35;
        const want = this.downFor > 0 ? 74 : hero.brave ? 92 : 165;
        cost += Math.abs(dist(at, jailor) - want) * 0.5;
        for (const s of this.strikes) if (!hero.stands && !s.light && !s.landed && s.damage > 0 && depthInside(s.shape, x, y, 20) > 0) cost += 500;
        if (this.slowed !== null && this.thirdAt(at) === this.slowed) cost += 130;
        if (this.nextSlowed !== null && this.thirdAt(at) === this.nextSlowed) cost += 90;
        for (const h of this.heroes) if (h !== hero) cost += Math.max(0, 90 - dist(h, at));
        if (hero.leash && dist(hero.leash, at) > hero.leash.length - 8) cost += 1000;
        if (this.reins?.reeling && !this.snag(at)) cost += 220;
        return cost;
    }

    private stepGoals(dt: number): void {
        if (this.charge && !this.charge.running) {
            for (const { hero, anchor } of this.chains) this.stretch(hero, anchor);
            return;
        }
        if ((this.goalIn -= dt) > 0) return;
        this.goalIn = 0.25;
        const edge = (this.closing?.to ?? this.half) - 28;
        for (const hero of this.heroes) {
            const chained = this.chainOf(hero);
            let best = hero.goal ?? hero;
            const { x, y } = this.centre;
            const inside = Math.max(Math.abs(best.x - x), Math.abs(best.y - y)) <= edge;
            let bestCost = inside && !this.blocked(best.x, best.y) ? this.stand(hero, best.x, best.y) - 35 : Infinity;
            for (let gx = -edge; gx <= edge + 1; gx += edge / 7) {
                for (let gy = -edge; gy <= edge + 1; gy += edge / 7) {
                    if (chained && Math.hypot(x + gx - chained.anchor.x, y + gy - chained.anchor.y) > LEASH) continue;
                    if (this.blocked(x + gx, y + gy)) continue;
                    const cost = this.stand(hero, x + gx, y + gy);
                    if (cost < bestCost) {
                        bestCost = cost;
                        best = { x: x + gx, y: y + gy };
                    }
                }
            }
            hero.goal = { x: best.x, y: best.y };
        }
    }

    /** Pull the chain tight across the line of his charge: out on the far side of it from the stake. */
    private stretch(hero: DemoHero, anchor: Vec): void {
        const { charge } = this;
        if (!charge) return;
        const a = Math.atan2(charge.to.y - charge.from.y, charge.to.x - charge.from.x);
        const n = { x: -Math.sin(a), y: Math.cos(a) };
        const off = (anchor.x - charge.from.x) * n.x + (anchor.y - charge.from.y) * n.y;
        const along = clamp(((anchor.x - charge.from.x) * Math.cos(a) + (anchor.y - charge.from.y) * Math.sin(a)) / dist(charge.from, charge.to), 0, 1);
        // Too far to the side, or he starts or stops short of it: just stay out of his way.
        if (Math.abs(off) > LEASH - 52 || along < 0.1 || along > 0.95) return;
        const side = Math.abs(off) > 3 ? -Math.sign(off) : Math.sign((hero.x - anchor.x) * n.x + (hero.y - anchor.y) * n.y) || 1;
        hero.goal = { x: anchor.x + n.x * side * (LEASH - 2), y: anchor.y + n.y * side * (LEASH - 2) };
    }

    // --- The clock ----------------------------------------------------------------------

    override update(dt: number, _input: DemoInput): void {
        this.wait -= dt;
        while (this.wait <= 0) {
            const { value, done } = this.play.next();
            if (done) {
                this.wait = Infinity;
                break;
            }
            this.wait = Math.max(value, 1e-6);
        }
        this.downFor = Math.max(0, this.downFor - dt);
        this.tallyFlash = Math.max(0, this.tallyFlash - dt);
        this.stepWalls(dt);
        this.stepCharge(dt);
        this.stepReins(dt);
        this.stepFire(dt);
        this.stepKeys(dt);
        this.stepRats(dt);
        for (const chain of [...this.chains]) {
            chain.left -= dt;
            if (chain.left <= 0 || chain.stake.hp <= 0) this.unchain(chain);
        }
        this.stepGoals(dt);
        for (const h of this.heroes) {
            if (this.closing) this.pushIn(h, 16);
            const at = this.target(h);
            const slow = this.slowed !== null && this.thirdAt(h) === this.slowed ? 1 / SLOW : 1;
            const small = at.r <= 13;
            this.fireAt(h, at, dt, { every: (small ? 0.8 : this.downFor > 0 ? 0.7 : 1.5) * slow, damage: small ? 4 : this.downFor > 0 ? 6 : 3 });
        }
        this.arena = this.open;
    }

    // --- Looks ----------------------------------------------------------------------------

    override paintUnder(p: Painter): void {
        const { ctx } = p;
        const { x, y, w, h } = this.open;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, w, h);
        ctx.clip();
        // Flagstones over plain ground: grey enough for red, violet and pale to each stand out.
        p.rect(x, y, w, h, 'rgba(52,54,68,0.8)');
        ctx.strokeStyle = 'rgba(0,0,0,0.28)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let r = 0; r * 2 * TILE < this.height; r++) {
            const top = r * 2 * TILE;
            ctx.moveTo(0, top);
            ctx.lineTo(this.width, top);
            for (let c = (r % 2) * TILE; c < this.width; c += 2 * TILE) {
                ctx.moveTo(c, top);
                ctx.lineTo(c, top + 2 * TILE);
            }
        }
        ctx.stroke();
        for (const post of this.posts) {
            p.rect(post.x - 19, post.y - 19, 38, 38, '#3b3f46', '#12141a', 7, 3);
            p.disc(post, 11, '#7d8592', '#22262d', 3);
        }
        if (this.slowed !== null) this.paintSlow(p, this.slowed, 1);
        if (this.nextSlowed !== null) this.paintSlow(p, this.nextSlowed, 0.35 + 0.25 * Math.sin(this.time * 9));
        if (this.slowed !== null || this.nextSlowed !== null || this.lines) {
            const strong = this.lines > 0;
            for (let i = 0; i < 3; i++) {
                const a = this.turn + (i * Math.PI * 2) / 3;
                p.line(this.centre, { x: this.centre.x + Math.cos(a) * 900, y: this.centre.y + Math.sin(a) * 900 }, strong ? 'rgba(255,180,77,0.95)' : 'rgba(200,206,216,0.3)', strong ? 5 : 2, strong ? [] : [10, 9]);
            }
            if (strong) for (const r of JailorArena.RINGS.slice(1, -1)) p.limit(this.centre, r, IRON, { alpha: 0.55 });
        }
        ctx.restore();
        for (const { hero, anchor, left, total } of this.chains) {
            const pull = clamp(dist(hero, anchor) / LEASH, 0, 1);
            p.limit(anchor, LEASH, IRON, { fill: 0.07, alpha: 0.9 });
            if (pull > 0.85 && this.charge) p.line(anchor, hero, 'rgba(255,224,138,0.55)', 12);
            p.chain(anchor, hero, { sag: (1 - pull) * 26 });
            p.clock({ x: anchor.x, y: anchor.y - 26 }, 9, left / total, IRON);
        }
        if (this.reins) {
            for (const hero of this.heroes) {
                const caught = this.snag(hero);
                const length = hero.leash?.length ?? this.reins.length;
                if (this.reins.reeling) p.limit(this.jailor, length, caught ? '#4ade80' : IRON, { alpha: 0.5 });
                p.chain(this.jailor, hero, { sag: caught ? 0 : (1 - clamp(dist(hero, this.jailor) / length, 0, 1)) * 30 });
            }
        }
        for (const s of this.slits) {
            const k = s.age / ARROW_WARNING;
            p.line(s.at, { x: s.at.x + Math.cos(s.angle) * this.half * 2.4, y: s.at.y + Math.sin(s.angle) * this.half * 2.4 }, `rgba(219,228,240,${0.1 + 0.3 * k})`, 1.5, [4, 6]);
        }
    }

    private paintSlow(p: Painter, third: number, alpha: number): void {
        const { ctx } = p;
        const angle = this.middleOf(third);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.moveTo(this.centre.x, this.centre.y);
        ctx.arc(this.centre.x, this.centre.y, 900, angle - Math.PI / 3, angle + Math.PI / 3);
        ctx.closePath();
        ctx.fillStyle = 'rgba(96,150,255,0.24)';
        ctx.fill();
        // A clock whose hands barely move.
        const r = this.half * 0.62;
        const c = { x: this.centre.x + Math.cos(angle) * r, y: this.centre.y + Math.sin(angle) * r };
        const size = Math.min(54, this.half * 0.2);
        p.limit(c, size, SLOW_BLUE, { alpha: 0.75, dash: [2, 9], width: 3 });
        const a = this.time * 0.6 - Math.PI / 2;
        p.line(c, { x: c.x + Math.cos(a) * size * 0.8, y: c.y + Math.sin(a) * size * 0.8 }, 'rgba(169,200,255,0.8)', 3);
        p.line(c, { x: c.x + Math.cos(a / 12) * size * 0.5, y: c.y + Math.sin(a / 12) * size * 0.5 }, 'rgba(169,200,255,0.8)', 4);
        ctx.restore();
    }

    override paintOver(p: Painter): void {
        this.paintWalls(p);
        for (const { at, strike, lean } of this.orbs) {
            const k = clamp(strike.age / strike.windup, 0, 1);
            const high = (1 - k) * 300;
            const orb = { x: at.x + lean * high * 0.35, y: at.y - high };
            p.line({ x: orb.x + lean * 14, y: orb.y - 40 }, orb, 'rgba(177,140,255,0.35)', 8);
            p.disc(orb, 9, '#1b0f33', DARK, 3);
        }
        for (const { foe, bite } of this.rats) {
            if (!bite) continue;
            const on = { x: lerp(foe.x, bite.hero.x, 0.7), y: lerp(foe.y, bite.hero.y, 0.7) };
            const { k, fade } = ratBiteAt(bite.age);
            paintRatBite(p, on, k, fade);
        }
        if (this.swing !== null) {
            const a = -Math.PI / 2 + (this.swing / 0.35) * Math.PI * 2;
            const { ctx } = p;
            ctx.save();
            ctx.beginPath();
            ctx.arc(this.jailor.x, this.jailor.y, KEYS_REACH - 12, a - 1.5, a);
            ctx.lineWidth = 20;
            ctx.strokeStyle = 'rgba(255,180,77,0.35)';
            ctx.stroke();
            ctx.restore();
            const end = { x: this.jailor.x + Math.cos(a) * (KEYS_REACH - 12), y: this.jailor.y + Math.sin(a) * (KEYS_REACH - 12) };
            p.chain(this.jailor, end);
            p.disc(end, 9, 'rgba(0,0,0,0)', IRON, 4);
            for (const d of [-0.5, 0, 0.5]) p.line(end, { x: end.x + Math.cos(a + d) * 20, y: end.y + Math.sin(a + d) * 20 }, IRON, 4);
        }
        for (const h of this.heroes) {
            const caught = this.reins && this.snag(h);
            if (caught && this.reins?.reeling) p.text(caught.x, caught.y - 30, 'Caught', { size: 14, color: '#86efac' });
        }
        if (this.downFor <= 0) return;
        for (let i = 0; i < 3; i++) {
            const a = this.time * 4 + (i * Math.PI * 2) / 3;
            p.disc({ x: this.jailor.x + Math.cos(a) * 24, y: this.jailor.y - 40 + Math.sin(a) * 7 }, 4, '#ffe08a');
        }
    }

    /** Bars on all four sides, the dark behind them while they move, lit slits, and his tally. */
    private paintWalls(p: Painter): void {
        const { x, y, w, h } = this.open;
        if (this.closing) {
            const from = this.closing.from;
            const o = { x: this.centre.x - from, y: this.centre.y - from, s: from * 2 };
            const shade = 'rgba(12,9,18,0.86)';
            p.rect(o.x, o.y, o.s, y - o.y, shade);
            p.rect(o.x, y + h, o.s, y - o.y, shade);
            p.rect(o.x, y, x - o.x, h, shade);
            p.rect(x + w, y, x - o.x, h, shade);
        }
        for (const [bx, by, bw, bh] of [[x, y - 7, w, 8], [x, y + h - 1, w, 8], [x - 7, y, 8, h], [x + w - 1, y, 8, h]]) p.bars(bx, by, bw, bh);
        if (this.closing) p.rect(x - 3, y - 3, w + 6, h + 6, 'rgba(0,0,0,0)', `rgba(255,120,60,${0.5 + 0.4 * Math.sin(this.time * 12)})`, 0, 3);
        for (const s of this.slits) p.disc(s.at, 4 + 5 * (s.age / ARROW_WARNING), `rgba(255,214,150,${0.35 + 0.6 * (s.age / ARROW_WARNING)})`);
        if (!this.counting) return;
        const at = { x: x + w - 96, y: y - 22 };
        p.rect(at.x - 14, at.y - 17, 96, 34, 'rgba(10,8,14,0.75)', this.tallyFlash > 0 ? IRON : 'rgba(255,255,255,0.18)', 5, 2);
        for (let i = 0; i < this.tally; i++) {
            const color = this.tallyFlash > 0 && i === this.tally - 1 ? '#ffe08a' : '#f3f4f6';
            if (i < 4) p.line({ x: at.x + i * 15, y: at.y - 10 }, { x: at.x + i * 15 + 1, y: at.y + 10 }, color, 4);
            else p.line({ x: at.x - 8, y: at.y + 8 }, { x: at.x + 56, y: at.y - 8 }, color, 4);
        }
        if (this.tally === 0) p.text(at.x + 34, at.y, 'no misses', { size: 12, color: '#9ca3af' });
    }
}

/** How shut the teeth are, and how solid, `age` seconds into a bite. They hang open, then meet all at once. */
export function ratBiteAt(age: number): { k: number; fade: number } {
    if (age < RAT_WINDUP - 0.07) return { k: 0.12 * Math.sin(age * 20), fade: clamp(age / 0.2, 0, 1) * 0.85 };
    if (age < RAT_WINDUP) return { k: (age - (RAT_WINDUP - 0.07)) / 0.07, fade: 1 };
    return { k: 1, fade: clamp(1 - (age - RAT_WINDUP) / RAT_SNAP, 0, 1) };
}

export const RAT_BITE_SECONDS = RAT_WINDUP + RAT_SNAP;
