/**
 * Court Magician enemy family: ids, colours and the numbers several abilities share. The Court
 * Magician is the castle's last illusionist, fighting through a set of dark crystals: he orders them one at a
 * time to leap (Crystal Glide), charge (Crystal Ram) or burst into shards (Crystal Burst), and blinks away when
 * cornered (Blink). Enraged, he stops time and fuses the crystals into one laser (Crystal Laser) that the party
 * has to shield in turns. Rearrange, Shard Nova and Crystal Volley order every crystal at once; he no longer
 * uses them, but they remain for anything else that commands crystals.
 */

import { AbilityGroupId, formatGroupId } from '../AbilityGroupId';
import { resolveAbilityTheme } from '../../themes/abilityTheme';
import { COURT_MAGIC_THEME } from '../../themes/abilityThemes';
import { Effect } from '../../game/effects/Effect';
import type { PulseEffectData } from '../../game/effect_defs/aoeEffects';
import { GROUND_SLAM_EFFECT_TYPE, type GroundSlamEffectData } from '../../game/effect_defs/groundSlamEffects';
import type { Unit } from '../../game/units/Unit';
import type { EngineContext } from '../../game/EngineContext';
import { tryDamageOrBlock } from '../../abilities/blockingHelpers';
import { CircleHitbox } from '../../hitboxes';

const GROUP = formatGroupId(AbilityGroupId.EnemyCourtMagician);

export const REARRANGE_ABILITY_ID = `${GROUP}01`;
export const SHARD_NOVA_ABILITY_ID = `${GROUP}02`;
export const CRYSTAL_VOLLEY_ABILITY_ID = `${GROUP}03`;
export const CRYSTAL_RAM_ABILITY_ID = `${GROUP}04`;
export const BLINK_ABILITY_ID = `${GROUP}05`;
export const MIRROR_SWAP_ABILITY_ID = `${GROUP}06`;
/** Enemy super (90+ range). */
export const CRYSTAL_LASER_ABILITY_ID = `${GROUP}90`;
export const CONJURE_CRYSTAL_ABILITY_ID = `${GROUP}07`;
/** One crystal's own Shard Nova ring, cast on command. */
export const CRYSTAL_BURST_ABILITY_ID = `${GROUP}08`;
/** One crystal's own Rearrange leap, cast on command. */
export const CRYSTAL_GLIDE_ABILITY_ID = `${GROUP}09`;
/** The familiar raven's two-bolt shot. */
export const FORKED_BOLT_ABILITY_ID = `${GROUP}10`;

export const COURT_MAGICIAN_ID = 'court_magician';
/** The magician sealed in his circle: untouchable, and a living master for his crystals. */
export const COURT_MAGICIAN_SEALED_ID = 'court_magician_sealed';
export const COURT_CRYSTAL_ID = 'court_crystal';
export const FAMILIAR_RAVEN_ID = 'familiar_raven';
export const FAMILIAR_RAVEN_REFLECTION_ID = 'familiar_raven_reflection';

const THEME = resolveAbilityTheme(COURT_MAGIC_THEME);
/** Crystal mass: bodies, telegraph fills. */
export const COURT_VIOLET = THEME.primaryNum;
/** The event: shard edges, beams, flashes. */
export const COURT_ORCHID = THEME.secondaryNum;
/** Telegraph red for every Court Magician attack that can hurt. */
export const COURT_TELEGRAPH_RED = 0xef4444;

/** A soft violet pulse (cast flourishes, crystals arriving). */
export const COURT_PULSE_COLORS = [COURT_ORCHID, COURT_VIOLET, 0x12001f] as const;

/** Crystal landing puff reaches this many crystal radii (kept small: several crystals land at once). */
export const CRYSTAL_LANDING_PULSE_RADII = 2;

/** A rearranged crystal that lands hurts everything within this many px of its edge (plus its own radius). */
export const CRYSTAL_LANDING_STRIKE_EXTRA_RADIUS = 40;
export const CRYSTAL_LANDING_DAMAGE = 3;

/** Radius of the landing shockwave and damage circle for a crystal of `crystalRadius`. */
export function crystalLandingStrikeRadius(crystalRadius: number): number {
    return CRYSTAL_LANDING_STRIKE_EXTRA_RADIUS + crystalRadius;
}

/** What a landing crystal does to the ground around it. Unset fields are Rearrange's. */
export interface CrystalLandingStrikeOptions {
    /** Reach in px from the crystal's centre (default `crystalLandingStrikeRadius` of the crystal). */
    radius?: number;
    /** Default `CRYSTAL_LANDING_DAMAGE`. */
    damage?: number;
    /** Ability the damage is credited to (default Rearrange). */
    abilityId?: string;
}

const CRYSTAL_SLAM_SEC = 0.9;

/** A crystal slamming down: a violet flash, dust and small cracks that linger where it hit. `radius` is the hit area. */
export function crystalSlam(at: { x: number; y: number }, radius: number): Effect {
    const data: GroundSlamEffectData = {
        color: COURT_ORCHID,
        flashColor: 0xf5e6ff,
        dustColor: 0x8f877c,
        // From the spot alone, so every client draws the same cracks.
        seed: at.x * 0.13 + at.y * 0.37,
        crackScale: 0.65,
    };
    return new Effect({
        x: at.x,
        y: at.y,
        duration: CRYSTAL_SLAM_SEC,
        effectRadius: radius,
        effectType: GROUND_SLAM_EFFECT_TYPE,
        effectData: { ...data },
        pauseBehaviour: 'hold',
    });
}

/**
 * A crystal slams into place (Rearrange, Crystal Glide): the ground cracks, a small shockwave marks the area and
 * every enemy of `caster` inside it takes the landing damage.
 */
export function crystalLandingStrike(
    engine: EngineContext,
    caster: Unit,
    crystal: Unit,
    options: CrystalLandingStrikeOptions = {},
): void {
    const radius = options.radius ?? crystalLandingStrikeRadius(crystal.radius);
    engine.addEffect(crystalSlam(crystal, radius));
    engine.addEffect(crystalLandingPulse(crystal, { effectData: landingPulseData(radius) }));
    for (const target of CircleHitbox.getUnitsInHitbox(engine, caster, crystal.x, crystal.y, radius)) {
        tryDamageOrBlock(target, {
            engine,
            gameTime: engine.gameTime,
            eventBus: engine.eventBus,
            attackerX: crystal.x,
            attackerY: crystal.y,
            attackerId: caster.id,
            abilityId: options.abilityId ?? REARRANGE_ABILITY_ID,
            damage: options.damage ?? CRYSTAL_LANDING_DAMAGE,
            attackType: 'melee',
        });
    }
}

function landingPulseData(maxRadius: number): PulseEffectData {
    return { colors: [...COURT_PULSE_COLORS], maxRadius, alpha: 0.7, lineWidth: 2 };
}

/** The subtle puff a crystal gives off when it settles into place (Rearrange, Crystal Laser's wall). */
export function crystalLandingPulse(unit: Unit, extra?: Partial<ConstructorParameters<typeof Effect>[0]>): Effect {
    const data: PulseEffectData = {
        colors: [...COURT_PULSE_COLORS],
        maxRadius: unit.radius * CRYSTAL_LANDING_PULSE_RADII,
        alpha: 0.6,
        lineWidth: 1.5,
    };
    return new Effect({ x: unit.x, y: unit.y, duration: 0.35, effectType: 'Pulse', effectData: data, ...extra });
}
