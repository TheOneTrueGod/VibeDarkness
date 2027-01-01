/**
 * Global HP feedback: whole-number floating damage numbers for HP loss from Unit.takeDamage, and green
 * "+N" numbers for heals that report through `applyHeal`'s feedback.
 */

import type { DamageTakenEvent, LifeLostEvent, UnitHealedEvent } from './EventBus';
import type { Unit } from './units/Unit';
import { Effect } from './effects/Effect';
import { buildDamageNumberMotionFields, type DamageNumberMotionData } from './effects/damageNumberMotion';
import { getCreatureType } from './units/unit_defs/unitDef';
import { RESISTED_DAMAGE_NUMBER_COLOR, RESISTED_DAMAGE_NUMBER_DURATION_SEC } from './effect_defs/textEffects';
import { DAMAGE_VISUAL_KIND_DEFS } from './damageVisualKinds';

export interface DamageTakenEffectContext {
    addEffect(effect: Effect): void;
    generateRandomInteger(min: number, max: number): number;
    getUnit(id: string): Unit | undefined;
}

/** Match bleed-tick palette: dark creatures read as “no blood” purple, others red. */
const DAMAGE_NUMBER_COLOR_DARK = 0xc084fc;
const DAMAGE_NUMBER_COLOR_NATURE = 0x4ade80; // green-400
const DAMAGE_NUMBER_COLOR_STANDARD = 0xff3344;
/** Loss of life: no other number has this colour, as no shield helps against it. */
export const LIFE_LOST_NUMBER_COLOR = 0xe879f9;
/** Heals read as green with a "+" so they never look like nature-creature damage. */
export const HEAL_NUMBER_COLOR = 0x4ade80;
export const HEAL_NUMBER_PREFIX = '+';

function pickDamageNumberColor(unit: Unit, visualKind?: DamageTakenEvent['visualKind']): number {
    if (visualKind) return DAMAGE_VISUAL_KIND_DEFS[visualKind].numberColor;
    const ct = getCreatureType(unit.characterId);
    if (ct === 'dark_creature') return DAMAGE_NUMBER_COLOR_DARK;
    if (ct === 'nature') return DAMAGE_NUMBER_COLOR_NATURE;
    return DAMAGE_NUMBER_COLOR_STANDARD;
}

function spawnDamageNumberEffect(
    ctx: DamageTakenEffectContext,
    unit: Unit,
    amount: number,
    color: number,
    from: { x: number; y: number } | null,
    prefix?: string,
    variant?: { effectType: string; duration: number },
): void {
    const motion = buildDamageNumberMotionFields(unit.x, unit.y, (a, b) => ctx.generateRandomInteger(a, b), from);
    const effectData: DamageNumberMotionData & { prefix?: string } = {
        amount,
        color,
        ...motion,
        ...(prefix ? { prefix } : {}),
    };
    ctx.addEffect(
        new Effect({
            x: unit.x,
            y: unit.y,
            duration: variant?.duration ?? 0.92,
            effectType: variant?.effectType ?? 'DamageNumber',
            effectData,
        }),
    );
}

/**
 * The whole number to show for an HP loss: the change in rounded hp, so numbers over several
 * fractional hits add up to what the rounded hp lost. Overkill is not clipped at 0 hp.
 */
export function shownDamageAmount(ev: Pick<DamageTakenEvent, 'amount' | 'hpBefore'>): number {
    if (ev.hpBefore === undefined) return Math.round(ev.amount);
    return Math.round(ev.hpBefore) - Math.round(ev.hpBefore - ev.amount);
}

/**
 * Spawn VFX for combat damage: a parabolic DamageNumber at the victim, showing
 * {@link shownDamageAmount} (no number when that is 0).
 * Uses source unit position for flight direction when `sourceUnitId` resolves to a live unit.
 */
export function createDamageTakenEffect(ctx: DamageTakenEffectContext, ev: DamageTakenEvent): void {
    const resisted = Math.round(ev.resisted ?? 0);
    if (ev.amount <= 0 && resisted <= 0) return;
    const unit = ctx.getUnit(ev.unitId);
    if (!unit) return;

    let from: { x: number; y: number } | null = null;
    if (ev.sourceUnitId) {
        const src = ctx.getUnit(ev.sourceUnitId);
        if (src?.isAlive()) {
            from = { x: src.x, y: src.y };
        }
    }
    const shown = shownDamageAmount(ev);
    if (resisted > 0) {
        // Reduced hit: grey, small, slow number showing damage actually dealt, instead of the normal pop.
        spawnDamageNumberEffect(ctx, unit, Math.max(0, shown), RESISTED_DAMAGE_NUMBER_COLOR, from, undefined, {
            effectType: 'ResistedDamageNumber',
            duration: RESISTED_DAMAGE_NUMBER_DURATION_SEC,
        });
        return;
    }

    const color = pickDamageNumberColor(unit, ev.visualKind);
    if (shown > 0) spawnDamageNumberEffect(ctx, unit, shown, color, from);
    const impact = ev.visualKind ? DAMAGE_VISUAL_KIND_DEFS[ev.visualKind].impact : undefined;
    if (impact) {
        ctx.addEffect(
            new Effect({
                x: unit.x,
                y: unit.y,
                duration: impact.duration,
                effectType: impact.effectType,
                effectRadius: unit.radius,
            }),
        );
    }
}

/** Spawn a number in the loss-of-life colour at the unit that lost it (none when it rounds to 0). */
export function createLifeLostEffect(ctx: DamageTakenEffectContext, ev: LifeLostEvent): void {
    const shown = shownDamageAmount(ev);
    const unit = ctx.getUnit(ev.unitId);
    if (unit && shown > 0) spawnDamageNumberEffect(ctx, unit, shown, LIFE_LOST_NUMBER_COLOR, null);
}

/**
 * Spawn a green "+N" number at the healed unit. Fractional heals are rounded; a heal that rounds
 * to 0 shows nothing. Flight direction comes from the source, like damage numbers.
 */
export function createHealEffect(ctx: DamageTakenEffectContext, ev: UnitHealedEvent): void {
    const shown = Math.round(ev.amount);
    if (shown <= 0) return;
    const unit = ctx.getUnit(ev.unitId);
    if (!unit) return;
    let from: { x: number; y: number } | null = null;
    if (ev.sourceUnitId && ev.sourceUnitId !== unit.id) {
        const src = ctx.getUnit(ev.sourceUnitId);
        if (src?.isAlive()) from = { x: src.x, y: src.y };
    }
    spawnDamageNumberEffect(ctx, unit, shown, HEAL_NUMBER_COLOR, from, HEAL_NUMBER_PREFIX);
}
