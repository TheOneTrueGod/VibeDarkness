/**
 * The Jailor fight's effects: every effect def of `jailorEffects.ts`, the chain attacks and the bell from warning to
 * strike, and the cell rat's bite beside the rat at true size. The Wardens' versions of his attacks are here too.
 *
 * Nothing is redrawn here. Warnings come from the abilities' own preview code (and `PreviewRenderer`'s telegraph for
 * the bite), strikes from the abilities' own landing code, and the effects from their registered defs. The stage only
 * stands in for the battle: a few real units, a yard of 16 tiles and a list the effects are pushed to.
 */
import { useEffect, useRef, type ReactNode } from 'react';
import { Application, Assets, Container, Graphics, type Texture } from 'pixi.js';
import type { AbilityStatic } from '../../../../../games/minion_battles/abilities/Ability';
import type { AbilityEngineContext } from '../../../../../games/minion_battles/abilities/AbilityEngineContext';
import { getEffectiveCastBehaviours, normalizeAbilityTimingsToIntervals } from '../../../../../games/minion_battles/abilities/abilityTimings';
import { MeleeAttackBehaviour } from '../../../../../games/minion_battles/abilities/CastBehaviours/MeleeAttack';
import { ShapeStrikeBehaviour } from '../../../../../games/minion_battles/abilities/CastBehaviours/ShapeStrikeBehaviour';
import { InstantBehaviour } from '../../../../../games/minion_battles/abilities/CastBehaviours/InstantBehaviour';
import { resolveBehaviourTimingRef, type CastBehaviourTickContext } from '../../../../../games/minion_battles/abilities/castBehaviourTypes';
import type { StrikeShape } from '../../../../../games/minion_battles/abilities/strikeShapes';
import { ShackleAbility_1201 } from '../../../../../games/minion_battles/card_defs/12_enemy_warden/1201_Shackle/1201Ability';
import { SlamAbility_1202 } from '../../../../../games/minion_battles/card_defs/12_enemy_warden/1202_Slam/1202Ability';
import { ChainStripAbility_1203 } from '../../../../../games/minion_battles/card_defs/12_enemy_warden/1203_ChainStrip/1203Ability';
import { ChainFlickAbility_1204 } from '../../../../../games/minion_battles/card_defs/12_enemy_warden/1204_ChainFlick/1204Ability';
import { HeadShackleAbility_1206 } from '../../../../../games/minion_battles/card_defs/12_enemy_warden/1206_HeadShackle/1206Ability';
import { HeadSlamAbility_1207 } from '../../../../../games/minion_battles/card_defs/12_enemy_warden/1207_HeadSlam/1207Ability';
import { HeadStripAbility_1208 } from '../../../../../games/minion_battles/card_defs/12_enemy_warden/1208_HeadStrip/1208Ability';
import { HEAD_WARDEN_CHARACTER_ID, WARDEN_CHARACTER_ID, WARDEN_FLICK } from '../../../../../games/minion_battles/card_defs/12_enemy_warden/wardenConstants';
import {
    JAILOR_BELL_RINGS_VARIABLE,
    JAILOR_BELL_THIRD_VARIABLE,
} from '../../../../../games/minion_battles/card_defs/19_enemy_jailor/bell';
import { IronSlamAbility_1901 } from '../../../../../games/minion_battles/card_defs/19_enemy_jailor/1901_IronSlam/1901Ability';
import { ChainLaneAbility_1903 } from '../../../../../games/minion_battles/card_defs/19_enemy_jailor/1903_ChainLane/1903Ability';
import { ChainRingAbility_1904 } from '../../../../../games/minion_battles/card_defs/19_enemy_jailor/1904_ChainRing/1904Ability';
import { TwinLanesAbility_1905 } from '../../../../../games/minion_battles/card_defs/19_enemy_jailor/1905_TwinLanes/1905Ability';
import { DeadWeightAbility_1906 } from '../../../../../games/minion_battles/card_defs/19_enemy_jailor/1906_DeadWeight/1906Ability';
import { TheBellAbility_1908 } from '../../../../../games/minion_battles/card_defs/19_enemy_jailor/1908_TheBell/1908Ability';
import { CELL_RAT_BITE_AI_RANGE_PX, RatBiteAbility_1914 } from '../../../../../games/minion_battles/card_defs/19_enemy_jailor/1914_RatBite/1914Ability';
import {
    JAILOR_BELL,
    JAILOR_KEYS,
    JAILOR_RED,
    JAILOR_SHACKLE,
    YARD_SECTIONS,
} from '../../../../../games/minion_battles/card_defs/19_enemy_jailor/jailorConstants';
import { sliceMiddle } from '../../../../../games/minion_battles/game/arenas/areaSections';
import { CLOSING_AREA_DIRECTOR } from '../../../../../games/minion_battles/game/directors/closingArea/closingAreaDirector';
import { chainUnit } from '../../../../../games/minion_battles/game/chains/chainOps';
import { listLiveChains } from '../../../../../games/minion_battles/game/chains/chainGeometry';
import { createEffectVisual, effectDrawsUnderUnits, updateEffectVisual } from '../../../../../games/minion_battles/game/effect_defs';
import { CHAIN_SWING_EFFECT_TYPE, drawChainLinks, IRON_CHAIN_STYLE } from '../../../../../games/minion_battles/game/effect_defs/chainEffects';
import {
    BELL_TOLL_EFFECT_TYPE,
    CHAIN_BREAK_EFFECT_TYPE,
    IRON_STRIKE_EFFECT_TYPE,
    KEY_SWING_EFFECT_TYPE,
    POST_RISE_EFFECT_TYPE,
    RAT_BITE_EFFECT_TYPE,
    SHACKLE_SNAP_EFFECT_TYPE,
    TRIP_EFFECT_TYPE,
    type IronStrikeEffectData,
} from '../../../../../games/minion_battles/game/effect_defs/jailorEffects';
import type { IEffectRenderContext } from '../../../../../games/minion_battles/game/effect_defs/types';
import { Effect } from '../../../../../games/minion_battles/game/effects/Effect';
import { LabelledPreviewGraphics } from '../../../../../games/minion_battles/game/GameRenderer/renderers/labelledPreviewGraphics';
import { PreviewRenderer } from '../../../../../games/minion_battles/game/GameRenderer/renderers/PreviewRenderer';
import type { GameEngine } from '../../../../../games/minion_battles/game/GameEngine';
import type { ActiveAbility, ResolvedTarget } from '../../../../../games/minion_battles/game/types';
import type { Unit } from '../../../../../games/minion_battles/game/units/Unit';
import { renderUnit, syncUnitCharacterSpriteIfNeeded, type IUnitRenderContext } from '../../../../../games/minion_battles/game/units/unit_defs/unitDef';
import { UNIT_SPRITE_URLS } from '../../../../../games/minion_battles/game/units/unit_defs/unitSprites';
import { makeStageUnit } from '../../effectStage/EffectStage';
import { useNearViewport } from '../../effectStage/useNearViewport';
import { controlBoolean, controlNumber, controlString, type StorybookEntry } from '../storybookTypes';

