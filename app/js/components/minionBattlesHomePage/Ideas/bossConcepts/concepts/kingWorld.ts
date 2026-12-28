/**
 * The Fallen King's fight, as one sketch every demo of it is cut from: a room of lit crystals, an edge of darkness
 * that follows him, and everything he does with it. A demo subclasses {@link KingWorld} and scripts the parts it wants
 * to show in `script()`; the last stand scripts nearly all of them.
 *
 * As with the Jailor, big attacks are red and can always be walked out of. Light ones are violet or pale, come out of
 * the dark as well as from him, and do not wait for a quiet moment.
 */
import { TERRAIN_PROPERTIES } from '../../../../../games/minion_battles/terrain/TerrainType';
import { DARKNESS_CORRUPTION_DRAIN_RATE, DARKNESS_HIT_SECONDS, darknessCorruptionDamage } from '../../../../../games/minion_battles/game/units/darknessCorruption';
import type { TerrainArray } from '../../../../../games/minion_battles/terrain/mapTools';
import { CONCEPT_SPRITES } from '../conceptSprites';
import { DEMO_STEP, DemoWorld, TILE, type DemoFoe, type DemoHero, type DemoInput, type Strike } from '../demo/demoWorld';
import type { Light, Painter } from '../demo/painter';
import { own } from '../demo/rooms';
import { clamp, depthInside, dist, tileKey, tileShape, type Shape, type TileCell, type Vec } from '../demo/shapes';
import type { Script } from './jailorArena';
import { DEEP_VIOLET, GOLD, HERO_RING, VIOLET, paintBubble, paintCrystal, paintDarkEdge, paintDevoured, paintKingShadow, paintNeedles, paintTornShadow } from './kingArt';
import { paintRibbons } from './kingReach';

export const KING_RADIUS = 32;
export const KING_SPEED = 46;
export const BIG_DAMAGE = 12;
/** He stands this far in front of the dark, at the least and at the most. */
const LEAD_MIN = 62;
const LEAD_MAX = 150;
const PORTRAITS = ['warrior', 'ranger'];

/** Seconds a torn shadow must be guarded, and then stood beside. The ones in the chapel take twice the guarding. */
export const GUARD_SECONDS = 5;
export const LATE_GUARD_SECONDS = 2 * GUARD_SECONDS;
export const RECLAIM_SECONDS = 2;
export const RECLAIM_REACH = 66;
const FLING_SECONDS = 0.7;
const FLING_PX = 5.5 * TILE;
const DRIFT_SPEED = 13;
/** Bites a torn shadow can take. */
const SHADOW_BITES = 3;

const SHADE_SPEED = 64;
/** Devoured floor is pitch black this long. After that a thin dark stays, as after one Gather Light. */
export const DEEP_SECONDS = 5;
/** Daylight takes a round to clear the thin dark. */
export const DAYLIGHT_SECONDS = 10;
/** His ribbons down a lane: out to the end of it, and then all of them flowing after. The lane hits all that time. */
const SURGE_OUT = 0.45;
const SURGE_FLOW = 0.6;
/** Whoever his ribbons hit is safe from all of them for this long, and is thrown out of the lane meanwhile. */
export const SURGE_AGAIN = 0.2;
const SURGE_KNOCK = 0.18;
/** What the first hit of a wave does to a unit, and every one after that. */
export const SURGE_DAMAGE = { first: 6, next: 3 };
/** Ribbons that have done what they reached out for flow away in this long. */
const FLOW_SECONDS = 0.7;
/** Decree: how fast the dark rolls out, and how far in front of it people end up. */
const DECREE_SPEED = 330;
const DECREE_CARRY = 76;
/** He rides on it. */
const DECREE_RIDE = 26;
/** How far a crystal's light holds the dark back. */
const CRYSTAL_HOLD = 3.5 * TILE;

const LOOK = 240;
const LOOK_STEP = 30;

export interface Crystal extends Vec {
    /** 0 lit, 1 corrupted. */
    k: number;
    r: number;
}

interface Torn extends Vec {
    hero: DemoHero;
    from: Vec;
    to: Vec;
    age: number;
    /** Seconds of guarding left. */
    guard: number;
    hold: number;
    bites: number;
}

/** A tile he has taken the light out of: seconds of pitch black left, then how much thin dark is left on it, 0..1. */
interface Devoured {
    cell: TileCell;
    deep: number;
    dim: number;
}

/** His ribbons going out along a lane. `age` counts from the moment they leave him; before that it is only a warning. */
interface Surge {
    from: Vec;
    to: Vec;
    width: number;
    strike: Strike;
    age: number;
}

/** Which part of its lane a wave covers: from the end that has let go of him to the front, both 0..1. */
function surgeSpan(age: number): { tail: number; head: number } {
    return { tail: clamp((age - SURGE_OUT) / SURGE_FLOW, 0, 1) ** 1.3, head: clamp(age / SURGE_OUT, 0, 1) };
}

function laneOf({ from, to, width }: Pick<Surge, 'from' | 'to' | 'width'>, tail = 0, head = 1): Extract<Shape, { kind: 'lane' }> {
    const at = (k: number) => ({ x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k });
    const [a, b] = [at(tail), at(head)];
    return { kind: 'lane', x0: a.x, y0: a.y, x1: b.x, y1: b.y, w: width };
}

/** How the shots come out of the dark when a light dies. */
export type VolleyPattern = 'rows' | 'slant' | 'cross' | 'run' | 'fans' | 'shatter';

/** A ghost out of the dark. It goes for torn shadows first, and for heroes when there are none. */
interface Shade {
    foe: DemoFoe;
    age: number;
}

export interface KingWorldOptions {
    terrain: TerrainArray;
    heroes: readonly Vec[];
    players?: number;
    king?: Vec;
    /** `dead` ones are dark before the fight gets there. */
    crystals?: readonly (Vec & { dead?: boolean })[];
    /** Which way the light goes out: down the map, or to the right. */
    axis?: 'x' | 'y';
    /** Where the dark starts, in px along that axis. */
    front?: number;
    seed?: number;
    sprite?: string;
    name?: string;
}

export function centreOf(col: number, row: number): Vec {
    return { x: (col + 0.5) * TILE, y: (row + 0.5) * TILE };
}

