/**
 * Plays The Intake (`025_barracks_wing`) from the entry to the portcullis with bots (`testing/harness/heroBots.ts`) and
 * writes down what happened: for the test beside it, and for measuring the mission after its numbers change.
 *
 * Test only. Heroes cannot die in here: they are given spare health, and the report says when they would have died.
 */

import { getAbility } from '../../../../abilities/AbilityRegistry';
import { getEffectiveCastBehaviours, normalizeAbilityTimingsToIntervals, resolveAbilityTimingEntries } from '../../../../abilities/abilityTimings';
import { ShapeStrikeBehaviour } from '../../../../abilities/CastBehaviours/ShapeStrikeBehaviour';
import { resolveBehaviourTimingRef } from '../../../../abilities/castBehaviourTypes';
import { strikeShapesTouch, type Point, type StrikeShape, type WorldRect } from '../../../../abilities/strikeShapes';
import type { ChargeNote } from '../../../../abilities/templates/ChargeAttack';
import { HUSK_GRASP_ABILITY_ID, HUSK_GRASP_GRAB_DAMAGE } from '../../../../card_defs/11_enemy_husk/1101_HuskGrasp/1101Ability';
import {
    WARDEN_BIG_DAMAGE,
    WARDEN_CHARACTER_ID,
    WARDEN_FLICK,
    WARDEN_FLICK_ID,
    WARDEN_SLAM_ID,
    WARDEN_STRIP_ID,
} from '../../../../card_defs/12_enemy_warden/wardenConstants';
import { WARDEN_BIG_STRIKE } from '../../../../card_defs/12_enemy_warden/wardenStrikes';
import { CELL_RAT_CHARACTER_ID, GAOL_STAKE_CHARACTER_ID } from '../../../../card_defs/19_enemy_jailor/jailorConstants';
import { heroesOf, type HeroKit } from '../../../../card_defs/19_enemy_jailor/jailorFightHarness';
import { parseBattleRules } from '../../../../game/battleRules';
import { liveChainOn } from '../../../../game/chains/chainGeometry';
import { GATE_DIRECTOR } from '../../../../game/directors/gate/gateDirector';
import { GameEngine } from '../../../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../../../game/GameObject';
import { buildMissionEngineFromSnapshot } from '../../../../game/missionEngineFromSnapshot';
import type { RealtimeInput } from '../../../../game/realtime/realtimeTypes';
import { getCastElapsedAt, localNow } from '../../../../game/time/actorClock';
import type { BattleOrder } from '../../../../game/types';
import type { Unit } from '../../../../game/units/Unit';
import type { ScriptedBossAITreeContext } from '../../../../game/units/unitAI/scriptedBoss/context';
import { isSleepingSentry } from '../../../../game/units/unitAI/sentryPatrol';
import { hasLineOfWalk } from '../../../../pathfinding/lineOfWalk';
import { buildPlayerPixelMove } from '../../../../terrain/playerMovePath';
import { CELL_SIZE } from '../../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../../terrain/TerrainManager';
import { findWayOut, heroWalkSpeed, HeroBot, type HeroBotStyle, type HeroBotView, type Threat } from '../../../../testing/harness/heroBots';
import { registerWorldOfDarknessSegments } from '../../registerSegments';
import { BARRACKS_WING } from '../025_barracks_wing';
import { cellCentre } from './castleSpawnPresets';
import { FIRST_WARDEN_CELL, intakeDirectors, SECOND_WARDEN_CELL } from './intakeLayout';

const MISSION = BARRACKS_WING;
const FIXED_DT = 1 / 60;
/** Steps in a row without a tick (it is waiting for orders) after which nobody is going to answer any more. */
const MAX_STALLED_STEPS = 100;
const SPARE_HEALTH = 100_000;
/** In real time a bot thinks this often: about how fast a player changes their mind. */
const THINK_TICKS = 15;
/** ... and what it clicks has all arrived after this many ticks. */
const CLICK_TICKS = 2;
/** A careful hero keeps this far from him between attacks: outside his flick. */
const KEEP_OUT_PX = WARDEN_FLICK.radius + 28;
/** An enemy this far off, or behind a corner, is walked up to along a path instead of fought. */
const FIGHT_RANGE_PX = 420;
/** Husks this near go first. */
const HUSK_NEAR_PX = 170;
const HUSK_CHARACTER_ID = 'husk';
/** Rats this near are worth a swing; farther ones come by themselves. */
const RAT_NEAR_PX = 90;
const WARDEN_BIG_ATTACK_IDS: readonly string[] = [WARDEN_SLAM_ID, WARDEN_STRIP_ID];
/** Half the width of a husk's lunge, in radii of the husk, and how far it goes. */
const GRASP_WIDTH_RADII = 1.2;
const GRASP_LENGTH_PX = 90;
/** A careful party goes round the sleeping husks: along the bunkhouse to its west doorway. */
const WAY_ROUND: readonly Point[] = [{ col: 28, row: 16 }, { col: 26, row: 12 }].map(cellCentre);
const WAY_ROUND_REACHED_PX = 50;

