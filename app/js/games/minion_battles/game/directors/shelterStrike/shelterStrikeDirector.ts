/**
 * Shelter Strike director: one strike over a whole area that spares only a few marked shelters. The prison's bell is
 * its first use; a storm or a flood could be the next.
 *
 * - **On a cue:** it begins when `cueVariable` rises. From then on, in order:
 *   1. *Waiting*, usually no time at all: while every living hero is in a `quietAreas` cell, while an enemy is casting
 *      one of `waitsForCasts`, or while a hero could not get to any shelter for a chain they are on or an enemy in the
 *      doorway. The last two hold it for `maxWaitSec` at most.
 *   2. *Warning*, `strike.warnSec` (half as long again in real time, `warningSeconds`): it picks `safeCount` shelters,
 *      puts out every lamp of `lampGroupIds` except the ones that belong to them, and marks the rest of the area.
 *   3. *The strike*: every hero whose middle is in the area and not in a safe shelter takes `strike.damage`, by the
 *      rules of a big attack: a dodge avoids it, and so does a block that faces the one who rings (without
 *      `clockOverCharacterId`, the middle of the area). Then the safe shelters' gates shut for `lockSec` (nobody gets
 *      out or in).
 *   4. The gates open and the lamps that it put out come back on.
 * - **Which ones are safe** (`shelterChoice.ts`): one every hero can walk to in time from where they stand, on their
 *   chain if they have one, and without an enemy in its doorway unless they are inside; the pair that keeps the
 *   longest walk short, and not the ones that were safe last time as long as others will do. Heroes outside the area
 *   are in no danger and do not count, unless all of them are. Of `neverTogether` it picks one at most. `firstSafe`
 *   settles the first ones by hand, unless nobody could get to them, or somebody's chain would not let them.
 * - A cue that comes while one is under way is dropped. It stops for good when `stopWhenVariable` is 1 or more: a strike
 *   that has not landed never does, the lamps come back on and the gates open.
 * - It hits heroes and nobody else: they are the ones who can walk to a shelter. Pets, illusions, companions and
 *   structures are never touched, nor are enemies, whoever stands in a safe shelter with them.
 * - All times are world seconds. Drawn by `GameRenderer/renderers/ShelterRenderer.ts` from this state alone.
 */

import { tryDamageOrBlock } from '../../../abilities/blockingHelpers';
import { filterCombatHitTargets } from '../../../abilities/combatTargetFilter';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { getBattleVariable, setBattleVariable } from '../../battleVariables';
import type { EngineContext } from '../../EngineContext';
import { extinguishTile, wakeSpecialTile } from '../../specialTiles/wakeSpecialTile';
import type { TeamId } from '../../teams';
import { chainOn } from '../../units/components/chainBind';
import { peekPetState } from '../../units/components/petComponent';
import type { Unit } from '../../units/Unit';
import { hasUnitTag, isCloneUnit, UnitTag } from '../../units/unitTag';
import { warningSeconds } from '../../warningTime';
import { defineDirectorType, type DirectorContext } from '../directorTypes';
import { touchesCellArea, type CellArea } from '../gate/gateDirector';
import { chooseShelters, nearestWalk, walkSecondsFrom } from './shelterChoice';

export const SHELTER_STRIKE_DIRECTOR_TYPE = 'shelterStrike' as const;

/** A shelter counts as within reach when a hero gets there with this much of the warning to spare. */
const SPARE_SEC = 1;
/** Whose attack it is. */
const STRIKE_TEAM: TeamId = 'enemy';

export interface Shelter {
    /** Unique within the director. */
    id: string;
    /** Mission-global cells that are safe in here: the room, without its doorway. */
    area: CellArea;
    /** The doorway its gate closes. Not safe, and where the clock hangs. */
    doorway: CellArea;
    /** `openVariable` of the gate in its doorway: 0 while it is locked, 1 otherwise. */
    gateVariable?: string;
    /** `groupId` of the special tiles that light it. */
    lampGroupId: string;
}