/** All tiles within `r` tiles of a spot. */
export function disc(at: Vec, r: number): TileCell[] {
    const out: TileCell[] = [];
    const [col, row] = [Math.floor(at.x / TILE), Math.floor(at.y / TILE)];
    for (let dr = -Math.ceil(r); dr <= r; dr++) for (let dc = -Math.ceil(r); dc <= r; dc++) if (Math.hypot(dc, dr) <= r + 0.2) out.push([col + dc, row + dr]);
    return out;
}

export class KingWorld extends DemoWorld {
    readonly king: DemoFoe;
    readonly crystals: Crystal[];
    readonly axis: 'x' | 'y';
    /** The edge of the dark, in px along the axis, and where it is heading. */
    readonly front: { at: number; to: number; speed: number };
    /** Lights that are not crystals. */
    readonly lamps: Light[] = [];
    protected readonly devoured = new Map<number, Devoured>();
    /** Spots of daylight, which clears the thin dark he leaves behind. */
    protected readonly daylight: { x: number; y: number; r: number }[] = [];
    protected readonly torn: Torn[] = [];
    protected readonly shades: Shade[] = [];
    protected feeding: { crystal: Crystal; seconds: number; age: number } | null = null;
    /** His shadow shows on the floor. */
    protected castsShadow = true;
    /** Seconds the altar's light holds him: he can do nothing. */
    protected reeling = 0;
    /** Seconds a torn shadow has to be guarded here. */
    protected guardSeconds = GUARD_SECONDS;
    /** Decree: the line the dark is about to roll out to, and whether it is on its way. */
    protected rolling: { to: number; going: boolean } | null = null;
    /** While a shadow is loose, `each` ghosts come for it every so often, also while its hero stands beside it. */
    protected haunting = { every: 1.5, each: 1 };
    /** How dark unlit floor is. */
    protected night = 0.8;
    /** Which way torn shadows are drawn: towards the chapel. */
    protected toChapel = Math.PI / 2;
    /** Keeps him to part of the room's width, in px. */
    protected aisle: readonly [number, number] | null = null;
    /** Furthest he walks from the dark. Infinity lets him go where he likes. */
    protected lead = LEAD_MAX;
    private readonly slits: { at: Vec; angle: number; age: number; warning: number; dark: boolean }[] = [];
    private readonly surges: Surge[] = [];
    /** When his ribbons last hit each unit. Shared by all of them, so three lanes at once never hit three times. */
    private readonly surged = new Map<string, number>();
    /** Practice dummies his ribbons hit as well, for showing what they do. */
    protected readonly straw: DemoFoe[] = [];
    /** Ribbons that have let go of him. */
    private flows: { from: Vec; to: Vec; width: number; since: number }[] = [];
    private hauntIn = 0;
    /** Crystals the dark has just rolled over. */
    private readonly dying = new Set<Crystal>();
    /** Heroes a pillar has stopped during this Decree. */
    private readonly pinned = new Set<DemoHero>();
    private volleys = 0;
    private readonly orbs: { from: Vec; at: Vec; strike: Strike }[] = [];
    private words: { over: Vec; text: string; left: number; color: string } | null = null;
    /** Marks under heroes whose shadow is about to be cut off. */
    private severing: readonly Strike[] = [];
    /** The darkness ring round each hero: how full it is, and how often it has bitten them since it was last empty. */
    private readonly chill = new Map<DemoHero, { k: number; bites: number }>();
    private readonly play: Script;
    private wait = 0;
    private goalIn = 0;
    override dim = 0.1;

    constructor({ terrain, heroes, players = 1, king, crystals = [], axis = 'y', front = 0, seed, sprite = CONCEPT_SPRITES.fallenKing, name = 'The Fallen King' }: KingWorldOptions) {
        super(own(terrain), seed);
        this.axis = axis;
        this.front = { at: front, to: front, speed: 34 };
        this.crystals = crystals.map(({ x, y, dead }) => ({ x, y, k: dead ? 1 : 0, r: 390 }));
        // Nobody can touch him, so he has no health to show and shots go straight through him.
        this.king = this.addFoe(king ?? { x: this.width / 2, y: this.height / 2 }, sprite, { name, r: KING_RADIUS, maxHp: 1, speed: KING_SPEED, ring: VIOLET, hidden: king === undefined, showBar: false, ghost: true });
        for (let i = 0; i < players; i++) this.arm(this.addHero(heroes[i % heroes.length], PORTRAITS[i % PORTRAITS.length], { brave: i === 0 }));
        this.hazards.push((x, y, ahead) => this.darkDepth(x, y, ahead), (x, y, ahead) => this.surgeDepth(x, y, ahead));
        this.play = this.script();
    }

    /** What happens, one line at a time. */
    protected *script(): Script {
        yield 1;
    }

    // --- Where things are -------------------------------------------------------------

    protected along(v: Vec): number {
        return this.axis === 'y' ? v.y : v.x;
    }

    /** The way the dark moves, as an angle. */
    protected get onward(): number {
        return this.axis === 'y' ? Math.PI / 2 : 0;
    }

    /** A spot by how far along the dark's way it is, and how far across. */
    protected spot(along: number, across: number): Vec {
        return this.axis === 'y' ? { x: across, y: along } : { x: along, y: across };
    }

    private get span(): number {
        return this.axis === 'y' ? this.width : this.height;
    }

    protected isOpen(col: number, row: number): boolean {
        return row >= 0 && col >= 0 && row * TILE < this.height && col * TILE < this.width && TERRAIN_PROPERTIES[this.terrainAt((col + 0.5) * TILE, (row + 0.5) * TILE)].passable;
    }

    /** Full darkness: behind the edge, or on floor he has just devoured. */
    protected inDark(at: Vec): boolean {
        return this.along(at) < this.front.at - 4 || (this.devouredAt(at)?.deep ?? 0) > 0;
    }

    private devouredAt(at: Vec): Devoured | undefined {
        return this.devoured.get(tileKey(Math.floor(at.x / TILE), Math.floor(at.y / TILE)));
    }

    private frontIn(ahead: number): number {
        const { at, to, speed } = this.front;
        return at + clamp(to - at, -speed * ahead, speed * ahead);
    }

