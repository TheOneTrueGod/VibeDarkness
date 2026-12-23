/**
 * Crystal Glide - one dark crystal's own Rearrange (1401): a warning on the landing spot, then a
 * quick leap through the air (`crystalLeap.ts`) and a slam where it lands. Where Rearrange moves every crystal on the map, this lets one move alone. Never
 * chosen by AI: whatever commands the crystal casts it (`grantAbilityUses`, then `executeUnitAbility` with a pixel
 * target) and may then set the landing strike with `setCrystalGlideStrike`. A strike of 0 damage is a harmless move:
 * no red warning, and nobody is hurt.
 */

import type { AbilityStatic, IAbilityPreviewGraphics } from '../../../abilities/Ability';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { defineAbility } from '../../../abilities/defineAbility';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import type { CastBehaviourTickContext } from '../../../abilities/castBehaviourTypes';
import { resolveTargetToPoint, type TargetDef } from '../../../abilities/targeting';
import type { AbilityEngineContext } from '../../../abilities/AbilityEngineContext';
import { drawEnemyCircleHitboxTelegraph } from '../../../abilities/previewHelpers';
import { fitSlotsToTerrain } from '../../../game/formations/formationPlacement';
import type { EngineContext } from '../../../game/EngineContext';
import type { ActiveAbility, ResolvedTarget } from '../../../game/types';
import type { Unit } from '../../../game/units/Unit';
import { getCastElapsedAt } from '../../../game/time/actorClock';
import type { CardDef } from '../../types';
import {
    COURT_ORCHID,
    COURT_TELEGRAPH_RED,
    CRYSTAL_GLIDE_ABILITY_ID,
    CRYSTAL_LANDING_DAMAGE,
    crystalLandingPulse,
    crystalLandingStrike,
    crystalLandingStrikeRadius,
} from '../courtMagicianConstants';
import { CRYSTAL_LEAP_ARRANGE, CRYSTAL_LEAP_SEC } from '../crystalLeap';
import IMAGE from './crystalGlide.svg?raw';

/** The landing spot is marked for this long before the crystal leaves. */
export const CRYSTAL_GLIDE_WARNING_SEC = 1.05;
/** Cast start to landing. */
export const CRYSTAL_GLIDE_LAND_SEC = CRYSTAL_GLIDE_WARNING_SEC + CRYSTAL_LEAP_SEC;
const COOLDOWN_END = CRYSTAL_GLIDE_LAND_SEC + 0.2;
export const CRYSTAL_GLIDE_RANGE = 520;

/** What the landing does. */
export interface CrystalGlideStrike {
    /** Reach of the shockwave in px, from the crystal's centre (its own radius included). */
    strikeRadiusPx: number;
    /** 0 = a harmless move. */
    damage: number;
}

export interface CrystalGlidePayload extends CrystalGlideStrike {
    /** Landing spot, fitted to the map at cast start. */
    toX: number;
    toY: number;
}

export function readCrystalGlidePayload(active: { castPayload?: unknown } | undefined): CrystalGlidePayload | null {
    const p = active?.castPayload as Partial<CrystalGlidePayload> | null | undefined;
    return p && typeof p.toX === 'number' && typeof p.toY === 'number' ? (p as CrystalGlidePayload) : null;
}

/**
 * Change what `crystal`'s running glide does when it lands. Call it right after casting; unset fields keep Rearrange's
 * values. Returns false when the crystal is not gliding (e.g. the cast was refused).
 */
export function setCrystalGlideStrike(crystal: Unit, strike: Partial<CrystalGlideStrike>): boolean {
    const active = crystal.activeAbilities.find((a) => a.abilityId === CRYSTAL_GLIDE_ABILITY_ID);
    const payload = readCrystalGlidePayload(active);
    if (!active || !payload) return false;
    active.castPayload = { ...payload, ...strike };
    return true;
}

function land(ctx: CastBehaviourTickContext, crystal: Unit): void {
    const engine = ctx.engine as unknown as EngineContext;
    const payload = readCrystalGlidePayload({ castPayload: ctx.castPayload });
    if (!payload || payload.damage <= 0) {
        engine.addEffect(crystalLandingPulse(crystal));
        return;
    }
    crystalLandingStrike(engine, crystal, crystal, {
        radius: payload.strikeRadiusPx,
        damage: payload.damage,
        abilityId: CRYSTAL_GLIDE_ABILITY_ID,
    });
}

