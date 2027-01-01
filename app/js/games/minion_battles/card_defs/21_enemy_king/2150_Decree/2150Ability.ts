/**
 * Decree - on the king's word the dark rolls out over two rows of lights at once, puts them out and carries everybody in
 * front of it (`game/directors/nightfall`). He raises his hand and a gold line shows where it will stop, with a circle
 * where each hero ends up: red for one who is going to be driven into something solid, which hurts. The way out is to
 * step aside until the own circle is gold.
 *
 * The line is fixed when he raises his hand. The circles go with the heroes, and what is drawn is what
 * `planEdgeRush` answers, so the warning cannot say anything else than what comes.
 */

import type { AbilityStatic, IAbilityPreviewGraphics } from '../../../abilities/Ability';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import type { CastBehaviour } from '../../../abilities/castBehaviourTypes';
import { defineAbility } from '../../../abilities/defineAbility';
import { cellAlongAxis, findNightfallState, isBurningLight } from '../../../game/arenas/nightfallView';
import { getBattleVariable, setBattleVariable } from '../../../game/battleVariables';
import { cellCentre } from '../../../game/boardPieces/boardView';
import { planEdgeRush, type EdgeRushSpec } from '../../../game/directors/nightfall/edgeRush';
import { startEdgeRush } from '../../../game/directors/nightfall/nightfallOps';
import type { EngineContext } from '../../../game/EngineContext';
import { spawnShoutVfx } from '../../../game/shouts/shoutVfx';
import { getCastElapsedAt } from '../../../game/time/actorClock';
import type { ActiveAbility } from '../../../game/types';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { SCRIPT_REACH_PX, SCRIPTED_CAST } from '../../gaolerAttacks/aim';
import {
    KING_DECREE,
    KING_DECREE_ID,
    KING_DECREE_WORDS,
    KING_DECREES_VARIABLE,
    KING_GOLD,
    KING_RED,
    KING_SHADOWS_OUT_VARIABLE,
    KING_VOID,
} from '../kingConstants';

const ROLL_AT = KING_DECREE.windupSec;
const RECOVER_FROM = ROLL_AT + KING_DECREE.rushSec;
const CAST_END = RECOVER_FROM + KING_DECREE.recoverSec;
const LIGHT_RING_PX = 22;

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <path d="M8 16 H40 V48 H8 Z" fill="#0d0719" stroke="#8b5cf6" stroke-width="2" stroke-linejoin="round"/>
  <path d="M40 10 V54" stroke="#ffd36b" stroke-width="3" stroke-linecap="round"/>
  <path d="M14 38 L14 26 L19 31 L24 23 L29 31 L34 26 L34 38 Z" fill="#ffd36b"/>
  <path d="M46 24 L56 32 L46 40" fill="none" stroke="#ffd36b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

/**
 * Where the dark stops (world px along its way): just short of the last light of the second row ahead. Only the lights
 * of the running stage count, so it does not roll on into the next room. Null without a nightfall.
 */
export function decreeEnd(engine: EngineContext): number | null {
    const state = findNightfallState(engine);
    if (!state) return null;
    const { config, edgePx, stage } = state;
    const ahead = (config.stages[stage]?.lights ?? [])
        .filter((cell) => isBurningLight(state, engine, cell))
        .map((cell) => cellAlongAxis(config.axis, cell))
        .filter((along) => along > edgePx)
        .sort((a, b) => a - b);
    let rows = 0;
    let rowFrom = -Infinity;
    let last = -Infinity;
    for (const along of ahead) {
        if (along - rowFrom > CELL_SIZE) {
            if (rows === KING_DECREE.rows) break;
            rows++;
            rowFrom = along;
        }
        last = along;
    }
    return Math.max(edgePx + KING_DECREE.atLeastTiles * CELL_SIZE, last - KING_DECREE.stopShortTiles * CELL_SIZE);
}

/** The rush that ends at `toPx`, from wherever the edge is now: it may have crept on since he raised his hand. */
function rushTo(engine: EngineContext, toPx: number, sourceUnitId: string): EdgeRushSpec {
    const { pxPerSec, carryAheadPx, rideAheadPx, blockedDamage } = KING_DECREE;
    return {
        tiles: (toPx - (findNightfallState(engine)?.edgePx ?? toPx)) / CELL_SIZE,
        pxPerSec,
        carryAheadPx,
        rideAheadPx,
        blockedDamage,
        sourceUnitId,
        abilityId: KING_DECREE_ID,
    };
}

/** He says the next of his words over his head, for as long as his hand is up. */
function speakDecree(engine: EngineContext, caster: { x: number; y: number; radius: number }): void {
    const spoken = getBattleVariable(engine, KING_DECREES_VARIABLE);
    setBattleVariable(engine, KING_DECREES_VARIABLE, spoken + 1);
    const text = KING_DECREE_WORDS[spoken % KING_DECREE_WORDS.length]!;
    spawnShoutVfx(engine, caster, { kind: 'text', text }, { color: KING_GOLD, glow: KING_VOID, emphasis: true, durationSec: ROLL_AT });
}