const RAT_PX = 24;
/** The yard's lit stone, so that dust, shadows and skid marks can be judged. */
const FLOOR_COLOR = 0x45413a;
const EFFECT_RENDER_CONTEXT: IEffectRenderContext = { getEffectTexture: () => null };
/** A yard of 16 x 16 tiles round (0, 0), as the closing area director would hold it. */
const YARD_RECT = { x: -320, y: -320, w: 640, h: 640 };
const YARD_STATE = { area: { col: -8, row: -8, cols: 16, rows: 16 }, insetTiles: 0, closing: null };

// --- A stand-in for the battle ------------------------------------------------------

/** What the abilities' own code asks of the engine, on top of a few real units. */
function makeBattle(units: Unit[]) {
    const effects: Effect[] = [];
    const yard = { id: 'yard', def: CLOSING_AREA_DIRECTOR };
    let seed = 7;
    const engine = {
        units,
        gameTime: 0,
        battleVariables: {} as Record<string, number>,
        getUnit: (id: string) => units.find((u) => u.id === id),
        addEffect: (effect: Effect) => void effects.push(effect),
        generateRandomInteger: (min: number, max: number) => {
            seed = (seed * 48271) % 2147483647;
            return min + Math.floor((seed / 2147483647) * (max - min + 1));
        },
        directorManager: { list: () => [yard], get: () => yard, getState: () => YARD_STATE },
    };
    return { engine, effects, host: engine as unknown as AbilityEngineContext };
}

type Battle = ReturnType<typeof makeBattle>;

/** An effect pushed by the game's code, and when in the loop it starts. */
interface Cue {
    effect: Effect;
    at: number;
}

