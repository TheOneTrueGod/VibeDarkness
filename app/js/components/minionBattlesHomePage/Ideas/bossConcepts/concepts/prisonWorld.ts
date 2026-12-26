/**
 * The prison before the Jailor, as one sketch its mission demos are cut from: an Iron Warden with a small version of
 * the Jailor's chain, husks, cell rats, arrow slits, floor plates and rings that shut on a foot. A demo subclasses
 * {@link PrisonWorld}, lays out a room and scripts what happens in `script()`.
 *
 * As in the Jailor's fight, big attacks are red and can always be walked out of; light ones are pale and only cost a
 * little. Everything the walls shoot hits rats as well.
 */
import { UNIT_SPRITE_URLS } from '../../../../../games/minion_battles/game/units/unit_defs/unitSprites';
import type { TerrainArray } from '../../../../../games/minion_battles/terrain/mapTools';
import { CONCEPT_SPRITES } from '../conceptSprites';
import { DEMO_STEP, DemoWorld, TILE, type DemoFoe, type DemoHero, type DemoInput, type Rect, type Strike } from '../demo/demoWorld';
import type { Painter } from '../demo/painter';
import { clamp, depthInside, dist, type Shape, type Vec } from '../demo/shapes';
import { own } from '../demo/rooms';
import { IRON, LEASH, RAT_BITE_SECONDS, paintRatBite, ratBiteAt, type Script } from './jailorArena';

const STEEL = '#dbe4f0';
const PORTRAITS = ['warrior', 'ranger'];

const WARDEN_SPEED = 40;
/** Three quarters of the Jailor's reach and two thirds of his damage. */
const WARDEN_DAMAGE = 8;

const HUSK_SPEED = 40;
const HUSK_REACH = 74;

const RAT_SPEED = 72;
const RAT_REACH = 36;
const RAT_WINDUP = 0.55;

const ARROW_SPEED = 260;
const ARROW_WARNING = 0.75;
/** From a foot on a plate to the arrows: long enough to walk out of the row. */
const PLATE_WARNING = 1;
const PLATE_REARM = 3;

/** How far heroes look for a better place to stand, and how finely. */
const LOOK = 200;
const LOOK_STEP = 25;

interface Link {
    hero: DemoHero;
    anchor: Vec;
    left: number;
    total: number;
    stake: DemoFoe;
}

interface Husk {
    foe: DemoFoe;
    awake: boolean;
    rest: number;
}

interface Rat {
    foe: DemoFoe;
    /** Which side of its prey it runs to, so a pack spreads out. */
    side: number;
    bite: { hero: DemoHero; age: number; done: boolean } | null;
    rest: number;
}

/** An arrow about to leave its slit. */
interface Slit {
    at: Vec;
    angle: number;
    age: number;
    warning: number;
}

interface Plate {
    at: Vec;
    /** Where its arrows come out. */
    slits: readonly { at: Vec; angle: number }[];
    /** Seconds until it can be pressed again. */
    rearm: number;
}

/** What the first-time tutorial says while the game stands still. */
interface Lesson {
    lines: readonly string[];
    at: Vec;
    left: number;
}

export class PrisonWorld extends DemoWorld {
    protected warden: DemoFoe | null = null;
    protected readonly links: Link[] = [];
    protected readonly husks: Husk[] = [];
    protected readonly rats: Rat[] = [];
    protected readonly slits: Slit[] = [];
    protected readonly plates: Plate[] = [];
    /** Iron rings in the floor that shut on the first foot. */
    protected readonly rings: Vec[] = [];
    /** Where a hero is headed, one leg at a time, for demos about walking. Without it they mind the Warden instead. */
    private readonly routes = new Map<DemoHero, Vec[]>();
    /** Chained heroes hit their stake, and friends help. */
    protected breaking = false;
    /** Where the floor is laid with flagstones. */
    protected paved: readonly Rect[] = [];
    private lesson: Lesson | null = null;
    private readonly play: Script;
    private wait = 0;
    private goalIn = 0;

    constructor(terrain: TerrainArray, seed?: number) {
        super(own(terrain), seed);
        this.hazards.push((x, y) => this.underfoot(x, y));
        this.play = this.script();
    }

    /** What happens, one line at a time. */
    protected *script(): Script {
        yield 1;
    }

    protected addParty(players: number, at: readonly Vec[]): void {
        for (let i = 0; i < players; i++) this.arm(this.addHero(at[i % at.length], PORTRAITS[i % PORTRAITS.length]));
    }