    private darkDepth(x: number, y: number, ahead: number): number {
        const edge = this.frontIn(ahead);
        return Math.max(edge > 0 ? edge + 24 - this.along({ x, y }) : 0, (this.devouredAt({ x, y })?.deep ?? 0) > ahead ? 20 : 0);
    }

    /** A lane is dangerous from the moment his ribbons leave him until the last of them has flowed past. */
    private surgeDepth(x: number, y: number, ahead: number): number {
        let worst = 0;
        for (const wave of this.surges) if (wave.age >= 0 && wave.age + ahead < SURGE_OUT + SURGE_FLOW) worst = Math.max(worst, depthInside(laneOf(wave, surgeSpan(wave.age + ahead).tail), x, y, 18));
        return worst;
    }

    // --- The light --------------------------------------------------------------------

    /** The next crystal he will go for: the one the dark reaches first. */
    protected nextCrystal(): Crystal | undefined {
        return this.crystals.filter((c) => c.k === 0 && c !== this.feeding?.crystal).sort((a, b) => this.along(a) - this.along(b) || a.x - b.x || a.y - b.y)[0];
    }

    /** His shadow reaches out for a crystal and drinks it. He fights on meanwhile. */
    protected feed(crystal: Crystal | undefined, seconds = 3): void {
        if (crystal) this.feeding = { crystal, seconds, age: 0 };
    }

    private stepFeeding(dt: number): void {
        const { feeding } = this;
        if (!feeding) return;
        feeding.age += dt;
        // It takes a moment to get there.
        const out = this.reachSeconds(feeding.seconds);
        feeding.crystal.k = Math.max(feeding.crystal.k, clamp((feeding.age - out) / (feeding.seconds - out), 0, 1));
        if (feeding.age < feeding.seconds) return;
        this.feeding = null;
        this.letGo(feeding.crystal);
        this.burst(feeding.crystal, DEEP_VIOLET, 70, 14);
        this.ring(feeding.crystal, 90, VIOLET);
        this.holdLine();
        this.crystalDied(feeding.crystal);
    }

    private reachSeconds(seconds: number): number {
        return Math.min(0.8, seconds * 0.4);
    }

    /** The dark comes up to the light of the next crystal that still burns. */
    protected holdLine(): void {
        const left = this.crystals.filter((c) => c.k < 1).map((c) => this.along(c));
        if (left.length) this.front.to = Math.max(this.front.to, Math.min(...left) - CRYSTAL_HOLD);
    }

    /** Override for what comes with a dying light. */
    protected crystalDied(_crystal: Crystal): void {}

    private stepFront(dt: number): void {
        this.front.at = this.frontIn(dt);
        for (const [key, d] of this.devoured) {
            if (d.deep > 0) d.deep -= dt;
            else if (this.daylight.some((l) => dist(l, centreOf(...d.cell)) < l.r) && (d.dim -= dt / DAYLIGHT_SECONDS) <= 0) this.devoured.delete(key);
        }
        for (const hero of this.heroes) {
            const ring = this.chill.get(hero) ?? { k: 0, bites: 0 };
            this.chill.set(hero, ring);
            if (!this.inDark(hero) || hero.ghost) {
                ring.k = Math.max(0, ring.k - DARKNESS_CORRUPTION_DRAIN_RATE * dt);
                if (ring.k === 0) ring.bites = 0;
                continue;
            }
            ring.k += dt / DARKNESS_HIT_SECONDS;
            if (ring.k < 1) continue;
            this.hurtHero(hero, darknessCorruptionDamage(ring.bites++), true, true);
            ring.k = 0;
        }
    }

    /** Eat the light off these tiles: pitch black for `seconds`, and a thin dark that stays until daylight clears it. */
    protected darken(cells: readonly TileCell[], seconds = DEEP_SECONDS): void {
        for (const cell of cells) if (this.isOpen(...cell)) this.devoured.set(tileKey(...cell), { cell, deep: seconds, dim: 1 });
    }

    // --- His attacks --------------------------------------------------------------------

    protected big(shape: Shape, windup: number, opts: Parameters<DemoWorld['strike']>[2] = {}): Strike {
        return this.strike(shape, windup, { damage: BIG_DAMAGE, from: this.king, ...opts });
    }

    /** Every open tile whose place, seen from `from` and facing `angle`, passes: tiles ahead, and tiles to the side. */
    protected tilesFrom(from: Vec, angle: number, test: (ahead: number, side: number) => boolean): TileCell[] {
        const out: TileCell[] = [];
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
        for (let row = 0; row * TILE < this.height; row++) {
            for (let col = 0; col * TILE < this.width; col++) {
                if (!this.isOpen(col, row)) continue;
                const dx = (col + 0.5) - from.x / TILE;
                const dy = (row + 0.5) - from.y / TILE;
                if (test(dx * cos + dy * sin, dy * cos - dx * sin)) out.push([col, row]);
            }
        }
        return out;
    }

    /** Devour: it hits whoever stands on the pattern as it lands, and the light over those tiles goes with it. */
    protected devour(cells: readonly TileCell[], windup = 1.7, linger = DEEP_SECONDS): void {
        if (cells.length === 0) return;
        this.big(tileShape(cells, TILE), windup, { quiet: true, active: 0.15, onLand: () => this.darken(cells, linger) });
    }

    /** A lump of darkness thrown high. It lands hard and leaves a dark patch; later on it also bursts into shots. */
    protected lob(at: Vec, { r = 58, windup = 1.6, linger = DEEP_SECONDS, burst = 0 }: { r?: number; windup?: number; linger?: number; burst?: number } = {}): void {
        const spot = { x: at.x, y: at.y };
        const strike = this.big({ kind: 'circle', ...spot, r }, windup, {
            onLand: () => {
                this.burst(spot, DEEP_VIOLET, r * 1.3, 14, 0.5);
                this.darken(disc(spot, r / TILE - 0.35), linger);
                const turn = this.rng() * Math.PI;
                for (let i = 0; i < burst; i++) this.darkShot(spot, turn + (i / burst) * Math.PI * 2, 130);
            },
        });
        this.orbs.push({ from: { x: this.king.x, y: this.king.y }, at: spot, strike });
    }