interface PreviewScene {
    units: Unit[];
    /** Length of one loop, in seconds. */
    period: number;
    cues: Cue[];
    /** How far a unit is drawn from its place at `t` seconds into the loop (a caster's lunge). */
    offset?(unit: Unit, t: number): { x: number; y: number } | null;
    /** The warning at `t` seconds into the loop. */
    warn?(gr: LabelledPreviewGraphics, t: number): void;
    /** Anything on the floor under the units: chains, a ruler, the yard's edge. */
    floor?(g: Graphics): void;
}

// --- Attacks ------------------------------------------------------------------------

/** The ability's `ShapeStrike`, and the payload key its preview reads it back from. */
function strikeOf(ability: AbilityStatic): { behaviour: ShapeStrikeBehaviour; key: string; end: number } {
    for (const interval of normalizeAbilityTimingsToIntervals(ability.abilityTimings)) {
        const entries = getEffectiveCastBehaviours(interval) ?? [];
        const i = entries.findIndex((entry) => entry.behaviour instanceof ShapeStrikeBehaviour);
        if (i >= 0) return { behaviour: entries[i]!.behaviour as ShapeStrikeBehaviour, key: `${interval.id}_${i}`, end: interval.end };
    }
    throw new Error(`${ability.id} has no ShapeStrike`);
}

/**
 * One cast of a strike ability: `shapes` come from the behaviour's own setup, the warning from the ability's own
 * preview and what lands from the behaviour's own landing code, with the hero counted as hit.
 */
function castScene(
    ability: AbilityStatic,
    battle: Battle,
    caster: Unit,
    hero: Unit,
    /** Skip the part of the cast before this (the bell's walk). */
    from = 0,
): PreviewScene {
    const { behaviour, key, end } = strikeOf(ability);
    const payloads: Record<string, unknown> = {};
    const targets: ResolvedTarget[] = [{ type: 'unit', unitId: hero.id }];
    const active = { abilityId: ability.id, startTime: 0, targets, castBehaviourPayloads: payloads } as unknown as ActiveAbility;
    ability.beginActiveCast?.(battle.host, caster, targets, active);
    const ctx = {
        caster,
        engine: battle.host,
        abilityId: ability.id,
        allTargets: targets,
        castPayload: active.castPayload,
        setBehaviourPayload: (payload: unknown) => {
            payloads[key] = payload;
        },
    } as unknown as CastBehaviourTickContext;
    behaviour.onSetup(ctx);
    const shapes = (payloads[key] as { shapes: StrikeShape[] }).shapes;
    const at = end - from;
    // What leaves his hand on the way to the mark, each at its own moment of the windup.
    caster.activeAbilities = [active];
    const cues: Cue[] = [];
    const collect = (when: number) => cues.push(...battle.effects.splice(0).map((effect) => ({ effect, at: when })));
    for (const interval of normalizeAbilityTimingsToIntervals(ability.abilityTimings)) {
        for (const entry of getEffectiveCastBehaviours(interval) ?? []) {
            if (!(entry.behaviour instanceof InstantBehaviour) || interval.end > end) continue;
            entry.behaviour.onTick({ ...ctx, isFirstTick: true, isLastTick: true });
            collect(resolveBehaviourTimingRef(entry.timingStart, interval.start, interval.end) - from);
        }
    }
    behaviour['_onLand']?.(ctx, { shapes, aims: [], hit: [hero], touched: [hero] });
    collect(at);
    caster.activeAbilities = [];
    return {
        units: battle.engine.units,
        period: at + 1.6,
        cues,
        offset: (unit, t) =>
            (unit === caster && ability.getCasterRenderOffset?.(caster, active, t + from, { gameTime: t + from })) || null,
        warn: (gr, t) => {
            if (t < at) ability.renderActivePreview?.(gr, caster, active, t + from, battle.host);
        },
        floor: (g) => {
            g.rect(YARD_RECT.x, YARD_RECT.y, YARD_RECT.w, YARD_RECT.h);
            g.stroke({ color: 0x6b6b75, width: 3 });
            for (const chain of listLiveChains(battle.engine)) {
                drawChainLinks(g, chain.ax, chain.ay, chain.bx, chain.by, IRON_CHAIN_STYLE);
            }
        },
    };
}

const jailorAt = (x: number, y: number) => makeStageUnit('jailor', 'jailor', 'ai', 'enemy', x, y);
const wardenAt = (x: number, y: number, characterId = WARDEN_CHARACTER_ID) => makeStageUnit('warden', characterId, 'ai', 'enemy', x, y);
const heroAt = (id: string, x: number, y: number) => makeStageUnit(id, 'player', id, 'player', x, y);

