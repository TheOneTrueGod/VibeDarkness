/**
 * Collapse (0905) — single-click cone gather.
 *
 * Windup shows a violet cone that tightens inward. The cone faces the clicked point (never swings toward a
 * locked unit). On release the units locked on at the click that are still inside the cone come first, then
 * the enemies nearest the cursor inside the cone fill the rest (up to COLLAPSE_MAX_TARGETS); all are pulled into an arc in front of the caster, take flat damage and
 * are briefly Staggered. Structures in the cone take the damage but are never pulled and never take a pulled enemy's
 * slot (see `selectConeMovedAndDamageOnly`). The cast ends COLLAPSE_FOLLOW_UP_OVERLAP before the pulled enemies land.
 *
 * Research: `damageFlat` adds damage, `maxTargetsFlat` pulls more enemies, and `rangeMult` lengthens the cone
 * (and the landing clamp with it).
 *
 * Reusable pieces: `selectConeMovedAndDamageOnly` / `computeArcLandingSlots` (abilities/gatherHelpers),
 * aimed knockback with `durationOverride`, `tryApplyStagger`, and the ConeCollapse / TetherRibbon effects.
 */

import { AbilityState, type AbilityStateEntry, type IAbilityPreviewGraphics } from '../../../abilities/Ability';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { defineAbility } from '../../../abilities/defineAbility';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { buildComboToTagCancelDef, castHitAtLeast, recordCastHits } from '../../../abilities/comboCancel/comboToTagCancel';
import { computeArcLandingSlots, selectConeMovedAndDamageOnly } from '../../../abilities/gatherHelpers';
import { drawConeSlice } from '../../../abilities/previewHelpers';
import { getDirectionFromTo } from '../../../abilities/targetHelpers';
import { resolveSelectStepAim, selectStepLockOnUnitIds } from '../../../abilities/targeting';
import { getAbilityModifier, resolveTooltipContext } from '../../../abilities/abilityModifierHelpers';
import { getMaxTargets } from '../../../abilities/abilityModifierScales';
import type { AbilityModifier } from '../../../../../researchTrees/types';
import { formatTooltipLegacyLines, formatTooltipNumber, type TooltipTokenBindings } from '../../../abilities/tooltipTokens';
import { getAbility } from '../../../abilities/AbilityRegistry';
import { applyUnitHitPause, resolveHitImpactSeconds } from '../../../buffs/hitPause';
import { knockbackCtxFromEngine, tryApplyAimedKnockbackByTier } from '../../../crowdControl/knockbackKeywords';
import { tryApplyStagger } from '../../../crowdControl/tryApplyStagger';
import { GRAVITY_VIOLET } from '../../../game/effect_defs/aoeEffects';
import {
    CONE_COLLAPSE_EFFECT_TYPE,
    drawConvergeStreams,
    FLING_TRAIL_EFFECT_TYPE,
    TETHER_RIBBON_EFFECT_TYPE,
} from '../../../game/effect_defs/collapseEffects';
import { TERRAIN_IMPACT_EFFECT_TYPE } from '../../../game/effect_defs/impactEffects';
import { Effect } from '../../../game/effects/Effect';
import type { EngineContext } from '../../../game/EngineContext';
import type { ActiveAbility } from '../../../game/types';
import type { Unit } from '../../../game/units/Unit';
import { byHitPriority } from '../../../game/units/hitPriority';
import { isImmuneToForcedMovement } from '../../../game/units/unitTag';
import type { KnockbackSource } from '../../../game/units/unitTypes';
import type { HitboxPreviewCaster } from '../../../hitboxes/Hitbox';
import { TruncatedConeHitboxSpec } from '../../../hitboxes/TruncatedConeHitbox';
import { AbilityGroupId, formatGroupId } from '../../AbilityGroupId';
import { type CardDef } from '../../types';
import {
    COLLAPSE_ARC_SPACING,
    COLLAPSE_ARC_SPREAD_DEG,
    COLLAPSE_COMBO_COOLDOWN,
    COLLAPSE_COMBO_COOLDOWN_MOVE_MULT,
    COLLAPSE_COMBO_MIN_HITS,
    COLLAPSE_CONE_LENGTH,
    COLLAPSE_CONE_INNER_GAP,
    COLLAPSE_CONE_WIDTH_DEG,
    COLLAPSE_COOLDOWN_DURATION,
    COLLAPSE_DAMAGE,
    COLLAPSE_FLING_DURATION,
    COLLAPSE_GRAVITY_COST,
    COLLAPSE_KNOCKBACK_TIER,
    COLLAPSE_LANDING_MIN_DISTANCE,
    COLLAPSE_LANDING_SLACK,
    COLLAPSE_MAX_TARGETS,
    COLLAPSE_MAX_USES,
    COLLAPSE_PREFIRE_TIME,
    COLLAPSE_RELEASE_DURATION,
    COLLAPSE_STAGGER_LINGER,
    COLLAPSE_TARGET_LABEL,
    COLLAPSE_SPELL_CIRCLE_INTENSITY,
} from '../gravityConstants';
import { GRAVITY_FORCED_MOVE_TRAIL, gravitySpellCircle } from '../gravitySpellCircle';
import { registerForcedMoveTrail } from '../../../game/effects/forcedMoveTrails';
import { getCastElapsedAt } from '../../../game/time/actorClock';