export interface ShelterStrikeDirectorConfig {
    type: typeof SHELTER_STRIKE_DIRECTOR_TYPE;
    id: string;
    /** Everything it strikes, the shelters included. Outside it nobody is hit. Mission-global. */
    area: readonly CellArea[];
    shelters: readonly Shelter[];
    /** How many stay safe. */
    safeCount: number;
    /** The first strikes spare these (shelter ids), one entry each. After that it picks. */
    firstSafe?: readonly (readonly string[])[];
    /** At most one of these (shelter ids) is among the ones it picks: say, the ones with somebody dangerous in them. */
    neverTogether?: readonly string[];
    strike: {
        /** Whose picture and name a hit shows. */
        abilityId: string;
        damage: number;
        /** Turn based warning; see `warningSeconds`. */
        warnSec: number;
    };
    lockSec: number;
    /** Special tiles outside the shelters that go out as well. */
    lampGroupIds: readonly string[];
    cueVariable: string;
    /** It does not begin while every living hero is in one of these. */
    quietAreas?: readonly CellArea[];
    /** Abilities that hold a hero down: it does not begin while an enemy is casting one. */
    waitsForCasts?: readonly string[];
    /**
     * Longest it waits for a cast, a chain or an enemy in the way. Time that everybody spends in a quiet area does not
     * count.
     */
    maxWaitSec: number;
    /** Battle variable that is 1 from the beginning of the warning until the gates open again. */
    runningVariable?: string;
    /** Battle variable that rises by one with every strike that lands. */
    landedVariable?: string;
    stopWhenVariable?: string;
    /** A clock runs over the head of the first unit of this character as well (the one who rings the bell). */
    clockOverCharacterId?: string;
}

export type ShelterStrikePhase = 'idle' | 'waiting' | 'warning' | 'locked' | 'over';

export interface ShelterStrikeState {
    config: ShelterStrikeDirectorConfig;
    phase: ShelterStrikePhase;
    /**
     * World time the phase began and, for `warning` and `locked`, ends (0 for `idle` and `over`). For `waiting`: when
     * it begins at the latest, put off for as long as everybody is in a quiet area.
     */
    since: number;
    until: number;
    /** Ids of the shelters that are safe now (`warning`, `locked`) or were last time. */
    safe: string[];
    /** Strikes begun so far. */
    begun: number;
    /** `cueVariable` when last read, so only a rise counts. */
    cueSeen: number;
    /** Ids of the special tiles it has put out and not lit again. */
    lampsOut: string[];
}

/** The shelters that are safe now, or were last time. */
export function safeShelters({ config, safe }: ShelterStrikeState): Shelter[] {
    return config.shelters.filter((s) => safe.includes(s.id));
}

/** Would the strike land on somebody standing there, with these shelters safe? */
export function isStruckAt(state: ShelterStrikeState, at: { x: number; y: number }): boolean {
    return (
        state.config.area.some((area) => touchesCellArea(area, at)) &&
        !safeShelters(state).some(({ area }) => touchesCellArea(area, at))
    );
}

// --- Who is where ------------------------------------------------------------------

/** The living heroes: no pets, no illusions. Whom it looks out for, and whom it hits. */
function livingHeroes(engine: EngineContext): Unit[] {
    return engine.units.filter(
        (u) => u.isAlive() && u.isPlayerControlled() && !isCloneUnit(u) && peekPetState(u)?.ownerUnitId === undefined,
    );
}

function isEverybodyInQuiet({ quietAreas = [] }: ShelterStrikeDirectorConfig, heroes: readonly Unit[]): boolean {
    return heroes.every((hero) => quietAreas.some((area) => touchesCellArea(area, hero)));
}

/** The heroes it is fair to: the ones in the struck area. While there are none, all of them. */
function heroesInDanger({ area }: ShelterStrikeDirectorConfig, heroes: readonly Unit[]): readonly Unit[] {
    const inArea = heroes.filter((hero) => area.some((a) => touchesCellArea(a, hero)));
    return inArea.length > 0 ? inArea : heroes;
}

function isHoldingCastRunning({ waitsForCasts = [] }: ShelterStrikeDirectorConfig, engine: EngineContext): boolean {
    return engine.units.some(
        (u) => u.isAlive() && u.teamId === STRIKE_TEAM && u.activeAbilities.some((a) => waitsForCasts.includes(a.abilityId)),
    );
}

const isOnChain = (hero: Unit): boolean => chainOn(hero) !== null;

/** For each shelter: an enemy stands in its doorway. The stake of a chain does not count: one gets past it. */
function doorwaysBlocked({ shelters }: ShelterStrikeDirectorConfig, engine: EngineContext): boolean[] {
    const enemies = engine.units.filter((u) => u.isAlive() && u.teamId === STRIKE_TEAM && !hasUnitTag(u, UnitTag.Structure));
    return shelters.map(({ doorway }) => enemies.some((u) => touchesCellArea(doorway, u, u.radius)));
}

/** The longest walk that still leaves some of the warning. */
function longestFairWalk({ strike }: ShelterStrikeDirectorConfig, engine: EngineContext): number {
    return Math.max(0, warningSeconds(engine, strike.warnSec) - SPARE_SEC);
}

