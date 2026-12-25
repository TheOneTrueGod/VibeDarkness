/**
 * Shackle - a small iron circle follows a hero while he winds up, a thin chain running to it from his hand. If they
 * are still in it when it closes, a stake comes up beside them, on his side, and they are chained to it. It does no damage and
 * takes no notice of a shield; a dodge shakes it off, and it stays behind where the dodge began.
 *
 * With two heroes and from Lockdown on, one cast goes for two of them.
 *
 * Light, not one of his big attacks: iron-coloured, and a miss is no mark on the tally. The stake is a unit
 * (`gaol_stake`): break it and the chain falls off; when the chain ends first, the stake goes with it.
 */

import type { AbilityStatic, ActivePreviewEngineContext, IAbilityPreviewGraphics } from '../../../abilities/Ability';
import type { AbilityEngineContext } from '../../../abilities/AbilityEngineContext';
import { AbilityPhase } from '../../../abilities/abilityTimings';
import { CastBehaviours } from '../../../abilities/CastBehaviours';
import { renderShapeStrikeTelegraph, type ShapeStrikeResult } from '../../../abilities/CastBehaviours/ShapeStrikeBehaviour';
import type { CastBehaviourBaseContext, CastBehaviourTickContext } from '../../../abilities/castBehaviourTypes';
import { defineAbility } from '../../../abilities/defineAbility';
import { strikeShapesTouch, type Point, type StrikeShape } from '../../../abilities/strikeShapes';
import { liveChainOn } from '../../../game/chains/chainGeometry';
import { chainUnit } from '../../../game/chains/chainOps';
import { SHACKLE_SNAP_EFFECT_TYPE } from '../../../game/effect_defs/jailorEffects';
import { Effect } from '../../../game/effects/Effect';
import { getCastElapsedAt } from '../../../game/time/actorClock';
import type { ActiveAbility, ResolvedTarget } from '../../../game/types';
import { enemySpawnDefToSpawnDefinition } from '../../../game/units/spawning/adapters';
import type { Unit } from '../../../game/units/Unit';
import { UNIT_SIZE_MAP } from '../../../game/units/unit_defs/unitConstants';
import { getUnitDefEntry, type UnitDefId } from '../../../game/units/unit_defs/unitDef';
import {
    GAOL_STAKE_CHARACTER_ID,
    GAOL_STAKE_HP_PARTY,
    GAOL_STAKE_HP_SOLO,
    JAILOR_IRON,
    JAILOR_LOCKDOWN_AT,
    JAILOR_SHACKLE,
    JAILOR_SHACKLE_ID,
} from '../jailorConstants';
import { castTargetUnit, livingHeroes, SCRIPTED_CAST, STRIKE_SEC, YARD_REACH_PX } from '../jailorStrikes';

const STRIKE_END = JAILOR_SHACKLE.windupSec + STRIKE_SEC;
const COOLDOWN_END = STRIKE_END + JAILOR_SHACKLE.recoverSec;
const SNAP_EFFECT_SEC = 0.45;

/** The links of the chain drawn from his hand. */
const LINK_PX = 7;
const LINK_GAP_PX = 4;

const IMAGE = `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#14171d"/>
  <path d="M12 12 L28 28" stroke="#dbe4f0" stroke-width="4" stroke-dasharray="6 4" stroke-linecap="round"/>
  <path d="M27 31 A13 13 0 1 0 45 31" fill="none" stroke="#ffb44d" stroke-width="5" stroke-linecap="round"/>
  <path d="M27 31 A11 11 0 0 1 45 31" fill="none" stroke="#c4cad4" stroke-width="4" stroke-linecap="round"/>
  <circle cx="27" cy="31" r="3" fill="#dbe4f0"/><circle cx="45" cy="31" r="3" fill="#dbe4f0"/>
</svg>`;

interface ShackleMark extends Point {
    heroId: string;
    /** It does not follow any more: its hero dodged out of it, or is gone. */
    loose: boolean;
}

/** `castPayload` of a cast. */
interface ShacklePayload {
    marks: ShackleMark[];
}

// --- Who it goes for ----------------------------------------------------------------

/** How many heroes may be on chains at once: a lone hero, both of two, else half of them. */
function mostOnChains(heroes: number): number {
    return heroes <= 2 ? heroes : Math.ceil(heroes / 2);
}

