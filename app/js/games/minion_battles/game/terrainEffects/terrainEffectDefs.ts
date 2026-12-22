/**
 * Gameplay definitions for terrain effect types (ground / air layer effects).
 *
 * Render-only visuals live in `game/GameRenderer/terrainEffectDefs.ts`; this registry holds
 * gameplay flags that belong to the effect *type* rather than to each serialized record
 * (see the `game-object-def-pattern` skill).
 */

import type { CreatureType } from '../units/unit_defs/unitDef';
import { terrainListIncludes, TerrainType } from '../../terrain/TerrainType';

// Kept dependency-free at runtime on purpose (type-only imports above, plus the import-free
// `TerrainType` enum): `terrain/TerrainManager.ts`
// reaches this file through `terrainClearing.ts`, so it must not pull in unit defs / pixi.
// `tileTransitions.ts` re-exports these.
export const BRAMBLE_SLOW_EFFECT_TYPE = 'bramble_slow';
export const DARK_THORN_EFFECT_TYPE = 'dark_thorn';
/** The Garden Heart's Creeper thorns: Wild, they hurt every grounded creature except plants (dark creatures included). */
export const GARDEN_THORN_EFFECT_TYPE = 'garden_thorn';
export const MIASMA_EFFECT_TYPE = 'miasma';
export const FROZEN_FIELD_EFFECT_TYPE = 'frozen_field';

/** Which creature types a hazard hurts: only the listed types, or everyone except them. */
export type CreatureFilter = { only: readonly CreatureType[] } | { except: readonly CreatureType[] };

/**
 * Thorn behaviour for a ground effect type: a grounded unit that ENTERS the cell (or LANDS on it
 * from the air) takes damage; standing on it does nothing. Each trigger uses the thorns up a little;
 * after `uses` triggers they are removed. See `terrainEffects/thorns.ts`.
 */
export interface ThornsDef {
    /** Units the thorns can hurt; everyone else walks over them untouched (and doesn't consume them). */
    hurts: CreatureFilter;
    enterDamage: number;
    landDamage: number;
    /**
     * Triggers (damaging a unit) before the effect is removed; omit for thorns that never wear out.
     * A placement may override it per cell with `params.thornUses` (Bramble Patch: 5).
     */
    uses?: number;
}

/** Per-cell override of `ThornsDef.uses`, set by the placing ability. */
export const THORN_USES_PARAM = 'thornUses';
/** Per-cell count of triggers so far (mutable state, serialized with the params). */
export const THORN_HITS_TAKEN_PARAM = 'thornHitsTaken';

interface ThornRecordLike {
    effectType: string;
    params?: Record<string, unknown>;
}

/** Triggers this thorn cell survives in total, or undefined when it never wears out. */
export function getThornUses(record: ThornRecordLike): number | undefined {
    const override = record.params?.[THORN_USES_PARAM];
    if (typeof override === 'number') return override;
    return getTerrainEffectDef(record.effectType)?.thorns?.uses;
}

/** Triggers this thorn cell has taken so far. */
export function getThornHitsTaken(record: ThornRecordLike): number {
    const taken = record.params?.[THORN_HITS_TAKEN_PARAM];
    return typeof taken === 'number' ? taken : 0;
}

/**
 * Which of `stageCount` worn looks to show: 0 = untouched, `stageCount` = most worn. Spreads the
 * stages over the hits before the last (5 uses, 4 stages: hits 1-4 show stages 1-4).
 */
export function getThornWearStage(record: ThornRecordLike, stageCount: number): number {
    const uses = getThornUses(record);
    const taken = getThornHitsTaken(record);
    if (uses === undefined || uses <= 1 || taken <= 0 || stageCount <= 0) return 0;
    return Math.min(stageCount, Math.ceil((taken * stageCount) / (uses - 1)));
}

/** Damage when a grounded unit steps onto thorns. */
export const THORN_ENTER_DAMAGE = 2;
/** Damage when a unit lands (from knockback / lift) on thorns. */
export const THORN_LAND_DAMAGE = 4;
/** Thornbinder `dark_thorn` enter damage (same as shared thorn enter). */
export const DARK_THORN_ENTER_DAMAGE = THORN_ENTER_DAMAGE;
/** Thornbinder `dark_thorn` land damage (2x shared thorn land). */
export const DARK_THORN_LAND_DAMAGE = THORN_LAND_DAMAGE * 2;