export interface IntakeOptions {
    kits: readonly HeroKit[];
    style: HeroBotStyle;
    seed: number;
    /** Play it in real time: heroes think again every `THINK_TICKS`. */
    realTime?: boolean;
    /** Give up after this many world seconds. */
    maxSeconds?: number;
    /** Save, restore and go on in the restored battle at these world seconds. */
    restoreAt?: readonly number[];
    /** Called after every tick, for a closer look or to change something. */
    eachTick?: (engine: GameEngine) => void;
    /** Hears what happens, for looking into a fight. */
    log?: (line: string) => void;
}

/** The mission at tick 0, set up in the same order as the live game does it (`game/sessionLoad.ts`, `loadSession`). */
export function startIntake(kits: readonly HeroKit[], seed: number, realTime = false): GameEngine {
    registerWorldOfDarknessSegments();
    resetGameObjectIdCounter(1);
    const ids = kits.map((_, i) => `p${i + 1}`);
    const equippedItemsByPlayer = Object.fromEntries(ids.map((id, i) => [id, [...kits[i]!.items]]));
    const playerResearchTreesByPlayer = Object.fromEntries(ids.map((id, i) => [id, kits[i]!.research]));
    const composed = MISSION.composeMap();
    const terrainManager = new TerrainManager(MISSION.createTerrain());
    const engine = new GameEngine();
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: seed, terrainManager, aiControllerId: MISSION.aiController });
    engine.latchBattleRules(parseBattleRules({ realTime }));
    engine.setMissionLightConfig(MISSION.lightLevelEnabled, MISSION.globalLightLevel);
    engine.setLevelEvents(MISSION.levelEvents);
    engine.setTriggers(MISSION.triggers ?? []);
    MISSION.initializeGameState(engine, {
        playerUnits: ids.map((playerId) => ({ playerId, name: playerId, portraitId: 'warrior' })),
        localPlayerId: 'p1',
        eventBus: engine.eventBus,
        equippedItemsByPlayer,
        playerResearchTreesByPlayer,
        terrainManager,
        terrainSegmentPOIs: composed?.pois,
        terrainSegmentZones: composed?.zones,
    });
    engine.initNinjutsu(MISSION.ninjutsuPools);
    engine.applyInstantLightingPass();
    engine.setPlayerResearchTreesByPlayer(playerResearchTreesByPlayer);
    engine.registerBattleObjectives(MISSION.battleObjectives);
    return engine;
}

/** Save the battle, throw it away, and build it again from the save. */
export function restoreIntake(engine: GameEngine): GameEngine {
    const saved = JSON.parse(JSON.stringify(engine.takeItsCommitPlaneSnapshot()));
    engine.destroy();
    const restored = buildMissionEngineFromSnapshot(MISSION, saved, 'p1').engine;
    restored.registerBattleObjectives(MISSION.battleObjectives);
    return restored;
}

// --- Who is there -----------------------------------------------------------------------

export function wardensOf(engine: GameEngine): Unit[] {
    return engine.units.filter((u) => u.characterId === WARDEN_CHARACTER_ID && u.isAlive());
}

export const isAwake = (warden: Unit): boolean => (warden.aiContext as ScriptedBossAITreeContext).scriptAwake === true;

/** Living husks that came out of a cell or a doorway, the ones still held behind their bars included. */
export function calledHusksOf(engine: GameEngine): Unit[] {
    return engine.units.filter((u) => u.characterId === HUSK_CHARACTER_ID && u.isAlive() && u.unitAITreeId !== 'sentryPatrol');
}

