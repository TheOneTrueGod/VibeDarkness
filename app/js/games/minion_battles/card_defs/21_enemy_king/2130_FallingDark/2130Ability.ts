/**
 * Falling Dark (2130 to 2133) - lumps of darkness thrown high. They land hard and leave the floor dark.
 * - 2130: one onto every living hero, and one more where somebody is walking to.
 * - 2131 and the smaller 2132 burst into light shots. One goes over the head of every hero and one more over his target's,
 *   and they come down a few tiles behind them, well apart. One shot of each is aimed, so it is the shots that matter.
 * - 2133 is a barrage of plain ones all round the chandelier. Each shakes sparks out of it, and the last one lands on it
 *   and breaks it.
 */

import type { AbilityStatic, IAbilityPreviewGraphics } from '../../../abilities/Ability';
import { barrageMarks, defineMarkedBarrage, type BarrageBlow } from '../../../abilities/archetypes/defineMarkedBarrage';
import { defineMarkedStrike } from '../../../abilities/archetypes/defineMarkedStrike';
import type { CastBehaviourBaseContext, CastBehaviourTickContext } from '../../../abilities/castBehaviourTypes';
import type { ShapeStrikeResult } from '../../../abilities/CastBehaviours/ShapeStrikeBehaviour';
import { fireShotRing } from '../../../abilities/shotRing';
import { spotBeyond } from '../../../abilities/spotBeyond';
import { strikeShapeCentre, type Point, type StrikeShape } from '../../../abilities/strikeShapes';
import { walkAheadSpot } from '../../../abilities/walkAhead';
import { getLightPaths } from '../../../game/arenas/lightPathView';
import { getBattleVariable, setBattleVariable } from '../../../game/battleVariables';
import type { EngineContext } from '../../../game/EngineContext';
import { DARK_SHARD_PROJECTILE_TYPE } from '../../../game/projectiles/projectile_defs/darkShardDef';
import { GATHER_LIGHT_TILE_DARKNESS } from '../../08_light_core/0804_GatherLight/0804Constants';
import { castTargetUnit, livingHeroes, SCRIPTED_CAST } from '../../gaolerAttacks/aim';
import {
    DARK_BURST,
    DARK_BURST_ID,
    KING_ALTAR_AWAKE_VARIABLE,
    KING_BARRAGE,
    KING_BARRAGE_ID,
    KING_BIG_DAMAGE,
    KING_BODY_SHARE,
    KING_BURSTING_DARK_ID,
    KING_CHANDELIER_HITS_VARIABLE,
    KING_CHANDELIER_ID,
    KING_FALLING_DARK,
    KING_FALLING_DARK_ID,
    KING_LATE_FALLING_DARK_ID,
    KING_RED,
    KING_VIOLET,
    KING_VOID,
} from '../kingConstants';
import { crackFloor } from '../kingMarks';

/** Draw with a wide span: the engine generator's low bits repeat, so a small range would cycle (see abilityRotation). */
const RNG_SPAN = 0x40000000;
/** How high a lump flies, as a share of how far, and at least (px). Drawing only. */
const ARC = { share: 0.45, atLeastPx: 90 } as const;
const LUMP_RADIUS_PX = 11;

const image = (sparks: string): string => `<svg width="64" height="64" xmlns="http://www.w3.org/2000/svg">
  <circle cx="32" cy="32" r="30" fill="#0d0719"/>
  <ellipse cx="32" cy="48" rx="21" ry="8" fill="#e0445a" fill-opacity="0.3" stroke="#e0445a" stroke-width="2.5"/>
  <path d="M10 12 Q28 4 32 22" stroke="#b18cff" stroke-width="2" fill="none" opacity="0.5" stroke-linecap="round"/>
  <circle cx="32" cy="30" r="11" fill="#1e1033" stroke="#b18cff" stroke-width="2.5"/>
  ${sparks}
</svg>`;
const SPARKS = '<path d="M14 40 L8 36 M50 40 L56 36 M20 57 L16 61 M44 57 L48 61" stroke="#b18cff" stroke-width="2.5" stroke-linecap="round"/>';

/** Where somebody walking will be in a moment: the target of the cast if it walks, else the first hero who does. */
function leadSpot(ctx: CastBehaviourBaseContext, heroes: ReturnType<typeof livingHeroes>): Point | null {
    const target = castTargetUnit(ctx);
    for (const hero of target?.isAlive() ? [target, ...heroes] : heroes) {
        const spot = walkAheadSpot(ctx.engine as EngineContext, hero, KING_FALLING_DARK.leadSec);
        if (spot) return spot;
    }
    return null;
}

/** 0 up to 1. */
const draw = (engine: Pick<EngineContext, 'generateRandomInteger'>): number => engine.generateRandomInteger(0, RNG_SPAN - 1) / RNG_SPAN;