interface HeroWalks {
    /** Seconds to each shelter, in the order of the config. Infinity with an enemy in the way, unless all are. */
    walks: number[];
    /** No shelter is in reach, but one would be without the chain or the enemy in the way: both pass. */
    isHeldAway: boolean;
}

function walksToShelters(config: ShelterStrikeDirectorConfig, heroes: readonly Unit[], engine: EngineContext): HeroWalks[] {
    const withinSec = longestFairWalk(config, engine);
    const isInReach = (sec: number): boolean => sec <= withinSec;
    const isBlocked = doorwaysBlocked(config, engine);
    return heroes.map((hero) => {
        const walkTo = walkSecondsFrom(engine, hero);
        const all = config.shelters.map(({ area }) => walkTo(area));
        const free = all.map((sec, i) => (sec > 0 && isBlocked[i] ? Infinity : sec));
        if (free.some(isInReach)) return { walks: free, isHeldAway: false };
        return { walks: all, isHeldAway: isOnChain(hero) || all.some(isInReach) };
    });
}

function isSomebodyHeldAway(config: ShelterStrikeDirectorConfig, heroes: readonly Unit[], engine: EngineContext): boolean {
    return walksToShelters(config, heroesInDanger(config, heroes), engine).some(({ isHeldAway }) => isHeldAway);
}

// --- The four steps ----------------------------------------------------------------

function enter(state: ShelterStrikeState, phase: ShelterStrikePhase, since: number, until = 0): void {
    state.phase = phase;
    state.since = since;
    state.until = until;
}

/** Nothing stands in the way of the warning any more. Without a living hero there is nobody to warn. */
function mayBegin(state: ShelterStrikeState, { engine, gameTime }: DirectorContext): boolean {
    const { config } = state;
    const heroes = livingHeroes(engine);
    if (isEverybodyInQuiet(config, heroes)) {
        state.until = gameTime + config.maxWaitSec;
        return false;
    }
    if (gameTime >= state.until) return true;
    return !isHoldingCastRunning(config, engine) && !isSomebodyHeldAway(config, heroes, engine);
}

/** Ids of the shelters the next strike spares. */
function pickSafe({ config, begun, safe }: ShelterStrikeState, engine: EngineContext): string[] {
    const { shelters, safeCount, firstSafe = [], neverTogether = [] } = config;
    const heroes = heroesInDanger(config, livingHeroes(engine));
    const walks = walksToShelters(config, heroes, engine).map((hero) => hero.walks);
    const withinSec = longestFairWalk(config, engine);
    const indexesOf = (ids: readonly string[]): number[] => ids.map((id) => shelters.findIndex((s) => s.id === id));

    const byHand = firstSafe[begun];
    if (byHand) {
        const inReach = walks.map((hero) => nearestWalk(hero, indexesOf(byHand)) <= withinSec);
        if (inReach.some(Boolean) && heroes.every((hero, i) => inReach[i] || !isOnChain(hero))) return [...byHand];
    }
    return chooseShelters(walks, shelters.length, {
        count: safeCount,
        withinSec,
        last: indexesOf(safe),
        neverTogether: indexesOf(neverTogether),
    }).map((i) => shelters[i]!.id);
}

/** Put out every lamp but those of the safe shelters. One that was out already is not ours to light again. */
function putLampsOut(state: ShelterStrikeState, engine: EngineContext): void {
    const { lampGroupIds, shelters } = state.config;
    const groups = new Set([...lampGroupIds, ...shelters.map((s) => s.lampGroupId)]);
    for (const { lampGroupId } of safeShelters(state)) groups.delete(lampGroupId);
    for (const tile of engine.specialTiles) {
        if (tile.dormant || tile.groupId === undefined || !groups.has(tile.groupId)) continue;
        extinguishTile(tile, false);
        state.lampsOut.push(tile.id);
    }
}

function lightLamps(state: ShelterStrikeState, engine: EngineContext): void {
    for (const tile of engine.specialTiles) {
        if (state.lampsOut.includes(tile.id)) wakeSpecialTile(engine.eventBus, tile);
    }
    state.lampsOut = [];
}

function setGates(state: ShelterStrikeState, engine: EngineContext, open: 0 | 1): void {
    for (const { gateVariable } of safeShelters(state)) {
        if (gateVariable !== undefined) setBattleVariable(engine, gateVariable, open);
    }
}

function setRunning({ runningVariable }: ShelterStrikeDirectorConfig, engine: EngineContext, running: 0 | 1): void {
    if (runningVariable !== undefined) setBattleVariable(engine, runningVariable, running);
}

