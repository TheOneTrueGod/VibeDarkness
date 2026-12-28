/**
 * A small, deterministic battle sketch for concept demos: heroes that dodge on their own, enemies the demo
 * scripts, telegraphed strikes and shots, on the game's own terrain grid and scale (40 px tiles, hero speed 90).
 *
 * This is **not** the battle engine. It exists so an ability that does not exist yet can be seen, played with and
 * argued about before anyone builds it. A demo subclasses {@link DemoWorld}, schedules things in `update`, and
 * paints anything special in `paintUnder` / `paintOver`.
 *
 * Attacks are big (the default) or `light`. Heroes walk out of big ones, and with blocks and dodges to spend
 * (`arm`) they shield or roll through what they cannot walk out of. A light attack costs little, so a hero takes one
 * when stepping round it would mean standing in a big one.
 *
 * Time only moves through `step(dt)` and randomness only comes from `rng`, so a demo plays the same way every
 * time: a frame can be linked to, and a test can run it with no canvas.
 */
import { CELL_SIZE } from '../../../../../games/minion_battles/terrain/TerrainGrid';
import { TerrainType, TERRAIN_PROPERTIES } from '../../../../../games/minion_battles/terrain/TerrainType';
import type { TerrainArray } from '../../../../../games/minion_battles/terrain/mapTools';
import { angleDelta, clamp, depthInside, dist, type Shape, type Vec } from './shapes';
import type { Painter } from './painter';

export const TILE = CELL_SIZE;
export const HERO_RADIUS = 20;
export const HERO_SPEED = 90;
/** Fixed step, in seconds. */
export const DEMO_STEP = 1 / 60;

/** The hero's body against walls: a little smaller than their token, so 2-tile doors are easy. */
const WALL_BODY = 15;
/** A strike counts when it covers this much of the hero's token. */
const HIT_PAD = HERO_RADIUS * 0.35;
/** Heroes keep this far clear of a strike when they can. */
const DODGE_PAD = HERO_RADIUS * 0.9;
const PLAN_EVERY = 0.07;
const PLAN_STEP = 0.125;
const PLAN_STEPS = 12;
const PLAN_DIRECTIONS = 16;
/** Heroes aim to be clear this long before a strike lands. */
const PLAN_EARLY = 0.22;
/** How much a hero dislikes changing direction: too little and they dither between two equal ways out. */
const PLAN_STEADY = 0.9;
/** After the viewer lets go, the hero waits this long before thinking for themselves again. */
const RELEASE_DELAY = 0.8;
/** The game's Dodge: how far, how long, and nothing can hit you while it lasts. */
const DODGE_DISTANCE = 140;
const DODGE_SECONDS = 0.4;
const DODGE_COLLIDE_STEPS = 8;
/** A raised shield covers this much either side of where it points, and roots its hero almost to the spot. */
const SHIELD_HALF_ARC = Math.PI / 3;
const SHIELD_SECONDS = 0.45;
const SHIELD_TEMPO = 0.12;
/** Seconds to win back one block or dodge. */
const BLOCK_RECOVER = 4;
const DODGE_RECOVER = 6;
/** Heroes react this long before something reaches them. */
const REACT = 0.2;

export interface DemoInput {
    /** Where the viewer points, in world px. */
    pointer: Vec | null;
    /** The mouse button is down: the first hero follows the pointer. */
    held: boolean;
    /** Clicks since the last step. */
    clicks: Vec[];
    /** Roll towards the pointer now. */
    dodge?: boolean;
    /** Hold the shield up towards the pointer. */
    block?: boolean;
}

export const NO_INPUT: DemoInput = { pointer: null, held: false, clicks: [] };

export interface DemoHero {
    id: string;
    portrait: string;
    x: number;
    y: number;
    r: number;
    hp: number;
    maxHp: number;
    speed: number;
    /** Multiplies speed (drowsy, hasted). */
    tempo: number;
    /** Where the hero wants to be while nothing threatens them. */
    goal: Vec | null;
    /** Chained: may not go further than `length` from the anchor. */
    leash: { x: number; y: number; length: number } | null;
    /** Cannot act or choose where to go. */
    held: boolean;
    /** Walk this way whatever happens (asleep on their feet). */
    drift: Vec | null;
    /** Do not mind standing next to enemies. */
    brave: boolean;
    alpha: number;
    flash: number;
    /** Moved this far last step. */
    vx: number;
    vy: number;
    plan: Vec;
    planIn: number;
    fireIn: number;
    ghost: boolean;
    /** Shield uses and rolls left; zero for demos without them (`arm`). */
    blocks: number;
    maxBlocks: number;
    blockIn: number;
    dodges: number;
    maxDodges: number;
    dodgeIn: number;
    /** Shield up, pointing this way. */
    shield: { angle: number; left: number } | null;
    /** Rolling: nothing hits them. */
    roll: { x: number; y: number; left: number } | null;
    /** Meets big attacks with the shield and does not walk out of them. */
    stands: boolean;
}