    protected darkShot(at: Vec, angle: number, speed = 150): void {
        this.shoot(at, angle, speed, { r: 7, color: '#b18cff', light: true, damage: 2, life: 5 });
    }

    /**
     * Shots out of the edge of the dark, each told by its line first. `shatter` comes out of the dead crystal instead,
     * so it wants to know which one.
     */
    protected volley(pattern: VolleyPattern, { crystal, warning = 0.9 }: { crystal?: Vec; warning?: number } = {}): void {
        const across = this.span / TILE;
        const flip = this.volleys++ % 2 ? -1 : 1;
        // Leaning towards the far end of the edge, whichever way the edge lies.
        const lean = (a: number) => this.onward + (this.axis === 'y' ? -a : a);
        const fire = (s: number, a = 0, late = 0) => {
            const at = this.spot(this.front.at + 6, s * TILE);
            if (this.isOpen(Math.floor(at.x / TILE), Math.floor(at.y / TILE))) this.slits.push({ at, angle: lean(a), age: 0, warning: warning + late, dark: true });
        };
        const row = (gap: number, first: number, each: (s: number, i: number) => void) => {
            for (let s = first, i = 0; s < across - 1; s += gap, i++) each(s, i);
        };
        switch (pattern) {
            case 'rows':
                row(2.5, 1.5, (s) => fire(s));
                row(2.5, 2.75, (s) => fire(s, 0, 0.75));
                break;
            case 'slant':
                row(2.1, 1.5, (s) => fire(s, 0.55 * flip));
                row(2.1, 2.55, (s) => fire(s, 0.55 * flip, 0.8));
                break;
            case 'cross':
                row(1.9, 1.5, (s) => fire(s, s < across / 2 ? 0.5 : -0.5));
                break;
            case 'run':
                row(1.4, 1.5, (s, i) => fire(flip > 0 ? s : across - s, 0, i * 0.14));
                break;
            case 'fans':
                for (const s of across > 16 ? [0.2, 0.5, 0.8] : [0.28, 0.72]) for (let i = -2; i <= 2; i++) fire(s * across, i * 0.34, s * 0.5);
                break;
            case 'shatter': {
                if (!crystal) return;
                const middle = this.spot(Math.max(this.along(crystal), this.front.at) + 3 * TILE, this.span / 2);
                const angle = Math.atan2(middle.y - crystal.y, middle.x - crystal.x);
                const at = { x: crystal.x, y: crystal.y };
                // It hangs in a wall: the shots start where the floor does.
                for (let i = 0; i < 12 && this.blocked(at.x, at.y, 8); i++) Object.assign(at, { x: at.x + Math.cos(angle) * 10, y: at.y + Math.sin(angle) * 10 });
                for (let i = 0; i < 13; i++) this.slits.push({ at: { ...at }, angle: angle + ((i % 7) / 6 - 0.5) * 2.5 + (i > 6 ? 0.2 : 0), age: 0, warning: warning + (i > 6 ? 0.5 : 0) + (i % 7) * 0.05, dark: true });
                break;
            }
        }
    }

    /**
     * His shadow goes out along the floor as a wave of ribbons: to the end of the lane, and then all of it flows after.
     * Shown first as a red lane. While it runs it hits whoever is in it, throws them out to the side, and leaves them
     * alone for {@link SURGE_AGAIN} seconds. A wall or a pillar in the middle of the lane stops it.
     */
    protected surge(mark: Vec, { from = this.king, width = 104, range = 12 * TILE, windup = 1.3 }: { from?: Vec; width?: number; range?: number; windup?: number } = {}): void {
        const angle = Math.atan2(mark.y - from.y, mark.x - from.x);
        const start = { x: from.x, y: from.y };
        const end = { ...start };
        for (let go = 0; go < range; go += 12) {
            const next = { x: end.x + Math.cos(angle) * 12, y: end.y + Math.sin(angle) * 12 };
            if (go > 60 && this.blocked(next.x, next.y, 8)) break;
            Object.assign(end, next);
        }
        const lane = { from: start, to: end, width };
        const wave: Surge = {
            ...lane,
            age: -1,
            strike: this.big(laneOf(lane), windup, {
                damage: SURGE_DAMAGE.first,
                active: SURGE_OUT + SURGE_FLOW,
                quiet: true,
                from: start,
                again: { every: SURGE_AGAIN, last: this.surged, damage: SURGE_DAMAGE.next },
                onLand: () => {
                    wave.age = 0;
                    Object.assign(wave.strike.shape, laneOf(lane, 0, 0));
                },
                // A shield takes the hit, not the push: nobody has to hold it up until the whole wave has passed.
                onTouch: (hero) => this.throwOut(lane, hero),
            }),
        };
        this.surges.push(wave);
    }

    private stepSurges(dt: number): void {
        for (let i = this.surges.length - 1; i >= 0; i--) {
            const w = this.surges[i];
            if (w.age < 0) continue;
            w.age += dt;
            const { tail, head } = surgeSpan(w.age);
            Object.assign(w.strike.shape, laneOf(w, tail, head));
            for (const foe of this.straw) {
                if (!this.mayHit(w.strike, foe.id) || depthInside(w.strike.shape, foe.x, foe.y, 7) <= 0) continue;
                this.hurtFoe(foe, this.markHit(w.strike, foe.id), undefined, '#ff7a6b');
                this.throwOut(w, foe);
            }
            if (w.age < SURGE_OUT + SURGE_FLOW) continue;
            this.surges.splice(i, 1);
            this.burst(w.to, DEEP_VIOLET, w.width * 0.6, 10, 0.4);
        }
    }

    /** Sideways out of a lane, the short way unless that is walled off. */
    private throwOut({ from, to, width }: Pick<Surge, 'from' | 'to' | 'width'>, unit: DemoHero | DemoFoe): void {
        const angle = Math.atan2(to.y - from.y, to.x - from.x);
        const across = { x: -Math.sin(angle), y: Math.cos(angle) };
        const off = (unit.x - from.x) * across.x + (unit.y - from.y) * across.y;
        const near = off < 0 ? -1 : 1;
        const by = (side: number) => {
            const go = side * (width / 2 + unit.r + 6) - off;
            return { x: across.x * go, y: across.y * go };
        };
        const free = [near, -near].find((side) => this.clearWay(unit, { x: unit.x + by(side).x, y: unit.y + by(side).y }));
        this.knock(unit, by(free ?? near), SURGE_KNOCK);
    }

