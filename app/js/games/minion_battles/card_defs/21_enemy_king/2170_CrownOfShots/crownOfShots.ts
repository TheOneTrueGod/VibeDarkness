/**
 * Crown of Shots: broad arcs of dark shots, one after another, each in the gaps of the one before. The lines of an arc
 * show first. One step to the side is enough for each, and the next one asks for another.
 *
 * `defineCrownOfShots` builds the full form (2170) and the short one (2171).
 */

import type { AbilityStatic } from '../../../abilities/Ability';
import { AbilityPhase, type AbilityTimingEntry } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { renderShotArcsTelegraph, shotArcsSeconds } from '../../../abilities/CastBehaviours/ShotArcsBehaviour';
import { defineAbility } from '../../../abilities/defineAbility';
import { DARK_SHARD_PROJECTILE_TYPE } from '../../../game/projectiles/projectile_defs/darkShardDef';
import type { Unit } from '../../../game/units/Unit';
import { SCRIPT_REACH_PX, SCRIPTED_CAST } from '../../gaolerAttacks/aim';
import { DARK_SHOT, KING_CROWN, KING_VIOLET } from '../kingConstants';

/** `castBehaviourPayloads` key of the arcs: the only behaviour of their interval. */
const PAYLOAD_KEY = 'shoot_0';

/** The number of arcs a running cast began with. The altar may pulse in the middle of it: that is for the next cast. */
function wavesOfRunningCast(caster: Unit | undefined, id: string): number | undefined {
    const active = caster?.activeAbilities.find((a) => a.abilityId === id);
    return (active?.castBehaviourPayloads?.[PAYLOAD_KEY] as { plan?: { waves: number } } | undefined)?.plan?.waves;
}

export interface CrownOfShotsDef {
    id: string;
    name: string;
    image: string;
    shots: number;
    /** How many arcs a cast has. `battle` is the engine, or nothing where there is none (a card out of battle). */
    waves: (battle: unknown) => number;
}

export function defineCrownOfShots({ id, name, image, shots, waves }: CrownOfShotsDef): AbilityStatic {
    const { spreadRad, everySec, recoverSec } = KING_CROWN;
    const { damage, speed, radius, warnSec, rockHitsToBreak } = DARK_SHOT;
    const arcs = CastBehaviours.ShotArcs({
        arcs: ({ engine }) => ({ shots, spreadRad, waves: waves(engine), everySec }),
        projectile: { type: DARK_SHARD_PROJECTILE_TYPE, damage, speed, radius, rockHitsToBreak },
        warnSec,
        color: KING_VIOLET,
    });
    const shootSec = (count: number): number => shotArcsSeconds({ waves: count, everySec }, warnSec);
    /** Just long enough for that many arcs, so he does not stand there with nothing left to shoot. */
    const timingsFor = (count: number): AbilityTimingEntry[] => {
        const end = shootSec(count);
        return [
            { id: 'shoot', start: 0, end, abilityPhase: AbilityPhase.Active, timelineLabel: 'Shots', behaviour: arcs },
            { id: 'cooldown', start: end, end: end + recoverSec, abilityPhase: AbilityPhase.Cooldown },
        ];
    };
    const byWaves = new Map<number, AbilityTimingEntry[]>();

    return defineAbility({
        id,
        name,
        image,
        resourceCost: null,
        rechargeTurns: 0,
        maxUses: 1,
        prefireTime: warnSec,
        abilityTimings: timingsFor(waves(undefined)),
        // Asked every tick of the cast, so each number of arcs is built once.
        getAbilityTimings: (caster, battle) => {
            const count = wavesOfRunningCast(caster, id) ?? waves(battle);
            let timings = byWaves.get(count);
            if (!timings) byWaves.set(count, (timings = timingsFor(count)));
            return timings;
        },
        targets: [{ type: 'unit', label: 'Target' }],
        windupMovement: 'stopped',
        windupMovementUntil: shootSec(KING_CROWN.maxWaves) + recoverSec,
        warningSeenInDark: true,
        aiSettings: SCRIPTED_CAST,
        getRange: () => ({ minRange: 0, maxRange: SCRIPT_REACH_PX }),
        getDamage: () => damage,
        renderActivePreview: renderShotArcsTelegraph,
        getTooltipText: (battle?: unknown) => [
            `{${waves(battle)}} arcs of {${shots}} dark shots, each in the gaps of the one before. A shot deals {${damage}} damage.`,
        ],
    });
}
