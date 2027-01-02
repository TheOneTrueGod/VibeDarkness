/**
 * Plays either mission of the Fallen King from start to end with bots (`testing/harness/heroBots.ts`) and writes down
 * what happened: for `kingFight.test.ts`, and for measuring the fight after its numbers change.
 *
 * Test only. Heroes cannot die in here: they are given spare health, and the report says when they would have died.
 *
 * The bots know the rules a player has to learn: light the crystals and turn the winches, keep ahead of the dark, leave what is marked, walk in the light of the
 * chandelier, stand by your own shadow and strike at what comes for it. They do not know how to use a shield, or that
 * it pays to stand where a Decree carries nobody into a wall.
 */

import { getAbility } from '../../abilities/AbilityRegistry';
import { getEffectiveCastBehaviours, normalizeAbilityTimingsToIntervals, resolveAbilityTimingEntries } from '../../abilities/abilityTimings';
import { resolveBehaviourTimingRef } from '../../abilities/castBehaviourTypes';
import { LaneSurgeBehaviour, laneSurgeSpan } from '../../abilities/CastBehaviours/LaneSurgeBehaviour';
import { LANE_SURGE_PAYLOAD_PREFIX, laneSurgeLifeSeconds, type LaneSurgeState, type SurgeLane } from '../../abilities/CastBehaviours/laneSurgeLive';
import { ShapeStrikeBehaviour } from '../../abilities/CastBehaviours/ShapeStrikeBehaviour';
import { coveredPart } from '../../abilities/laneSurgeHits';
import { isInStrikeShape, strikeShapesTouch, type Point, type StrikeShape } from '../../abilities/strikeShapes';
import { getLightPaths } from '../../game/arenas/lightPathView';
import { findNightfallState, lightTileAt, listBurningLights } from '../../game/arenas/nightfallView';
import { getBattleVariable } from '../../game/battleVariables';
import { cellCentre, unitCell } from '../../game/boardPieces/boardView';
import { DarknessLevel } from '../../game/darknessLevels';
import { EDGE_VOLLEYS_DIRECTOR } from '../../game/directors/edgeVolleys/edgeVolleysDirector';
import { WALL_TRAPS_DIRECTOR } from '../../game/directors/wallTraps/wallTrapsDirector';
import type { GameEngine } from '../../game/GameEngine';
import { canStillBeLit } from '../../game/specialTiles/SpecialTile';
import { getCastElapsedAt, localNow } from '../../game/time/actorClock';
import { listTornShadows } from '../../game/tornShadows/tornShadowOps';
import { boardPieceStateOf } from '../../game/units/components/boardPiece';
import { peekPhaseState } from '../../game/units/components/phaseComponent';
import type { Unit } from '../../game/units/Unit';
import { THE_KINGS_COURT } from '../../storylines/WorldOfDarkness/missions/016_the_kings_court';
import { THE_LAST_LIGHT } from '../../storylines/WorldOfDarkness/missions/030_the_last_light';
import {
    KING_ALTAR_CELL,
    KING_BOARD_ENTERED_VARIABLE,
    KING_COURT_EXIT,
    KING_DOOR_OPEN_VARIABLE,
    KING_THRONE_CRYSTALS,
    KING_WINCHES,
} from '../../storylines/WorldOfDarkness/missions/castle/kingLayout';
import {
    arrowThreat,
    restoreMission,
    sendInputs,
    startMission,
    walkSpeedOf,
    WayTo,
    wholeMap,
} from '../../storylines/WorldOfDarkness/missions/castle/prisonMissionHarness';
import type { GridCell } from '../../terrain/playerMovePath';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { canWalkClear, HeroBot, hurtsStandingStill, type HeroBotStyle, type Threat } from '../../testing/harness/heroBots';
import type { DamageTakenEvent, LifeLostEvent } from '../../game/EventBus';
import { BOARD_MOVE_TRAVEL_END, CHESS_STRIKE_DAMAGE } from '../18_enemy_chess/chessConstants';
import { busySeconds, heroesOf, type HeroKit } from '../19_enemy_jailor/jailorFightHarness';
import { WALL_ARROW, WALL_ARROW_ID } from '../20_castle_traps/trapConstants';
import {
    ALTAR_PULSES_VARIABLE,
    DARK_SHOT,
    FALLING_CHANDELIER_ID,
    GHOST_BITE,
    GHOST_BITE_ID,
    KING_BARRAGE_ID,
    KING_BIG_DAMAGE,
    KING_BOARD_LEFT_VARIABLE,
    KING_BODY_SHARE,
    KING_CHANDELIER,
    KING_CHARACTER_ID,
    KING_ECLIPSE_ID,
    KING_GATE_OPEN_VARIABLE,
    KING_GHOST_CHARACTER_ID,
    KING_LAST_CHARACTER_ID,
    KING_ROOM_VARIABLE,
    KING_ROOMS_TWO,
    KING_SHADOWS_OUT_VARIABLE,
    KING_SWEEP,
    KING_SWEEP_ID,
    KING_WAVE,
} from './kingConstants';

