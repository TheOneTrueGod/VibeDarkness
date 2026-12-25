/**
 * Twin Lanes - two strips side by side, one either way from the target's stake, turned a different way each time. The
 * floor between them is safe, all along.
 */

import type { AbilityStatic } from '../../../abilities/Ability';
import type { CastBehaviourBaseContext } from '../../../abilities/castBehaviourTypes';
import type { StrikeShape } from '../../../abilities/strikeShapes';
import { JAILOR_BIG_DAMAGE, JAILOR_TWIN_LANES, JAILOR_TWIN_LANES_ID } from '../jailorConstants';
import { defineBigAttack, stakeSpot } from '../jailorStrikes';

/** Draw with a wide span: the engine generator's low bits repeat, so a small range would cycle (see abilityRotation). */
const RNG_SPAN = 0x40000000;

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <path d="M8 14 L56 14 L56 25 L8 25 Z M8 39 L56 39 L56 50 L8 50 Z" fill="#ff4d3d" fill-opacity="0.25" stroke="#ff4d3d" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M12 19.5 L52 19.5 M12 44.5 L52 44.5" stroke="#ffb44d" stroke-width="3" stroke-dasharray="7 4" stroke-linecap="round"/>
  <circle cx="32" cy="32" r="4.5" fill="#4a505c" stroke="#dbe4f0" stroke-width="2"/>
</svg>`;

function twinLanes(ctx: CastBehaviourBaseContext): StrikeShape[] {
    const { width, offsetPx, halfLengthPx } = JAILOR_TWIN_LANES;
    const stake = stakeSpot(ctx);
    // Half a turn is every way two parallel lanes can lie.
    const angle = (ctx.engine.generateRandomInteger(0, RNG_SPAN - 1) / RNG_SPAN) * Math.PI;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    return [-offsetPx, offsetPx].map((aside) => {
        const x = stake.x - dy * aside;
        const y = stake.y + dx * aside;
        return {
            kind: 'lane',
            x0: x - dx * halfLengthPx,
            y0: y - dy * halfLengthPx,
            x1: x + dx * halfLengthPx,
            y1: y + dy * halfLengthPx,
            width,
        };
    });
}

export const TwinLanesAbility_1905: AbilityStatic = defineBigAttack({
    id: JAILOR_TWIN_LANES_ID,
    name: 'Twin Lanes',
    image: IMAGE,
    timing: JAILOR_TWIN_LANES,
    windupLabel: 'A chain in each hand',
    targets: [{ type: 'unit', label: 'Target' }],
    shapes: twinLanes,
    tooltip: `{${JAILOR_BIG_DAMAGE}} damage in two lanes either side of the stake; the strip between is safe`,
});