export function ratsOf(engine: GameEngine): Unit[] {
    return engine.units.filter((u) => u.characterId === CELL_RAT_CHARACTER_ID && u.isAlive());
}

const GATE_IDS: readonly string[] = intakeDirectors().filter((d) => d.type === 'gate').map((d) => d.id);

/** 1 open, 0 shut. */
export function gateOpenness(engine: GameEngine, id: string): number {
    return engine.directorManager.getState(id, GATE_DIRECTOR)!.openness;
}

const isHeld = (husk: Unit): boolean => husk.unitAITreeId === 'boundFixture';

/** Everybody who is after the party right now. */
function hunters(engine: GameEngine): Unit[] {
    const husks = engine.units.filter((u) => u.characterId === HUSK_CHARACTER_ID && u.isAlive() && !isHeld(u) && !isSleepingSentry(u));
    return [...wardensOf(engine).filter(isAwake), ...husks, ...ratsOf(engine)];
}

const away = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

// --- What is coming ---------------------------------------------------------------------

/** Every strike a Warden has marked on the floor right now. */
function strikesOf(engine: GameEngine, warden: Unit): (Threat & { key: string })[] {
    const out: (Threat & { key: string })[] = [];
    for (const active of warden.activeAbilities) {
        const ability = getAbility(active.abilityId);
        if (!ability) continue;
        const elapsed = getCastElapsedAt(active, localNow(warden, engine.gameTime));
        for (const interval of normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(ability, warden, engine))) {
            (getEffectiveCastBehaviours(interval) ?? []).forEach((entry, i) => {
                if (!(entry.behaviour instanceof ShapeStrikeBehaviour)) return;
                const payload = active.castBehaviourPayloads?.[`${interval.id}_${i}`] as { shapes: StrikeShape[]; done: boolean } | undefined;
                if (!payload || payload.done || payload.shapes.length === 0) return;
                const end = resolveBehaviourTimingRef(entry.timingEnd ?? 'end', interval.start, interval.end);
                const landsAt = engine.gameTime + Math.max(0, end - elapsed);
                const big = WARDEN_BIG_ATTACK_IDS.includes(active.abilityId);
                out.push({
                    key: `${warden.id}:${active.abilityId}@${active.castTick}`,
                    abilityId: active.abilityId,
                    damage: big ? WARDEN_BIG_DAMAGE : active.abilityId === WARDEN_FLICK_ID ? WARDEN_FLICK.damage : 0,
                    big,
                    from: landsAt,
                    until: landsAt,
                    touches: (hero, x, y) =>
                        strikeShapesTouch(payload.shapes, { x, y, radius: hero.radius }, big ? WARDEN_BIG_STRIKE.bodyShare : 1),
                });
            });
        }
    }
    return out;
}

/** The lunge a husk is winding up for, along where it points now. Worth leaving, like a big attack: it holds whoever it gets. */
function graspOf(engine: GameEngine, husk: Unit): Threat[] {
    const active = husk.activeAbilities.find((a) => a.abilityId === HUSK_GRASP_ABILITY_ID);
    const note = active?.castPayload as ChargeNote | undefined;
    if (!active || !note || note.chargeDirX === undefined || note.chargeDirY === undefined || note.grabbedUnitId !== undefined) return [];
    const intervals = normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(getAbility(active.abilityId)!, husk, engine));
    const lunge = intervals.find((i) => i.id === 'lunge')!;
    const elapsed = getCastElapsedAt(active, localNow(husk, engine.gameTime));
    if (elapsed >= lunge.end) return [];
    const { x: hx, y: hy } = husk;
    const [dx, dy] = [note.chargeDirX, note.chargeDirY];
    const from = engine.gameTime + Math.max(0, lunge.start - elapsed);
    return [{
        abilityId: active.abilityId,
        damage: HUSK_GRASP_GRAB_DAMAGE,
        big: true,
        from,
        until: from + lunge.end - lunge.start,
        touches: (hero, x, y) => {
            const along = Math.max(0, Math.min(GRASP_LENGTH_PX, (x - hx) * dx + (y - hy) * dy));
            return Math.hypot(x - hx - dx * along, y - hy - dy * along) <= husk.radius * GRASP_WIDTH_RADII + hero.radius;
        },
    }];
}

/** The whole map: walls and shut gates are the terrain's business. */
const FLOOR: WorldRect = { x: 0, y: 0, w: MISSION.worldWidth, h: MISSION.worldHeight };

