/**
 * Plays a mission of the prison wing from the entry to the end with bots (`testing/harness/heroBots.ts`) and writes
 * down what happened: for the tests of the missions, and for measuring one after its numbers change.
 *
 * Test only. Heroes cannot die in here: they are given spare health, and the report says when they would have died.
 *
 * **Play one:** `playMission({ mission, route, kits, style, seed })` returns a `MissionReport`; `describeReport` puts it
 * into a few lines. Kits are in `jailorFightHarness.ts` (`ROCKS_KIT`, `SWORD_KIT`), one per hero. `startMission` alone
 * gives the battle at tick 0, set up as the live game does it, for tests that move the units themselves.
 *
 * **A route** is the mission as a list of steps: go to a cell, and stay there until something holds.
 *
 *     const ROUTE = [
 *         goTo('drain', { col: 15, row: 23 }),                              // done once every hero has been there
 *         defeat('lane', WARDEN_CHARACTER_ID, { col: 17, row: 6 }),         // go there, then go for him until he is dead
 *         standAt('winch', { col: 12, row: 3 }, variableIs(WINCH_TURNED)),  // hold that cell
 *         leaveBy({ col: 20, row: 3 }),                                     // until the mission is over
 *     ];
 *
 * The first word names the part of the mission in the report. Bots find the way themselves, keep to the floor that is
 * open, and see to everything else on their own: chains, the bell, whoever is in the way. On a `goTo` those who are there
 * first turn back for the others.
 *
 * **Styles:**
 * - `careful` fights what comes near, leaves every big attack and every arrow it can, walks round floor plates, rings
 *   and sleepers, and sets off for a lit cell the moment the bell rings.
 * - `greedy` fights on: it looks at big attacks and the bell only when it is nearly too late, and not at arrows, plates
 *   or rings.
 * - `runner` is as careful, but only fights when it is chained, held up, standing where it wanted to go, or when the
 *   step is a `defeat`.
 *
 * To see what plates do when somebody uses them on purpose, send a hero onto one: `standAt('plate', itsCell, until)`.
 * They get out of the line of its arrows if they can, and back on as soon as those have gone by.
 */

import { getAbility } from '../../../../abilities/AbilityRegistry';
import { getEffectiveCastBehaviours, normalizeAbilityTimingsToIntervals, resolveAbilityTimingEntries } from '../../../../abilities/abilityTimings';
import { ShapeStrikeBehaviour } from '../../../../abilities/CastBehaviours/ShapeStrikeBehaviour';
import { resolveBehaviourTimingRef } from '../../../../abilities/castBehaviourTypes';
import { findMeleeAimPixelInTargets } from '../../../../abilities/targeting';
import { rayThroughRect, strikeShapesTouch, type Point, type StrikeShape, type WorldRect } from '../../../../abilities/strikeShapes';
import type { ChargeNote } from '../../../../abilities/templates/ChargeAttack';
import { HUSK_GRASP_ABILITY_ID, HUSK_GRASP_GRAB_DAMAGE } from '../../../../card_defs/11_enemy_husk/1101_HuskGrasp/1101Ability';
import {
    HEAD_WARDEN_BIG_DAMAGE,
    HEAD_WARDEN_CHARACTER_ID,
    HEAD_WARDEN_SLAM_ID,
    HEAD_WARDEN_STRIP_ID,
    WARDEN_BIG_DAMAGE,
    WARDEN_CHARACTER_ID,
    WARDEN_FLICK,
    WARDEN_FLICK_ID,
    WARDEN_SLAM_ID,
    WARDEN_STRIP_ID,
} from '../../../../card_defs/12_enemy_warden/wardenConstants';
import { WARDEN_BIG_STRIKE } from '../../../../card_defs/12_enemy_warden/wardenStrikes';
import { CELL_RAT_BITE, CELL_RAT_BITE_ID, CELL_RAT_CHARACTER_ID, GAOL_STAKE_CHARACTER_ID } from '../../../../card_defs/19_enemy_jailor/jailorConstants';
import { heroesOf, type HeroKit } from '../../../../card_defs/19_enemy_jailor/jailorFightHarness';
import { parseBattleRules } from '../../../../game/battleRules';
import { getBattleVariable } from '../../../../game/battleVariables';
import { liveChainOn } from '../../../../game/chains/chainGeometry';
import { DarknessLevel } from '../../../../game/darknessLevels';
import type { DirectorDef } from '../../../../game/directors/directorTypes';
import { FLOOR_TRIGGERS_DIRECTOR, type FloorTrigger } from '../../../../game/directors/floorTriggers/floorTriggersDirector';
import { GATE_DIRECTOR, touchesCellArea, type CellArea } from '../../../../game/directors/gate/gateDirector';
import { PACKS_DIRECTOR } from '../../../../game/directors/packs/packsDirector';
import { walkSecondsFrom } from '../../../../game/directors/shelterStrike/shelterChoice';
import { isStruckAt, safeShelters, SHELTER_STRIKE_DIRECTOR, type ShelterStrikeState } from '../../../../game/directors/shelterStrike/shelterStrikeDirector';
import { WALL_TRAPS_DIRECTOR, type WallTrapShot } from '../../../../game/directors/wallTraps/wallTrapsDirector';
import { GameEngine } from '../../../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../../../game/GameObject';
import { buildMissionEngineFromSnapshot } from '../../../../game/missionEngineFromSnapshot';
import type { Projectile } from '../../../../game/projectiles/Projectile';
import type { RealtimeInput } from '../../../../game/realtime/realtimeTypes';
import { getCastElapsedAt, localNow } from '../../../../game/time/actorClock';
import type { BattleOrder } from '../../../../game/types';
import type { Unit } from '../../../../game/units/Unit';
import type { ScriptedBossAITreeContext } from '../../../../game/units/unitAI/scriptedBoss/context';
import { isSleepingSentry } from '../../../../game/units/unitAI/sentryPatrol';
import { getUnitDefEntry, type UnitDefId } from '../../../../game/units/unit_defs/unitDef';
import { hasLineOfWalk } from '../../../../pathfinding/lineOfWalk';
import { BinaryHeap } from '../../../../pathfinding/search/BinaryHeap';
import { DIR_X_SIDE0, DIR_Y_SIDE0 } from '../../../../pathfinding/search/neighbours';
import { CELL_SIZE } from '../../../../terrain/TerrainGrid';
import { TerrainManager } from '../../../../terrain/TerrainManager';
import {
    canWalkClear,
    DODGE_ID,
    findWayOut,
    heroWalkSpeed,
    HeroBot,
    hurtsStandingStill,
    type HeroBotAttack,
    type HeroBotStyle,
    type HeroBotView,
    type SpeedAt,
    type Threat,
} from '../../../../testing/harness/heroBots';
import { registerWorldOfDarknessSegments } from '../../registerSegments';
import type { CastleMission } from './castleMission';
import { cellCentre } from './castleSpawnPresets';
// Last: loaded before the others, this one would load itself in a circle.
import {
    DISEASE_CLOUD_ABILITY_ID,
    DISEASE_CLOUD_DAMAGE,
    DISEASE_CLOUD_WINDUP_SEC,
    resolveDiseaseCloudImpactCells,
    resolveDiseaseCloudLandings,
} from '../../../../card_defs/11_enemy_husk/1103_DiseaseCloud/1103Ability';

const FIXED_DT = 1 / 60;
/** Steps in a row without a tick (it is waiting for orders) after which nobody is going to answer any more. */
const MAX_STALLED_STEPS = 100;
const SPARE_HEALTH = 100_000;
/** In real time a bot thinks this often: about how fast a player changes their mind. */
const THINK_TICKS = 15;
/** ... and what it clicks has all arrived after this many ticks. */
const CLICK_TICKS = 2;

/** A careful hero keeps this far from a Warden between attacks: outside his flick. */
const KEEP_OUT_PX = WARDEN_FLICK.radius + 28;
/** ... and this far from somebody asleep. */
const LET_SLEEP_PX = 70;
/** An enemy farther off than this, or behind a corner, is walked up to along a path instead of fought. */
const FIGHT_RANGE_PX = 420;
/** Husks this near go before a Warden. */
const HUSK_NEAR_PX = 170;
/** Rats are quicker than a fight with them is worth: they are only turned on when they are here. */
const RAT_NEAR_PX = 130;
/** This near the place they go to, heroes are there. */
const REACHED_PX = 50;
/** ... and this near is enough to have been there: somebody else may be standing on it. */
const BEEN_THERE_PX = 80;
/** This near the place they have to hold, heroes stay there whoever comes. */
const HOLDING_PX = 3 * CELL_SIZE;
/** A runner who has got no nearer for this long is held up, and fights. */
const HELD_UP_SEC = 2.5;
const HEADWAY_PX = 20;
/**
 * The bots leave this much room to an arrow, and keep off its line until it is this long gone by: nobody walks past one
 * by a hair. The time has to be more than what `HeroBot` allows for being late.
 */