export interface DemoFoe {
    id: string;
    sprite: string;
    name?: string;
    x: number;
    y: number;
    r: number;
    hp: number;
    maxHp: number;
    speed: number;
    alpha: number;
    flash: number;
    /** Tint of the ring round the token. */
    ring: string;
    hidden: boolean;
    showBar: boolean;
    /** Heroes walk straight through it. */
    ghost: boolean;
}

export interface Strike {
    shape: Shape;
    /** Seconds of warning. */
    windup: number;
    /** Seconds it stays dangerous once it lands. */
    active: number;
    age: number;
    damage: number;
    color: string;
    label?: string;
    landed: boolean;
    hit: Set<string>;
    /**
     * For an attack that lasts: it hits the same unit again, but not within `every` seconds of the last time. `last` is
     * when each unit was hit; strikes that share one take turns. `damage` is what every hit after the first does, when
     * that is not the same.
     */
    again?: { every: number; last: Map<string, number>; damage?: number };
    onHit?: (hero: DemoHero) => void;
    /** Runs for everyone it reaches, also behind a shield. */
    onTouch?: (hero: DemoHero) => void;
    onLand?: () => void;
    /** Re-aim while winding up. */
    track?: (strike: Strike, dt: number) => void;
    /** Telegraph only: the demo draws the attack itself when it lands. */
    quiet?: boolean;
    /** A hazard already steers heroes clear of this one (say, because it moves), so they do not plan round its shape. */
    foretold?: boolean;
    /** A light attack: worth taking to stay out of a big one. */
    light?: boolean;
    /** Where it comes from, which is where a shield must point. Without it any raised shield will do. */
    from?: Vec;
    /** It hit someone, or someone's shield. */
    touched: boolean;
    /** Runs when it is over. `touched` is false for a clean miss. */
    onDone?: (touched: boolean) => void;
}

export interface Shot {
    x: number;
    y: number;
    vx: number;
    vy: number;
    r: number;
    age: number;
    life: number;
    damage: number;
    color: string;
    from: 'foe' | 'hero';
    /** Which foe a hero's shot is meant for. */
    target?: DemoFoe;
    onHit?: (hero: DemoHero) => void;
    light?: boolean;
    /** Drawn as a plain ball unless it is an arrow. */
    look?: 'arrow';
}

/** Part of the world, in px. */
export interface Rect {
    x: number;
    y: number;
    w: number;
    h: number;
}

export type Fx =
    | { kind: 'text'; x: number; y: number; text: string; color: string; age: number; life: number; size: number }
    | { kind: 'ring'; x: number; y: number; r: number; color: string; age: number; life: number }
    | { kind: 'burst'; x: number; y: number; r: number; color: string; age: number; life: number; dots: Vec[] };

/** How far inside something dangerous a hero at (x, y) would be, `ahead` seconds from now. Zero or less is safe. */
export type Hazard = (x: number, y: number, ahead: number, hero: DemoHero) => number;

export interface DemoDef {
    id: string;
    title: string;
    /** What the viewer is looking at, in a sentence or two. */
    caption: string;
    /** What the viewer can do. */
    howTo?: string;
    /** Points to notice. */
    notes?: readonly string[];
    cols: number;
    rows: number;
    seconds: number;
    /** `players` is how many heroes to show, for demos of a concept with `parties`. */
    create: (players?: number) => DemoWorld;
}