/** Walking speed, slow floor and all. The freeze of a hit (a few hundredths of a second at no speed) does not count. */
const walkSpeed = (engine: GameEngine, hero: Unit): number => heroWalkSpeed(engine, hero) || hero.speed;

function viewFor(engine: GameEngine, hero: Unit): HeroBotView {
    const chain = liveChainOn(engine, hero);
    const stake = chain ? engine.getUnit(chain.bind.anchorUnitId) : undefined;
    const enemies = hunters(engine).sort((a, b) => away(a, hero) - away(b, hero));
    const warden = enemies.find((u) => u.characterId === WARDEN_CHARACTER_ID) ?? null;
    const husks = enemies.filter((u) => u.characterId === HUSK_CHARACTER_ID);
    const near = [
        ...husks.filter((u) => away(u, hero) < HUSK_NEAR_PX),
        ...enemies.filter((u) => u.characterId === CELL_RAT_CHARACTER_ID && away(u, hero) < RAT_NEAR_PX),
    ];
    return {
        threats: [...wardensOf(engine).flatMap((w) => strikesOf(engine, w)), ...husks.flatMap((h) => graspOf(engine, h))],
        prey: [
            // On a chain with husks about, getting loose comes first.
            ...(stake && husks.length > 0 ? [stake] : []),
            ...near,
            ...(warden ? [warden] : []),
            ...husks,
            ...(stake ? [stake] : []),
        ],
        foe: near[0] ?? warden ?? husks[0] ?? null,
        floor: FLOOR,
        speedAt: () => walkSpeed(engine, hero),
        keepOut: warden ? [{ x: warden.x, y: warden.y, r: KEEP_OUT_PX }] : [],
    };
}

// --- Getting about ----------------------------------------------------------------------

/** Where the party goes when nobody is after it: to the first Warden, to the second, out. */
function nextStop(engine: GameEngine, hero: Unit, style: HeroBotStyle, goneRound: Set<string>): Point {
    const left = wardensOf(engine).sort((a, b) => b.x - a.x);
    if (left.length === 0) return cellCentre(MISSION.exitCell!);
    if (left.length === 1) return cellCentre(SECOND_WARDEN_CELL);
    if (style === 'careful') {
        for (const [i, at] of WAY_ROUND.entries()) {
            const key = `${hero.id}:${i}`;
            if (away(hero, at) < WAY_ROUND_REACHED_PX) goneRound.add(key);
            if (!goneRound.has(key)) return at;
        }
    }
    return cellCentre(FIRST_WARDEN_CELL);
}

function walkTo(engine: GameEngine, hero: Unit, to: Point): BattleOrder {
    const move = buildPlayerPixelMove(engine.terrainManager!, hero.x, hero.y, to);
    return {
        unitId: hero.id,
        abilityId: 'wait',
        targets: [],
        endTurn: true,
        abilityMode: 'short',
        ...(move && move.path.length > 0 ? { movePath: move.path, ...(move.targetPixel ? { moveTargetPixel: move.targetPixel } : {}) } : {}),
    };
}

function standsInMark(hero: Unit, view: HeroBotView): boolean {
    return view.threats.some((t) => t.big && t.touches(hero, hero.x, hero.y, t.from));
}

/**
 * Real time only: a hero who is still swinging cannot act, but may click another spot to walk to as soon as the swing
 * lets go of their feet. They do when a mark has come up under them.
 */
function wayOutWhileBusy(engine: GameEngine, hero: Unit, style: HeroBotStyle): BattleOrder | null {
    const view = viewFor(engine, hero);
    if (!standsInMark(hero, view)) return null;
    const order = new HeroBot(engine, style, []).order(hero, view);
    return order.abilityId === 'wait' && order.movePath ? order : null;
}

function orderFor(engine: GameEngine, hero: Unit, kit: HeroKit, style: HeroBotStyle, goneRound: Set<string>): BattleOrder {
    const view = viewFor(engine, hero);
    const { foe } = view;
    const canFight = (u: Unit): boolean =>
        away(u, hero) <= FIGHT_RANGE_PX && hasLineOfWalk(engine.terrainManager!.nav, 'default', hero.x, hero.y, u.x, u.y);
    // A chained hero walks nowhere, and fights whatever comes.
    if (standsInMark(hero, view) || liveChainOn(engine, hero) || (foe && canFight(foe))) return new HeroBot(engine, style, kit.attacks).order(hero, view);
    return walkTo(engine, hero, foe ?? nextStop(engine, hero, style, goneRound));
}

