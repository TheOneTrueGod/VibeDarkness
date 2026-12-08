/**
 * Player-facing descriptions of terrain and terrain layer effects, generated from their defs.
 *
 * `describeTerrain(type)` reads `TerrainProperties` (speed, blocking, water hazards, durability,
 * projectile wear, access gates); `describeTerrainEffect(record)` reads the effect's gameplay def
 * (`game/terrainEffects/terrainEffectDefs.ts`: thorns, standing damage, time slow) and the record's
 * params (`slowMult`, thorn uses, damage). A def's `description` replaces the generated text, so
 * content only writes prose when the generator cannot say it. New properties should teach these
 * generators a sentence rather than every terrain getting hand-written copy.
 *
 * Pure: no engine, DOM or Pixi, so it runs in tests and the Storybook.
 */

import type { CreatureType } from '../game/units/unit_defs/unitDef';
import {
    getTerrainEffectDef,
    getThornHitsTaken,
    getThornUses,
    STANDING_DAMAGE_PARAM,
    type CreatureFilter,
    type StandingDamageTargets,
    type TerrainEffectDef,
} from '../game/terrainEffects/terrainEffectDefs';
import { TERRAIN_HAZARD_DEFS } from '../game/terrainHazards/terrainHazardDefs';
import { TERRAIN_PROPERTIES, TerrainType, type TerrainProperties } from './TerrainType';

/** Speed change (as a fraction) below which a terrain counts as normal speed. */
const SPEED_EPSILON = 0.005;

/** "25% slower" / "50% faster" for a speed multiplier, or null at normal speed. */
export function describeSpeedChange(multiplier: number): string | null {
    const delta = multiplier - 1;
    if (Math.abs(delta) < SPEED_EPSILON) return null;
    const pct = Math.round(Math.abs(delta) * 100);
    return `${pct}% ${delta < 0 ? 'slower' : 'faster'}`;
}