const FIXED_DT = 1 / 60;
const SPARE_HEALTH = 100_000;
/** Steps in a row without a tick after which nobody is going to answer any more. */
const MAX_STALLED_STEPS = 500;
/** In real time a bot thinks this often: about how fast a player changes their mind. */
const THINK_TICKS = 15;
/** How long a player takes to see a mark and set off. */
const REACT_SEC = 0.2;
/** Px of detour it is worth to stay out of full darkness. */
const DARK_DETOUR_PX = 400;
/** This near to where a hero wants to be there is no hurry. */
const ROOM_TO_MOVE_PX = 70;
/** ... and this near to a shadow: all of it in reach of winning it back. */
const BY_SHADOW_PX = 34;
/** Ghosts this near to a shadow or its owner are struck at first. */
const NEAR_PX = 190;
/** A shot is left this much room. */
const SHOT_ROOM = { px: 6, sec: 0.12 };

export interface KingFightOptions {
    mission: 'court' | 'lastLight';
    kits: readonly HeroKit[];
    seed: number;
    style?: HeroBotStyle;
    /** Give up after this many world seconds. */
    maxSeconds?: number;
    /** Save, restore and go on in the restored battle at these world seconds. */
    restoreAt?: readonly number[];
    realTime?: boolean;
    /** Called after every tick, for a closer look. */
    eachTick?: (engine: GameEngine) => void;
    /** Hears what happens, for looking into a fight. */
    log?: (line: string) => void;
}

/** One of his big attacks (or the chandelier) over the whole fight. */
export interface MarkLine {
    casts: number;
    /** Heroes standing where it was going to land when it was marked. */
    marked: number;
    /** Of those, no way out on foot had they set off at once (after seeing it). */
    noWayOut: number;
    /** Of those, none any more once the cast or wait they were in was over. */
    noWayOutBusy: number;
    hits: number;
}

/** A hero was hurt. */
export interface KingFightHit {
    at: number;
    player: string;
    room: number;
    /** Ability id, or `darkness`. */
    source: string;
    amount: number;
}

export interface KingFightReport {
    won: boolean;
    seconds: number;
    fingerprint: string;
    /** World seconds in each room (`king_room`), from 1. */
    roomSeconds: Record<number, number>;
    hits: KingFightHit[];
    heroHealth: Record<string, number>;
    /** World second a hero would have died at, going by the health they started with. */
    diedAt: Record<string, number>;
    marks: Record<string, MarkLine>;
    /** Every time a hero had no way out of a mark on foot, in words. */
    noWayOut: string[];
    shadows: { cut: number; loose: number };
    pulses: number;
    ghosts: { sent: number; mostAlive: number };
    /** Most shots that were announced at one time. */
    mostShotsAnnounced: number;
    /** World seconds a hero stood in full darkness, by player. */
    inTheDark: Record<string, number>;
    /** Longest world seconds without any cast of his, in the rooms he fights in. */
    longestWithoutCast: number;
    /** Crystals of the dark's list that still burn at the end. */
    stillBurning: number;
    /** Things that must never happen: in a wall, a light that will not die, a battle that stands still. */
    problems: string[];
}

