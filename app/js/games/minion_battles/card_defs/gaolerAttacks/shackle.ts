/**
 * Shackle: a small iron circle follows a hero while he winds up, a thin chain running to it from his hand. If they are
 * still in it when it closes, a stake comes up beside them, on his side, and they are chained to it. It does no damage
 * and takes no notice of a shield; a dodge shakes it off, and it stays behind where the dodge began.
 *
 * Light, not a big attack: a miss is no miss of a big one. The stake is a unit: break it and the chain falls off; when
 * the chain ends first, the stake goes with it.
 */

import type { AbilityStatic, ActivePreviewEngineContext, IAbilityPreviewGraphics } from '../../abilities/Ability';
import type { AbilityEngineContext } from '../../abilities/AbilityEngineContext';
import { AbilityPhase } from '../../abilities/abilityTimings';
import { CastBehaviours } from '../../abilities/CastBehaviours';
import { renderShapeStrikeTelegraph, type ShapeStrikeResult } from '../../abilities/CastBehaviours/ShapeStrikeBehaviour';
import type { CastBehaviourBaseContext, CastBehaviourTickContext } from '../../abilities/castBehaviourTypes';
import { defineAbility } from '../../abilities/defineAbility';
import { strikeShapesTouch, type Point, type StrikeShape } from '../../abilities/strikeShapes';
import { liveChainOn } from '../../game/chains/chainGeometry';
import { chainUnit } from '../../game/chains/chainOps';
import { SHACKLE_SNAP_EFFECT_TYPE } from '../../game/effect_defs/jailorEffects';
import { Effect } from '../../game/effects/Effect';
import { getCastElapsedAt } from '../../game/time/actorClock';
import type { ActiveAbility, ResolvedTarget } from '../../game/types';
import { enemySpawnDefToSpawnDefinition } from '../../game/units/spawning/adapters';
import { ONE_DAMAGE_PER_HIT } from '../../game/units/flatDamageReduction';
import type { Unit } from '../../game/units/Unit';
import { UNIT_SIZE_MAP } from '../../game/units/unit_defs/unitConstants';
import { getUnitDefEntry, type UnitDefId } from '../../game/units/unit_defs/unitDef';
import { castTargetUnit, livingHeroes, SCRIPT_REACH_PX, SCRIPTED_CAST, STRIKE_SEC } from './aim';
import type { GaolerAttackText } from './bigAttack';

const SNAP_EFFECT_SEC = 0.45;

/** The links of the chain drawn from his hand. */
const LINK_PX = 7;
const LINK_GAP_PX = 4;

export interface ShackleNumbers {
    markRadius: number;
    windupSec: number;
    recoverSec: number;
    /** How far from the stake the chain lets a hero go, and for how long. */
    lengthPx: number;
    holdSec: number;
}

/**
 * How long a stake lasts: health by party size (one hero, or more), or a number of hits of which every one takes
 * exactly 1 (`ONE_DAMAGE_PER_HIT`), whoever lands it.
 */
export type StakeHealth = { solo: number; party: number } | { hits: number };

/** The unit a chained hero is tied to. */
export interface ShackleStake {
    characterId: string;
    name: string;
    health: StakeHealth;
}

export interface ShackleDef extends GaolerAttackText {
    numbers: ShackleNumbers;
    stake: ShackleStake;
    color: number;
    /**
     * From this share of his health on, one cast goes for a second hero as well, as long as no more than half of the
     * heroes (both of two) end up on chains. Unset = one hero, always.
     */
    secondHeroAtHealth?: number;
}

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

/** The hero he aimed at, and once he goes for two the unchained hero farthest from him besides. */
function pickHeroes(engine: AbilityEngineContext, caster: Unit, aimedAt: Unit | null, secondHeroAtHealth: number | undefined): Unit[] {
    const away = (hero: Unit) => Math.hypot(hero.x - caster.x, hero.y - caster.y);
    const heroes = livingHeroes(engine, caster).sort((a, b) => away(b) - away(a));
    const isFree = (hero: Unit) => liveChainOn(engine, hero) === null;
    const first = aimedAt?.isAlive() ? aimedAt : (heroes.find(isFree) ?? heroes[0]);
    if (!first) return [];
    if (secondHeroAtHealth === undefined || caster.hp > caster.maxHp * secondHeroAtHealth) return [first];
    const others = heroes.filter((hero) => hero.id !== first.id);
    const second = others.find(isFree);
    const onChains = others.filter((hero) => !isFree(hero)).length;
    return second && onChains + 2 <= mostOnChains(heroes.length) ? [first, second] : [first];
}

// --- The stake ----------------------------------------------------------------------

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

/** A stake of his beside a hero. */
function raiseStake(engine: AbilityEngineContext, caster: Unit, hero: Unit, stake: ShackleStake): Unit | undefined {
    const { x, y } = besideHero(engine, caster, hero);
    const base = getUnitDefEntry(stake.characterId as UnitDefId)?.baseSpawn;
    const { health } = stake;
    const byHits = 'hits' in health;
    const raised = engine.spawnUnit?.(
        {
            characterId: stake.characterId,
            name: stake.name,
            speed: 0,
            abilities: [],
            unitAITreeId: 'boundFixture',
            ...(base ? enemySpawnDefToSpawnDefinition(base) : {}),
            hp: byHits ? health.hits : (engine.enemyScalingPlayerCount ?? 1) > 1 ? health.party : health.solo,
            teamId: caster.teamId,
            placement: { kind: 'fixedWorld', x, y },
        },
        'abilitySpawn',
    )[0];
    if (raised && byHits) raised.flatDamageReductions = [{ ...ONE_DAMAGE_PER_HIT }];
    return raised;
}

