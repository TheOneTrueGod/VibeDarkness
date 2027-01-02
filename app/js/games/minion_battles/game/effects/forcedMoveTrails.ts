/**
 * Forced-move trails - render-only specks left behind a unit while something else is moving it: a hover
 * flight (Force Push) or a knockback (Collapse's pull, Force Push's wall bounce). The trail belongs to the
 * ability that moved the unit, looked up by `source.abilityId`, so abilities opt in with
 * `registerForcedMoveTrail` and every other knockback stays bare.
 *
 * Driven from `GameEngine.doRenderTick` on wall time. Specks are laid along each frame's segment (by
 * distance, not time), so a fast carry leaves an even line. State is derived every frame from the unit's
 * serialized `hoverFlight` / `knockback`, so a reconnect mid-flight still trails. Nothing is serialized and
 * engine RNG is never touched.
 */
import type { Effect } from './Effect';
import { createSpeck, type SpeckStyle } from './specks';
import type { Unit } from '../units/Unit';
import { isUnitInPlay } from '../units/pendingDeath';

export interface ForcedMoveTrailSpec {
    /** Specks per px travelled. */
    perPx: number;
    /** Sideways scatter either side of the path, as a fraction of the unit's radius. */
    spreadFrac: number;
    style: SpeckStyle;
}

const TRAILS = new Map<string, ForcedMoveTrailSpec>();

/** Give every unit moved by `abilityId` (hover flight or knockback) this trail. Called at module load. */
export function registerForcedMoveTrail(abilityId: string, spec: ForcedMoveTrailSpec): void {
    TRAILS.set(abilityId, spec);
}

export function getForcedMoveTrail(abilityId: string): ForcedMoveTrailSpec | undefined {
    return TRAILS.get(abilityId);
}

/** The ability moving this unit right now, or null when nothing is carrying it. */
export function forcedMoveSourceAbilityId(unit: Pick<Unit, 'hoverFlight' | 'knockback'>): string | null {
    if (unit.hoverFlight?.phase === 'flight') return unit.hoverFlight.source.abilityId;
    return unit.knockback?.knockbackSource.abilityId ?? null;
}

/** Never lay more than this many specks for one unit in one frame (long frames, tab refocus). */
const MAX_SPECKS_PER_FRAME = 12;

interface TrailState {
    lastX: number;
    lastY: number;
    accum: number;
    rng: number;
    seen: number;
}

function hashSeed(s: string): number {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

function nextRandom(state: TrailState): number {
    state.rng = (state.rng + 0x6d2b79f5) >>> 0;
    let t = state.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Per-engine render-side system. Owned by `GameEngine`; never serialized. */
export class ForcedMoveTrailSystem {
    private readonly states = new Map<string, TrailState>();
    private frame = 0;

    update(units: readonly Unit[], emit: (fx: Effect) => void): void {
        this.frame++;
        for (const unit of units) {
            if (!isUnitInPlay(unit)) continue;
            const abilityId = forcedMoveSourceAbilityId(unit);
            const spec = abilityId ? TRAILS.get(abilityId) : undefined;
            if (!spec) continue;
            let state = this.states.get(unit.id);
            if (!state) {
                // First frame of the carry: start from here, so nothing is laid across the jump from before.
                state = { lastX: unit.x, lastY: unit.y, accum: 0, rng: hashSeed(unit.id), seen: this.frame };
                this.states.set(unit.id, state);
                continue;
            }
            state.seen = this.frame;
            this.layAlong(unit, spec, state, emit);
        }
        for (const [id, s] of this.states) {
            if (s.seen !== this.frame) this.states.delete(id);
        }
    }

    private layAlong(unit: Unit, spec: ForcedMoveTrailSpec, state: TrailState, emit: (fx: Effect) => void): void {
        const dx = unit.x - state.lastX;
        const dy = unit.y - state.lastY;
        const dist = Math.hypot(dx, dy);
        const fromX = state.lastX;
        const fromY = state.lastY;
        state.lastX = unit.x;
        state.lastY = unit.y;
        if (dist < 1e-3) return;
        const perpX = -dy / dist;
        const perpY = dx / dist;
        const rand = () => nextRandom(state);
        state.accum += dist * spec.perPx;
        let n = 0;
        while (state.accum >= 1 && n < MAX_SPECKS_PER_FRAME) {
            state.accum -= 1;
            n++;
            const t = rand();
            const side = (rand() * 2 - 1) * unit.radius * spec.spreadFrac;
            emit(createSpeck(fromX + dx * t + perpX * side, fromY + dy * t + perpY * side, spec.style, rand));
        }
        if (state.accum >= 1) state.accum = state.accum % 1;
    }
}
