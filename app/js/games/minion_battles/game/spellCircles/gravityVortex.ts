/**
 * The Gravity "vortex" spell circle (plan 0012): the event horizon's hole and disk under a soft breathing
 * glow, with particles that spawn round the rim and spiral in, faster and faster, until the hole
 * swallows them. Drawn **top-down** (no perspective squash), as the battle camera sees it.
 *
 * This file is the one model of the look. It is pure: {@link vortexFrame} turns a preset and a time into
 * shapes in circle space (centre at 0,0, rim at `radius`). The battle painter (`effect_defs/gravitySpellCircle.ts`)
 * draws it, and so do the Ideas-page previews (the SVG tile in `Ideas/fxArt/gravityArt.tsx`), so the art and
 * the game cannot drift apart.
 *
 * **Intensity** (0..1) picks the look between {@link VORTEX_LIGHT} (0) and {@link VORTEX_HEAVY} (1) with
 * {@link vortexPresetAt}. Gravity abilities set it from their cost (`gravityConstants.ts`), and keep it under
 * 0.5 so stronger abilities have room above them.
 */

/** Which palette colour a shape is painted with (see `FxColors`). */
export type VortexTone = 'primary' | 'secondary' | 'light' | 'shade' | 'void';

export interface VortexPreset {
    /** Particles alive at once. */
    particleCount: number;
    /** Seconds from spawning on the rim to being swallowed. Spread by +-`lifeSpread`. */
    life: number;
    lifeSpread: number;
    /** Spawn ring as shares of the radius (particles appear between these, just outside the rim). */
    spawnMin: number;
    spawnMax: number;
    /**
     * How sharply the fall speeds up: the distance left falls as `(1 - s)^fallPower` over the life share
     * `s`, so a power under 1 is slow at the rim and fast at the hole.
     */
    fallPower: number;
    /** Turns a particle makes on its way in (most of them in the last stretch). */
    turns: number;
    /** Particle size (px at radius 70) range. */
    sizeMin: number;
    sizeMax: number;
    /** How far a fast particle stretches along its path (0 = round dots). */
    streak: number;
    /** Hole radius as a share of the caster's body radius (0.9 = just inside the body's edge). */
    holeCasterShare: number;
    /** Opacity of the hole (1 hides the caster's body under it completely). */
    holeAlpha: number;
    /** The thin bright rim round the hole (px at radius 70). */
    holeRimWidth: number;
    /** Opacity of the soft glow round the hole (0 = none). */
    holeGlow: number;
    /** Seconds per breath of the background glow and the hole rim. */
    breathSeconds: number;
    /** Peak opacity of the soft glow filling the circle (it breathes down by `glowBreathe` of that). */
    glow: number;
    glowBreathe: number;
    /** Size a particle shrinks to at the hole, as a share of its size on the rim. */
    shrinkTo: number;
    /** The outer rim: width (px at radius 70), dash length (0 = solid). */
    rimWidth: number;
    rimDash: number;
    /** Opacity of the darkened ground under the circle (0 = none). */
    groundDark: number;
    /** A faint Einstein ring just outside the hole, this share of the hole radius further out (0 = none). */
    einsteinRing: number;
    /** Share of particles that spawn already in the secondary colour (then heat up as usual). */
    secondaryShare: number;
    /** Share of particles that stay primary all the way in (never heat up). */
    steadyShare: number;
}

/** Light cast: the liked event horizon - a thin pale disk of small motes round a hole the size of the caster. */
export const VORTEX_LIGHT: VortexPreset = {
    particleCount: 26,
    life: 2.6,
    lifeSpread: 0.6,
    spawnMin: 1.0,
    spawnMax: 1.12,
    fallPower: 0.55,
    turns: 1.1,
    sizeMin: 0.7,
    sizeMax: 1.4,
    streak: 1.6,
    holeCasterShare: 0.9,
    holeAlpha: 0.92,
    holeRimWidth: 0.8,
    holeGlow: 0.2,
    breathSeconds: 2.4,
    glow: 0.14,
    glowBreathe: 0.3,
    shrinkTo: 0.3,
    rimWidth: 0.8,
    rimDash: 3,
    groundDark: 0.15,
    einsteinRing: 0.25,
    secondaryShare: 0.2,
    steadyShare: 0.2,
};