/** A stake at (x, y) with `hero` chained to it. */
function stakeFor(battle: Battle, hero: Unit, x: number, y: number): void {
    const stake = makeStageUnit(`stake-${hero.id}`, 'gaol_stake', 'ai', 'enemy', x, y);
    battle.engine.units.push(stake);
    chainUnit(battle.host, hero, {
        anchorUnitId: stake.id,
        sourceUnitId: 'jailor',
        abilityId: 'storybook',
        lengthPx: JAILOR_SHACKLE.lengthPx,
        startedAt: 0,
        expiresAt: null,
        dropsAnchor: true,
    });
}

function chainedScene(ability: AbilityStatic, heroes: 1 | 2): PreviewScene {
    const caster = jailorAt(-200, -90);
    const hero = heroAt('p1', 110, 40);
    const battle = makeBattle([caster, hero]);
    stakeFor(battle, hero, 30, 20);
    if (heroes === 2) {
        const second = heroAt('p2', -60, 170);
        battle.engine.units.push(second);
        stakeFor(battle, second, -130, 130);
    }
    return castScene(ability, battle, caster, hero);
}

function slamScene(): PreviewScene {
    const caster = jailorAt(-130, -30);
    const hero = heroAt('p1', 60, 20);
    return castScene(IronSlamAbility_1901, makeBattle([caster, hero]), caster, hero);
}

function wardenScene(ability: AbilityStatic, characterId = WARDEN_CHARACTER_ID): PreviewScene {
    const caster = wardenAt(-130, -30, characterId);
    const shackle = ability === ShackleAbility_1201 || ability === HeadShackleAbility_1206;
    const close = ability === ChainFlickAbility_1204;
    const hero = close ? heroAt('p1', -80, -10) : heroAt('p1', 60, 20);
    const battle = makeBattle([caster, hero]);
    if (!close && !shackle) stakeFor(battle, hero, 20, 60);
    return castScene(ability, battle, caster, hero);
}

function bellScene(): PreviewScene {
    const caster = jailorAt(0, 0);
    const toll = { third: 1, rings: 'near' as const };
    // In the middle of the first safe ring round from his feet, halfway across the safe third.
    const angle = sliceMiddle(YARD_SECTIONS, toll.third);
    const r = (JAILOR_BELL.ringEdgesPx[1] + JAILOR_BELL.ringEdgesPx[2]) / 2;
    const hero = heroAt('p1', Math.cos(angle) * r, Math.sin(angle) * r);
    const battle = makeBattle([caster, hero]);
    // What the cast's first window decides; `bellShapes` is read back from these.
    battle.engine.battleVariables[JAILOR_BELL_THIRD_VARIABLE] = toll.third + 1;
    battle.engine.battleVariables[JAILOR_BELL_RINGS_VARIABLE] = 1;
    return castScene(TheBellAbility_1908, battle, caster, hero, JAILOR_BELL.walkSec);
}

interface AttackCard {
    id: string;
    name: string;
    note: string;
    /** World px to screen px at `zoom` 1. */
    fit: number;
    build: () => PreviewScene;
}

const ATTACKS: readonly AttackCard[] = [
    { id: 'lane', name: 'Chain Lane', note: 'from him through the stake to the bars', fit: 0.325, build: () => chainedScene(ChainLaneAbility_1903, 1) },
    { id: 'ring', name: 'Chain Ring', note: 'safe beside the stake', fit: 0.325, build: () => chainedScene(ChainRingAbility_1904, 1) },
    { id: 'twin', name: 'Twin Lanes', note: 'safe between them', fit: 0.325, build: () => chainedScene(TwinLanesAbility_1905, 1) },
    { id: 'weight', name: 'Dead Weight', note: 'two chained heroes', fit: 0.325, build: () => chainedScene(DeadWeightAbility_1906, 2) },
    { id: 'slam', name: 'Iron Slam', note: 'the plain circle', fit: 0.325, build: slamScene },
    { id: 'bell', name: 'The Bell', note: 'walk left out; lines, then marks, then the toll. The hero stands on the outlined floor', fit: 0.3, build: bellScene },
    { id: 'warden_strip', name: 'Iron Warden: Chain Strip', note: 'in a battle it ends at the first wall or pillar', fit: 0.325, build: () => wardenScene(ChainStripAbility_1203) },
    { id: 'warden_slam', name: 'Iron Warden: Slam', note: 'on the hero, chained or not', fit: 0.325, build: () => wardenScene(SlamAbility_1202) },
    { id: 'warden_shackle', name: 'Iron Warden: Shackle', note: 'the mark follows the hero; the stake it brings up is left out', fit: 0.325, build: () => wardenScene(ShackleAbility_1201) },
    { id: 'warden_flick', name: 'Iron Warden: Chain Flick', note: 'light, on whoever stays beside him', fit: 0.325, build: () => wardenScene(ChainFlickAbility_1204) },
    { id: 'head_warden_strip', name: 'Head Warden: Chain Strip', note: 'twice a round', fit: 0.325, build: () => wardenScene(HeadStripAbility_1208, HEAD_WARDEN_CHARACTER_ID) },
    { id: 'head_warden_slam', name: 'Head Warden: Slam', note: "wider than the Iron Warden's", fit: 0.325, build: () => wardenScene(HeadSlamAbility_1207, HEAD_WARDEN_CHARACTER_ID) },
    { id: 'head_warden_shackle', name: 'Head Warden: Shackle', note: 'the same mark, a longer chain', fit: 0.325, build: () => wardenScene(HeadShackleAbility_1206, HEAD_WARDEN_CHARACTER_ID) },
];

