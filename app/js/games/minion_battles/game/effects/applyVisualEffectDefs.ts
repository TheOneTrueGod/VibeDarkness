/**
 * applyVisualEffectDefs — converts VisualEffectDef[] into runtime Effect objects
 * via EngineContext.addEffect.
 *
 * Shared by the engine's unit_died listener, death sequences and any other caller.
 */

import type { EngineContext } from '../EngineContext';
import type { VisualEffectDef } from './visualEffectDef';
import { Effect } from './Effect';
import { createHomingIcons, HOMING_ICON_PRESETS, type HomingIconPresetName } from './homingIcons';
import type { DeathRemnantDef } from '../deathSequences/deathSequenceDef';
import { CHARACTER_SPRITE_SCALE, getCharacterSpriteKey, PLAYER_CHARACTER_ID } from '../units/unit_defs/unitDef';
import {
    DARK_CREATURE_DEATH_PARTICLE_LIFE_SECONDS,
    DARK_CREATURE_DEATH_PARTICLE_OUTWARD_SPEED_MAX,
    DARK_CREATURE_DEATH_PARTICLE_OUTWARD_SPEED_MIN,
    DARK_CREATURE_DEATH_PARTICLE_SCALE_MAX,
    DARK_CREATURE_DEATH_PARTICLE_SCALE_MIN,
    DARK_CREATURE_DEATH_PARTICLE_SPAWN_RADIUS_FACTOR,
    DARK_CREATURE_DEATH_PARTICLE_UPWARD_ACCEL,
    DARK_CREATURE_ICON_DEATH_DURATION_SECONDS,
} from '../deathEffects/darkCreatureVisualConstants';

/**
 * Leave the unit's sprite in place as a `DeathRemnant` that shakes and dissolves, sized to the unit. Used by
 * the `remnant` visual effect and by death sequences.
 */
export function spawnDeathRemnant(engine: EngineContext, unit: MinimalUnit, def: DeathRemnantDef): void {
    const { duration, characterSpriteKey, ...remnantData } = def;
    engine.addEffect(new Effect({
        x: unit.x,
        y: unit.y,
        duration,
        effectType: 'DeathRemnant',
        effectData: {
            sizePx: unit.radius * 2 * CHARACTER_SPRITE_SCALE,
            ...remnantData,
            remnantCharacterKey: characterSpriteKey ?? getCharacterSpriteKey(unit.characterId),
        },
    }));
}

// ---------------------------------------------------------------------------
// Shared helper — replicate logic from ParticleExplosion / spawnDarkCreatureDeathParticle
// using EngineContext instead of the full GameEngine class.
// ---------------------------------------------------------------------------

interface MinimalUnit { x: number; y: number; radius: number; characterId: string }

/** Send a run of icons from (`from`) to the nearest living player character. */
function spawnHomingIcons(engine: EngineContext, from: { x: number; y: number }, preset: HomingIconPresetName): void {
    let target: { id: string; x: number; y: number } | undefined;
    let best = Infinity;
    for (const u of engine.units) {
        if (u.characterId !== PLAYER_CHARACTER_ID || !u.isAlive()) continue;
        const dist = Math.hypot(u.x - from.x, u.y - from.y);
        if (dist >= best) continue;
        best = dist;
        target = u;
    }
    if (!target) return;
    const seed = Math.imul(Math.floor(from.x), 73856093) ^ Math.imul(Math.floor(from.y), 19349663) ^ engine.gameTick;
    const icons = createHomingIcons({ x: from.x, y: from.y, target, style: HOMING_ICON_PRESETS[preset](), seed });
    for (const icon of icons) engine.addEffect(icon);
}

interface VFXContext {
    target?: { x: number; y: number; radius: number };
}