    protected addWarden(at: Vec, name = 'Iron Warden'): DemoFoe {
        this.warden = this.addFoe(at, UNIT_SPRITE_URLS.iron_warden, { name, r: 26, maxHp: 100 + 50 * Math.max(1, this.heroes.length), speed: WARDEN_SPEED });
        return this.warden;
    }

    /** Send a hero somewhere. Round corners, name each one: heroes only walk towards what they can see. */
    protected send(hero: DemoHero, ...route: Vec[]): void {
        this.routes.set(hero, route);
        this.goalIn = 0;
    }

    /** Back to minding the Warden. */
    protected dismiss(...heroes: readonly DemoHero[]): void {
        for (const h of heroes) this.routes.delete(h);
    }

    /** Stop everything and show the tutorial, as the game does for the player it is about. */
    protected teach(at: Vec, lines: readonly string[], seconds = 5): void {
        this.fx.length = 0;
        this.lesson = { at: { x: at.x, y: at.y }, lines, left: seconds };
    }

    override step(dt: number, input?: DemoInput): void {
        if (this.lesson && (this.lesson.left -= dt) > 0) return;
        this.lesson = null;
        super.step(dt, input);
    }

    // --- The Warden ---------------------------------------------------------------

    private big(shape: Shape, windup: number, opts: Parameters<DemoWorld['strike']>[2] = {}): Strike {
        return this.strike(shape, windup, { damage: WARDEN_DAMAGE, from: this.warden ?? undefined, ...opts });
    }

    /** Walk after the nearest hero for a while. */
    protected *stalk(seconds: number): Script {
        for (let t = 0; t < seconds; t += DEMO_STEP) {
            const { warden } = this;
            if (warden) {
                const near = this.nearestHero(warden);
                if (dist(near, warden) > 130) this.moveFoe(warden, near, WARDEN_SPEED, DEMO_STEP);
            }
            yield 0;
        }
    }

    protected *until(done: () => boolean, atMost: number): Script {
        for (let t = 0; t < atMost && !done(); t += DEMO_STEP) yield 0;
    }

    /** A circle that follows a hero and becomes a chain. */
    protected *shackle(hero: DemoHero, seconds = 6): Script {
        this.strike({ kind: 'circle', x: hero.x, y: hero.y, r: 26 }, 1, {
            damage: 0,
            color: IRON,
            track: (s) => Object.assign(s.shape, { x: hero.x, y: hero.y }),
            onLand: () => this.chainUp(hero, seconds),
        });
        yield 1.2;
    }

    protected chainUp(hero: DemoHero, seconds: number, hits = this.heroes.length > 1 ? 18 : 12): void {
        const anchor = { x: hero.x, y: hero.y };
        hero.leash = { ...anchor, length: LEASH };
        this.ring(anchor, LEASH, IRON);
        const stake = this.addFoe(anchor, CONCEPT_SPRITES.stake, { r: 13, maxHp: hits, ring: '#c4cad4', ghost: true });
        this.links.push({ hero, anchor, left: seconds, total: seconds, stake });
    }

    protected linkOf(hero: DemoHero): Link | undefined {
        return this.links.find((l) => l.hero === hero);
    }

    private unchain(link: Link): void {
        this.links.splice(this.links.indexOf(link), 1);
        link.hero.leash = null;
        this.burst(link.stake, '#c4cad4', 46);
        this.removeFoe(link.stake);
    }

    /** His chain, straight down a strip of floor. */
    protected *lane(mark: DemoHero, windup = 1.5): Script {
        const { warden } = this;
        if (!warden) return;
        const a = Math.atan2(mark.y - warden.y, mark.x - warden.x);
        const reach = Math.max(280, dist(mark, warden) + 60);
        const end = { x: warden.x + Math.cos(a) * reach, y: warden.y + Math.sin(a) * reach };
        this.big({ kind: 'lane', x0: warden.x, y0: warden.y, x1: end.x, y1: end.y, w: 64 }, windup, {
            onLand: () => this.burst(end, STEEL, 40, 8, 0.35),
        });
        yield windup + 0.5;
    }

    protected *slam(mark: DemoHero, windup = 1.4): Script {
        this.big({ kind: 'circle', x: mark.x, y: mark.y, r: 56 }, windup);
        yield windup + 0.5;
    }

    // --- Husks -----------------------------------------------------------------------

    protected addHusk(at: Vec, awake = true): Husk {
        const husk = { foe: this.addFoe(at, UNIT_SPRITE_URLS.husk, { r: 22, maxHp: 30, speed: HUSK_SPEED }), awake, rest: 0.6 };
        this.husks.push(husk);
        return husk;
    }