/** On the heroes, and ahead of one who walks. */
function marksOn(r: number): (ctx: CastBehaviourBaseContext) => StrikeShape[] {
    return (ctx) => {
        const heroes = livingHeroes(ctx.engine, ctx.caster);
        const lead = leadSpot(ctx, heroes);
        return [...heroes, ...(lead ? [lead] : [])].map(({ x, y }) => ({ kind: 'circle', x, y, r }));
    };
}

/** Behind every hero as he sees them, and a second one behind his target, on its other side. */
function marksBeyond(r: number): (ctx: CastBehaviourBaseContext) => StrikeShape[] {
    const { turn, ...beyond } = KING_FALLING_DARK.beyond;
    return (ctx) => {
        const engine = ctx.engine as EngineContext;
        const heroes = livingHeroes(engine, ctx.caster);
        const target = heroes.find((hero) => hero === castTargetUnit(ctx)) ?? heroes[0];
        if (!target) return [];
        const spots: Point[] = [];
        const throwOver = (hero: Point, side: number): void => {
            const want = {
                turn: side * (turn.from + (turn.to - turn.from) * draw(engine)),
                distancePx: beyond.nearPx + (beyond.farPx - beyond.nearPx) * draw(engine),
            };
            spots.push(spotBeyond(engine.terrainManager, ctx.caster, hero, want, beyond, spots));
        };
        const side = draw(engine) < 0.5 ? 1 : -1;
        throwOver(target, side);
        throwOver(target, -side);
        for (const hero of heroes) if (hero !== target) throwOver(hero, draw(engine) < 0.5 ? 1 : -1);
        return spots.map(({ x, y }) => ({ kind: 'circle', x, y, r }));
    };
}

/** Every lump on its way from him to its mark, landing as the warning ends. */
export function drawLumps(gr: IAbilityPreviewGraphics, from: Point, shapes: readonly StrikeShape[], progress: number): void {
    for (const shape of shapes) {
        const to = strikeShapeCentre(shape);
        const height = Math.max(ARC.atLeastPx, Math.hypot(to.x - from.x, to.y - from.y) * ARC.share);
        const x = from.x + (to.x - from.x) * progress;
        const y = from.y + (to.y - from.y) * progress - 4 * height * progress * (1 - progress);
        gr.circle(x, y, LUMP_RADIUS_PX);
        gr.fill({ color: KING_VOID, alpha: 0.95 });
        gr.circle(x, y, LUMP_RADIUS_PX);
        gr.stroke({ color: KING_VIOLET, width: 2.5, alpha: 0.9 });
    }
}

/**
 * Each lump bursts into a ring of shots, one of them straight at the nearest hero. They fly past whoever the lumps
 * struck: the blow is enough, and they would all start inside that hero.
 */
function burst({ engine, caster }: CastBehaviourTickContext, { shapes, touched }: ShapeStrikeResult, count: number): void {
    if (count === 0) return;
    const heroes = livingHeroes(engine, caster).filter((hero) => !touched.includes(hero));
    for (const shape of shapes) {
        const from = strikeShapeCentre(shape);
        const far = (hero: Point): number => Math.hypot(hero.x - from.x, hero.y - from.y);
        const [near] = [...heroes].sort((a, b) => far(a) - far(b));
        const rotation = near ? Math.atan2(near.y - from.y, near.x - from.x) : draw(engine) * Math.PI * 2;
        fireShotRing(engine, caster, from, { count, rotation }, {
            type: DARK_SHARD_PROJECTILE_TYPE,
            abilityId: DARK_BURST_ID,
            ...DARK_BURST,
        }, touched);
    }
}

function defineFallingDark(id: string, name: string, radius: number, shots = 0): AbilityStatic {
    const { windupSec, recoverSec, darkSec, darkRimPx } = KING_FALLING_DARK;
    return defineMarkedStrike({
        id,
        name,
        image: image(shots > 0 ? SPARKS : ''),
        tooltip: [
            `Throws darkness high ${shots > 0 ? 'over every hero, to land behind them' : 'at every hero, and at where somebody is walking to'}: {${KING_BIG_DAMAGE}} damage where it lands`,
            `No light reaches that floor for {${darkSec}} seconds, and a thin dark stays behind`,
            ...(shots > 0 ? [`Each one bursts into ${shots} shots, one of them aimed: {${DARK_BURST.damage}} damage to whoever they hit`] : []),
        ],
        windupLabel: 'Darkness thrown high',
        timing: { windupSec, recoverSec },
        strike: { damage: KING_BIG_DAMAGE, color: KING_RED, bodyShare: KING_BODY_SHARE, shapes: shots > 0 ? marksBeyond(radius) : marksOn(radius) },
        aiSettings: SCRIPTED_CAST,
        leavesDark: { pitchDarkSec: darkSec, tileDarkness: GATHER_LIGHT_TILE_DARKNESS, rimPx: darkRimPx },
        onLand: (ctx, result) => {
            crackFloor(ctx, result);
            burst(ctx, result, shots);
        },
        drawOver: drawLumps,
        warningSeenInDark: true,
    });
}