    /** The ribbons are done here: they let go of him and flow on to where they were reaching. */
    protected letGo(to: Vec, width = 24): void {
        this.flows = this.flows.filter((f) => this.time - f.since < FLOW_SECONDS);
        this.flows.push({ from: { x: this.king.x, y: this.king.y }, to: { x: to.x, y: to.y }, width, since: this.time });
    }

    /**
     * Waves of shots out of his own hands: one broad arc after another towards the heroes. Every arc is told by its
     * lines first and sits in the gaps of the one before, so standing still works for one of them and never for two.
     */
    protected barrage(waves: number, { shots = 9, spread = 1.9, every = 0.8, warning = 0.9 }: { shots?: number; spread?: number; every?: number; warning?: number } = {}): void {
        const near = this.nearestHero(this.king);
        const aim = Math.atan2(near.y - this.king.y, near.x - this.king.x);
        const step = spread / (shots - 1);
        for (let wave = 0; wave < waves; wave++) {
            this.after(wave * every, () => {
                for (let i = 0; i < shots; i++) this.slits.push({ at: { x: this.king.x, y: this.king.y }, angle: aim - spread / 2 + (i + (wave % 2) / 2) * step, age: 0, warning, dark: true });
            });
        }
    }

    /** An arrow from a slit in the wall, told by its line first. */
    protected arrow(at: Vec, angle: number, warning = 0.8): void {
        this.slits.push({ at, angle, age: 0, warning, dark: false });
    }

    private stepSlits(dt: number): void {
        for (let i = this.slits.length - 1; i >= 0; i--) {
            const s = this.slits[i];
            if ((s.age += dt) < s.warning) continue;
            this.slits.splice(i, 1);
            if (s.dark) this.darkShot(s.at, s.angle);
            else this.shoot(s.at, s.angle, 250, { r: 5, color: '#dbe4f0', look: 'arrow', light: true, damage: 2, life: 6 });
        }
        for (let i = this.orbs.length - 1; i >= 0; i--) if (this.orbs[i].strike.landed) this.orbs.splice(i, 1);
    }

    /** A swing of the sceptre at whoever is near. */
    protected *sweep(mark: Vec = this.nearestHero(this.king), windup = 1.25): Script {
        const { king } = this;
        this.big({ kind: 'cone', x: king.x, y: king.y, angle: Math.atan2(mark.y - king.y, mark.x - king.x), half: 0.8, range: 165 }, windup);
        yield windup + 0.3;
    }

    /**
     * Decree. One word, and the dark rolls out over the next `tiles` of floor. It puts out every crystal it passes and
     * carries everyone in its way along. The line shows first how far it will come.
     */
    protected *decree(tiles: number, word: string, warning = 2): Script {
        const { front, king } = this;
        this.rolling = { to: front.at + tiles * TILE, going: false };
        this.speak(king, word, warning, GOLD);
        yield warning;
        this.pinned.clear();
        this.rolling.going = true;
        const usual = front.speed;
        Object.assign(front, { speed: DECREE_SPEED, to: this.rolling.to });
        yield* this.until(() => front.at >= front.to - 1, 4);
        front.speed = usual;
        this.rolling = null;
    }

    /** Where the coming Decree leaves someone who stands at `at`, and whether something stops them on the way. */
    protected landing(at: Vec): { end: Vec; hit: boolean } {
        const line = (this.rolling?.to ?? 0) + DECREE_CARRY;
        const across = this.axis === 'y' ? at.x : at.y;
        let end = { x: at.x, y: at.y };
        for (let s = this.along(at); s < line; s += 12) {
            const next = this.spot(Math.min(line, s + 12), across);
            if (this.blocked(next.x, next.y)) return { end, hit: true };
            end = next;
        }
        return { end, hit: false };
    }

    private stepRolling(dt: number): void {
        for (const c of this.dying) {
            c.k = Math.min(1, c.k + dt * 3.5);
            if (c.k < 1) continue;
            this.dying.delete(c);
            this.burst(c, DEEP_VIOLET, 60, 12);
        }
        if (!this.rolling?.going) return;
        const { at } = this.front;
        for (const c of this.crystals) if (c.k < 1 && this.along(c) < at + TILE) this.dying.add(c);
        const across = (v: Vec) => (this.axis === 'y' ? v.x : v.y);
        for (const hero of this.heroes) {
            if (this.along(hero) >= at + DECREE_CARRY || this.pinned.has(hero)) continue;
            const next = this.spot(at + DECREE_CARRY, across(hero));
            if (!this.blocked(next.x, next.y)) {
                Object.assign(hero, next);
                continue;
            }
            // A pillar in the way: it hurts a little, and the dark goes on without them.
            this.pinned.add(hero);
            this.hurtHero(hero, 3, true, true);
        }
        const { king } = this;
        if (this.along(king) < at + DECREE_RIDE) Object.assign(king, this.spot(at + DECREE_RIDE, across(king)));
    }

    // --- His feet -------------------------------------------------------------------------

    protected moveKing(to: Vec, speed: number, dt: number): boolean {
        const { king } = this;
        const d = dist(king, to);
        const go = Math.min(d, speed * dt);
        if (d < 2) return true;
        const step = { x: ((to.x - king.x) / d) * go, y: ((to.y - king.y) / d) * go };
        const body = 22;
        const stuck = this.blocked(king.x, king.y, body);
        if (stuck || !this.blocked(king.x + step.x, king.y, body)) king.x += step.x;
        if (stuck || !this.blocked(king.x, king.y + step.y, body)) king.y += step.y;
        return false;
    }

    /** Come after the nearest hero, but stay in the light just ahead of the dark. */
    protected *stalk(seconds: number, speed = this.king.speed): Script {
        for (let t = 0; t < seconds; t += DEMO_STEP) {
            const near = this.nearestHero(this.king);
            const edge = this.front.at;
            const along = clamp(this.along(near) - 105, edge + LEAD_MIN, edge + this.lead);
            const [lo, hi] = this.aisle ?? [2 * TILE, this.span - 2 * TILE];
            const across = clamp(this.axis === 'y' ? near.x : near.y, lo, hi);
            const to = this.spot(along, across);
            if (dist(this.king, near) > 100 || this.along(this.king) < edge + LEAD_MIN) this.moveKing(to, speed, DEMO_STEP);
            yield 0;
        }
    }

