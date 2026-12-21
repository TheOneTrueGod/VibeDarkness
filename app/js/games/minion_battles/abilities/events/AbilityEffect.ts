import type { RecoveryChargeType } from '../abilityUses';
import type { ExplosionEffectProperties } from '../../game/effects/effectProperties';
import type { TerrainClearPresetName, TerrainClearSpec } from '../../game/terrainEffects/terrainClearing';
import type { AbsorbBurstPresetName, AbsorbBurstStyle } from '../../game/effects/absorbBurst';
import type { SpellCircleFlashSpec } from '../../game/spellCircles/spellCircles';
import type { SpriteProjectileConfig } from '../../game/projectiles/projectile_defs';

/**
 * Declarative effect variants for ability event rules.
 * Effects are executed in order when a rule matches.
 */
export type AbilityEffect =
    | {
        type: 'recoverCharge';
        chargeType: RecoveryChargeType;
        amount: number;
        recipient?: 'randomAbility' | 'allAbilities';
        /**
         * When true, the ability currently being cast is excluded from the random recipient selection.
         * Only applies when recipient is 'randomAbility'.
         * Maps to `excludeAbilityId: context.ability.id` at runtime.
         * Do NOT use `excludeSelf` — that would (incorrectly) exclude the caster unit.
         */
        excludeCurrentAbility?: boolean;
    }
    | {
        type: 'restoreUses';
        /** Uses added to each listed ability the caster currently has, capped at that ability's max. */
        amount: number;
        abilityIds: readonly string[];
    }
    | {
        type: 'grantResource';
        /** Resource on the caster (e.g. `ResourceId.Charge`). No-op when the caster lacks it. */
        resourceId: string;
        /** Added to the pool, clamped to its max. The ability's research `resourceGainFlat` adds to it. */
        amount: number;
        /**
         * Visual only: a spell circle flashed on the unit that gains the resource (usually faint and brief,
         * e.g. `GRAVITY_GAIN_SPELL_CIRCLE`). Skipped when nothing is granted.
         */
        spellCircle?: SpellCircleFlashSpec;
    }
    | {
        type: 'grantChargeToNearbyAllies';
        chargeType: RecoveryChargeType;
        /** Charges granted per qualifying ally. */
        amount: number;
        /** Max distance (px) from caster to qualify. */
        radius: number;
        /** If true, also grants to the caster itself. Default false. */
        includeSelf?: boolean;
    }
    | { type: 'setFlag'; flag: string; value: boolean }
    | {
        type: 'applyKnockbackToPrimaryTarget';
        /** Knockback tier (1 = light, 3 = heavy). Unit knockbackResistance subtracts before applying. */
        tier: number;
        sourceAbilityId: string;
        /**
         * 'awayFromCaster' (default): straight out from the caster.
         * 'clockwiseAroundCaster': perpendicular to the line from the caster to the target, clockwise
         * on screen, so the target is carried around the caster.
         */
        direction?: 'awayFromCaster' | 'clockwiseAroundCaster';
    }
    | {
        type: 'applyKnockbackToAllTargets';
        /** Knockback tier (1 = light, 3 = heavy). Applied to every unit in context.targets. */
        tier: number;
        sourceAbilityId: string;
    }
    /**
     * Non-interrupting push of the primary target (`game/units/unitNudge.ts`): no CC, no armour gate, no
     * interrupt; units immune to forced movement ignore it. Terrain-clamped.
     */
    | {
        type: 'nudgePrimaryTarget';
        /** Push distance in px. */
        distance: number;
        /** Seconds the slide takes. Default 0.12. */
        duration?: number;
        /** 'alongProjectile' uses the hitting projectile's current velocity and falls back to 'awayFromCaster'. */
        direction: 'awayFromCaster' | 'towardCaster' | 'alongProjectile';
    }
    | { type: 'applyStunnedToPrimaryTarget'; duration: number; ccCharges?: number }
    /** Adds `stacks` of a mark (`buffs/marks/`, e.g. Conductive) to the unit that was hit, refreshing it. */
    | { type: 'applyMarkToPrimaryTarget'; markId: string; stacks: number }
    /** Adds `stacks` bleed stacks to the unit that was hit. */
    | { type: 'applyBleedToPrimaryTarget'; stacks: number }
    /** Interrupts the primary target unless CC armour or a juggernaut window protects it (`canCcInterrupt`). */
    | { type: 'interruptPrimaryTargetAbilities' }
    | { type: 'setAbilityNote'; abilityId: string; note: Record<string, unknown> }
    | {
        type: 'triggerAoEExplosion';
        /**
         * EffectType string passed to the spawned Effect (controls the visual).
         * Omit when `spriteEffectId` is set — the runtime will use `'SpriteEffect'` automatically.
         */
        effectType?: string;
        /**
         * Named SpriteEffectDef id (key in SPRITE_EFFECT_DEFS). When set, the explosion visual
         * uses `effectType: 'SpriteEffect'` with `effectData: { defId }`. Provide this instead of
         * spelling out effectType for sprite-based explosion visuals.
         */
        spriteEffectId?: string;
        /** Blast radius in pixels. Units within this distance of the projectile's death position are hit. */
        effectRadius: number;
        /** Base damage dealt to each unit in the radius. */
        damage: number;
        /** Maximum number of units that can be hit (closest first). */
        maxTargets: number;
        /** Optional knockback tier applied to each hit unit (1 = light, 3 = heavy). */
        knockbackTier?: number;
        /** Duration of the spawned VFX effect in seconds. Default: 0.25. */
        effectDuration?: number;
        /** Typed visual properties forwarded to the spawned explosion Effect. */
        effectProperties?: ExplosionEffectProperties;
    }
    | {
        type: 'clearTerrainEffects';
        /** A `TERRAIN_CLEARS` preset name, or an explicit spec. */
        clear: TerrainClearPresetName | TerrainClearSpec;
        /** Radius (px) of the circle cleared. */
        radiusPx: number;
        /** Circle centre. Default 'primaryTarget' (falls back to the projectile, then the caster). */
        at?: 'primaryTarget' | 'caster';
    }
    /**
     * Visual only: particles burst out of the event's source, hang, then fly into the caster
     * (`game/effects/absorbBurst.ts`). Source: the event's tile (ON_ROCK_BROKEN), else the primary target,
     * else the projectile; no source, no burst. Seeded from the source and game time, never engine RNG.
     */
    | {
        type: 'absorbBurst';
        /** An `ABSORB_BURST_PRESETS` name, or an explicit style. */
        burst: AbsorbBurstPresetName | AbsorbBurstStyle;
    }
    /**
     * Fires one projectile at the nearest living, targetable enemy of the caster within `searchRadius` of
     * the event's source: the event's tile centre (ON_ROCK_BROKEN), else the primary target, else the caster.
     * No enemy in range, no launch. Ties go to the first unit in `engine.units` order, so it is deterministic.
     * The projectile flies `maxRange` along that aim and carries `sourceAbilityId`, so that ability's
     * projectile hit rules run (e.g. `'throw_rock'` for an ordinary thrown rock).
     */
    | {
        type: 'launchProjectileAtNearestEnemy';
        /** Ability whose projectile this is (its hit and block rules apply). */
        sourceAbilityId: string;
        damage: number;
        /** Px per second. */
        speed: number;
        /** Flight distance in px. */
        maxRange: number;
        /** How far (px) from the source to look for an enemy. Default `maxRange`. */
        searchRadius?: number;
        projectileType?: string;
        spriteConfig?: SpriteProjectileConfig;
    }
    | AbilityCustomEffect;

/**
 * Escape hatch for effects that need bespoke runtime logic.
 * `comment` is required so intent is clear in data-first ability definitions.
 */
export interface AbilityCustomEffect {
    type: 'custom';
    effectId: string;
    comment: string;
    params?: Record<string, unknown>;
}