function warn(state: ShelterStrikeState, { engine, gameTime }: DirectorContext): void {
    state.safe = pickSafe(state, engine);
    state.begun++;
    enter(state, 'warning', gameTime, gameTime + warningSeconds(engine, state.config.strike.warnSec));
    putLampsOut(state, engine);
    setRunning(state.config, engine, 1);
}

/** Where it comes from: the one who rings, else the middle of the whole area. */
function strikeOrigin({ area, clockOverCharacterId }: ShelterStrikeDirectorConfig, engine: EngineContext): { x: number; y: number; unitId: string } {
    const ringer =
        clockOverCharacterId !== undefined && engine.units.find((u) => u.characterId === clockOverCharacterId && u.isAlive());
    if (ringer) return { x: ringer.x, y: ringer.y, unitId: ringer.id };
    const middle = (from: number, to: number): number => ((from + to) / 2) * CELL_SIZE;
    return {
        x: middle(Math.min(...area.map((a) => a.col)), Math.max(...area.map((a) => a.col + a.cols))),
        y: middle(Math.min(...area.map((a) => a.row)), Math.max(...area.map((a) => a.row + a.rows))),
        // Nobody's: no unit has this id.
        unitId: '',
    };
}

function land(state: ShelterStrikeState, { engine, gameTime }: DirectorContext): void {
    const { config } = state;
    const { abilityId, damage } = config.strike;
    const from = strikeOrigin(config, engine);
    const struck = livingHeroes(engine).filter((hero) => isStruckAt(state, hero));
    for (const unit of filterCombatHitTargets(struck, gameTime)) {
        tryDamageOrBlock(unit, {
            engine,
            gameTime,
            eventBus: engine.eventBus,
            attackerX: from.x,
            attackerY: from.y,
            attackerId: from.unitId,
            abilityId,
            damage,
            attackType: 'melee',
        });
    }
    enter(state, 'locked', gameTime, gameTime + config.lockSec);
    setGates(state, engine, 0);
    const { landedVariable } = config;
    if (landedVariable !== undefined) setBattleVariable(engine, landedVariable, getBattleVariable(engine, landedVariable) + 1);
}

/** Everything as it was before the warning. */
function clearUp(state: ShelterStrikeState, engine: EngineContext): void {
    if (state.phase === 'locked') setGates(state, engine, 1);
    if (state.phase === 'warning' || state.phase === 'locked') setRunning(state.config, engine, 0);
    lightLamps(state, engine);
}

// --- The director --------------------------------------------------------------------

/** Has the cue variable gone up since the last look? */
function cueRose(state: ShelterStrikeState, engine: EngineContext): boolean {
    const cue = getBattleVariable(engine, state.config.cueVariable);
    const rose = cue > state.cueSeen;
    state.cueSeen = cue;
    return rose;
}

export const SHELTER_STRIKE_DIRECTOR = defineDirectorType<ShelterStrikeDirectorConfig, ShelterStrikeState>({
    id: SHELTER_STRIKE_DIRECTOR_TYPE,
    create(config, { engine }) {
        const ids = config.shelters.map((s) => s.id);
        const named = [...(config.firstSafe ?? []).flat(), ...(config.neverTogether ?? [])];
        const unknown = named.find((id) => !ids.includes(id));
        if (unknown !== undefined) throw new Error(`shelterStrike ${config.id}: there is no shelter "${unknown}"`);
        return {
            config: structuredClone(config),
            phase: 'idle',
            since: 0,
            until: 0,
            safe: [],
            begun: 0,
            cueSeen: getBattleVariable(engine, config.cueVariable),
            lampsOut: [],
        };
    },
    tick(state, ctx) {
        // World time stands still, and so does the strike.
        if (ctx.dt <= 0) return;
        const { config } = state;
        const { engine, gameTime } = ctx;
        if (config.stopWhenVariable !== undefined && getBattleVariable(engine, config.stopWhenVariable) >= 1) {
            clearUp(state, engine);
            enter(state, 'over', gameTime);
            return 'finished';
        }
        if (state.phase === 'warning' && gameTime >= state.until) {
            land(state, ctx);
        } else if (state.phase === 'locked' && gameTime >= state.until) {
            clearUp(state, engine);
            enter(state, 'idle', gameTime);
        }
        if (cueRose(state, engine) && state.phase === 'idle') enter(state, 'waiting', gameTime, gameTime + config.maxWaitSec);
        if (state.phase === 'waiting' && mayBegin(state, ctx)) warn(state, ctx);
    },
    toJSON: (state) => structuredClone(state) as unknown as Record<string, unknown>,
    fromJSON: (data) => structuredClone(data) as unknown as ShelterStrikeState,
});
