/**
 * Heroes that play a turn based fight by themselves, for soak tests of boss fights. At every order pause a bot looks
 * at what is coming (`Threat`, handed in by the fight's own harness), works out where it could be when each of them
 * lands at walking speed, and gives one order: attack, walk or dodge.
 *
 * - `careful` leaves every big attack it can leave, only attacks when that costs no more than a scratch and nothing that
 *   was announced (`Threat.announced`), and keeps out of the places the fight says it should not linger in
 *   (`HeroBotView.keepOut`).
 * - `greedy` does not look at light attacks, and at a big one only when it thinks it has to leave right now. It does
 *   not count the time its own attack holds it, so it is sometimes late.
 *
 * Seedless and pure in the engine's state, so the same battle gets the same orders.
 */

import { getUnaffordableResourceId } from '../../abilities/abilityAffordability';
import { getAbility } from '../../abilities/AbilityRegistry';
import { AbilityPhase, normalizeAbilityTimingsToIntervals, resolveAbilityTimingEntries } from '../../abilities/abilityTimings';
import { canUseAbilityNow } from '../../abilities/abilityUses';
import type { Point, WorldRect } from '../../abilities/strikeShapes';
import { buildAiSelectTargets } from '../../abilities/targeting';
import { clampWalkToChain } from '../../game/chains/chainGeometry';
import type { GameEngine } from '../../game/GameEngine';
import { getActorTempo } from '../../game/time/actorClock';
import type { BattleOrder } from '../../game/types';
import type { Unit } from '../../game/units/Unit';
import { hasLineOfWalk, NAV_AGENT_HALF_WIDTH } from '../../pathfinding/lineOfWalk';
import { buildPlayerPixelMove } from '../../terrain/playerMovePath';
import { CELL_SIZE } from '../../terrain/TerrainGrid';

export const DODGE_ID = '0101';
const DODGE_PX = 140;
const DODGE_SEC = 0.4;

const DIRECTIONS = 16;
const WALK_STEPS_PX = [30, 60, 90, 130, 180, 240, 320, 420];
/** Threats that last are looked at this often. */
const SAMPLE_SEC = 0.05;
/** A careful bot attacks through this much light damage. */
const SCRATCH = 2;
/** A careful bot wants to be clear this long before something lands. */
const CAREFUL_EARLY_SEC = 0.12;
/** How long before it has to leave a greedy bot leaves. */
const GREEDY_MARGIN_SEC = 0.35;

/** Something that is going to hurt. Times are world times. */
export interface Threat {
    abilityId: string;
    damage: number;
    /** One of the fight's big attacks. */
    big: boolean;
    /** Light, but shown well before it hurts, e.g. an arrow out of a wall: a careful bot does not start a blow through it. */
    announced?: boolean;
    /** From when until when it hurts. The same for one that lands at once. */
    from: number;
    until: number;
    /** Would it hurt `hero` standing at (x, y) at world time `at`? */
    touches(hero: Unit, x: number, y: number, at: number): boolean;
}

/** Walking speed (world px a second) of a hero at (x, y) at world time `at`: for fights with slow floor. */
export type SpeedAt = (hero: Unit, x: number, y: number, at: number) => number;

export interface HeroBotView {
    threats: readonly Threat[];
    /** What to attack, best first. The first one in reach of an attack that is ready is attacked. */
    prey: readonly Unit[];
    /** Whom to stay near. */
    foe: Unit | null;
    /** The floor to stay on. */
    floor: WorldRect;
    /** Circles a careful bot does not end a walk in. */
    keepOut: readonly { x: number; y: number; r: number }[];
    /** Default: the speed the hero has now, everywhere. */
    speedAt?: SpeedAt;
    /** Bad ground: px of detour it is worth to a careful bot to stay off it, 0 where it is good. It does not attack its foe from there. */
    avoid?: (x: number, y: number) => number;
    /** A spot that is worth going to (px of detour it is worth), e.g. where a chain trips a charge. */
    bonus?: (x: number, y: number) => number;
    /** Px of detour it is worth to a careful bot not to walk straight from here to there, e.g. over a floor plate. */
    crossing?: (from: Point, to: Point) => number;
    /** Places to look at besides the ones all round it, e.g. the next corners of a path. */
    spots?: readonly Point[];
}

export interface HeroBotAttack {
    abilityId: string;
    /** Farthest the edge of its target may be from the bot's centre. */
    reachPx: number;
}

export type HeroBotStyle = 'careful' | 'greedy';

