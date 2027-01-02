/**
 * Sever: a dark circle closes round every living hero and goes where they go. When it has closed, their shadows are cut
 * loose (`game/tornShadows`). It does no damage, and neither a dodge nor a shield helps: where a hero stands when it
 * closes decides where the shadow lands, and that is all there is to choose.
 *
 * `defineSever` builds Sever (2140) and Long Sever (2141), which differ only in how long a shadow has to be guarded.
 */

import type { AbilityStatic, IAbilityPreviewGraphics } from '../../../abilities/Ability';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import type { CastBehaviourTickContext } from '../../../abilities/castBehaviourTypes';
import { defineAbility } from '../../../abilities/defineAbility';
import { getBattleVariable } from '../../../game/battleVariables';
import { SHADOW_REACH_EFFECT_TYPE, shadowReachSeconds, type ShadowReachEffectData } from '../../../game/effect_defs/kingEffects';
import { Effect } from '../../../game/effects/Effect';
import type { EngineContext } from '../../../game/EngineContext';
import { getCastElapsedAt } from '../../../game/time/actorClock';
import { startShadowCount, tearShadow } from '../../../game/tornShadows/tornShadowOps';
import type { TornShadowSettings } from '../../../game/units/components/tornShadow';
import type { Unit } from '../../../game/units/Unit';
import { livingHeroes, SCRIPT_REACH_PX, SCRIPTED_CAST, STRIKE_SEC } from '../../gaolerAttacks/aim';
import { ringOut } from '../../gaolerAttacks/airMarks';
import { KING_DEEP_VIOLET, KING_SEVER, KING_VOID, TORN_SHADOW_COLD } from '../kingConstants';

const CUT_AT = KING_SEVER.windupSec;
const RECOVER_FROM = CUT_AT + STRIKE_SEC;
const CAST_END = RECOVER_FROM + KING_SEVER.recoverSec;
const CUT_RING_PX = 60;
/** His ribbons are at a hero after this share of the windup, and hold on until the cut. */
const REACH_SHARE = 0.6;

/** Shadow runs along the floor from him to every living hero. Only to look at. */
function reachForShadows({ caster, engine }: CastBehaviourTickContext): void {
    const reach = { reachSec: CUT_AT * REACH_SHARE, holdSec: CUT_AT };
    for (const hero of livingHeroes(engine, caster)) {
        const effectData: ShadowReachEffectData = { fromUnitId: caster.id, toUnitId: hero.id, toX: hero.x, toY: hero.y, ...reach };
        engine.addEffect(
            new Effect({
                x: caster.x,
                y: caster.y,
                effectType: SHADOW_REACH_EFFECT_TYPE,
                duration: shadowReachSeconds(reach),
                timeDomain: 'owner',
                ownerActorId: caster.id,
                effectData: { ...effectData },
            }),
        );
    }
}

/** A new cut: every living hero loses their shadow (if there is room for it to land). */
function cutShadows({ caster, engine, abilityId }: CastBehaviourTickContext, settings: TornShadowSettings): void {
    const battle = engine as EngineContext;
    startShadowCount(battle, settings);
    for (const hero of livingHeroes(engine, caster)) {
        if (tearShadow(battle, hero, caster, settings, abilityId)) ringOut(engine, hero, TORN_SHADOW_COLD, CUT_RING_PX);
    }
}

/** The circle closes from the outside in, and is full when the cut comes. */
function drawClosingCircle(gr: IAbilityPreviewGraphics, hero: Unit, progress: number): void {
    const { radius } = KING_SEVER;
    gr.circle(hero.x, hero.y, radius);
    gr.fill({ color: KING_VOID, alpha: 0.25 + 0.4 * progress });
    gr.circle(hero.x, hero.y, radius);
    gr.stroke({ color: KING_DEEP_VIOLET, width: 2.5, alpha: 0.5 + 0.5 * progress });
    gr.circle(hero.x, hero.y, radius + (hero.radius - radius) * progress);
    gr.stroke({ color: TORN_SHADOW_COLD, width: 1.5, alpha: 0.3 + 0.6 * progress });
}

export interface SeverDef {
    id: string;
    name: string;
    image: string;
    shadow: TornShadowSettings;
}

export function defineSever({ id, name, image, shadow }: SeverDef): AbilityStatic {
    return defineAbility({
        id,
        name,
        image,
        resourceCost: null,
        rechargeTurns: 0,
        maxUses: 1,
        prefireTime: CUT_AT,
        abilityTimings: [
            { id: 'windup', start: 0, end: CUT_AT, abilityPhase: AbilityPhase.Windup, timelineLabel: 'Reaches for your shadow', behaviour: CastBehaviours.Instant(reachForShadows) },
            {
                id: 'cut',
                start: CUT_AT,
                end: RECOVER_FROM,
                abilityPhase: AbilityPhase.Active,
                doNotRefund: true,
                behaviour: CastBehaviours.Instant((ctx) => cutShadows(ctx, shadow)),
            },
            { id: 'cooldown', start: RECOVER_FROM, end: CAST_END, abilityPhase: AbilityPhase.Cooldown },
        ],
        // Everybody at once: it is not aimed.
        targets: [],
        windupMovement: 'stopped',
        windupMovementUntil: CAST_END,
        warningSeenInDark: true,
        canStrike: false,
        // One cut at a time: a shadow that is still loose would be replaced, and all the guarding with it.
        aiSettings: { ...SCRIPTED_CAST, canUse: (_caster, context) => getBattleVariable(context, shadow.outVariable) < 1 },
        getRange: () => ({ minRange: 0, maxRange: SCRIPT_REACH_PX }),
        renderActivePreview: (gr, caster, active, gameTime, engine) => {
            const progress = getCastElapsedAt(active, gameTime) / CUT_AT;
            if (!engine || progress >= 1) return;
            for (const hero of livingHeroes(engine as unknown as EngineContext, caster)) drawClosingCircle(gr, hero, progress);
        },
        getTooltipText: () => [
            'Cuts the shadow off every hero. Without it they deal less damage.',
            ...(shadow.biteTakes ? [`Every ghost that reaches it takes {${shadow.biteTakes.life}} life and {${shadow.biteTakes.injury ?? 0}} max health from its owner. No shield or block helps.`] : []),
            `Guard it for {${shadow.guardSec}} seconds, then stand with it for {${shadow.reclaimSec}} to win it back.`,
            ...(shadow.guardSpeedNear ? [`The guarding goes {${Math.round((shadow.guardSpeedNear - 1) * 100)}%} faster while a hero stands beside it.`] : []),
        ],
    });
}
