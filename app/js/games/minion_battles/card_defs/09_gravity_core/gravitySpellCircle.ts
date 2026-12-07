import { CastBehaviours } from '../../abilities/CastBehaviours';
import type { CastBehaviourEntry } from '../../abilities/castBehaviourTypes';
import {
    GRAVITY_SPELL_CIRCLE_COLORS,
    SPELL_CIRCLE_STYLE_GRAVITY,
    type SpellCircleFlashSpec,
} from '../../game/spellCircles/spellCircles';
import type { Effect } from '../../game/effects/Effect';
import { createParticleWave, type ParticleWaveStyle } from '../../game/effects/particleWave';
import type { SpeckStyle } from '../../game/effects/specks';
import type { ForcedMoveTrailSpec } from '../../game/effects/forcedMoveTrails';
import type { BuffParticleAuraDef } from '../../game/effects/buffParticleAura';
import { GRAVITY_VIOLET } from '../../game/effect_defs/aoeEffects';

/** The Gravity cast wave: the spell circle's violet and starlight, as a ring that sheds its particles. */
export const GRAVITY_CAST_WAVE_STYLE: ParticleWaveStyle = {
    primaryColor: GRAVITY_SPELL_CIRCLE_COLORS.primary,
    secondaryColor: GRAVITY_SPELL_CIRCLE_COLORS.secondary,
};

/** A loose Gravity particle: the same violet and starlight dots as the vortex and the cast wave. */
export const GRAVITY_SPECK_STYLE: SpeckStyle = {
    primaryColor: GRAVITY_SPELL_CIRCLE_COLORS.primary,
    secondaryColor: GRAVITY_SPELL_CIRCLE_COLORS.secondary,
};

/**
 * Left behind a unit Gravity is carrying (Force Push's flight, Collapse's pull): a scatter of specks along
 * the path that linger a moment and fade. Register per ability with `registerForcedMoveTrail`.
 */
export const GRAVITY_FORCED_MOVE_TRAIL: ForcedMoveTrailSpec = {
    perPx: 0.3,
    spreadFrac: 0.6,
    style: { ...GRAVITY_SPECK_STYLE, seconds: [0.5, 0.9], driftPx: 5 },
};

/**
 * A faint, brief Gravity vortex on a unit that gains Gravity outside a cast (Gravity Shield's refund). Put it
 * on a `grantResource` effect's `spellCircle`.
 */
export const GRAVITY_GAIN_SPELL_CIRCLE: SpellCircleFlashSpec = {
    style: SPELL_CIRCLE_STYLE_GRAVITY,
    intensity: 0,
    opacity: 0.3,
    seconds: 0.25,
    linger: 0.2,
};

/**
 * Gravity Shield: quick specks blinking in and out over the shielded unit's circle. Weighted to starlight,
 * since dark violet specks vanish against the shield's violet tinge.
 */
export const GRAVITY_SHIELD_PARTICLE_AURA: BuffParticleAuraDef = {
    color: GRAVITY_VIOLET,
    specks: {
        ratePerSec: 22,
        spawnRadiusFrac: 1,
        style: {
            ...GRAVITY_SPECK_STYLE,
            sizePx: [0.9, 1.9],
            seconds: [0.25, 0.5],
            driftPx: 2,
            secondaryShare: 0.5,
            lightShare: 0.35,
        },
    },
};

/**
 * A Gravity cast wave rolling out from a caster's body edge to `radius` (Lift: its circle). Render-only;
 * the seed comes from the caster's place and the game time so every client draws the same wave.
 */
export function spawnGravityCastWave(
    engine: { addEffect(effect: Effect): void; gameTime: number },
    caster: { x: number; y: number; radius: number },
    radius: number,
    seconds: number,
): void {
    engine.addEffect(createParticleWave({
        x: caster.x,
        y: caster.y,
        startRadius: caster.radius,
        endRadius: radius,
        seconds,
        style: GRAVITY_CAST_WAVE_STYLE,
        seed: Math.round(caster.x * 7 + caster.y * 13 + engine.gameTime * 60),
    }));
}

/**
 * The Gravity vortex spell circle over a windup interval, at `intensity` (0 light .. 1 heavy; each ability's
 * value is in `gravityConstants.ts`). Put it in a windup timing's `castBehaviours`. Pass `castSeconds` when
 * the payoff lands after the interval ends (Ease Burdens picks its ally mid-charge).
 */
export function gravitySpellCircle(intensity: number, castSeconds?: number): CastBehaviourEntry {
    return {
        timingStart: 'start',
        timingEnd: 'end',
        behaviour: CastBehaviours.SpellCircle({
            style: SPELL_CIRCLE_STYLE_GRAVITY,
            intensity,
            ...(castSeconds !== undefined ? { castSeconds } : {}),
        }),
    };
}