/** Where a bot is over time: held at `hold` for `heldSec`, then straight to `to`. */
interface Route {
    hold: Point;
    heldSec: number;
    to: Point;
    /** Nothing touches it for this long. */
    safeSec: number;
}

interface Cost {
    big: number;
    light: number;
    /** How much of the light damage was announced. */
    announced: number;
}

function distance(a: Point, b: Point): number {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

/** World px a world second, in slow ground too. */
export function heroWalkSpeed(engine: GameEngine, hero: Unit): number {
    return hero.speed * getActorTempo(hero, engine);
}

function onFloor(floor: WorldRect, hero: Unit, p: Point): boolean {
    const pad = hero.radius;
    return p.x >= floor.x + pad && p.x <= floor.x + floor.w - pad && p.y >= floor.y + pad && p.y <= floor.y + floor.h - pad;
}

/** Can `hero` walk in a straight line from `from` to `to` and stand there? */
export function isWalkable(engine: GameEngine, hero: Unit, floor: WorldRect, from: Point, to: Point): boolean {
    const terrain = engine.terrainManager;
    if (!terrain || !onFloor(floor, hero, to) || !terrain.isPassable(to.x, to.y)) return false;
    const held = clampWalkToChain(engine, hero, to.x, to.y);
    if (distance(held, to) > 1) return false;
    // Pressed against a wall or its corner there is no room beside any line along it. The game walks them on from there all the same.
    const room = NAV_AGENT_HALF_WIDTH;
    const isAtWall = [-room, 0, room].some((dx) => [-room, 0, room].some((dy) => !terrain.isPassable(from.x + dx, from.y + dy)));
    return hasLineOfWalk(terrain.nav, 'default', from.x, from.y, to.x, to.y, isAtWall ? 0 : room);
}

const middleOfCell = ({ x, y }: Point): Point => ({
    x: (Math.floor(x / CELL_SIZE) + 0.5) * CELL_SIZE,
    y: (Math.floor(y / CELL_SIZE) + 0.5) * CELL_SIZE,
});

/** Spots round `from` the hero could walk to. The first is where it stands. */
function spotsRound(engine: GameEngine, hero: Unit, floor: WorldRect, from: Point): Point[] {
    const spots: Point[] = [{ x: from.x, y: from.y }];
    for (let i = 0; i < DIRECTIONS; i++) {
        const angle = (i / DIRECTIONS) * Math.PI * 2;
        for (const px of WALK_STEPS_PX) {
            const spot = { x: from.x + Math.cos(angle) * px, y: from.y + Math.sin(angle) * px };
            if (isWalkable(engine, hero, floor, from, spot)) spots.push(spot);
        }
    }
    if (spots.length === 1) {
        // Shoved onto the edge of a wall there is no straight line anywhere, but the game still walks them off it.
        const middle = middleOfCell(from);
        const held = clampWalkToChain(engine, hero, middle.x, middle.y);
        const isOpen = engine.terrainManager?.isPassable(middle.x, middle.y) === true;
        if (isOpen && onFloor(floor, hero, middle) && distance(held, middle) <= 1) spots.push(middle);
    }
    return spots;
}

/** Where the hero is `sec` from now on this route. */
type Trace = (sec: number) => Point;

/** Walk the route at the speed of the floor it crosses. */
function traceRoute(engine: GameEngine, hero: Unit, route: Route, speedAt: SpeedAt): Trace {
    const spots: Point[] = [route.hold];
    return (sec) => {
        const walked = Math.max(0, sec - route.heldSec) / SAMPLE_SEC;
        while (spots.length <= Math.ceil(walked)) {
            const at = spots[spots.length - 1]!;
            const left = distance(at, route.to);
            const step = speedAt(hero, at.x, at.y, engine.gameTime + route.heldSec + spots.length * SAMPLE_SEC) * SAMPLE_SEC;
            const share = left > step ? step / left : 1;
            spots.push({ x: at.x + (route.to.x - at.x) * share, y: at.y + (route.to.y - at.y) * share });
        }
        const [from, to] = [spots[Math.floor(walked)]!, spots[Math.ceil(walked)]!];
        const share = walked - Math.floor(walked);
        return { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
    };
}

/** `earlySec`: it has to be clear already this long before the threat hurts. */
function isTouchedOn(engine: GameEngine, hero: Unit, trace: Trace, safeSec: number, threat: Threat, earlySec = 0): boolean {
    const now = engine.gameTime;
    for (let at = Math.max(threat.from, now); ; at += SAMPLE_SEC) {
        const time = Math.min(at, threat.until);
        if (time - now > safeSec) {
            const { x, y } = trace(Math.max(0, time - now - earlySec));
            if (threat.touches(hero, x, y, time)) return true;
        }
        if (at >= threat.until) return false;
    }
}

/** Is it going to hurt a hero who stays where they are? */
export function hurtsStandingStill(engine: GameEngine, hero: Unit, threat: Threat): boolean {
    return isTouchedOn(engine, hero, () => hero, 0, threat);
}

function costOf(
    engine: GameEngine,
    hero: Unit,
    route: Route,
    threats: readonly Threat[],
    speedAt: SpeedAt,
    earlySec: number,
): Cost {
    const cost: Cost = { big: 0, light: 0, announced: 0 };
    const trace = traceRoute(engine, hero, route, speedAt);
    for (const threat of threats) {
        if (!isTouchedOn(engine, hero, trace, route.safeSec, threat, earlySec)) continue;
        cost[threat.big ? 'big' : 'light'] += threat.damage;
        if (threat.announced && !threat.big) cost.announced += threat.damage;
    }
    return cost;
}

function walkRoute(from: Point, to: Point, heldSec = 0): Route {
    return { hold: { x: from.x, y: from.y }, heldSec, to, safeSec: 0 };
}

const total = (cost: Cost): number => cost.big * 4 + cost.light;

/** Px between the spots `findWayOut` looks at. */
const LATTICE_PX = 12;
const LATTICE_STEPS = [
    [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1],
    [2, 1], [1, 2], [-1, 2], [-2, 1], [-2, -1], [-1, -2], [1, -2], [2, -1],
] as const;

/**
 * The nearest spot (in walking time) where a strike that lands at once does not touch the hero, reached before it
 * lands when setting off after `delaySec`. Round corners, on the hero's chain, at the speed of the floor. Null = no
 * way out on foot.
 */
export function findWayOut(
    engine: GameEngine,
    hero: Unit,
    floor: WorldRect,
    threat: Threat,
    delaySec = 0,
    speedAt: SpeedAt = () => heroWalkSpeed(engine, hero),
): { to: Point; arrivesAt: number } | null {
    const terrain = engine.terrainManager;
    if (!terrain) return null;
    const lands = threat.from;
    const spotOf = (key: string): Point => {
        const [i, j] = key.split(',').map(Number) as [number, number];
        return { x: hero.x + i * LATTICE_PX, y: hero.y + j * LATTICE_PX };
    };
    const arrival = new Map<string, number>([['0,0', engine.gameTime + delaySec]]);
    const open = new Set<string>(['0,0']);
    const closed = new Set<string>();
    while (open.size > 0) {
        let key = '';
        let at = Infinity;
        for (const candidate of open) {
            const time = arrival.get(candidate)!;
            if (time < at) [key, at] = [candidate, time];
        }
        open.delete(key);
        closed.add(key);
        if (at > lands && key !== '0,0') return null;
        const from = spotOf(key);
        if (!threat.touches(hero, from.x, from.y, lands)) return { to: from, arrivesAt: at };
        const [i, j] = key.split(',').map(Number) as [number, number];
        const speed = Math.max(1, speedAt(hero, from.x, from.y, at));
        for (const [di, dj] of LATTICE_STEPS) {
            const next = `${i + di},${j + dj}`;
            if (closed.has(next)) continue;
            const time = at + (Math.hypot(di, dj) * LATTICE_PX) / speed;
            if (time > lands || time >= (arrival.get(next) ?? Infinity)) continue;
            if (!isWalkable(engine, hero, floor, from, spotOf(next))) continue;
            arrival.set(next, time);
            open.add(next);
        }
    }
    return null;
}

/** Could the hero still walk clear of `threat`, setting off after `delaySec`? */
export function canWalkClear(
    engine: GameEngine,
    hero: Unit,
    floor: WorldRect,
    threat: Threat,
    delaySec = 0,
    speedAt?: SpeedAt,
): boolean {
    if (threat.from === threat.until) return findWayOut(engine, hero, floor, threat, delaySec, speedAt) !== null;
    // One that moves: straight walks only, so a yes is sure and a no may still be a way round a corner.
    const speed: SpeedAt = speedAt ?? (() => heroWalkSpeed(engine, hero));
    const reach = Math.max(0, threat.until - engine.gameTime - delaySec) * hero.speed;
    const isHit = (to: Point) => isTouchedOn(engine, hero, traceRoute(engine, hero, walkRoute(hero, to, delaySec), speed), 0, threat);
    if (!isHit(hero)) return true;
    for (let px = 6; px <= reach; px += 6) {
        for (let i = 0; i < DIRECTIONS * 2; i++) {
            const angle = (i / (DIRECTIONS * 2)) * Math.PI * 2;
            const to = { x: hero.x + Math.cos(angle) * px, y: hero.y + Math.sin(angle) * px };
            if (!isHit(to) && isWalkable(engine, hero, floor, hero, to)) return true;
        }
    }
    return false;
}

/** Local seconds at the start of a cast in which its caster stands still. */
function rootedSec(engine: GameEngine, hero: Unit, abilityId: string): number {
    const ability = getAbility(abilityId)!;
    const intervals = normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(ability, hero, engine));
    const cooldown = intervals.filter((i) => i.abilityPhase === AbilityPhase.Cooldown).map((i) => i.start);
    return Math.min(...(cooldown.length > 0 ? cooldown : intervals.map((i) => i.end)));
}

function isReady(hero: Unit, abilityId: string): boolean {
    const ability = getAbility(abilityId);
    return !!ability && hero.abilities.includes(abilityId) && canUseAbilityNow(hero, ability) && getUnaffordableResourceId(hero, ability) === null;
}

export class HeroBot {
    constructor(
        private readonly engine: GameEngine,
        private readonly style: HeroBotStyle,
        private readonly attacks: readonly HeroBotAttack[],
    ) {}

    order(hero: Unit, view: HeroBotView): BattleOrder {
        return this.style === 'careful' ? this.carefulOrder(hero, view) : this.greedyOrder(hero, view);
    }

    private carefulOrder(hero: Unit, view: HeroBotView): BattleOrder {
        const walk = this.roundCorners(hero, view, this.bestWalk(hero, view, view.threats, 0));
        const dodge = walk.cost.big > 0 ? this.bestDodge(hero, view) : null;
        const dodgeHelps = dodge !== null && dodge.cost.big < walk.cost.big;
        const attack = this.readyAttack(hero, view);
        const isBadGround = (view.avoid?.(hero.x, hero.y) ?? 0) > 0;
        if (attack && !(isBadGround && attack.target === view.foe)) {
            const heldSec = CAREFUL_EARLY_SEC + rootedSec(this.engine, hero, attack.abilityId) / getActorTempo(hero, this.engine);
            const after = this.bestWalk(hero, view, view.threats, heldSec);
            // Going to be hit whatever it does: then it may as well hit back.
            const isDoomed = walk.cost.big > 0 && !dodgeHelps;
            const isScratch = after.cost.light <= walk.cost.light + SCRATCH && after.cost.announced <= walk.cost.announced;
            if (isDoomed || (after.cost.big === 0 && isScratch)) {
                return this.attackOrder(hero, attack, after.to);
            }
        }
        return dodgeHelps ? this.dodgeOrder(hero, dodge.to) : this.walkOrder(hero, walk.to);
    }

    private greedyOrder(hero: Unit, view: HeroBotView): BattleOrder {
        const { engine } = this;
        const speed = heroWalkSpeed(engine, hero);
        const big = view.threats.filter((t) => t.big);
        const due = big.filter((t) => isTouchedOn(engine, hero, () => hero, 0, t));
        const walk = this.bestWalk(hero, view, big, 0, due.length > 0);
        const mustGo = due.some((t) => t.from - engine.gameTime <= distance(hero, walk.to) / Math.max(1, speed) + GREEDY_MARGIN_SEC);
        const attack = this.readyAttack(hero, view);
        if (attack && !mustGo) return this.attackOrder(hero, attack, null);
        if (walk.cost.big > 0 && mustGo) {
            const dodge = this.bestDodge(hero, view);
            if (dodge && dodge.cost.big < walk.cost.big) return this.dodgeOrder(hero, dodge.to);
        }
        return this.walkOrder(hero, walk.to);
    }

    /** The first prey an attack that is ready reaches. */
    private readyAttack(hero: Unit, view: HeroBotView): { abilityId: string; target: Unit } | null {
        for (const target of view.prey) {
            for (const { abilityId, reachPx } of this.attacks) {
                if (distance(hero, target) - target.radius > reachPx || !isReady(hero, abilityId)) continue;
                return { abilityId, target };
            }
        }
        return null;
    }

    /** Where it would like to be: in reach of the foe with something ready to use, a little farther off without. */
    private wantedDistance(hero: Unit, view: HeroBotView): number {
        const ready = this.attacks.filter((a) => isReady(hero, a.abilityId)).map((a) => a.reachPx);
        const foe = view.foe?.radius ?? 0;
        return ready.length > 0 ? Math.min(...ready) + foe - 8 : 170;
    }

    private bestWalk(
        hero: Unit,
        view: HeroBotView,
        threats: readonly Threat[],
        heldSec: number,
        shortest = false,
    ): { to: Point; cost: Cost } {
        const { engine } = this;
        const speedAt = view.speedAt ?? (() => heroWalkSpeed(engine, hero));
        const earlySec = this.style === 'careful' ? CAREFUL_EARLY_SEC : 0;
        const wanted = this.wantedDistance(hero, view);
        let best: { to: Point; cost: Cost; score: number } | null = null;
        const further = (view.spots ?? []).filter((spot) => isWalkable(engine, hero, view.floor, hero, spot));
        for (const to of [...spotsRound(engine, hero, view.floor, hero), ...further]) {
            const cost = costOf(engine, hero, walkRoute(hero, to, heldSec), threats, speedAt, earlySec);
            let score = total(cost) * 1000 + distance(hero, to) * (shortest ? 5 : 0.1);
            if (view.foe) score += Math.abs(distance(to, view.foe) - wanted) * (shortest ? 0.1 : 1);
            if (this.style === 'careful') {
                for (const zone of view.keepOut) score += Math.max(0, zone.r - distance(to, zone)) * 2;
                score += view.avoid?.(to.x, to.y) ?? 0;
                score += view.crossing?.(hero, to) ?? 0;
            }
            score -= view.bonus?.(to.x, to.y) ?? 0;
            if (!best || score < best.score) best = { to, cost, score };
        }
        return best!;
    }

    /** No straight walk leads out of a big attack: take the way round a corner, if there is one. */
    private roundCorners(hero: Unit, view: HeroBotView, walk: { to: Point; cost: Cost }): { to: Point; cost: Cost } {
        if (walk.cost.big === 0) return walk;
        const next = view.threats
            .filter((t) => t.big && t.from === t.until && t.touches(hero, hero.x, hero.y, t.from))
            .sort((a, b) => a.from - b.from)[0];
        const way = next && findWayOut(this.engine, hero, view.floor, next, 0, view.speedAt);
        return way ? { to: way.to, cost: { ...walk.cost, big: 0 } } : walk;
    }

    private bestDodge(hero: Unit, view: HeroBotView): { to: Point; cost: Cost } | null {
        if (!isReady(hero, DODGE_ID)) return null;
        const { engine } = this;
        const speedAt = view.speedAt ?? (() => heroWalkSpeed(engine, hero));
        let best: { to: Point; cost: Cost } | null = null;
        for (let i = 0; i < DIRECTIONS; i++) {
            const angle = (i / DIRECTIONS) * Math.PI * 2;
            const to = { x: hero.x + Math.cos(angle) * DODGE_PX, y: hero.y + Math.sin(angle) * DODGE_PX };
            if (!isWalkable(engine, hero, view.floor, hero, to)) continue;
            const cost = costOf(engine, hero, { hold: to, heldSec: DODGE_SEC, to, safeSec: DODGE_SEC }, view.threats, speedAt, 0);
            if (!best || total(cost) < total(best.cost)) best = { to, cost };
        }
        return best;
    }

    // --- Orders ---------------------------------------------------------------------

    private moveTo(hero: Unit, to: Point): Pick<BattleOrder, 'movePath' | 'moveTargetPixel'> {
        const terrain = this.engine.terrainManager;
        if (!terrain || distance(hero, to) < 4) return {};
        const move = buildPlayerPixelMove(terrain, hero.x, hero.y, to);
        if (!move || move.path.length === 0) return {};
        return { movePath: move.path, ...(move.targetPixel ? { moveTargetPixel: move.targetPixel } : {}) };
    }

    private walkOrder(hero: Unit, to: Point): BattleOrder {
        return { unitId: hero.id, abilityId: 'wait', targets: [], endTurn: true, abilityMode: 'short', ...this.moveTo(hero, to) };
    }

    private dodgeOrder(hero: Unit, to: Point): BattleOrder {
        return { unitId: hero.id, abilityId: DODGE_ID, targets: [{ type: 'pixel', position: to }], endTurn: true };
    }

    private attackOrder(hero: Unit, { abilityId, target }: { abilityId: string; target: Unit }, after: Point | null): BattleOrder {
        const { targets, targetsByLabel } = buildAiSelectTargets(hero, getAbility(abilityId)!, target, this.engine);
        return { unitId: hero.id, abilityId, targets, targetsByLabel, endTurn: true, ...(after ? this.moveTo(hero, after) : {}) };
    }
}
