/**
 * Buff visuals - render effects for each buff type on units.
 * Each buff type can have a custom visual; unknown buffs get a default indicator.
 */

import { Graphics } from 'pixi.js';
import type { Unit } from '../game/units/Unit';
import type { Buff } from './Buff';
import { STUNNED_BUFF_TYPE } from './StunnedBuff';
import { STAGGERED_BUFF_TYPE } from './StaggeredBuff';
import { BLEED_BUFF_TYPE, BleedBuff } from './BleedBuff';
import { EXPOSED_BUFF_TYPE } from './ExposedBuff';
import { LIFTED_BUFF_TYPE } from './liftedBuffType';
import { GRAVITY_LOCUS_FIELD_BUFF_TYPE } from './GravityLocusFieldBuff';
import { SHIELD_BUFF_TYPE, ShieldBuff } from './ShieldBuff';
import { TIME_DILATION_BUFF_TYPE } from './TimeDilationBuff';
import { DAMAGE_LINK_BUFF_TYPE, type DamageLinkBuff } from './DamageLinkBuff';
import { HP_DRAIN_BUFF_TYPE } from './HpDrainBuff';
import { MARK_BUFF_TYPE, MarkBuff } from './MarkBuff';
import { getMarkDef } from './marks/markDefs';
import { drawSnakingTether, TETHER_STYLE_PRESETS } from './tetherVisual';
import { type ShieldShimmerFilter, tryCreateShieldShimmerFilter } from '../game/ShieldShimmerFilter';
import { GRAVITY_VIOLET } from '../game/effect_defs/aoeEffects';
import { LIGHT_SHIELD_COLOR, LIGHT_SHIELD_COLOR_INNER } from '../card_defs/08_light_core/0805_ShieldOfLight/0805Constants';

/** Context passed when rendering a buff visual. */
export interface IBuffVisualContext {
    gameTime: number;
    /** Wall-clock seconds; keeps state visuals (e.g. tethers) animating while the game is paused. */
    wallTime?: number;
    /** Live unit lookup for visuals that reach another unit (e.g. damage-link tethers). */
    getUnit?(id: string): Unit | undefined;
}

/** Renders a buff's visual into the given Graphics (in unit-local coordinates). */
export type BuffVisualRenderer = (
    g: Graphics,
    unit: Unit,
    buff: Buff,
    ctx: IBuffVisualContext,
) => void;

const registry: Record<string, BuffVisualRenderer> = {};

/** Default visual for buffs without a custom renderer: small colored dot above unit. */
const defaultBuffVisual: BuffVisualRenderer = (g, unit, _buff, _ctx) => {
    const y = -unit.radius - 6;
    g.circle(0, y, 3);
    g.fill({ color: 0x888888, alpha: 0.8 });
    g.stroke({ color: 0xaaaaaa, width: 1, alpha: 0.6 });
};

/** Draw a 5-pointed star centered at (cx, cy) with given outer radius, rotation in radians. */
function drawFivePointedStar(
    g: Graphics,
    cx: number,
    cy: number,
    outerRadius: number,
    rotationRad: number,
    fillColor: number,
    strokeColor: number,
): void {
    const innerRadius = outerRadius * 0.4;
    const points: number[] = [];
    for (let i = 0; i < 5; i++) {
        const outerAngle = (i * 2 * Math.PI) / 5 - Math.PI / 2 + rotationRad;
        points.push(cx + Math.cos(outerAngle) * outerRadius, cy + Math.sin(outerAngle) * outerRadius);
        const innerAngle = ((i + 0.5) * 2 * Math.PI) / 5 - Math.PI / 2 + rotationRad;
        points.push(cx + Math.cos(innerAngle) * innerRadius, cy + Math.sin(innerAngle) * innerRadius);
    }
    g.poly(points, true);
    g.fill({ color: fillColor, alpha: 0.95 });
    g.stroke({ color: strokeColor, width: 1, alpha: 1 });
}