const kingOf = (engine: GameEngine): Unit | undefined =>
    engine.units.find((u) => (u.characterId === KING_CHARACTER_ID || u.characterId === KING_LAST_CHARACTER_ID) && u.isAlive());
const read = (engine: GameEngine, variable: string): number => getBattleVariable(engine, variable);
const far = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const isFullyDark = (engine: GameEngine, { x, y }: Point): boolean => (engine.getLightLevelAt(x, y) ?? 1) <= DarknessLevel.FULL_DARKNESS;

// --- What is coming -------------------------------------------------------------------

type Mark = Threat & { key: string };

/** Everything he has marked on the floor: blows that land at once, and lanes his shadow will run down. */
function marksOf(engine: GameEngine, king: Unit): Mark[] {
    const out: Mark[] = [];
    for (const active of king.activeAbilities) {
        const ability = getAbility(active.abilityId);
        if (!ability) continue;
        const castAt = engine.gameTime - getCastElapsedAt(active, localNow(king, engine.gameTime));
        const { abilityId } = active;
        const key = `${abilityId}@${active.castTick}`;
        for (const interval of normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(ability, king, engine))) {
            (getEffectiveCastBehaviours(interval) ?? []).forEach(({ behaviour, timingEnd }, i) => {
                if (behaviour instanceof ShapeStrikeBehaviour) {
                    const payload = active.castBehaviourPayloads?.[`${interval.id}_${i}`] as { shapes: StrikeShape[]; done: boolean } | undefined;
                    if (!payload || payload.done || payload.shapes.length === 0) return;
                    const landsAt = Math.max(engine.gameTime, castAt + resolveBehaviourTimingRef(timingEnd ?? 'end', interval.start, interval.end));
                    const bodyShare = abilityId === KING_ECLIPSE_ID ? 0 : KING_BODY_SHARE;
                    out.push({
                        // Every blow of a barrage is a mark of its own.
                        key: abilityId === KING_BARRAGE_ID ? `${key}:${i}` : key,
                        abilityId,
                        damage: abilityId === KING_SWEEP_ID ? KING_SWEEP.damage : KING_BIG_DAMAGE,
                        big: true,
                        from: landsAt,
                        until: landsAt,
                        touches: (hero, x, y) => strikeShapesTouch(payload.shapes, { x, y, radius: hero.radius }, bodyShare),
                    });
                }
                if (behaviour instanceof LaneSurgeBehaviour) {
                    const name = behaviour.config.id ?? 'surge';
                    const state = active.castBehaviourPayloads?.[LANE_SURGE_PAYLOAD_PREFIX + name] as LaneSurgeState | undefined;
                    if (!state || state.done) return;
                    const runsAt = castAt + interval.start;
                    // From here on it lies on the floor by itself: see `lyingShadows`.
                    if (runsAt <= engine.gameTime) return;
                    out.push({ key: `${key}:${name}`, ...waveThreat(abilityId, state.lanes, runsAt) });
                }
            });
        }
    }
    return out;
}

/** Lanes his shadow runs down from `runsAt` on, until it has flowed away. */
function waveThreat(abilityId: string, lanes: readonly SurgeLane[], runsAt: number): Threat {
    return {
        abilityId,
        damage: KING_WAVE.damage.first,
        big: true,
        from: runsAt,
        until: runsAt + laneSurgeLifeSeconds(KING_WAVE),
        touches: (hero, x, y, at) =>
            lanes.some((lane) => {
                const { front, tail } = laneSurgeSpan(KING_WAVE, at - runsAt);
                return front > tail && isInStrikeShape(coveredPart({ ...lane, front, tail }, KING_WAVE.widthPx), x, y, hero.radius);
            }),
    };
}

