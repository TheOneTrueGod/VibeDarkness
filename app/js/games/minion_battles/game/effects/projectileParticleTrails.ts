/**
 * Projectile particle trails - render-only motes (see `motes.ts`) shed along a projectile's path while it
 * flies, for projectiles whose `particleTrail` is set (launch with `ProjectileLaunch().withParticleTrail(...)`).
 *
 * Motes are spread along the stretch flown since the last render frame, so fast projectiles leave an even
 * trail instead of clumps. Emission runs on wall time from `GameEngine.doRenderTick`, like
 * `projectileAfterimages.ts`, so a paused projectile keeps glowing.
 *
 * A projectile frozen in place (a pause plane, hitstop) has flown no stretch, so it sheds the same particles
 * along the stretch its velocity would cover this frame, behind it: breeze lines keep sliding back along its
 * heading, so a frozen projectile still shows which way it is going.
 *
 * Purely visual: nothing here is serialized (the def itself travels on the projectile) and engine RNG is
 * never touched. State is derived from the projectile list every frame, so it is reconnect-safe.
 */
import type { Effect } from './Effect';
import { projectileArcLiftPx, type ArcingProjectile } from '../projectiles/projectileArc';
import { BREEZE_LINE_PRESETS, createBreezeLine, type BreezeLineStyle } from './breezeLines';
import { createMote, hashMoteSeed, MOTE_PRESETS, moteRng, themedMoteSpec, type MoteSpec } from './motes';

/** Motes shed along the path. A def without `kind` is a mote trail, so saved projectiles still work. */
export interface MoteParticleTrailDef {
    kind?: 'motes';
    /** Motes per wall second. */
    ratePerSec: number;
    spec: MoteSpec;
    /** Shed from where a lobbed shot is drawn (up its arc) instead of from its ground line. */
    followArc?: boolean;
}

/** Breeze lines (see `breezeLines.ts`) laid along the heading of each stretch flown. */
export interface BreezeParticleTrailDef {
    kind: 'breeze';
    /** Lines per wall second. */
    ratePerSec: number;
    style: BreezeLineStyle;
}

/** Plain data, serialized with the projectile. */
export type ProjectileParticleTrailDef = MoteParticleTrailDef | BreezeParticleTrailDef;

/** Named presets. */
export const PROJECTILE_PARTICLE_TRAIL_PRESETS = {
    /** Command spirit motes behind a thrown thorn or pulse. */
    spiritMotes: (): MoteParticleTrailDef => ({ ratePerSec: 70, spec: MOTE_PRESETS.spiritTrail() }),
    /** Short-lived sparks behind a projectile, in a theme's colours (`'light'` for a thrown light). */
    themedMotes: (themeId: string): MoteParticleTrailDef => ({
        ratePerSec: 60,
        spec: themedMoteSpec(themeId, { sizePx: 1.7, durationSec: 0.45, risePx: 8, driftPx: 3 }),
    }),
    /** Six-armed ice crystals behind a thrown shard, in a theme's colours (`'water'` for Tidewater). */
    frost: (themeId: string): MoteParticleTrailDef => ({ ratePerSec: 50, spec: MOTE_PRESETS.frostTrail(themeId) }),
    /** Small gas clouds left behind a lobbed miasma glob. */
    gasPuffs: (): MoteParticleTrailDef => ({ ratePerSec: 18, spec: MOTE_PRESETS.gasPuff(), followArc: true }),
    /** Winddancer breeze lines streaking back along a thrown blade. */
    breeze: (): BreezeParticleTrailDef => ({ kind: 'breeze', ratePerSec: 38, style: BREEZE_LINE_PRESETS.winddancer() }),
} as const;

/** Never emit more than this many motes for one projectile per frame (long frames / tab refocus). */
const MAX_EMITS_PER_FRAME = 8;
/** Below this flown stretch (px) a projectile has no heading, so breeze lines are skipped. */
const MIN_BREEZE_STRETCH_PX = 0.05;

