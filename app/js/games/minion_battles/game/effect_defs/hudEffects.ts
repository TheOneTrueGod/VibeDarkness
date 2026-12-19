import { HudEffect } from '../effects/HudEffect';
import type { SequentialTargetingRewindReason } from '../BattleSession';

// ─── RoundStartBanner ──────────────────────────────────────────────────────────
// Centered banner: "Round N" + resource icons. Only shown from round 2+.
// Animation: pop-in (0–20%), hold (20–80%), float-up + fade (80–100%).
// At p=0.2 (hold start), auto-spawns ResourceFlightEffect from each icon.

export type RoundStartResourceGrant = {
    chargeType: string;
    amount: number;
    color: number;
    /** Only these ability bar slots receive flight particles for this grant. */
    targetAbilityIds: string[];
};

export class RoundStartBannerEffect extends HudEffect {
    declare effectData: { roundNumber: number; resources: RoundStartResourceGrant[]; flightSent?: boolean };

    constructor(roundNumber: number, resources: RoundStartResourceGrant[]) {
        super('RoundStartBanner', 2.0);
        this.effectData = { roundNumber, resources };
    }
}

// ─── ActionTitle ─────────────────────────────────────────────────────────────
// Big outlined action-scene title (`action_title` event): fly in from the left to just short of centre,
// drift right through centre, fly out to the right. Wall clock (render dt), so it plays through Time Stop.

export type ActionTitleData = { text: string; color: number; glowColor: number | null };

export class ActionTitleEffect extends HudEffect {
    declare effectData: ActionTitleData;

    constructor(text: string, durationSec: number, color = 0xfdf4ff, glowColor: number | null = null) {
        super('ActionTitle', Math.max(0.3, durationSec));
        this.effectData = { text, color, glowColor };
    }
}

// ─── ScreenFlash ──────────────────────────────────────────────────────────────
// Full-viewport color flash. Alpha rises then falls over duration.
// Generic utility: crits, knockouts, round transitions.

export class ScreenFlashEffect extends HudEffect {
    declare effectData: { color: number; maxAlpha: number };

    constructor(color = 0xffffff, maxAlpha = 0.45) {
        super('ScreenFlash', 0.5);
        this.effectData = { color, maxAlpha };
    }
}

// ─── TeamworkText ─────────────────────────────────────────────────────────────
// Gold "Teamwork" text. Migrated from TurnIndicator.tsx CSS animation.
// Bounce in over first 12%, then fade + drift up over remaining 88%.

/**
 * Whether the "Teamwork" banner plays when teamwork cancels a cooldown. Off for now: the
 * mechanic still runs, it just happens without the banner.
 */
export const SHOW_TEAMWORK_BANNER = false;

export class TeamworkTextEffect extends HudEffect {
    constructor() {
        super('TeamworkText', 1.1);
    }
}

// ─── RewindingText ────────────────────────────────────────────────────────────
// Banner on HudEffectCanvas (same layer as Round Start / Teamwork), centered over
// the TurnIndicator. Triggered on sequential-targeting rollback; the label depends
// on why the preview rolled back (see REWIND_BANNER_LABELS).

/** Seconds. Slightly outlives the ~0.25 s rewind overlay fade (ui/pages/battlePhase/rewindFade.ts) so the label stays readable; keep roughly in step with it. */
export const REWINDING_TEXT_DURATION_SEC = 0.55;

/** Banner text per {@link SequentialTargetingRewindReason}. */
export const REWIND_BANNER_LABELS: Record<Exclude<SequentialTargetingRewindReason, 'swap'>, string> = {
    rollback: 'Rewinding',
    turn_committed: 'Turn Committed',
};

export class RewindingTextEffect extends HudEffect {
    declare effectData: { label: string };

    /** Not used for `'swap'` rewinds (they show no banner). */
    constructor(reason: Exclude<SequentialTargetingRewindReason, 'swap'> = 'rollback') {
        super('RewindingText', REWINDING_TEXT_DURATION_SEC);
        this.effectData = { label: REWIND_BANNER_LABELS[reason] };
    }
}

// ─── ResourceFlight ───────────────────────────────────────────────────────────
// Stream of particles arcing from source to destination (screen coords).
// Particles clamp to canvas bounds if dest is outside canvas area.

export type ResourceFlightParticle = {
    cx1: number;
    cy1: number;
    cx2: number;
    cy2: number;
    phaseOffset: number; // 0..0.2 stagger so they stream rather than burst
};