/** His waves that already lie on the floor. */
const lyingShadows = (engine: GameEngine): Threat[] =>
    engine.state.laneSurges.list().map(({ abilityId, lanes, startedAt }) => waveThreat(abilityId, lanes, startedAt));

/** Where the chandelier is about to come down. */
function crushOf(engine: GameEngine): Mark[] {
    const { warnSec, fallSec, crushRadiusPx, damage } = KING_CHANDELIER.fall;
    return getLightPaths(engine).flatMap(({ id, phase, progress, x: cx, y: cy }) => {
        if (phase !== 'warn' && phase !== 'fall') return [];
        const left = phase === 'warn' ? (1 - progress) * warnSec + fallSec : (1 - progress) * fallSec;
        const landsAt = engine.gameTime + left;
        return [{
            key: id,
            abilityId: FALLING_CHANDELIER_ID,
            damage,
            big: true,
            from: landsAt,
            until: landsAt,
            touches: (hero: Unit, x: number, y: number) => Math.hypot(x - cx, y - cy) <= crushRadiusPx + hero.radius,
        }];
    });
}

/** Shots: announced ones out of the dark and out of slits, his own arcs, and whatever is in the air. */
function shotsIn(engine: GameEngine, king: Unit | undefined): Threat[] {
    const { gameTime } = engine;
    const threats: Threat[] = [];
    for (const { id, type } of engine.directorManager.list()) {
        for (const shot of type === EDGE_VOLLEYS_DIRECTOR.id ? engine.directorManager.getState(id, EDGE_VOLLEYS_DIRECTOR)!.shots : []) {
            if (shot.warnsAt > gameTime) continue;
            threats.push(arrowThreat({ ...DARK_SHOT, abilityId: 'edge', from: shot, angle: shot.angle, length: shot.length, leavesAt: shot.firesAt }, SHOT_ROOM));
        }
        for (const shot of type === WALL_TRAPS_DIRECTOR.id ? engine.directorManager.getState(id, WALL_TRAPS_DIRECTOR)!.shots : []) {
            threats.push(arrowThreat({ ...WALL_ARROW, abilityId: WALL_ARROW_ID, from: shot, angle: shot.angle, length: shot.length, leavesAt: shot.firesAt }, SHOT_ROOM));
        }
    }
    for (const active of king?.activeAbilities ?? []) {
        const castAt = gameTime - getCastElapsedAt(active, localNow(king!, gameTime));
        for (const payload of Object.values(active.castBehaviourPayloads ?? {})) {
            const arcs = payload as { plan?: { everySec: number }; told?: { x: number; y: number; shots: { angle: number; length: number }[] }[]; flown?: number };
            if (!arcs.told || !arcs.plan) continue;
            arcs.told.forEach((arc, wave) => {
                if (wave < arcs.flown!) return;
                const leavesAt = castAt + wave * arcs.plan!.everySec + DARK_SHOT.warnSec;
                for (const { angle, length } of arc.shots) {
                    threats.push(arrowThreat({ ...DARK_SHOT, abilityId: active.abilityId, from: arc, angle, length, leavesAt }, SHOT_ROOM));
                }
            });
        }
    }
    for (const shot of engine.projectiles) {
        if (!shot.active || shot.sourceTeamId !== 'enemy') continue;
        threats.push(arrowThreat({
            abilityId: shot.sourceAbilityId ?? '',
            damage: shot.damage,
            from: { x: shot.x, y: shot.y },
            angle: Math.atan2(shot.velocityY, shot.velocityX),
            length: Math.max(1, shot.maxDistance - shot.distanceTraveled),
            speed: Math.hypot(shot.velocityX, shot.velocityY),
            radius: shot.radius,
            leavesAt: gameTime,
        }, SHOT_ROOM));
    }
    return threats;
}

