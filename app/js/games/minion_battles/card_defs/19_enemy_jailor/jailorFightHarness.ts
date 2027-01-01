/**
 * Plays the whole Jailor fight on the real mission with bots (`testing/harness/heroBots.ts`) and writes down what
 * happened: for the soak test beside it, and for measuring the fight after its numbers change.
 *
 * Test only. Heroes cannot die in here: they are given spare health, and the report says when they would have died.
 */

import { getAbility } from '../../abilities/AbilityRegistry';
import { normalizeAbilityTimingsToIntervals, resolveAbilityTimingEntries, getEffectiveCastBehaviours } from '../../abilities/abilityTimings';
import { ShapeStrikeBehaviour } from '../../abilities/CastBehaviours/ShapeStrikeBehaviour';
import { resolveBehaviourTimingRef } from '../../abilities/castBehaviourTypes';
import { rayThroughRect, strikeShapesTouch, type Point, type StrikeShape, type WorldRect } from '../../abilities/strikeShapes';
import { sliceAt } from '../../game/arenas/areaSections';
import { getClosingArea } from '../../game/arenas/closingAreaView';
import { liveChainOn } from '../../game/chains/chainGeometry';
import { getBattleVariable } from '../../game/battleVariables';
import { ARENA_FIRE_DIRECTOR, type ArenaFireState } from '../../game/directors/arenaFire/arenaFireDirector';
import { SLOW_SECTION_DIRECTOR } from '../../game/directors/slowSection/slowSectionDirector';
import type { RealtimeInput } from '../../game/realtime/realtimeTypes';
import { ROUND_DURATION } from '../../game/gameConstants';
import { parseBattleRules } from '../../game/battleRules';
import { GameEngine } from '../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../game/GameObject';
import { buildMissionEngineFromSnapshot } from '../../game/missionEngineFromSnapshot';
import { getActorTempo, getCastElapsedAt, localNow } from '../../game/time/actorClock';
import { peekPhaseState } from '../../game/units/components/phaseComponent';
import type { BattleOrder } from '../../game/types';
import type { Unit } from '../../game/units/Unit';
import { ROYAL_BEDCHAMBER } from '../../storylines/WorldOfDarkness/missions/028_royal_bedchamber';
import { registerWorldOfDarknessSegments } from '../../storylines/WorldOfDarkness/registerSegments';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { TerrainManager } from '../../terrain/TerrainManager';
import {
    canWalkClear,
    findWayOut,
    isWalkable,
    HeroBot,
    type HeroBotAttack,
    type HeroBotStyle,
    type HeroBotView,
    type SpeedAt,
    type Threat,
} from '../../testing/harness/heroBots';
import {
    CELL_RAT_BITE,
    CELL_RAT_BITE_ID,
    CELL_RAT_CHARACTER_ID,
    GAOL_STAKE_CHARACTER_ID,
    JAILOR_BIG_ATTACK_IDS,
    JAILOR_BIG_DAMAGE,
    JAILOR_CHARACTER_ID,
    JAILOR_CHARGE,
    JAILOR_CHARGE_ID,
    JAILOR_FIRE_DIRECTOR_ID,
    JAILOR_KEYS,
    JAILOR_KEYS_ID,
    JAILOR_SHACKLE_ID,
    JAILOR_SLOW_DIRECTOR_ID,
    JAILOR_TALLY_VARIABLE,
    YARD_ARROW,
    YARD_ARROW_ID,
    YARD_LOB,
    YARD_LOB_ID,
} from './jailorConstants';
import { JAILOR_BODY_SHARE } from './jailorStrikes';

const FIXED_DT = 1 / 60;
const SPARE_HEALTH = 100_000;
/** A hero keeps this far from him between attacks: outside his keys. */
const KEEP_OUT_PX = JAILOR_KEYS.radius + 28;
/** How far a careful bot goes round to stay off the slow third. */
const SLOW_DETOUR_PX = 120;
/** Slack for bodies that are being pushed in by the bars this tick. */
const EDGE_SLACK_PX = 2;
/** In real time a bot thinks this often: about how fast a player changes their mind. */
const THINK_TICKS = 15;

// --- Who plays ------------------------------------------------------------------------

export interface HeroKit {
    name: string;
    items: readonly string[];
    research: Record<string, string[]>;
    /** Best first. */
    attacks: readonly HeroBotAttack[];
}

/** A chapter 3 swordsman with the Light Core. */
export const SWORD_KIT: HeroKit = {
    name: 'sword',
    items: ['013', '017', '005'],
    research: {
        training: ['core_training'],
        light_core: ['light_core', 'word_command', 'light_imbuement', 'shield_of_light', 'blinding_flare'],
    },
    attacks: [
        { abilityId: '0112', reachPx: 150 },
        { abilityId: '0115', reachPx: 120 },
        { abilityId: '0120', reachPx: 105 },
    ],
};

/** A chapter 3 rock thrower with the Earth Core. */
export const ROCKS_KIT: HeroKit = {
    name: 'rocks',
    items: ['011', '019', '005'],
    research: {
        training: ['core_training'],
        weapons: ['throw_rock'],
        earth: ['earth_core', 'rapid_throw', 'digging_claws', 'earth_rock_damage', 'earth_gather_stone'],
    },
    attacks: [
        { abilityId: 'throw_charged_rock', reachPx: 200 },
        { abilityId: '0120', reachPx: 105 },
    ],
};