function mulberry(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Middle of a tile. */
export function tile(col: number, row: number): Vec {
    return { x: (col + 0.5) * TILE, y: (row + 0.5) * TILE };
}

export class DemoWorld {
    time = 0;
    /** Times a big strike or shot caught a hero. A fair pattern lets the heroes keep this at zero. */
    hits = 0;
    /** Light attacks taken, and attacks of any kind stopped by a shield. */
    lightHits = 0;
    shielded = 0;
    /** The heroes have blocks and dodges, so the stage counts light hits and blocks too. */
    armed = false;
    /** Whether the stage shows the hit count at all. */
    counts = true;
    /** Attacks are only drawn inside this part of the world. */
    arena: Rect | null = null;
    /** Line of text in the corner: what is happening now. */
    status = '';
    /** How dark the floor is, 0..1. */
    dim = 0.38;
    /** Top-left of what the stage shows, in world px. The view is `DemoDef.cols` x `rows`; the world may be bigger. */
    readonly view: Vec = { x: 0, y: 0 };
    readonly heroes: DemoHero[] = [];
    readonly foes: DemoFoe[] = [];
    readonly strikes: Strike[] = [];
    readonly shots: Shot[] = [];
    readonly fx: Fx[] = [];
    readonly hazards: Hazard[] = [];
    /** Bumped when `terrain` changes, so the painted floor is redrawn. */
    terrainVersion = 0;
    readonly rng: () => number;
    readonly width: number;
    readonly height: number;
    private readonly timers: { at: number; run: () => void }[] = [];
    private releaseIn = 0;
    /** Units being thrown: px a second, and seconds left. */
    private readonly knocks = new Map<DemoHero | DemoFoe, { vx: number; vy: number; left: number }>();

    constructor(
        public terrain: TerrainArray,
        seed = 7,
    ) {
        this.rng = mulberry(seed);
        this.width = (terrain[0]?.length ?? 0) * TILE;
        this.height = terrain.length * TILE;
    }

    /** The demo's own script, once per step before anything moves. */
     
    update(_dt: number, _input: DemoInput): void {}
    /** Paint on the floor, under strikes and units. */
     
    paintUnder(_p: Painter): void {}
    /** Paint over units. */
     
    paintOver(_p: Painter): void {}

    get hero(): DemoHero {
        return this.heroes[0];
    }

    addHero(at: Vec, portrait: string, extra: Partial<DemoHero> = {}): DemoHero {
        const hero: DemoHero = {
            id: `h${this.heroes.length}`,
            portrait,
            x: at.x,
            y: at.y,
            r: HERO_RADIUS,
            hp: 50,
            maxHp: 50,
            speed: HERO_SPEED,
            tempo: 1,
            goal: { x: at.x, y: at.y },
            leash: null,
            held: false,
            drift: null,
            brave: false,
            alpha: 1,
            flash: 0,
            vx: 0,
            vy: 0,
            plan: { x: 0, y: 0 },
            planIn: 0,
            fireIn: 0.8 + this.heroes.length * 0.35,
            ghost: false,
            blocks: 0,
            maxBlocks: 0,
            blockIn: 0,
            dodges: 0,
            maxDodges: 0,
            dodgeIn: 0,
            shield: null,
            roll: null,
            stands: false,
            ...extra,
        };
        this.heroes.push(hero);
        return hero;
    }

    /** Give a hero the game's shield and dodge. */
    arm(hero: DemoHero, blocks = 3, dodges = 2): DemoHero {
        this.armed = true;
        return Object.assign(hero, { blocks, maxBlocks: blocks, dodges, maxDodges: dodges });
    }

    addFoe(at: Vec, sprite: string, extra: Partial<DemoFoe> = {}): DemoFoe {
        const maxHp = extra.maxHp ?? 60;
        const foe: DemoFoe = {
            id: `f${this.foes.length}`,
            sprite,
            x: at.x,
            y: at.y,
            r: 20,
            hp: maxHp,
            maxHp,
            speed: 48,
            alpha: 1,
            flash: 0,
            ring: '#ef4444',
            hidden: false,
            showBar: true,
            ghost: false,
            ...extra,
        };
        this.foes.push(foe);
        return foe;
    }

    removeFoe(foe: DemoFoe): void {
        const i = this.foes.indexOf(foe);
        if (i >= 0) this.foes.splice(i, 1);
    }

    /** Run `run` once, `delay` seconds from now. */
    after(delay: number, run: () => void): void {
        this.timers.push({ at: this.time + delay, run });
    }

    /** Run `run` at `first` seconds into the demo and every `every` seconds after, until `until`. */
    every(first: number, every: number, run: (n: number) => void, until = Infinity): void {
        let n = 0;
        const next = () => {
            if (this.time > until) return;
            run(n++);
            this.timers.push({ at: this.time + every, run: next });
        };
        this.timers.push({ at: first, run: next });
    }

    strike(shape: Shape, windup: number, opts: Partial<Omit<Strike, 'shape' | 'windup' | 'age' | 'landed' | 'hit' | 'touched'>> = {}): Strike {
        const s: Strike = {
            shape,
            windup,
            active: 0.12,
            age: 0,
            damage: 8,
            color: '#ff4d3d',
            landed: false,
            hit: new Set(),
            touched: false,
            ...opts,
        };
        this.strikes.push(s);
        return s;
    }

    shoot(from: Vec, angle: number, speed: number, opts: Partial<Shot> = {}): Shot {
        const shot: Shot = {
            x: from.x,
            y: from.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            r: 8,
            age: 0,
            life: 4,
            damage: 6,
            color: '#ff9d5c',
            from: 'foe',
            ...opts,
        };
        this.shots.push(shot);
        return shot;
    }

    say(at: Vec, text: string, color = '#ffffff', size = 15, life = 1.1): void {
        this.fx.push({ kind: 'text', x: at.x, y: at.y - 30, text, color, age: 0, life, size });
    }

    ring(at: Vec, r: number, color: string, life = 0.45): void {
        this.fx.push({ kind: 'ring', x: at.x, y: at.y, r, color, age: 0, life });
    }

    burst(at: Vec, color: string, r = 40, count = 12, life = 0.6): void {
        const dots = Array.from({ length: count }, () => {
            const a = this.rng() * Math.PI * 2;
            const k = 0.4 + this.rng() * 0.6;
            return { x: Math.cos(a) * k, y: Math.sin(a) * k };
        });
        this.fx.push({ kind: 'burst', x: at.x, y: at.y, r, color, age: 0, life, dots });
    }

    hurtHero(hero: DemoHero, damage: number, counts = true, light = false): void {
        hero.hp = Math.max(1, hero.hp - damage);
        hero.flash = light ? 0.15 : 0.3;
        if (counts && light) this.lightHits++;
        else if (counts) this.hits++;
        this.say(hero, `-${damage}`, light ? '#e2c4ff' : '#ff7a6b', light ? 13 : 18);
    }

    /** Whether the hero's shield or roll deals with an attack from `from`. */
    protected saved(hero: DemoHero, from: Vec | undefined): 'blocked' | 'rolled' | null {
        if (hero.roll) return 'rolled';
        if (!hero.shield) return null;
        const facing = !from || dist(from, hero) < 2 || Math.abs(angleDelta(hero.shield.angle, Math.atan2(from.y - hero.y, from.x - hero.x))) < SHIELD_HALF_ARC;
        if (!facing) return null;
        this.shielded++;
        this.ring(hero, 34, '#dbe4f0', 0.25);
        return 'blocked';
    }

    raiseShield(hero: DemoHero, towards: Vec | undefined): void {
        if (hero.blocks <= 0 || hero.shield) return;
        hero.blocks--;
        const angle = towards && dist(towards, hero) > 2 ? Math.atan2(towards.y - hero.y, towards.x - hero.x) : -Math.PI / 2;
        hero.shield = { angle, left: SHIELD_SECONDS };
    }

    roll(hero: DemoHero, dir: Vec): void {
        const d = Math.hypot(dir.x, dir.y);
        if (hero.dodges <= 0 || hero.roll || d < 0.01) return;
        hero.dodges--;
        hero.shield = null;
        hero.roll = { x: dir.x / d, y: dir.y / d, left: DODGE_SECONDS };
    }

    /** Throw a unit this far. It has no say in where it goes until it lands, and walls stop it. */
    knock(unit: DemoHero | DemoFoe, by: Vec, seconds = 0.18): void {
        this.knocks.set(unit, { vx: by.x / seconds, vy: by.y / seconds, left: seconds });
    }

    private stepKnocks(dt: number): void {
        for (const [unit, k] of this.knocks) {
            const go = Math.min(dt, k.left);
            if (!this.blocked(unit.x + k.vx * go, unit.y)) unit.x += k.vx * go;
            if (!this.blocked(unit.x, unit.y + k.vy * go)) unit.y += k.vy * go;
            if ((k.left -= dt) <= 1e-6) this.knocks.delete(unit);
        }
    }

    hurtFoe(foe: DemoFoe, damage: number, text = `-${damage}`, color = '#ffe08a'): void {
        foe.hp = Math.max(0, foe.hp - damage);
        foe.flash = 0.18;
        if (text) this.say({ x: foe.x, y: foe.y - foe.r }, text, color, damage >= 20 ? 20 : 14);
    }

    setTerrain(col: number, row: number, type: TerrainType): void {
        const line = this.terrain[row];
        if (!line || col < 0 || col >= line.length || line[col] === type) return;
        line[col] = type;
        this.terrainVersion++;
    }

    terrainAt(x: number, y: number): TerrainType {
        const line = this.terrain[Math.floor(y / TILE)];
        return line?.[Math.floor(x / TILE)] ?? TerrainType.Rock;
    }

    /** How fast this ground lets a walker go: 1 is normal. */
    groundSpeed(at: Vec): number {
        return TERRAIN_PROPERTIES[this.terrainAt(at.x, at.y)].speedMultiplier || 1;
    }

    /** A body of half-size `body` centred here would be in a wall. */
    blocked(x: number, y: number, body = WALL_BODY): boolean {
        if (x < body || y < body || x > this.width - body || y > this.height - body) return true;
        for (const dx of [-body, body]) {
            for (const dy of [-body, body]) {
                if (!TERRAIN_PROPERTIES[this.terrainAt(x + dx, y + dy)].passable) return true;
            }
        }
        return this.extraBlocked(x, y, body);
    }

    /** Things that block besides terrain (bars, a moving wall). */
     
    extraBlocked(_x: number, _y: number, _body: number): boolean {
        return false;
    }

    /** Px a second the floor itself carries things here (a sliding sheet). Heroes plan with it in mind. */
     
    floorFlow(_at: Vec): Vec {
        return { x: 0, y: 0 };
    }

    /** Where a hero ends up after walking `dx`, `dy`: slides along walls and stops at the end of a leash. */
    walk(hero: DemoHero, from: Vec, dx: number, dy: number): Vec {
        let { x, y } = from;
        // Already stuck in something that moved over them: let them walk out.
        const stuck = this.blocked(x, y);
        if (stuck || !this.blocked(x + dx, y)) x += dx;
        if (stuck || !this.blocked(x, y + dy)) y += dy;
        if (hero.leash) {
            const { x: ax, y: ay, length } = hero.leash;
            const d = Math.hypot(x - ax, y - ay);
            if (d > length) {
                x = ax + ((x - ax) / d) * length;
                y = ay + ((y - ay) / d) * length;
            }
        }
        return { x: clamp(x, HERO_RADIUS, this.width - HERO_RADIUS), y: clamp(y, HERO_RADIUS, this.height - HERO_RADIUS) };
    }

    step(dt: number, input: DemoInput = NO_INPUT): void {
        this.time += dt;
        for (let i = 0; i < this.timers.length; i++) {
            const t = this.timers[i];
            if (t.at > this.time) continue;
            this.timers.splice(i--, 1);
            t.run();
        }
        this.update(dt, input);
        this.stepKnocks(dt);
        this.stepHeroes(dt, input);
        this.stepStrikes(dt);
        this.stepShots(dt);
        for (const foe of this.foes) foe.flash = Math.max(0, foe.flash - dt);
        for (let i = this.fx.length - 1; i >= 0; i--) {
            this.fx[i].age += dt;
            if (this.fx[i].age >= this.fx[i].life) this.fx.splice(i, 1);
        }
    }

    private stepHeroes(dt: number, input: DemoInput): void {
        this.releaseIn = input.held || input.dodge || input.block ? RELEASE_DELAY : Math.max(0, this.releaseIn - dt);
        this.heroes.forEach((hero, i) => {
            hero.flash = Math.max(0, hero.flash - dt);
            const before = { x: hero.x, y: hero.y };
            let dir: Vec = { x: 0, y: 0 };
            const led = i === 0 && this.releaseIn > 0;
            if (hero.maxBlocks + hero.maxDodges > 0) this.stepDefence(hero, led ? input : null, dt);
            if (hero.roll) {
                const go = (DODGE_DISTANCE / DODGE_SECONDS) * dt;
                Object.assign(hero, this.walk(hero, hero, hero.roll.x * go, hero.roll.y * go));
                hero.vx = (hero.x - before.x) / dt;
                hero.vy = (hero.y - before.y) / dt;
                return;
            }
            if (hero.held || this.knocks.has(hero)) {
                dir = { x: 0, y: 0 };
            } else if (hero.drift) {
                dir = hero.drift;
            } else if (led) {
                if (input.held && input.pointer && dist(input.pointer, hero) > 4) {
                    const d = dist(input.pointer, hero);
                    dir = { x: (input.pointer.x - hero.x) / d, y: (input.pointer.y - hero.y) / d };
                }
            } else {
                hero.planIn -= dt;
                if (hero.planIn <= 0) {
                    hero.planIn = PLAN_EVERY;
                    hero.plan = this.planMove(hero);
                }
                dir = hero.plan;
            }
            const speed = hero.speed * hero.tempo * this.groundSpeed(hero) * (hero.shield ? SHIELD_TEMPO : 1);
            const flow = this.floorFlow(hero);
            const next = this.walk(hero, hero, (dir.x * speed + flow.x) * dt, (dir.y * speed + flow.y) * dt);
            hero.x = next.x;
            hero.y = next.y;
            hero.vx = (hero.x - before.x) / dt;
            hero.vy = (hero.y - before.y) / dt;
        });
    }

    /** Shield and roll: run down, recover, and (unless the viewer leads this hero) get used at the last moment. */
    private stepDefence(hero: DemoHero, input: DemoInput | null, dt: number): void {
        if (hero.shield && (hero.shield.left -= dt) <= 0) hero.shield = null;
        if (hero.roll && (hero.roll.left -= dt) <= 0) hero.roll = null;
        if (hero.blocks < hero.maxBlocks && (hero.blockIn += dt) >= BLOCK_RECOVER) {
            hero.blocks++;
            hero.blockIn = 0;
        }
        if (hero.dodges < hero.maxDodges && (hero.dodgeIn += dt) >= DODGE_RECOVER) {
            hero.dodges++;
            hero.dodgeIn = 0;
        }
        if (hero.held || hero.roll) return;
        if (input) {
            const at = input.pointer;
            if (input.dodge && at) this.roll(hero, { x: at.x - hero.x, y: at.y - hero.y });
            if (input.block && at) this.raiseShield(hero, at);
            return;
        }
        if (hero.shield) return;
        // Big things first: roll out if there is a roll, or take it on the shield.
        const big = this.strikes.find((s) => !s.light && s.damage > 0 && s.windup - s.age < REACT && s.windup + s.active > s.age && depthInside(s.shape, hero.x, hero.y, HIT_PAD) > 0);
        if (big) {
            if (!hero.stands && hero.dodges > 0) this.roll(hero, this.wayOut(hero));
            else this.raiseShield(hero, big.from);
            return;
        }
        // Raising the shield means standing still, so never for a light hit while a big one is on its way here.
        const running = this.strikes.some((s) => !s.light && s.damage > 0 && !s.landed && depthInside(s.shape, hero.x, hero.y, DODGE_PAD) > 0);
        if (running || hero.blocks < 2) return;
        const shot = this.shots.find((s) => s.from === 'foe' && this.reaches(s, hero));
        const patch = shot ? null : this.strikes.find((s) => s.light && !s.landed && s.windup - s.age < REACT && depthInside(s.shape, hero.x, hero.y, HIT_PAD) > 0);
        if (shot) this.raiseShield(hero, { x: hero.x - shot.vx, y: hero.y - shot.vy });
        else if (patch) this.raiseShield(hero, patch.from);
    }

    /** The shot gets to the hero within their reaction time. */
    private reaches(s: Shot, hero: DemoHero): boolean {
        const dx = hero.x - s.x;
        const dy = hero.y - s.y;
        const v2 = s.vx * s.vx + s.vy * s.vy;
        const t = clamp((dx * s.vx + dy * s.vy) / v2, 0, REACT);
        return Math.hypot(dx - s.vx * t, dy - s.vy * t) < s.r + HERO_RADIUS * 0.8;
    }

    /** The heading whose roll ends furthest from every big attack. */
    private wayOut(hero: DemoHero): Vec {
        let best: Vec = { x: 1, y: 0 };
        let bestCost = Infinity;
        for (let i = 0; i < PLAN_DIRECTIONS; i++) {
            const a = (i / PLAN_DIRECTIONS) * Math.PI * 2;
            const dir = { x: Math.cos(a), y: Math.sin(a) };
            let end: Vec = { x: hero.x, y: hero.y };
            const go = DODGE_DISTANCE / DODGE_COLLIDE_STEPS;
            for (let k = 0; k < DODGE_COLLIDE_STEPS; k++) end = this.walk(hero, end, dir.x * go, dir.y * go);
            let cost = dist(end, hero.goal ?? hero) * 0.05;
            for (const s of this.strikes) if (!s.light) cost += Math.max(0, depthInside(s.shape, end.x, end.y, DODGE_PAD)) + (depthInside(s.shape, end.x, end.y, HIT_PAD) > 0 ? 100 : 0);
            for (const hazard of this.hazards) cost += Math.max(0, hazard(end.x, end.y, DODGE_SECONDS, hero));
            if (cost < bestCost) {
                bestCost = cost;
                best = dir;
            }
        }
        return best;
    }

    /**
     * Pick a direction by imagining the next second and a half: each of 16 headings (and standing still) is walked
     * out against every telegraph, shot and hazard, and the least bad one that still leans towards the goal wins.
     */
    private planMove(hero: DemoHero): Vec {
        const speed = hero.speed * hero.tempo;
        const goal = hero.goal ?? hero;
        const toGoal = dist(goal, hero);
        let best: Vec = { x: 0, y: 0 };
        let bestCost = Infinity;
        const options: Vec[] = [{ x: 0, y: 0 }];
        if (toGoal > 5) options.push({ x: (goal.x - hero.x) / toGoal, y: (goal.y - hero.y) / toGoal });
        for (let i = 0; i < PLAN_DIRECTIONS; i++) {
            const a = (i / PLAN_DIRECTIONS) * Math.PI * 2;
            options.push({ x: Math.cos(a), y: Math.sin(a) });
        }
        const path: Vec[] = [];
        for (const dir of options) {
            path.length = 0;
            path.push({ x: hero.x, y: hero.y });
            for (let s = 0; s < PLAN_STEPS; s++) {
                const go = speed * this.groundSpeed(path[s]) * PLAN_STEP;
                const flow = this.floorFlow(path[s]);
                path.push(this.walk(hero, path[s], dir.x * go + flow.x * PLAN_STEP, dir.y * go + flow.y * PLAN_STEP));
            }
            let cost = this.dangerAlong(hero, path);
            // Look at where a short walk would put us, not only a long one, so nobody overshoots their spot.
            const reach = path[Math.min(PLAN_STEPS, 4)];
            cost += dist(reach, goal) * 0.05;
            cost += Math.hypot(dir.x - hero.plan.x, dir.y - hero.plan.y) * PLAN_STEADY;
            if (cost < bestCost) {
                bestCost = cost;
                best = dir;
            }
        }
        return best;
    }

    private dangerAlong(hero: DemoHero, path: readonly Vec[]): number {
        const horizon = PLAN_STEPS * PLAN_STEP;
        const at = (t: number): Vec => {
            const k = clamp(t / PLAN_STEP, 0, PLAN_STEPS);
            const i = Math.min(PLAN_STEPS - 1, Math.floor(k));
            const f = k - i;
            return { x: path[i].x + (path[i + 1].x - path[i].x) * f, y: path[i].y + (path[i + 1].y - path[i].y) * f };
        };
        let cost = 0;
        for (const s of this.strikes) {
            const lands = Math.max(0, s.windup - s.age);
            const ends = s.windup + s.active - s.age;
            if (ends < 0 || s.foretold || (hero.stands && !s.light)) continue;
            /** A light hit is never worth walking into a big one for. */
            const weight = s.light ? 0.15 : 1;
            if (lands > horizon) {
                const p = at(horizon);
                const depth = depthInside(s.shape, p.x, p.y, DODGE_PAD);
                if (depth > 0) cost += (25 + depth * 0.3) * weight;
                continue;
            }
            let worst = 0;
            // The last moment counts too: a strike is shorter than a step, and nobody should walk back into its tail.
            const last = Math.min(ends, horizon);
            for (let t = lands; ; t = Math.min(last, t + PLAN_STEP)) {
                const p = at(t);
                worst = Math.max(worst, depthInside(s.shape, p.x, p.y, DODGE_PAD));
                if (t >= last) break;
            }
            if (worst > 0) cost += (60 + worst * 1.2) * weight;
            const early = at(Math.max(0, lands - PLAN_EARLY));
            const late = depthInside(s.shape, early.x, early.y, DODGE_PAD);
            if (late > 0) cost += (8 + late * 0.3) * weight;
        }
        for (let i = 1; i < path.length; i++) {
            const t = i * PLAN_STEP;
            for (const shot of this.shots) {
                if (shot.from !== 'foe' || shot.age + t > shot.life) continue;
                const gap = Math.hypot(shot.x + shot.vx * t - path[i].x, shot.y + shot.vy * t - path[i].y);
                const depth = shot.r + HERO_RADIUS + 5 - gap;
                if (depth > 0) cost += (22 + depth) * (shot.light ? 0.3 : 1);
            }
            for (const hazard of this.hazards) {
                const depth = hazard(path[i].x, path[i].y, t, hero);
                if (depth > 0) cost += 14 + Math.min(60, depth) * 0.5;
            }
        }
        if (!hero.brave) {
            for (const foe of this.foes) {
                if (foe.hidden || foe.ghost) continue;
                const depth = foe.r + HERO_RADIUS + 12 - dist(foe, path[4]);
                if (depth > 0) cost += 10 + depth * 0.4;
            }
        }
        return cost;
    }

    /** Whether a strike can hit this unit now: once, or once every so often for one that lasts. */
    protected mayHit({ hit, again }: Pick<Strike, 'hit' | 'again'>, id: string): boolean {
        if (!again) return !hit.has(id);
        return this.time - (again.last.get(id) ?? -Infinity) > again.every - 1e-6;
    }

    /** Notes that a strike reaches this unit now, and says how hard. */
    protected markHit({ hit, again, damage }: Pick<Strike, 'hit' | 'again' | 'damage'>, id: string): number {
        const repeat = hit.has(id);
        hit.add(id);
        again?.last.set(id, this.time);
        return repeat ? (again?.damage ?? damage) : damage;
    }

    private stepStrikes(dt: number): void {
        for (let i = this.strikes.length - 1; i >= 0; i--) {
            const s = this.strikes[i];
            s.age += dt;
            if (!s.landed) s.track?.(s, dt);
            if (s.age < s.windup) continue;
            if (!s.landed) {
                s.landed = true;
                s.onLand?.();
            }
            for (const hero of this.heroes) {
                if (hero.ghost || !this.mayHit(s, hero.id) || depthInside(s.shape, hero.x, hero.y, HIT_PAD) <= 0) continue;
                const save = s.damage > 0 ? this.saved(hero, s.from) : null;
                if (save === 'rolled') continue;
                const damage = this.markHit(s, hero.id);
                s.touched = true;
                s.onTouch?.(hero);
                if (save) continue;
                if (damage > 0) this.hurtHero(hero, damage, true, s.light);
                s.onHit?.(hero);
            }
            if (s.age < s.windup + s.active) continue;
            this.strikes.splice(i, 1);
            s.onDone?.(s.touched);
        }
    }

    private stepShots(dt: number): void {
        for (let i = this.shots.length - 1; i >= 0; i--) {
            const s = this.shots[i];
            s.age += dt;
            if (s.from === 'hero' && s.target) {
                // Friendly bolts are scenery: they home, so they always read as "the heroes are attacking that".
                const d = Math.max(1, dist(s, s.target));
                const v = Math.hypot(s.vx, s.vy);
                s.vx = ((s.target.x - s.x) / d) * v;
                s.vy = ((s.target.y - s.y) / d) * v;
            }
            s.x += s.vx * dt;
            s.y += s.vy * dt;
            let gone = s.age >= s.life;
            if (s.from === 'foe') {
                gone ||= TERRAIN_PROPERTIES[this.terrainAt(s.x, s.y)].blocksProjectiles;
                for (const hero of this.heroes) {
                    if (gone || hero.ghost || dist(hero, s) > s.r + HERO_RADIUS * 0.8) continue;
                    const save = s.damage > 0 ? this.saved(hero, { x: hero.x - s.vx, y: hero.y - s.vy }) : null;
                    if (save === 'rolled') continue;
                    gone = true;
                    if (save) continue;
                    if (s.damage > 0) this.hurtHero(hero, s.damage, true, s.light);
                    s.onHit?.(hero);
                }
            } else if (s.target && dist(s, s.target) < s.target.r + 4) {
                gone = true;
                if (!this.foes.includes(s.target) || s.target.hidden) this.ring(s, 12, s.color, 0.2);
                else this.onHeroShotLands(s.target, s.damage);
            }
            if (gone) this.shots.splice(i, 1);
        }
    }

    /** A hero's bolt reached a foe. Override for armour, immunity or a counter. */
    onHeroShotLands(foe: DemoFoe, damage: number): void {
        this.hurtFoe(foe, damage);
    }

    /** Call each step: `hero` shoots at `foe` when their bolt is ready. */
    fireAt(hero: DemoHero, foe: DemoFoe | undefined, dt: number, opts: { every?: number; damage?: number; range?: number; color?: string } = {}): void {
        hero.fireIn -= dt * hero.tempo;
        if (hero.held || !foe || foe.hidden || hero.fireIn > 0) return;
        if (dist(hero, foe) > (opts.range ?? 420)) return;
        hero.fireIn = opts.every ?? 1.4;
        this.shoot(hero, Math.atan2(foe.y - hero.y, foe.x - hero.x), 420, {
            from: 'hero',
            target: foe,
            r: 4,
            damage: opts.damage ?? 3,
            color: opts.color ?? '#8fe3ff',
            life: 2,
        });
    }

    /** Walk a foe towards a point; true once it is there. */
    moveFoe(foe: DemoFoe, to: Vec, speed: number, dt: number): boolean {
        const d = dist(foe, to);
        const go = speed * dt;
        if (d <= go) {
            foe.x = to.x;
            foe.y = to.y;
            return true;
        }
        foe.x += ((to.x - foe.x) / d) * go;
        foe.y += ((to.y - foe.y) / d) * go;
        return false;
    }

    nearestHero(at: Vec): DemoHero {
        return this.heroes.reduce((a, b) => (dist(a, at) <= dist(b, at) ? a : b));
    }
}