const CARD_ID = `${formatGroupId(AbilityGroupId.Gravity)}05`;
const HOWL_SHOCKWAVE_EFFECT_TYPE = 'HowlShockwave';
const ARRIVAL_SHOCKWAVE_COLORS = [GRAVITY_VIOLET, GRAVITY_VIOLET, GRAVITY_VIOLET];
const ARRIVAL_SHOCKWAVE_SCALE = 0.35;
const ARRIVAL_EFFECT_DURATION = 0.35;
const RELEASE_EFFECT_DURATION = 0.2;
const COLLAPSE_HALF_ARC_RAD = ((COLLAPSE_CONE_WIDTH_DEG / 2) * Math.PI) / 180;
const RELEASE_START = COLLAPSE_PREFIRE_TIME;
const RELEASE_END = RELEASE_START + COLLAPSE_RELEASE_DURATION;
/** Combo decision point: where the cast used to end (0.1s before the pulled enemies land). */
const COMBO_POINT = RELEASE_END + COLLAPSE_COOLDOWN_DURATION;
const CAST_END = COMBO_POINT + COLLAPSE_COMBO_COOLDOWN;

const TOOLTIP_LINES = [
    `{Pull ${COLLAPSE_KNOCKBACK_TIER}} up to {{MAX_TARGETS}} enemies in front of you for {{DAMAGE}} damage and {Stagger ${formatTooltipNumber(COLLAPSE_FLING_DURATION + COLLAPSE_STAGGER_LINGER, 1)}}. Structures in the cone take the damage but are not pulled`,
] as const;

type CollapseModifierHolder = { abilityModifiers?: { [abilityId: string]: Pick<AbilityModifier, 'rangeMult' | 'maxTargetsFlat'> } };

function collapseModifier(caster: CollapseModifierHolder | undefined): Pick<AbilityModifier, 'rangeMult' | 'maxTargetsFlat'> | undefined {
    return caster?.abilityModifiers?.[CARD_ID];
}

/** Cone reach after the caster's `rangeMult` research. */
function collapseConeLength(caster: CollapseModifierHolder | undefined): number {
    return COLLAPSE_CONE_LENGTH * (collapseModifier(caster)?.rangeMult ?? 1);
}

/** Inner edge of the cone: past the caster's body plus COLLAPSE_CONE_INNER_GAP. */
function collapseConeInnerRadius(caster: { radius?: number }): number {
    return (caster.radius ?? 0) + COLLAPSE_CONE_INNER_GAP;
}

/** Enemies one release pulls after the caster's `maxTargetsFlat` research. */
function collapseMaxTargets(caster: CollapseModifierHolder | undefined): number {
    return getMaxTargets(COLLAPSE_MAX_TARGETS, collapseModifier(caster));
}

function tooltipBindings(mod: AbilityModifier): TooltipTokenBindings {
    return {
        MAX_TARGETS: { kind: 'plain', value: getMaxTargets(COLLAPSE_MAX_TARGETS, mod) },
        DAMAGE: { kind: 'damage', base: COLLAPSE_DAMAGE + (mod.damageFlat ?? 0) },
    };
}

const COLLAPSE_IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <path d="M8 12 L56 28 L56 36 L8 52 Z" fill="#1e1033" stroke="#a855f7" stroke-width="2" opacity="0.85"/>
  <path d="M14 20 L44 30 M14 44 L44 34" stroke="#c084fc" stroke-width="2" stroke-linecap="round"/>
  <circle cx="50" cy="32" r="7" fill="#a855f7" stroke="#c084fc" stroke-width="2"/>
