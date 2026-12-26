/** Slam: a circle on the target's spot, marked where they stand as he starts and landing there however far they have gone since. */

import type { AbilityStatic } from '../../abilities/Ability';
import { castTargetSpot } from './aim';
import { defineBigAttack, type BigStrikeRules, type GaolerAttackText, type StrikeReach } from './bigAttack';

export interface SlamDef extends GaolerAttackText {
    numbers: { radius: number; windupSec: number; recoverSec: number };
    strike: BigStrikeRules;
    reach?: StrikeReach;
}

export function defineSlam({ numbers, strike, reach, ...text }: SlamDef): AbilityStatic {
    return defineBigAttack(strike, {
        ...text,
        timing: numbers,
        reach,
        targets: [{ type: 'unit', label: 'Target' }],
        shapes: (ctx) => [{ kind: 'circle', ...castTargetSpot(ctx), r: numbers.radius }],
    });
}