/** Stunned: two small 5-pointed stars that orbit above the unit like in a cartoon. */
const stunnedBuffVisual: BuffVisualRenderer = (g, unit, _buff, ctx) => {
    const orbitCenterY = -unit.radius * 0.75; // 75% of radius above center
    const orbitRadius = unit.radius * 0.35;
    const starSize = Math.max(3, unit.radius * 0.2);

    // Cartoon-style spin: ~2.5 rad/s
    const spinSpeed = 2.5;
    const angle = ctx.gameTime * spinSpeed;

    // Star colors: yellow/gold for cartoon "seeing stars" effect
    const fillColor = 0xffdd44;
    const strokeColor = 0xcc9900;

    // Two stars on opposite sides of the orbit
    const star1Angle = angle;
    const star2Angle = angle + Math.PI;

    const x1 = Math.cos(star1Angle) * orbitRadius;
    const y1 = orbitCenterY + Math.sin(star1Angle) * orbitRadius;
    const x2 = Math.cos(star2Angle) * orbitRadius;
    const y2 = orbitCenterY + Math.sin(star2Angle) * orbitRadius;

    drawFivePointedStar(g, x1, y1, starSize, angle * 0.5, fillColor, strokeColor);
    drawFivePointedStar(g, x2, y2, starSize, angle * 0.5 + Math.PI / 2, fillColor, strokeColor);
};

/**
 * Staggered: a lighter, violet-tinged cousin of the stunned stars so it reads as a "weak stun".
 * One smaller star orbiting faster, in pale violet.
 */
const staggeredBuffVisual: BuffVisualRenderer = (g, unit, _buff, ctx) => {
    const orbitCenterY = -unit.radius * 0.75;
    const orbitRadius = unit.radius * 0.3;
    const starSize = Math.max(2.5, unit.radius * 0.15);
    const angle = ctx.gameTime * 4;
    drawFivePointedStar(
        g,
        Math.cos(angle) * orbitRadius,
        orbitCenterY + Math.sin(angle) * orbitRadius,
        starSize,
        angle * 0.5,
        0xd8b4fe,
        0x7e22ce,
    );
    drawFivePointedStar(
        g,
        Math.cos(angle + Math.PI) * orbitRadius,
        orbitCenterY + Math.sin(angle + Math.PI) * orbitRadius,
        starSize * 0.8,
        angle * 0.5 + Math.PI / 2,
        0xc4b5fd,
        0x6d28d9,
    );
};

/** Bleed: small red droplets above the unit; stack count scales dot size slightly. */
const bleedBuffVisual: BuffVisualRenderer = (g, unit, buff, _ctx) => {
    const bleed = buff as BleedBuff;
    const stacks = bleed.stacks;
    if (stacks <= 0) return;

    const baseY = -unit.radius - 4;
    const dropletCount = Math.min(5, stacks);
    const denom = dropletCount <= 1 ? 1 : dropletCount - 1;
    for (let i = 0; i < dropletCount; i++) {
        const t = i / denom;
        const spread = (t - 0.5) * (unit.radius * 0.5);
        const y = baseY - i * 3;
        const r = 2 + Math.min(2, stacks * 0.15);
        g.ellipse(spread, y, r, r * 1.2);
        g.fill({ color: 0xb91c1c, alpha: 0.9 });
        g.stroke({ color: 0x450a0a, width: 1, alpha: 0.85 });
    }
};

/** Marks: one small diamond pip per stack above the unit, in the mark's colour. */
const markBuffVisual: BuffVisualRenderer = (g, unit, buff, _ctx) => {
    if (!(buff instanceof MarkBuff) || buff.stacks <= 0) return;
    const def = getMarkDef(buff.markId);
    if (def?.pipColor === undefined) return;
    const y = -unit.radius - 9;
    const gap = 7;
    const x0 = -((buff.stacks - 1) * gap) / 2;
    for (let i = 0; i < buff.stacks; i++) {
        const x = x0 + i * gap;
        g.moveTo(x, y - 3.5);
        g.lineTo(x + 2.5, y);
        g.lineTo(x, y + 3.5);
        g.lineTo(x - 2.5, y);
        g.lineTo(x, y - 3.5);
        g.fill({ color: def.pipColor, alpha: 0.95 });
        g.stroke({ color: def.pipOutlineColor ?? def.pipColor, width: 1, alpha: 0.9 });
    }
};

/**
 * Damage link: snaking tether from the linked (protected) unit to the unit taking the redirected
 * share, flowing toward the latter. Drawn in the protected unit's local space.
 */
