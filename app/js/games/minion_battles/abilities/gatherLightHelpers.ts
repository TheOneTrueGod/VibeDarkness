/**
 * Helpers for Gather Light (0804): the windup ring and homing orb VFX (shared with Light Imbuement, Imbued Mace and Shield of Light).
 */

import type { LightSource } from '../game/lightSources/LightSource';
import { Effect } from '../game/effects/Effect';
import { StoryHomingParticleEmitter } from '../game/effects/StoryHomingParticleEmitter';
import type { EngineContext } from '../game/EngineContext';
import type { Unit } from '../game/units/Unit';
import { LIGHT_RESOURCE_COLOR_NUMBER } from '../resources/Light';

/** Ability windup time; owned here (not `0804Ability.ts`) to avoid a circular import — this
 * file is imported by `0804Ability.ts`, so the dependency can only flow one way. */
export const GATHER_LIGHT_PREFIRE_TIME = 0.5;
/** Homing orb flight time (vs 2s story default). */
export const GATHER_LIGHT_ORB_DURATION = 0.6;
/** Per-orb flight time varies by ±this fraction so orbs land (and pulse) at staggered times. */
export const GATHER_LIGHT_ORB_DURATION_SPREAD = 0.25;
/** Arrival pulse: small and faint — a subtle shimmer on the caster. */
export const GATHER_LIGHT_PULSE_SCALE = 0.35;
export const GATHER_LIGHT_PULSE_ALPHA = 0.25;
/** Yellow orb tint (Light palette). */
export const GATHER_LIGHT_ORB_TINT = 0xffe066;
/** Purple windup ring color. */
export const GATHER_LIGHT_RING_RADIUS = 25;
export const GATHER_LIGHT_RING_DURATION = GATHER_LIGHT_PREFIRE_TIME;

export interface GridCell {
    col: number;
    row: number;
}

export type EngineWithGatherLight = EngineContext & {
    addLightSource(ls: LightSource): void;
    addEffect(effect: Effect): void;
    addEffectEmitter(emitter: StoryHomingParticleEmitter): void;
};

export function spawnGatherLightWindupRing(
    engine: EngineWithGatherLight,
    caster: Unit,
		color: number = LIGHT_RESOURCE_COLOR_NUMBER,
): void {
    engine.addEffect(new Effect({
        x: caster.x,
        y: caster.y,
        duration: GATHER_LIGHT_RING_DURATION,
        effectType: 'Explosion',
        effectProperties: {
            direction: 'expand',
            shape: 'ring',
            color,
            radius: GATHER_LIGHT_RING_RADIUS + caster.radius,
        },
    }));
}

function bezierControlPoint(startX: number, startY: number, endX: number, endY: number): { cx: number; cy: number } {
    const midX = (startX + endX) / 2;
    const midY = (startY + endY) / 2;
    const dx = endX - startX;
    const dy = endY - startY;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    const perpX = -dy / len;
    const perpY = dx / len;
    const arcHeight = Math.min(40, len * 0.35);
    return { cx: midX + perpX * arcHeight, cy: midY + perpY * arcHeight };
}

/** One homing yellow orb per darkened tile flying toward the caster. */
export function spawnGatherLightOrbs(
    engine: EngineWithGatherLight,
    caster: Unit,
    tiles: readonly GridCell[],
): void {
    const grid = engine.terrainManager?.grid;
    if (!grid) return;

    for (let i = 0; i < tiles.length; i++) {
        const { col, row } = tiles[i]!;
        const { x: startX, y: startY } = grid.gridToWorld(col, row);
        // Deterministic per-index spread in [-1, 1] (visual only; no RNG needed).
        const spread = ((i * 5) % 7) / 3 - 1;
        const duration = GATHER_LIGHT_ORB_DURATION * (1 + spread * GATHER_LIGHT_ORB_DURATION_SPREAD);
        const { cx, cy } = bezierControlPoint(startX, startY, caster.x, caster.y);
        engine.addEffectEmitter(new StoryHomingParticleEmitter({
            x: startX,
            y: startY,
            startX,
            startY,
            controlX: cx,
            controlY: cy,
            targetUnitId: caster.id,
            targetX: caster.x,
            targetY: caster.y,
            duration,
            tint: GATHER_LIGHT_ORB_TINT,
            // 'darkBlob' (the emitter's default) has a saturated purple fill; multiplicative
            // tint can only darken it, never recolor it to yellow. 'glowOrb' is neutral white
            // so GATHER_LIGHT_ORB_TINT renders faithfully.
            imageKey: 'glowOrb',
            pulseColors: [0xffe066, 0xfcd34d, 0xfbbf24],
            pulseScale: GATHER_LIGHT_PULSE_SCALE,
            pulseAlpha: GATHER_LIGHT_PULSE_ALPHA,
        }));
    }
}