/** The hero he aimed at, and from Lockdown on the unchained hero farthest from him besides. */
function pickHeroes(engine: AbilityEngineContext, caster: Unit, aimedAt: Unit | null): Unit[] {
    const away = (hero: Unit) => Math.hypot(hero.x - caster.x, hero.y - caster.y);
    const heroes = livingHeroes(engine, caster).sort((a, b) => away(b) - away(a));
    const isFree = (hero: Unit) => liveChainOn(engine, hero) === null;
    const first = aimedAt?.isAlive() ? aimedAt : (heroes.find(isFree) ?? heroes[0]);
    if (!first) return [];
    if (caster.hp > caster.maxHp * JAILOR_LOCKDOWN_AT) return [first];
    const others = heroes.filter((hero) => hero.id !== first.id);
    const second = others.find(isFree);
    const onChains = others.filter((hero) => !isFree(hero)).length;
    return second && onChains + 2 <= mostOnChains(heroes.length) ? [first, second] : [first];
}

function beginShackle(engine: unknown, caster: Unit, targets: ResolvedTarget[], active: ActiveAbility): void {
    const eng = engine as AbilityEngineContext;
    const heroes = pickHeroes(eng, caster, castTargetUnit({ allTargets: targets, engine: eng }));
    active.castPayload = {
        marks: heroes.map(({ id, x, y }) => ({ heroId: id, x, y, loose: false })),
    } satisfies ShacklePayload;
}

// --- The marks ----------------------------------------------------------------------

function marksOf(castPayload: unknown): ShackleMark[] {
    return (castPayload as ShacklePayload | undefined)?.marks ?? [];
}

function markShape({ x, y }: Point): StrikeShape {
    return { kind: 'circle', x, y, r: JAILOR_SHACKLE.markRadius };
}

/** Each mark goes where its hero goes, until they dodge. */
function followHeroes({ castPayload, engine }: CastBehaviourBaseContext): StrikeShape[] {
    const marks = marksOf(castPayload);
    for (const mark of marks) {
        if (mark.loose) continue;
        const hero = engine.getUnit(mark.heroId);
        if (!hero?.isAlive() || hero.hasIFrames(engine.gameTime)) {
            mark.loose = true;
            continue;
        }
        mark.x = hero.x;
        mark.y = hero.y;
    }
    return marks.map(markShape);
}

/** Every mark closes. Its own hero is chained if they were in it; anyone else it touches is let go. */
function snapShut(ctx: CastBehaviourTickContext, { hit }: ShapeStrikeResult): void {
    const { caster, engine, abilityId, castPayload } = ctx;
    for (const mark of marksOf(castPayload)) {
        engine.addEffect(new Effect({
            x: mark.x,
            y: mark.y,
            duration: SNAP_EFFECT_SEC,
            effectType: SHACKLE_SNAP_EFFECT_TYPE,
            effectRadius: JAILOR_SHACKLE.markRadius,
        }));
        const hero = hit.find((unit) => unit.id === mark.heroId);
        if (!hero?.isAlive() || !strikeShapesTouch([markShape(mark)], hero)) continue;
        const stake = raiseStake(engine, caster, hero);
        if (!stake) continue;
        chainUnit(engine, hero, {
            anchorUnitId: stake.id,
            sourceUnitId: caster.id,
            abilityId,
            lengthPx: JAILOR_SHACKLE.lengthPx,
            startedAt: engine.gameTime,
            expiresAt: engine.gameTime + JAILOR_SHACKLE.holdSec,
            dropsAnchor: true,
        });
    }
}

/** Clear floor between a hero and the stake that comes up beside them. */
const STAKE_GAP_PX = 2;

/** Beside the hero, towards him, so that neither covers the other. At their feet when there is no open floor there. */
function besideHero(engine: AbilityEngineContext, caster: Unit, hero: Unit): Point {
    const away = Math.hypot(caster.x - hero.x, caster.y - hero.y);
    const gap = hero.radius + UNIT_SIZE_MAP.Small + STAKE_GAP_PX;
    if (away <= gap) return { x: hero.x, y: hero.y };
    const spot = { x: hero.x + ((caster.x - hero.x) / away) * gap, y: hero.y + ((caster.y - hero.y) / away) * gap };
    return engine.terrainManager?.isPassable(spot.x, spot.y) === false ? { x: hero.x, y: hero.y } : spot;
}