    /** Slow, and only dangerous up close. Someone on a chain cannot keep that distance for ever. */
    private stepHusks(dt: number): void {
        for (let i = this.husks.length - 1; i >= 0; i--) {
            const husk = this.husks[i];
            const { foe } = husk;
            if (foe.hp <= 0) {
                this.burst(foe, '#6d3fc4', 40, 12, 0.5);
                this.removeFoe(foe);
                this.husks.splice(i, 1);
                continue;
            }
            if (!husk.awake) continue;
            if ((husk.rest -= dt) > 0) continue;
            const prey = this.links[0]?.hero ?? this.nearestHero(foe);
            if (dist(foe, prey) > HUSK_REACH - 10) {
                this.moveFoe(foe, prey, HUSK_SPEED, dt);
                continue;
            }
            const a = Math.atan2(prey.y - foe.y, prey.x - foe.x);
            this.strike({ kind: 'lane', x0: foe.x, y0: foe.y, x1: foe.x + Math.cos(a) * HUSK_REACH, y1: foe.y + Math.sin(a) * HUSK_REACH, w: 44 }, 1, { damage: 5, from: foe });
            husk.rest = 2.6;
        }
    }

    // --- Rats ------------------------------------------------------------------------

    protected releaseRats(count: number, at: (i: number) => Vec): void {
        for (let i = 0; i < count; i++) {
            const foe = this.addFoe(at(i), CONCEPT_SPRITES.rat, { r: 12, maxHp: 4, ring: '#a78bfa', showBar: false, ghost: true });
            this.rats.push({ foe, side: (i / count) * Math.PI * 2, bite: null, rest: 0.2 * i });
        }
    }

    private stepRats(dt: number): void {
        for (let i = this.rats.length - 1; i >= 0; i--) {
            const rat = this.rats[i];
            const { foe } = rat;
            // An arrow does not stop for a rat.
            if (this.shots.some((s) => s.from === 'foe' && dist(s, foe) < foe.r + s.r)) foe.hp = 0;
            if (foe.hp <= 0) {
                this.burst(foe, '#6d3fc4', 26, 8, 0.4);
                this.removeFoe(foe);
                this.rats.splice(i, 1);
                continue;
            }
            rat.rest -= dt;
            if (rat.bite) {
                const { bite } = rat;
                bite.age += dt;
                if (!bite.done && bite.age >= RAT_WINDUP) {
                    bite.done = true;
                    if (dist(foe, bite.hero) < RAT_REACH + 16 && !this.saved(bite.hero, foe)) this.hurtHero(bite.hero, 1, true, true);
                }
                if (bite.age > RAT_BITE_SECONDS) {
                    rat.bite = null;
                    rat.rest = 1.3;
                }
                continue;
            }
            const prey = this.links[0]?.hero ?? this.nearestHero(foe);
            if (dist(foe, prey) >= RAT_REACH) this.moveFoe(foe, { x: prey.x + Math.cos(rat.side) * 26, y: prey.y + Math.sin(rat.side) * 26 }, RAT_SPEED, dt);
            else if (rat.rest <= 0) rat.bite = { hero: prey, age: 0, done: false };
        }
    }

    // --- Traps -----------------------------------------------------------------------

    protected fireSlit(at: Vec, angle: number, warning = ARROW_WARNING): void {
        this.slits.push({ at, angle, age: 0, warning });
    }

    protected addPlate(at: Vec, slits: Plate['slits']): void {
        this.plates.push({ at, slits, rearm: 0 });
    }

    private stepTraps(dt: number): void {
        for (let i = this.slits.length - 1; i >= 0; i--) {
            const s = this.slits[i];
            if ((s.age += dt) < s.warning) continue;
            this.slits.splice(i, 1);
            this.shoot(s.at, s.angle, ARROW_SPEED, { r: 5, color: STEEL, look: 'arrow', light: true, damage: 2, life: 6 });
        }
        for (const plate of this.plates) {
            if ((plate.rearm -= dt) > 0) continue;
            if (![...this.heroes, ...this.rats.map((r) => r.foe)].some((u) => dist(u, plate.at) < 22)) continue;
            plate.rearm = PLATE_REARM;
            this.say(plate.at, 'click', STEEL, 14);
            for (const { at, angle } of plate.slits) this.fireSlit(at, angle, PLATE_WARNING);
        }
        for (let i = this.rings.length - 1; i >= 0; i--) {
            const hero = this.heroes.find((h) => dist(h, this.rings[i]) < 14 && !this.linkOf(h));
            if (!hero) continue;
            this.rings.splice(i, 1);
            this.chainUp(hero, 6);
        }
    }

