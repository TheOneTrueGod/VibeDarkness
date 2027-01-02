/**
 * Shadow Wave (2110 to 2112) - his shadow runs out along the floor in ribbons, as far as the map goes, and lies there for
 * about 5 seconds while he goes on fighting. Whoever stands in it or walks into it is hit, thrown out to the side, and
 * hit again if they are still in it a moment later. Walls, pillars and raised shields are cover: it runs on past them,
 * but not over what is behind them. Stone in its way is gone by the time it is.
 *
 * - 2110: one lane, at the target.
 * - 2111: three lanes, one after the other, each at where the target stands as it is marked. The first way out is not
 *   the last one.
 * - 2112: three lanes at once, spread like a fan. Stand between two of them.
 */

import type { AbilityStatic } from '../../../abilities/Ability';
import { AbilityPhase, type AbilityTimingInterval } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import {
    laneAcrossMap,
    laneSurgeSeconds,
    renderLaneSurgeTelegraph,
    type SurgeLane,
} from '../../../abilities/CastBehaviours/LaneSurgeBehaviour';
import type { CastBehaviourBaseContext } from '../../../abilities/castBehaviourTypes';
import { defineAbility } from '../../../abilities/defineAbility';
import { wayOutOfLane } from '../../../abilities/laneThrow';
import type { Unit } from '../../../game/units/Unit';
import type { AIContext } from '../../../game/units/unitAI/types';
import { castTargetSpot, livingHeroes, SCRIPT_REACH_PX, SCRIPTED_CAST } from '../../gaolerAttacks/aim';
import { KING_RED, KING_WAVE, KING_WAVE_ID, KING_WAVES_AT_ONCE_ID, KING_WAVES_IN_TURN_ID } from '../kingConstants';

const LANES_IN_TURN = 3;

const image = (lanes: string): string => `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#0d0719"/>
  ${lanes}
  <circle cx="32" cy="54" r="6" fill="#1e1033" stroke="#ffd36b" stroke-width="2"/>
</svg>`;

const LANE = '<path d="M24 50 L24 8 L40 8 L40 50 Z" fill="#e0445a" fill-opacity="0.28" stroke="#e0445a" stroke-width="2"/>'
    + '<path d="M29 48 Q25 36 30 28 T29 10 M35 48 Q39 34 34 26 T35 10" stroke="#8b5cf6" stroke-width="2.5" fill="none" stroke-linecap="round"/>';
const turnedLane = (degrees: number, scale = 1): string =>
    `<g transform="rotate(${degrees} 32 54) translate(32 54) scale(${scale}) translate(-32 -54)">${LANE}</g>`;

/** The lanes of one wave: from him towards the target, each turned by one of `turns` (radians). */
function lanesAt(turns: readonly number[]): (ctx: CastBehaviourBaseContext) => SurgeLane[] {
    return (ctx) => {
        const { x, y } = ctx.caster;
        const at = castTargetSpot(ctx);
        const aim = Math.atan2(at.y - y, at.x - x);
        return turns.map((turn) => laneAcrossMap(ctx.engine, { x, y }, aim + turn));
    };
}

/**
 * Could every hero step out of a wave aimed at them? Not in a passage as narrow as the lane, where a wave would have no
 * answer but a shield, so he waits with it until they are all somewhere wider.
 */
function everyHeroHasRoom(caster: Unit, context: AIContext): boolean {
    return livingHeroes({ units: context.getUnits() }, caster).every((hero) =>
        wayOutOfLane(context.terrainManager, hero, { x0: caster.x, y0: caster.y, x1: hero.x, y1: hero.y, widthPx: KING_WAVE.widthPx }) !== null,
    );
}

interface WaveText {
    id: string;
    name: string;
    image: string;
    windupLabel: string;
    tooltip: string;
}

