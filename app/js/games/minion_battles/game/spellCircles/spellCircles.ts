/**
 * Spell circles: the visual a caster draws around themselves while a cast charges.
 *
 * A spell circle is a classification of windup visual, not a single effect. It is roughly circular,
 * roughly symmetrical, follows the caster, runs on the caster's clock (haste and slow change its pace),
 * freezes at a pause plane, fizzles out if the cast is cut (`game/effects/castBound.ts`), and hides while
 * its caster is invisible to the local team (`Effect.concealedWithOwner`). Each core
 * tree has one style, so a glance tells you whose power is gathering.
 *
 * A style is a {@link SpellCircleStyleDef}: the effect type that paints it plus its default size, colours
 * and how long it lingers after the cast lands. Built-in styles are below; content may add more with
 * {@link registerSpellCircleStyle}. Abilities spawn one with `CastBehaviours.SpellCircle({ style })` on a
 * windup interval, or {@link spawnSpellCircle} from a hook.
 *
 * Use them sparingly: they mark medium windups (roughly 0.4 to 1.5 seconds) on medium-scale effects, and
 * read as a symbol of power. A quick jab or a basic attack should not draw one.
 */
import { Effect } from '../effects/Effect';
import type { CastBoundData } from '../effects/castBound';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { COMMAND_THEME, EARTH_THEME, LIGHT_THEME, STORM_THEME, WATER_THEME, WINDDANCER_THEME } from '../../themes/abilityThemes';
import { COMMAND_SPELL_CIRCLE_EFFECT_TYPE } from '../effect_defs/commandEffects';
import { MOTE_RING_SPELL_CIRCLE_EFFECT_TYPE, type RimMoteKind } from '../effect_defs/moteRingSpellCircle';
import { GRAVITY_SPELL_CIRCLE_EFFECT_TYPE } from '../effect_defs/gravitySpellCircle';
import { MOTE_PRESETS } from '../effects/motes';
import { resolveAbilityTheme, themeGlowPair } from '../../themes/abilityTheme';
import { WEAPON_ORBIT_EFFECT_TYPE } from '../effect_defs/weaponEffects';
import { DEFAULT_WEAPON_ORBIT_RADIUS } from '../effect_defs/weaponOrbit';
import { EARTH_SPELL_CIRCLE_EFFECT_TYPE, STORM_SPELL_CIRCLE_EFFECT_TYPE } from '../effect_defs/spellCircleEffects';
import { LAYERED_SPELL_CIRCLE_EFFECT_TYPE } from '../effect_defs/layeredSpellCircle';
import { CIRCLE_LAYER_STACKS } from './layeredCircle';

export interface SpellCircleStyleDef {
    /** Style id, usually the theme id of the tree that owns it (`'storm'`, `'earth'`, `'armory'`). */
    id: string;
    /** Effect type that paints the circle. Its painter reads `effectData` (see {@link SpellCircleEffectData}). */
    effectType: string;
    /** Default circle radius in pixels. */
    radius: number;
    /**
     * Seconds the circle keeps playing after the cast lands (a slam settling, a flash fading). The cast
     * moment is passed to the painter as `castAt`, a share of the effect's life.
     */
    linger?: number;
    /** Default style data (colours, counts) merged under a spec's `data`. */
    data?: Readonly<Record<string, unknown>>;
}

/** What an ability asks for. Omitted fields use the style's defaults. */
export interface SpellCircleSpec {
    style: string;
    /** Circle radius in pixels. */
    radius?: number;
    /** Override `linger` seconds. */
    linger?: number;
    /** Style data overrides (e.g. `boltCount` for storm, `weaponKind` for armory). */
    data?: Record<string, unknown>;
    /**
     * How strong the cast looks, 0..1 (default 0). Styles that read it scale their look with it (the
     * Gravity vortex blends from its light to its heavy look, Light's layers thicken); others ignore it. Keep everyday abilities
     * well under 1 so stronger ones have room above them.
     */
    intensity?: number;
    /**
     * Overall opacity, 0..1 (default 1). Every painter fades with it through `castBoundAlpha`; a faint
     * flash (a resource gain) uses a low value so it reads as an echo, not a cast.
     */
    opacity?: number;
}

/**
 * A spell circle flashed on a unit outside any cast (a resource gain, a reaction): it plays its charge over
 * `seconds`, then its cast moment and linger, and is not tied to a cast, so nothing can fizzle it.
 */
export interface SpellCircleFlashSpec extends SpellCircleSpec {
    /** Owner-local seconds from the flash to its cast moment (the linger plays after). */
    seconds: number;
}