</svg>`;

/** Cone targeting preview in Gravity violet (same geometry the release uses). */
class CollapseConeHitbox extends TruncatedConeHitboxSpec {
    constructor() {
        super(
            COLLAPSE_CONE_LENGTH,
            COLLAPSE_HALF_ARC_RAD,
            (caster) => collapseConeInnerRadius(caster),
            COLLAPSE_MAX_TARGETS,
            undefined,
            undefined,
            (caster) => collapseConeLength(caster),
        );
    }

    override renderTargetingPreview(
        gr: IAbilityPreviewGraphics,
        caster: HitboxPreviewCaster,
        mouseWorld: { x: number; y: number },
        units: Unit[],
    ): Unit[] {
        const inCone = super.renderTargetingPreview(gr, caster, mouseWorld, units, {
            fillColor: GRAVITY_VIOLET,
            fillAlpha: 0.14,
            strokeColor: GRAVITY_VIOLET,
            strokeAlpha: 0.5,
        });
        // Highlight only the units the release would pull: nearest the cursor, same tie-break as the selection.
        const byCursor = [...inCone]
            .sort(
                byHitPriority((a, b) =>
                    (a.x - mouseWorld.x) ** 2 + (a.y - mouseWorld.y) ** 2 -
                        ((b.x - mouseWorld.x) ** 2 + (b.y - mouseWorld.y) ** 2) ||
                    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
            )
        const max = collapseMaxTargets(caster);
        return [
            ...byCursor.filter((u) => !isImmuneToForcedMovement(u)).slice(0, max),
            ...byCursor.filter((u) => isImmuneToForcedMovement(u)).slice(0, max),
        ];
    }
}

const COLLAPSE_HITBOX = new CollapseConeHitbox();

// Each pulled enemy leaves Gravity specks along its path into the arc.
registerForcedMoveTrail(CARD_ID, GRAVITY_FORCED_MOVE_TRAIL);

function spawnReleaseEffects(
    engine: EngineContext,
    caster: Unit,
    aim: { x: number; y: number },
    length: number,
): void {
    const { dirX, dirY } = getDirectionFromTo(caster.x, caster.y, aim.x, aim.y);
    engine.addEffect(new Effect({
        x: caster.x,
        y: caster.y,
        duration: RELEASE_EFFECT_DURATION,
        effectType: CONE_COLLAPSE_EFFECT_TYPE,
        effectData: {
            color: GRAVITY_VIOLET,
            length,
            widthDeg: COLLAPSE_CONE_WIDTH_DEG,
            direction: Math.atan2(dirY, dirX),
        },
    }));
}

function spawnTetherEffect(
    engine: EngineContext,
    from: { x: number; y: number },
    to: { x: number; y: number },
): void {
    engine.addEffect(new Effect({
        x: from.x,
        y: from.y,
        duration: RELEASE_EFFECT_DURATION,
        effectType: TETHER_RIBBON_EFFECT_TYPE,
        effectData: { color: GRAVITY_VIOLET, from, to },
    }));
}

/** Violet streak chasing the flung enemy for the fling duration (no camera involvement). */
function spawnFlingTrail(
    engine: EngineContext,
    from: { x: number; y: number },
    to: { x: number; y: number },
): void {
    engine.addEffect(new Effect({
        x: from.x,
        y: from.y,
        duration: COLLAPSE_FLING_DURATION,
        effectType: FLING_TRAIL_EFFECT_TYPE,
        effectData: { color: GRAVITY_VIOLET, from, to },
    }));
}

/** Arrival ring + dust at a landing slot, delayed so they appear when the enemy lands. */
function spawnArrivalEffects(engine: EngineContext, slot: { x: number; y: number }): void {
    engine.addEffect(new Effect({
        x: slot.x,
        y: slot.y,
        duration: ARRIVAL_EFFECT_DURATION,
        delay: COLLAPSE_FLING_DURATION,
        effectType: HOWL_SHOCKWAVE_EFFECT_TYPE,
        effectData: { colors: [...ARRIVAL_SHOCKWAVE_COLORS], scale: ARRIVAL_SHOCKWAVE_SCALE },
    }));
    engine.addEffect(new Effect({
        x: slot.x,
        y: slot.y,
        duration: ARRIVAL_EFFECT_DURATION,
        delay: COLLAPSE_FLING_DURATION,
        effectType: TERRAIN_IMPACT_EFFECT_TYPE,
        effectData: { color: GRAVITY_VIOLET, impact: { x: slot.x, y: slot.y } },
    }));
}

/**
 * Select the committed lock-ons still in the cone, then the enemies nearest the cursor, pull each into its
 * arc slot, damage and stagger. Slot spacing uses the largest selected target's radius so differently sized units do not overlap.
 */
function releaseCollapse(
    engine: EngineContext,
    caster: Unit,
    aim: { x: number; y: number },
    lockedUnitIds: readonly string[],
    abilityId: string,
): void {
    let pulled = 0;
    const length = collapseConeLength(caster);
    const damage = COLLAPSE_DAMAGE + (caster.abilityModifiers?.[abilityId]?.damageFlat ?? 0);
    spawnReleaseEffects(engine, caster, aim, length);

    const { moved: targets, damageOnly } = selectConeMovedAndDamageOnly({
        caster,
        units: engine.units,
        aim,
        cursor: aim,
        length,
        widthDeg: COLLAPSE_CONE_WIDTH_DEG,
        minRadius: collapseConeInnerRadius(caster),
        maxTargets: collapseMaxTargets(caster),
        priorityUnitIds: lockedUnitIds,
        gameTime: engine.gameTime,
    });
    const impact = resolveHitImpactSeconds(getAbility(abilityId));
    // Structures are not pulled, but the collapse still crushes them.
    for (const structure of damageOnly) {
        structure.takeDamage(damage, caster.id, engine.eventBus, { source: { kind: 'ability', abilityId: CARD_ID } });
        applyUnitHitPause(caster, { seconds: impact.hitstopSeconds, kind: 'hit_stop' }, engine.gameTime, engine.roundNumber);
        pulled++;
    }
    if (targets.length === 0) {
        recordCastHits(caster, abilityId, pulled);
        return;
    }

    const slots = computeArcLandingSlots({
        caster,
        aim,
        count: targets.length,
        radiusFromEdge: COLLAPSE_ARC_SPACING,
        spreadDeg: COLLAPSE_ARC_SPREAD_DEG,
        targetRadius: Math.max(...targets.map((t) => t.radius)),
    });

    const knockbackEngine = knockbackCtxFromEngine(engine);
    const source: KnockbackSource = { unitId: caster.id, abilityId };

    targets.forEach((target, i) => {
        const slot = slots[i];
        const from = { x: target.x, y: target.y };
        const result = tryApplyAimedKnockbackByTier(
            target,
            COLLAPSE_KNOCKBACK_TIER,
            slot,
            source,
            knockbackEngine,
            {
                landingMinDistance: COLLAPSE_LANDING_MIN_DISTANCE,
                landingMaxDistance: length + COLLAPSE_LANDING_SLACK,
                distanceScale: 1,
                durationOverride: COLLAPSE_FLING_DURATION,
            },
            // Gather, not a collision attack: pulled enemies pass through each other (Force Push owns collision damage).
            { collideWithUnits: false },
        );
        // Juggernaut/iFrames fully resist the pull: no damage, no stagger (structures were split off above).
        if (result.outcome === 'fully_resisted') return;
        pulled++;

        target.takeDamage(damage, caster.id, engine.eventBus, { source: { kind: 'ability', abilityId: CARD_ID } });
        applyUnitHitPause(target, { seconds: impact.hitstunSeconds, kind: 'hit_stun' }, engine.gameTime, engine.roundNumber);
        applyUnitHitPause(caster, { seconds: impact.hitstopSeconds, kind: 'hit_stop' }, engine.gameTime, engine.roundNumber);
        tryApplyStagger(
            target,
            COLLAPSE_FLING_DURATION + COLLAPSE_STAGGER_LINGER,
            knockbackEngine,
        );
        spawnTetherEffect(engine, from, slot);
        spawnFlingTrail(engine, from, slot);
        spawnArrivalEffects(engine, slot);
    });
    // Feeds the "Combos to melee" cancel condition (serialized on the cast).
    recordCastHits(caster, abilityId, pulled);
}

export const CollapseAbility = defineAbility({
    id: CARD_ID,
    name: 'Collapse',
    // Flurry's Combo shares the "Combos to melee" decision as the pulled enemies arrive (still in the air).
    tags: ['weaponCombo'],
    flavorText: 'You haul on everything in front of you at once.',
    image: COLLAPSE_IMAGE,
    resourceCost: { resourceId: 'gravity', amount: COLLAPSE_GRAVITY_COST },
    rechargeTurns: 1,
    maxUses: COLLAPSE_MAX_USES,
    // All uses return each round (recovery is clamped to maxUses).
    recoveries: [{ chargeType: 'roundCharge', chargesPerRecovery: 1, usesRecovered: COLLAPSE_MAX_USES }],
    prefireTime: COLLAPSE_PREFIRE_TIME,
    windupMovement: 'swift',
    abilityTimings: [
        {
            id: 'windup',
            start: 0,
            end: RELEASE_START,
            abilityPhase: AbilityPhase.Windup,
            castBehaviours: [gravitySpellCircle(COLLAPSE_SPELL_CIRCLE_INTENSITY)],
        },
        {
            id: 'release',
            start: RELEASE_START,
            end: RELEASE_END,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            targetDef: {
                kind: 'select',
                label: COLLAPSE_TARGET_LABEL,
                hitbox: COLLAPSE_HITBOX,
                filter: 'enemy',
                allowMiss: true,
                // The cone faces the click; queued-order previews draw it there too.
                aimAtClick: true,
            },
            behaviour: CastBehaviours.Instant((ctx) => {
                const eng = ctx.engine as EngineContext;
                // Face the clicked point; the click's lock-ons are hit first if they are still in the cone.
                const aim = resolveSelectStepAim(ctx.target, ctx.allTargets, eng);
                if (!aim) return;
                releaseCollapse(eng, ctx.caster, aim, selectStepLockOnUnitIds(ctx.target), ctx.abilityId);
            }),
        },
        {
            // Combo window, the Collapse analogue of withComboCancelAtPhaseStart's linger: it must be Active, not
            // Cooldown, because applyCoopTailSplit rebuilds every interval past the last non-cooldown one and
            // drops `conditionalCancel`. Exiting it is the decision point: if Collapse pulled a target the player
            // may cancel into a melee ability; Wait / no pick falls through to the slow recovery below.
            id: 'combo_window',
            start: RELEASE_END,
            end: COMBO_POINT,
            abilityPhase: AbilityPhase.Active,
            timelineLabel: 'Combo window',
            conditionalCancel: buildComboToTagCancelDef({
                tag: 'melee',
                condition: castHitAtLeast(COLLAPSE_COMBO_MIN_HITS),
            }),
        },
        {
            id: 'cooldown',
            start: COMBO_POINT,
            end: CAST_END,
            abilityPhase: AbilityPhase.Cooldown,
            timelineLabel: 'Slow recovery',
        },
    ],
    getAbilityStates(currentTime: number): AbilityStateEntry[] {
        if (currentTime >= COMBO_POINT && currentTime < CAST_END) {
            return [{ state: AbilityState.MOVEMENT_PENALTY, data: { amount: COLLAPSE_COMBO_COOLDOWN_MOVE_MULT } }];
        }
        return [];
    },
    targets: [],
    clearMovementOnComplete: true,
    aiSettings: { minRange: 0, maxRange: COLLAPSE_CONE_LENGTH },

    getRange(caster: Unit): { minRange: number; maxRange: number } {
        return { minRange: 0, maxRange: collapseConeLength(caster) };
    },

    getTooltipText(gameState?: unknown): string[] {
        return formatTooltipLegacyLines(
            TOOLTIP_LINES,
            tooltipBindings(getAbilityModifier(gameState, undefined, CARD_ID)),
            resolveTooltipContext(gameState, { ability: { id: CARD_ID } }),
        );
    },

    /** Windup telegraph: the violet cone tightens (shrinking reach and width) until release. */
    renderActivePreview(
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        activeAbility: ActiveAbility,
        gameTime: number,
    ): void {
        const elapsed = getCastElapsedAt(activeAbility, gameTime);
        if (elapsed >= RELEASE_START) return;
        const target = activeAbility.targets[0];
        // Clicked aim only: the telegraph never follows a locked unit.
        const aim = target ? resolveSelectStepAim(target, activeAbility.targets, { getUnit: () => null }) : null;
        if (!aim) return;
        const { dirX, dirY } = getDirectionFromTo(caster.x, caster.y, aim.x, aim.y);
        const t = Math.max(0, Math.min(1, elapsed / RELEASE_START));
        const shrink = 1 - 0.55 * t;
        const length = collapseConeLength(caster);
        drawConvergeStreams(gr, {
            originX: caster.x,
            originY: caster.y,
            color: GRAVITY_VIOLET,
            length,
            widthDeg: COLLAPSE_CONE_WIDTH_DEG * 0.9,
            direction: Math.atan2(dirY, dirX),
            progress: t,
            seed: activeAbility.startTime,
        });
        drawConeSlice(
            gr,
            caster.x,
            caster.y,
            Math.atan2(dirY, dirX),
            COLLAPSE_HALF_ARC_RAD * shrink,
            Math.min(collapseConeInnerRadius(caster), length * shrink),
            length * shrink,
            {
                fillColor: GRAVITY_VIOLET,
                fillAlpha: 0.1 + 0.2 * t,
                strokeColor: GRAVITY_VIOLET,
                strokeAlpha: 0.35 + 0.4 * t,
            },
        );
    },
});

export const CollapseCard: CardDef = {
    abilityId: CARD_ID,
};