/** `waves` waves, each marked `turnDelaySec` after the one before and aimed at that moment. */
function defineShadowWave({ windupLabel, tooltip, ...text }: WaveText, waves: number, turns: readonly number[]): AbilityStatic {
    const { widthPx, windupSec, runOutSec, lingerSec, flowSec, damage, againEverySec, throwSec, breaksRock, recoverSec, turnDelaySec } = KING_WAVE;
    const abilityTimings: AbilityTimingInterval[] = [];
    let end = 0;
    for (let wave = 0; wave < waves; wave++) {
        const surge = CastBehaviours.LaneSurge({
            id: `wave${wave}`,
            lanes: lanesAt(turns),
            widthPx,
            runOutSec,
            lingerSec,
            flowSec,
            damage,
            againEverySec,
            throwSec,
            breaksRock,
            color: KING_RED,
        });
        const start = wave * turnDelaySec;
        const runs = start + windupSec;
        end = runs + laneSurgeSeconds(surge.config);
        abilityTimings.push(
            {
                id: `mark${wave}`,
                start,
                end: runs,
                abilityPhase: AbilityPhase.Windup,
                timelineLabel: wave === 0 ? windupLabel : 'And again',
                behaviour: surge.warning(),
            },
            { id: `run${wave}`, start: runs, end, abilityPhase: AbilityPhase.Active, ...(wave === 0 ? { doNotRefund: true } : {}), behaviour: surge },
        );
    }
    const castEnd = end + recoverSec;
    abilityTimings.push({ id: 'cooldown', start: end, end: castEnd, abilityPhase: AbilityPhase.Cooldown });

    return defineAbility({
        ...text,
        resourceCost: null,
        rechargeTurns: 0,
        maxUses: 1,
        prefireTime: windupSec,
        abilityTimings,
        targets: [{ type: 'unit', label: 'Target' }],
        windupMovement: 'stopped',
        windupMovementUntil: castEnd,
        // An attack script hands over all of the AI's context.
        aiSettings: { ...SCRIPTED_CAST, canUse: (caster, context) => everyHeroHasRoom(caster, context as AIContext) },
        getRange: () => ({ minRange: 0, maxRange: SCRIPT_REACH_PX }),
        getDamage: () => damage.first,
        renderActivePreview: renderLaneSurgeTelegraph,
        // A strike pause at every hit would hold up the run (see LaneSurge).
        hitImpact: { hitstopSeconds: 0, hitstunSeconds: 0 },
        warningSeenInDark: true,
        getTooltipText: () => [
            tooltip,
            `{${damage.first}} damage, then {${damage.next}} for as long as you stay in it, and it throws you out to the side`,
            'A wall, a pillar or a raised shield covers whoever is behind it. Stone in its way breaks while it lies there',
        ],
    });
}

export const ShadowWaveAbility_2110: AbilityStatic = defineShadowWave(
    {
        id: KING_WAVE_ID,
        name: 'Shadow Wave',
        image: image(turnedLane(0)),
        windupLabel: 'His shadow stretches',
        tooltip: 'His shadow runs out along a lane as far as the map goes, and lies there for 5 seconds',
    },
    1,
    [0],
);

export const ShadowWavesInTurnAbility_2111: AbilityStatic = defineShadowWave(
    {
        id: KING_WAVES_IN_TURN_ID,
        name: 'Following Shadow',
        image: image(turnedLane(-24, 0.85) + turnedLane(14, 0.85)),
        windupLabel: 'His shadow follows you',
        tooltip: 'His shadow runs out along three lanes, one after the other, each at where you stand by then, and lies there for 5 seconds',
    },
    LANES_IN_TURN,
    [0],
);

export const ShadowWavesAtOnceAbility_2112: AbilityStatic = defineShadowWave(
    {
        id: KING_WAVES_AT_ONCE_ID,
        name: 'Three Shadows',
        image: image([-50, 0, 50].map((turn) => turnedLane(turn, 0.8)).join('')),
        windupLabel: 'His shadow splits',
        tooltip: 'His shadow runs out along three lanes at once, and lies there for 5 seconds. There is room to stand between them',
    },
    1,
    [-KING_WAVE.fanRad, 0, KING_WAVE.fanRad],
);