/** Fields every spell circle painter can read from `effectData`. */
export interface SpellCircleEffectData {
    radius: number;
    /** Share (0..1) of the effect's life at which the cast lands. */
    castAt: number;
    /** Caster body radius, so a circle can keep clear of the body. */
    casterRadius: number;
    followOwner: true;
    /** Absent for a flash ({@link spawnSpellCircleFlash}), which belongs to no cast. */
    castBound?: CastBoundData;
    /** 0 normally; ramps to 1 when the cast is cut (see `castBoundAlpha`). */
    fizzle?: number;
    /** 0..1, from {@link SpellCircleSpec.intensity}. */
    intensity: number;
    /** 0..1, from {@link SpellCircleSpec.intensity}; read by `castBoundAlpha`. */
    opacity: number;
}

export const SPELL_CIRCLE_STYLE_STORM = 'storm';
export const SPELL_CIRCLE_STYLE_EARTH = 'earth';
export const SPELL_CIRCLE_STYLE_EARTH_LIGHT = 'earth_light';
export const SPELL_CIRCLE_STYLE_ARMORY = 'armory';
export const SPELL_CIRCLE_STYLE_LIGHT = 'light';
export const SPELL_CIRCLE_STYLE_COMMAND = 'command';
export const SPELL_CIRCLE_STYLE_WATER = 'water';
export const SPELL_CIRCLE_STYLE_GRAVITY = 'gravity';
export const SPELL_CIRCLE_STYLE_WINDDANCER = 'winddancer';

const storm = resolveAbilityTheme(STORM_THEME);
const earth = resolveAbilityTheme(EARTH_THEME);
const light = resolveAbilityTheme(LIGHT_THEME);
const commandGlow = themeGlowPair(resolveAbilityTheme(COMMAND_THEME));
const water = resolveAbilityTheme(WATER_THEME);
const winddancer = resolveAbilityTheme(WINDDANCER_THEME);

/**
 * Storm: a ring of lightning crackles into being around the caster, then bolts join it one pair at a
 * time (up to six), racing around the ring until the charge is let go in a flash.
 */
const STORM_STYLE: SpellCircleStyleDef = {
    id: SPELL_CIRCLE_STYLE_STORM,
    effectType: STORM_SPELL_CIRCLE_EFFECT_TYPE,
    radius: 1.4 * CELL_SIZE,
    linger: 0.12,
    data: {
        color: storm.secondaryNum,
        coreColor: 0xffffff,
        massColor: storm.primaryNum,
        boltCount: 6,
    },
};

/**
 * Earth: pebbles and stones shake loose and lift off the ground in a ring around the caster, hang there
 * as the charge builds, then slam down together as the ability lands.
 */
const EARTH_STYLE: SpellCircleStyleDef = {
    id: SPELL_CIRCLE_STYLE_EARTH,
    effectType: EARTH_SPELL_CIRCLE_EFFECT_TYPE,
    radius: 1.3 * CELL_SIZE,
    linger: 0.3,
    data: {
        // The stones are the ground's own grey-brown; the theme colours the dust and the outlines.
        stoneColor: 0x8a7766,
        stoneShadeColor: earth.shadeNum,
        dustColor: earth.primaryNum,
        stoneCount: 10,
    },
};

/**
 * Earth, light: the same stones, fewer and smaller, that hop up and drop back quickly. For short
 * charge beats (Rock Spike draws one before the rock breaks and another before it flies).
 */
const EARTH_LIGHT_STYLE: SpellCircleStyleDef = {
    id: SPELL_CIRCLE_STYLE_EARTH_LIGHT,
    effectType: EARTH_SPELL_CIRCLE_EFFECT_TYPE,
    radius: 1.05 * CELL_SIZE,
    linger: 0.15,
    data: {
        ...EARTH_STYLE.data,
        stoneCount: 6,
        stoneScale: 0.8,
        shakeEnd: 0.05,
        lastLiftStart: 0.15,
        liftTime: 0.3,
        slamStart: 0.62,
        liftPx: 8,
    },
};

/**
 * Light ("Last light"): a breathing halo holds off a ring of darkness. Smoky tendrils creep in and burn
 * away at the light's edge, and dark motes drawn in from outside catch light at the rim and fall to the
 * caster as gold. At the cast the light blooms and the dark is blown back. The dark shows on every cast;
 * `intensity` gives it more tendrils and motes and holds them further back. Chosen in
 * `docs/ideas/plans/0013_2026-11-26_light-spell-circle.md`; the layers live in `layeredCircle.ts`.
 */