    protected *walkTo(to: Vec, speed = 90): Script {
        while (!this.moveKing(to, speed, DEMO_STEP)) yield 0;
    }

    protected *until(done: () => boolean, atMost: number): Script {
        for (let t = 0; t < atMost && !done(); t += DEMO_STEP) yield 0;
    }

    // --- Torn shadows ------------------------------------------------------------------------

    /** Cut a hero's shadow loose. It flies towards the chapel, slows down, and drifts on that way. */
    protected tear(hero: DemoHero): void {
        let to: Vec = { x: hero.x, y: hero.y };
        // Shorter, and then further round, until it comes down somewhere a hero can walk to: never over a wall.
        search: for (const turn of [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1]) {
            for (let px = FLING_PX; px >= 2.5 * TILE; px -= TILE / 2) {
                const a = this.toChapel + turn;
                to = { x: hero.x + Math.cos(a) * px, y: hero.y + Math.sin(a) * px };
                if (!this.blocked(to.x, to.y, 26) && this.clearWay(hero, to)) break search;
            }
        }
        this.torn.push({ hero, from: { x: hero.x, y: hero.y }, to, x: hero.x, y: hero.y, age: 0, guard: this.guardSeconds, hold: 0, bites: SHADOW_BITES });
        this.ring(hero, 60, VIOLET);
        this.burst(hero, '#d9ccff', 60, 16);
    }

    /** Mark every hero, then tear their shadows off. It cannot be dodged: where you stand decides where they land. */
    protected *sever(windup = 1.5): Script {
        const marks = this.heroes.map((hero) =>
            this.strike({ kind: 'circle', x: hero.x, y: hero.y, r: 30 }, windup, { damage: 0, color: DEEP_VIOLET, track: (s) => Object.assign(s.shape, { x: hero.x, y: hero.y }), onLand: () => {
                this.letGo(hero);
                this.tear(hero);
            } }),
        );
        this.severing = marks;
        yield windup;
        this.severing = [];
    }

    private stepTorn(dt: number): void {
        if (!this.torn.some((t) => t.age > FLING_SECONDS)) this.hauntIn = 0.3;
        else if ((this.hauntIn -= dt) <= 0) {
            this.hauntIn = this.haunting.every;
            this.haunt(this.haunting.each);
        }
        for (let i = this.torn.length - 1; i >= 0; i--) {
            const t = this.torn[i];
            t.age += dt;
            if (t.age < FLING_SECONDS) {
                const k = 1 - (1 - t.age / FLING_SECONDS) ** 3;
                t.x = t.from.x + (t.to.x - t.from.x) * k;
                t.y = t.from.y + (t.to.y - t.from.y) * k;
                continue;
            }
            const go = DRIFT_SPEED * dt;
            const next = { x: t.x + Math.cos(this.toChapel) * go, y: t.y + Math.sin(this.toChapel) * go };
            if (!this.blocked(next.x, next.y, 26)) Object.assign(t, next);
            if (t.bites <= 0) {
                this.torn.splice(i, 1);
                this.burst(t, DEEP_VIOLET, 80, 18);
                this.say(t, 'shadow lost', '#fca5a5', 18, 1.8);
                this.shadowLost(t.hero);
                continue;
            }
            if (t.guard > 0) {
                t.guard -= dt;
                continue;
            }
            const near = this.heroes.some((h) => dist(h, t) < RECLAIM_REACH);
            t.hold = clamp(t.hold + (near ? dt : -dt * 0.5), 0, RECLAIM_SECONDS);
            if (t.hold < RECLAIM_SECONDS) continue;
            this.torn.splice(i, 1);
            this.ring(t.hero, 70, HERO_RING);
            this.say(t, 'shadow back', '#99f6e4', 17, 1.4);
            this.shadowBack(t.hero, t);
        }
    }

    /** Override for what a reclaimed or eaten shadow does. */
    protected shadowBack(_hero: DemoHero, _at: Vec): void {}
    protected shadowLost(_hero: DemoHero): void {}

    /** Ghosts out of the dark, or wherever the demo puts them. */
    protected spawnShades(spots: readonly Vec[]): void {
        for (const at of spots) {
            const foe = this.addFoe(at, CONCEPT_SPRITES.shade, { r: 16, maxHp: 4, speed: SHADE_SPEED, ring: VIOLET, showBar: false, alpha: 0 });
            this.shades.push({ foe, age: 0 });
        }
    }

    /** `n` spots along the edge of the dark. */
    protected edgeSpots(n: number): Vec[] {
        const shift = this.rng();
        return Array.from({ length: n }, (_, i) => this.spot(Math.max(TILE * 1.2, this.front.at - 8), clamp((((i + shift) / n) % 1) * this.span, 1.6 * TILE, this.span - 1.6 * TILE)));
    }

    /** Ghosts all round every torn shadow, just out of reach. */
    private haunt(count: number): void {
        for (const t of this.torn) {
            if (t.age < FLING_SECONDS) continue;
            const turn = this.rng() * Math.PI * 2;
            for (let i = 0; i < count; i++) {
                for (let tries = 0; tries < 8; tries++) {
                    const a = turn + (i / count) * Math.PI * 2 + tries * 0.8;
                    const at = { x: t.x + Math.cos(a) * 205, y: t.y + Math.sin(a) * 205 };
                    if (this.blocked(at.x, at.y, 14)) continue;
                    this.spawnShades([at]);
                    break;
                }
            }
        }
    }

