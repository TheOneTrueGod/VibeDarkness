/**
 * In-game preview of Singularity's Lensed orb (plan 0015), on the battle renderers, as one loop of the cast:
 *
 * 1. **Windup** (0.8 s): the ability's own `renderActivePreview` - the orb forms on the hero's centre and grows
 *    to full size there (the aim is picked at the end of the windup).
 * 2. **Aim** (held 1.4 s here): the ability's `renderTargetingPreviewSelectedTargets` while a fake cursor
 *    swings from down to the right, so the held orb shifts out toward it.
 *
 * The "aim picked with the order" stage (interactive target select off) skips the aim: the aim is known from
 * the start, so the orb grows out toward it during the windup and launches straight away.
 * 3. **Flight**: the real projectile painter (`singularityDef`) drifting right at 55 px/s while its hitbox
 *    shrinks 40 -> 20 px. Its tug pulses replay on their real interval for the first second (four tugs).
 *    At the end of its range the real `onExpire` leaves the specks behind to fade.
 *
 * Colours are the painter's own (Starfall), not the studio palette.
 */
import { Container, Graphics } from 'pixi.js';
import type { Projectile } from '../../../../games/minion_battles/game/projectiles/Projectile';
import { singularityDef } from '../../../../games/minion_battles/game/projectiles/projectile_defs/singularityDef';
import { SINGULARITY_AIM_LABEL, SingularityAbility_0907 } from '../../../../games/minion_battles/card_defs/09_gravity_core/0907_Singularity/0907Ability';
import {
    SINGULARITY_END_RADIUS,
    SINGULARITY_LIFETIME,
    SINGULARITY_PREFIRE_TIME,
    SINGULARITY_PULL_INTERVAL,
    SINGULARITY_PULL_NUDGES,
    SINGULARITY_PULL_REACH,
    SINGULARITY_RANGE,
    SINGULARITY_START_RADIUS,
} from '../../../../games/minion_battles/card_defs/09_gravity_core/gravityConstants';
import type { Effect } from '../../../../games/minion_battles/game/effects/Effect';
import type { ActiveAbility } from '../../../../games/minion_battles/game/types';
import { LabelledPreviewGraphics } from '../../../../games/minion_battles/game/GameRenderer/renderers/labelledPreviewGraphics';
import { makeStageUnit } from '../effectStage/EffectStage';
import type { FxStagePiece } from './types';

/** Seconds the aim pause is held so the turn toward the cursor reads. */
const AIM_HOLD_SECONDS = 1.4;
const GAP_SECONDS = 0.6;
/** The cursor swings from straight down to straight right, and the orb launches right. */
const CURSOR_DISTANCE = 120;

/** Just the fields the painter reads, shaped like a Projectile. */
function fakeProjectile(): Projectile {
    return {
        x: 0,
        y: 0,
        radius: SINGULARITY_START_RADIUS,
        distanceTraveled: 0,
        maxDistance: SINGULARITY_RANGE,
        localTime: 0,
        hitUnitIds: new Set<string>(),
        gravityWell: { reachBeyondRadius: SINGULARITY_PULL_REACH, lastNudgeAt: null, lastPulseAt: null },
    } as unknown as Projectile;
}

interface ViewParts {
    preview: LabelledPreviewGraphics;
    orb: Container;
}

