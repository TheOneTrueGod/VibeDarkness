/** Tile patterns (`tilePatterns.ts`) as what a strike marks: a list of them, one per cast, facing the target. */

import { getBattleVariable, setBattleVariable } from '../game/battleVariables';
import type { CastBehaviourBaseContext } from './castBehaviourTypes';
import type { StrikeShape } from './strikeShapes';
import { worldToTile } from './tileAreaHelpers';
import { cellsToTiles, onlyFloor, quarterTurnTo, tilePattern, type TilePatternId } from './tilePatterns';
import { resolveTargetToPoint } from './targeting';

export interface TilePatternTurn {
    id: TilePatternId;
    /** The tile it is laid out from: the caster's, or the target's. It faces away from the caster either way. */
    round?: 'caster' | 'target';
}

/**
 * `shapes` for a `ShapeStrike`: the next pattern of `turns` each time it is asked, floor only. `countVariable` is the
 * battle variable that counts the casts, so it goes on through a checkpoint. A pattern with variants (`squares`)
 * changes to the other one every time round. Not for a `tracking` strike, which asks every tick.
 */
export function tilePatternsInTurn(
    turns: readonly TilePatternTurn[],
    countVariable: string,
): (ctx: CastBehaviourBaseContext) => StrikeShape[] {
    return ({ caster, target, engine }) => {
        const count = getBattleVariable(engine, countVariable);
        setBattleVariable(engine, countVariable, count + 1);
        const { id, round = 'caster' } = turns[count % turns.length]!;
        const at = resolveTargetToPoint(target, engine) ?? caster;
        const from = round === 'target' ? at : caster;
        const facing = quarterTurnTo(Math.atan2(at.y - caster.y, at.x - caster.x));
        const variant = Math.floor(count / turns.length) % 2;
        const cells = onlyFloor({ terrainManager: engine.terrainManager ?? null }, tilePattern(id, worldToTile(from.x, from.y), facing, variant));
        return cells.length > 0 ? [cellsToTiles(cells)] : [];
    };
}