interface TrailProjectile extends ArcingProjectile {
    id: string;
    active: boolean;
    x: number;
    y: number;
    /** World px per second; gives a frozen projectile its heading. */
    velocityX?: number;
    velocityY?: number;
    particleTrail?: ProjectileParticleTrailDef;
}

interface TrailState {
    accum: number;
    lastX: number;
    lastY: number;
    lastLift: number;
    rand: () => number;
    seen: number;
}

/**
 * Where this frame's stretch starts: where the projectile was last frame, or, when it has not moved since
 * (frozen at a pause plane or in hitstop), one frame of its velocity behind it.
 */
function trailStretchStart(proj: TrailProjectile, state: TrailState, realDt: number): { fromX: number; fromY: number } {
    const moved = Math.hypot(proj.x - state.lastX, proj.y - state.lastY);
    if (moved >= MIN_BREEZE_STRETCH_PX) return { fromX: state.lastX, fromY: state.lastY };
    const vx = proj.velocityX ?? 0;
    const vy = proj.velocityY ?? 0;
    return { fromX: proj.x - vx * realDt, fromY: proj.y - vy * realDt };
}

/** Height the trail is raised by: the projectile's arc for `followArc` trails, else the ground line. */
function arcLift(proj: TrailProjectile): number {
    const def = proj.particleTrail;
    return def && def.kind !== 'breeze' && def.followArc ? projectileArcLiftPx(proj) : 0;
}

/** Per-engine render-side system for projectile particle trails. Owned by `GameEngine`; never serialized. */
export class ProjectileParticleTrailSystem {
    private readonly states = new Map<string, TrailState>();
    private frame = 0;

    update(projectiles: readonly TrailProjectile[], realDt: number, emit: (fx: Effect) => void): void {
        this.frame++;
        if (realDt <= 0) return;
        for (const proj of projectiles) {
            const def = proj.particleTrail;
            if (!proj.active || !def || def.ratePerSec <= 0) continue;
            let state = this.states.get(proj.id);
            if (!state) {
                state = { accum: 0, lastX: proj.x, lastY: proj.y, lastLift: arcLift(proj), rand: moteRng(hashMoteSeed(proj.id)), seen: this.frame };
                this.states.set(proj.id, state);
            }
            state.seen = this.frame;
            state.accum += def.ratePerSec * realDt;
            const count = Math.min(MAX_EMITS_PER_FRAME, Math.floor(state.accum));
            const { fromX, fromY } = trailStretchStart(proj, state, realDt);
            const stretch = Math.hypot(proj.x - fromX, proj.y - fromY);
            const heading = Math.atan2(proj.y - fromY, proj.x - fromX);
            const lift = arcLift(proj);
            for (let i = 0; i < count; i++) {
                // Spread along this frame's stretch (oldest first), with a little jitter off the line.
                const t = (i + state.rand()) / count;
                if (def.kind === 'breeze') {
                    // The stretch's own heading; a projectile with no motion at all sheds no lines.
                    if (stretch < MIN_BREEZE_STRETCH_PX) continue;
                    emit(createBreezeLine(
                        fromX + (proj.x - fromX) * t,
                        fromY + (proj.y - fromY) * t,
                        heading,
                        def.style,
                        state.rand,
                    ));
                    continue;
                }
                const x = fromX + (proj.x - fromX) * t + (state.rand() - 0.5) * 3;
                const y = fromY + (proj.y - fromY) * t + (state.rand() - 0.5) * 3
                    - (state.lastLift + (lift - state.lastLift) * t);
                emit(createMote(x, y, def.spec, state.rand));
            }
            state.accum -= Math.floor(state.accum);
            state.lastX = proj.x;
            state.lastY = proj.y;
            state.lastLift = lift;
        }
        for (const [id, s] of this.states) {
            if (s.seen !== this.frame) this.states.delete(id);
        }
    }
}