/** Bites that ghosts are winding up for, and squares a piece is about to come down on. */
function smallThreats(engine: GameEngine): Threat[] {
    const { gameTime } = engine;
    return engine.units.filter((u) => u.isAlive()).flatMap((unit): Threat[] => {
        const bite = unit.activeAbilities.find((a) => a.abilityId === GHOST_BITE_ID);
        const left = bite ? GHOST_BITE.windupSec - getCastElapsedAt(bite, localNow(unit, gameTime)) : 0;
        if (left > 0) {
            const landsAt = gameTime + left;
            const { x: gx, y: gy } = unit;
            return [{
                abilityId: GHOST_BITE_ID,
                damage: GHOST_BITE.damage,
                big: false,
                from: landsAt,
                until: landsAt,
                touches: (hero, x, y) => Math.hypot(x - gx, y - gy) <= GHOST_BITE.reachPx + hero.radius,
            }];
        }
        const pending = boardPieceStateOf(unit)?.pending;
        if (!pending) return [];
        const landsAt = pending.executeAt + BOARD_MOVE_TRAVEL_END;
        const squares = [pending.plan.strike ?? pending.plan.to, ...pending.plan.path];
        return [{
            abilityId: 'piece',
            damage: CHESS_STRIKE_DAMAGE,
            big: false,
            announced: true,
            from: pending.executeAt,
            until: landsAt,
            touches: (_hero, x, y) => squares.some(({ col, row }) => Math.floor(x / CELL_SIZE) === col && Math.floor(y / CELL_SIZE) === row),
        }];
    });
}

// --- What the heroes do ---------------------------------------------------------------------

/** Heroes beside each other, not on top of each other. */
const besideOthers = (hero: Unit): number => (Number(hero.ownerId.slice(1)) % 2 === 0 ? 1 : -1) * 40;

/** In the throne room: the next crystal to light, and once there is none, a winch. Two heroes take a side each. */
function throneRoomJob(engine: GameEngine, hero: Unit): Point | null {
    const night = findNightfallState(engine)!;
    const mine = ({ col }: GridCell): number => Number(besideOthers(hero) > 0 !== col > 10);
    const crystal = KING_THRONE_CRYSTALS
        .filter((cell) => {
            const tile = lightTileAt(engine, cell);
            return tile !== undefined && canStillBeLit(tile) && cell.row * CELL_SIZE > night.edgePx;
        })
        .sort((a, b) => a.row - b.row || mine(a) - mine(b))[0];
    // On the aisle beside it: it hangs on a pillar or on the wall.
    if (crystal) return cellCentre({ col: crystal.col < 11 ? crystal.col + 1 : crystal.col - 1, row: Math.min(crystal.row, 19) });
    const winch = Object.values(KING_WINCHES)
        .filter(({ groupId }) => engine.specialTiles.some((t) => t.groupId === groupId && t.dormant))
        .sort((a, b) => mine(a.cell) - mine(b.cell))[0];
    return winch ? cellCentre(winch.cell) : null;
}

