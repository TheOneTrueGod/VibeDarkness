/**
 * Eclipse - all floor that is not in good light goes red, and then he strikes the whole of it at once. The way out is
 * light: a crystal, the altar, or the chandelier, whose light moves on while he winds up. The red goes with the light,
 * and what is red at the end is what is hit.
 *
 * Only the middle of a body counts, so standing on the rim of the light is standing in it.
 */

import type { AbilityStatic } from '../../../abilities/Ability';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import type { CastBehaviourBaseContext, CastBehaviourTickContext } from '../../../abilities/castBehaviourTypes';
import { defineAbility } from '../../../abilities/defineAbility';
import { drawStrikeShapes, type StrikeShape, type TileRun } from '../../../abilities/strikeShapes';
import { cellsToTiles } from '../../../abilities/tilePatterns';
import { getCastElapsedAt } from '../../../game/time/actorClock';
import type { AIContext } from '../../../game/units/unitAI/types';
import { SCRIPT_REACH_PX, SCRIPTED_CAST, STRIKE_SEC } from '../../gaolerAttacks/aim';
import { KING_BIG_DAMAGE, KING_ECLIPSE, KING_ECLIPSE_ID, KING_RED } from '../kingConstants';
import { eclipsedFloor, everyHeroCanReachLight } from './shelter';

const STRIKE_AT = KING_ECLIPSE.windupSec;
const RECOVER_FROM = STRIKE_AT + STRIKE_SEC;
const CAST_END = RECOVER_FROM + KING_ECLIPSE.recoverSec;

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <circle cx="32" cy="32" r="21" fill="#ffd36b"/>
  <circle cx="32" cy="32" r="21" fill="none" stroke="#e0445a" stroke-width="3"/>
  <circle cx="35" cy="30" r="18" fill="#0d0719"/>
  <path d="M27 35 L27 26 L31 30 L35 24 L39 30 L43 26 L43 35 Z" fill="#8b5cf6"/>
</svg>`;

type TilesShape = Extract<StrikeShape, { kind: 'tiles' }>;
/** What `ShapeStrike` keeps of a cast. */
interface StrikePayload {
    shapes?: readonly StrikeShape[];
    done?: boolean;
}

/** `castBehaviourPayloads` key of the strike: the first behaviour of the windup. */
const PAYLOAD_KEY = 'windup_0';

/** Asked every tick, but it only looks again every few: working out the light of a whole map is not free. */
function struckFloor(ctx: CastBehaviourBaseContext): readonly StrikeShape[] {
    const { engine, caster } = ctx;
    const { isLastTick = false, windowProgress = 0 } = ctx as Partial<CastBehaviourTickContext>;
    const before = (ctx.behaviourPayload as StrikePayload | undefined)?.shapes;
    if (before && !isLastTick && (engine.gameTick ?? 0) % KING_ECLIPSE.lookEveryTicks !== 0) return before;
    const cells = eclipsedFloor(engine, caster, STRIKE_AT * (1 - windowProgress));
    if (cells.length === 0) return [];
    const floor = cellsToTiles(cells);
    return before && sameTiles(before[0], floor) ? before : [floor];
}

function sameTiles(a: StrikeShape | undefined, b: StrikeShape): boolean {
    if (a?.kind !== 'tiles' || b.kind !== 'tiles' || a.runs.length !== b.runs.length) return false;
    return a.runs.every((run, i) => {
        const other = b.runs[i]!;
        return run.col === other.col && run.row === other.row && run.len === other.len;
    });
}

/**
 * The strike copies its shape every tick, and the outline of one is worked out once per shape. So the drawing always
 * takes the same shape for the same runs.
 */
const drawnFloor = new WeakMap<readonly TileRun[], TilesShape>();

function floorToDraw(shape: StrikeShape): StrikeShape {
    if (shape.kind !== 'tiles') return shape;
    let drawn = drawnFloor.get(shape.runs);
    if (!drawn) drawnFloor.set(shape.runs, (drawn = { kind: 'tiles', runs: shape.runs }));
    return drawn;
}

export const EclipseAbility_2160: AbilityStatic = defineAbility({
    id: KING_ECLIPSE_ID,
    name: 'Eclipse',
    image: IMAGE,
    resourceCost: null,
    rechargeTurns: 0,
    maxUses: 1,
    prefireTime: STRIKE_AT,
    abilityTimings: [
        {
            id: 'windup',
            start: 0,
            end: STRIKE_AT,
            abilityPhase: AbilityPhase.Windup,
            timelineLabel: 'Puts out the sky',
            timelineDanger: 'end',
            behaviour: CastBehaviours.ShapeStrike({
                damage: KING_BIG_DAMAGE,
                shapes: struckFloor,
                tracking: true,
                bodyShare: 0,
                color: KING_RED,
            }),
        },
        { id: 'strike', start: STRIKE_AT, end: RECOVER_FROM, abilityPhase: AbilityPhase.Active, doNotRefund: true },
        { id: 'cooldown', start: RECOVER_FROM, end: CAST_END, abilityPhase: AbilityPhase.Cooldown },
    ],
    targets: [],
    windupMovement: 'stopped',
    windupMovementUntil: CAST_END,
    warningSeenInDark: true,
    canStrike: false,
    // An attack script hands over all of the AI's context.
    aiSettings: { ...SCRIPTED_CAST, canUse: (caster, context) => everyHeroCanReachLight(caster, context as AIContext) },
    getRange: () => ({ minRange: 0, maxRange: SCRIPT_REACH_PX }),
    getDamage: () => KING_BIG_DAMAGE,
    renderActivePreview: (gr, _caster, active, gameTime) => {
        const { shapes = [], done } = (active.castBehaviourPayloads?.[PAYLOAD_KEY] ?? {}) as StrikePayload;
        const progress = getCastElapsedAt(active, gameTime) / STRIKE_AT;
        if (!done && progress < 1) drawStrikeShapes(gr, shapes.map(floorToDraw), { progress, color: KING_RED });
    },
    getTooltipText: () => [`Deals {${KING_BIG_DAMAGE}} damage to everybody who is not standing in good light.`],
});