/** One loop of the cast. `pickAtWindupEnd`: the aim is picked when the windup ends (ITS on), else it came with the order. */
function singularityStage(id: string, label: string, caption: string, pickAtWindupEnd: boolean): FxStagePiece {
    const AIM_SECONDS = pickAtWindupEnd ? AIM_HOLD_SECONDS : 0;
    const FLIGHT_START = SINGULARITY_PREFIRE_TIME + AIM_SECONDS;
    const LOOP = FLIGHT_START + SINGULARITY_LIFETIME + GAP_SECONDS;
    return {
        id,
        label,
        caption,
        makeScene() {
            const hero = makeStageUnit('hero', 'player', 'p1', 'player');
            hero.lastMoveHeading = { x: 0, y: 1 };
            const effects: Effect[] = [];
            const proj = fakeProjectile();
            const views = new Map<number, ViewParts>();
            const cast = {
                startTime: 0,
                abilityId: SingularityAbility_0907.id,
                targets: pickAtWindupEnd ? [] : [{ type: 'pixel', position: { x: CURSOR_DISTANCE, y: 0 } }],
                ...(pickAtWindupEnd ? { missingSelectLabels: [SINGULARITY_AIM_LABEL] } : {}),
            } as unknown as ActiveAbility;
            let t = 0;
            let expired = false;
            return {
                hero,
                effects,
                tick(dt, paused) {
                    if (!paused) {
                        const next = (t + dt) % LOOP;
                        if (next < t) expired = false;
                        t = next;
                    }
                    const s = Math.max(0, Math.min(t - FLIGHT_START, SINGULARITY_LIFETIME));
                    const k = s / SINGULARITY_LIFETIME;
                    proj.distanceTraveled = SINGULARITY_RANGE * k;
                    // Launched from the hero's edge, to the right.
                    proj.x = hero.radius + proj.distanceTraveled;
                    proj.y = 0;
                    proj.radius = SINGULARITY_START_RADIUS + (SINGULARITY_END_RADIUS - SINGULARITY_START_RADIUS) * k;
                    (proj as { localTime: number }).localTime = s;
                    const tugs = SINGULARITY_PULL_NUDGES.length;
                    const lastTug = Math.min(Math.floor(s / SINGULARITY_PULL_INTERVAL), tugs - 1) * SINGULARITY_PULL_INTERVAL;
                    if (proj.gravityWell) proj.gravityWell.lastNudgeAt = lastTug;
                    if (!expired && t >= FLIGHT_START + SINGULARITY_LIFETIME) {
                        expired = true;
                        singularityDef.onExpire?.(proj, { addEffect: (e) => effects.push(e) });
                    }
                },
                paintOverlay(layer, view) {
                    let parts = views.get(view);
                    if (!parts || parts.orb.destroyed) {
                        layer.removeChildren();
                        const previewGraphics = new Graphics();
                        const preview = new LabelledPreviewGraphics(previewGraphics);
                        const orb = singularityDef.createVisual({ ...proj, radius: SINGULARITY_START_RADIUS } as Projectile);
                        layer.addChild(previewGraphics, orb);
                        parts = { preview, orb };
                        views.set(view, parts);
                    }
                    const { preview, orb } = parts;
                    preview.clear();
                    if (t < SINGULARITY_PREFIRE_TIME) {
                        SingularityAbility_0907.renderActivePreview?.(preview, hero, cast, t);
                    } else if (t < FLIGHT_START) {
                        const swing = Math.min(1, (t - SINGULARITY_PREFIRE_TIME) / (AIM_SECONDS * 0.7));
                        const a = (Math.PI / 2) * (1 - swing * swing * (3 - 2 * swing));
                        const mouse = { x: Math.cos(a) * CURSOR_DISTANCE, y: Math.sin(a) * CURSOR_DISTANCE };
                        SingularityAbility_0907.renderTargetingPreviewSelectedTargets?.(preview, hero, [], mouse, [hero]);
                    }
                    const flying = t >= FLIGHT_START && t < FLIGHT_START + SINGULARITY_LIFETIME;
                    orb.visible = flying;
                    if (!flying) return;
                    orb.x = proj.x;
                    orb.y = proj.y;
                    singularityDef.updateVisual(orb, proj, t);
                    orb.scale.set(proj.radius / SINGULARITY_START_RADIUS);
                },
            };
        },
    };
}

export const SINGULARITY_STAGES: FxStagePiece[] = [
    singularityStage(
        'singularity-orb-ingame',
        'Singularity · in game',
        'windup on the hero, aim toward the cursor, then the real projectile at 55 px/s',
        true,
    ),
    singularityStage(
        'singularity-orb-preaimed',
        'Singularity · aim picked with the order',
        'interactive target select off: the orb grows out toward the known aim, then launches',
        false,
    ),
];
