/**
 * Reel In - he pulls in every chain in his hand, then slams the floor all round himself. Two ways to live: get a
 * post between him and you, so that the chain hangs over it and does not come in, or keep your dodge for the slam,
 * while the chains are running out again.
 *
 * A hero without a chain (back on their feet, or late to the fight) is chained first, as in The Last Name. Cut
 * short while he pulls, he lets the chains out again.
 */

import type { AbilityStatic } from '../../../abilities/Ability';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { renderShapeStrikeTelegraph } from '../../../abilities/CastBehaviours/ShapeStrikeBehaviour';
import type { CastBehaviour, CastBehaviourBaseContext } from '../../../abilities/castBehaviourTypes';
import { defineAbility } from '../../../abilities/defineAbility';
import { JAILOR_BIG_DAMAGE, JAILOR_REEL_ID, JAILOR_REINS } from '../jailorConstants';
import { bigStrike, changeReins, SCRIPTED_CAST, takeReins, YARD_REACH_PX } from '../jailorStrikes';

const SLAM_END = JAILOR_REINS.pullSec + JAILOR_REINS.slamWindupSec;
const COOLDOWN_END = SLAM_END + JAILOR_REINS.recoverSec;

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <circle cx="32" cy="32" r="19" fill="#ff4d3d" fill-opacity="0.25" stroke="#ff4d3d" stroke-width="2.5"/>
  <path d="M8 12 L25 26 M56 12 L39 26 M32 60 L32 42" stroke="#ffb44d" stroke-width="3.5" stroke-dasharray="6 3" stroke-linecap="round"/>
  <path d="M13 24 L15 17 L22 18 M51 24 L49 17 L42 18 M26 52 L32 47 L38 52" stroke="#dbe4f0" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="32" cy="32" r="8" fill="#4a505c" stroke="#9aa1ab" stroke-width="2.5"/>
</svg>`;

function payOut({ engine, caster }: CastBehaviourBaseContext): void {
    changeReins(engine, caster, JAILOR_REINS.lengthPx, JAILOR_REINS.payOutSpeed);
}

/**
 * The pull itself runs on the chains (`ChainBind.change`), post or no post. This only starts it, and undoes it when
 * he is stopped. At the end of the pull it is the slam's window that lets the chains out: that one opens before this
 * one has its last tick.
 */
const pullIn: CastBehaviour = {
    onTick(ctx) {
        if (!ctx.isFirstTick) return;
        takeReins(ctx.engine, ctx.caster, ctx.abilityId);
        changeReins(ctx.engine, ctx.caster, JAILOR_REINS.minLengthPx, JAILOR_REINS.pullSpeed);
    },
    onInterrupt: payOut,
};

export const ReelInAbility_1911: AbilityStatic = defineAbility({
    id: JAILOR_REEL_ID,
    name: 'Reel In',
    image: IMAGE,
    resourceCost: null,
    rechargeTurns: 0,
    maxUses: 1,
    prefireTime: SLAM_END,
    abilityTimings: [
        {
            id: 'pull',
            start: 0,
            end: JAILOR_REINS.pullSec,
            abilityPhase: AbilityPhase.Windup,
            timelineLabel: 'Pulls the chains in',
            behaviour: pullIn,
        },
        {
            // Active, so the strike is not taken for the tail of the cast (see ShapeStrikeBehaviour).
            id: 'slam',
            start: JAILOR_REINS.pullSec,
            end: SLAM_END,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
            timelineDanger: 'end',
            timelineLabel: 'Slams all round him',
            castBehaviours: [
                { timingStart: 'start', behaviour: CastBehaviours.Instant(payOut) },
                {
                    timingStart: 'start',
                    timingEnd: 'end',
                    behaviour: bigStrike(({ caster }) => [{ kind: 'circle', x: caster.x, y: caster.y, r: JAILOR_REINS.slamRadius }]),
                },
                { timingStart: 'start', timingEnd: 'end', behaviour: CastBehaviours.CasterShake({ from: 0.3, to: 3 }) },
            ],
        },
        { id: 'cooldown', start: SLAM_END, end: COOLDOWN_END, abilityPhase: AbilityPhase.Cooldown },
    ],
    // Everyone on a chain of his.
    targets: [],
    windupMovement: 'stopped',
    windupMovementUntil: COOLDOWN_END,
    aiSettings: SCRIPTED_CAST,
    getRange: () => ({ minRange: 0, maxRange: YARD_REACH_PX }),
    getDamage: () => JAILOR_BIG_DAMAGE,
    renderActivePreview: renderShapeStrikeTelegraph,
    getTooltipText: () => [
        `Pulls every chained hero in, then slams round himself for {${JAILOR_BIG_DAMAGE}} damage`,
        'A chain caught on a post cannot be pulled in',
    ],
});