// --- Effects on their own -----------------------------------------------------------

const SLAM_SHAPES: StrikeShape[] = [{ kind: 'circle', x: -40, y: 0, r: 55 }, { kind: 'lane', x0: 20, y0: 50, x1: 90, y1: -50, width: 40 }];

interface EffectCard {
    type: string;
    note: string;
    /** World px to screen px at `zoom` 1. */
    fit?: number;
    unit?: 'player' | 'jailor' | 'warden';
    effect: () => Effect;
}

const EFFECTS: readonly EffectCard[] = [
    {
        type: SHACKLE_SNAP_EFFECT_TYPE,
        note: 'the shackle closing round a hero',
        unit: 'player',
        effect: () => new Effect({ x: 0, y: 0, duration: 0.45, effectType: SHACKLE_SNAP_EFFECT_TYPE, effectRadius: JAILOR_SHACKLE.markRadius }),
    },
    {
        type: CHAIN_BREAK_EFFECT_TYPE,
        note: 'halfway along a chain',
        effect: () => new Effect({ x: 0, y: 0, duration: 0.7, effectType: CHAIN_BREAK_EFFECT_TYPE }),
    },
    {
        type: IRON_STRIKE_EFFECT_TYPE,
        note: 'follows the shapes it is given (a circle and a lane)',
        effect: () => {
            const data: IronStrikeEffectData = { shapes: SLAM_SHAPES, color: JAILOR_RED, seed: 3 };
            return new Effect({ x: -40, y: 0, duration: 0.55, effectType: IRON_STRIKE_EFFECT_TYPE, effectData: { ...data } });
        },
    },
    {
        type: BELL_TOLL_EFFECT_TYPE,
        note: 'rolls out to half the yard',
        fit: 0.2,
        unit: 'jailor',
        effect: () => new Effect({ x: 0, y: 0, duration: 1.1, effectType: BELL_TOLL_EFFECT_TYPE, effectRadius: YARD_RECT.w / 2 }),
    },
    {
        type: KEY_SWING_EFFECT_TYPE,
        note: 'at the reach of the Key Ring',
        fit: 0.6,
        unit: 'jailor',
        effect: () => new Effect({ x: 0, y: 0, duration: 0.35, effectType: KEY_SWING_EFFECT_TYPE, effectRadius: JAILOR_KEYS.radius }),
    },
    {
        type: CHAIN_SWING_EFFECT_TYPE,
        note: "at the reach of the Iron Warden's flick",
        fit: 0.6,
        unit: 'warden',
        effect: () => new Effect({ x: 0, y: 0, duration: 0.35, effectType: CHAIN_SWING_EFFECT_TYPE, effectRadius: WARDEN_FLICK.radius }),
    },
    {
        type: TRIP_EFFECT_TYPE,
        note: 'he was running to the right',
        unit: 'jailor',
        effect: () => new Effect({ x: 0, y: 0, duration: 0.8, effectType: TRIP_EFFECT_TYPE, effectData: { angle: 0, seed: 5 } }),
    },
    {
        type: POST_RISE_EFFECT_TYPE,
        note: 'on the middle of a tile',
        effect: () => new Effect({ x: 0, y: 0, duration: 0.7, effectType: POST_RISE_EFFECT_TYPE, effectData: { seed: 5 } }),
    },
    {
        type: RAT_BITE_EFFECT_TYPE,
        note: 'the teeth alone; see the bite card for its size',
        fit: 2,
        effect: () => new Effect({ x: 0, y: 0, duration: 0.28, effectType: RAT_BITE_EFFECT_TYPE, effectRadius: 10, effectData: { angle: 0 } }),
    },
];

