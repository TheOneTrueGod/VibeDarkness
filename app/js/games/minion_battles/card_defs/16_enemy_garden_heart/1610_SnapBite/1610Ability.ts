/**
 * Snap Bite - the Snapjaw, a fly-trap garden node. It never walks. Its cycle:
 * - gape (2 s): the jaws open slowly. For the first half the head turns to the nearest unit it may hit in range (it
 *   keeps its last aim when none is in range); then its aim locks on the ground there, like the Husk's grasp, so a
 *   hero who sees it coming can step out of the line;
 * - lunge (0.3 s): it charges up to 200 px, stopping on the first unit it bites (8 damage), stretching its Stem
 *   past the leash to do it;
 * - latch (1 s): it hangs on where it stopped;
 * - reel (0.5 s): the Stem yanks it back to the edge of its leash;
 * - cooldown (1 s), then it gapes again.
 * The bite is Wild (`GARDEN_WILD_HIT_RULE`): it hits everything except plant kin. All of this is `ChargeAttack`
 * options; the Snapjaw is the first user of them.
 */

import { ChargeAttack } from '../../../abilities/templates/ChargeAttack';
import {
    GARDEN_WILD_HIT_RULE,
    SNAP_BITE_ABILITY_ID,
    SNAP_BITE_COOLDOWN_SEC,
    SNAP_BITE_DAMAGE,
    SNAP_BITE_GAPE_SEC,
    SNAP_BITE_LATCH_SEC,
    SNAP_BITE_LUNGE_SEC,
    SNAP_BITE_RANGE_PX,
    SNAP_BITE_REEL_SEC,
    SNAP_BITE_TRACKING_FRACTION,
} from '../gardenHeartConstants';
import IMAGE from './snapBite.svg?raw';

const snapBite = new ChargeAttack({
    id: SNAP_BITE_ABILITY_ID,
    name: 'Snap Bite',
    image: IMAGE,
    damage: SNAP_BITE_DAMAGE,
    windupTime: SNAP_BITE_GAPE_SEC,
    lungeDuration: SNAP_BITE_LUNGE_SEC,
    cooldownDuration: SNAP_BITE_COOLDOWN_SEC,
    baseMaxRange: SNAP_BITE_RANGE_PX,
    aiMaxRange: SNAP_BITE_RANGE_PX,
    capsuleRadiusMultiplier: 1,
    trackingFraction: SNAP_BITE_TRACKING_FRACTION,
    // The bite line widens while the head still turns, then only lengthens once its aim locks.
    telegraphGrowth: 'trackThenLength',
    trackTarget: 'nearestInRange',
    preciseAim: true,
    hitRule: GARDEN_WILD_HIT_RULE,
    stopOnFirstHit: true,
    latchSeconds: SNAP_BITE_LATCH_SEC,
    reelToLeashSeconds: SNAP_BITE_REEL_SEC,
    // A bite cycle is about 4.8 s and a round is 10 s: two uses (refilled each round) keep it biting all round.
    maxUses: 2,
    preview: { color: 0xdc2626, width: 0 },
    effectType: 'bite',
    effectDuration: 0.2,
    tooltipText: `{Tracking}. Gapes for ${SNAP_BITE_GAPE_SEC} s, then lunges at the nearest unit in range for {${SNAP_BITE_DAMAGE}} damage and holds on for a second before its stem pulls it back. Hits everything but plants.`,
});

export const SnapBiteAbility_1610 = snapBite;
export const SnapBiteCard_1610 = snapBite.cardDef;