export type ResourceFlightData = {
    sourceX: number;
    sourceY: number;
    destX: number;
    destY: number;
    color: number;
    softColor: number;
    particleCount: number;
    particles: ResourceFlightParticle[];
    /** When true, particles scale from 0→1 in the first 15% of flight to produce a pop-out effect. */
    scaleUp: boolean;
    /** Charge type string (e.g. 'staminaCharge') used to draw the icon inside each particle. */
    chargeType?: string;
};

export class ResourceFlightEffect extends HudEffect {
    declare effectData: ResourceFlightData;

    constructor(config: {
        sourceX: number;
        sourceY: number;
        destX: number;
        destY: number;
        color?: number;
        softColor?: number;
        particleCount?: number;
        scaleUp?: boolean;
        chargeType?: string;
    }) {
        super('ResourceFlight', 0.8);
        const count = config.particleCount ?? 6;
        const particles: ResourceFlightParticle[] = [];
        for (let i = 0; i < count; i++) {
            // eslint-disable-next-line no-restricted-syntax
            const jitter = () => (Math.random() - 0.5) * 60;
            const midX = (config.sourceX + config.destX) / 2;
            const midY = (config.sourceY + config.destY) / 2;
            particles.push({
                cx1: midX + jitter(),
                cy1: midY + jitter(),
                cx2: midX + jitter(),
                cy2: midY + jitter(),
                phaseOffset: (i / count) * 0.2,
            });
        }
        this.effectData = {
            sourceX: config.sourceX,
            sourceY: config.sourceY,
            destX: config.destX,
            destY: config.destY,
            color: config.color ?? 0x7c3aed,
            softColor: config.softColor ?? 0xede9fe,
            particleCount: count,
            particles,
            scaleUp: config.scaleUp ?? false,
            chargeType: config.chargeType,
        };
    }
}

// ─── ResilientText ────────────────────────────────────────────────────────────
// Amber "Resilient" label: spawns at the boss unit's screen position and arcs
// toward the CC-status area of the boss HUD, shrinking and fading as it travels.
// Triggered when a CC attempt is absorbed by an already-Exposed boss.

export type ResilientTextData = {
    sourceX: number;
    sourceY: number;
    destX: number;
    destY: number;
};

export class ResilientTextEffect extends HudEffect {
    declare effectData: ResilientTextData;

    constructor(sourceX: number, sourceY: number, destX: number, destY: number) {
        super('ResilientText', 0.9);
        this.effectData = { sourceX, sourceY, destX, destY };
    }
}

// ─── ResourceArrivalPulse ─────────────────────────────────────────────────────
// Expanding ring at the destination when a ResourceFlight completes.
// Spawned automatically by HudEffectLayer; can also be triggered directly.

export type ResourceArrivalPulseData = { x: number; y: number; color: number };

export class ResourceArrivalPulseEffect extends HudEffect {
    declare effectData: ResourceArrivalPulseData;

    constructor(x: number, y: number, color: number) {
        super('ResourceArrivalPulse', 0.4);
        this.effectData = { x, y, color };
    }
}

// ─── EnrageRings ─────────────────────────────────────────────────────────────
// 30 small red rings expanding from 2px to 20px radius, 2 spawning per 0.1s.
// Each ring center is at a random offset within the boss's screen-space radius.
// Triggered by unit_enraged; positions captured at trigger time.

export type EnrageRing = {
    offsetX: number;
    offsetY: number;
    spawnTime: number; // seconds from effect start when this ring begins expanding
};

export type EnrageRingsData = {
    bossScreenX: number;
    bossScreenY: number;
    rings: EnrageRing[];
};

export class EnrageRingsEffect extends HudEffect {
    declare effectData: EnrageRingsData;

    constructor(bossScreenX: number, bossScreenY: number, bossScreenRadius: number) {
        super('EnrageRings', 1.7);
        const rings: EnrageRing[] = [];
        for (let i = 0; i < 30; i++) {
            const batch = Math.floor(i / 2);
            // eslint-disable-next-line no-restricted-syntax
            const stagger = (Math.random() - 0.5) * 0.06;
            // eslint-disable-next-line no-restricted-syntax
            const angle = Math.random() * Math.PI * 2;
            // eslint-disable-next-line no-restricted-syntax
            const r = Math.sqrt(Math.random()) * bossScreenRadius;
            rings.push({
                offsetX: Math.cos(angle) * r,
                offsetY: Math.sin(angle) * r,
                spawnTime: Math.max(0, batch * 0.1 + stagger),
            });
        }
        this.effectData = { bossScreenX, bossScreenY, rings };
    }
}