    private stepShades(dt: number): void {
        for (let i = this.shades.length - 1; i >= 0; i--) {
            const shade = this.shades[i];
            const { foe } = shade;
            shade.age += dt;
            foe.alpha = clamp(shade.age / 0.5, 0, 0.95);
            const gone = (color: string) => {
                this.burst(foe, color, 34, 8, 0.4);
                this.removeFoe(foe);
                this.shades.splice(i, 1);
            };
            if (foe.hp <= 0) {
                gone('#ffffff');
                continue;
            }
            const prey = this.torn.filter((t) => t.age > FLING_SECONDS).sort((a, b) => dist(a, foe) - dist(b, foe))[0];
            if (prey) {
                this.moveFoe(foe, prey, foe.speed, dt);
                if (dist(foe, prey) > 26) continue;
                prey.bites--;
                this.say(prey, 'bitten', '#fca5a5', 14);
                gone(DEEP_VIOLET);
                continue;
            }
            const hero = this.nearestHero(foe);
            this.moveFoe(foe, hero, foe.speed, dt);
            if (dist(foe, hero) > 30) continue;
            if (!this.saved(hero, foe)) this.hurtHero(hero, 2, true, true);
            gone(DEEP_VIOLET);
        }
    }

    // --- Heroes -------------------------------------------------------------------------------

    /** Somewhere this hero has to be, and how close is close enough. Override to give them an errand. */
    protected errand(hero: DemoHero): { at: Vec; within: number } | null {
        const mine = this.torn.filter((t) => t.hero === hero);
        const list = mine.length ? mine : this.torn;
        if (!list.length) return null;
        const open = list.filter((t) => t.guard > 0);
        if (open.length) return { at: { x: open.reduce((n, t) => n + t.x, 0) / open.length, y: open.reduce((n, t) => n + t.y, 0) / open.length }, within: 74 };
        const next = list.reduce((a, b) => (dist(a, hero) <= dist(b, hero) ? a : b));
        return { at: next, within: 50 };
    }

    protected target(hero: DemoHero): DemoFoe | undefined {
        const nearest = (foes: readonly DemoFoe[], to: Vec, reach: number) => foes.filter((f) => f.hp > 0 && dist(f, to) < reach).sort((a, b) => dist(a, to) - dist(b, to))[0];
        const ghosts = this.shades.map((s) => s.foe);
        const guarded = this.torn.map((t) => nearest(ghosts, t, 230)).filter((f) => f !== undefined);
        return nearest(guarded, hero, 420) ?? nearest(ghosts, hero, 420);
    }

