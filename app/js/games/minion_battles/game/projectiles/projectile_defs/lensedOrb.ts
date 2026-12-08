/**
 * The "Lensed orb" look (plan `docs/ideas/plans/0015_2026-12-07_singularity-look.md`): a void core with a
 * breathing starlight rim under a soft halo, and the ground specks round it bent by a gravitational lens,
 * kept inside the pull radius.
 *
 * This file is the one model of the look. It is pure: {@link lensedOrbFrame} turns a look, the orb's world
 * position, its radii and the time into shapes round the orb's centre (world px). The battle painter
 * (`singularityDef.ts`) draws it and so does the Ideas artbook (`Ideas/fxArt/singularityArt.tsx`), so the
 * art and the game cannot drift apart. Any orb-like gravity projectile can reuse it with its own look.
 *
 * Specks are fixed to the **world**, one per grid cell at a hashed spot, so the orb swims through them as
 * it drifts. The lens maps a speck at distance `b` from the centre to `(b + sqrt(b^2 + 4E^2)) / 2`, so
 * every speck within `P - E^2 / P` of the centre lands between the Einstein ring `E` and the pull edge `P`,
 * stretched round the ring; nothing is drawn past `P`.
 */

export type LensedOrbTone = 'primary' | 'secondary' | 'light' | 'void';

export interface LensedOrbLook {
    /** Void core radius, as a share of the hit radius (1 = the core is the hitbox). */
    holeShare: number;
    /** Einstein ring radius, as a share of the hit radius. */
    einsteinShare: number;
    /** Soft halo radius, as a share of the hit radius: an effect only, it may reach past the hitbox. */
    haloShare: number;
    /** Specks fade out over this share of the pull radius before its edge. */
    edgeFadeShare: number;
    /** World grid cell (px); one speck per cell. Bigger = sparser. */
    speckCell: number;
    /** Speck half-width across its streak, and the longest half-length a stretched speck reaches (px). */
    speckWidth: number;
    speckMaxLength: number;
    /** Every Nth speck is secondary; the rest are light. */
    secondaryEvery: number;
    /** Speck opacity: unstretched, plus this much more when fully stretched. */
    speckAlpha: number;
    speckStretchAlpha: number;
    /** Seconds per breath of the halo and rim. */
    breathSeconds: number;
    /** Halo opacity at its faintest, plus this much at the top of a breath. Drawn to `haloShare` of the hit radius. */
    haloAlpha: number;
    haloBreathe: number;
    /** Seconds a tug pulse ring takes to fall from the pull edge into the core, its peak opacity and colour. */
    pulseSeconds: number;
    pulseAlpha: number;
    pulseTone: LensedOrbTone;
    /** Seconds a hit ripple spreads on the struck unit. */
    hitRippleSeconds: number;
    /** Seconds the specks linger, fading out, after the orb itself vanishes. */
    speckFadeSeconds: number;
}

/**
 * Singularity's look. Tuned in the artbook: one speck per 19 px cell, kept faint so it never hides units.
 * The void core is the hitbox; the ring and halo were tuned as 0.62 and 1 of a hitbox 1/0.42 the core's size.
 */
export const LENSED_ORB_LOOK: LensedOrbLook = {
    holeShare: 1,
    einsteinShare: 0.62 / 0.42,
    haloShare: 1 / 0.42,
    edgeFadeShare: 0.2,
    speckCell: 19,
    speckWidth: 0.8,
    speckMaxLength: 3.2,
    secondaryEvery: 4,
    speckAlpha: 0.28,
    speckStretchAlpha: 0.27,
    breathSeconds: 1.6,
    haloAlpha: 0.35,
    haloBreathe: 0.15,
    // A slow, faint purple ring (the halo's colour): subtle against the specks.
    pulseSeconds: 0.32,
    pulseAlpha: 0.8,
    pulseTone: 'primary',
    hitRippleSeconds: 0.5,
    speckFadeSeconds: 0.45,
};

export interface LensedOrbSpeck {
    /** Offset from the orb's centre (px). */
    x: number;
    y: number;
    /** Half-length along the ring (px) and half-width (px). */
    halfLength: number;
    halfWidth: number;
    /** Direction of the streak (radians): tangent to the ring. */
    angle: number;
    alpha: number;
    tone: LensedOrbTone;
}

