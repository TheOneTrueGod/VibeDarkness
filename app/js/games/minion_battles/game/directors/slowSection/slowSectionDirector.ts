/**
 * Slow section director: time crawls in one slice of a closing area, for the heroes only. Their steps and casts run at
 * `tempo` there; projectiles, the owner and its creatures keep their pace, which is what makes it a place to avoid.
 *
 * - It starts once the owner's health is at or below `fromHealthBelow`, in a random slice (seeded).
 * - Each rise of `cueVariable` (a battle variable, e.g. raised by the boss's bell) moves it to another slice. A rise
 *   while a move is already announced is not saved up.
 * - Every move is told `warnSec` ahead: the next slice is marked while the old one keeps its hold, then they swap.
 * - Without a living owner there is no slow and no warning.
 */

import { applyTimeSlow } from '../../../buffs/TimeDilationBuff';
import { sliceAt, type AreaSections } from '../../arenas/areaSections';
import { getClosingArea, type ClosingAreaView } from '../../arenas/closingAreaView';
import { getBattleVariable } from '../../battleVariables';
import type { EngineContext } from '../../EngineContext';
import { areEnemies } from '../../teams';
import type { Unit } from '../../units/Unit';
import { defineDirectorType, type DirectorContext } from '../directorTypes';

export const SLOW_SECTION_DIRECTOR_TYPE = 'slowSection' as const;

/** World seconds each refresh of the slow lasts: how long it lingers on a hero who steps out. */
const SLOW_REFRESH_SEC = 0.25;
/** Draw span for picking a slice (2^30): the engine RNG's low bits cycle, so a small range would repeat. */
const RNG_SPAN = 0x40000000;

export interface SlowSectionDirectorConfig {
    type: typeof SLOW_SECTION_DIRECTOR_TYPE;
    id: string;
    areaId: string;
    ownerCharacterId: string;
    sections: AreaSections;
    fromHealthBelow: number;
    cueVariable: string;
    warnSec: number;
    /** Local time per world second while standing in it. */
    tempo: number;
    /** Stacking key of the slow (see `applyTimeSlow`). */
    slowSourceId: string;
    color: number;
}

export interface SlowSectionState {
    config: SlowSectionDirectorConfig;
    /** The slow slice, or null while there is none. */
    slice: number | null;
    /** The slice it moves to, and the world time it does. */
    next: { slice: number; announcedAt: number; at: number } | null;
    /** `cueVariable` when last read, so only a rise counts. */
    cueSeen: number;
}

/** Read the cue variable: true when it rose since the last read. */
function cueRose(state: SlowSectionState, engine: EngineContext): boolean {
    const value = getBattleVariable(engine, state.config.cueVariable);
    const rose = value > state.cueSeen;
    state.cueSeen = value;
    return rose;
}

/** Announce a move to a random slice other than the slow one. */
function announce(state: SlowSectionState, { engine, gameTime }: DirectorContext): void {
    const { sections, warnSec } = state.config;
    const others = Array.from({ length: sections.slices }, (_, i) => i).filter((i) => i !== state.slice);
    if (others.length === 0) return;
    const roll = engine.generateRandomInteger(0, RNG_SPAN - 1) / RNG_SPAN;
    state.next = { slice: others[Math.floor(roll * others.length)]!, announcedAt: gameTime, at: gameTime + warnSec };
}

function slowHeroes(state: SlowSectionState, engine: EngineContext, owner: Unit, area: ClosingAreaView): void {
    const { sections, slowSourceId, tempo, color } = state.config;
    const { rect, centre } = area;
    for (const unit of engine.units) {
        if (!unit.isAlive() || !areEnemies(owner.teamId, unit.teamId)) continue;
        const inArea =
            unit.x >= rect.x && unit.y >= rect.y && unit.x <= rect.x + rect.w && unit.y <= rect.y + rect.h;
        if (!inArea || sliceAt(sections, centre, unit.x, unit.y) !== state.slice) continue;
        applyTimeSlow(
            unit,
            { sourceId: slowSourceId, tempo, durationSec: SLOW_REFRESH_SEC, auraColor: color },
            engine.gameTime,
            engine.roundNumber,
            engine.eventBus,
        );
    }
}

export const SLOW_SECTION_DIRECTOR = defineDirectorType<SlowSectionDirectorConfig, SlowSectionState>({
    id: SLOW_SECTION_DIRECTOR_TYPE,
    create: (config, ctx) => ({
        config: structuredClone(config),
        slice: null,
        next: null,
        cueSeen: getBattleVariable(ctx.engine, config.cueVariable),
    }),
    tick(state, ctx) {
        const { engine, gameTime } = ctx;
        const { config } = state;
        const cued = cueRose(state, engine);
        const owner = engine.units.find((u) => u.characterId === config.ownerCharacterId && u.isAlive());
        const area = getClosingArea(engine, config.areaId);
        if (!owner || !area) {
            state.slice = null;
            state.next = null;
            return;
        }
        if (state.next && gameTime >= state.next.at) {
            state.slice = state.next.slice;
            state.next = null;
        }
        const due = state.slice === null ? owner.hp / owner.maxHp <= config.fromHealthBelow : cued;
        if (due && !state.next) announce(state, ctx);
        if (state.slice !== null) slowHeroes(state, engine, owner, area);
    },
    toJSON: (state) => structuredClone(state) as unknown as Record<string, unknown>,
    fromJSON: (data) => structuredClone(data) as unknown as SlowSectionState,
});
