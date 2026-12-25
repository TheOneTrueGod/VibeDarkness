/**
 * Arena fire director: the walls of a closing area shoot at the heroes for as long as its owner lives.
 *
 * Two light attacks, both told ahead of time and owned by the owner unit (its team, its id on the damage):
 * - **Arrows** fly straight across from a slit in the bars. A thin line shows the way for `arrow.warnSec` first. Half
 *   of them lead a moving hero. When it is hot enough some come as a row of four with gaps to stand in.
 * - **Lobs** come over the bars and land on a circle that has been on the floor for `lob.warnSec`.
 *
 * How often: `heat` (0-1), a stage picked by the owner's health plus what its tally adds. More heroes draw more fire,
 * but less than their share (`extraHeroRate`).
 *
 * - **Company:** from `company.healthBelow`, each big attack of the owner (`company.abilityIds`) brings one light shot
 *   `company.delaySec` after it starts, a lob beside the hero and an arrow in turn, so standing in the gap costs something.
 * - **Tally:** `tally.variable` (a battle variable the owner's abilities raise when they miss) adds `heatPer` per
 *   mark. At `tally.full` every slit fires: `volleys` rows of four over `volleySeconds`, and the tally starts again.
 *
 * Nothing is announced in the first two seconds, nor while the owner is dead or out of play; shots already announced
 * are dropped then. Declare it after its closing area, so it sees where the bars are this tick.
 */

import { tryDamageOrBlock } from '../../../abilities/blockingHelpers';
import { filterCombatHitTargets } from '../../../abilities/combatTargetFilter';
import { rayThroughRect, strikeShapesTouch, type Point, type WorldRect } from '../../../abilities/strikeShapes';
import { getClosingArea, type ClosingAreaView } from '../../arenas/closingAreaView';
import { getBattleVariable, setBattleVariable } from '../../battleVariables';
import { DARKNESS_RUPTURE_DURATION_SEC, DARKNESS_RUPTURE_EFFECT_TYPE } from '../../effect_defs/darknessRuptureEffects';
import { Effect } from '../../effects/Effect';
import type { EngineContext } from '../../EngineContext';
import { Projectile } from '../../projectiles/Projectile';
import { IRON_BOLT_PROJECTILE_TYPE } from '../../projectiles/projectile_defs/ironBoltDef';
import { areEnemies } from '../../teams';
import type { ActiveAbility } from '../../types';
import type { Unit } from '../../units/Unit';
import { defineDirectorType, type DirectorContext } from '../directorTypes';

export const ARENA_FIRE_DIRECTOR_TYPE = 'arenaFire' as const;

// --- Cadence -----------------------------------------------------------------

/** World seconds at the start of the battle before anything is announced. */
const QUIET_SEC = 2;
/** Cadence left when the quiet ends. */
const FIRST_ARROW_SEC = 0.6;
const FIRST_LOB_SEC = 1.4;
/** World seconds between arrows, and between lobs, at heat 0 and at heat 1. Each wait varies by a quarter either way. */
const ARROW_EVERY = { cold: 2.6, hot: 0.8 };
const LOB_EVERY = { cold: 3.6, hot: 1 };
/** Lobs only come above this heat. */
const LOB_FROM_HEAT = 0.2;
const MAX_HEAT = 1.2;

// --- Aim ---------------------------------------------------------------------

/** The slits, this far inside the bars. */
const SLIT_INSET_PX = 6;
/** A lone arrow comes from the middle part of a side: this share of the way to its corners. */
const SLIT_SPREAD = 0.75;
/** Share of the arrows that lead a moving hero, and by how much of the time the arrow needs. */
const LEAD_CHANCE = 0.5;
const LEAD_SHARE = 0.7;
/** Rows: the heat they start above, how often an arrow becomes one, and their shape. */
const ROW_FROM_HEAT = 0.55;
const ROW_CHANCE = 0.3;
const ROW_ARROWS = 4;
const ROW_GAP_PX = 78;
/** No arrow of a row comes from the very corner. */
const ROW_REACH = 0.95;
/** A lob lands this far either side of where its hero will be after `LOB_LEAD_SEC`, and this far inside the bars. */
const LOB_SCATTER_PX = 55;
const LOB_LEAD_SEC = 0.5;
const LOB_INSET_PX = 30;
/** Clear floor between a hero who stands still and the lob that keeps a big attack company. */
const COMPANY_GAP_PX = 4;