const ARROW_ROOM = { px: 8, sec: 0.15 };
/** Px of detour it is worth to a careful hero to walk round a plate, a ring or a sleeper. */
const DETOUR_PX = 400;
/** A plate that is ready again this soon is walked round as if it were. */
const READY_SOON_SEC = 1.5;
/** A greedy hero sets off for the light when they would get there with only this much time to spare. */
const GREEDY_SPARE_SEC = 1.2;
/** From this long before it strikes, somebody who cannot get to the light tries to dodge the dark. */
const DODGE_THE_DARK_SEC = 1;
/** Being late for the light, in the coin of `HeroBot`: as bad as being hit by it. */
const LATE_PX = 50_000;
/** Nobody walks onto floor that is about to be struck. */
const MARKED_FLOOR_PX = 5_000;
/** Stands in for "no way there" where distances are compared. */
const NO_WAY_PX = 100_000;

const HUSK_CHARACTER_ID = 'husk';
/** Half the width of a husk's lunge, in radii of the husk, and how far it goes. */
const GRASP_WIDTH_RADII = 0.9;
const GRASP_LENGTH_PX = 90;
/** Px a second a husk's glob flies. */
const GLOB_SPEED = 180;
/** What the marked attacks do. Any other one (a shackle) is not worth leaving. */
const STRIKES: Readonly<Record<string, { damage: number; big: boolean; bodyShare: number }>> = {
    [WARDEN_SLAM_ID]: { damage: WARDEN_BIG_DAMAGE, big: true, bodyShare: WARDEN_BIG_STRIKE.bodyShare },
    [WARDEN_STRIP_ID]: { damage: WARDEN_BIG_DAMAGE, big: true, bodyShare: WARDEN_BIG_STRIKE.bodyShare },
    [HEAD_WARDEN_SLAM_ID]: { damage: HEAD_WARDEN_BIG_DAMAGE, big: true, bodyShare: WARDEN_BIG_STRIKE.bodyShare },
    [HEAD_WARDEN_STRIP_ID]: { damage: HEAD_WARDEN_BIG_DAMAGE, big: true, bodyShare: WARDEN_BIG_STRIKE.bodyShare },
    [WARDEN_FLICK_ID]: { damage: WARDEN_FLICK.damage, big: false, bodyShare: 1 },
};
const HARMLESS = { damage: 0, big: false, bodyShare: 1 };

/** Nothing going on nearer to a hero than this is a quiet moment. Only stretches this long are listed. */
const COMPANY_PX = 300;
const QUIET_LISTED_SEC = 4;
/** A list of mishaps is cut here. */
const MOST_LISTED = 20;

// --- Setting it up ----------------------------------------------------------------------

/** The mission at tick 0, set up in the same order as the live game does it (`game/sessionLoad.ts`, `loadSession`). */
export function startMission(mission: CastleMission, kits: readonly HeroKit[], seed: number, realTime = false): GameEngine {
    registerWorldOfDarknessSegments();
    resetGameObjectIdCounter(1);
    const ids = kits.map((_, i) => `p${i + 1}`);
    const equippedItemsByPlayer = Object.fromEntries(ids.map((id, i) => [id, [...kits[i]!.items]]));
    const playerResearchTreesByPlayer = Object.fromEntries(ids.map((id, i) => [id, kits[i]!.research]));
    const composed = mission.composeMap();
    const terrainManager = new TerrainManager(mission.createTerrain());
    const engine = new GameEngine();
    engine.recordTickStateHistory = false;
    engine.prepareForNewGame({ localPlayerId: 'p1', randomSeed: seed, terrainManager, aiControllerId: mission.aiController });
    engine.latchBattleRules(parseBattleRules({ realTime }));
    engine.setMissionLightConfig(mission.lightLevelEnabled, mission.globalLightLevel);
    engine.setLevelEvents(mission.levelEvents);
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
    engine.registerBattleObjectives(mission.battleObjectives);
    return engine;
}

/** Save the battle, throw it away, and build it again from the save. */
export function restoreMission(mission: CastleMission, engine: GameEngine): GameEngine {
    const saved = JSON.parse(JSON.stringify(engine.takeItsCommitPlaneSnapshot()));
    engine.destroy();
    const restored = buildMissionEngineFromSnapshot(mission, saved, 'p1').engine;
    restored.recordTickStateHistory = false;
    restored.registerBattleObjectives(mission.battleObjectives);
    return restored;
}

// --- The route --------------------------------------------------------------------------

type Cell = { col: number; row: number };
export type Condition = (engine: GameEngine) => boolean;

export interface RouteStep {
    /** The part of the mission it belongs to, for the report. */
    part: string;
    /** Mission-global, or worked out as the battle goes on. */
    to: Cell | ((engine: GameEngine) => Cell);
    /** The step is over when this holds. Default: when every hero has been there. */
    until?: Condition;
    /** Go for the nearest one of this character as soon as he is awake, wherever he goes. */
    hunt?: string;
}

/** Everybody goes there. */
export const goTo = (part: string, to: RouteStep['to']): RouteStep => ({ part, to });
/** ... and holds the place until `until`. */
export const standAt = (part: string, to: RouteStep['to'], until: Condition): RouteStep => ({ part, to, until });
/** ... and fights until there are only `left` of that character. `to` is where he stands guard, or a place on the way. */
export const defeat = (part: string, characterId: string, to: RouteStep['to'], left = 0): RouteStep => ({
    part,
    to,
    hunt: characterId,
    until: (engine) => livingOf(engine, characterId).length <= left,
});
/** ... and waits there for the mission to end. */
export const leaveBy = (to: RouteStep['to'], part = 'way out'): RouteStep => ({ part, to, until: () => false });

export const variableIs = (variable: string, atLeast = 1): Condition => (engine) => getBattleVariable(engine, variable) >= atLeast;

// --- Who and what is there --------------------------------------------------------------

export const livingOf = (engine: GameEngine, characterId: string): Unit[] =>
    engine.units.filter((u) => u.characterId === characterId && u.isAlive());

const isWarden = (unit: Unit): boolean => unit.characterId === WARDEN_CHARACTER_ID || unit.characterId === HEAD_WARDEN_CHARACTER_ID;

/** The living Wardens, the Head Warden among them. */
export const wardensOf = (engine: GameEngine): Unit[] => engine.units.filter((u) => isWarden(u) && u.isAlive());

export const ratsOf = (engine: GameEngine): Unit[] => engine.units.filter((u) => u.characterId === CELL_RAT_CHARACTER_ID && u.isAlive());

/** Has this Warden noticed anybody? One who stands no guard always has. */
export function isAwake(warden: Unit): boolean {
    const script = getUnitDefEntry(warden.characterId as UnitDefId)?.attackScript;
    return !script?.guard || (warden.aiContext as ScriptedBossAITreeContext).scriptAwake === true;
}

/** Everybody who is after the party right now: not who sleeps, stands guard, is held behind bars or is part of the map. */
export function huntersOf(engine: GameEngine): Unit[] {
    return engine.units.filter(
        (u) =>
            u.teamId === 'enemy' &&
            u.active &&
            u.isAlive() &&
            !u.isUntargetable() &&
            u.unitAITreeId !== 'boundFixture' &&
            !isSleepingSentry(u) &&
            !(isWarden(u) && !isAwake(u)),
    );
}

/** 1 open, 0 shut. */
export function gateOpenness(engine: GameEngine, id: string): number {
    return engine.directorManager.getState(id, GATE_DIRECTOR)!.openness;
}

function directorsOf<S>(engine: GameEngine, def: DirectorDef<any, S>): { id: string; state: S }[] {
    return engine.directorManager
        .list()
        .filter((d) => d.def === (def as unknown))
        .map(({ id, state }) => ({ id, state: state as S }));
}

const away = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const cellOf = ({ x, y }: Point): Cell => ({ col: Math.floor(x / CELL_SIZE), row: Math.floor(y / CELL_SIZE) });
const cellName = (at: Point): string => `${cellOf(at).col},${cellOf(at).row}`;
const areaRect = ({ col, row, cols, rows }: CellArea): WorldRect => ({
    x: col * CELL_SIZE,
    y: row * CELL_SIZE,
    w: cols * CELL_SIZE,
    h: rows * CELL_SIZE,
});

/** The whole map: walls and shut gates are the terrain's business. */
export function wholeMap(engine: GameEngine): WorldRect {
    const { width, height } = engine.terrainManager!.nav;
    return areaRect({ col: 0, row: 0, cols: width, rows: height });
}

/** How much of their speed a walker keeps on this floor. */
const paceAt = (engine: GameEngine, x: number, y: number): number =>
    engine.terrainManager!.getSpeedMultiplier(x, y) * engine.state.terrainLayers.getGroundMovementMultiplier(x, y);

