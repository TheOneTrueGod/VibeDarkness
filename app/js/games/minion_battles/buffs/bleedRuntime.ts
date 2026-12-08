/**
 * Bleed application and round-milestone tick damage.
 */

import type { Unit } from '../game/units/Unit';
import type { EventBus } from '../game/EventBus';
import { Effect } from '../game/effects/Effect';
import { PARTICLE_EXPLOSION_DURATION_SECONDS } from '../game/deathEffects/ParticleExplosion';
import { getCreatureType } from '../game/units/unit_defs/unitDef';
import { isImmuneToBleed } from '../game/units/unitTag';
import { BleedBuff, BLEED_BUFF_TYPE, BLEED_STACKS_PER_DAMAGE } from './BleedBuff';

const MINI_DISSOLUTION_PARTICLE_COUNT = 6;

export interface BleedDamageFxContext {
    addEffect(effect: Effect): void;
    generateRandomInteger(min: number, max: number): number;
}

function spawnMiniDarkDissolutionParticles(unit: Unit, fx: BleedDamageFxContext): void {
    for (let i = 0; i < MINI_DISSOLUTION_PARTICLE_COUNT; i++) {
        const angle = (fx.generateRandomInteger(0, 6283) / 1000) * 2 * Math.PI;
        const speed = 70 + (fx.generateRandomInteger(0, 1000) / 1000) * 160;
        const vx = Math.cos(angle) * speed;
        const vy = Math.sin(angle) * speed;
        fx.addEffect(
            new Effect({
                x: unit.x,
                y: unit.y,
                duration: PARTICLE_EXPLOSION_DURATION_SECONDS,
                effectType: 'ParticleImage',
                effectData: {
                    imageKey: 'darkBlob',
                    vx,
                    vy,
                    scale: 0.45 + (fx.generateRandomInteger(0, 1000) / 1000) * 0.45,
                },
            }),
        );
    }
}

/** Extra VFX for dark-creature bleed ticks (floating number comes from `createDamageTakenEffect`). */
function spawnBleedDamageVisuals(unit: Unit, actualDamage: number, fx: BleedDamageFxContext): void {
    if (actualDamage <= 0) return;
    const creature = getCreatureType(unit.characterId);
    if (creature !== 'dark_creature') return;
    spawnMiniDarkDissolutionParticles(unit, fx);
}

function findBleedBuff(unit: Unit): BleedBuff | undefined {
    for (const b of unit.buffs) {
        if (b._type === BLEED_BUFF_TYPE && b instanceof BleedBuff) return b;
    }
    return undefined;
}

/** True only while the unit carries a BleedBuff with at least one stack. */
export function isBleeding(unit: Unit): boolean {
    const bleed = findBleedBuff(unit);
    return bleed !== undefined && bleed.stacks > 0;
}

/**
 * Removes up to `max` bleed stacks from the unit and returns how many were removed (0 when not
 * bleeding). A buff left at 0 stacks expires through the normal buff sweep.
 */
export function consumeBleedStacks(unit: Unit, max: number): number {
    const bleed = findBleedBuff(unit);
    if (!bleed || bleed.stacks <= 0 || max <= 0) return 0;
    const removed = Math.min(bleed.stacks, max);
    bleed.stacks -= removed;
    return removed;
}

/** Add bleed stacks to the unit (merges into a single BleedBuff). Bleed-immune units take none. */
export function applyBleedStack(unit: Unit, gameTime: number, roundNumber: number, count = 1): void {
    if (!unit.isAlive() || isImmuneToBleed(unit)) return;
    const existing = findBleedBuff(unit);
    if (existing) {
        existing.stacks += count;
        return;
    }
    unit.addBuff(new BleedBuff(count), gameTime, roundNumber);
}

/**
 * One bleed tick: each unit with bleed takes ceil(stacks / BLEED_STACKS_PER_DAMAGE) damage
 * and loses that many stacks. `tickAllDots` calls this every eighth of a round.
 */
export function tickBleedForRoundMilestone(
    units: readonly Unit[],
    eventBus: EventBus,
    fx?: BleedDamageFxContext,
): void {
    for (const unit of units) {
        if (!unit.isAlive()) continue;
        const bleed = findBleedBuff(unit);
        if (!bleed || bleed.stacks <= 0) continue;

        const damage = Math.ceil(bleed.stacks / BLEED_STACKS_PER_DAMAGE);
        // Only used for the damage-number visual; hp-damage-only is sufficient, no need for the breakdown.
        const actual = unit.takeDamage(damage, null, eventBus, { source: { kind: 'buff', buffType: BLEED_BUFF_TYPE } });
        consumeBleedStacks(unit, damage);
        if (fx) {
            spawnBleedDamageVisuals(unit, actual, fx);
        }
    }
}