function effectScene(card: EffectCard): PreviewScene {
    const at0 = { jailor: () => jailorAt(0, 0), warden: () => wardenAt(0, 0), player: () => heroAt('p1', 0, 0) };
    const units = card.unit ? [at0[card.unit]()] : [];
    const effect = card.effect();
    return { units, period: effect.duration + 0.6, cues: [{ effect, at: 0.1 }] };
}

// --- The rat's bite -----------------------------------------------------------------

const BITE_PREFIRE = RatBiteAbility_1914.prefireTime;
const ratAt = (x: number, y: number) => makeStageUnit('rat', 'cell_rat', 'ai', 'enemy', x, y);

/** The warning of a basic attack is `PreviewRenderer`'s own declarative telegraph; it is private there. */
function drawBiteWarning(gr: LabelledPreviewGraphics, rat: Unit, x: number, y: number, elapsed: number): void {
    const active = {
        abilityId: RatBiteAbility_1914.id,
        startTime: 0,
        castPayload: { telegraphTargetX: x, telegraphTargetY: y },
    } as unknown as ActiveAbility;
    PreviewRenderer.prototype['renderTelegraphPreview'](
        gr,
        RatBiteAbility_1914,
        RatBiteAbility_1914.telegraph!,
        rat,
        active,
        elapsed,
        {} as GameEngine,
    );
}

/** The hit effect as the ability's own strike spawns it, on a victim at (x, y). */
function biteEffect(rat: Unit, x: number, y: number): Effect {
    const strike = normalizeAbilityTimingsToIntervals(RatBiteAbility_1914.abilityTimings)
        .flatMap((interval) => getEffectiveCastBehaviours(interval) ?? [])
        .find((entry) => entry.behaviour instanceof MeleeAttackBehaviour);
    let spawned: Effect | undefined;
    const ctx = { caster: rat, engine: { addEffect: (e: Effect) => (spawned = e) } } as unknown as CastBehaviourTickContext;
    (strike!.behaviour as MeleeAttackBehaviour)['impactVFXCallback']!(ctx, [], x, y);
    return spawned!;
}

/** A bar exactly as wide as the rat, with end ticks. */
function drawRuler(g: Graphics, x: number, y: number): void {
    const half = RAT_PX / 2;
    g.rect(x - half, y - 0.5, RAT_PX, 1);
    g.rect(x - half, y - 3, 0.75, 6);
    g.rect(x + half - 0.75, y - 3, 0.75, 6);
    g.fill({ color: 0xffffff });
}

/** Faint lines down from the two sides of the rat's width, to hold a drawing against. */
function drawGuides(g: Graphics, x: number, top: number, bottom: number): void {
    for (const side of [-RAT_PX / 2, RAT_PX / 2]) {
        g.rect(x + side - 0.25, top, 0.5, bottom - top);
    }
    g.fill({ color: 0xffffff, alpha: 0.25 });
}

/** A rat biting a hero from the range its AI bites at, over and over. */
function liveBiteScene(): PreviewScene {
    const rat = ratAt(0, 0);
    const hero = heroAt('p1', CELL_RAT_BITE_AI_RANGE_PX, 0);
    return {
        units: [rat, hero],
        period: BITE_PREFIRE + 0.9,
        cues: [{ effect: biteEffect(rat, hero.x, hero.y), at: BITE_PREFIRE + 0.05 }],
        warn: (gr, t) => drawBiteWarning(gr, rat, hero.x, hero.y, t),
        floor: (g) => {
            drawRuler(g, rat.x, 28);
            drawRuler(g, hero.x, 28);
        },
    };
}

const STILL_STEP = 34;
const STILLS = ['the rat', 'warning circle at its widest', 'teeth open', 'teeth shut'] as const;

/** The rat and the widest moments of its bite, standing still in a row. */
function stillBiteScene(): PreviewScene {
    const xs = STILLS.map((_, i) => (i - (STILLS.length - 1) / 2) * STILL_STEP);
    const rat = ratAt(xs[0]!, 0);
    // The loop's clock is ignored: each effect is held at one moment of its life.
    const held = (x: number, elapsed: number) => ({ effect: biteEffect(rat, x, 0), at: -elapsed, held: true });
    return {
        units: [rat],
        period: 0,
        cues: [held(xs[2]!, 0.001), held(xs[3]!, 0.13)],
        // Aimed from the spot itself, so the line to the rat has no length and only the circle shows.
        warn: (gr) => drawBiteWarning(gr, ratAt(xs[1]!, 0), xs[1]!, 0, 0),
        floor: (g) => {
            for (const x of xs) {
                drawGuides(g, x, -18, 24);
                drawRuler(g, x, 20);
            }
        },
    };
}