/** A stake of his beside a hero. Its health is a number of hits, so the party size only picks which. */
function raiseStake(engine: AbilityEngineContext, caster: Unit, hero: Unit): Unit | undefined {
    const { x, y } = besideHero(engine, caster, hero);
    const base = getUnitDefEntry(GAOL_STAKE_CHARACTER_ID as UnitDefId)?.baseSpawn;
    return engine.spawnUnit?.(
        {
            characterId: GAOL_STAKE_CHARACTER_ID,
            name: 'Gaol Stake',
            speed: 0,
            abilities: [],
            unitAITreeId: 'boundFixture',
            ...(base ? enemySpawnDefToSpawnDefinition(base) : {}),
            hp: (engine.enemyScalingPlayerCount ?? 1) > 1 ? GAOL_STAKE_HP_PARTY : GAOL_STAKE_HP_SOLO,
            teamId: caster.teamId,
            placement: { kind: 'fixedWorld', x, y },
        },
        'abilitySpawn',
    )[0];
}

// --- Drawing ------------------------------------------------------------------------

function renderShackle(
    gr: IAbilityPreviewGraphics,
    caster: Unit,
    active: ActiveAbility,
    gameTime: number,
    engine?: ActivePreviewEngineContext,
): void {
    const progress = getCastElapsedAt(active, gameTime) / JAILOR_SHACKLE.windupSec;
    if (progress >= 1) return;
    for (const mark of marksOf(active.castPayload)) drawThrownChain(gr, caster, mark, progress);
    renderShapeStrikeTelegraph(gr, caster, active, gameTime, engine);
}

/** A thin line of links from his hand to the edge of the mark. */
function drawThrownChain(gr: IAbilityPreviewGraphics, caster: Unit, mark: Point, progress: number): void {
    const length = Math.hypot(mark.x - caster.x, mark.y - caster.y);
    if (length < 1) return;
    const dx = (mark.x - caster.x) / length;
    const dy = (mark.y - caster.y) / length;
    const end = length - JAILOR_SHACKLE.markRadius;
    for (let from = caster.radius; from < end; from += LINK_PX + LINK_GAP_PX) {
        const to = Math.min(end, from + LINK_PX);
        gr.moveTo(caster.x + dx * from, caster.y + dy * from);
        gr.lineTo(caster.x + dx * to, caster.y + dy * to);
    }
    gr.stroke({ color: JAILOR_IRON, width: 2, alpha: 0.35 + 0.45 * progress });
}

export const ShackleAbility_1902: AbilityStatic = defineAbility({
    id: JAILOR_SHACKLE_ID,
    name: 'Shackle',
    image: IMAGE,
    resourceCost: null,
    rechargeTurns: 0,
    maxUses: 1,
    prefireTime: JAILOR_SHACKLE.windupSec,
    abilityTimings: [
        {
            id: 'windup',
            start: 0,
            end: JAILOR_SHACKLE.windupSec,
            abilityPhase: AbilityPhase.Windup,
            tags: ['tracking'],
            timelineLabel: 'Shackle thrown',
            behaviour: CastBehaviours.ShapeStrike({
                damage: 0,
                shapes: followHeroes,
                tracking: true,
                beatsBlocks: true,
                light: true,
                color: JAILOR_IRON,
            }).withOnLand(snapShut),
        },
        {
            id: 'strike',
            start: JAILOR_SHACKLE.windupSec,
            end: STRIKE_END,
            abilityPhase: AbilityPhase.Active,
            doNotRefund: true,
        },
        { id: 'cooldown', start: STRIKE_END, end: COOLDOWN_END, abilityPhase: AbilityPhase.Cooldown },
    ],
    targets: [{ type: 'unit', label: 'Hero' }],
    windupMovement: 'stopped',
    windupMovementUntil: COOLDOWN_END,
    aiSettings: SCRIPTED_CAST,
    getRange: () => ({ minRange: 0, maxRange: YARD_REACH_PX }),
    // It only binds: no damage from bonuses either, no injury, no beat held when it lands.
    damageModifierMultiplier: 0,
    injuryRatio: 0,
    hitImpact: { hitstopSeconds: 0 },
    getDamage: () => 0,
    beginActiveCast: beginShackle,
    renderActivePreview: renderShackle,
    getTooltipText: () => [
        `Chains a hero to a stake for {${JAILOR_SHACKLE.holdSec}} seconds; dodge it, or break the stake`,
    ],
});