/** The burst's wave rolls out to this many times its `effectRadius`; it should end at the circle's edge. */
const RUPTURE_REACH = 3.1;

/** Slack for comparing world times and positions built up from many small steps. */
const TIME_EPSILON = 1e-9;
const EDGE_SLACK_PX = 0.01;

/** Draw span (2^30): the engine LCG's low bits cycle with a short period, so a small range repeats itself. */
const RNG_SPAN = 0x40000000;

/** The four sides: outward normal, and the way an arrow flies straight in from it. */
const SIDES: readonly { nx: number; ny: number; inward: number }[] = [
    { nx: 1, ny: 0, inward: Math.PI },
    { nx: 0, ny: 1, inward: -Math.PI / 2 },
    { nx: -1, ny: 0, inward: 0 },
    { nx: 0, ny: -1, inward: Math.PI / 2 },
];

export interface ArenaFireDirectorConfig {
    type: typeof ARENA_FIRE_DIRECTOR_TYPE;
    id: string;
    /** The closing area whose bars shoot. */
    areaId: string;
    ownerCharacterId: string;
    /** Highest `healthBelow` first; the last one the owner has reached counts. The first is usually 1. */
    heatStages: readonly { healthBelow: number; heat: number }[];
    /** Extra fire per hero beyond the first (0.5 = half again as much). */
    extraHeroRate: number;
    arrow: { abilityId: string; damage: number; speed: number; radius: number; warnSec: number };
    lob: { abilityId: string; damage: number; radius: number; warnSec: number };
    company?: { abilityIds: readonly string[]; healthBelow: number; delaySec: number };
    tally?: { variable: string; heatPer: number; full: number; volleys: number; volleySeconds: number };
}

/** A shot that has been announced and has not gone off yet. Times are world time. */
export type ArenaShot =
    | { kind: 'arrow'; x: number; y: number; angle: number; announcedAt: number; firesAt: number }
    | { kind: 'lob'; x: number; y: number; r: number; announcedAt: number; firesAt: number };

type ArrowShot = Extract<ArenaShot, { kind: 'arrow' }>;
type LobShot = Extract<ArenaShot, { kind: 'lob' }>;

/** Where a hero was last tick and how fast it is walking (px per world second). Units carry no velocity of their own. */
export interface HeroTrack {
    x: number;
    y: number;
    vx: number;
    vy: number;
}

export interface ArenaFireState {
    config: ArenaFireDirectorConfig;
    /** World time before which nothing is announced. */
    quietUntil: number;
    shots: ArenaShot[];
    /** World seconds of cadence left to the next arrow and the next lob. */
    arrowIn: number;
    lobIn: number;
    /** Company shots still to be announced: when each is due, and the hero the big attack is after (null = any). */
    companyDue: { at: number; heroId: string | null }[];
    /** Start time of the last cast that got company, so each cast gets it once. */
    companyCastStartedAt: number | null;
    /** Company shots sent so far: they take turns between a lob and an arrow. */
    companySent: number;
    /** Rows still to fire because the tally filled up, and when the next one is due. */
    payback: { volleysLeft: number; nextAt: number } | null;
    /** By unit id. */
    tracks: Record<string, HeroTrack>;
}

/** What one tick works with, once it is known that the walls may shoot at all. */
interface FireContext {
    state: ArenaFireState;
    engine: EngineContext;
    now: number;
    owner: Unit;
    area: ClosingAreaView;
    /** Never empty where a shot is announced. */
    heroes: readonly Unit[];
}

// --- Small maths ---------------------------------------------------------------

/** Seeded, in [0, 1). */
function roll(engine: EngineContext): number {
    return engine.generateRandomInteger(0, RNG_SPAN - 1) / RNG_SPAN;
}

