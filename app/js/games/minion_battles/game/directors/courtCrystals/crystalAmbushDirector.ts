/**
 * Crystal Ambush director: every so often a dark crystal (`court_crystal`) rises near a random hero, makes one attack
 * and shatters. A way for someone far off to threaten the party with attacks they unlock as the battle goes on.
 *
 * - **Attacks:** each is available while its `whenVariable` is 1 or more; one is picked at random each time. `ram`
 *   (1404) aims at the hero, `nova` (1408) bursts where the crystal rose, `glide` (1409) lands on the hero's spot.
 * - **Timer:** world time (a Time Stop holds it). While nothing is unlocked it starts over, so nothing is saved up and
 *   the first attack comes a full interval after the first unlock.
 * - **Place:** a random free cell 3 to 4 tiles from the hero with an open line to them. With none it tries again, with
 *   new picks, a second later.
 * - **The crystal** is past its time from the start and only finishes its cast (`ephemeralExpiryPolicy: 'finishCast'`),
 *   so the director never has to track it, and it does not need a master to stay.
 * - **Finished** once `stopWhenVariable` is 1 or more. A crystal already attacking finishes its attack.
 */

import {
    CRYSTAL_BURST_ABILITY_ID,
    CRYSTAL_GLIDE_ABILITY_ID,
    CRYSTAL_RAM_ABILITY_ID,
    crystalLandingPulse,
} from '../../../card_defs/14_enemy_court_magician/courtMagicianConstants';
import { ENEMY_COURT_CRYSTAL } from '../../../constants/enemyConstants';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { getBattleVariable } from '../../battleVariables';
import type { EngineContext } from '../../EngineContext';
import { ROUND_DURATION } from '../../gameConstants';
import { enemySpawnDefToSpawnDefinition } from '../../units/spawning/adapters';
import { spawnUnit } from '../../units/spawning/spawnUnit';
import type { Unit } from '../../units/Unit';
import { defineDirectorType, type DirectorContext } from '../directorTypes';
import { castCrystalAbility, livingHeroes, openGroundInSight } from './crystalPatternDirector';

export const CRYSTAL_AMBUSH_DIRECTOR_TYPE = 'crystalAmbush' as const;

/** How far from the hero a crystal rises, in tiles. */
export const CRYSTAL_AMBUSH_MIN_TILES = 3;
export const CRYSTAL_AMBUSH_MAX_TILES = 4;
/** Wait before trying again when there was no open ground near the hero. */
const BLOCKED_RETRY_SECONDS = 1;

export type CrystalAmbushAttackKind = 'ram' | 'nova' | 'glide';

export interface CrystalAmbushAttack {
    kind: CrystalAmbushAttackKind;
    /** Battle variable: the attack is available while it is 1 or more. */
    whenVariable: string;
}

export interface CrystalAmbushDirectorConfig {
    type: typeof CRYSTAL_AMBUSH_DIRECTOR_TYPE;
    id: string;
    /** Rounds between attacks. */
    intervalRounds: number;
    attacks: readonly CrystalAmbushAttack[];
    /** Battle variable: no more attacks once it is 1 or more. */
    stopWhenVariable?: string;
}

export interface CrystalAmbushDirectorState {
    intervalRounds: number;
    attacks: CrystalAmbushAttack[];
    stopWhenVariable?: string;
    /** World time of the next attack. */
    nextAt: number;
}

/** Start `kind`'s attack from `crystal` at `hero`. */
function attackWith(engine: EngineContext, crystal: Unit, kind: CrystalAmbushAttackKind, hero: Unit): void {
    switch (kind) {
        case 'ram':
            castCrystalAbility(engine, crystal, CRYSTAL_RAM_ABILITY_ID, hero);
            return;
        case 'nova':
            castCrystalAbility(engine, crystal, CRYSTAL_BURST_ABILITY_ID);
            return;
        case 'glide':
            castCrystalAbility(engine, crystal, CRYSTAL_GLIDE_ABILITY_ID, hero);
            return;
    }
}

/** One item at random, from the high bits of a 16-bit draw: the RNG's low bits repeat in short cycles. */
function pickOne<T>(engine: EngineContext, items: readonly T[]): T | undefined {
    if (items.length === 0) return undefined;
    return items[Math.floor((engine.generateRandomInteger(0, 0xffff) / 0x10000) * items.length)];
}

/** Raise a crystal near a random hero and start its attack. False when there was no room for it. */
function ambush(attacks: readonly CrystalAmbushAttack[], ctx: DirectorContext): boolean {
    const { engine } = ctx;
    const attack = pickOne(engine, attacks);
    const hero = pickOne(engine, livingHeroes(engine));
    if (!attack || !hero) return false;
    const spot = pickOne(
        engine,
        openGroundInSight(engine, hero, CRYSTAL_AMBUSH_MIN_TILES * CELL_SIZE, CRYSTAL_AMBUSH_MAX_TILES * CELL_SIZE),
    );
    if (!spot) return false;
    const [crystal] = spawnUnit(
        engine,
        {
            ...enemySpawnDefToSpawnDefinition(ENEMY_COURT_CRYSTAL),
            placement: { kind: 'fixedWorld', ...spot },
            ephemeralDespawnAtGameTime: ctx.gameTime,
            ephemeralExpiryPolicy: 'finishCast',
        },
        // No rise animation: the attack's own windup is the warning, and it starts now.
        'abilitySpawn',
    );
    if (!crystal) return false;
    engine.addEffect(crystalLandingPulse(crystal));
    attackWith(engine, crystal, attack.kind, hero);
    return true;
}

export const CRYSTAL_AMBUSH_DIRECTOR = defineDirectorType<CrystalAmbushDirectorConfig, CrystalAmbushDirectorState>({
    id: CRYSTAL_AMBUSH_DIRECTOR_TYPE,
    create: (config, ctx) => ({
        intervalRounds: config.intervalRounds,
        attacks: config.attacks.map((a) => ({ kind: a.kind, whenVariable: a.whenVariable })),
        ...(config.stopWhenVariable !== undefined ? { stopWhenVariable: config.stopWhenVariable } : {}),
        nextAt: ctx.gameTime + config.intervalRounds * ROUND_DURATION,
    }),
    tick(state, ctx) {
        const { engine } = ctx;
        if (state.stopWhenVariable !== undefined && getBattleVariable(engine, state.stopWhenVariable) >= 1) {
            return 'finished';
        }
        if (ctx.dt <= 0) return;
        const unlocked = state.attacks.filter((a) => getBattleVariable(engine, a.whenVariable) >= 1);
        const nextInterval = ctx.gameTime + state.intervalRounds * ROUND_DURATION;
        if (unlocked.length === 0) {
            state.nextAt = nextInterval;
            return;
        }
        if (ctx.gameTime < state.nextAt) return;
        state.nextAt = ambush(unlocked, ctx) ? nextInterval : ctx.gameTime + BLOCKED_RETRY_SECONDS;
    },
    toJSON: (s) => ({
        intervalRounds: s.intervalRounds,
        attacks: s.attacks.map((a) => ({ ...a })),
        ...(s.stopWhenVariable !== undefined ? { stopWhenVariable: s.stopWhenVariable } : {}),
        nextAt: s.nextAt,
    }),
    fromJSON: (d) => ({
        intervalRounds: Number(d.intervalRounds),
        attacks: (d.attacks as CrystalAmbushAttack[]).map((a) => ({ ...a })),
        ...(typeof d.stopWhenVariable === 'string' ? { stopWhenVariable: d.stopWhenVariable } : {}),
        nextAt: Number(d.nextAt),
    }),
});