export interface LensedOrbFrame {
    holeRadius: number;
    einsteinRadius: number;
    haloRadius: number;
    haloAlpha: number;
    /** 0..1 breath, for the rim. */
    breath: number;
    rimAlpha: number;
    specks: LensedOrbSpeck[];
    /** The tug pulse ring falling into the core, or null between pulses. */
    pulse: { radius: number; alpha: number; tone: LensedOrbTone } | null;
}

export interface LensedOrbInput {
    /** The orb's centre in world px (picks which world specks it bends). */
    worldX: number;
    worldY: number;
    /** Current hit radius and pull radius (hit radius + pull reach), px. */
    radius: number;
    pullRadius: number;
    /** Seconds, for the breathing. */
    time: number;
    /** Seconds since the latest pulse that tugged someone (null = none, or no pulse showing). */
    pulseAge: number | null;
    /** 0..1 multiplier on speck opacity (1 = full); the linger after the orb vanishes fades it to 0. */
    speckFade?: number;
}

const TAU = Math.PI * 2;
const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/** Small deterministic hash so every cell's speck sits in the same place every frame. */
function hash01(n: number): number {
    let t = (n * 0x9e3779b1) >>> 0;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function cellSeed(cx: number, cy: number): number {
    return (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) >>> 0;
}

/** The look at one moment, round the orb's centre. */
export function lensedOrbFrame(look: LensedOrbLook, input: LensedOrbInput): LensedOrbFrame {
    const r = Math.max(0.5, input.radius);
    const pull = Math.max(r, input.pullRadius);
    const holeRadius = r * look.holeShare;
    const einstein = r * look.einsteinShare;
    const breath = 0.5 - 0.5 * Math.cos((input.time / look.breathSeconds) * TAU);
    const bMax = pull - (einstein * einstein) / pull;
    const edgeFade = pull * look.edgeFadeShare;
    const speckFade = clamp01(input.speckFade ?? 1);
    const specks: LensedOrbSpeck[] = [];
    const cell = look.speckCell;
    const x0 = Math.floor((input.worldX - bMax) / cell);
    const x1 = Math.floor((input.worldX + bMax) / cell);
    const y0 = Math.floor((input.worldY - bMax) / cell);
    const y1 = Math.floor((input.worldY + bMax) / cell);
    for (let cy = y0; cy <= y1 && speckFade > 0; cy++) {
        for (let cx = x0; cx <= x1; cx++) {
            const seed = cellSeed(cx, cy);
            const bx = (cx + hash01(seed + 1)) * cell - input.worldX;
            const by = (cy + hash01(seed + 2)) * cell - input.worldY;
            const b = Math.hypot(bx, by);
            if (b > bMax || b < 0.3) continue;
            const th = (b + Math.sqrt(b * b + 4 * einstein * einstein)) / 2;
            const fade = clamp01((pull - th) / edgeFade);
            if (fade <= 0) continue;
            const stretch = Math.min(4, th / b);
            const ang = Math.atan2(by, bx);
            specks.push({
                x: Math.cos(ang) * th,
                y: Math.sin(ang) * th,
                halfLength: Math.min(look.speckMaxLength, 0.9 * stretch),
                halfWidth: look.speckWidth,
                angle: ang + Math.PI / 2,
                alpha: speckFade * fade * (look.speckAlpha + look.speckStretchAlpha * clamp01((stretch - 1) / 2)),
                tone: Math.floor(hash01(seed + 3) * look.secondaryEvery) === 0 ? 'secondary' : 'light',
            });
        }
    }
    let pulse: LensedOrbFrame['pulse'] = null;
    if (input.pulseAge !== null && input.pulseAge >= 0 && input.pulseAge <= look.pulseSeconds) {
        const k = input.pulseAge / look.pulseSeconds;
        const ease = 1 - (1 - k) * (1 - k);
        pulse = { radius: pull + (holeRadius - pull) * ease, alpha: (1 - k) * look.pulseAlpha, tone: look.pulseTone };
    }
    return {
        holeRadius,
        einsteinRadius: einstein,
        haloRadius: r * look.haloShare,
        haloAlpha: look.haloAlpha + look.haloBreathe * breath,
        breath,
        rimAlpha: 0.6 + 0.4 * breath,
        specks,
        pulse,
    };
}