// --- The stage ----------------------------------------------------------------------

interface Clock {
    paused: boolean;
    /** Percent of the loop shown while paused. */
    at: number;
}

/** A Pixi canvas playing one scene in a loop, layered as in battle: floor, ground effects, units, effects, warnings. */
function PreviewStage({
    build,
    width,
    height,
    scale,
    centreX = 0,
    clock,
}: {
    build: () => PreviewScene;
    width: number;
    height: number;
    scale: number;
    centreX?: number;
    clock: Clock;
}) {
    const hostRef = useRef<HTMLDivElement>(null);
    const argsRef = useRef({ build, clock });
    argsRef.current = { build, clock };
    const live = useNearViewport(hostRef, '300px 0px');

    useEffect(() => {
        const host = hostRef.current;
        if (!host || !live) return;
        const canvas = document.createElement('canvas');
        canvas.style.display = 'block';
        canvas.style.borderRadius = '6px';
        host.appendChild(canvas);
        const app = new Application();
        let cancelled = false;
        let rafId = 0;

        void app
            .init({
                canvas,
                width,
                height,
                background: FLOOR_COLOR,
                antialias: true,
                resolution: window.devicePixelRatio || 1,
                autoDensity: true,
                autoStart: false,
            })
            .then(() => {
                if (cancelled) {
                    app.destroy();
                    canvas.remove();
                    return;
                }
                const scene = argsRef.current.build();
                const textures = new Map<string, Texture>();
                for (const key of ['jailor', 'iron_warden', 'head_warden', 'cell_rat', 'gaol_stake'] as const) {
                    void Assets.load(UNIT_SPRITE_URLS[key]).then((texture) => textures.set(key, texture as Texture));
                }
                const unitContext: IUnitRenderContext = {
                    localTeamId: 'player',
                    getCharacterTexture: (id) => textures.get(id) ?? null,
                    getPlayerPortraitTexture: () => null,
                };

                const world = new Container();
                world.scale.set(scale);
                world.position.set(width / 2 - centreX * scale, height / 2);
                const floor = new Graphics();
                const under = new Container();
                const unitLayer = new Container();
                const over = new Container();
                const warning = new Graphics();
                world.addChild(floor, under, unitLayer, over, warning);
                app.stage.addChild(world);
                const pen = new LabelledPreviewGraphics(warning);
                scene.floor?.(floor);
                const units = scene.units.map((unit) => {
                    const visual = renderUnit(unit, unitContext);
                    visual.position.set(unit.x, unit.y);
                    unitLayer.addChild(visual);
                    return { unit, visual };
                });
                const cues = scene.cues.map((cue) => {
                    const visual = createEffectVisual(cue.effect, EFFECT_RENDER_CONTEXT);
                    visual.position.set(cue.effect.x, cue.effect.y);
                    (effectDrawsUnderUnits(cue.effect.effectType) ? under : over).addChild(visual);
                    return { ...cue, visual };
                });

                const start = performance.now();
                const loop = (now: number) => {
                    if (cancelled) return;
                    const { paused, at } = argsRef.current.clock;
                    const t =
                        scene.period <= 0
                            ? 0
                            : paused
                              ? (at / 100) * scene.period
                              : ((now - start) / 1000) % scene.period;
                    for (const { unit, visual } of units) {
                        syncUnitCharacterSpriteIfNeeded(visual, unit, unitContext);
                        const { x, y } = scene.offset?.(unit, t) ?? { x: 0, y: 0 };
                        visual.position.set(unit.x + x, unit.y + y);
                    }
                    pen.clear();
                    scene.warn?.(pen, t);
                    for (const cue of cues) {
                        const elapsed = t - cue.at;
                        cue.visual.visible = elapsed >= 0 && elapsed < cue.effect.duration;
                        if (!cue.visual.visible) continue;
                        cue.effect.elapsed = elapsed;
                        updateEffectVisual(cue.visual, cue.effect, EFFECT_RENDER_CONTEXT);
                    }
                    app.render();
                    rafId = requestAnimationFrame(loop);
                };
                rafId = requestAnimationFrame(loop);
            });

        return () => {
            cancelled = true;
            cancelAnimationFrame(rafId);
            if (app.renderer) app.destroy();
            canvas.remove();
        };
    }, [live, width, height, scale, centreX]);

    return <div ref={hostRef} style={{ width, minHeight: height }} />;
}