    /** What standing at `at` costs this hero. */
    protected stand(hero: DemoHero, at: Vec): number {
        const { king } = this;
        let cost = dist(hero, at) * 0.3;
        const errand = this.errand(hero);
        if (errand) cost += Math.max(0, dist(at, errand.at) - errand.within) * 1.1;
        else if (!king.hidden) {
            cost += Math.abs(dist(at, king) - (hero.brave ? 150 : 210)) * 0.5;
        }
        for (const s of this.strikes) if (!s.light && !s.foretold && !s.landed && s.damage > 0 && depthInside(s.shape, at.x, at.y, 20) > 0) cost += 500;
        const shade = Math.max(this.front.to, this.front.at) + 46 - this.along(at);
        if (this.front.to > 0 && shade > 0) cost += 400 + shade * 2;
        if ((this.devouredAt(at)?.deep ?? 0) > 0) cost += 260;
        if (this.rolling && this.landing(at).hit) cost += 240;
        for (const { foe } of this.shades) cost += Math.max(0, 60 - dist(foe, at)) * 0.4;
        for (const h of this.heroes) if (h !== hero) cost += Math.max(0, 80 - dist(h, at)) * 0.8;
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
            if (hero.held) continue;
            const errand = this.errand(hero);
            const spots: Vec[] = [hero.goal ?? hero, ...(errand ? [errand.at] : [])];
            for (let dx = -LOOK; dx <= LOOK; dx += LOOK_STEP) for (let dy = -LOOK; dy <= LOOK; dy += LOOK_STEP) spots.push({ x: hero.x + dx, y: hero.y + dy });
            let best: Vec = hero;
            let bestCost = Infinity;
            spots.forEach((at, i) => {
                // Staying with the last choice is a little better, so nobody dithers.
                const cost = this.stand(hero, at) - (i === 0 ? 18 : 0);
                if (cost >= bestCost || this.blocked(at.x, at.y) || !this.clearWay(hero, at)) return;
                bestCost = cost;
                best = at;
            });
            hero.goal = { x: best.x, y: best.y };
        }
    }

    override onHeroShotLands(foe: DemoFoe, damage: number): void {
        this.hurtFoe(foe, damage);
    }

    // --- The clock -----------------------------------------------------------------------------

    override update(dt: number, _input: DemoInput): void {
        this.wait -= dt;
        while (this.wait <= 0) {
            const { value, done } = this.play.next();
            this.wait = done ? Infinity : Math.max(value, 1e-6);
        }
        this.reeling = Math.max(0, this.reeling - dt);
        if (this.words && (this.words.left -= dt) <= 0) this.words = null;
        this.stepFeeding(dt);
        this.stepFront(dt);
        this.stepSlits(dt);
        this.stepSurges(dt);
        this.stepRolling(dt);
        this.stepTorn(dt);
        this.stepShades(dt);
        this.stepGoals(dt);
        for (const h of this.heroes) {
            this.fireAt(h, this.target(h), dt, { every: 0.6, damage: 4, range: 460 });
        }
    }

    // --- Words ------------------------------------------------------------------------------------

    /** Somebody says something on the map. */
    protected speak(over: Vec, text: string, seconds = 2.8, color = '#f3f0ff'): void {
        this.words = { over, text, left: seconds, color };
    }

    // --- Looks ------------------------------------------------------------------------------------

    /** Paint the room itself, before the light. */
    protected paintFloor(_p: Painter): void {}

    /** How big crystals are drawn. */
    protected crystalSize = 1.6;

    protected lights(): Light[] {
        return [
            ...this.crystals.filter((c) => c.k < 1).map((c) => ({ x: c.x, y: c.y, r: c.r, strength: 0.96 * (1 - c.k), glow: `rgba(255,190,90,${0.1 * (1 - c.k)})` })),
            ...this.lamps,
            ...this.heroes.map((h) => ({ x: h.x, y: h.y, r: 95, strength: 0.45 })),
        ];
    }

    override paintUnder(p: Painter): void {
        const { king, time, front } = this;
        this.paintFloor(p);
        p.darkness(this.night, this.lights());
        const size = { w: this.width, h: this.height };
        const edgeRush = this.rolling ? (this.rolling.going ? 1 : 0.35) : 0;
        paintDarkEdge(p, this.axis, front.at, size, edgeRush ? time * 2 : time, 0.7 + edgeRush * 0.2, edgeRush);
        paintDevoured(p, [...this.devoured.values()].map(({ cell, deep, dim }) => ({ cell, deep: clamp(deep / 0.8, 0, 1), dim })), time);
        for (const l of this.daylight) {
            p.limit(l, l.r, '#fff3c4', { alpha: 0.7, dash: [3, 9], fill: 0.08 });
            p.text(l.x, l.y + l.r - 26, 'daylight', { size: 15, color: '#fff3c4' });
        }
        if (this.castsShadow && !king.hidden && king.sprite === CONCEPT_SPRITES.fallenKing) paintKingShadow(p, king, this.onward + Math.PI + Math.sin(time * 0.9) * 0.12, 74 + Math.sin(time * 1.7) * 6, king.r);
        for (const c of this.crystals) paintCrystal(p, c, c.k, this.crystalSize);
        if (this.feeding) this.reach(p, king, this.feeding.crystal, this.feeding.age / this.reachSeconds(this.feeding.seconds));
        for (const { from, to, width, age } of this.surges) if (age >= 0) paintRibbons(p, { from, to, width, time, ...surgeSpan(age) });
        for (const { from, to, width, since } of this.flows) paintRibbons(p, { from, to, width, time, head: 1, tail: ((time - since) / FLOW_SECONDS) ** 1.3 });
        if (this.rolling && !this.rolling.going) {
            const line = this.rolling.to;
            p.line(this.spot(line, 0), this.spot(line, this.span), GOLD, 3, [14, 10]);
            for (const hero of this.heroes) {
                const { end, hit } = this.landing(hero);
                if (dist(end, hero) < 14) continue;
                p.line(hero, end, hit ? '#fca5a5' : 'rgba(255,211,107,0.85)', 3, [8, 8]);
                p.limit(end, hero.r, hit ? '#fca5a5' : GOLD, { alpha: 0.9, dash: [5, 5] });
            }
        }
        for (const s of this.slits) {
            const k = s.age / s.warning;
            const far = this.wallFrom(s);
            p.line(s.at, far, s.dark ? `rgba(177,140,255,${0.12 + 0.34 * k})` : `rgba(219,228,240,${0.12 + 0.36 * k})`, 2, [4, 7]);
            p.disc(s.at, 4 + 5 * k, s.dark ? `rgba(177,140,255,${0.4 + 0.6 * k})` : `rgba(255,214,150,${0.4 + 0.6 * k})`);
        }
        for (const s of this.severing) {
            if (s.shape.kind !== 'circle') continue;
            this.reach(p, king, s.shape, (s.age / s.windup) * 1.15);
            const a = this.toChapel;
            p.line(s.shape, { x: s.shape.x + Math.cos(a) * 120, y: s.shape.y + Math.sin(a) * 120 }, 'rgba(201,179,255,0.7)', 3, [6, 8]);
        }
        for (const t of this.torn) {
            p.line(t.hero, t, 'rgba(78,205,196,0.4)', 2, [3, 7]);
            if (t.age < FLING_SECONDS) continue;
            const ready = t.guard <= 0;
            p.limit(t, RECLAIM_REACH, ready ? HERO_RING : DEEP_VIOLET, { fill: ready ? 0.16 : 0.08, alpha: ready ? 1 : 0.65, dash: ready ? [] : [6, 7], width: ready ? 3 : 2 });
        }
    }

    /** Thin ribbons, `head` of the way to something he wants. */
    protected reach(p: Painter, from: Vec, to: Vec, head: number, tail = 0): void {
        paintRibbons(p, { from, to, head, tail, width: 24, time: this.time });
    }

    /** Where a shot from here hits a wall. */
    private wallFrom({ at, angle }: { at: Vec; angle: number }): Vec {
        const end = { ...at };
        for (let i = 0; i < 90 && !this.blocked(end.x + Math.cos(angle) * 10, end.y + Math.sin(angle) * 10, 1); i++) {
            end.x += Math.cos(angle) * 10;
            end.y += Math.sin(angle) * 10;
        }
        return end;
    }

    override paintOver(p: Painter): void {
        const { king, time } = this;
        for (const { from, at, strike } of this.orbs) {
            const k = clamp(strike.age / strike.windup, 0, 1);
            const orb = { x: from.x + (at.x - from.x) * k, y: from.y + (at.y - from.y) * k - Math.sin(k * Math.PI) * 170 };
            p.disc(orb, 15, 'rgba(139,92,246,0.35)');
            p.disc(orb, 10, '#12081f', '#b18cff', 3);
        }
        for (const t of this.torn) {
            const flying = t.age < FLING_SECONDS;
            paintTornShadow(p, t, t.hero.portrait, { time, heading: flying ? Math.atan2(t.to.y - t.from.y, t.to.x - t.from.x) : this.toChapel, r: 19 });
            if (flying) continue;
            const top = { x: t.x, y: t.y - 42 };
            if (t.guard > 0) {
                p.clock(top, 11, t.guard / this.guardSeconds, VIOLET);
            } else {
                p.clock(top, 13, t.hold / RECLAIM_SECONDS, HERO_RING);
                p.text(t.x, t.y + 49, 'stand here', { size: 14, color: '#99f6e4' });
            }
            for (let i = 0; i < SHADOW_BITES; i++) p.disc({ x: t.x + (i - 1) * 11, y: t.y + 33 }, 3.6, i < t.bites ? '#f5f3ff' : '#3b1d1d', '#000', 1);
        }
        for (const [hero, ring] of this.chill) paintNeedles(p, hero, hero.r, ring.k);
        if (this.reeling > 0) {
            for (let i = 0; i < 3; i++) {
                const a = time * 4 + (i * Math.PI * 2) / 3;
                p.disc({ x: king.x + Math.cos(a) * 26, y: king.y - 44 + Math.sin(a) * 7 }, 4.5, '#ffe08a');
            }
        }
        if (this.words) paintBubble(p, this.words.over, this.words.text, this.words.color, { x: 0, w: this.width });
    }
}