function pick<T>(engine: EngineContext, items: readonly T[]): T {
    return items[Math.floor(roll(engine) * items.length)]!;
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

/** The wait before the next shot at this heat. */
function nextWait(engine: EngineContext, every: { cold: number; hot: number }, heat: number): number {
    return (every.cold + (every.hot - every.cold) * heat) * (0.75 + roll(engine) * 0.5);
}

function insetRect(rect: WorldRect, by: number): WorldRect {
    return { x: rect.x + by, y: rect.y + by, w: rect.w - by * 2, h: rect.h - by * 2 };
}

function clampInto(rect: WorldRect, p: Point): Point {
    return { x: clamp(p.x, rect.x, rect.x + rect.w), y: clamp(p.y, rect.y, rect.y + rect.h) };
}

// --- Who and how hot -------------------------------------------------------------

function findOwner(state: ArenaFireState, engine: EngineContext): Unit | undefined {
    return engine.units.find((u) => u.characterId === state.config.ownerCharacterId && u.isAlive());
}

function livingHeroes(engine: EngineContext, owner: Unit): Unit[] {
    return engine.units.filter((u) => u.isAlive() && u.isPlayerControlled() && areEnemies(owner.teamId, u.teamId));
}

/** How hard the walls shoot: the last stage the owner's health has reached, plus the marks on its tally. */
export function arenaFireHeat(config: ArenaFireDirectorConfig, health: number, marks: number): number {
    let heat = 0;
    for (const stage of config.heatStages) if (health <= stage.healthBelow) heat = stage.heat;
    return clamp(heat + marks * (config.tally?.heatPer ?? 0), 0, MAX_HEAT);
}

/** Take this tick's step of every hero. A dash or a shove counts no faster than the hero walks, so it never throws the aim off. */
function trackHeroes(state: ArenaFireState, heroes: readonly Unit[], ctx: DirectorContext): void {
    const tracks: Record<string, HeroTrack> = {};
    for (const hero of heroes) {
        const last = state.tracks[hero.id];
        let vx = last ? (hero.x - last.x) / ctx.dt : 0;
        let vy = last ? (hero.y - last.y) / ctx.dt : 0;
        const speed = Math.hypot(vx, vy);
        const walk = hero.getEffectiveSpeed(ctx.gameTime);
        if (speed > walk) {
            vx *= walk / speed;
            vy *= walk / speed;
        }
        tracks[hero.id] = { x: hero.x, y: hero.y, vx, vy };
    }
    state.tracks = tracks;
}

/** Where the hero will be in `seconds` if it keeps walking. */
function heroIn(state: ArenaFireState, hero: Unit, seconds: number): Point {
    const track = state.tracks[hero.id];
    return { x: hero.x + (track?.vx ?? 0) * seconds, y: hero.y + (track?.vy ?? 0) * seconds };
}

// --- Announcing --------------------------------------------------------------------

/** The slit `along` (-1 to 1) a side of the live bars. */
function slitAt(slits: WorldRect, side: number, along: number): Point {
    const { nx, ny } = SIDES[side]!;
    return {
        x: slits.x + (slits.w / 2) * (1 + (nx !== 0 ? nx : along)),
        y: slits.y + (slits.h / 2) * (1 + (ny !== 0 ? ny : along)),
    };
}

function announceArrowFrom(fire: FireContext, at: Point, angle: number): void {
    const { state, now } = fire;
    state.shots.push({ kind: 'arrow', x: at.x, y: at.y, angle, announcedAt: now, firesAt: now + state.config.arrow.warnSec });
}

/** One arrow at one hero, from a random slit. Half of them aim at where the hero is going. */
function announceArrow(fire: FireContext, hero: Unit): void {
    const { state, engine, area } = fire;
    const { speed, warnSec } = state.config.arrow;
    const slits = insetRect(area.rect, SLIT_INSET_PX);
    const at = slitAt(slits, Math.floor(roll(engine) * SIDES.length), (roll(engine) * 2 - 1) * SLIT_SPREAD);
    const flight = warnSec + Math.hypot(hero.x - at.x, hero.y - at.y) / speed;
    const lead = roll(engine) < LEAD_CHANCE ? LEAD_SHARE * flight : 0;
    const aim = clampInto(slits, heroIn(state, hero, lead));
    announceArrowFrom(fire, at, Math.atan2(aim.y - at.y, aim.x - at.x));
}

/** Four in a row, straight across from one side, with the hero in the middle gap. */
function announceRow(fire: FireContext, side: number, hero: Unit): void {
    const slits = insetRect(fire.area.rect, SLIT_INSET_PX);
    const { nx, inward } = SIDES[side]!;
    const half = (nx !== 0 ? slits.h : slits.w) / 2;
    const middle = nx !== 0 ? hero.y - slits.y - half : hero.x - slits.x - half;
    for (let i = 0; i < ROW_ARROWS; i++) {
        const along = (middle + (i - (ROW_ARROWS - 1) / 2) * ROW_GAP_PX) / half;
        if (Math.abs(along) <= ROW_REACH) announceArrowFrom(fire, slitAt(slits, side, along), inward);
    }
}

function announceLob(fire: FireContext, at: Point): void {
    const { state, area, now } = fire;
    const spot = clampInto(insetRect(area.closingTo ?? area.rect, LOB_INSET_PX), at);
    const { radius, warnSec } = state.config.lob;
    state.shots.push({ kind: 'lob', x: spot.x, y: spot.y, r: radius, announcedAt: now, firesAt: now + warnSec });
}

function announceLobNear(fire: FireContext, hero: Unit): void {
    const { state, engine } = fire;
    const aim = heroIn(state, hero, LOB_LEAD_SEC);
    const dx = (roll(engine) * 2 - 1) * LOB_SCATTER_PX;
    const dy = (roll(engine) * 2 - 1) * LOB_SCATTER_PX;
    announceLob(fire, { x: aim.x + dx, y: aim.y + dy });
}

/** The regular fire: arrows and lobs, each on its own cadence. */
function runCadence(fire: FireContext, heat: number, dt: number): void {
    const { state, engine, heroes } = fire;
    if (heat <= 0) return;
    const crowd = 1 + state.config.extraHeroRate * (heroes.length - 1);
    state.arrowIn -= dt * crowd;
    if (state.arrowIn <= 0) {
        state.arrowIn = nextWait(engine, ARROW_EVERY, heat);
        const hero = pick(engine, heroes);
        if (heat > ROW_FROM_HEAT && roll(engine) < ROW_CHANCE) {
            announceRow(fire, Math.floor(roll(engine) * SIDES.length), hero);
        } else {
            announceArrow(fire, hero);
        }
    }
    if (heat <= LOB_FROM_HEAT) return;
    state.lobIn -= dt * crowd;
    if (state.lobIn <= 0) {
        state.lobIn = nextWait(engine, LOB_EVERY, heat);
        announceLobNear(fire, pick(engine, heroes));
    }
}

// --- Company -------------------------------------------------------------------------

/** The hero a cast is after: the unit it is aimed at, else the one nearest its aim point. Null when it has no aim. */
function heroAimedAt(cast: ActiveAbility, heroes: readonly Unit[]): Unit | null {
    for (const target of cast.targets) {
        const unitId = target.unitId ?? target.trackUnitId;
        const aimed = heroes.find((h) => h.id === unitId);
        if (aimed) return aimed;
    }
    const at = cast.targets.find((t) => t.position)?.position;
    if (!at) return null;
    let nearest: Unit | null = null;
    let best = Infinity;
    for (const hero of heroes) {
        const d = Math.hypot(hero.x - at.x, hero.y - at.y);
        if (d < best) {
            best = d;
            nearest = hero;
        }
    }
    return nearest;
}

/** See the owner's big attacks start. Each is noted once, even above `healthBelow`, so one under way is never joined late. */
function noteBigAttack(fire: FireContext, health: number): void {
    const { state, owner, heroes, now } = fire;
    const company = state.config.company;
    if (!company) return;
    let cast: ActiveAbility | null = null;
    for (const active of owner.activeAbilities) {
        if (!company.abilityIds.includes(active.abilityId)) continue;
        if (!cast || active.startTime > cast.startTime) cast = active;
    }
    if (!cast || (state.companyCastStartedAt !== null && cast.startTime <= state.companyCastStartedAt)) return;
    state.companyCastStartedAt = cast.startTime;
    if (health > company.healthBelow) return;
    state.companyDue.push({ at: now + company.delaySec, heroId: heroAimedAt(cast, heroes)?.id ?? null });
}

/**
 * The light shot that comes with a big attack: a lob on the ground behind the hero as the owner sees it, which is
 * where they will run, or an arrow. Standing still is safe from the lob, running straight away is not.
 */
function sendCompany(fire: FireContext, heroId: string | null): void {
    const { state, engine, owner, heroes } = fire;
    const hero = heroes.find((h) => h.id === heroId) ?? pick(engine, heroes);
    if (state.companySent++ % 2 === 1) {
        announceArrow(fire, hero);
        return;
    }
    const dx = hero.x - owner.x;
    const dy = hero.y - owner.y;
    const dist = Math.hypot(dx, dy);
    const dir = dist > 1e-6 ? { x: dx / dist, y: dy / dist } : { x: 1, y: 0 };
    const beside = state.config.lob.radius + hero.radius + COMPANY_GAP_PX;
    announceLob(fire, { x: hero.x + dir.x * beside, y: hero.y + dir.y * beside });
}

function runCompany(fire: FireContext): void {
    const { state, now } = fire;
    const due = state.companyDue.filter((c) => now + TIME_EPSILON >= c.at);
    if (due.length === 0) return;
    state.companyDue = state.companyDue.filter((c) => !due.includes(c));
    for (const { heroId } of due) sendCompany(fire, heroId);
}

// --- Tally --------------------------------------------------------------------------

/** A full tally is wiped and paid for: rows from one side after another. */
function runPayback(fire: FireContext): void {
    const { state, engine, now, heroes } = fire;
    const tally = state.config.tally;
    if (!tally || tally.volleys <= 0) return;
    const every = tally.volleySeconds / tally.volleys;
    if (!state.payback && getBattleVariable(engine, tally.variable) >= tally.full) {
        setBattleVariable(engine, tally.variable, 0);
        state.payback = { volleysLeft: tally.volleys, nextAt: now + every };
    }
    const payback = state.payback;
    if (!payback || now + TIME_EPSILON < payback.nextAt) return;
    announceRow(fire, (tally.volleys - payback.volleysLeft) % SIDES.length, pick(engine, heroes));
    payback.volleysLeft--;
    payback.nextAt += every;
    if (payback.volleysLeft <= 0) state.payback = null;
}

// --- Going off ------------------------------------------------------------------------

function fireArrow(fire: FireContext, shot: ArrowShot): void {
    const { state, engine, owner, area } = fire;
    const { arrow } = state.config;
    const dx = Math.cos(shot.angle);
    const dy = Math.sin(shot.angle);
    const flight = rayThroughRect(area.rect, shot, dx, dy);
    if (!flight) return;
    const bolt = new Projectile({
        x: shot.x,
        y: shot.y,
        velocityX: dx * arrow.speed,
        velocityY: dy * arrow.speed,
        damage: arrow.damage,
        sourceTeamId: owner.teamId,
        sourceUnitId: owner.id,
        sourceAbilityId: arrow.abilityId,
        maxDistance: flight.exit,
        projectileType: IRON_BOLT_PROJECTILE_TYPE,
        // Anything solid standing in the area is cover.
        modifiers: ['stopsAtWalls'],
    });
    bolt.radius = arrow.radius;
    engine.addProjectile(bolt);
}

/** Everyone in the circle takes it once. It comes from the middle of the circle, so that is the way to hold a shield. */
function landLob(fire: FireContext, shot: LobShot): void {
    const { state, engine, owner, now } = fire;
    const { lob } = state.config;
    const inside = engine.units.filter(
        (u) => areEnemies(owner.teamId, u.teamId) && strikeShapesTouch([{ kind: 'circle', x: shot.x, y: shot.y, r: shot.r }], u),
    );
    for (const unit of filterCombatHitTargets(inside, now)) {
        tryDamageOrBlock(unit, {
            engine,
            gameTime: now,
            eventBus: engine.eventBus,
            attackerX: shot.x,
            attackerY: shot.y,
            attackerId: owner.id,
            abilityId: lob.abilityId,
            damage: lob.damage,
            attackType: 'melee',
        });
    }
    engine.addEffect(
        new Effect({
            x: shot.x,
            y: shot.y,
            duration: DARKNESS_RUPTURE_DURATION_SEC,
            effectType: DARKNESS_RUPTURE_EFFECT_TYPE,
            effectRadius: shot.r / RUPTURE_REACH,
        }),
    );
}

function fireDueShots(fire: FireContext): void {
    const { state, now } = fire;
    const isDue = (shot: ArenaShot): boolean => now + TIME_EPSILON >= shot.firesAt;
    const due = state.shots.filter(isDue);
    if (due.length === 0) return;
    state.shots = state.shots.filter((shot) => !isDue(shot));
    for (const shot of due) {
        if (shot.kind === 'arrow') fireArrow(fire, shot);
        else landLob(fire, shot);
    }
}

/**
 * The bars moved in: an announced arrow keeps its line and starts from where that line now meets the slits (one whose
 * line no longer crosses the floor is dropped), and an arrow in the air stops at the bars where they are now.
 */
function followBars(fire: FireContext): void {
    const { state, engine, owner, area } = fire;
    const slits = insetRect(area.rect, SLIT_INSET_PX);
    const reach = insetRect(slits, -EDGE_SLACK_PX);
    const inside = (p: Point): boolean =>
        p.x >= reach.x && p.x <= reach.x + reach.w && p.y >= reach.y && p.y <= reach.y + reach.h;
    state.shots = state.shots.filter((shot) => {
        if (shot.kind !== 'arrow' || inside(shot)) return true;
        const dx = Math.cos(shot.angle);
        const dy = Math.sin(shot.angle);
        const line = rayThroughRect(slits, shot, dx, dy);
        if (!line) return false;
        shot.x += dx * line.enter;
        shot.y += dy * line.enter;
        return true;
    });
    if (!area.closingTo) return;
    for (const bolt of engine.projectiles) {
        if (!bolt.active || bolt.sourceUnitId !== owner.id || bolt.sourceAbilityId !== state.config.arrow.abilityId) continue;
        const speed = Math.hypot(bolt.velocityX, bolt.velocityY);
        if (speed <= 0) continue;
        const left = rayThroughRect(area.rect, bolt, bolt.velocityX / speed, bolt.velocityY / speed)?.exit ?? 0;
        bolt.maxDistance = Math.min(bolt.maxDistance, bolt.distanceTraveled + left);
    }
}

// --- The director -----------------------------------------------------------------------

/** Nobody to shoot for: forget everything announced or owed. */
function silence(state: ArenaFireState): void {
    state.shots = [];
    state.companyDue = [];
    state.payback = null;
    state.tracks = {};
}

function tick(state: ArenaFireState, ctx: DirectorContext): void {
    // A Time Stop holds the walls too.
    if (ctx.dt <= 0) return;
    const { engine, gameTime: now } = ctx;
    const owner = findOwner(state, engine);
    const area = getClosingArea(engine, state.config.areaId);
    if (!owner || !area) {
        silence(state);
        return;
    }
    const heroes = livingHeroes(engine, owner);
    const fire: FireContext = { state, engine, now, owner, area, heroes };
    const health = owner.maxHp > 0 ? owner.hp / owner.maxHp : 0;

    trackHeroes(state, heroes, ctx);
    noteBigAttack(fire, health);
    followBars(fire);
    fireDueShots(fire);
    if (heroes.length === 0 || now + TIME_EPSILON < state.quietUntil) return;

    runPayback(fire);
    runCompany(fire);
    const { tally } = state.config;
    const marks = tally ? getBattleVariable(engine, tally.variable) : 0;
    runCadence(fire, arenaFireHeat(state.config, health, marks), ctx.dt);
}

export const ARENA_FIRE_DIRECTOR = defineDirectorType<ArenaFireDirectorConfig, ArenaFireState>({
    id: ARENA_FIRE_DIRECTOR_TYPE,
    create: (config, ctx) => ({
        config: structuredClone(config),
        quietUntil: ctx.gameTime + QUIET_SEC,
        shots: [],
        arrowIn: FIRST_ARROW_SEC,
        lobIn: FIRST_LOB_SEC,
        companyDue: [],
        companyCastStartedAt: null,
        companySent: 0,
        payback: null,
        tracks: {},
    }),
    tick,
    toJSON: (state) => structuredClone(state) as unknown as Record<string, unknown>,
    fromJSON: (data) => structuredClone(data) as unknown as ArenaFireState,
});