/**
 * Heavy cast: the same look made heavier through the particles, not the middle. The same hole with a
 * thin rim and a faint glow; big, dense particles; a darker ground.
 */
export const VORTEX_HEAVY: VortexPreset = {
    particleCount: 44,
    life: 3.4,
    lifeSpread: 0.8,
    spawnMin: 1.0,
    spawnMax: 1.18,
    fallPower: 0.45,
    turns: 1.4,
    sizeMin: 1.6,
    sizeMax: 3.1,
    streak: 1.2,
    holeCasterShare: 0.9,
    holeAlpha: 0.92,
    holeRimWidth: 1.1,
    holeGlow: 0.16,
    breathSeconds: 3.2,
    glow: 0.18,
    glowBreathe: 0.3,
    shrinkTo: 0.3,
    rimWidth: 1.8,
    rimDash: 0,
    groundDark: 0.45,
    einsteinRing: 0.3,
    secondaryShare: 0.2,
    steadyShare: 0.2,
};

/** Every numeric preset field, for blending. */
const PRESET_KEYS = Object.keys(VORTEX_LIGHT) as (keyof VortexPreset)[];

/**
 * The look at `intensity` (0 = {@link VORTEX_LIGHT}, 1 = {@link VORTEX_HEAVY}), each field blended linearly.
 * The particle count is rounded. Values outside 0..1 are clamped.
 */
export function vortexPresetAt(intensity: number): VortexPreset {
    const t = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 0));
    if (t === 0) return { ...VORTEX_LIGHT };
    if (t === 1) return { ...VORTEX_HEAVY };
    const out = {} as VortexPreset;
    for (const key of PRESET_KEYS) out[key] = VORTEX_LIGHT[key] + (VORTEX_HEAVY[key] - VORTEX_LIGHT[key]) * t;
    out.particleCount = Math.round(out.particleCount);
    return out;
}

/** The radius the preset's pixel sizes are tuned for. Other radii scale them. */
export const VORTEX_DESIGN_RADIUS = 70;

/**
 * Caster body radius as a share of the circle radius in battle: a player (20 px, `Medium`) in a 1.2-cell
 * (48 px) spell circle. Previews with no real caster use it to size the hole.
 */
export const VORTEX_PLAYER_SHARE = 20 / 48;

export interface VortexParticle {
    x: number;
    y: number;
    /** Radius across the path. */
    size: number;
    /** Length along the path, as a multiple of `size` (1 = round). */
    stretch: number;
    /** Direction of travel, radians. */
    angle: number;
    alpha: number;
    tone: VortexTone;
}

export interface VortexFrame {
    radius: number;
    holeRadius: number;
    /** Opacity of the background glow now, after breathing. */
    glow: number;
    /** 0..1, the breath (rim pulse). */
    breath: number;
    particles: VortexParticle[];
}