/**
 * Who a standing hazard hurts: a creature filter, or `'enemiesOfOwner'` for every unit whose team is
 * hostile to the record's `teamId` (the placing unit's team). An ownerless record (no `teamId`) hurts
 * nobody under `'enemiesOfOwner'`.
 */
export type StandingDamageTargets = CreatureFilter | 'enemiesOfOwner';

/** Per-record override of `StandingDamageDef.damage`, read when the def sets `damageFromRecord`. */
export const STANDING_DAMAGE_PARAM = 'damage';

/**
 * Lingering hazard: every `intervalSec` of world time, each matching unit standing in a cell the
 * effect owns takes `damage`. Air effects hit grounded and airborne units alike; ground effects
 * skip airborne units. See `terrainEffects/standingDamage.ts`.
 */
export interface StandingDamageDef {
    hurts: StandingDamageTargets;
    damage: number;
    intervalSec: number;
    /**
     * Seconds of hard stun each pulse also applies (after the damage), through `tryApplyHardCcStun`,
     * so boss CC armour absorbs it like any other stun. Omit for a damage-only hazard.
     */
    stunSec?: number;
    /**
     * When true, a numeric `params[STANDING_DAMAGE_PARAM]` on the record wins over `damage`, so the
     * placing ability can scale it (damage modifiers, upgrades). `damage` is the fallback.
     */
    damageFromRecord?: boolean;
}

/**
 * Lingering time slow: while a matching unit stands in a cell the effect owns, it gains a world-time
 * tempo debuff (`standingTimeSlow.ts`). Air effects include airborne units; ground effects skip them.
 * The debuff's own countdown is world time, so the unit's slowed clock does not stretch it.
 */
export interface StandingTimeSlowDef {
    /** Who is slowed. `'enemiesOfOwner'` needs the record's `teamId`; an ownerless record slows nobody. */
    affects: StandingDamageTargets;
    /** Stacking key. The same id refreshes; a longer duration already on the unit is left in place. */
    sourceId: string;
    /** Local-time rate. `0.8` is 20% slower. No focal: the world does not slow with them. */
    tempo: number;
    /** World seconds the debuff lasts from each application. */
    durationSec: number;
    /** Tempo-aura colour. Omit for the default violet. */
    auraColor?: number;
}

/** Shared id for every Miasma time slow (the cloud and Husk Grasp). They do not stack. */
export const MIASMA_SLOW_SOURCE_ID = 'miasma_slow';
/** Local time per world second while Miasma-slowed: 30% slower. */
export const MIASMA_SLOW_TEMPO = 0.7;
/** World seconds of slow from standing in a Miasma cloud. */
export const MIASMA_CLOUD_SLOW_SEC = 1;
/** World seconds of slow from Husk Grasp's release. */
export const MIASMA_GRAB_SLOW_SEC = 5;
/** Tempo aura for the Miasma slow: the husk's gas green, not the violet haste aura. */
export const MIASMA_SLOW_AURA_COLOR = 0x8fa35a;
/** How long a cell of Miasma lingers, in seconds, whichever Husk ability placed it. */
export const MIASMA_DURATION_SEC = 4;

/** Frozen Field: damage per pulse to the owner's enemies standing on the ice (fallback; see `damageFromRecord`). */
export const FROZEN_FIELD_DAMAGE = 4;
/** Seconds between Frozen Field pulses. */
export const FROZEN_FIELD_INTERVAL_SEC = 0.5;
/** Stun each Frozen Field pulse applies; longer than the interval, so a unit held on the ice stays stunned. */
export const FROZEN_FIELD_STUN_SEC = 0.6;

/** Terrain a ground growth (thorns, brambles) cannot take root on: rock (and its variants), sealed floor and every depth of water. */
export const ROCK_AND_WATER_TERRAIN: readonly TerrainType[] = [
    TerrainType.Rock,
    TerrainType.Impassable,
    TerrainType.SealedFloor,
    TerrainType.ShallowWater,
    TerrainType.Water,
    TerrainType.DeepWater,
];