/** JSON-safe: a battle restored mid-windup rolls to the same line. */
interface DecreePayload {
    toPx: number;
}

const decree: CastBehaviour = {
    onSetup(ctx) {
        const engine = ctx.engine as EngineContext;
        speakDecree(engine, ctx.caster);
        const toPx = decreeEnd(engine);
        if (toPx !== null) ctx.setBehaviourPayload({ toPx } satisfies DecreePayload);
    },
    onTick({ engine, caster, behaviourPayload, isLastTick }) {
        const payload = behaviourPayload as DecreePayload | undefined;
        if (!payload || !isLastTick) return;
        const battle = engine as EngineContext;
        startEdgeRush(battle, rushTo(battle, payload.toPx, caster.id));
    },
};
/** `castBehaviourPayloads` key of the above: the first behaviour of the windup. */
const PAYLOAD_KEY = 'windup_0';

function drawDecree(gr: IAbilityPreviewGraphics, engine: EngineContext, casterId: string, active: ActiveAbility, progress: number): void {
    const payload = active.castBehaviourPayloads?.[PAYLOAD_KEY] as DecreePayload | undefined;
    const plan = payload && planEdgeRush(engine, rushTo(engine, payload.toPx, casterId));
    const state = findNightfallState(engine);
    const grid = engine.terrainManager?.grid;
    if (!plan || !state || !grid) return;

    const alongX = state.config.axis === 'x';
    const width = (alongX ? grid.height : grid.width) * CELL_SIZE;
    const lineAcross = (atPx: number, thickness: number, alpha: number): void => {
        gr.moveTo(alongX ? atPx : 0, alongX ? 0 : atPx);
        gr.lineTo(alongX ? atPx : width, alongX ? width : atPx);
        gr.stroke({ color: KING_GOLD, width: thickness, alpha });
    };
    lineAcross(plan.toPx, 4, 0.5 + 0.5 * progress);
    // A thin one that gets there as the dark starts to roll.
    lineAcross(plan.fromPx + (plan.toPx - plan.fromPx) * progress, 1.5, 0.45);

    for (const cell of plan.lights) {
        const { x, y } = cellCentre(cell);
        gr.circle(x, y, LIGHT_RING_PX);
        gr.stroke({ color: KING_GOLD, width: 2, alpha: 0.35 + 0.5 * progress });
    }
    for (const { unitId, x, y, stopped } of plan.landings) {
        const unit = engine.getUnit(unitId);
        if (!unit) continue;
        const color = stopped ? KING_RED : KING_GOLD;
        gr.moveTo(unit.x, unit.y);
        gr.lineTo(x, y);
        gr.stroke({ color, width: 2, alpha: 0.35 + 0.4 * progress });
        gr.circle(x, y, unit.radius);
        gr.fill({ color, alpha: 0.15 + 0.2 * progress });
        gr.circle(x, y, unit.radius);
        gr.stroke({ color, width: 2, alpha: 0.6 + 0.4 * progress });
    }
}

export const DecreeAbility_2150: AbilityStatic = defineAbility({
    id: KING_DECREE_ID,
    name: 'Decree',
    image: IMAGE,
    resourceCost: null,
    rechargeTurns: 0,
    maxUses: 1,
    prefireTime: ROLL_AT,
    abilityTimings: [
        { id: 'windup', start: 0, end: ROLL_AT, abilityPhase: AbilityPhase.Windup, timelineLabel: 'Sends the dark', behaviour: decree },
        // The dark takes him along.
        { id: 'roll', start: ROLL_AT, end: RECOVER_FROM, abilityPhase: AbilityPhase.Active, doNotRefund: true, timelineLabel: 'The dark rolls out' },
        { id: 'cooldown', start: RECOVER_FROM, end: CAST_END, abilityPhase: AbilityPhase.Cooldown },
    ],
    targets: [],
    windupMovement: 'stopped',
    windupMovementUntil: CAST_END,
    warningSeenInDark: true,
    canStrike: false,
    // Not over a loose shadow: it would be behind the edge before anybody could guard it.
    aiSettings: { ...SCRIPTED_CAST, canUse: (_caster, context) => getBattleVariable(context, KING_SHADOWS_OUT_VARIABLE) < 1 },
    getRange: () => ({ minRange: 0, maxRange: SCRIPT_REACH_PX }),
    getDamage: () => KING_DECREE.blockedDamage,
    renderActivePreview: (gr, caster, active, gameTime, engine) => {
        const progress = getCastElapsedAt(active, gameTime) / ROLL_AT;
        if (engine && progress < 1) drawDecree(gr, engine as unknown as EngineContext, caster.id, active, progress);
    },
    getTooltipText: () => [
        'The dark rolls over the next two rows of lights and carries everybody in front of it.',
        `Deals {${KING_DECREE.blockedDamage}} damage to whoever it drives into something solid.`,
    ],
});