const LIGHT_STYLE: SpellCircleStyleDef = {
    id: SPELL_CIRCLE_STYLE_LIGHT,
    effectType: LAYERED_SPELL_CIRCLE_EFFECT_TYPE,
    radius: 1.2 * CELL_SIZE,
    linger: 0.4,
    data: {
        layers: CIRCLE_LAYER_STACKS.lastLight,
        primaryColor: light.primaryNum,
        // The pale core; the Light theme has no secondary yet (plan 0013 P2.1).
        secondaryColor: 0xfff7d6,
    },
};

/**
 * Winddancer (plan 0014): the Eye of the storm. A cyclone wall of short fast arcs rings the caster, motes
 * orbit on tilted paths and rings of air ripple outward; at the cast a push ring shoves the air away.
 * Intensity adds arcs, motes and pulses. Layers live in `windCircleLayers.ts`.
 */
const WINDDANCER_STYLE: SpellCircleStyleDef = {
    id: SPELL_CIRCLE_STYLE_WINDDANCER,
    effectType: LAYERED_SPELL_CIRCLE_EFFECT_TYPE,
    radius: 1.2 * CELL_SIZE,
    linger: 0.3,
    data: {
        layers: CIRCLE_LAYER_STACKS.eyeOfTheStorm,
        primaryColor: winddancer.primaryNum,
        secondaryColor: winddancer.secondaryNum,
    },
};

/**
 * Armory: pictures of the weapon being forged spin out around the caster, circle, and come back in to
 * the hand. Painted by the conjure orbit (`WEAPON_ORBIT_EFFECT_TYPE`); `data.weaponKind` picks the art.
 */
const ARMORY_STYLE: SpellCircleStyleDef = {
    id: SPELL_CIRCLE_STYLE_ARMORY,
    effectType: WEAPON_ORBIT_EFFECT_TYPE,
    radius: DEFAULT_WEAPON_ORBIT_RADIUS,
};

/**
 * Command (the spirit animal): a pine ring with a turning lime rune band, shedding motes that rise off its
 * rim in mirrored pairs. At the cast the ring flares and the motes leap away.
 */
const COMMAND_STYLE: SpellCircleStyleDef = {
    id: SPELL_CIRCLE_STYLE_COMMAND,
    effectType: COMMAND_SPELL_CIRCLE_EFFECT_TYPE,
    radius: 1.2 * CELL_SIZE,
    linger: 0.25,
    data: {
        ringColor: commandGlow.dark,
        runeColor: commandGlow.light,
        moteColor: commandGlow.light,
        glowColor: commandGlow.dark,
        moteCount: 13,
    },
};

/**
 * Water (Tidewater): a navy ring with a turning band of seafoam rune dashes. Ice shards tumble off its rim
 * and water droplets are flicked up and fall back (`gravityPx`), interleaved round it. At the cast the ring
 * flares and the motes burst away. Painted by the data-driven `SpellCircleMoteRing`; the counts sit a little
 * under the particle studio's Ring counts (shards 16, droplets 18) since the two kinds share one rim.
 */
const WATER_RIM_MOTES: readonly RimMoteKind[] = [
    { spec: MOTE_PRESETS.iceShards(WATER_THEME.id), count: 14 },
    { spec: MOTE_PRESETS.droplets(WATER_THEME.id), count: 16 },
];

const WATER_STYLE: SpellCircleStyleDef = {
    id: SPELL_CIRCLE_STYLE_WATER,
    effectType: MOTE_RING_SPELL_CIRCLE_EFFECT_TYPE,
    radius: 1.2 * CELL_SIZE,
    linger: 0.25,
    data: {
        ringColor: water.primaryNum,
        runeColor: water.secondaryNum,
        // The studio ring turns once every 4 s.
        runeTurnsPerSec: 0.25,
        runePairs: 10,
        rimMotes: WATER_RIM_MOTES,
    },
};

/**
 * Gravity (the vortex, Starfall): a black hole the size of the caster's body under a soft glow; violet and
 * starlight particles spawn round the rim and spiral in, faster and smaller, until the hole swallows them. At
 * the cast it all falls into the hole. `intensity` blends from the light look to the heavy one (denser,
 * bigger particles, darker ground). Chosen in `docs/ideas/plans/0012_2026-11-25_gravity-spell-circle.md`; the
 * look lives in `gravityVortex.ts`. The Starfall pair is the circle's own until the Gravity theme takes it.
 */