export function spawnDeathParticle(
    engine: EngineContext,
    unit: { x: number; y: number; radius: number },
    slotIndex: number,
    slotCount: number,
    imageKey: string,
): void {
    const r = unit.radius > 0 ? unit.radius : 12;
    const ringDist = r * DARK_CREATURE_DEATH_PARTICLE_SPAWN_RADIUS_FACTOR;
    const jitter = (engine.generateRandomInteger(0, 1000) / 1000 - 0.5) * 0.6;
    const angle = (slotIndex / Math.max(1, slotCount)) * Math.PI * 2 + jitter;
    const nx = Math.cos(angle);
    const ny = Math.sin(angle);
    const speedSpan = DARK_CREATURE_DEATH_PARTICLE_OUTWARD_SPEED_MAX - DARK_CREATURE_DEATH_PARTICLE_OUTWARD_SPEED_MIN;
    const speed = DARK_CREATURE_DEATH_PARTICLE_OUTWARD_SPEED_MIN
        + (engine.generateRandomInteger(0, 1000) / 1000) * speedSpan;
    const scaleSpan = DARK_CREATURE_DEATH_PARTICLE_SCALE_MAX - DARK_CREATURE_DEATH_PARTICLE_SCALE_MIN;
    const scale = DARK_CREATURE_DEATH_PARTICLE_SCALE_MIN
        + (engine.generateRandomInteger(0, 1000) / 1000) * scaleSpan;
    engine.addEffect(new Effect({
        x: unit.x + nx * ringDist,
        y: unit.y + ny * ringDist,
        duration: DARK_CREATURE_DEATH_PARTICLE_LIFE_SECONDS,
        effectType: 'ParticleImage',
        effectData: {
            imageKey,
            vx: nx * speed,
            vy: ny * speed,
            ay: DARK_CREATURE_DEATH_PARTICLE_UPWARD_ACCEL,
            dampingK: 4,
            scale,
        },
    }));
}

// ---------------------------------------------------------------------------
// Main executor
// ---------------------------------------------------------------------------

/**
 * Apply a list of VisualEffectDefs at the given unit's position.
 *
 * @param defs    - Effect definitions from the unit def or world event.
 * @param unit    - Provides position (x/y), collision radius, and characterId (used as caster).
 * @param engine  - EngineContext for addEffect / random generation.
 * @param context - Optional context providing a `target` position for `DirectEffectVFXDef`
 *                  entries that specify `position: 'target'` or `position: 'midpoint'`.
 */
export function applyVisualEffectDefs(
    defs: VisualEffectDef[],
    unit: MinimalUnit,
    engine: EngineContext,
    context?: VFXContext,
): void {
    for (const def of defs) {
        switch (def.type) {
            case 'particleRing': {
                const n = Math.max(0, Math.floor(def.count));
                for (let i = 0; i < n; i++) {
                    spawnDeathParticle(engine, unit, i, n, def.imageKey);
                }
                break;
            }
            case 'homingIcons': {
                spawnHomingIcons(engine, unit, def.icons);
                break;
            }
            case 'remnant': {
                const { type: _type, ...remnant } = def;
                spawnDeathRemnant(engine, unit, remnant);
                break;
            }
            case 'darkCreatureIconFlash': {
                // Icon sprite flash
                engine.addEffect(new Effect({
                    x: unit.x,
                    y: unit.y,
                    duration: DARK_CREATURE_ICON_DEATH_DURATION_SECONDS,
                    effectType: 'DarkCreatureIconDeath',
                    effectData: { characterSpriteKey: unit.characterId, displayRadius: unit.radius },
                }));
                // Upward particle drift
                const budget = Math.max(0, Math.floor(def.particleCount));
                for (let i = 0; i < budget; i++) {
                    spawnDeathParticle(engine, unit, i, budget, 'darkBlob');
                }
                break;
            }
            case 'effect': {
                const pos = def.position ?? 'caster';
                let spawnX: number;
                let spawnY: number;
                if (pos === 'target') {
                    if (!context?.target) break; // skip if no target context
                    spawnX = context.target.x + (def.offsetX ?? 0);
                    spawnY = context.target.y + (def.offsetY ?? 0);
                } else if (pos === 'midpoint') {
                    if (!context?.target) break; // skip if no target context
                    spawnX = (unit.x + context.target.x) / 2 + (def.offsetX ?? 0);
                    spawnY = (unit.y + context.target.y) / 2 + (def.offsetY ?? 0);
                } else {
                    // 'caster' (default)
                    spawnX = unit.x + (def.offsetX ?? 0);
                    spawnY = unit.y + (def.offsetY ?? 0);
                }
                engine.addEffect(new Effect({
                    x: spawnX,
                    y: spawnY,
                    duration: def.duration,
                    effectType: def.effectType,
                    effectData: def.effectData,
                    effectProperties: def.effectProperties,
                    timeDomain: def.timeDomain,
                }));
                break;
            }
        }
    }
}
