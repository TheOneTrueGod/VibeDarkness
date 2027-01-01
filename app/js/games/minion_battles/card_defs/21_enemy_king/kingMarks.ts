/** What his blows leave to be seen on the floor where they land. Drawing only. */

import type { ShapeStrikeResult } from '../../abilities/CastBehaviours/ShapeStrikeBehaviour';
import type { CastBehaviourTickContext } from '../../abilities/castBehaviourTypes';
import { strikeShapeCentre } from '../../abilities/strikeShapes';
import { IRON_STRIKE_EFFECT_TYPE, type IronStrikeEffectData } from '../../game/effect_defs/jailorEffects';
import { Effect } from '../../game/effects/Effect';
import { KING_RED } from './kingConstants';

const CRACK_SEC = 0.55;

/** `onLand` of a blow with weight behind it: the marks flash and the flagstones crack. Not for tile shapes. */
export function crackFloor({ engine }: CastBehaviourTickContext, { shapes }: ShapeStrikeResult): void {
    const [first] = shapes;
    if (!first) return;
    const effectData: IronStrikeEffectData = { shapes, color: KING_RED, seed: Math.floor(engine.gameTime * 60) % 997 };
    engine.addEffect(new Effect({
        ...strikeShapeCentre(first),
        duration: CRACK_SEC,
        effectType: IRON_STRIKE_EFFECT_TYPE,
        effectData: { ...effectData },
    }));
}