/** The Gravity circle's Starfall pair (violet, starlight). Other Gravity visuals (Lift's cast wave) reuse it. */
export const GRAVITY_SPELL_CIRCLE_COLORS = { primary: 0x6d28d9, secondary: 0xfde68a } as const;

const GRAVITY_STYLE: SpellCircleStyleDef = {
    id: SPELL_CIRCLE_STYLE_GRAVITY,
    effectType: GRAVITY_SPELL_CIRCLE_EFFECT_TYPE,
    radius: 1.2 * CELL_SIZE,
    linger: 0.3,
    data: {
        primaryColor: GRAVITY_SPELL_CIRCLE_COLORS.primary,
        secondaryColor: GRAVITY_SPELL_CIRCLE_COLORS.secondary,
    },
};

const STYLES = new Map<string, SpellCircleStyleDef>(
    [STORM_STYLE, EARTH_STYLE, EARTH_LIGHT_STYLE, LIGHT_STYLE, WINDDANCER_STYLE, ARMORY_STYLE, COMMAND_STYLE, WATER_STYLE, GRAVITY_STYLE].map((s) => [
        s.id,
        s,
    ]),
);

/** Add or replace a style. Content registers its own styles at load (like conjured weapons). */
export function registerSpellCircleStyle(def: SpellCircleStyleDef): void {
    STYLES.set(def.id, def);
}

export function getSpellCircleStyle(id: string): SpellCircleStyleDef | undefined {
    return STYLES.get(id);
}

export function listSpellCircleStyles(): SpellCircleStyleDef[] {
    return [...STYLES.values()];
}

interface SpellCircleCaster {
    id: string;
    x: number;
    y: number;
    radius: number;
}

export interface SpawnSpellCircleOptions {
    /** Owner-local seconds from now until the cast lands (normally the windup window). */
    castSeconds: number;
    /**
     * The cast the circle belongs to; the circle fizzles if the caster stops casting it early. Omit for a
     * circle that belongs to no cast (see {@link spawnSpellCircleFlash}).
     */
    abilityId?: string;
}

/** The effect for a spell circle, or undefined for an unknown style. Pure; does not add it anywhere. */
export function createSpellCircleEffect(
    caster: SpellCircleCaster,
    spec: SpellCircleSpec,
    opts: SpawnSpellCircleOptions,
): Effect | undefined {
    const style = getSpellCircleStyle(spec.style);
    if (!style) return undefined;
    const castSeconds = Math.max(0.05, opts.castSeconds);
    const linger = Math.max(0, spec.linger ?? style.linger ?? 0);
    const duration = castSeconds + linger;
    const castAt = castSeconds / duration;
    const data: SpellCircleEffectData & Record<string, unknown> = {
        ...style.data,
        ...spec.data,
        radius: spec.radius ?? style.radius,
        intensity: Math.max(0, Math.min(1, spec.intensity ?? 0)),
        opacity: Math.max(0, Math.min(1, spec.opacity ?? 1)),
        castAt,
        casterRadius: caster.radius,
        followOwner: true,
        ...(opts.abilityId !== undefined ? { castBound: { abilityId: opts.abilityId, castAt } } : {}),
    };
    return new Effect({
        x: caster.x,
        y: caster.y,
        duration,
        effectType: style.effectType,
        timeDomain: 'owner',
        ownerActorId: caster.id,
        pauseBehaviour: 'hold',
        // A spell circle would give away a caster the local team can't see.
        concealedWithOwner: true,
        effectData: data,
    });
}

/** Spawn a spell circle on `caster`. Returns false (and spawns nothing) for an unknown style. */
export function spawnSpellCircle(
    engine: { addEffect?(effect: Effect): void },
    caster: SpellCircleCaster,
    spec: SpellCircleSpec,
    opts: SpawnSpellCircleOptions,
): boolean {
    const effect = createSpellCircleEffect(caster, spec, opts);
    if (!effect) return false;
    engine.addEffect?.(effect);
    return true;
}

/**
 * Flash a spell circle on `unit` outside any cast (Gravity Shield's refund draws a faint Gravity vortex on
 * the caster). Render-only. Returns false (and spawns nothing) for an unknown style.
 */
export function spawnSpellCircleFlash(
    engine: { addEffect?(effect: Effect): void },
    unit: SpellCircleCaster,
    spec: SpellCircleFlashSpec,
): boolean {
    const { seconds, ...circle } = spec;
    return spawnSpellCircle(engine, unit, circle, { castSeconds: seconds });
}