/** Small deterministic hash so every particle's path is fixed and the loop is seamless. */
function hash01(n: number): number {
    let t = (n * 0x9e3779b1) >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const TAU = Math.PI * 2;
/** Life share at which the hole swallows the particle (the path's singularity is cut off here). */
const SWALLOW = 0.985;

/** Distance from the centre (as a share of the spawn radius) at life share `s`. */
function fallShare(s: number, power: number): number {
    return Math.pow(1 - s * SWALLOW, power);
}

/**
 * Angle swept by life share `s`. Angular speed grows as the particle nears the hole (roughly Kepler), so
 * the spiral winds tight at the end.
 */
function sweep(s: number, p: VortexPreset): number {
    const end = 1 / Math.sqrt(fallShare(1, p.fallPower)) - 1;
    return (p.turns * TAU * (1 / Math.sqrt(fallShare(s, p.fallPower)) - 1)) / end;
}

/**
 * A particle's colour. Most start primary and heat up (secondary, then light) as they near the hole; a
 * `secondaryShare` start already secondary at the rim; a `steadyShare` stay primary all the way in.
 */
function toneFor(heat: number, roll: number, p: VortexPreset): VortexTone {
    if (roll < p.steadyShare) return 'primary';
    if (heat > 0.7) return 'light';
    if (roll < p.steadyShare + p.secondaryShare) return 'secondary';
    return heat > 0.35 ? 'secondary' : 'primary';
}

/** The vortex at time `t` seconds, for a circle of `radius` round a caster of body radius `casterRadius`. */
export function vortexFrame(
    p: VortexPreset,
    t: number,
    radius = VORTEX_DESIGN_RADIUS,
    casterRadius = radius * VORTEX_PLAYER_SHARE,
): VortexFrame {
    const k = radius / VORTEX_DESIGN_RADIUS;
    const breath = 0.5 - 0.5 * Math.cos((t / p.breathSeconds) * TAU);
    const holeRadius = Math.min(radius * 0.8, casterRadius * p.holeCasterShare);
    const fadeBand = radius * 0.12;
    const particles: VortexParticle[] = [];
    for (let i = 0; i < p.particleCount; i++) {
        const life = p.life + (hash01(i * 7 + 1) * 2 - 1) * p.lifeSpread;
        const phase = hash01(i * 7 + 2);
        const age = (t / life + phase) % 1;
        // Each pass round the loop spawns at a fresh angle and distance, so the rim never shows a pattern.
        const cycle = Math.floor(t / life + phase);
        const seed = i * 131 + cycle * 977;
        const a0 = hash01(seed + 3) * TAU;
        const r0 = radius * (p.spawnMin + (p.spawnMax - p.spawnMin) * hash01(seed + 4));
        const baseSize = (p.sizeMin + (p.sizeMax - p.sizeMin) * hash01(seed + 5)) * k;
        const d = r0 * fallShare(age, p.fallPower);
        const theta = a0 + sweep(age, p);
        // Speed share: how fast it is moving now against the rim (drives the streak and the colour).
        const ahead = Math.min(1, age + 0.01);
        const dNext = r0 * fallShare(ahead, p.fallPower);
        const thNext = a0 + sweep(ahead, p);
        const nx = Math.cos(thNext) * dNext - Math.cos(theta) * d;
        const ny = Math.sin(thNext) * dNext - Math.sin(theta) * d;
        const speed = Math.hypot(nx, ny) / (radius * 0.012);
        const heat = Math.min(1, Math.max(0, 1 - (d - holeRadius) / (radius - holeRadius)));
        // Fade in at the rim; shrink and fade as the hole takes it.
        const fadeIn = Math.min(1, age / 0.12);
        const inHole = Math.max(0, Math.min(1, (d - holeRadius) / fadeBand));
        // Smaller the nearer the middle: full size at the spawn ring, `shrinkTo` at the hole.
        const near = Math.max(0, Math.min(1, (d - holeRadius) / (r0 - holeRadius)));
        const shrink = (p.shrinkTo + (1 - p.shrinkTo) * Math.sqrt(near)) * (0.6 + 0.4 * inHole);
        particles.push({
            x: Math.cos(theta) * d,
            y: Math.sin(theta) * d,
            size: baseSize * shrink,
            stretch: 1 + Math.min(3, p.streak * Math.max(0, speed - 1) * 0.5),
            angle: Math.atan2(ny, nx),
            alpha: fadeIn * inHole,
            tone: toneFor(heat, hash01(seed + 6), p),
        });
    }
    const glow = p.glow * (1 - p.glowBreathe + p.glowBreathe * breath);
    return { radius, holeRadius, glow, breath, particles };
}