/** Walking speed, slow floor and all. The freeze of a hit (a few hundredths of a second at no speed) does not count. */
export const walkSpeedOf = (engine: GameEngine): SpeedAt => (hero, x, y) => (heroWalkSpeed(engine, hero) || hero.speed) * (paceAt(engine, x, y) || 1);

// --- What is coming ---------------------------------------------------------------------

type Strike = Threat & { key: string };

/** Every strike a Warden has marked on the floor right now. */
function strikesOf(engine: GameEngine, warden: Unit): Strike[] {
    const out: Strike[] = [];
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
                const { damage, big, bodyShare } = STRIKES[active.abilityId] ?? HARMLESS;
                out.push({
                    key: `${warden.id}:${active.abilityId}@${active.castTick}`,
                    abilityId: active.abilityId,
                    damage,
                    big,
                    from: landsAt,
                    until: landsAt,
                    touches: (hero, x, y) => strikeShapesTouch(payload.shapes, { x, y, radius: hero.radius }, bodyShare),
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

/** The bite a rat is winding up for. */
function biteOf(engine: GameEngine, rat: Unit): Threat[] {
    const active = rat.activeAbilities.find((a) => a.abilityId === CELL_RAT_BITE_ID);
    const left = active ? CELL_RAT_BITE.windupSec - getCastElapsedAt(active, localNow(rat, engine.gameTime)) : 0;
    if (left <= 0) return [];
    const { x: rx, y: ry } = rat;
    const landsAt = engine.gameTime + left;
    return [{
        abilityId: CELL_RAT_BITE_ID,
        damage: CELL_RAT_BITE.damage,
        big: false,
        from: landsAt,
        until: landsAt,
        touches: (hero, x, y) => Math.hypot(x - rx, y - ry) <= rat.radius + CELL_RAT_BITE.reachPx + hero.radius,
    }];
}

/** The globs of the husks, from the wind-up until they come down: each hurts whoever stands on its cells then. */
function globsOf(engine: GameEngine): Threat[] {
    const { gameTime } = engine;
    const glob = (at: Point, landsAt: number): Threat => {
        const cells = resolveDiseaseCloudImpactCells(at);
        return {
            abilityId: DISEASE_CLOUD_ABILITY_ID,
            damage: DISEASE_CLOUD_DAMAGE,
            big: false,
            announced: true,
            from: landsAt,
            until: landsAt,
            touches: (_hero, x, y) => {
                const { col, row } = cellOf({ x, y });
                return cells.some((cell) => cell.col === col && cell.row === row);
            },
        };
    };
    const lobbed = engine.units.filter((u) => u.isAlive()).flatMap((husk) => {
        const active = husk.activeAbilities.find((a) => a.abilityId === DISEASE_CLOUD_ABILITY_ID);
        const left = active ? DISEASE_CLOUD_WINDUP_SEC - getCastElapsedAt(active, localNow(husk, gameTime)) : 0;
        const aim = left > 0 ? findMeleeAimPixelInTargets(active!.targets) : null;
        return aim ? resolveDiseaseCloudLandings(husk, aim).map((at) => glob(at, gameTime + left + away(husk, at) / GLOB_SPEED)) : [];
    });
    const flying = engine.projectiles.filter((p) => p.active && p.sourceAbilityId === DISEASE_CLOUD_ABILITY_ID).map((p) => {
        const speed = Math.hypot(p.velocityX, p.velocityY) || GLOB_SPEED;
        const left = Math.max(0, p.maxDistance - p.distanceTraveled) / speed;
        return glob({ x: p.x + p.velocityX * left, y: p.y + p.velocityY * left }, gameTime + left);
    });
    return [...lobbed, ...flying];
}

interface ArrowFlight {
    abilityId: string;
    damage: number;
    from: Point;
    angle: number;
    length: number;
    speed: number;
    radius: number;
    leavesAt: number;
}

const NO_ROOM = { px: 0, sec: 0 };

export function arrowThreat({ abilityId, damage, from: { x: ax, y: ay }, angle, length, speed, radius, leavesAt }: ArrowFlight, room = NO_ROOM): Threat {
    const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
    return {
        abilityId,
        damage,
        big: false,
        announced: true,
        from: leavesAt,
        until: leavesAt + length / speed + room.sec,
        touches: (hero, x, y, at) => {
            const front = Math.max(0, Math.min(length, (at - leavesAt) * speed));
            const back = Math.max(0, front - room.sec * speed);
            const px = Math.max(back, Math.min(front, (x - ax) * dx + (y - ay) * dy));
            return Math.hypot(x - ax - dx * px, y - ay - dy * px) <= hero.radius + radius + room.px;
        },
    };
}

const isWallArrow = (engine: GameEngine, { sourceAbilityId }: Projectile): boolean =>
    directorsOf(engine, WALL_TRAPS_DIRECTOR).some(({ state }) => state.config.arrow.abilityId === sourceAbilityId);

/** Every arrow of the walls (or of some volleys), announced or in the air, with `room` round each. */
function arrowsOf(
    engine: GameEngine,
    room = NO_ROOM,
    isVolley: (volleyId: string) => boolean = () => true,
    isBolt: (bolt: Projectile) => boolean = () => true,
): Threat[] {
    const flying = engine.projectiles.filter((bolt) => bolt.active && isBolt(bolt));
    return directorsOf(engine, WALL_TRAPS_DIRECTOR).flatMap(({ state: { config: { arrow }, shots } }) => [
        ...shots.filter((shot) => isVolley(shot.volleyId)).map((shot) =>
            arrowThreat({ ...arrow, from: shot, angle: shot.angle, length: shot.length, leavesAt: shot.firesAt }, room)),
        ...flying
            .filter((bolt) => bolt.sourceAbilityId === arrow.abilityId)
            .map((bolt) =>
                arrowThreat({
                    ...arrow,
                    from: { x: bolt.x, y: bolt.y },
                    angle: Math.atan2(bolt.velocityY, bolt.velocityX),
                    length: Math.max(1, bolt.maxDistance - bolt.distanceTraveled),
                    leavesAt: engine.gameTime,
                }, room)),
    ]);
}

/** All of them as one: whoever leaves one arrow has to stay clear of the next. */
function together(threats: readonly Threat[]): Threat {
    return {
        ...threats[0]!,
        from: Math.min(...threats.map((t) => t.from)),
        until: Math.max(...threats.map((t) => t.until)),
        touches: (hero, x, y, at) => threats.some((t) => at >= t.from && at <= t.until && t.touches(hero, x, y, at)),
    };
}

/** Everything but the bell, which is about where to be and not about what to leave. */
function threatsIn(engine: GameEngine): Threat[] {
    const bodies = engine.units.filter((u) => u.isAlive() && u.activeAbilities.length > 0);
    return [
        ...bodies.filter(isWarden).flatMap((w) => strikesOf(engine, w)),
        ...bodies.filter((u) => u.characterId === HUSK_CHARACTER_ID).flatMap((h) => graspOf(engine, h)),
        ...bodies.filter((u) => u.characterId === CELL_RAT_CHARACTER_ID).flatMap((r) => biteOf(engine, r)),
        ...globsOf(engine),
        ...arrowsOf(engine, ARROW_ROOM),
    ];
}

/** The bell that is ringing: its lamps are out, or the cells it spared are still shut. */
function bellOf(engine: GameEngine): ShelterStrikeState | null {
    const isOn = ({ phase }: ShelterStrikeState): boolean => phase === 'warning' || phase === 'locked';
    return directorsOf(engine, SHELTER_STRIKE_DIRECTOR).find(({ state }) => isOn(state))?.state ?? null;
}

/** World seconds the hero needs to the nearest cell that is safe now. Infinity: they cannot get to one. */
function secondsToShelter(engine: GameEngine, hero: Unit, bell: ShelterStrikeState): number {
    const walkTo = walkSecondsFrom(engine, hero);
    return Math.min(...safeShelters(bell).map(({ area }) => walkTo(area)));
}

// --- The floor --------------------------------------------------------------------------

/** Plates and rings that go off, or will in a moment, when somebody steps on them. */
function armedTriggers(engine: GameEngine): FloorTrigger[] {
    return directorsOf(engine, FLOOR_TRIGGERS_DIRECTOR).flatMap(({ state: { config, spent } }) =>
        config.triggers.filter(({ id }) => {
            const own = spent[id];
            return !own || (own.readyAt !== null && own.readyAt < engine.gameTime + READY_SOON_SEC);
        }),
    );
}

function crosses({ x, y, w, h }: WorldRect, from: Point, to: Point): boolean {
    const length = away(from, to);
    if (length < 1) return false;
    const meets = rayThroughRect({ x, y, w, h }, from, (to.x - from.x) / length, (to.y - from.y) / length);
    return meets !== null && meets.enter > 0 && meets.enter <= length;
}

/**
 * How far it is to a place along the floor, from anywhere on the map: px of good floor, slow floor counted as longer
 * and `detours` as `DETOUR_PX` more. Without `at` the place is all of `goals`.
 */
export class WayTo {
    private readonly dist: Int32Array;
    private readonly nav: TerrainManager['nav'];

    constructor(
        engine: GameEngine,
        private readonly goals: readonly Cell[],
        private readonly at: Point | null,
        detours: readonly WorldRect[],
    ) {
        const { nav } = engine.terrainManager!;
        const { width, height } = nav;
        this.nav = nav;
        this.dist = new Int32Array(width * height).fill(-1);
        const heap = new BinaryHeap(width * height, this.dist);
        const slowness = ({ x, y }: Point): number => 1 / Math.max(0.1, paceAt(engine, x, y));
        const isBad = ({ x, y }: Point): boolean =>
            detours.some((d) => x >= d.x && x <= d.x + d.w && y >= d.y && y <= d.y + d.h);
        for (const { col, row } of goals) {
            if (!nav.isPassable('default', col, row)) continue;
            this.dist[row * width + col] = 0;
            heap.push(row * width + col);
        }
        for (let cell = heap.pop(); cell !== -1; cell = heap.pop()) {
            const [col, row] = [cell % width, Math.floor(cell / width)];
            const here = slowness(cellCentre({ col, row }));
            for (const next of this.nextTo(col, row)) {
                const centre = cellCentre(next);
                const step = Math.hypot(next.col - col, next.row - row) * CELL_SIZE * ((here + slowness(centre)) / 2);
                const px = this.dist[cell]! + Math.round(step) + (isBad(centre) ? DETOUR_PX : 0);
                const index = next.row * width + next.col;
                const known = this.dist[index]!;
                if (known !== -1 && known <= px) continue;
                this.dist[index] = px;
                if (known === -1) heap.push(index);
                else heap.update(index);
            }
        }
    }

    /** Open cells round this one, without cutting corners. */
    private nextTo(col: number, row: number): Cell[] {
        const isOpen = (c: number, r: number): boolean => this.nav.isPassable('default', c, r);
        const out: Cell[] = [];
        for (let d = 0; d < DIR_X_SIDE0.length; d++) {
            const next = { col: col + DIR_X_SIDE0[d]!, row: row + DIR_Y_SIDE0[d]! };
            if (isOpen(next.col, next.row) && isOpen(next.col, row) && isOpen(col, next.row)) out.push(next);
        }
        return out;
    }

    private cellAt(x: number, y: number): Cell {
        const clamp = (n: number, size: number): number => Math.max(0, Math.min(size - 1, Math.floor(n / CELL_SIZE)));
        return { col: clamp(x, this.nav.width), row: clamp(y, this.nav.height) };
    }

    private distOf({ col, row }: Cell): number {
        const px = this.dist[row * this.nav.width + col]!;
        return px === -1 ? Infinity : px;
    }

    px(x: number, y: number): number {
        const cell = this.cellAt(x, y);
        if (this.distOf(cell) === 0) return this.at ? away(this.at, { x, y }) : 0;
        let best = Infinity;
        for (const next of [cell, ...this.nextTo(cell.col, cell.row)]) best = Math.min(best, this.distOf(next) + away(cellCentre(next), { x, y }));
        return best < Infinity ? best : NO_WAY_PX + away(this.at ?? cellCentre(this.goals[0]!), { x, y });
    }

    /** The cells on the way there from here, nearest first. */
    ahead(from: Point): Point[] {
        const out: Point[] = [];
        let cell = this.cellAt(from.x, from.y);
        while (this.distOf(cell) > 0 && this.distOf(cell) < Infinity) {
            const next = this.nextTo(cell.col, cell.row).reduce((a, b) => (this.distOf(b) < this.distOf(a) ? b : a), cell);
            if (next === cell || out.length > FIGHT_RANGE_PX / CELL_SIZE) return out;
            cell = next;
            out.push(cellCentre(cell));
        }
        if (this.at && this.distOf(cell) === 0) out.push(this.at);
        return out;
    }
}

const cellsOf = ({ col, row, cols, rows }: CellArea): Cell[] =>
    Array.from({ length: cols * rows }, (_, i) => ({ col: col + (i % cols), row: row + Math.floor(i / cols) }));

/**
 * Every tile somebody can walk to from here whose light is below `minLight`, as `col,row (light)`. Shut gates are in the
 * way, so ask again when they are open.
 */
export function dimTiles(engine: GameEngine, from: Cell, minLight: number): string[] {
    const { nav } = engine.terrainManager!;
    const start = from.row * nav.width + from.col;
    const out: string[] = [];
    for (let row = 0; row < nav.height; row++) {
        for (let col = 0; col < nav.width; col++) {
            const light = engine.getLightAt(col, row) ?? 0;
            if (light < minLight && nav.sameComponent('default', start, row * nav.width + col)) out.push(`${col},${row} (${light})`);
        }
    }
    return out;
}

// --- What the heroes do -----------------------------------------------------------------

export type MissionBotStyle = HeroBotStyle | 'runner';

/** The party on its way through the route. It is not part of the battle, so it goes on over a restore. */
class Party {
    private index = 0;
    /** Heroes who have been where this step goes, by player. */
    private readonly been = new Set<string>();
    /** How near each has got to where this step goes, and since when they have got no nearer. */
    private readonly headway = new Map<string, { px: number; at: number }>();

    constructor(
        private readonly route: readonly RouteStep[],
        private readonly kits: readonly HeroKit[],
        private readonly style: MissionBotStyle,
    ) {}

    private get step(): RouteStep {
        return this.route[Math.min(this.index, this.route.length - 1)]!;
    }

    get part(): string {
        return this.step.part;
    }

    /** Is this step over? On to the next. */
    advance(engine: GameEngine): void {
        while (this.index < this.route.length) {
            const { until } = this.step;
            const at = this.placeOf(engine);
            for (const hero of heroesOf(engine)) if (away(hero, at) < BEEN_THERE_PX) this.been.add(hero.ownerId);
            if (until ? !until(engine) : this.been.size < this.kits.length) return;
            this.index++;
            this.been.clear();
            this.headway.clear();
        }
    }

    private placeOf(engine: GameEngine): Point {
        const { to } = this.step;
        return cellCentre(typeof to === 'function' ? to(engine) : to);
    }

    private bot(engine: GameEngine, attacks: readonly HeroBotAttack[]): HeroBot {
        return new HeroBot(engine, this.style === 'greedy' ? 'greedy' : 'careful', attacks);
    }

    /** What a hero who is free to act does next. */
    order(engine: GameEngine, hero: Unit): BattleOrder {
        return this.decide(engine, hero, this.kits[Number(hero.ownerId.slice(1)) - 1]!.attacks);
    }

    /**
     * Real time only: a hero who is still swinging cannot act, but may click. Another spot to walk to as soon as the swing
     * lets go of their feet, when they stand where something big (or, unless they are greedy, something announced) is
     * about to land. Else their next blow: the game keeps that click for half a second, which is how a player lands a combo.
     */
    orderWhileBusy(engine: GameEngine, hero: Unit): BattleOrder | null {
        const bell = bellOf(engine);
        const inDanger =
            threatsIn(engine).some((t) => t.big
                ? t.touches(hero, hero.x, hero.y, t.from)
                : t.announced && this.style !== 'greedy' && hurtsStandingStill(engine, hero, t)) ||
            (bell?.phase === 'warning' && isStruckAt(bell, hero));
        if (!inDanger) {
            const next = this.order(engine, hero);
            const isBlow = next.targets.length > 0 && next.abilityId !== DODGE_ID;
            return isBlow ? { ...next, movePath: undefined, moveTargetPixel: undefined } : null;
        }
        const order = this.decide(engine, hero, []);
        return order.abilityId === 'wait' && order.movePath ? order : null;
    }

    private decide(engine: GameEngine, hero: Unit, attacks: readonly HeroBotAttack[]): BattleOrder {
        const chain = liveChainOn(engine, hero);
        const stake = (chain && engine.getUnit(chain.bind.anchorUnitId)) ?? null;
        const hunters = huntersOf(engine).sort((a, b) => away(a, hero) - away(b, hero));
        const bell = bellOf(engine);
        const place = this.leftBehind(engine, hero) ?? this.placeOf(engine);
        const view = this.look(engine, hero, hunters, stake, bell, place);

        const shelter = bell && safeShelters(bell).find(({ area }) => touchesCellArea(area, hero));
        if (shelter) return this.stayIn(engine, hero, view, shelter.area, attacks);
        const run = bell?.phase === 'warning' && isStruckAt(bell, hero) ? this.runForShelter(engine, hero, view, bell, stake, attacks) : null;
        if (run) return run;

        const to = this.quarryOf(engine, hero) ?? place;
        const way = new WayTo(engine, [cellOf(to)], to, this.detours(engine, to));
        const foe = this.foeOf(engine, hero, hunters, stake, place, way);
        if (foe) return this.bot(engine, attacks).order(hero, { ...view, foe });
        return this.goOn(engine, hero, view, way, stake !== null, attacks);
    }

    /** Whoever has been where they all go turns back for the nearest who has not. */
    private leftBehind(engine: GameEngine, hero: Unit): Unit | null {
        if (this.step.until || !this.been.has(hero.ownerId)) return null;
        const late = heroesOf(engine).filter((h) => !this.been.has(h.ownerId));
        return late.sort((a, b) => away(a, hero) - away(b, hero))[0] ?? null;
    }

    /** What every order is based on. */
    private look(engine: GameEngine, hero: Unit, hunters: readonly Unit[], stake: Unit | null, bell: ShelterStrikeState | null, place: Point): HeroBotView {
        const warden = hunters.find(isWarden);
        const others = hunters.filter((u) => !isWarden(u));
        const near = others.filter((u) => away(u, hero) < HUSK_NEAR_PX);
        const sleepers = engine.units.filter((u) => u.isAlive() && isSleepingSentry(u));
        const around = this.detours(engine, place);
        const marked = bell?.phase === 'warning' && !isStruckAt(bell, hero) ? bell : null;
        return {
            threats: threatsIn(engine),
            prey: [
                // On a chain with others about, getting loose comes first.
                ...(stake && (others.length > 0 || bell || this.style === 'runner') ? [stake] : []),
                ...near,
                ...(warden ? [warden] : []),
                ...others,
                ...(stake ? [stake] : []),
            ],
            foe: null,
            floor: wholeMap(engine),
            speedAt: walkSpeedOf(engine),
            keepOut: [
                ...(warden ? [{ x: warden.x, y: warden.y, r: KEEP_OUT_PX }] : []),
                ...sleepers.map(({ x, y }) => ({ x, y, r: LET_SLEEP_PX })),
            ],
            crossing: (from, to) => around.filter((area) => crosses(area, from, to)).length * DETOUR_PX,
            ...(marked ? { bonus: (x, y) => (isStruckAt(marked, { x, y }) ? -MARKED_FLOOR_PX : 0) } : {}),
        };
    }

    /** Floor that is worth a detour to anybody but a greedy one, unless it is where they are sent. */
    private detours(engine: GameEngine, place: Point): WorldRect[] {
        if (this.style === 'greedy') return [];
        const sleepers = engine.units.filter((u) => u.isAlive() && isSleepingSentry(u));
        return [
            ...armedTriggers(engine).map(({ area }) => area).filter((area) => !touchesCellArea(area, place)).map(areaRect),
            ...sleepers.map(({ x, y }) => ({ x: x - LET_SLEEP_PX / 2, y: y - LET_SLEEP_PX / 2, w: LET_SLEEP_PX, h: LET_SLEEP_PX })),
        ];
    }

    /** The one this step is about, once he is awake. */
    private quarryOf(engine: GameEngine, hero: Unit): Unit | null {
        const { hunt } = this.step;
        if (hunt === undefined) return null;
        const awake = livingOf(engine, hunt).filter((u) => !isWarden(u) || isAwake(u));
        return awake.sort((a, b) => away(a, hero) - away(b, hero))[0] ?? null;
    }

    /** Whom to stop for, or null to go on. */
    private foeOf(engine: GameEngine, hero: Unit, hunters: readonly Unit[], stake: Unit | null, place: Point, way: WayTo): Unit | null {
        // A chained hero walks nowhere, and fights whatever comes.
        if (stake) return this.style === 'runner' ? stake : (hunters[0] ?? stake);
        const canFight = (u: Unit): boolean =>
            away(u, hero) <= FIGHT_RANGE_PX && hasLineOfWalk(engine.terrainManager!.nav, 'default', hero.x, hero.y, u.x, u.y);
        const { hunt, until } = this.step;
        const quarry = this.quarryOf(engine, hero);
        if (this.style === 'runner' && hunt === undefined) return null;
        const isHolding = until !== undefined && hunt === undefined && away(hero, place) < HOLDING_PX;
        if (isHolding) return null;
        const small = hunters.filter((u) => !isWarden(u));
        // More of them come all the time. On the way somewhere, whoever is behind is only hit in passing.
        const left = way.px(hero.x, hero.y);
        const isInTheWay = (u: Unit): boolean => hunt !== undefined || way.px(u.x, u.y) < left;
        const isNear = (u: Unit): boolean =>
            away(u, hero) < (u.characterId === CELL_RAT_CHARACTER_ID ? RAT_NEAR_PX : HUSK_NEAR_PX) && isInTheWay(u);
        const foe = small.find(isNear) ?? quarry ?? hunters.find(isWarden) ?? small.find((u) => u.characterId !== CELL_RAT_CHARACTER_ID && isInTheWay(u));
        return foe && canFight(foe) ? foe : null;
    }

    /** In a lit cell while the bell is on: nobody leaves it. */
    private stayIn(engine: GameEngine, hero: Unit, view: HeroBotView, area: CellArea, attacks: readonly HeroBotAttack[]): BattleOrder {
        const floor = areaRect(area);
        const middle = { x: floor.x + floor.w / 2, y: floor.y + floor.h / 2 };
        const foe = view.prey.find((u) => touchesCellArea(area, u)) ?? null;
        // Out of the doorway, so that the bars can shut.
        return this.bot(engine, attacks).order(hero, { ...view, floor, foe, bonus: (x, y) => -away(middle, { x, y }) / 2 });
    }

    /** On floor that is about to be struck: to the nearest light. Null = not yet. */
    private runForShelter(
        engine: GameEngine,
        hero: Unit,
        view: HeroBotView,
        bell: ShelterStrikeState,
        stake: Unit | null,
        attacks: readonly HeroBotAttack[],
    ): BattleOrder | null {
        const left = bell.until - engine.gameTime;
        const spare = left - secondsToShelter(engine, hero, bell);
        if (spare < 0 && left < DODGE_THE_DARK_SEC) {
            const { abilityId, damage } = bell.config.strike;
            const dark: Threat = { abilityId, damage, big: true, from: bell.until, until: bell.until, touches: (_, x, y) => isStruckAt(bell, { x, y }) };
            return this.bot(engine, attacks).order(hero, { ...view, threats: [...view.threats, dark] });
        }
        if (spare === -Infinity && stake) return this.bot(engine, attacks).order(hero, { ...view, prey: [stake], foe: stake });
        if (this.style === 'greedy' && spare > GREEDY_SPARE_SEC) return null;
        const way = new WayTo(engine, safeShelters(bell).flatMap(({ area }) => cellsOf(area)), null, this.detours(engine, hero));
        const speed = heroWalkSpeed(engine, hero) || hero.speed;
        const bonus = (x: number, y: number): number => {
            const px = way.px(x, y);
            const isLate = (away(hero, { x, y }) + px) / speed > left;
            return -px - (isLate ? LATE_PX : 0);
        };
        // Nobody keeps their distance from a Warden on the way to the light.
        return this.bot(engine, []).order(hero, { ...view, keepOut: [], bonus, spots: way.ahead(hero) });
    }

    /** On along the route. */
    private goOn(engine: GameEngine, hero: Unit, view: HeroBotView, way: WayTo, isChained: boolean, attacks: readonly HeroBotAttack[]): BattleOrder {
        const px = way.px(hero.x, hero.y);
        const best = this.headway.get(hero.ownerId);
        if (!best || px < best.px - HEADWAY_PX) this.headway.set(hero.ownerId, { px, at: engine.gameTime });
        const isHeldUp = best !== undefined && engine.gameTime - best.at > HELD_UP_SEC;
        const isFighting = this.style !== 'runner' || this.step.hunt !== undefined || isChained || isHeldUp || px < REACHED_PX;
        const danger = view.bonus ?? (() => 0);
        return this.bot(engine, isFighting ? attacks : []).order(hero, {
            ...view,
            bonus: (x, y) => danger(x, y) - way.px(x, y),
            spots: way.ahead(hero),
        });
    }
}

/** The same order as a player's clicks in real time: the ability, then where to walk. */
export function sendInputs(engine: GameEngine, hero: Unit, order: BattleOrder): void {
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

// --- What happened ----------------------------------------------------------------------

/** One volley of wall slits over the whole mission. */
export interface VolleyLine {
    /** Times it was announced, and arrows in all. */
    volleys: number;
    arrows: number;
    /** Times a hero stood in the way of one of its arrows when they were announced. */
    heroesInLine: number;
    /** Of those, the times they could not have walked clear of everything in the air had they set off at once. */
    noWayOut: string[];
    /**
     * Times it was too late when they got to decide: they were still walking or swinging when the arrows were announced,
     * and by their next order there was no walking clear of them, or they had been hit. In turns an order lasts a second.
     */
    tooLate: number;
    /** Arrows that hit a hero or a creature, and creatures that died of one. */
    heroesHit: number;
    creaturesHit: number;
    creaturesKilled: number;
}

/** One time the bell rang. */
export interface BellLine {
    /** World seconds it began to warn, and struck (NaN: it never did). */
    at: number;
    landedAt: number;
    /** The cells it spared. */
    safe: string[];
    heroes: Record<string, {
        /** World seconds they needed to the nearest safe cell when the warning began (0: in it). Infinity: no way there. */
        walkSec: number;
        chained: boolean;
        /** When it struck: in a safe cell, hit, on struck floor without being hurt, out of its reach. Null: it never did. */
        outcome: 'safe' | 'hit' | 'dodged' | 'away' | null;
    }>;
}

export interface MissionReport {
    /** The mission ended in victory. */
    won: boolean;
    seconds: number;
    /** The same for two runs that went the same way to the last tick. */
    fingerprint: string;
    /** The parts of the route in order: world second each began, how long it took, damage to all heroes in it. */
    parts: { name: string; from: number; seconds: number; damage: number }[];

    /** World second a hero would have died at, by player, going by the health they started with. */
    diedAt: Record<string, number>;
    heroHealth: Record<string, number>;
    /** Damage per hero by source (ability id). */
    damage: Record<string, Record<string, number>>;
    /** Enemies that died, by character, by what killed them: `heroes`, or the ability id of a trap. */
    kills: Record<string, Record<string, number>>;

    /** Every Warden that fell, in that order. World seconds. */
    wardens: { characterId: string; wokeAt: number; diedAt: number }[];
    /** Big attacks marked on a hero, how many of those they could not have walked out of had they set off at once, and how many fell on dark floor. */
    marks: { onHero: number; noWayOut: string[]; inTheDark: number };
    chains: number;
    stakesBroken: number;

    /** By volley id. */
    arrows: Record<string, VolleyLine>;
    /** Plates pressed and rings sprung, by trigger id, and by whom. */
    floor: Record<string, { heroes: number; creatures: number }>;
    bells: BellLine[];
    /** By director id: packs that came out, creatures in all, and the most of them alive at once. */
    packs: Record<string, { packs: number; creatures: number; mostAlive: number }>;
    /** Every gate and door that came to rest open or shut, in order. */
    gates: { id: string; isOpen: boolean; at: number }[];
    /** When sleepers woke up. */
    sleepersWokeAt: number[];

    /** Stretches of `QUIET_LISTED_SEC` or more with no enemy, no arrow and no bell near any hero, and none of them attacking. */
    quiet: { from: number; seconds: number; part: string }[];
    longestQuiet: { from: number; seconds: number; part: string };
    /** Tiles in the dark (`DARKNESS_FOG` or less) a hero stood on, with the least light there. */
    darkTiles: Record<string, number>;
    /** Things that must never happen: somebody in a wall or a shut gate. */
    problems: string[];
}

export interface PlayOptions {
    mission: CastleMission;
    route: readonly RouteStep[];
    /** One per hero. */
    kits: readonly HeroKit[];
    style: MissionBotStyle;
    seed: number;
    /** Play it in real time: heroes think again every `THINK_TICKS`. */
    realTime?: boolean;
    /** Give up after this many world seconds. Default 600. */
    maxSeconds?: number;
    /** Save, restore and go on in the restored battle at these world seconds. */
    restoreAt?: readonly number[];
    /** ... and whenever this holds after a tick, once: for a moment that is not known beforehand. */
    restoreWhen?: Condition;
    /** Called with the battle at the start and again after every restore: for listeners of your own on its `eventBus`. */
    listen?: (engine: GameEngine) => void;
    /** Called after every tick, for a closer look or to change something. */
    eachTick?: (engine: GameEngine) => void;
    /** Hears what happens, for looking into a run. With `logOrders`, every order too. */
    log?: (line: string) => void;
    logOrders?: boolean;
}

/** Keeps the report. */
class Watcher {
    readonly report: MissionReport = {
        won: false, seconds: 0, fingerprint: '', parts: [], diedAt: {}, heroHealth: {}, damage: {}, kills: {},
        wardens: [], marks: { onHero: 0, noWayOut: [], inTheDark: 0 }, chains: 0, stakesBroken: 0,
        arrows: {}, floor: {}, bells: [], packs: {}, gates: [], sleepersWokeAt: [],
        quiet: [], longestQuiet: { from: 0, seconds: 0, part: '' }, darkTiles: {}, problems: [],
    };
    /** 1 open, 0 shut, as they last stood still. */
    private readonly gatesAt = new Map<string, number>();
    private readonly wokeAt = new Map<string, number>();
    private readonly seen = new Set<string>();
    private readonly lastHitBy = new Map<string, string>();
    private readonly shots = new Map<string, WallTrapShot>();
    private readonly volleyOf = new Map<string, string>();
    /** Volleys announced since each hero last decided something, by unit id. */
    private readonly news = new Map<string, Set<string>>();
    /** The bell that is under way, and who it has hit. */
    private bell: { key: string; line: BellLine; hit: Set<string> } | null = null;
    private quietSince: number | null = null;

    constructor(engine: GameEngine, private readonly log: ((line: string) => void) | undefined) {
        for (const hero of heroesOf(engine)) {
            this.report.heroHealth[hero.ownerId] = hero.maxHp;
            this.report.damage[hero.ownerId] = {};
        }
        for (const { id, state } of directorsOf(engine, GATE_DIRECTOR)) this.gatesAt.set(id, state.openness);
    }

    private say(engine: GameEngine, what: string): void {
        this.log?.(`${engine.gameTime.toFixed(1)}s ${what}`);
    }

    /** True the first time it is asked about this. */
    private isNew(key: string): boolean {
        if (this.seen.has(key)) return false;
        this.seen.add(key);
        return true;
    }

    // --- Events ---

    listen(on: GameEngine): void {
        on.eventBus.on('damage_taken', (event) => {
            const unit = on.getUnit(event.unitId);
            const amount = event.hpDamage ?? event.amount;
            if (!unit || amount <= 0) return;
            const source = event.source?.abilityId ?? event.source?.buffType ?? event.source?.kind ?? '?';
            const by = event.sourceUnitId ? on.getUnit(event.sourceUnitId) : undefined;
            if (!unit.isPlayerControlled()) {
                this.lastHitBy.set(unit.id, by?.isPlayerControlled() ? 'heroes' : source);
                return;
            }
            const taken = (this.report.damage[unit.ownerId] ??= {});
            taken[source] = (taken[source] ?? 0) + amount;
            this.report.parts[this.report.parts.length - 1]!.damage += amount;
            if (this.bell && bellOf(on)?.config.strike.abilityId === source) this.bell.hit.add(unit.ownerId);
            this.say(on, `${unit.ownerId} hit by ${nameOf(source)} for ${amount.toFixed(1)} at ${cellName(unit)}`);
            const sum = Object.values(taken).reduce((a, b) => a + b, 0);
            if (sum >= this.report.heroHealth[unit.ownerId]! && this.report.diedAt[unit.ownerId] === undefined) {
                this.report.diedAt[unit.ownerId] = on.gameTime;
                this.say(on, `${unit.ownerId} WOULD HAVE DIED here`);
            }
        });
        on.eventBus.on('unit_died', ({ unitId, killerUnitId }) => {
            const died = on.getUnit(unitId);
            if (!died || died.isPlayerControlled()) return;
            const killer = killerUnitId ? on.getUnit(killerUnitId) : undefined;
            const by = killer?.isPlayerControlled() ? 'heroes' : (this.lastHitBy.get(unitId) ?? '?');
            if (died.characterId === GAOL_STAKE_CHARACTER_ID) {
                if (by === 'heroes') this.report.stakesBroken++;
                return;
            }
            const kills = (this.report.kills[died.characterId] ??= {});
            kills[by] = (kills[by] ?? 0) + 1;
            if (isWarden(died)) {
                this.report.wardens.push({ characterId: died.characterId, wokeAt: this.wokeAt.get(unitId) ?? NaN, diedAt: on.gameTime });
                this.say(on, `${died.name} falls at ${cellName(died)}`);
            }
        });
        on.eventBus.on('projectile_hit', ({ projectileId, targetUnitId }) => {
            const line = this.report.arrows[this.volleyOf.get(projectileId) ?? ''];
            const target = on.getUnit(targetUnitId);
            if (!line || !target) return;
            if (target.isPlayerControlled()) {
                line.heroesHit++;
                if (this.news.get(targetUnitId)?.delete(this.volleyOf.get(projectileId)!)) line.tooLate++;
            } else {
                line.creaturesHit++;
                if (!target.isAlive()) line.creaturesKilled++;
            }
        });
    }

    /** A hero is about to decide what to do. */
    asked(on: GameEngine, hero: Unit): void {
        for (const volleyId of this.news.get(hero.id) ?? []) {
            const arrows = arrowsOf(on, NO_ROOM, (id) => id === volleyId, (bolt) => this.volleyOf.get(bolt.id) === volleyId);
            if (arrows.length > 0 && !canWalkClear(on, hero, wholeMap(on), together(arrows), 0, walkSpeedOf(on))) this.report.arrows[volleyId]!.tooLate++;
        }
        this.news.delete(hero.id);
    }

    // --- Once a tick ---

    /** Before the tick: which part of the mission it belongs to. */
    enter(on: GameEngine, part: string): void {
        const { parts } = this.report;
        if (parts[parts.length - 1]?.name === part) return;
        parts.push({ name: part, from: on.gameTime, seconds: 0, damage: 0 });
        this.say(on, `--- ${part}`);
    }

    watch(on: GameEngine): void {
        this.report.parts[this.report.parts.length - 1]!.seconds += FIXED_DT;
        this.watchGates(on);
        this.watchUnits(on);
        this.watchArrows(on);
        this.watchFloor(on);
        this.watchBell(on);
        this.watchPacks(on);
        this.watchHeroes(on);
        this.watchQuiet(on);
    }

    private watchGates(on: GameEngine): void {
        for (const { id, state: { openness } } of directorsOf(on, GATE_DIRECTOR)) {
            if (openness === this.gatesAt.get(id) || (openness !== 0 && openness !== 1)) continue;
            this.gatesAt.set(id, openness);
            this.report.gates.push({ id, isOpen: openness === 1, at: on.gameTime });
            this.say(on, `${id} ${openness === 1 ? 'opens' : 'shuts'}`);
        }
    }

    private watchUnits(on: GameEngine): void {
        for (const unit of on.units) {
            if (!unit.isAlive()) continue;
            if (isSleepingSentry(unit)) this.seen.add(`asleep ${unit.id}`);
            else if (this.seen.has(`asleep ${unit.id}`) && this.isNew(`awake ${unit.id}`)) {
                this.report.sleepersWokeAt.push(on.gameTime);
                this.say(on, `a sleeping ${unit.name} wakes at ${cellName(unit)}`);
            }
            if (isWarden(unit)) {
                if (isAwake(unit) && !this.wokeAt.has(unit.id)) {
                    this.wokeAt.set(unit.id, on.gameTime);
                    this.say(on, `${unit.name} wakes at ${cellName(unit)}`);
                }
                for (const strike of strikesOf(on, unit)) if (strike.big && this.isNew(strike.key)) this.noteMark(on, strike);
            }
            if (!on.terrainManager!.isPassable(unit.x, unit.y) && this.isNew(`in wall ${unit.id} ${cellName(unit)}`)) {
                this.report.problems.push(`${on.gameTime.toFixed(1)}s ${unit.characterId} ${unit.ownerId} in a wall at ${cellName(unit)}`);
            }
        }
    }

    /** A big attack the moment it is marked: who stands in it, could they leave, could they see it. */
    private noteMark(on: GameEngine, strike: Strike): void {
        const { marks } = this.report;
        for (const hero of heroesOf(on)) {
            if (!strike.touches(hero, hero.x, hero.y, strike.from)) continue;
            marks.onHero++;
            if ((on.getLightAt(Math.floor(hero.x / CELL_SIZE), Math.floor(hero.y / CELL_SIZE)) ?? 1) <= 0) marks.inTheDark++;
            if (findWayOut(on, hero, wholeMap(on), strike, 0, walkSpeedOf(on)) !== null) continue;
            marks.noWayOut.push(`${on.gameTime.toFixed(1)}s ${nameOf(strike.abilityId)} at ${cellName(hero)}`);
        }
    }

    private watchArrows(on: GameEngine): void {
        for (const { state: { shots, config } } of directorsOf(on, WALL_TRAPS_DIRECTOR)) {
            const fresh = shots.filter((s) => this.isNew(`shot ${s.volleyId} ${s.x},${s.y} ${s.announcedAt}`));
            for (const volleyId of new Set(fresh.map((s) => s.volleyId))) {
                const own = fresh.filter((s) => s.volleyId === volleyId);
                const line = (this.report.arrows[volleyId] ??= {
                    volleys: 0, arrows: 0, heroesInLine: 0, noWayOut: [], tooLate: 0, heroesHit: 0, creaturesHit: 0, creaturesKilled: 0,
                });
                // A staggered volley is announced slit by slit.
                const isFirst = !shots.some((s) => s.volleyId === volleyId && !own.includes(s));
                if (isFirst) line.volleys++;
                line.arrows += own.length;
                for (const shot of own) this.shots.set(`${shot.x},${shot.y} ${shot.firesAt}`, shot);
                const lines = own.map((s) => arrowThreat({ ...config.arrow, from: s, angle: s.angle, length: s.length, leavesAt: s.firesAt }));
                for (const hero of heroesOf(on)) {
                    this.noteArrows(on, hero, lines, line);
                    if (!this.news.has(hero.id)) this.news.set(hero.id, new Set());
                    this.news.get(hero.id)!.add(volleyId);
                }
            }
        }
        for (const bolt of on.projectiles) {
            if (this.volleyOf.has(bolt.id) || !isWallArrow(on, bolt)) continue;
            const shot = [...this.shots.values()].find((s) => on.gameTime - s.firesAt < 0.05 && away(s, bolt) < CELL_SIZE / 2);
            this.volleyOf.set(bolt.id, shot?.volleyId ?? '');
        }
        for (const [key, shot] of this.shots) if (on.gameTime - shot.firesAt > 1) this.shots.delete(key);
    }

    private noteArrows(on: GameEngine, hero: Unit, lines: readonly Threat[], line: VolleyLine): void {
        const isInLine = lines.some((t) => {
            for (let at = t.from; at <= t.until; at += FIXED_DT * 2) if (t.touches(hero, hero.x, hero.y, at)) return true;
            return false;
        });
        if (!isInLine) return;
        line.heroesInLine++;
        if (line.noWayOut.length >= MOST_LISTED || canWalkClear(on, hero, wholeMap(on), together(arrowsOf(on)), 0, walkSpeedOf(on))) return;
        line.noWayOut.push(`${on.gameTime.toFixed(1)}s ${hero.ownerId} at ${cellName(hero)}${liveChainOn(on, hero) ? ' on a chain' : ''}`);
    }

    private watchFloor(on: GameEngine): void {
        for (const { state: { config, spent } } of directorsOf(on, FLOOR_TRIGGERS_DIRECTOR)) {
            for (const { id, area } of config.triggers) {
                const own = spent[id];
                if (!own || !this.isNew(`${id} ${own.wentOffAt}`)) continue;
                const byHero = own.chainedUnitId !== undefined
                    ? on.getUnit(own.chainedUnitId)?.isPlayerControlled() === true
                    : heroesOf(on).some((h) => touchesCellArea(area, h));
                const line = (this.report.floor[id] ??= { heroes: 0, creatures: 0 });
                line[byHero ? 'heroes' : 'creatures']++;
                this.say(on, `${id} goes off under ${byHero ? 'a hero' : 'a creature'}`);
            }
        }
    }

    private watchBell(on: GameEngine): void {
        const bell = bellOf(on);
        const key = bell ? `bell ${bell.config.id} ${bell.begun}` : '';
        if (bell && this.isNew(key)) {
            const line: BellLine = { at: on.gameTime, landedAt: NaN, safe: [...bell.safe], heroes: {} };
            for (const hero of heroesOf(on)) {
                line.heroes[hero.ownerId] = {
                    walkSec: secondsToShelter(on, hero, bell),
                    chained: liveChainOn(on, hero) !== null,
                    outcome: null,
                };
            }
            this.report.bells.push(line);
            this.bell = { key, line, hit: new Set() };
            const walks = Object.entries(line.heroes).map(([id, { walkSec, chained }]) => `${id} ${walkSec.toFixed(1)}s${chained ? ' on a chain' : ''}`);
            this.say(on, `the bell: ${bell.safe.join(' and ')} (${walks.join(', ')})`);
        }
        if (!bell || bell.phase !== 'locked' || this.bell?.key !== key || !Number.isNaN(this.bell.line.landedAt)) return;
        const { line, hit } = this.bell;
        line.landedAt = on.gameTime;
        for (const hero of heroesOf(on)) {
            const isSafe = safeShelters(bell).some(({ area }) => touchesCellArea(area, hero));
            line.heroes[hero.ownerId]!.outcome = hit.has(hero.ownerId) ? 'hit' : isSafe ? 'safe' : isStruckAt(bell, hero) ? 'dodged' : 'away';
        }
        this.say(on, `the dark: ${Object.entries(line.heroes).map(([id, { outcome }]) => `${id} ${outcome}`).join(', ')}`);
    }

    private watchPacks(on: GameEngine): void {
        for (const { id, state: { alive } } of directorsOf(on, PACKS_DIRECTOR)) {
            const line = (this.report.packs[id] ??= { packs: 0, creatures: 0, mostAlive: 0 });
            const fresh = alive.filter((unitId) => this.isNew(`pack ${unitId}`));
            line.mostAlive = Math.max(line.mostAlive, alive.length);
            if (fresh.length === 0) continue;
            line.packs++;
            line.creatures += fresh.length;
            this.say(on, `${id}: ${fresh.length} come, ${alive.length} alive`);
        }
    }

    private watchHeroes(on: GameEngine): void {
        for (const hero of heroesOf(on)) {
            const chain = liveChainOn(on, hero);
            if (chain && this.isNew(`chain ${chain.bind.anchorUnitId}`)) {
                this.report.chains++;
                this.say(on, `${hero.ownerId} chained at ${cellName(hero)}`);
            }
            const light = on.getLightAt(Math.floor(hero.x / CELL_SIZE), Math.floor(hero.y / CELL_SIZE)) ?? DarknessLevel.SUNLIGHT;
            if (light > DarknessLevel.DARKNESS_FOG) continue;
            const cell = cellName(hero);
            this.report.darkTiles[cell] = Math.min(light, this.report.darkTiles[cell] ?? Infinity);
        }
    }

    private watchQuiet(on: GameEngine): void {
        const heroes = heroesOf(on);
        const isAnythingOn =
            bellOf(on) !== null ||
            heroes.some((h) => h.activeAbilities.length > 0) ||
            huntersOf(on).some((u) => heroes.some((h) => away(u, h) < COMPANY_PX)) ||
            directorsOf(on, WALL_TRAPS_DIRECTOR).some(({ state }) => state.shots.some((s) => heroes.some((h) => isNearLine(s, h))));
        if (!isAnythingOn) this.quietSince ??= on.gameTime;
        else this.endQuiet(on);
    }

    endQuiet(on: GameEngine): void {
        if (this.quietSince === null) return;
        const { parts, quiet, longestQuiet } = this.report;
        const from = this.quietSince;
        // The part it began in.
        const part = [...parts].reverse().find((p) => p.from <= from)?.name ?? '';
        const stretch = { from, seconds: on.gameTime - from, part };
        this.quietSince = null;
        if (stretch.seconds >= QUIET_LISTED_SEC) quiet.push(stretch);
        if (stretch.seconds > longestQuiet.seconds) this.report.longestQuiet = stretch;
    }
}

const nameOf = (source: string): string => getAbility(source)?.name ?? source;

/** Does an announced arrow go by close enough to be looked out for? */
function isNearLine(shot: WallTrapShot, hero: Unit): boolean {
    const [dx, dy] = [Math.cos(shot.angle), Math.sin(shot.angle)];
    const along = Math.max(0, Math.min(shot.length, (hero.x - shot.x) * dx + (hero.y - shot.y) * dy));
    return away(hero, { x: shot.x + dx * along, y: shot.y + dy * along }) < 2 * CELL_SIZE;
}

// --- Playing it -------------------------------------------------------------------------

export function playMission(options: PlayOptions): MissionReport {
    const { mission, route, kits, style, seed, realTime = false, maxSeconds = 600, log } = options;
    let engine = startMission(mission, kits, seed, realTime);
    const party = new Party(route, kits, style);
    const watcher = new Watcher(engine, log);
    for (const hero of heroesOf(engine)) {
        hero.maxHp += SPARE_HEALTH;
        hero.hp += SPARE_HEALTH;
    }
    const listen = (): void => {
        watcher.listen(engine);
        options.listen?.(engine);
    };
    listen();

    let stalled = 0;
    const restores = [...(options.restoreAt ?? [])];
    let { restoreWhen } = options;
    while (engine.gameTime < maxSeconds && !engine.state.levelEventManager.isTerminal) {
        // A click takes a tick or two to arrive in real time. A save does not hold it, so save between two of them.
        const isClickUnderway = realTime && engine.gameTick % THINK_TICKS <= CLICK_TICKS;
        const isTimeUp = restores.length > 0 && engine.gameTime >= restores[0]!;
        const isMomentHere = restoreWhen?.(engine) === true;
        if ((isTimeUp || isMomentHere) && !isClickUnderway) {
            if (isTimeUp) restores.shift();
            if (isMomentHere) restoreWhen = undefined;
            engine = restoreMission(mission, engine);
            listen();
        }
        party.advance(engine);
        watcher.enter(engine, party.part);
        const thinkers = realTime
            ? heroesOf(engine).filter(() => engine.gameTick % THINK_TICKS === 0)
            : (engine.waitingForOrders?.waiters ?? []).map(({ unitId }) => engine.getUnit(unitId)!);
        for (const hero of thinkers) {
            // In turns the battle waits for an answer, also from a hero it asks in the middle of a cast.
            if (hero.canAct()) watcher.asked(engine, hero);
            const order = !realTime || hero.canAct() ? party.order(engine, hero) : party.orderWhileBusy(engine, hero);
            if (!order) continue;
            if (options.logOrders) {
                const to = order.moveTargetPixel ? ` to ${cellName(order.moveTargetPixel)}` : '';
                log?.(`${engine.gameTime.toFixed(1)}s   ${hero.ownerId} at ${cellName(hero)}: ${nameOf(order.abilityId)}${to}`);
            }
            if (realTime) sendInputs(engine, hero, order);
            else engine.state.orderMgr.applyOrder(order);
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
        watcher.watch(engine);
    }
    watcher.endQuiet(engine);
    const { report } = watcher;
    report.won = engine.state.levelEventManager.getTerminalOutcome()?.kind === 'victory';
    report.seconds = engine.gameTime;
    report.fingerprint = engine.getRuntimeFingerprintHex();
    engine.destroy();
    return report;
}

/** The report in a few lines, for a script that compares runs. */
export function describeReport(report: MissionReport): string {
    const sec = (n: number): string => `${n.toFixed(1)}s`;
    const lines = [`${report.won ? 'won' : 'NOT WON'} after ${sec(report.seconds)}: ${report.parts.map((p) => `${p.name} ${sec(p.seconds)} (-${p.damage.toFixed(0)})`).join(', ')}`];
    for (const [id, taken] of Object.entries(report.damage)) {
        const sum = Object.values(taken).reduce((a, b) => a + b, 0);
        const by = Object.entries(taken).map(([source, amount]) => `${nameOf(source)} ${amount.toFixed(0)}`);
        const died = report.diedAt[id];
        lines.push(`${id}: ${sum.toFixed(0)} of ${report.heroHealth[id]} health${died === undefined ? '' : `, DEAD at ${sec(died)}`} (${by.join(', ')})`);
    }
    for (const w of report.wardens) lines.push(`${w.characterId}: ${sec(w.wokeAt)} to ${sec(w.diedAt)}`);
    const { marks } = report;
    lines.push(`big marks on heroes ${marks.onHero}, no way out ${marks.noWayOut.length}, in the dark ${marks.inTheDark}; chains ${report.chains}, stakes broken ${report.stakesBroken}`);
    for (const [who, by] of Object.entries(report.kills)) lines.push(`${who} killed: ${Object.entries(by).map(([what, n]) => `${n} by ${nameOf(what)}`).join(', ')}`);
    for (const [id, p] of Object.entries(report.packs)) if (p.packs > 0) lines.push(`${id}: ${p.packs} packs, ${p.creatures} in all, ${p.mostAlive} at once`);
    for (const [id, a] of Object.entries(report.arrows)) {
        lines.push(`${id}: ${a.volleys} x ${(a.arrows / Math.max(1, a.volleys)).toFixed(1)} arrows; in line ${a.heroesInLine}, no way out ${a.noWayOut.length}, too late ${a.tooLate}, hit ${a.heroesHit}; creatures hit ${a.creaturesHit}, killed ${a.creaturesKilled}`);
    }
    for (const [id, f] of Object.entries(report.floor)) lines.push(`${id}: set off by heroes ${f.heroes}, by creatures ${f.creatures}`);
    for (const b of report.bells) {
        const heroes = Object.entries(b.heroes).map(([id, h]) => `${id} ${h.walkSec.toFixed(1)}s away${h.chained ? ' on a chain' : ''}: ${h.outcome}`);
        lines.push(`bell ${sec(b.at)} (${b.safe.join(', ')}) ${heroes.join('; ')}`);
    }
    lines.push(`quiet: ${report.quiet.map((q) => `${sec(q.seconds)} from ${sec(q.from)} (${q.part})`).join(', ') || 'never for long'}`);
    const dark = Object.entries(report.darkTiles);
    if (dark.length > 0) lines.push(`dark tiles: ${dark.map(([cell, light]) => `${cell} (${light})`).join(' ')}`);
    for (const line of [...marks.noWayOut, ...Object.values(report.arrows).flatMap((a) => a.noWayOut), ...report.problems]) lines.push(`! ${line}`);
    return lines.join('\n');
}