/** Where the fight wants a hero to be: ahead of the dark, in the light, on the way on. */
function placeFor(engine: GameEngine, hero: Unit, mission: KingFightOptions['mission']): Point {
    const edge = findNightfallState(engine)!.edgePx;
    const aside = besideOthers(hero);
    if (mission === 'court') {
        const middle = 11 * CELL_SIZE + aside / 2;
        if (read(engine, KING_GATE_OPEN_VARIABLE) >= 1) {
            const { col, row, cols, rows } = KING_COURT_EXIT;
            return { x: (col + cols / 2) * CELL_SIZE, y: (row + rows / 2) * CELL_SIZE };
        }
        if (read(engine, KING_DOOR_OPEN_VARIABLE) < 1) return throneRoomJob(engine, hero) ?? { x: middle, y: Math.min(820, edge + 260) };
        const isIn = read(engine, KING_BOARD_ENTERED_VARIABLE) >= 1;
        return { x: isIn ? 11 * CELL_SIZE + aside : middle, y: Math.min(1400, Math.max(edge + 200, 1260)) };
    }
    const altar = cellCentre(KING_ALTAR_CELL);
    const room = read(engine, KING_ROOM_VARIABLE);
    const lamp = getLightPaths(engine)[0]!;
    if (room >= KING_ROOMS_TWO.altar) return { x: altar.x - 60, y: altar.y + aside };
    if (room >= KING_ROOMS_TWO.nave) return { x: Math.min(altar.x - 60, Math.max(edge + 220, 1700)), y: altar.y + aside };
    // The chandelier is done for: on into the chapel, as far as the sparks have lit it.
    const litUpTo = Math.max(0, ...listBurningLights(engine).map(({ col }) => (col + 0.5) * CELL_SIZE).filter((x) => x > lamp.x));
    if (lamp.phase === 'arrived' && litUpTo > 0) return { x: litUpTo, y: altar.y + aside };
    return { x: lamp.x + 20, y: Math.min(740, Math.max(200, lamp.y + aside)) };
}

function orderFor(engine: GameEngine, hero: Unit, kit: HeroKit, { mission, style = 'careful' }: KingFightOptions) {
    const king = kingOf(engine);
    const own = listTornShadows(engine).find(({ state }) => state.ownerId === hero.id)?.unit;
    const place = own ?? placeFor(engine, hero, mission);
    const way = new WayTo(engine, [unitCell(place)], { x: place.x, y: place.y }, []);
    const atWork = mission === 'court' && read(engine, KING_DOOR_OPEN_VARIABLE) < 1;
    const room = own || atWork ? BY_SHADOW_PX : ROOM_TO_MOVE_PX;
    const prey = engine.units
        .filter((u) => u.teamId === 'enemy' && u.active && u.isAlive() && !u.isUntargetable() && u !== king)
        .sort((a, b) => far(a, hero) - far(b, hero));
    const nearShadow = own ? prey.filter((u) => far(u, own) < NEAR_PX) : [];
    return new HeroBot(engine, style, kit.attacks).order(hero, {
        threats: [...(king ? marksOf(engine, king) : []), ...lyingShadows(engine), ...crushOf(engine), ...shotsIn(engine, king), ...smallThreats(engine)],
        prey: [...nearShadow, ...prey.filter((u) => !nearShadow.includes(u))],
        foe: null,
        floor: wholeMap(engine),
        speedAt: walkSpeedOf(engine),
        keepOut: [],
        avoid: (x, y) => (isFullyDark(engine, { x, y }) ? DARK_DETOUR_PX : 0),
        bonus: (x, y) => -Math.max(0, way.px(x, y) - room),
        spots: way.ahead(hero),
    });
}

// --- Playing it ---------------------------------------------------------------------------------

