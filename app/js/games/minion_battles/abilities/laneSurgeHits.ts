/** Who a lane surge hits at one moment, and what happens to them: one rule for those on a cast and those on the floor. */

import { canHit } from '../game/hitRule';
import type { TeamId } from '../game/teams';
import type { Unit } from '../game/units/Unit';
import type { AbilityEngineContext } from './AbilityEngineContext';
import { canAttackBeBlocked, tryDamageOrBlock } from './blockingHelpers';
import type { LaneSurgeLive, LaneSurgeNumbers } from './CastBehaviours/laneSurgeLive';
import { filterCombatHitTargets } from './combatTargetFilter';
import { reachesBefore } from './laneCover';
import { throwOutOfLane } from './laneThrow';
import { isInStrikeShape, type StrikeShape } from './strikeShapes';

/** The covered part of a lane, shorter than this, hits nobody. */
const MIN_LENGTH_PX = 1;
const TIME_EPSILON = 1e-6;

export interface LaneSurgeSource {
    casterId: string;
    teamId: TeamId;
    abilityId: string;
}

/** What a surge remembers of whom it has hit. */
export interface LaneSurgeMemory {
    hasStruck: (unitId: string) => boolean;
    /** World time. */
    lastHitAt: (unitId: string) => number | undefined;
    record: (unitId: string) => void;
    /** A hit can end what it came from: nobody is hit after that. */
    isOver?: () => boolean;
}

type LiveLane = LaneSurgeLive['lanes'][number];
type LaneShape = Extract<StrikeShape, { kind: 'lane' }>;

/** Also writes into `live` how far whoever holds a shield up lets it come, for drawing. */
export function hitWithLaneSurge(
    engine: AbilityEngineContext,
    { casterId, teamId, abilityId }: LaneSurgeSource,
    { damage, againEverySec, throwSec }: LaneSurgeNumbers,
    live: LaneSurgeLive,
    memory: LaneSurgeMemory,
): void {
    const { widthPx } = live;
    const now = engine.gameTime;
    const source = { unitId: casterId, abilityId };
    const targets = filterCombatHitTargets(
        engine.units.filter((u) => u.id !== casterId && canHit(undefined, teamId, u)),
        now,
    );
    /** Each lane as far as walls let it come, and who holds a shield up in it. */
    const open = live.lanes.map((lane) => ({
        lane,
        shields: targets.filter((u) =>
            isInStrikeShape(laneShape(lane, widthPx), u.x, u.y, u.radius) && canAttackBeBlocked(u, lane.x0, lane.y0, now)),
    }));
    /** ... and as far as it comes to somebody: nobody is covered by their own shield here, they have to block with it. */
    const reaching = (unit?: Unit): LiveLane[] => open.map(({ lane, shields }) => {
        const others = shields.filter((u) => u !== unit);
        if (others.length === 0) return lane;
        return { ...lane, reaches: others.reduce<number[] | undefined>((reaches, u) => reachesBefore(reaches, lane, widthPx, u), lane.reaches) };
    });
    live.lanes = reaching();
    for (const unit of targets) {
        if (memory.isOver?.()) return;
        const holdsShield = open.some(({ shields }) => shields.includes(unit));
        const lane = (holdsShield ? reaching(unit) : live.lanes).find((l) => {
            const shape = coveredPart(l, widthPx);
            return Math.hypot(shape.x1 - shape.x0, shape.y1 - shape.y0) >= MIN_LENGTH_PX && isInStrikeShape(shape, unit.x, unit.y, unit.radius);
        });
        if (!lane || isThrownBy(unit, source)) continue;
        const lastHit = memory.lastHitAt(unit.id);
        if (lastHit !== undefined && now - lastHit < againEverySec - TIME_EPSILON) continue;

        const outcome = tryDamageOrBlock(unit, {
            engine,
            gameTime: now,
            eventBus: engine.eventBus,
            attackerX: lane.x0,
            attackerY: lane.y0,
            attackerId: casterId,
            abilityId,
            damage: memory.hasStruck(unit.id) ? damage.next : damage.first,
            attackType: 'melee',
        });
        if (!outcome.hit && !outcome.blocked) continue;
        memory.record(unit.id);
        if (outcome.hit && unit.isAlive()) throwOutOfLane(engine, unit, { ...lane, widthPx }, throwSec, source);
    }
}

export const laneShape = ({ x0, y0, x1, y1, reaches }: Omit<LiveLane, 'front' | 'tail'>, width: number): LaneShape =>
    ({ kind: 'lane', x0, y0, x1, y1, width, ...(reaches ? { reaches } : {}) });

/** What lies between tail and front. */
export function coveredPart({ x0, y0, x1, y1, front, tail, reaches }: LiveLane, width: number): LaneShape {
    const at = (share: number) => ({ x: x0 + (x1 - x0) * share, y: y0 + (y1 - y0) * share });
    const from = at(tail);
    const to = at(front);
    const gone = tail * Math.hypot(x1 - x0, y1 - y0);
    return laneShape({ x0: from.x, y0: from.y, x1: to.x, y1: to.y, ...(reaches ? { reaches: reaches.map((reach) => reach - gone) } : {}) }, width);
}

/** Is the last hit of this surge still carrying the unit out? */
function isThrownBy({ knockback }: Unit, source: { unitId: string; abilityId: string }): boolean {
    return knockback?.knockbackSource.unitId === source.unitId && knockback.knockbackSource.abilityId === source.abilityId;
}