export interface JailorFightOptions {
    kits: readonly HeroKit[];
    style: HeroBotStyle;
    seed: number;
    /** On top of what the heroes deal. Default 1. */
    damage?: number;
    /** Give up after this many world seconds. */
    maxSeconds?: number;
    /** Save, restore and go on in the restored battle at this world second. */
    restoreAt?: number;
    /** Chained and he is out of reach: break the stake, or leave it for the charge to trip over. */
    breakStakes?: boolean;
    /** Play it in real time: a free hero thinks again every `THINK_TICKS`. */
    realTime?: boolean;
    /** Called after every tick, for a closer look or to change something. */
    eachTick?: (engine: GameEngine) => void;
    /** Hears what happens, for looking into a fight. */
    log?: (line: string) => void;
}

/** The mission at tick 0, set up in the same order as the live game does it (`game/sessionLoad.ts`, `loadSession`). */
export function startJailorMission(kits: readonly HeroKit[], seed: number, realTime = false): GameEngine {
    registerWorldOfDarknessSegments();
    resetGameObjectIdCounter(1);
    const mission = ROYAL_BEDCHAMBER;
    const ids = kits.map((_, i) => `p${i + 1}`);
    const equippedItemsByPlayer = Object.fromEntries(ids.map((id, i) => [id, [...kits[i]!.items]]));
    const playerResearchTreesByPlayer = Object.fromEntries(ids.map((id, i) => [id, kits[i]!.research]));
    const composed = mission.composeMap();
    const terrainManager = new TerrainManager(mission.createTerrain());
    const engine = new GameEngine();
    // The terrain goes in here, not only below: this is what connects the floor layer the bars seal.
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: seed, terrainManager, aiControllerId: mission.aiController });
    engine.latchBattleRules(parseBattleRules({ realTime }));
    engine.setMissionLightConfig(mission.lightLevelEnabled ?? true, mission.globalLightLevel ?? 0);
    if (mission.levelEvents && mission.levelEvents.length > 0) engine.setLevelEvents(mission.levelEvents);
    engine.setTriggers(mission.triggers ?? []);
    mission.initializeGameState(engine, {
        playerUnits: ids.map((playerId) => ({ playerId, name: playerId, portraitId: 'warrior' })),
        localPlayerId: 'p1',
        eventBus: engine.eventBus,
        equippedItemsByPlayer,
        playerResearchTreesByPlayer,
        terrainManager,
        terrainSegmentPOIs: composed?.pois,
        terrainSegmentZones: composed?.zones,
    });
    engine.initNinjutsu(mission.ninjutsuPools);
    engine.applyInstantLightingPass();
    engine.setPlayerResearchTreesByPlayer(playerResearchTreesByPlayer);
    engine.registerBattleObjectives(mission.battleObjectives ?? []);
    return engine;
}

function restoreFight(engine: GameEngine): GameEngine {
    const saved = JSON.parse(JSON.stringify(engine.takeItsCommitPlaneSnapshot()));
    engine.destroy();
    const restored = buildMissionEngineFromSnapshot(ROYAL_BEDCHAMBER, saved, 'p1').engine;
    restored.registerBattleObjectives(ROYAL_BEDCHAMBER.battleObjectives ?? []);
    return restored;
}

// --- What is coming ---------------------------------------------------------------------

export function heroesOf(engine: GameEngine): Unit[] {
    return engine.units.filter((u) => u.isPlayerControlled());
}

export function jailorOf(engine: GameEngine): Unit | null {
    return engine.units.find((u) => u.characterId === JAILOR_CHARACTER_ID && u.isAlive()) ?? null;
}

function fireState(engine: GameEngine): ArenaFireState | undefined {
    return engine.directorManager.getState(JAILOR_FIRE_DIRECTOR_ID, ARENA_FIRE_DIRECTOR);
}

/** How fast a hero walks on the floor of the yard, slow third included, also after it has moved. */
function speedInYard(engine: GameEngine): SpeedAt {
    const slow = engine.directorManager.getState(JAILOR_SLOW_DIRECTOR_ID, SLOW_SECTION_DIRECTOR);
    const centre = getClosingArea(engine)!.centre;
    return (hero, x, y, at) => {
        if (!slow) return hero.speed;
        const slice = slow.next && at >= slow.next.at ? slow.next.slice : slow.slice;
        return slice === sliceAt(slow.config.sections, centre, x, y) ? hero.speed * slow.config.tempo : hero.speed;
    };
}

/** Where a threat's body is counted from: a straight flight from (x, y), `speed` px a second, over `length` px. */
function movingThreat(
    abilityId: string,
    damage: number,
    big: boolean,
    start: Point,
    angle: number,
    speed: number,
    length: number,
    from: number,
    reachPx: (hero: Unit) => number,
): Threat {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    return {
        abilityId,
        damage,
        big,
        from,
        until: from + length / speed,
        touches: (hero, x, y, at) => {
            const px = Math.max(0, Math.min(length, (at - from) * speed));
            return Math.hypot(x - start.x - dx * px, y - start.y - dy * px) <= reachPx(hero);
        },
    };
}

