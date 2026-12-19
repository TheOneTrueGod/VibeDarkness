/**
 * Bramble Patch — player command card. Owns the ITS timeline: dash pick → windup → confirm (preview the
 * slam's tiles at the spirit) → the pet's slam. Commands the pet into strike 0706 at cast start so the
 * pet's dash, windup (and movement root) run in parallel with this telegraph.
 *
 * Like Spirit Storm's reposition, the card opens with a "Patch point" pick anchored on the spirit
 * (`anchorUnit: 'casterPet'`, up to `BRAMBLE_PATCH_DASH_DISTANCE`). It is the cast's first pixel pick, so it is
 * collected up front; the spirit dashes there (terrain-aware, `bramblePatchDashEnd`) and slams where it lands.
 * The targeting preview draws the slam's tiles at that landing point.
 *
 * Pause planes: the confirm opens `CONFIRM_LEAD` before the slam (after the dash and the windup), so the
 * player confirms (or undoes) before the brambles land, not after. The "pause for final move" point is the
 * start of the cooldown (just after the slam).
 * Mimic Brambles research grants this card and the pet strike ability.
 */

import { AbilityPhase, type AbilityTimingInterval } from '../../../abilities/abilityTimings';
import { AbilityGroupId, formatGroupId } from '../../AbilityGroupId';
import { resolveAbilitySourceUnits, commandPetAbility } from '../../../abilities/petCommands';
import { CAST_PRIORITY } from '../../../game/units/castPriority';
import type { Unit } from '../../../game/units/Unit';
import { type CardDef } from '../../types';
import {
    BRAMBLE_PATCH_DASH_DISTANCE,
    BRAMBLE_PATCH_DASH_LABEL,
    BRAMBLE_PATCH_DASH_SECONDS,
    BRAMBLE_PATCH_DURATION_ROUNDS,
    BRAMBLE_PATCH_HALF_WIDTH,
    BRAMBLE_PATCH_STRIKE_AT,
    BRAMBLE_PATCH_STRIKE_ID,
    bramblePatchHalfWidth,
    bramblePatchRadius,
    bramblePatchShape,
    BRAMBLE_PATCH_DAMAGE,
    BRAMBLE_PATCH_KNOCKBACK_TIER,
    BRAMBLE_PATCH_WINDUP,
    bramblePatchDashEnd,
    drawBramblePatchTelegraph,
} from '../0706_BramblePatch/0706Ability';
import { resolveCasterPetAnchor } from '../../../abilities/targeting';
import { nullHitbox } from '../../../hitboxes';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { defineAbility } from '../../../abilities/defineAbility';
import type { AbilityRecoveryRule, IAbilityPreviewGraphics } from '../../../abilities/Ability';
import type { AbilityEngineContext } from '../../../abilities/AbilityEngineContext';
import type { ActiveAbility, ResolvedTarget } from '../../../game/types';
import { getCastElapsedAt } from '../../../game/time/actorClock';
import { kinshipCost, BRAMBLE_PATCH_KINSHIP_COST } from '../commandKinshipCosts';

const CARD_ID = `${formatGroupId(AbilityGroupId.Command)}07`;
const MAX_USES = 1;
const RECOVERIES: AbilityRecoveryRule[] = [
    { chargeType: 'roundCharge', chargesPerRecovery: 1, usesRecovered: 1 },
];

/** Re-export for callers that historically imported windup from the command card. */
export const BRAMBLE_PATCH_COMMAND_WINDUP = BRAMBLE_PATCH_WINDUP;
/** How long before the slam the confirm pause opens (s). */
export const BRAMBLE_PATCH_CONFIRM_LEAD = 0.15;
/** Owner-cast time at which the confirm pause opens (the slam lands at `BRAMBLE_PATCH_STRIKE_AT`, after the dash). */
export const BRAMBLE_PATCH_CONFIRM_AT = BRAMBLE_PATCH_STRIKE_AT - BRAMBLE_PATCH_CONFIRM_LEAD;
const CONFIRM_END = BRAMBLE_PATCH_CONFIRM_AT + 1 / 60;
/** The player's cast stays active until just after the pet's slam lands. */
const CAST_ACTIVE_END = BRAMBLE_PATCH_STRIKE_AT + 0.1;
const COOLDOWN_END = CAST_ACTIVE_END + 0.4;