const _base: AbilityStatic = defineAbility({
    id: CRYSTAL_GLIDE_ABILITY_ID,
    name: 'Crystal Glide',
    image: IMAGE,
    resourceCost: null,
    rechargeTurns: 1,
    maxUses: 1,
    prefireTime: CRYSTAL_GLIDE_LAND_SEC,
    windupMovement: 'stopped',
    abilityTimings: [
        { id: 'warning', start: 0, end: CRYSTAL_GLIDE_WARNING_SEC, abilityPhase: AbilityPhase.Windup },
        {
            id: 'leap',
            start: CRYSTAL_GLIDE_WARNING_SEC,
            end: CRYSTAL_GLIDE_LAND_SEC,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            castBehaviours: [
                {
                    timingStart: 'start',
                    timingEnd: 'end',
                    behaviour: CastBehaviours.Arrange({
                        // The crystal moves itself, so `leaveCastingUnits` must stay off: it is always casting here.
                        units: (ctx) => [ctx.caster],
                        ...CRYSTAL_LEAP_ARRANGE,
                        slots: (ctx) => {
                            const payload = readCrystalGlidePayload({ castPayload: ctx.castPayload });
                            return payload ? [{ x: payload.toX, y: payload.toY }] : [];
                        },
                        onArrive: land,
                    }),
                },
            ],
        },
        { id: 'cooldown', start: CRYSTAL_GLIDE_LAND_SEC, end: COOLDOWN_END, abilityPhase: AbilityPhase.Cooldown },
    ],
    targets: [{ type: 'pixel', label: 'Landing' }] as TargetDef[],
    // Cast only by whatever commands the crystal, never by ability picking.
    aiSettings: { minRange: 0, maxRange: 0, ninjutsu: { ignore: true }, canUse: () => false },
    getRange: () => ({ minRange: 0, maxRange: CRYSTAL_GLIDE_RANGE }),
    getDamage: () => CRYSTAL_LANDING_DAMAGE,
    getTooltipText(): string[] {
        return [`Leap to a new spot and slam into the ground there for {${CRYSTAL_LANDING_DAMAGE}} damage`];
    },
});

export const CrystalGlideAbility_1409: AbilityStatic = {
    ..._base,

    /** Fix the landing spot once, so every client glides the same way. */
    beginActiveCast(engine: unknown, caster: Unit, targets: ResolvedTarget[], active: ActiveAbility): void {
        const eng = engine as AbilityEngineContext;
        const aim = (targets[0] && resolveTargetToPoint(targets[0], eng)) ?? { x: caster.x, y: caster.y };
        const to = fitSlotsToTerrain([{ x: aim.x, y: aim.y }], eng.terrainManager)[0]!;
        const payload: CrystalGlidePayload = {
            toX: to.x,
            toY: to.y,
            strikeRadiusPx: crystalLandingStrikeRadius(caster.radius),
            damage: CRYSTAL_LANDING_DAMAGE,
        };
        active.castPayload = payload;
    },

    /** The landing area until the crystal touches down; a harmless move shows only where it is going. */
    renderActivePreview(gr: IAbilityPreviewGraphics, caster: Unit, active: ActiveAbility, gameTime: number): void {
        const elapsed = getCastElapsedAt(active, gameTime);
        if (elapsed < 0 || elapsed >= CRYSTAL_GLIDE_LAND_SEC) return;
        const payload = readCrystalGlidePayload(active);
        if (!payload) return;
        if (payload.damage > 0) {
            drawEnemyCircleHitboxTelegraph(gr, payload.toX, payload.toY, payload.strikeRadiusPx, elapsed, CRYSTAL_GLIDE_LAND_SEC, {
                color: COURT_TELEGRAPH_RED,
            });
        }
        gr.circle(payload.toX, payload.toY, caster.radius);
        gr.stroke({ color: COURT_ORCHID, width: 1.5, alpha: 0.45 });
    },
};

export const CrystalGlideCard_1409: CardDef = { abilityId: CRYSTAL_GLIDE_ABILITY_ID };