/** Every strike marked on the floor by `caster` right now. */
function strikesOf(engine: GameEngine, caster: Unit): (Threat & { shapes: readonly StrikeShape[]; key: string })[] {
    const out: (Threat & { shapes: readonly StrikeShape[]; key: string })[] = [];
    for (const active of caster.activeAbilities) {
        const ability = getAbility(active.abilityId);
        if (!ability) continue;
        const elapsed = getCastElapsedAt(active, localNow(caster, engine.gameTime));
        for (const interval of normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(ability, caster, engine))) {
            (getEffectiveCastBehaviours(interval) ?? []).forEach((entry, i) => {
                if (!(entry.behaviour instanceof ShapeStrikeBehaviour)) return;
                const payload = active.castBehaviourPayloads?.[`${interval.id}_${i}`] as { shapes: StrikeShape[]; done: boolean } | undefined;
                if (!payload || payload.done || payload.shapes.length === 0) return;
                const end = resolveBehaviourTimingRef(entry.timingEnd ?? 'end', interval.start, interval.end);
                const landsAt = engine.gameTime + Math.max(0, end - elapsed);
                const big = JAILOR_BIG_ATTACK_IDS.includes(active.abilityId);
                out.push({
                    key: `${active.abilityId}@${active.castTick}:${interval.id}`,
                    abilityId: active.abilityId,
                    damage: big ? JAILOR_BIG_DAMAGE : active.abilityId === JAILOR_KEYS_ID ? JAILOR_KEYS.damage : 0,
                    big,
                    from: landsAt,
                    until: landsAt,
                    shapes: payload.shapes,
                    touches: (hero, x, y) =>
                        strikeShapesTouch(payload.shapes, { x, y, radius: hero.radius }, big ? JAILOR_BODY_SHARE : 1),
                });
            });
        }
    }
    return out;
}

/** The run he has lowered his head for, from here to the bars. */
function runOf(engine: GameEngine, boss: Unit, floor: WorldRect): (Threat & { from0: Point; angle: number; length: number; key: string }) | null {
    const active = boss.activeAbilities.find((a) => a.abilityId === JAILOR_CHARGE_ID);
    const note = active?.castPayload as { chargeDirX: number; chargeDirY: number } | undefined;
    if (!active || !note) return null;
    const elapsed = getCastElapsedAt(active, localNow(boss, engine.gameTime));
    if (elapsed >= JAILOR_CHARGE.windupSec + JAILOR_CHARGE.runSec) return null;
    const room = (rayThroughRect(floor, boss, note.chargeDirX, note.chargeDirY)?.exit ?? 0) - boss.radius;
    const angle = Math.atan2(note.chargeDirY, note.chargeDirX);
    const from = engine.gameTime + Math.max(0, JAILOR_CHARGE.windupSec - elapsed);
    const start = { x: boss.x, y: boss.y };
    const length = Math.max(1, room);
    return {
        ...movingThreat(JAILOR_CHARGE_ID, JAILOR_BIG_DAMAGE, true, start, angle, JAILOR_CHARGE.speed, length, from, (hero) =>
            JAILOR_CHARGE.width / 2 + hero.radius * JAILOR_BODY_SHARE),
        key: `${JAILOR_CHARGE_ID}@${active.castTick}`,
        from0: start,
        angle,
        length,
    };
}

function wallThreats(engine: GameEngine, floor: WorldRect): Threat[] {
    const threats: Threat[] = [];
    const boltReach = (hero: Unit) => hero.radius + YARD_ARROW.radius;
    for (const shot of fireState(engine)?.shots ?? []) {
        if (shot.kind === 'lob') {
            threats.push({
                abilityId: YARD_LOB_ID,
                damage: YARD_LOB.damage,
                big: false,
                from: shot.firesAt,
                until: shot.firesAt,
                touches: (hero, x, y) => Math.hypot(x - shot.x, y - shot.y) <= shot.r + hero.radius,
            });
        } else {
            const length = rayThroughRect(floor, shot, Math.cos(shot.angle), Math.sin(shot.angle))?.exit ?? 0;
            threats.push(movingThreat(YARD_ARROW_ID, YARD_ARROW.damage, false, { x: shot.x, y: shot.y }, shot.angle, YARD_ARROW.speed, length, shot.firesAt, boltReach));
        }
    }
    for (const bolt of engine.projectiles) {
        if (!bolt.active || bolt.sourceAbilityId !== YARD_ARROW_ID) continue;
        const angle = Math.atan2(bolt.velocityY, bolt.velocityX);
        const left = Math.max(1, bolt.maxDistance - bolt.distanceTraveled);
        threats.push(movingThreat(YARD_ARROW_ID, YARD_ARROW.damage, false, { x: bolt.x, y: bolt.y }, angle, YARD_ARROW.speed, left, engine.gameTime, boltReach));
    }
    return threats;
}