const BRAMBLE_PET_SOURCE = { type: 'pet' as const, selector: 'nearest' as const, requireFree: true as const };

/** The card's timeline; the confirm step shows a slam of `halfWidth` (3x3 base, 5x5 with Overgrowth). */
function buildBramblePatchCommandTimings(halfWidth: number): AbilityTimingInterval[] {
    return [
        {
            // The spirit's dash (0706 runs it; this window holds the pick the command passes on).
            id: 'dash',
            start: 0,
            end: BRAMBLE_PATCH_DASH_SECONDS,
            abilityPhase: AbilityPhase.Active,
            targetDef: {
                kind: 'select',
                label: BRAMBLE_PATCH_DASH_LABEL,
                hitbox: nullHitbox,
                filter: 'any',
                allowMiss: true,
                anchorUnit: 'casterPet',
                maxRangeFromAnchor: BRAMBLE_PATCH_DASH_DISTANCE,
            },
        },
        {
            id: 'windup',
            start: BRAMBLE_PATCH_DASH_SECONDS,
            end: BRAMBLE_PATCH_CONFIRM_AT,
            abilityPhase: AbilityPhase.Windup,
        },
        {
            id: 'confirm',
            start: BRAMBLE_PATCH_CONFIRM_AT,
            end: CONFIRM_END,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            targetDef: {
                kind: 'confirmRadius',
                label: 'Confirm radius',
                radius: bramblePatchRadius(halfWidth),
                tileShape: bramblePatchShape(halfWidth),
                allowMiss: true,
            },
        },
        {
            id: 'resolve',
            start: CONFIRM_END,
            end: CAST_ACTIVE_END,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            // Pet was already commanded at cast start; this window only finishes the player timeline.
        },
        { id: 'cooldown', start: CAST_ACTIVE_END, end: COOLDOWN_END, abilityPhase: AbilityPhase.Cooldown },
    ];
}

/** Built once per size, so casts of the same size share one timeline. */
const timingsByHalfWidth = new Map<number, AbilityTimingInterval[]>();
function bramblePatchCommandTimings(halfWidth: number): AbilityTimingInterval[] {
    let timings = timingsByHalfWidth.get(halfWidth);
    if (!timings) {
        timings = buildBramblePatchCommandTimings(halfWidth);
        timingsByHalfWidth.set(halfWidth, timings);
    }
    return timings;
}

/** Thorny brambles sprouting from the ground, in the Command Core palette (teal disc, lime line art, white buds). */
const BRAMBLE_IMAGE = `<svg width="64" height="64" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="28" fill="#0f766e"/>
  <path d="M12 46 Q32 40 52 46" stroke="#042f2e" stroke-width="5" fill="none" stroke-linecap="round"/>
  <path d="M20 45 C17 36 24 32 20 22 M32 43 C36 34 28 28 32 15 M44 45 C47 36 40 32 44 22" stroke="#d9f99d" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  <path d="M19 37 l-5 -2 l4 -2 Z M22 29 l5 -2 l-3 -3 Z M34 36 l5 -1 l-3 -3 Z M29 28 l-5 -1 l3 -3 Z M33 21 l5 -2 l-3 -3 Z M45 37 l5 -2 l-4 -2 Z M42 29 l-5 -2 l3 -3 Z" fill="#d9f99d"/>
  <circle cx="32" cy="15" r="2.5" fill="#ffffff"/>
  <circle cx="20" cy="22" r="2" fill="#ffffff"/>
  <circle cx="44" cy="22" r="2" fill="#ffffff"/>
</svg>`;