/** "a", "b and c", "a, b and c". */
function joinList(items: readonly string[]): string {
    if (items.length <= 1) return items[0] ?? '';
    return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

function nameOf(type: TerrainType): string {
    return TERRAIN_PROPERTIES[type]?.name ?? 'unknown terrain';
}

/** Generated sentences for a terrain's properties (no `description` override applied). */
function generatedTerrainSentences(props: TerrainProperties): string[] {
    const sentences: string[] = [];
    const name = props.name;

    if (props.passable) {
        const speed = describeSpeedChange(props.speedMultiplier);
        if (speed) sentences.push(`Move ${speed} on ${name}.`);
    } else if (props.forcedEntryHazard) {
        sentences.push(`Too deep to walk through.`);
    } else {
        const blocks = ['movement'];
        if (props.blocksProjectiles) blocks.push('projectiles');
        if (props.blocksVision) blocks.push('sight');
        sentences.push(`Blocks ${joinList(blocks)}.`);
    }

    if (props.passable) {
        const blocks: string[] = [];
        if (props.blocksProjectiles) blocks.push('projectiles');
        if (props.blocksVision) blocks.push('sight');
        if (blocks.length > 0) sentences.push(`Stops ${joinList(blocks)}.`);
    }

    if (props.forcedEntryHazard) {
        const hazard = TERRAIN_HAZARD_DEFS[props.forcedEntryHazard];
        sentences.push(`Units knocked in sink and take ${hazard.damage} damage.`);
    }

    if (props.durability) {
        sentences.push(
            `Breaks after ${props.durability.maxHealth} damage, leaving ${nameOf(props.durability.becomes)}.`,
        );
    }

    if (props.projectileWear) {
        const { hits, becomes } = props.projectileWear;
        sentences.push(`Wears to ${nameOf(becomes)} after stopping ${hits} projectile${hits === 1 ? '' : 's'}.`);
    }

    if (props.access) {
        sentences.push(`Only units trained in ${props.access} work can damage or shape it.`);
    }

    if (sentences.length === 0) sentences.push('Open ground. No effect on movement.');
    return sentences;
}

/**
 * One-paragraph description of a terrain type, e.g. "Move 25% slower on Thick Grass." The type's
 * `description` wins when set.
 */
export function describeTerrain(type: TerrainType): string {
    const props = TERRAIN_PROPERTIES[type];
    if (!props) return '';
    if (props.description) return props.description;
    return generatedTerrainSentences(props).join(' ');
}

const CREATURE_PLURALS: Record<CreatureType, string> = {
    dark_creature: 'dark creatures',
    beast: 'beasts',
    nature: 'plants',
};

function describeCreatureFilter(filter: CreatureFilter): string {
    if ('only' in filter) return joinList(filter.only.map((c) => CREATURE_PLURALS[c] ?? c));
    if (filter.except.length === 0) return 'everyone';
    return `everyone but ${joinList(filter.except.map((c) => CREATURE_PLURALS[c] ?? c))}`;
}

function describeTargets(targets: StandingDamageTargets): string {
    return targets === 'enemiesOfOwner' ? "its caster's enemies" : describeCreatureFilter(targets);
}

/** "Garden Thorns" -> fallback name for an effect type with no def: `some_effect` -> "Some Effect". */
function humanizeEffectType(effectType: string): string {
    return effectType
        .split(/[_\s-]+/)
        .filter(Boolean)
        .map((w) => w[0].toUpperCase() + w.slice(1))
        .join(' ');
}

/** The part of a terrain layer record the describer reads. */
export interface TerrainEffectLike {
    effectType: string;
    params?: Record<string, unknown>;
}

/** Player-facing name of a terrain layer effect type (`TerrainEffectDef.displayName`). */
export function terrainEffectDisplayName(effectType: string): string {
    return getTerrainEffectDef(effectType)?.displayName ?? humanizeEffectType(effectType);
}

function seconds(n: number): string {
    return `${Number.isInteger(n) ? n : n.toFixed(1)}s`;
}

function generatedEffectSentences(def: TerrainEffectDef | undefined, record: TerrainEffectLike): string[] {
    const sentences: string[] = [];
    const params = record.params ?? {};

    const slowMult = params.slowMult;
    if (typeof slowMult === 'number') {
        const speed = describeSpeedChange(slowMult);
        if (speed) sentences.push(`Move ${speed}.`);
    }

    if (def?.thorns) {
        const { hurts, enterDamage, landDamage } = def.thorns;
        sentences.push(
            `Hurts ${describeCreatureFilter(hurts)} for ${enterDamage} on entering, ${landDamage} on landing.`,
        );
        const uses = getThornUses(record);
        if (uses !== undefined) {
            const left = Math.max(0, uses - getThornHitsTaken(record));
            sentences.push(uses === 1 ? 'Breaks after one hit.' : `${left} of ${uses} hits left.`);
        }
    }

    if (def?.standingDamage) {
        const sd = def.standingDamage;
        const override = params[STANDING_DAMAGE_PARAM];
        const damage = sd.damageFromRecord && typeof override === 'number' ? override : sd.damage;
        const stun = sd.stunSec ? ' and stuns' : '';
        sentences.push(`Deals ${damage} damage${stun} every ${seconds(sd.intervalSec)} to ${describeTargets(sd.hurts)} inside.`);
    }

    if (def?.standingTimeSlow) {
        const slow = def.standingTimeSlow;
        const speed = describeSpeedChange(slow.tempo);
        if (speed) sentences.push(`Time runs ${speed} for ${describeTargets(slow.affects)} inside.`);
    }

    return sentences;
}

/**
 * Description of a terrain layer effect (one record, or a bare `{ effectType }` for the def):
 * slow from `params.slowMult`, thorns, standing damage and time slow, e.g. "Move 48% slower.
 * Hurts dark creatures for 2 on entering, 4 on landing." The def's `description` wins when set.
 */
export function describeTerrainEffect(record: TerrainEffectLike): string {
    const def = getTerrainEffectDef(record.effectType);
    if (def?.description) return def.description;
    const sentences = generatedEffectSentences(def, record);
    return sentences.length > 0 ? sentences.join(' ') : 'No effect.';
}