export function runKingFight(options: KingFightOptions): KingFightReport {
    const { kits, seed, realTime = false, maxSeconds = 420, log } = options;
    const mission = options.mission === 'court' ? THE_KINGS_COURT : THE_LAST_LIGHT;
    const restores = [...(options.restoreAt ?? [])];
    let engine = startMission(mission, kits, seed, realTime);
    const report: KingFightReport = {
        won: false, seconds: 0, fingerprint: '', roomSeconds: {}, hits: [], heroHealth: {}, diedAt: {}, marks: {}, noWayOut: [],
        shadows: { cut: 0, loose: 0 }, pulses: 0, ghosts: { sent: 0, mostAlive: 0 }, mostShotsAnnounced: 0, inTheDark: {},
        longestWithoutCast: 0, stillBurning: 0, problems: [],
    };
    for (const hero of heroesOf(engine)) {
        report.heroHealth[hero.ownerId] = hero.maxHp;
        report.inTheDark[hero.ownerId] = 0;
        hero.maxHp += SPARE_HEALTH;
        hero.hp += SPARE_HEALTH;
    }
    const lineOf = (abilityId: string): MarkLine => (report.marks[abilityId] ??= { casts: 0, marked: 0, noWayOut: 0, noWayOutBusy: 0, hits: 0 });
    const problem = (on: GameEngine, what: string): void => {
        if (report.problems.length < 30) report.problems.push(`${on.gameTime.toFixed(2)}s ${what}`);
    };
    const seenMarks = new Set<string>();
    const seenGhosts = new Set<string>();
    const seenShadows = new Set<string>();
    let withoutCast = 0;
    let stalled = 0;

    const listen = (on: GameEngine): void => {
        const recordLoss = (event: DamageTakenEvent | LifeLostEvent): void => {
            const hero = on.getUnit(event.unitId);
            const amount = ('hpDamage' in event ? event.hpDamage : undefined) ?? event.amount;
            if (!hero?.isPlayerControlled() || amount <= 0) return;
            const source = event.source?.abilityId ?? ('visualKind' in event && event.visualKind === 'darkness' ? 'darkness' : event.source?.kind ?? '?');
            report.hits.push({ at: on.gameTime, player: hero.ownerId, room: read(on, KING_ROOM_VARIABLE), source, amount });
            if (report.marks[source]) report.marks[source]!.hits++;
            log?.(`${on.gameTime.toFixed(2)}s ${hero.ownerId} HIT by ${source} for ${amount} at ${at(hero)}`);
            if (report.diedAt[hero.ownerId] === undefined && damageOf(report, hero.ownerId) >= report.heroHealth[hero.ownerId]!) {
                report.diedAt[hero.ownerId] = on.gameTime;
            }
        };
        on.eventBus.on('damage_taken', recordLoss);
        on.eventBus.on('life_lost', recordLoss);
    };
    listen(engine);

    while (engine.gameTime < maxSeconds && !engine.state.levelEventManager.isTerminal) {
        if (restores.length > 0 && engine.gameTime >= restores[0]!) {
            restores.shift();
            engine = restoreMission(mission, engine);
            listen(engine);
        }
        const thinkers = realTime
            ? heroesOf(engine).filter((hero) => hero.canAct() && engine.gameTick % THINK_TICKS === 0)
            : (engine.waitingForOrders?.waiters ?? []).map(({ unitId }) => engine.getUnit(unitId)!);
        for (const hero of thinkers) {
            const order = orderFor(engine, hero, kits[Number(hero.ownerId.slice(1)) - 1]!, options);
            log?.(`${engine.gameTime.toFixed(2)}s ${hero.ownerId} at ${at(hero)}: ${order.abilityId} to ${order.moveTargetPixel ? at(order.moveTargetPixel) : '-'}`);
            if (realTime) sendInputs(engine, hero, order);
            else engine.state.orderMgr.applyOrder(order);
        }
        if (!realTime && engine.waitingForOrders) engine.tryResumeParallel();
        const before = engine.gameTick;
        engine.stepSimulationFixedTicks(1);
        if (engine.gameTick === before) {
            if (++stalled < MAX_STALLED_STEPS) continue;
            problem(engine, 'the battle stands still');
            break;
        }
        stalled = 0;
        options.eachTick?.(engine);
        watch(engine);
    }
    report.won = engine.state.levelEventManager.getTerminalOutcome()?.kind === 'victory';
    report.seconds = engine.gameTime;
    report.stillBurning = listBurningLights(engine).length;
    report.fingerprint = engine.getRuntimeFingerprintHex();
    engine.destroy();
    return report;

    function watch(on: GameEngine): void {
        const king = kingOf(on);
        const room = read(on, KING_ROOM_VARIABLE);
        if (!on.isSceneActive) report.roomSeconds[room] = (report.roomSeconds[room] ?? 0) + FIXED_DT;
        const isOpen = (unit: Unit): boolean => on.terrainManager!.isPassable(unit.x, unit.y);

        for (const hero of heroesOf(on)) {
            if (!isOpen(hero)) problem(on, `${hero.ownerId} in a wall at ${at(hero)}`);
            if (isFullyDark(on, hero)) report.inTheDark[hero.ownerId]! += FIXED_DT;
        }
        // On his way through his shadow he is nowhere.
        const isBetween = king !== undefined && !!peekPhaseState(king)?.transition;
        // His sweep takes him over pillars, and has to set him down beside them.
        if (king && !isBetween && !king.inFlightThisTick && !isOpen(king)) problem(on, `the king in a wall at ${at(king)}`);

        const ghosts = on.units.filter((u) => u.characterId === KING_GHOST_CHARACTER_ID && u.isAlive());
        for (const ghost of ghosts) seenGhosts.add(ghost.id);
        report.ghosts.sent = seenGhosts.size;
        report.ghosts.mostAlive = Math.max(report.ghosts.mostAlive, ghosts.length);

        for (const { unit, state } of listTornShadows(on)) {
            seenShadows.add(unit.id);
            if (state.phase !== 'fling' && !isOpen(unit)) problem(on, `a shadow in a wall at ${at(unit)}`);
        }
        const out = read(on, KING_SHADOWS_OUT_VARIABLE);
        if (out !== listTornShadows(on).length) problem(on, 'loose shadows are counted wrong');
        report.shadows.cut = seenShadows.size;
        report.shadows.loose = out;
        report.pulses = read(on, ALTAR_PULSES_VARIABLE);

        const casts = king !== undefined && king.activeAbilities.length > 0;
        const isFighting = king !== undefined && !isBetween && !on.isSceneActive && read(on, KING_BOARD_LEFT_VARIABLE) < 1
            && !(options.mission === 'lastLight' && room === KING_ROOMS_TWO.yard);
        withoutCast = casts || !isFighting ? 0 : withoutCast + FIXED_DT;
        report.longestWithoutCast = Math.max(report.longestWithoutCast, withoutCast);

        const announced = on.directorManager.list().filter(({ type }) => type === EDGE_VOLLEYS_DIRECTOR.id)
            .flatMap(({ id }) => on.directorManager.getState(id, EDGE_VOLLEYS_DIRECTOR)!.shots);
        report.mostShotsAnnounced = Math.max(report.mostShotsAnnounced, announced.length);

        for (const mark of [...(king ? marksOf(on, king) : []), ...crushOf(on)]) {
            if (seenMarks.has(mark.key)) continue;
            seenMarks.add(mark.key);
            const line = lineOf(mark.abilityId);
            line.casts++;
            log?.(`${on.gameTime.toFixed(2)}s MARK ${mark.abilityId}, king at ${king ? at(king) : '-'}, lands ${mark.from.toFixed(2)}`);
            for (const hero of heroesOf(on)) {
                if (!hurtsStandingStill(on, hero, mark)) continue;
                line.marked++;
                const canLeave = (afterSec: number): boolean => canWalkClear(on, hero, wholeMap(on), mark, afterSec, walkSpeedOf(on));
                if (!canLeave(Math.max(REACT_SEC, busySeconds(on, hero)))) line.noWayOutBusy++;
                if (canLeave(REACT_SEC)) continue;
                line.noWayOut++;
                report.noWayOut.push(`${on.gameTime.toFixed(1)}s ${getAbility(mark.abilityId)?.name ?? mark.abilityId} in ${(mark.from - on.gameTime).toFixed(2)}s, ${hero.ownerId} at ${at(hero)}, he at ${king ? at(king) : '-'}, room ${room}`);
            }
        }
    }
}

const at = ({ x, y }: Point): string => `${x.toFixed(0)},${y.toFixed(0)}`;

/** All a hero took. */
export function damageOf({ hits }: KingFightReport, player: string): number {
    return hits.reduce((sum, hit) => sum + (hit.player === player ? hit.amount : 0), 0);
}