// --- Drawing ------------------------------------------------------------------------

/** A thin line of links from his hand to the edge of the mark. */
function drawThrownChain(gr: IAbilityPreviewGraphics, caster: Unit, mark: Point, markRadius: number, color: number, progress: number): void {
    const length = Math.hypot(mark.x - caster.x, mark.y - caster.y);
    if (length < 1) return;
    const dx = (mark.x - caster.x) / length;
    const dy = (mark.y - caster.y) / length;
    const end = length - markRadius;
    for (let from = caster.radius; from < end; from += LINK_PX + LINK_GAP_PX) {
        const to = Math.min(end, from + LINK_PX);
        gr.moveTo(caster.x + dx * from, caster.y + dy * from);
        gr.lineTo(caster.x + dx * to, caster.y + dy * to);
    }
    gr.stroke({ color, width: 2, alpha: 0.35 + 0.45 * progress });
}

// --- The ability --------------------------------------------------------------------

function marksOf(castPayload: unknown): ShackleMark[] {
    return (castPayload as ShacklePayload | undefined)?.marks ?? [];
}

export function defineShackle(def: ShackleDef): AbilityStatic {
    const { id, name, image, windupLabel, tooltip, numbers, stake: stakeDef, color, secondHeroAtHealth } = def;
    const { markRadius, windupSec, recoverSec, lengthPx, holdSec } = numbers;
    const strikeEnd = windupSec + STRIKE_SEC;
    const cooldownEnd = strikeEnd + recoverSec;

    const markShape = ({ x, y }: Point): StrikeShape => ({ kind: 'circle', x, y, r: markRadius });

    function beginShackle(engine: unknown, caster: Unit, targets: ResolvedTarget[], active: ActiveAbility): void {
        const eng = engine as AbilityEngineContext;
        const aimedAt = castTargetUnit({ allTargets: targets, engine: eng });
        active.castPayload = {
            marks: pickHeroes(eng, caster, aimedAt, secondHeroAtHealth).map(({ id: heroId, x, y }) => ({ heroId, x, y, loose: false })),
        } satisfies ShacklePayload;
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
    function snapShut({ caster, engine, abilityId, castPayload }: CastBehaviourTickContext, { hit }: ShapeStrikeResult): void {
        for (const mark of marksOf(castPayload)) {
            engine.addEffect(new Effect({
                x: mark.x,
                y: mark.y,
                duration: SNAP_EFFECT_SEC,
                effectType: SHACKLE_SNAP_EFFECT_TYPE,
                effectRadius: markRadius,
            }));
            const hero = hit.find((unit) => unit.id === mark.heroId);
            if (!hero?.isAlive() || !strikeShapesTouch([markShape(mark)], hero)) continue;
            const stake = raiseStake(engine, caster, hero, stakeDef);
            if (!stake) continue;
            chainUnit(engine, hero, {
                anchorUnitId: stake.id,
                sourceUnitId: caster.id,
                abilityId,
                lengthPx,
                startedAt: engine.gameTime,
                expiresAt: engine.gameTime + holdSec,
                dropsAnchor: true,
            });
        }
    }

    function renderShackle(
        gr: IAbilityPreviewGraphics,
        caster: Unit,
        active: ActiveAbility,
        gameTime: number,
        engine?: ActivePreviewEngineContext,
    ): void {
        const progress = getCastElapsedAt(active, gameTime) / windupSec;
        if (progress >= 1) return;
        for (const mark of marksOf(active.castPayload)) drawThrownChain(gr, caster, mark, markRadius, color, progress);
        renderShapeStrikeTelegraph(gr, caster, active, gameTime, engine);
    }

    return defineAbility({
        id,
        name,
        image,
        resourceCost: null,
        rechargeTurns: 0,
        maxUses: 1,
        prefireTime: windupSec,
        abilityTimings: [
            {
                id: 'windup',
                start: 0,
                end: windupSec,
                abilityPhase: AbilityPhase.Windup,
                tags: ['tracking'],
                timelineLabel: windupLabel,
                behaviour: CastBehaviours.ShapeStrike({
                    damage: 0,
                    shapes: followHeroes,
                    tracking: true,
                    beatsBlocks: true,
                    light: true,
                    color,
                }).withOnLand(snapShut),
            },
            { id: 'strike', start: windupSec, end: strikeEnd, abilityPhase: AbilityPhase.Active, doNotRefund: true },
            { id: 'cooldown', start: strikeEnd, end: cooldownEnd, abilityPhase: AbilityPhase.Cooldown },
        ],
        targets: [{ type: 'unit', label: 'Hero' }],
        windupMovement: 'stopped',
        windupMovementUntil: cooldownEnd,
        aiSettings: SCRIPTED_CAST,
        getRange: () => ({ minRange: 0, maxRange: SCRIPT_REACH_PX }),
        // It only binds: no damage from bonuses either, no injury, no beat held when it lands.
        damageModifierMultiplier: 0,
        injuryRatio: 0,
        hitImpact: { hitstopSeconds: 0 },
        getDamage: () => 0,
        beginActiveCast: beginShackle,
        renderActivePreview: renderShackle,
        getTooltipText: () => [tooltip],
    });
}