const damageLinkBuffVisual: BuffVisualRenderer = (g, unit, buff, ctx) => {
    const link = buff as DamageLinkBuff;
    const linked = ctx.getUnit?.(link.linkedUnitId);
    if (!linked?.isAlive()) return;
    drawSnakingTether(
        g,
        {
            from: { x: 0, y: 0 },
            to: { x: linked.x - unit.x, y: linked.y - unit.y },
            fromInset: unit.radius,
            toInset: linked.radius,
        },
        TETHER_STYLE_PRESETS[link.theme],
        ctx.wallTime ?? ctx.gameTime,
    );
};

/** HP drain: a slow blood drip below the unit. */
const hpDrainBuffVisual: BuffVisualRenderer = (g, unit, _buff, ctx) => {
    const cycle = ((ctx.wallTime ?? ctx.gameTime) * 0.8) % 1;
    const y = unit.radius * 0.6 + cycle * 8;
    g.ellipse(unit.radius * 0.5, y, 1.8, 2.4);
    g.fill({ color: 0xb91c1c, alpha: 0.85 * (1 - cycle) });
};

/** Steady violet wash over a Gravity-shielded body (drawn over the sprite; the shell pulses round it). */
const GRAVITY_SHIELD_TINT_ALPHA = 0.18;

/**
 * Gravity Shield: a slight violet tinge over the body inside a pulsing violet crush-shell. No blood
 * shimmer — Gravity's palette is `#a855f7`, and the blood shader would read as Protect on a gravity cast.
 * The specks blinking over the body come from the shield's particle aura (`GRAVITY_SHIELD_PARTICLE_AURA`).
 */
const gravityShieldBuffVisual: BuffVisualRenderer = (g, unit, buff, ctx) => {
    const shield = buff as ShieldBuff;
    if (shield.remainingHp <= 0) return;

    g.circle(0, 0, unit.radius);
    g.fill({ color: GRAVITY_VIOLET, alpha: GRAVITY_SHIELD_TINT_ALPHA });

    const pulse = 0.55 + 0.25 * Math.sin(ctx.gameTime * 5);
    const shellRadius = unit.radius + 4;
    g.circle(0, 0, shellRadius);
    g.fill({ color: GRAVITY_VIOLET, alpha: 0.14 * pulse });
    g.stroke({ color: GRAVITY_VIOLET, width: 2, alpha: 0.75 * pulse });
    g.circle(0, 0, shellRadius * 0.7);
    g.stroke({ color: 0xc084fc, width: 1, alpha: 0.5 * pulse });
};

/**
 * Shield of Light: a pulsing yellowish shell. Same geometry as Gravity Shield, Light palette.
 */
const lightShieldBuffVisual: BuffVisualRenderer = (g, unit, buff, ctx) => {
    const shield = buff as ShieldBuff;
    if (shield.remainingHp <= 0) return;

    const pulse = 0.55 + 0.25 * Math.sin(ctx.gameTime * 5);
    const shellRadius = unit.radius + 4;
    g.circle(0, 0, shellRadius);
    g.fill({ color: LIGHT_SHIELD_COLOR, alpha: 0.18 * pulse });
    g.stroke({ color: LIGHT_SHIELD_COLOR, width: 2, alpha: 0.8 * pulse });
    g.circle(0, 0, shellRadius * 0.7);
    g.stroke({ color: LIGHT_SHIELD_COLOR_INNER, width: 1, alpha: 0.55 * pulse });
};

/** Guard Shield: a soft pulsing shell in the Command palette (lime glow over a pine inner ring). */
const COMMAND_SHIELD_COLOR = 0xd9f99d;
const COMMAND_SHIELD_COLOR_INNER = 0x0f766e;
const commandShieldBuffVisual: BuffVisualRenderer = (g, unit, buff, ctx) => {
    const shield = buff as ShieldBuff;
    if (shield.remainingHp <= 0) return;

    const pulse = 0.55 + 0.25 * Math.sin(ctx.gameTime * 4);
    const shellRadius = unit.radius + 4;
    g.circle(0, 0, shellRadius);
    g.fill({ color: COMMAND_SHIELD_COLOR, alpha: 0.14 * pulse });
    g.stroke({ color: COMMAND_SHIELD_COLOR, width: 2, alpha: 0.75 * pulse });
    g.circle(0, 0, shellRadius * 0.7);
    g.stroke({ color: COMMAND_SHIELD_COLOR_INNER, width: 1, alpha: 0.6 * pulse });
};