const { radius, burst: SHOTS, late } = KING_FALLING_DARK;
export const FallingDarkAbility_2130 = defineFallingDark(KING_FALLING_DARK_ID, 'Falling Dark', radius);
export const BurstingDarkAbility_2131 = defineFallingDark(KING_BURSTING_DARK_ID, 'Bursting Dark', radius, SHOTS);
export const LateFallingDarkAbility_2132 = defineFallingDark(KING_LATE_FALLING_DARK_ID, 'Bursting Dark', late.radius, late.burst);

// --- The barrage ---------------------------------------------------------------------------

/** Every lump shakes sparks out of it (`directors/lightPath`, `sparks`). */
function shakeChandelier(ctx: CastBehaviourTickContext, result: ShapeStrikeResult): void {
    crackFloor(ctx, result);
    setBattleVariable(ctx.engine, KING_CHANDELIER_HITS_VARIABLE, getBattleVariable(ctx.engine, KING_CHANDELIER_HITS_VARIABLE) + 1);
}

/** The chandelier. Without one, whoever he is nearest to. */
function barrageCentre({ engine, caster }: CastBehaviourBaseContext): Point {
    const away = (at: Point): number => Math.hypot(at.x - caster.x, at.y - caster.y);
    return (
        getLightPaths(engine).find(({ id }) => id === KING_CHANDELIER_ID) ??
        [...livingHeroes(engine, caster)].sort((a, b) => away(a) - away(b))[0] ??
        caster
    );
}

/** Lump `index`, so many places on from the first one. That one comes down on any side. */
function barrageLump(index: number): (ctx: CastBehaviourBaseContext) => StrikeShape[] {
    const { lumps, step, awayPx, radius: r } = KING_BARRAGE;
    return (ctx) => {
        const centre = barrageCentre(ctx);
        const [first] = barrageMarks(ctx.caster.activeAbilities.find((a) => a.abilityId === ctx.abilityId), 0);
        const from = index > 0 && first ? strikeShapeCentre(first) : null;
        const start = from ? Math.atan2(from.y - centre.y, from.x - centre.x) : draw(ctx.engine) * Math.PI * 2;
        const angle = start + ((index * step) / lumps) * Math.PI * 2;
        const away = awayPx[index % awayPx.length]!;
        return [{ kind: 'circle', x: centre.x + Math.cos(angle) * away, y: centre.y + Math.sin(angle) * away, r }];
    };
}

const BARRAGE_DARK = { pitchDarkSec: KING_BARRAGE.darkSec, tileDarkness: GATHER_LIGHT_TILE_DARKNESS, rimPx: KING_FALLING_DARK.darkRimPx };
const BARRAGE_LOOK = { color: KING_RED, bodyShare: KING_BODY_SHARE };
const LAST_LUMP_AT = (KING_BARRAGE.lumps - 1) * KING_BARRAGE.everySec + KING_BARRAGE.last.afterSec;
const BARRAGE_BLOWS: readonly BarrageBlow[] = [
    ...Array.from({ length: KING_BARRAGE.lumps }, (_, i): BarrageBlow => ({
        atSec: i * KING_BARRAGE.everySec,
        strike: { ...BARRAGE_LOOK, damage: KING_BARRAGE.damage, shapes: barrageLump(i) },
        leavesDark: BARRAGE_DARK,
        onLand: shakeChandelier,
    })),
    {
        atSec: LAST_LUMP_AT,
        strike: {
            ...BARRAGE_LOOK,
            damage: KING_BARRAGE.last.damage,
            shapes: (ctx) => {
                const { x, y } = barrageCentre(ctx);
                return [{ kind: 'circle', x, y, r: KING_BARRAGE.last.radius }];
            },
        },
        leavesDark: BARRAGE_DARK,
        onLand: (ctx, result) => {
            shakeChandelier(ctx, result);
            setBattleVariable(ctx.engine, KING_ALTAR_AWAKE_VARIABLE, 1);
        },
    },
];

export const DarkBarrageAbility_2133 = defineMarkedBarrage({
    id: KING_BARRAGE_ID,
    name: 'Dark Barrage',
    image: image('<path d="M12 22 l0 10 M52 22 l0 10 M22 52 l0 -7 M42 52 l0 -7" stroke="#b18cff" stroke-width="4" stroke-linecap="round"/>'),
    tooltip: [
        `Throws lump after lump of darkness all round the light, {${KING_BARRAGE.damage}} damage where each lands`,
        `The last one comes down on the light itself: {${KING_BARRAGE.last.damage}} damage, and it breaks`,
    ],
    windupLabel: 'Darkness, over and over',
    blows: BARRAGE_BLOWS,
    warnSec: KING_BARRAGE.warnSec,
    recoverSec: KING_BARRAGE.recoverSec,
    aiSettings: SCRIPTED_CAST,
    drawOver: drawLumps,
    warningSeenInDark: true,
});