    /** Heroes step round what they can see on the floor, unless that is where they are going. */
    private underfoot(x: number, y: number): number {
        const at = { x, y };
        const wanted = (p: Vec) => [...this.routes.values()].some((route) => dist(route[route.length - 1], p) < 12);
        let depth = 0;
        for (const { at: plate, rearm } of this.plates) if (rearm <= 0 && !wanted(plate)) depth = Math.max(depth, 34 - dist(at, plate));
        for (const ring of this.rings) if (!wanted(ring)) depth = Math.max(depth, 30 - dist(at, ring));
        return depth;
    }

    // --- Heroes ----------------------------------------------------------------------

    private target(hero: DemoHero): DemoFoe | undefined {
        const near = (foes: readonly DemoFoe[], reach: number) => foes.filter((f) => dist(f, hero) < reach).sort((a, b) => dist(a, hero) - dist(b, hero))[0];
        const link = this.breaking ? (this.linkOf(hero) ?? this.links[0]) : undefined;
        return (
            near(this.rats.map((r) => r.foe), 160) ??
            link?.stake ??
            near(this.husks.filter((h) => h.awake).map((h) => h.foe), 260) ??
            this.warden ??
            undefined
        );
    }

    private stand(hero: DemoHero, at: Vec): number {
        const post = this.routes.get(hero)?.[0];
        let cost = dist(hero, at) * 0.3;
        if (post) cost += dist(at, post) * 0.8;
        else if (this.warden) cost += Math.abs(dist(at, this.warden) - 160) * 0.5;
        if (hero.leash) {
            const out = dist(hero.leash, at);
            if (out > hero.leash.length - (post ? 0 : 8)) cost += 1000;
        }
        for (const s of this.strikes) if (!s.light && !s.foretold && !s.landed && s.damage > 0 && depthInside(s.shape, at.x, at.y, 20) > 0) cost += 500;
        for (const { foe, awake } of this.husks) if (awake) cost += Math.max(0, 140 - dist(foe, at)) * 1.2;
        if (!post) for (const { foe } of this.rats) cost += Math.max(0, 70 - dist(foe, at)) * 0.4;
        for (const h of this.heroes) if (h !== hero) cost += Math.max(0, 70 - dist(h, at));
        return cost;
    }

    private clearWay(from: Vec, to: Vec): boolean {
        const steps = Math.ceil(dist(from, to) / 20);
        for (let i = 1; i <= steps; i++) if (this.blocked(from.x + ((to.x - from.x) * i) / steps, from.y + ((to.y - from.y) * i) / steps)) return false;
        return true;
    }

    private stepGoals(dt: number): void {
        if ((this.goalIn -= dt) > 0) return;
        this.goalIn = 0.2;
        for (const hero of this.heroes) {
            const route = this.routes.get(hero);
            if (route && route.length > 1 && dist(hero, route[0]) < 22) route.shift();
            const post = route?.[0];
            const spots: Vec[] = [hero.goal ?? hero, ...(post ? [post] : [])];
            for (let dx = -LOOK; dx <= LOOK; dx += LOOK_STEP) for (let dy = -LOOK; dy <= LOOK; dy += LOOK_STEP) spots.push({ x: hero.x + dx, y: hero.y + dy });
            let best: Vec = hero;
            let bestCost = Infinity;
            spots.forEach((at, i) => {
                // Staying with the last choice is a little better, so nobody dithers.
                const cost = this.stand(hero, at) - (i === 0 ? 20 : 0);
                if (cost >= bestCost || !this.clearWay(hero, at)) return;
                bestCost = cost;
                best = at;
            });
            hero.goal = { x: best.x, y: best.y };
        }
    }

    // --- The clock -------------------------------------------------------------------

    override update(dt: number, _input: DemoInput): void {
        this.wait -= dt;
        while (this.wait <= 0) {
            const { value, done } = this.play.next();
            this.wait = done ? Infinity : Math.max(value, 1e-6);
        }
        this.stepHusks(dt);
        this.stepRats(dt);
        this.stepTraps(dt);
        for (const link of [...this.links]) {
            link.left -= dt;
            if (link.left <= 0 || link.stake.hp <= 0) this.unchain(link);
        }
        this.stepGoals(dt);
        for (const h of this.heroes) {
            const at = this.target(h);
            const small = at !== undefined && at.r <= 13;
            this.fireAt(h, at, dt, { every: small ? 0.8 : 1.1, damage: small ? 4 : 6, range: 320 });
        }
    }

    // --- Looks -----------------------------------------------------------------------