export interface TerrainEffectDef {
    effectType: string;
    layer: 'ground' | 'air';
    /** Player-facing name (Terrain Details panel, tooltips). */
    displayName: string;
    /**
     * Player-facing text that replaces the generated description (`describeTerrainEffect` in
     * `terrain/terrainDescription.ts`). Omit to describe the effect from its def and params.
     */
    description?: string;
    /** When true, terrain clearing (scour / gust / blast) never removes this effect. */
    clearResistant?: boolean;
    /** Present on thorn-style hazards (enter / land damage, optionally consumed). */
    thorns?: ThornsDef;
    /** Present on lingering hazards that hurt units standing inside them. */
    standingDamage?: StandingDamageDef;
    /** Present on lingering clouds that apply a world-time tempo debuff to matching units. */
    standingTimeSlow?: StandingTimeSlowDef;
    /**
     * Effective terrain this effect cannot exist on. Cells of these types are skipped when the
     * effect is placed, and the effect is wiped from a cell whose floor becomes one of them
     * (`TerrainLayerManager.add` / `clearBlockedEffects`).
     */
    blockedOn?: readonly TerrainType[];
}

export const TERRAIN_EFFECT_DEFS: Readonly<Record<string, TerrainEffectDef>> = {
    [BRAMBLE_SLOW_EFFECT_TYPE]: {
        effectType: BRAMBLE_SLOW_EFFECT_TYPE,
        displayName: 'Brambles',
        layer: 'ground',
        thorns: {
            hurts: { only: ['dark_creature'] },
            enterDamage: THORN_ENTER_DAMAGE,
            landDamage: THORN_LAND_DAMAGE,
            uses: 1,
        },
        blockedOn: ROCK_AND_WATER_TERRAIN,
    },
    [DARK_THORN_EFFECT_TYPE]: {
        effectType: DARK_THORN_EFFECT_TYPE,
        displayName: 'Dark Thorns',
        layer: 'ground',
        thorns: {
            hurts: { except: ['dark_creature'] },
            enterDamage: DARK_THORN_ENTER_DAMAGE,
            landDamage: DARK_THORN_LAND_DAMAGE,
            uses: 1,
        },
        blockedOn: ROCK_AND_WATER_TERRAIN,
    },
    [GARDEN_THORN_EFFECT_TYPE]: {
        effectType: GARDEN_THORN_EFFECT_TYPE,
        displayName: 'Garden Thorns',
        layer: 'ground',
        thorns: {
            hurts: { except: ['nature'] },
            enterDamage: DARK_THORN_ENTER_DAMAGE,
            landDamage: DARK_THORN_LAND_DAMAGE,
            uses: 1,
        },
        blockedOn: ROCK_AND_WATER_TERRAIN,
    },
    [MIASMA_EFFECT_TYPE]: {
        effectType: MIASMA_EFFECT_TYPE,
        displayName: 'Miasma',
        layer: 'air',
        standingTimeSlow: {
            affects: 'enemiesOfOwner',
            sourceId: MIASMA_SLOW_SOURCE_ID,
            tempo: MIASMA_SLOW_TEMPO,
            durationSec: MIASMA_CLOUD_SLOW_SEC,
            auraColor: MIASMA_SLOW_AURA_COLOR,
        },
    },
    [FROZEN_FIELD_EFFECT_TYPE]: {
        effectType: FROZEN_FIELD_EFFECT_TYPE,
        displayName: 'Frozen Field',
        layer: 'ground',
        standingDamage: {
            hurts: 'enemiesOfOwner',
            damage: FROZEN_FIELD_DAMAGE,
            intervalSec: FROZEN_FIELD_INTERVAL_SEC,
            stunSec: FROZEN_FIELD_STUN_SEC,
            damageFromRecord: true,
        },
    },
};

/** Look up the gameplay def for an effect type. Unknown types have no def and are clearable. */
export function getTerrainEffectDef(effectType: string): TerrainEffectDef | undefined {
    return Object.prototype.hasOwnProperty.call(TERRAIN_EFFECT_DEFS, effectType)
        ? TERRAIN_EFFECT_DEFS[effectType]
        : undefined;
}

/**
 * True when `effectType`'s def forbids it on `terrainType` (see `TerrainEffectDef.blockedOn`).
 * Variants match their base type (`terrainListIncludes`), so Brick blocks wherever Rock does.
 */
export function isEffectBlockedOn(effectType: string, terrainType: TerrainType): boolean {
    const blockedOn = getTerrainEffectDef(effectType)?.blockedOn;
    return blockedOn ? terrainListIncludes(blockedOn, terrainType) : false;
}