function ratThreats(engine: GameEngine): Threat[] {
    const threats: Threat[] = [];
    for (const rat of engine.units) {
        if (rat.characterId !== CELL_RAT_CHARACTER_ID || !rat.isAlive()) continue;
        const bite = rat.activeAbilities.find((a) => a.abilityId === CELL_RAT_BITE_ID);
        if (!bite) continue;
        const left = CELL_RAT_BITE.windupSec - getCastElapsedAt(bite, localNow(rat, engine.gameTime));
        if (left <= 0) continue;
        const { x: rx, y: ry } = rat;
        const landsAt = engine.gameTime + left;
        threats.push({
            abilityId: CELL_RAT_BITE_ID,
            damage: CELL_RAT_BITE.damage,
            big: false,
            from: landsAt,
            until: landsAt,
            touches: (hero, x, y) => Math.hypot(x - rx, y - ry) <= rat.radius + CELL_RAT_BITE.reachPx + hero.radius,
        });
    }
    return threats;
}

function viewFor(engine: GameEngine, hero: Unit, { breakStakes = false }: JailorFightOptions): HeroBotView {
    const area = getClosingArea(engine)!;
    const floor = area.closingTo ?? area.rect;
    const boss = jailorOf(engine);
    const run = boss ? runOf(engine, boss, area.rect) : null;
    const chain = liveChainOn(engine, hero);
    const stake = chain ? engine.getUnit(chain.bind.anchorUnitId) : undefined;
    const rats = engine.units
        .filter((u) => u.characterId === CELL_RAT_CHARACTER_ID && u.isAlive() && Math.hypot(u.x - hero.x, u.y - hero.y) < 90)
        .sort((a, b) => Math.hypot(a.x - hero.x, a.y - hero.y) - Math.hypot(b.x - hero.x, b.y - hero.y));
    const isDown = !!boss?.hasBuff('exposed');
    const hisOwn = boss && stake?.id === boss.id;
    return {
        threats: [...(boss ? strikesOf(engine, boss) : []), ...(run ? [run] : []), ...wallThreats(engine, floor), ...ratThreats(engine)],
        prey: [
            ...(boss && isDown ? [boss] : []),
            ...rats,
            ...(boss && !isDown ? [boss] : []),
            ...(stake && !hisOwn && breakStakes && !run ? [stake] : []),
        ],
        foe: boss,
        floor,
        speedAt: speedInYard(engine),
        avoid: (x, y) => (speedInYard(engine)(hero, x, y, engine.gameTime) < hero.speed ? SLOW_DETOUR_PX : 0),
        keepOut: boss && !isDown ? [{ x: boss.x, y: boss.y, r: KEEP_OUT_PX }] : [],
        ...(run && chain && !hisOwn ? { bonus: tripBonus(run, chain) } : {}),
    };
}

/** Worth a walk: spots that pull the hero's chain tight across the lane he is about to run. */
function tripBonus(
    { from0, angle, length }: { from0: Point; angle: number; length: number },
    { ax, ay, bind }: { ax: number; ay: number; bind: { lengthPx: number } },
): (x: number, y: number) => number {
    const side = (x: number, y: number) => (x - from0.x) * -Math.sin(angle) + (y - from0.y) * Math.cos(angle);
    const ahead = (x: number, y: number) => (x - from0.x) * Math.cos(angle) + (y - from0.y) * Math.sin(angle);
    const stakeSide = side(ax, ay);
    return (x, y) => {
        if (Math.hypot(x - ax, y - ay) < bind.lengthPx * (JAILOR_CHARGE.tripStretch + 0.03)) return 0;
        const heroSide = side(x, y);
        if (Math.sign(heroSide) === Math.sign(stakeSide) || Math.abs(stakeSide) < 1e-6) return 0;
        const share = stakeSide / (stakeSide - heroSide);
        const meets = { x: ax + (x - ax) * share, y: ay + (y - ay) * share };
        const px = ahead(meets.x, meets.y);
        const isClear = Math.hypot(meets.x - ax, meets.y - ay) > JAILOR_CHARGE.tripAnchorGapPx + 2;
        return isClear && px > 0 && px < length ? 600 : 0;
    };
}