    override paintUnder(p: Painter): void {
        for (const area of this.paved) this.flagstones(p, area);
        for (const ring of this.rings) {
            p.disc(ring, 15, 'rgba(10,8,14,0.55)', '#c4cad4', 4);
            p.limit(ring, 21, IRON, { alpha: 0.5, dash: [3, 6] });
        }
        for (const { at, rearm } of this.plates) {
            const down = rearm > 0;
            p.rect(at.x - 17, at.y - 17, 34, 34, down ? '#6b7280' : '#a7b0bf', down ? '#3b3f46' : '#e5e7eb', 4, 2.5);
            p.rect(at.x - 9, at.y - 9, 18, 18, 'rgba(0,0,0,0)', 'rgba(20,24,32,0.55)', 3, 2);
        }
        for (const { hero, anchor, left, total } of this.links) {
            const pull = clamp(dist(hero, anchor) / LEASH, 0, 1);
            p.limit(anchor, LEASH, IRON, { fill: 0.08, alpha: 0.9 });
            p.chain(anchor, hero, { sag: (1 - pull) * 26 });
            p.clock({ x: anchor.x, y: anchor.y - 26 }, 9, left / total, IRON);
        }
        for (const s of this.slits) {
            const k = s.age / s.warning;
            p.line(s.at, this.reach(s), `rgba(219,228,240,${0.15 + 0.4 * k})`, 2, [4, 6]);
        }
    }

    /** Where an arrow from here hits a wall. */
    private reach({ at, angle }: Pick<Slit, 'at' | 'angle'>): Vec {
        const end = { ...at };
        for (let i = 0; i < 60 && !this.blocked(end.x + Math.cos(angle) * 10, end.y + Math.sin(angle) * 10, 1); i++) {
            end.x += Math.cos(angle) * 10;
            end.y += Math.sin(angle) * 10;
        }
        return end;
    }

    private flagstones(p: Painter, { x, y, w, h }: Rect): void {
        const { ctx } = p;
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, w, h);
        ctx.clip();
        p.rect(x, y, w, h, 'rgba(52,54,68,0.8)');
        ctx.strokeStyle = 'rgba(0,0,0,0.28)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let r = 0; r * 2 * TILE < h; r++) {
            const top = y + r * 2 * TILE;
            ctx.moveTo(x, top);
            ctx.lineTo(x + w, top);
            for (let c = (r % 2) * TILE; c < w; c += 2 * TILE) {
                ctx.moveTo(x + c, top);
                ctx.lineTo(x + c, top + 2 * TILE);
            }
        }
        ctx.stroke();
        ctx.restore();
    }

    /** The slit an arrow comes from, glowing as it is about to. */
    protected paintSlit(p: Painter, at: Vec, k: number): void {
        p.rect(at.x - 5, at.y - 13, 10, 18, '#0b0d12', '#5b6370', 2, 2);
        if (k > 0) p.disc(at, 4 + 6 * k, `rgba(255,214,150,${0.3 + 0.6 * k})`);
    }

    override paintOver(p: Painter): void {
        for (const plate of this.plates) for (const { at } of plate.slits) this.paintSlit(p, at, 0);
        for (const s of this.slits) this.paintSlit(p, s.at, s.age / s.warning);
        for (const { foe, bite } of this.rats) {
            if (!bite) continue;
            const on = { x: foe.x + (bite.hero.x - foe.x) * 0.7, y: foe.y + (bite.hero.y - foe.y) * 0.7 };
            const { k, fade } = ratBiteAt(bite.age);
            // Never larger than the rat itself.
            paintRatBite(p, on, k, fade, 0.6);
        }
        for (const { foe, awake } of this.husks) if (!awake) p.text(foe.x + 18, foe.y - 26, 'z', { size: 15, color: '#a5b4fc' });
        if (this.lesson) this.paintLesson(p, this.lesson);
    }

    private paintLesson(p: Painter, { at, lines }: Lesson): void {
        const w = 340;
        const h = 34 + lines.length * 20;
        const x = clamp(at.x - w - 30, 12, this.width - w - 12);
        const y = clamp(at.y - h - 40, 40, this.height - h - 12);
        p.rect(0, 0, this.width, this.height, 'rgba(0,0,0,0.45)');
        p.limit(at, LEASH, IRON, { alpha: 1, width: 4, dash: [] });
        p.limit(at, 24, '#4ECDC4', { alpha: 1, width: 4, dash: [] });
        p.rect(x, y, w, h, 'rgba(15,20,32,0.97)', '#4ECDC4', 8, 2.5);
        lines.forEach((line, i) => p.text(x + 16, y + 22 + i * 20 + (i ? 4 : 0), line, { size: i ? 13 : 16, align: 'left', color: i ? '#e5e7eb' : '#4ECDC4', weight: i ? 500 : 700 }));
    }
}