/**
 * Shield: a translucent shell around the unit's body, shimmering black/red/transparent.
 * See card_defs/03_blood_mage/AGENTS.md for the design intent behind Blood Mend, which grants this.
 *
 * The filter is applied to the shared `buffEffects` Graphics (see UnitRenderer), so while a
 * shield is up, any other buff icons on the same unit are also rendered through the shimmer
 * shader — an accepted MVP tradeoff rather than giving every buff its own filtered layer.
 * One filter instance is cached per unit (not reallocated per frame); `uTime` is driven
 * directly from `ctx.gameTime` rather than accumulated per-frame deltas.
 */
const shieldShimmerFilters = new WeakMap<Unit, ShieldShimmerFilter>();

const shieldBuffVisual: BuffVisualRenderer = (g, unit, buff, ctx) => {
    const shield = buff as ShieldBuff;
    if (shield.remainingHp <= 0) return;
    if (shield.theme === 'gravity') {
        gravityShieldBuffVisual(g, unit, buff, ctx);
        return;
    }
    if (shield.theme === 'light') {
        lightShieldBuffVisual(g, unit, buff, ctx);
        return;
    }
    if (shield.theme === 'command') {
        commandShieldBuffVisual(g, unit, buff, ctx);
        return;
    }

    let filter = shieldShimmerFilters.get(unit);
    if (filter === undefined) {
        filter = tryCreateShieldShimmerFilter() ?? undefined;
        if (filter) shieldShimmerFilters.set(unit, filter);
    }
    if (!filter) return; // shader unsupported on this GPU/driver — shield still functions mechanically, just no shimmer

    filter.time = ctx.gameTime;
    filter.shimmerAlpha = 0.4;

    const shellRadius = unit.radius + 3;
    g.circle(0, 0, shellRadius);
    g.fill({ color: 0xffffff, alpha: 0.9 });
    g.filters = [filter];
};

/** Register a buff visual renderer. */
export function registerBuffVisual(buffType: string, renderer: BuffVisualRenderer): void {
    registry[buffType] = renderer;
}

/** Get the visual renderer for a buff type. Returns default if none registered. */
export function getBuffVisualRenderer(buffType: string): BuffVisualRenderer {
    return registry[buffType] ?? defaultBuffVisual;
}

// Register built-in buff visuals
registerBuffVisual(STUNNED_BUFF_TYPE, stunnedBuffVisual);
registerBuffVisual(STAGGERED_BUFF_TYPE, staggeredBuffVisual);
registerBuffVisual(BLEED_BUFF_TYPE, bleedBuffVisual);
registerBuffVisual(MARK_BUFF_TYPE, markBuffVisual);
registerBuffVisual(EXPOSED_BUFF_TYPE, stunnedBuffVisual);
registerBuffVisual(LIFTED_BUFF_TYPE, (g, unit, _buff, _ctx) => {
    const y = -unit.radius - 8;
    g.moveTo(-4, y + 4);
    g.lineTo(0, y - 4);
    g.lineTo(4, y + 4);
    g.stroke({ color: 0xa855f7, width: 2, alpha: 0.85 });
});
// The field draws itself at the locus each tick; no marker on the caster.
registerBuffVisual(GRAVITY_LOCUS_FIELD_BUFF_TYPE, () => {});
registerBuffVisual(SHIELD_BUFF_TYPE, shieldBuffVisual);

/**
 * Time dilation: soft gravity-violet ring. The orbs / speed lines come from the buff's `particleAura`
 * (`game/effects/buffParticleAura.ts`), which also animates while paused.
 */
const timeDilationBuffVisual: BuffVisualRenderer = (g, unit, _buff, ctx) => {
    const pulse = 0.5 + 0.5 * Math.sin(ctx.gameTime * 8);
    g.circle(0, 0, unit.radius * 1.15);
    g.stroke({ color: GRAVITY_VIOLET, width: 1, alpha: 0.2 + 0.15 * pulse });
};
registerBuffVisual(TIME_DILATION_BUFF_TYPE, timeDilationBuffVisual);
registerBuffVisual(DAMAGE_LINK_BUFF_TYPE, damageLinkBuffVisual);
registerBuffVisual(HP_DRAIN_BUFF_TYPE, hpDrainBuffVisual);