/** The same order as a player's clicks in real time: the ability, then where to walk. */
function sendInputs(engine: GameEngine, hero: Unit, order: BattleOrder): void {
    const last = order.movePath?.[order.movePath.length - 1];
    const at = order.moveTargetPixel ?? (last ? { x: (last.col + 0.5) * CELL_SIZE, y: (last.row + 0.5) * CELL_SIZE } : null);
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

/** Is there a spot the hero can walk to in time that pulls their chain tight across his lane, and is out of it? */
function couldTrip(engine: GameEngine, hero: Unit, run: NonNullable<ReturnType<typeof runOf>>, floor: WorldRect): boolean {
    const chain = liveChainOn(engine, hero)!;
    const bonus = tripBonus(run, chain);
    const speedAt = speedInYard(engine);
    for (let i = 0; i < 72; i++) {
        const angle = (i / 72) * Math.PI * 2;
        const r = chain.bind.lengthPx * 0.95;
        const to = { x: chain.ax + Math.cos(angle) * r, y: chain.ay + Math.sin(angle) * r };
        const seconds = Math.hypot(to.x - hero.x, to.y - hero.y) / speedAt(hero, hero.x, hero.y, engine.gameTime);
        if (bonus(to.x, to.y) <= 0 || seconds > run.from - engine.gameTime || !isWalkable(engine, hero, floor, hero, to)) continue;
        const inLane = Array.from({ length: 20 }, (_, k) => run.from + (run.until - run.from) * (k / 19)).some((at) => run.touches(hero, to.x, to.y, at));
        if (!inLane) return true;
    }
    return false;
}

// --- What happened --------------------------------------------------------------------------

/** A hero when a big attack is marked: could they walk out at once, only if they were not busy, or not at all. */
type WayOut = 'free' | 'tooBusy' | 'none';

/** One big attack over the whole fight. */
export interface AttackLine {
    casts: number;
    /** Heroes marked: standing where it was going to land when it was marked (for the run: in its lane). */
    marked: number;
    /** Of those, no way out on foot (round corners, slow floor counted), had they set off at once. */
    noWayOut: number;
    /** Of those, no way out counting the rest of the cast or wait they were in. */
    noWayOutBusy: number;
    /** For every hero marked who could leave: world seconds they could have waited before they had to set off. */
    slack: number[];
    /** Heroes it hurt. */
    hits: number;
    /** Of those, had no way out on foot when it was marked, had they set off at once. */
    unavoidableHits: number;
    /** Of the others, had none any more once the cast or wait they were in was over. */
    busyHits: number;
}

export interface FightReport {
    ended: boolean;
    seconds: number;
    rounds: number;
    phaseSeconds: number[];
    fingerprint: string;
    /** World second a hero would have died at, by player, going by the health they started with. */
    diedAt: Record<string, number>;
    heroHealth: Record<string, number>;
    /** Damage per hero by source (ability id, 'volley' for the rows of a full tally). */
    damage: Record<string, Record<string, number>>;
    dealt: Record<string, Record<string, number>>;
    bigAttacks: Record<string, AttackLine>;
    trips: number;
    /** Runs (Run Down) a hero on a stake's chain could still have tripped when he lowered his head. */
    tripsPossible: number;
    /** Runs that began while a hero was on a stake's chain. */
    runsAtChained: number;
    chains: number;
    stakesBroken: number;
    chainsRunOut: number;
    talliesFilled: number;
    marksOnTally: number;
    rats: { sent: number; reached: number; killed: number; bites: number };
    keySwings: number;
    /** Announced by the walls: single arrows and rows, and lobs. */
    shots: { arrows: number; lobs: number };
    /** Longest world seconds he neither cast, walked, nor was down or between phases. */
    longestIdle: number;
    /** Longest world seconds without any cast of his (down and phase changes not counted). */
    longestWithoutCast: number;
    /** Longest world seconds a hero could give no order for another reason than their own cast or wait. */
    longestHeld: number;
    /** Longest world seconds a hero could give no order for any reason, their own cast or wait included. */
    longestBusy: number;
    /** Longest world seconds a hero went without hurting anything. */
    longestWithoutHit: number;
    /** Things that must never happen: out of the yard, in a wall. */
    problems: string[];
    /** Every time a hero had no way out of a big attack on foot, in words. */
    noWayOut: string[];
    turns: number;
}

const UNIT_KINDS = [JAILOR_CHARACTER_ID, CELL_RAT_CHARACTER_ID, GAOL_STAKE_CHARACTER_ID];

export function runJailorFight(options: JailorFightOptions): FightReport {
    const { kits, style, seed, damage = 1, maxSeconds = 600, restoreAt } = options;
    let engine = startJailorMission(kits, seed, options.realTime);
    const report: FightReport = {
        ended: false, seconds: 0, rounds: 0, phaseSeconds: [0, 0, 0], fingerprint: '', diedAt: {}, heroHealth: {}, damage: {}, dealt: {},
        bigAttacks: {}, trips: 0, tripsPossible: 0, runsAtChained: 0, chains: 0, stakesBroken: 0, chainsRunOut: 0, talliesFilled: 0, marksOnTally: 0,
        rats: { sent: 0, reached: 0, killed: 0, bites: 0 }, keySwings: 0, shots: { arrows: 0, lobs: 0 },
        longestIdle: 0, longestWithoutCast: 0, longestHeld: 0, longestBusy: 0, longestWithoutHit: 0, problems: [], noWayOut: [], turns: 0,
    };
    for (const hero of heroesOf(engine)) {
        report.heroHealth[hero.ownerId] = hero.maxHp;
        report.damage[hero.ownerId] = {};
        report.dealt[hero.ownerId] = {};
        hero.maxHp += SPARE_HEALTH;
        hero.hp += SPARE_HEALTH;
        if (damage !== 1) {
            const own = hero.combatSettings?.damageModifier ?? { flatAmt: 0, multiplier: 1 };
            hero.combatSettings = { ...hero.combatSettings, damageModifier: { ...own, multiplier: own.multiplier * damage } };
        }
    }

    const lineOf = (abilityId: string): AttackLine =>
        (report.bigAttacks[abilityId] ??= { casts: 0, marked: 0, noWayOut: 0, noWayOutBusy: 0, slack: [], hits: 0, unavoidableHits: 0, busyHits: 0 });
    const seenCasts = new Set<string>();
    /** Heroes marked by the strike under way, by its key. */
    const marks = new Map<string, { abilityId: string; endsAt: number; heroes: Map<string, WayOut> }>();
    const volleyBolts = new Set<string>();
    const volleyShots: { x: number; y: number; firesAt: number }[] = [];
    const chainsBySeen = new Map<string, { stakeId: string; expiresAt: number | null }>();
    const ratsSeen = new Set<string>();
    const ratsThatReached = new Set<string>();
    const lastHitAt = new Map<string, number>();
    const heldFor = new Map<string, number>();
    const busyFor = new Map<string, number>();
    let idle = 0;
    let withoutCast = 0;
    let bossAt: Point | null = null;
    let lastTally = 0;
    let wasPayback = false;
    let lastBoltHit = '';

    const listen = (on: GameEngine): void => {
        on.eventBus.on('projectile_hit', ({ projectileId }) => { lastBoltHit = projectileId; });
        on.eventBus.on('unit_died', ({ unitId, killerUnitId }) => {
            const died = on.getUnit(unitId);
            const killer = killerUnitId ? on.getUnit(killerUnitId) : undefined;
            if (died?.characterId === CELL_RAT_CHARACTER_ID && killer?.isPlayerControlled()) report.rats.killed++;
            if (died?.characterId === GAOL_STAKE_CHARACTER_ID && killer?.isPlayerControlled()) report.stakesBroken++;
        });
        on.eventBus.on('damage_taken', (event) => {
            const unit = on.getUnit(event.unitId);
            if (!unit) return;
            const amount = event.hpDamage ?? event.amount;
            const abilityId = event.source?.abilityId ?? event.source?.buffType ?? event.source?.kind ?? '?';
            if (unit.isPlayerControlled()) {
                options.log?.(`${on.gameTime.toFixed(2)}s ${unit.ownerId} HIT by ${abilityId} for ${amount} at ${place(on, unit)}`);
                if (amount <= 0) return;
                const taken = report.damage[unit.ownerId]!;
                const isVolley = abilityId === YARD_ARROW_ID && isVolleyBolt(on, unit, lastBoltHit, volleyBolts);
                const name = isVolley ? 'volley' : abilityId;
                taken[name] = (taken[name] ?? 0) + amount;
                if (abilityId === CELL_RAT_BITE_ID) report.rats.bites++;
                const sum = Object.values(taken).reduce((a, b) => a + b, 0);
                if (sum >= report.heroHealth[unit.ownerId]! && report.diedAt[unit.ownerId] === undefined) report.diedAt[unit.ownerId] = on.gameTime;
                if (JAILOR_BIG_ATTACK_IDS.includes(abilityId)) {
                    const line = lineOf(abilityId);
                    line.hits++;
                    const mark = [...marks.values()].reverse().find((m) => m.abilityId === abilityId && m.heroes.has(unit.id));
                    const way = mark?.heroes.get(unit.id);
                    if (way === 'none') line.unavoidableHits++;
                    if (way === 'tooBusy') line.busyHits++;
                }
                return;
            }
            const source = event.sourceUnitId ? on.getUnit(event.sourceUnitId) : undefined;
            if (unit.characterId === JAILOR_CHARACTER_ID && abilityId === JAILOR_CHARGE_ID) report.trips++;
            if (!source?.isPlayerControlled()) return;
            lastHitAt.set(source.id, on.gameTime);
            if (unit.characterId !== JAILOR_CHARACTER_ID) return;
            const dealt = report.dealt[source.ownerId]!;
            dealt[abilityId] = (dealt[abilityId] ?? 0) + amount;
        });
    };
    listen(engine);

    const kitOf = (hero: Unit): HeroKit => kits[Number(hero.ownerId.slice(1)) - 1]!;
    let restored = false;
    while (engine.gameTime < maxSeconds) {
        if (restoreAt !== undefined && !restored && engine.gameTime >= restoreAt) {
            restored = true;
            engine = restoreFight(engine);
            listen(engine);
        }
        const thinkers = options.realTime
            ? heroesOf(engine).filter((hero) => hero.canAct() && engine.gameTick % THINK_TICKS === 0)
            : (engine.waitingForOrders?.waiters ?? []).map(({ unitId }) => engine.getUnit(unitId)!);
        for (const hero of thinkers) {
            const order = new HeroBot(engine, style, kitOf(hero).attacks).order(hero, viewFor(engine, hero, options));
            options.log?.(`${engine.gameTime.toFixed(2)}s ${hero.ownerId} at ${place(engine, hero)}: ${order.abilityId} to ${order.moveTargetPixel ? place(engine, order.moveTargetPixel) : '-'}`);
            if (options.realTime) sendInputs(engine, hero, order);
            else engine.state.orderMgr.applyOrder(order);
            report.turns++;
        }
        if (!options.realTime && engine.waitingForOrders) engine.tryResumeParallel();
        const before = engine.gameTick;
        engine.stepSimulationFixedTicks(1);
        if (engine.gameTick === before) continue;
        options.eachTick?.(engine);
        const boss = jailorOf(engine);
        if (!boss) {
            report.ended = true;
            break;
        }
        watch(engine, boss);
    }
    report.seconds = engine.gameTime;
    report.rounds = engine.gameTime / ROUND_DURATION;
    report.fingerprint = engine.getRuntimeFingerprintHex();
    engine.destroy();
    return report;

    function watch(on: GameEngine, boss: Unit): void {
        const now = on.gameTime;
        const phase = peekPhaseState(boss);
        report.phaseSeconds[phase?.index ?? 0]! += FIXED_DT;
        const area = getClosingArea(on)!;
        watchPlaces(on, area.rect);
        watchStrikes(on, boss, area.closingTo ?? area.rect, area.rect);

        // The boss's own pace.
        const casting = boss.activeAbilities.length > 0;
        const moved = bossAt ? Math.hypot(boss.x - bossAt.x, boss.y - bossAt.y) : 1;
        bossAt = { x: boss.x, y: boss.y };
        const excused = !!phase?.transition || boss.hasBuff('exposed');
        idle = casting || moved > 0.05 || excused ? 0 : idle + FIXED_DT;
        withoutCast = casting || excused ? 0 : withoutCast + FIXED_DT;
        report.longestIdle = Math.max(report.longestIdle, idle);
        report.longestWithoutCast = Math.max(report.longestWithoutCast, withoutCast);

        // The walls.
        const fire = fireState(on);
        const tally = getBattleVariable(on, JAILOR_TALLY_VARIABLE);
        if (tally > lastTally) report.marksOnTally += tally - lastTally;
        lastTally = tally;
        if (fire) {
            for (const shot of fire.shots) {
                if (Math.abs(shot.announcedAt - now) < FIXED_DT * 0.5) report.shots[shot.kind === 'arrow' ? 'arrows' : 'lobs']++;
            }
            if (fire.payback && !wasPayback) report.talliesFilled++;
            if (fire.payback || wasPayback) {
                const fresh = fire.shots.filter((s) => s.kind === 'arrow' && Math.abs(s.announcedAt - now) < FIXED_DT * 0.5);
                if (fresh.length > 1) volleyShots.push(...fresh.map(({ x, y, firesAt }) => ({ x, y, firesAt })));
            }
            wasPayback = fire.payback !== null;
        }
        for (const bolt of on.projectiles) {
            if (bolt.sourceAbilityId !== YARD_ARROW_ID || volleyBolts.has(bolt.id)) continue;
            if (volleyShots.some((s) => Math.abs(s.firesAt - now) < 0.06 && Math.hypot(s.x - bolt.x, s.y - bolt.y) < 20)) volleyBolts.add(bolt.id);
        }

        // Rats, chains, heroes.
        for (const rat of on.units) {
            if (rat.characterId !== CELL_RAT_CHARACTER_ID || !rat.isAlive()) continue;
            if (!ratsSeen.has(rat.id)) {
                ratsSeen.add(rat.id);
                report.rats.sent++;
            }
            if (ratsThatReached.has(rat.id)) continue;
            if (heroesOf(on).some((h) => Math.hypot(h.x - rat.x, h.y - rat.y) <= CELL_RAT_BITE.reachPx + h.radius)) {
                ratsThatReached.add(rat.id);
                report.rats.reached++;
            }
        }
        for (const hero of heroesOf(on)) {
            const chain = liveChainOn(on, hero);
            const known = chainsBySeen.get(hero.id);
            if (known && chain?.bind.anchorUnitId !== known.stakeId) {
                if (known.expiresAt !== null && now >= known.expiresAt - FIXED_DT) report.chainsRunOut++;
                chainsBySeen.delete(hero.id);
            }
            if (chain && !chainsBySeen.has(hero.id) && chain.bind.abilityId === JAILOR_SHACKLE_ID) {
                chainsBySeen.set(hero.id, { stakeId: chain.bind.anchorUnitId, expiresAt: chain.bind.expiresAt });
                report.chains++;
            }
            const isHeld = !hero.isFreeToAct() || getActorTempo(hero, on) < 0.05;
            const busy = hero.isAlive() && (isHeld || !hero.canAct()) ? (busyFor.get(hero.id) ?? 0) + FIXED_DT : 0;
            busyFor.set(hero.id, busy);
            report.longestBusy = Math.max(report.longestBusy, busy);
            const held = hero.isAlive() && isHeld ? (heldFor.get(hero.id) ?? 0) + FIXED_DT : 0;
            heldFor.set(hero.id, held);
            report.longestHeld = Math.max(report.longestHeld, held);
            report.longestWithoutHit = Math.max(report.longestWithoutHit, now - (lastHitAt.get(hero.id) ?? 0));
        }
    }

    function watchPlaces(on: GameEngine, rect: WorldRect): void {
        for (const unit of on.units) {
            if (!unit.active || !unit.isAlive() || (!unit.isPlayerControlled() && !UNIT_KINDS.includes(unit.characterId))) continue;
            const inside = unit.x >= rect.x - EDGE_SLACK_PX && unit.x <= rect.x + rect.w + EDGE_SLACK_PX
                && unit.y >= rect.y - EDGE_SLACK_PX && unit.y <= rect.y + rect.h + EDGE_SLACK_PX;
            const isOpen = on.terrainManager!.isPassable(unit.x, unit.y);
            if (inside && isOpen) continue;
            if (report.problems.length < 40) {
                report.problems.push(`${on.gameTime.toFixed(2)}s ${unit.characterId} ${unit.ownerId} ${inside ? 'in a wall' : 'outside the yard'} at ${unit.x.toFixed(0)},${unit.y.toFixed(0)}`);
            }
        }
    }

    function watchTrip(on: GameEngine, run: NonNullable<ReturnType<typeof runOf>>, floor: WorldRect): void {
        const chained = heroesOf(on).filter((h) => liveChainOn(on, h)?.bind.abilityId === JAILOR_SHACKLE_ID);
        if (chained.length === 0) return;
        report.runsAtChained++;
        if (chained.some((hero) => couldTrip(on, hero, run, floor))) report.tripsPossible++;
    }

    /** Notes each big attack once, the moment it is marked, and who could still walk out of it. */
    function watchStrikes(on: GameEngine, boss: Unit, floor: WorldRect, rect: WorldRect): void {
        for (const active of boss.activeAbilities) {
            const key = `${active.abilityId}@${active.castTick}`;
            if (seenCasts.has(key)) continue;
            seenCasts.add(key);
            if (JAILOR_BIG_ATTACK_IDS.includes(active.abilityId)) lineOf(active.abilityId).casts++;
            if (active.abilityId === JAILOR_KEYS_ID) report.keySwings++;
        }
        const run = runOf(on, boss, rect);
        const speedAt = speedInYard(on);
        for (const strike of [...strikesOf(on, boss).filter((s) => s.big), ...(run ? [run] : [])]) {
            if (marks.has(strike.key)) continue;
            const heroes = new Map<string, WayOut>();
            marks.set(strike.key, { abilityId: strike.abilityId, endsAt: strike.until, heroes });
            const line = lineOf(strike.abilityId);
            options.log?.(`${on.gameTime.toFixed(2)}s MARK ${strike.abilityId} until ${strike.from.toFixed(2)}, he is at ${place(on, boss)}`);
            if (run && strike === run) watchTrip(on, run, floor);
            for (const hero of heroesOf(on)) {
                if (!hero.isAlive()) continue;
                const way: WayOut = !canWalkClear(on, hero, floor, strike, 0, speedAt)
                    ? 'none'
                    : canWalkClear(on, hero, floor, strike, busySeconds(on, hero), speedAt) ? 'free' : 'tooBusy';
                heroes.set(hero.id, way);
                if (way === 'free' && isClearStandingStill(hero, strike)) continue;
                line.marked++;
                const out = strike.from === strike.until ? findWayOut(on, hero, floor, strike, 0, speedAt) : null;
                if (out) line.slack.push(strike.from - out.arrivesAt);
                if (way !== 'free') line.noWayOutBusy++;
                if (way !== 'none') continue;
                line.noWayOut++;
                report.noWayOut.push(describeTrap(on, hero, strike));
            }
        }
        for (const mark of marks.values()) {
            if (mark.endsAt < on.gameTime - 2) mark.heroes.clear();
        }
    }
}

/** Px from the middle of the yard. */
function place(engine: GameEngine, { x, y }: Point): string {
    const { centre } = getClosingArea(engine)!;
    return `${(x - centre.x).toFixed(0)},${(y - centre.y).toFixed(0)}`;
}

function describeTrap(engine: GameEngine, hero: Unit, threat: Threat): string {
    const { centre, rect } = getClosingArea(engine)!;
    const chain = liveChainOn(engine, hero);
    const name = getAbility(threat.abilityId)?.name ?? threat.abilityId;
    const from = `${(hero.x - centre.x).toFixed(0)},${(hero.y - centre.y).toFixed(0)} from the middle of ${rect.w.toFixed(0)} px`;
    const held = chain ? `, chain ${Math.hypot(hero.x - chain.ax, hero.y - chain.ay).toFixed(0)} of ${chain.bind.lengthPx.toFixed(0)}` : '';
    const slow = getActorTempo(hero, engine) < 1 ? ', on slow floor' : '';
    return `${engine.gameTime.toFixed(1)}s ${name} in ${(threat.from - engine.gameTime).toFixed(2)}s at ${from}${held}${slow}`;
}

function isVolleyBolt(on: GameEngine, hero: Unit, lastHit: string, volleyBolts: ReadonlySet<string>): boolean {
    if (volleyBolts.has(lastHit)) return true;
    return on.projectiles.some((p) => volleyBolts.has(p.id) && Math.hypot(p.x - hero.x, p.y - hero.y) < 40);
}

function isClearStandingStill(hero: Unit, threat: Threat): boolean {
    for (let at = threat.from; at <= threat.until + 1e-6; at += 0.05) {
        if (threat.touches(hero, hero.x, hero.y, at)) return false;
    }
    return true;
}

/** World seconds until the hero may give an order again: the rest of a cast or a wait. */
export function busySeconds(engine: GameEngine, hero: Unit): number {
    const active = hero.activeAbilities[0];
    const tempo = Math.max(0.05, getActorTempo(hero, engine));
    if (active) {
        const ability = getAbility(active.abilityId);
        if (!ability) return 0;
        const ends = normalizeAbilityTimingsToIntervals(resolveAbilityTimingEntries(ability, hero, engine)).map((i) => i.end);
        return Math.max(0, Math.max(...ends) - getCastElapsedAt(active, localNow(hero, engine.gameTime))) / tempo;
    }
    return hero.canAct() ? 0 : Math.max(0, (hero.waitMaxEndTime ?? 0) - engine.gameTime);
}