// --- The page -----------------------------------------------------------------------

function Card({ title, note, children }: { title: string; note: string; children: ReactNode }) {
    return (
        <section className="flex flex-col gap-2 rounded-lg border border-gray-700 bg-gray-800/60 p-3">
            <h3 className="text-sm font-semibold text-gray-100">
                {title} <span className="font-normal text-gray-400">{note}</span>
            </h3>
            {children}
        </section>
    );
}

/** The bite card: true size first, then magnified. */
function RatBiteCard({ zoom, clock }: { zoom: number; clock: Clock }) {
    const sizes = [1, zoom * 2];
    return (
        <Card title="Rat Bite beside its rat" note={`each white ruler is ${RAT_PX} px, the rat's width`}>
            {sizes.map((scale) => (
                <div key={scale} className="flex flex-col gap-1">
                    <span className="text-xs text-gray-400">{scale === 1 ? 'True size (1×)' : `${scale}×`}</span>
                    <div className="flex flex-wrap items-end gap-3">
                        <PreviewStage build={stillBiteScene} width={STILL_STEP * STILLS.length * scale} height={56 * scale} scale={scale} clock={clock} />
                        <PreviewStage
                            build={liveBiteScene}
                            width={110 * scale}
                            height={72 * scale}
                            scale={scale}
                            centreX={CELL_RAT_BITE_AI_RANGE_PX / 2}
                            clock={clock}
                        />
                    </div>
                </div>
            ))}
            <span className="text-xs text-gray-400">
                Left to right: {STILLS.join(', ')}. The last picture plays the whole bite from the range the rat bites at,
                with the line the battle draws from the attacker to its mark.
            </span>
        </Card>
    );
}

export const JAILOR_EFFECTS_STORY: StorybookEntry = {
    id: 'jailor-effects',
    name: 'Jailor Effects',
    description: "The Jailor fight's warnings, strikes and effects, the Wardens' attacks, and the cell rat's bite beside the rat.",
    controls: [
        {
            kind: 'select',
            id: 'effect',
            label: 'Effect',
            options: [
                { value: 'all', label: 'Everything' },
                { value: 'bite', label: 'Rat bite beside the rat' },
                ...ATTACKS.map((a) => ({ value: a.id, label: `Attack: ${a.name}` })),
                ...EFFECTS.map((e) => ({ value: e.type, label: `Effect: ${e.type}` })),
            ],
            defaultValue: 'all',
        },
        { kind: 'range', id: 'zoom', label: 'Zoom', min: 1, max: 4, step: 0.5, defaultValue: 2, unit: '×' },
        { kind: 'toggle', id: 'paused', label: 'Paused', defaultValue: false },
        { kind: 'range', id: 'at', label: 'Paused at', min: 0, max: 99, defaultValue: 50, unit: '%' },
    ],
    render: (values) => {
        const only = controlString(values, 'effect');
        const zoom = controlNumber(values, 'zoom');
        const clock: Clock = { paused: controlBoolean(values, 'paused'), at: controlNumber(values, 'at') };
        const shows = (id: string) => only === 'all' || only === id;
        const attacks = ATTACKS.filter((a) => shows(a.id));
        const effects = EFFECTS.filter((e) => shows(e.type));
        return (
            <div className="flex flex-col gap-4">
                {shows('bite') && <RatBiteCard zoom={zoom} clock={clock} />}
                {attacks.length > 0 && (
                    <div className="flex flex-wrap gap-3">
                        {attacks.map((attack) => (
                            <Card key={attack.id} title={attack.name} note="">
                                <PreviewStage build={attack.build} width={400} height={400} scale={attack.fit * zoom} clock={clock} />
                                <span className="max-w-[400px] text-xs text-gray-400">{attack.note}</span>
                            </Card>
                        ))}
                    </div>
                )}
                {effects.length > 0 && (
                    <div className="flex flex-wrap gap-3">
                        {effects.map((card) => (
                            <Card key={card.type} title={card.type} note="">
                                <PreviewStage build={() => effectScene(card)} width={300} height={300} scale={(card.fit ?? 1) * zoom} clock={clock} />
                                <span className="max-w-[300px] text-xs text-gray-400">{card.note}</span>
                            </Card>
                        ))}
                    </div>
                )}
            </div>
        );
    },
};