/** The same order as a player's clicks in real time: the ability, then where to walk. */
function sendInputs(engine: GameEngine, hero: Unit, order: BattleOrder): void {
    const last = order.movePath?.[order.movePath.length - 1];
    const at = order.moveTargetPixel ?? (last ? cellCentre(last) : null);
    const isCast = order.abilityId !== 'wait';
    const send = (inTicks: number, input: RealtimeInput) =>
        engine.realTime!.queueInputs([{ tick: engine.gameTick + inTicks, playerId: hero.ownerId, seq: engine.gameTick * 2 + inTicks, input }]);
    if (isCast) {
        send(1, {
            kind: 'cast',
            unitId: hero.id,
            abilityId: order.abilityId,
            targets: order.targets,
            ...(order.targetsByLabel ? { targetsByLabel: order.targetsByLabel } : {}),
        });
    }
    if (at || !isCast) send(isCast ? 2 : 1, { kind: 'moveTo', unitId: hero.id, at: at ?? { x: hero.x, y: hero.y } });
}

// --- What happened --------------------------------------------------------------------------

/** What a hero is up against at a moment, once a Warden is awake. */
export type Pressure = 'neither' | 'chained' | 'husks' | 'both';

export interface IntakeReport {
    /** The mission ended in victory. */
    won: boolean;
    seconds: number;
    fingerprint: string;
    /** World seconds. */
    wardens: { wokeAt: number; diedAt: number }[];
    /** World second a hero would have died at, by player, going by the health they started with. */
    diedAt: Record<string, number>;
    heroHealth: Record<string, number>;
    /** Damage per hero by source (ability id). */
    damage: Record<string, Record<string, number>>;
    /** Hero seconds spent under each pressure, and the damage taken there. */
    pressure: Record<Pressure, { seconds: number; damage: number }>;
    chains: number;
    stakesBroken: number;
    /** Groups of called husks, and the most called husks alive at once. */
    huskPairs: number;
    mostCalledHusks: number;
    /** Rats that came in, and the most alive at once. */
    rats: number;
    mostRats: number;
    huskGrabs: number;
    calls: number;
    /** From the first Warden waking to the last one dying: longest world seconds in which no enemy attacked. */
    longestQuiet: { seconds: number; until: number };
    /** Big attacks marked on a hero, and how many of those they could not have walked out of had they set off at once. */
    marks: { onHero: number; noWayOut: string[]; inTheDark: number };
    /** Every gate and door that came to rest open or shut, in order. */
    gates: { id: string; isOpen: boolean; at: number }[];
    /** When each of the two husks by the beds woke up. */
    sleepersWokeAt: number[];
    /** Things that must never happen: somebody in a wall or a shut gate. */
    problems: string[];
}

const cellName = ({ x, y }: Point): string => `${Math.floor(x / CELL_SIZE)},${Math.floor(y / CELL_SIZE)}`;