export const BramblePatchCommandAbility_0707 = defineAbility({
    id: CARD_ID,
    name: 'Bramble Patch',
    flavorText: 'It stamps once, and the ground grows teeth.',
    image: BRAMBLE_IMAGE,
    resourceCost: kinshipCost(BRAMBLE_PATCH_KINSHIP_COST),
    rechargeTurns: 0,
    maxUses: MAX_USES,
    recoveries: RECOVERIES,
    prefireTime: BRAMBLE_PATCH_STRIKE_AT,
    windupMovement: 'swift',
    targets: [],
    abilityTimings: bramblePatchCommandTimings(BRAMBLE_PATCH_HALF_WIDTH),
    // The owner carries the spirit's 0706 research modifier too, so the confirm matches the slam.
    getAbilityTimings(caster) {
        return bramblePatchCommandTimings(bramblePatchHalfWidth(caster));
    },
    abilitySource: BRAMBLE_PET_SOURCE,

    // How far the spirit can be sent (as Spirit Storm); the slam's tiles are the confirm step's shape.
    getRange(_caster: Unit): { minRange: number; maxRange: number } {
        return { minRange: 0, maxRange: BRAMBLE_PATCH_DASH_DISTANCE };
    },

    getTooltipText(): string[] {
        return [
            `Your spirit dashes up to {${BRAMBLE_PATCH_DASH_DISTANCE / CELL_SIZE}} tiles, then deals {${BRAMBLE_PATCH_DAMAGE}} damage, leaves {Brambles} for {${BRAMBLE_PATCH_DURATION_ROUNDS}} rounds, and {Knockback ${BRAMBLE_PATCH_KNOCKBACK_TIER}}`,
        ];
    },

    beginActiveCast(
        engine: unknown,
        caster: Unit,
        targets: ResolvedTarget[],
        active: ActiveAbility,
    ): void {
        const eng = engine as AbilityEngineContext;
        const pets = resolveAbilitySourceUnits(BramblePatchCommandAbility_0707, caster, eng.units, undefined, eng);
        const pet = pets[0];
        const pick = targets[0];
        const aim = pick?.type === 'pixel' && pick.position ? pick.position : null;
        // The slam lands where the spirit's dash stops (same terrain-aware math as its DashBehaviour).
        const landing = pet ? bramblePatchDashEnd(pet, aim, eng) : caster;
        active.castPayload = {
            previewX: landing.x,
            previewY: landing.y,
            petUnitId: pet?.id,
        };
        // Start the pet's dash and windup immediately so its movement root matches this telegraph.
        if (pets.length > 0) {
            commandPetAbility(pets, BRAMBLE_PATCH_STRIKE_ID, aim ? [{ type: 'pixel', position: { ...aim } }] : [], eng, {
                preGrantCharge: { chargeType: 'commandCharge', amount: 1 },
                priority: CAST_PRIORITY.Major,
                owner: caster,
            });
        }
    },

    renderActivePreview(
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        activeAbility: ActiveAbility,
        gameTime: number,
    ): void {
        const payload = activeAbility.castPayload as {
            previewX?: number;
            previewY?: number;
        } | undefined;
        const ox = payload?.previewX ?? caster.x;
        const oy = payload?.previewY ?? caster.y;
        const elapsed = getCastElapsedAt(activeAbility, gameTime);
        const fadeSpan = BRAMBLE_PATCH_CONFIRM_AT - BRAMBLE_PATCH_DASH_SECONDS;
        drawBramblePatchTelegraph(
            gr,
            { x: ox, y: oy },
            elapsed >= BRAMBLE_PATCH_CONFIRM_AT ? null : Math.max(0, elapsed - BRAMBLE_PATCH_DASH_SECONDS) / fadeSpan,
            bramblePatchHalfWidth(caster),
        );
    },

    // While picking the Patch point: the slam's tiles where the spirit's dash would land (the anchored select
    // already draws the clamped line from the spirit). Later steps draw their own previews.
    renderTargetingPreviewSelectedTargets(
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        currentTargets: ResolvedTarget[],
        mouseWorld: { x: number; y: number },
        _units: Unit[],
        engine?: unknown,
    ): void {
        if (currentTargets.length > 0 || !engine) return;
        const pet = resolveCasterPetAnchor(caster, engine, { requireFree: true });
        if (!pet) return;
        drawBramblePatchTelegraph(gr, bramblePatchDashEnd(pet, mouseWorld, engine), null, bramblePatchHalfWidth(caster));
    },
});

export const BramblePatchCommandCard_0707: CardDef = {
    abilityId: CARD_ID,
};