export function playIntake(options: IntakeOptions): IntakeReport {
    const { kits, style, seed, realTime = false, maxSeconds = 600, log } = options;
    let engine = startIntake(kits, seed, realTime);
    const report: IntakeReport = {
        won: false, seconds: 0, fingerprint: '', wardens: [], diedAt: {}, heroHealth: {}, damage: {},
        pressure: { neither: { seconds: 0, damage: 0 }, chained: { seconds: 0, damage: 0 }, husks: { seconds: 0, damage: 0 }, both: { seconds: 0, damage: 0 } },
        chains: 0, stakesBroken: 0, huskPairs: 0, mostCalledHusks: 0, rats: 0, mostRats: 0, huskGrabs: 0, calls: 0,
        longestQuiet: { seconds: 0, until: 0 }, marks: { onHero: 0, noWayOut: [], inTheDark: 0 }, gates: [], sleepersWokeAt: [], problems: [],
    };
    for (const hero of heroesOf(engine)) {
        report.heroHealth[hero.ownerId] = hero.maxHp;
        report.damage[hero.ownerId] = {};
        hero.maxHp += SPARE_HEALTH;
        hero.hp += SPARE_HEALTH;
    }

    const goneRound = new Set<string>();
    const wokeAt = new Map<string, number>();
    const chainsSeen = new Set<string>();
    const husksSeen = new Set<string>();
    const marksSeen = new Set<string>();
    const ratsSeen = new Set<string>();
    const awakeSleepers = new Set<string>();
    /** 1 open, 0 shut, as they last stood still. */
    const gatesAt = new Map(GATE_IDS.map((id) => [id, gateOpenness(engine, id)]));
    let quiet = 0;

    const pressureOn = (on: GameEngine, hero: Unit): Pressure => {
        const isChained = liveChainOn(on, hero) !== null;
        const huskIsNear = calledHusksOf(on).some((h) => !isHeld(h) && away(h, hero) < FIGHT_RANGE_PX);
        return isChained ? (huskIsNear ? 'both' : 'chained') : huskIsNear ? 'husks' : 'neither';
    };

    const listen = (on: GameEngine): void => {
        on.eventBus.on('unit_died', ({ unitId, killerUnitId }) => {
            const died = on.getUnit(unitId);
            const killer = killerUnitId ? on.getUnit(killerUnitId) : undefined;
            if (died?.characterId === GAOL_STAKE_CHARACTER_ID && killer?.isPlayerControlled()) report.stakesBroken++;
            if (died?.characterId === WARDEN_CHARACTER_ID) {
                report.wardens.push({ wokeAt: wokeAt.get(unitId) ?? NaN, diedAt: on.gameTime });
                log?.(`${on.gameTime.toFixed(1)}s Warden falls at ${cellName(died)}`);
            }
        });
        on.eventBus.on('damage_taken', (event) => {
            const unit = on.getUnit(event.unitId);
            const amount = event.hpDamage ?? event.amount;
            if (!unit?.isPlayerControlled() || amount <= 0) return;
            const source = event.source?.abilityId ?? event.source?.buffType ?? event.source?.kind ?? '?';
            const taken = report.damage[unit.ownerId]!;
            taken[source] = (taken[source] ?? 0) + amount;
            const pressure = pressureOn(on, unit);
            report.pressure[pressure].damage += amount;
            log?.(`${on.gameTime.toFixed(1)}s ${unit.ownerId} hit by ${source} for ${amount.toFixed(1)} at ${cellName(unit)} (${pressure})`);
            const sum = Object.values(taken).reduce((a, b) => a + b, 0);
            if (sum >= report.heroHealth[unit.ownerId]!) report.diedAt[unit.ownerId] ??= on.gameTime;
        });
    };
    listen(engine);

    let stalled = 0;
    const restores = [...(options.restoreAt ?? [])];
    while (engine.gameTime < maxSeconds && !engine.state.levelEventManager.isTerminal) {
        // A click takes a tick or two to arrive in real time. A save does not hold it, so save between two of them.
        const isClickUnderway = realTime && engine.gameTick % THINK_TICKS <= CLICK_TICKS;
        if (restores.length > 0 && engine.gameTime >= restores[0]! && !isClickUnderway) {
            restores.shift();
            engine = restoreIntake(engine);
            listen(engine);
        }
        const thinkers = realTime
            ? heroesOf(engine).filter(() => engine.gameTick % THINK_TICKS === 0)
            : (engine.waitingForOrders?.waiters ?? []).map(({ unitId }) => engine.getUnit(unitId)!);
        for (const hero of thinkers) {
            // In turns the battle waits for an answer, also from a hero it asks in the middle of a cast.
            const order = !realTime || hero.canAct()
                ? orderFor(engine, hero, kits[Number(hero.ownerId.slice(1)) - 1]!, style, goneRound)
                : wayOutWhileBusy(engine, hero, style);
            if (order && realTime) sendInputs(engine, hero, order);
            else if (order) engine.state.orderMgr.applyOrder(order);
        }
        if (!realTime && engine.waitingForOrders) engine.tryResumeParallel();
        const before = engine.gameTick;
        engine.stepSimulationFixedTicks(1);
        if (engine.gameTick === before) {
            if (++stalled > MAX_STALLED_STEPS) throw new Error(`The battle stands still at ${engine.gameTime.toFixed(2)} s`);
            continue;
        }
        stalled = 0;
        options.eachTick?.(engine);
        watch(engine);
    }
    report.won = engine.state.levelEventManager.getTerminalOutcome()?.kind === 'victory';
    report.seconds = engine.gameTime;
    report.fingerprint = engine.getRuntimeFingerprintHex();
    engine.destroy();
    return report;

    function watch(on: GameEngine): void {
        const now = on.gameTime;
        for (const [id, before] of gatesAt) {
            const openness = gateOpenness(on, id);
            if (openness === before || (openness !== 0 && openness !== 1)) continue;
            gatesAt.set(id, openness);
            report.gates.push({ id, isOpen: openness === 1, at: now });
            log?.(`${now.toFixed(1)}s ${id} ${openness === 1 ? 'opens' : 'shuts'}`);
        }
        for (const husk of on.units) {
            if (husk.unitAITreeId !== 'sentryPatrol' || isSleepingSentry(husk) || awakeSleepers.has(husk.id)) continue;
            awakeSleepers.add(husk.id);
            report.sleepersWokeAt.push(now);
            log?.(`${now.toFixed(1)}s a sleeping husk wakes at ${cellName(husk)}`);
        }
        for (const warden of wardensOf(on)) {
            if (isAwake(warden) && !wokeAt.has(warden.id)) {
                wokeAt.set(warden.id, now);
                log?.(`${now.toFixed(1)}s Warden wakes at ${cellName(warden)}`);
            }
            for (const strike of strikesOf(on, warden)) if (strike.big) noteMark(on, strike);
        }
        const called = calledHusksOf(on);
        const fresh = called.filter((h) => !husksSeen.has(h.id));
        if (fresh.length > 0) {
            report.huskPairs++;
            for (const husk of fresh) husksSeen.add(husk.id);
            log?.(`${now.toFixed(1)}s husks at ${fresh.map(cellName).join(' and ')}`);
        }
        report.mostCalledHusks = Math.max(report.mostCalledHusks, called.length);

        const rats = ratsOf(on);
        for (const rat of rats) ratsSeen.add(rat.id);
        report.rats = ratsSeen.size;
        report.mostRats = Math.max(report.mostRats, rats.length);

        const isFight = wokeAt.size > 0 && wardensOf(on).length > 0;
        const enemies = on.units.filter((u) => u.isAlive() && [WARDEN_CHARACTER_ID, HUSK_CHARACTER_ID, CELL_RAT_CHARACTER_ID].includes(u.characterId));
        quiet = isFight && enemies.every((u) => u.activeAbilities.length === 0) ? quiet + FIXED_DT : 0;
        if (quiet > report.longestQuiet.seconds) report.longestQuiet = { seconds: quiet, until: now };

        for (const hero of heroesOf(on)) {
            const chain = liveChainOn(on, hero);
            if (chain && !chainsSeen.has(chain.bind.anchorUnitId)) {
                chainsSeen.add(chain.bind.anchorUnitId);
                report.chains++;
                log?.(`${now.toFixed(1)}s ${hero.ownerId} chained at ${cellName(hero)}`);
            }
            if (isFight) report.pressure[pressureOn(on, hero)].seconds += FIXED_DT;
        }
        for (const unit of on.units) {
            if (!unit.isAlive() || on.terrainManager!.isPassable(unit.x, unit.y) || report.problems.length >= 20) continue;
            report.problems.push(`${now.toFixed(1)}s ${unit.characterId} ${unit.ownerId} in a wall at ${cellName(unit)}`);
        }
    }

    /** Notes each big attack once, the moment it is marked: who stands in it, could they leave, could they see it. */
    function noteMark(on: GameEngine, strike: Threat & { key: string }): void {
        if (marksSeen.has(strike.key)) return;
        marksSeen.add(strike.key);
        for (const hero of heroesOf(on)) {
            if (!strike.touches(hero, hero.x, hero.y, strike.from)) continue;
            report.marks.onHero++;
            const [col, row] = [Math.floor(hero.x / CELL_SIZE), Math.floor(hero.y / CELL_SIZE)];
            if ((on.getLightAt(col, row) ?? 1) <= 0) report.marks.inTheDark++;
            if (findWayOut(on, hero, FLOOR, strike, 0, () => walkSpeed(on, hero)) === null) {
                report.marks.noWayOut.push(`${on.gameTime.toFixed(1)}s ${getAbility(strike.abilityId)?.name} at ${cellName(hero)}`);
            }
        }
    }
}
