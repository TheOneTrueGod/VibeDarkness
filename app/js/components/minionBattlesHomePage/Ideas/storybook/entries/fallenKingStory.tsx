/**
 * The Fallen King's fight as it looks in battle: his ribbons, the dark edge, lights being drunk, pitch dark floor, torn
 * shadows, the chandelier and the altar's three lights.
 *
 * The pictures come from the battle's own renderers (`NightfallRenderer`, `TornShadowRenderer`, `LightPathRenderer`,
 * `TileDarknessRenderer`) and registered effect defs, on the real floor of the throne room, with the fight's own numbers.
 * Only what they are given is made up: where everybody stands at each moment of a loop.
 */
import { useEffect, useRef } from 'react';
import { Application, Assets, Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { cellsUnderShape } from '../../../../../games/minion_battles/abilities/darkenFloor';
import { reachesBefore } from '../../../../../games/minion_battles/abilities/laneCover';
import { laneSurgeLifeSeconds, laneSurgeSpan, type LaneSurgeLive } from '../../../../../games/minion_battles/abilities/CastBehaviours/LaneSurgeBehaviour';
import { applyKinematicEase } from '../../../../../games/minion_battles/abilities/CastBehaviours/kinematicTravelMath';
import { spotBeside } from '../../../../../games/minion_battles/abilities/standBeside';
import { drawStrikeShapes, type Point } from '../../../../../games/minion_battles/abilities/strikeShapes';
import { tilePattern } from '../../../../../games/minion_battles/abilities/tilePatterns';
import { burstAims, drawBurstAims, drawLumps } from '../../../../../games/minion_battles/card_defs/21_enemy_king/2130_FallingDark/2130Ability';
import {
    ALTAR_PULSES_TO_WIN,
    KING_BARRAGE,
    KING_CHANDELIER,
    KING_DECREE,
    KING_DEVOUR,
    KING_FALLING_DARK,
    KING_GHOST_CHARACTER_ID,
    KING_LIGHTS,
    KING_RADIUS,
    KING_RED,
    KING_SEVER,
    KING_SWEEP,
    KING_TORN_SHADOW,
    KING_WAVE,
} from '../../../../../games/minion_battles/card_defs/21_enemy_king/kingConstants';
import { shadowLeftBehind, tendrilsGather, tendrilsLash } from '../../../../../games/minion_battles/card_defs/21_enemy_king/2101_SceptreSweep/sweepVfx';
import { getPortrait } from '../../../../../games/minion_battles/character_defs/portraits';
import { LIGHT_SHATTER_SEC, type LightPathView } from '../../../../../games/minion_battles/game/arenas/lightPathView';
import { lightPathSwingAt } from '../../../../../games/minion_battles/game/directors/lightPath/lightPathDirector';
import { createEffectVisual, effectDrawsUnderUnits, updateEffectVisual } from '../../../../../games/minion_battles/game/effect_defs';
import {
    SHADOW_BURST_EFFECT_TYPE,
    SHADOW_REACH_EFFECT_TYPE,
    shadowReachSeconds,
    type ShadowReachEffectData,
} from '../../../../../games/minion_battles/game/effect_defs/kingEffects';
import type { IEffectRenderContext } from '../../../../../games/minion_battles/game/effect_defs/types';
import { Effect } from '../../../../../games/minion_battles/game/effects/Effect';
import { sparkFlight } from '../../../../../games/minion_battles/game/effects/sparkFlight';
import type { GameEngine } from '../../../../../games/minion_battles/game/GameEngine';
import { AssetRegistry } from '../../../../../games/minion_battles/game/GameRenderer/AssetRegistry';
import { LabelledPreviewGraphics } from '../../../../../games/minion_battles/game/GameRenderer/renderers/labelledPreviewGraphics';
import { LightPathRenderer } from '../../../../../games/minion_battles/game/GameRenderer/renderers/LightPathRenderer';
import { NightfallRenderer, rushHeight, type DeadCrystal, type NightfallScene } from '../../../../../games/minion_battles/game/GameRenderer/renderers/NightfallRenderer';
import { SpecialTileRenderer } from '../../../../../games/minion_battles/game/GameRenderer/renderers/SpecialTileRenderer';
import { TileDarknessRenderer } from '../../../../../games/minion_battles/game/GameRenderer/renderers/TileDarknessRenderer';
import { TornShadowRenderer, type TornShadowScene } from '../../../../../games/minion_battles/game/GameRenderer/renderers/TornShadowRenderer';
import { shadowBiteEffects } from '../../../../../games/minion_battles/game/tornShadows/tornShadowVfx';
import { LiftedDark } from '../../../../../games/minion_battles/game/lighting/liftedDark';
import { PitchDarkField } from '../../../../../games/minion_battles/game/lighting/pitchDark';
import { TileDarknessField } from '../../../../../games/minion_battles/game/lighting/tileDarkness';
import type { SpecialTile } from '../../../../../games/minion_battles/game/specialTiles/SpecialTile';
import { renderUnit, syncUnitCharacterSpriteIfNeeded, type IUnitRenderContext } from '../../../../../games/minion_battles/game/units/unit_defs/unitDef';
import { MISSION_MAP } from '../../../../../games/minion_battles/storylines';
import { CELL_SIZE } from '../../../../../games/minion_battles/terrain/TerrainGrid';
import { TerrainManager } from '../../../../../games/minion_battles/terrain/TerrainManager';
import { TerrainRenderer } from '../../../../../games/minion_battles/terrain/TerrainRenderer';
import { CONCEPT_SPRITES } from '../../bossConcepts/conceptSprites';
import { makeStageUnit } from '../../effectStage/EffectStage';
import { useNearViewport } from '../../effectStage/useNearViewport';
import { controlBoolean, controlNumber, controlString, type StorybookEntry } from '../storybookTypes';

/** The part of the throne room that is shown, in cells. */
const VIEW = { col: 0, row: 1, cols: 22, rows: 15 } as const;
const MISSION = 'the_kings_court';
const PORTRAITS = ['warrior', 'ranger'] as const;
/** How far a crystal lights the floor here, in tiles. */
const CRYSTAL_REACH = 5;

const at = (col: number, row: number): Point => ({ x: (col + 0.5) * CELL_SIZE, y: (row + 0.5) * CELL_SIZE });
const between = (a: Point, b: Point, k: number): Point => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
const clamp01 = (k: number): number => Math.max(0, Math.min(1, k));

const CRYSTALS = [[3, 1], [18, 1], [4, 6], [17, 6], [4, 12], [17, 12]] as const;
/** The throne room's. */
const CRYSTAL_KIND = 'CourtCrystal';
const deadCrystal = (p: Point): DeadCrystal => ({ ...p, defId: CRYSTAL_KIND });
const LAMP_LIGHT: LightPathView['radiusPx'] = KING_CHANDELIER.light.radius * CELL_SIZE;

// --- The pieces -------------------------------------------------------------------------

/** Everything on the stage at one moment. */
interface Pose {
    king?: Point;
    heroes?: readonly Point[];
    nightfall?: Partial<NightfallScene>;
    torn?: readonly TornShadowScene[];
    ghost?: Point;
    lamps?: readonly LightPathView[];
    /** Floor that is pitch dark until then (on the loop's clock). */
    dark?: { cells: readonly { col: number; row: number }[]; until: number; lifted?: readonly { col: number; row: number }[] };
    warn?: (pen: LabelledPreviewGraphics) => void;
}

interface Piece {
    id: string;
    name: string;
    note: string;
    /** Length of one loop. */
    seconds: number;
    pose: (t: number, axis: 'x' | 'y') => Pose;
    /** Effects, and when each comes. */
    effects?: () => { effect: Effect; at: number }[];
}

const KING = at(10.5, 3);
const HERO = at(9, 10);
const HERO_RADIUS = 20;
const ACROSS = { x: 22 * CELL_SIZE, y: 22 * CELL_SIZE };

/** With `shielded`, the hero holds a shield up, and a friend stands behind it. */
function wave(turns: readonly number[], shielded = false): Piece['pose'] {
    const aim = Math.atan2(HERO.y - KING.y, HERO.x - KING.x);
    const lanes = turns.map((turn) => {
        // In a mission it runs on to the edge of the map.
        const reach = 11 * CELL_SIZE;
        const lane = { x0: KING.x, y0: KING.y, x1: KING.x + Math.cos(aim + turn) * reach, y1: KING.y + Math.sin(aim + turn) * reach };
        return shielded ? { ...lane, reaches: reachesBefore(undefined, lane, KING_WAVE.widthPx, { ...HERO, radius: HERO_RADIUS }) } : lane;
    });
    return (t) => {
        const age = t - KING_WAVE.windupSec;
        const surge: LaneSurgeLive = { widthPx: KING_WAVE.widthPx, lanes: lanes.map((lane) => ({ ...lane, ...laneSurgeSpan(KING_WAVE, age) })) };
        return {
            king: KING,
            heroes: shielded ? [HERO, { x: HERO.x + Math.cos(aim) * 70, y: HERO.y + Math.sin(aim) * 70 }] : [HERO],
            nightfall: { edge: edgeAt('y', 1.2 * CELL_SIZE), surges: age >= 0 && age <= laneSurgeLifeSeconds(KING_WAVE) ? [surge] : [] },
            warn: (pen) => {
                if (age >= 0) return;
                const shapes = lanes.map((lane) => ({ kind: 'lane' as const, ...lane, width: KING_WAVE.widthPx }));
                drawStrikeShapes(pen, shapes, { progress: t / KING_WAVE.windupSec, color: KING_RED });
            },
        };
    };
}

const SWEPT = at(13, 9);
const SWEEPS_FROM = spotBeside(null, { ...KING, radius: KING_RADIUS }, SWEPT, KING_SWEEP.standOffPx);
const SWEEP_AIM = Math.atan2(SWEPT.y - SWEEPS_FROM.y, SWEPT.x - SWEEPS_FROM.x);
const SWEEP = {
    kind: 'sector' as const,
    ...SWEEPS_FROM,
    r0: 0,
    r1: KING_SWEEP.reachPx,
    from: SWEEP_AIM - KING_SWEEP.halfAngle,
    to: SWEEP_AIM + KING_SWEEP.halfAngle,
};
/** He sets off, marks the floor, strikes, and turns back at these times. */
const SWEEP_DASH_AT = 0.5;
const SWEEP_MARK_AT = SWEEP_DASH_AT + KING_SWEEP.dashSec;
const SWEEP_LANDS_AT = SWEEP_MARK_AT + KING_SWEEP.windupSec;
const SWEEP_BACK_AT = SWEEP_LANDS_AT + KING_SWEEP.recoverSec;

function sweep(t: number): Pose {
    const gone = applyKinematicEase('easeInOutCubic', (t - SWEEP_DASH_AT) / KING_SWEEP.dashSec);
    const back = applyKinematicEase('easeInOutCubic', (t - SWEEP_BACK_AT) / KING_SWEEP.returnSec);
    return {
        king: between(KING, SWEEPS_FROM, gone - back),
        heroes: [SWEPT],
        nightfall: { edge: edgeAt('y', 1.2 * CELL_SIZE) },
        warn: (pen) => {
            if (t < SWEEP_MARK_AT || t >= SWEEP_LANDS_AT) return;
            drawStrikeShapes(pen, [SWEEP], { progress: (t - SWEEP_MARK_AT) / KING_SWEEP.windupSec, color: KING_RED });
        },
    };
}

function sweepEffects(): { effect: Effect; at: number }[] {
    const king = { id: 'king', ...KING };
    return [
        { at: SWEEP_DASH_AT, effect: shadowLeftBehind(king, SWEEP_BACK_AT + KING_SWEEP.returnSec - SWEEP_DASH_AT) },
        { at: SWEEP_MARK_AT, effect: tendrilsGather(king, SWEEP, KING_SWEEP.windupSec, 7) },
        ...tendrilsLash(king, SWEEP, 7).map((effect) => ({ at: SWEEP_LANDS_AT, effect })),
    ];
}

function edgeAt(axis: 'x' | 'y', edgePx: number, rush = 0): NightfallScene['edge'] {
    return { axis, edgePx, acrossPx: axis === 'x' ? ACROSS.y : ACROSS.x, rush };
}

const DRAIN = KING_LIGHTS.drainSec;
const BREAK = 0.7;

function feed(t: number, axis: 'x' | 'y'): Pose {
    const from = axis === 'y' ? at(11, 4) : at(3, 9);
    const light = at(...CRYSTALS[3]);
    const edge = edgeAt(axis, 2.2 * CELL_SIZE);
    const base: Pose = { king: from, heroes: [HERO, at(12, 11)] };
    const age = t - 0.4;
    if (age < 0) return { ...base, nightfall: { edge } };
    if (age < DRAIN) return { ...base, nightfall: { edge, feeding: { from, at: light, progress: age / DRAIN, crystal: CRYSTAL_KIND } } };
    const since = age - DRAIN;
    return { ...base, nightfall: { edge, breaks: since < BREAK ? [{ at: light, from, age: since }] : [], deadCrystals: [deadCrystal(light)] } };
}

const RUSH_FROM = 1.6 * CELL_SIZE;
const RUSH_TO = 7.4 * CELL_SIZE;
const RUSH_AT = 0.8;
const RUSH_SECONDS = (RUSH_TO - RUSH_FROM) / KING_DECREE.pxPerSec;

function rush(t: number, axis: 'x' | 'y'): Pose {
    const progress = clamp01((t - RUSH_AT) / RUSH_SECONDS);
    const edgePx = RUSH_FROM + (RUSH_TO - RUSH_FROM) * progress;
    const going = progress > 0 && progress < 1;
    const ahead = (start: Point, lead: number): Point => ({ ...start, [axis]: going || progress === 1 ? Math.max(start[axis], edgePx + lead) : start[axis] });
    const diesAt = (p: Point): number => RUSH_AT + (p[axis] - CELL_SIZE - RUSH_FROM) / KING_DECREE.pxPerSec;
    const passed = CRYSTALS.map(([c, r]) => at(c, r)).filter((p) => p[axis] - CELL_SIZE < RUSH_TO && t >= diesAt(p));
    return {
        king: ahead(axis === 'y' ? at(10.5, 2.6) : at(2.8, 8), KING_DECREE.rideAheadPx),
        heroes: (axis === 'y' ? [at(8, 5), at(13, 10)] : [at(5, 5), at(11, 10)]).map((p) => ahead(p, KING_DECREE.carryAheadPx)),
        nightfall: {
            edge: edgeAt(axis, edgePx, going ? rushHeight({ fromPx: RUSH_FROM, toPx: RUSH_TO, progress }) : 0),
            deadCrystals: passed.map(deadCrystal),
            breaks: passed.map((p) => ({ at: p, from: null, age: t - diesAt(p) })).filter(({ age }) => age < BREAK),
        },
    };
}

const { guardSec, reclaimSec, flingSec, driftPxPerSec, reclaimReachPx, flingPx } = KING_TORN_SHADOW;
/** Until its owner can win it back from where they stand. */
const TORN_IN_REACH = flingSec + Math.max(guardSec, (flingPx - reclaimReachPx) / driftPxPerSec);
const TORN_SECONDS = TORN_IN_REACH + reclaimSec;

/** One shadow each, guarded and then won back. They drift to their owners, who stay where they are. */
function torn(t: number, axis: 'x' | 'y'): Pose {
    const heroes = axis === 'y' ? [at(8, 5), at(13, 5)] : [at(7, 4), at(7, 10)];
    const away = axis === 'y' ? { x: 0, y: 1 } : { x: 1, y: 0 };
    const shadows = heroes.map((hero, i): TornShadowScene => {
        const flown = flingPx * (1 - (1 - clamp01(t / flingSec)) ** 3);
        const back = Math.min(flingPx - reclaimReachPx / 2, Math.max(0, t - flingSec) * driftPxPerSec);
        const sinceReady = t - flingSec - guardSec;
        return {
            id: `shadow${i}`,
            x: hero.x + away.x * (flown - back),
            y: hero.y + away.y * (flown - back),
            owner: hero,
            portraitId: PORTRAITS[i],
            bodyColor: getPortrait(PORTRAITS[i]!)?.battleModel.bodyColor ?? 0x8b0000,
            phase: t < flingSec ? 'fling' : sinceReady < 0 ? 'guard' : 'reclaim',
            heading: Math.atan2(away.y, away.x) + (t < flingSec ? 0 : Math.PI),
            guardLeft: clamp01(-sinceReady / guardSec),
            reclaim: clamp01((t - TORN_IN_REACH) / reclaimSec),
            reachPx: KING_TORN_SHADOW.reclaimReachPx,
        };
    });
    return {
        king: axis === 'y' ? at(10.5, 3.4) : at(3.4, 8),
        heroes,
        nightfall: { edge: edgeAt(axis, 2 * CELL_SIZE) },
        torn: shadows,
    };
}

const BITE_AT = 0.9;
const BITTEN = at(15, 6);

/** A ghost comes for a shadow that lies still, and is used up by the bite. */
function bite(t: number): Pose {
    return {
        king: KING,
        heroes: [HERO],
        ghost: t < BITE_AT ? between(at(20, 4), BITTEN, t / BITE_AT) : undefined,
        torn: [{
            id: 'shadow0',
            ...BITTEN,
            owner: HERO,
            portraitId: PORTRAITS[0],
            bodyColor: getPortrait(PORTRAITS[0])?.battleModel.bodyColor ?? 0x8b0000,
            phase: 'guard',
            heading: 0,
            guardLeft: 0.6,
            reclaim: 0,
            reachPx: KING_TORN_SHADOW.reclaimReachPx,
        }],
    };
}

const SWING = { hook: { col: 10.5, row: 8 }, reachPx: { x: 84, y: 60 }, periodSec: KING_CHANDELIER.swing.periodSec };
const { warnSec, fallSec, waitSec, crushRadiusPx } = KING_CHANDELIER.fall;
/** The chandelier's whole way, shortened: seconds of each phase in turn. */
const LAMP_PHASES = [['swing', 4], ['warn', warnSec], ['fall', fallSec], ['wait', waitSec], ['roll', 2], ['stuck', 2], ['arrived', 1.5]] as const;
const LAMP_SECONDS = LAMP_PHASES.reduce((sum, [, seconds]) => sum + seconds, 0);

function lamp(t: number): Pose {
    let left = t;
    let index = 0;
    while (index < LAMP_PHASES.length - 1 && left >= LAMP_PHASES[index]![1]) left -= LAMP_PHASES[index++]![1];
    const [phase, seconds] = LAMP_PHASES[index]!;
    const hook = { x: SWING.hook.col * CELL_SIZE, y: SWING.hook.row * CELL_SIZE };
    const swung = lightPathSwingAt(SWING, phase === 'swing' ? left : LAMP_PHASES[0][1]);
    const rolled = phase === 'roll' ? left * KING_CHANDELIER.hallPxPerSec : index > 4 ? 2 * KING_CHANDELIER.hallPxPerSec : 0;
    const spot = { x: swung.x + rolled, y: swung.y };
    return {
        king: at(3, 8),
        heroes: [{ x: spot.x - 40, y: spot.y + 62 }],
        nightfall: { edge: edgeAt('x', 1.8 * CELL_SIZE) },
        lamps: [{
            id: 'lamp',
            look: 'chandelier',
            ...spot,
            phase,
            progress: phase === 'swing' || phase === 'arrived' ? 0 : left / seconds,
            radiusPx: LAMP_LIGHT,
            tilt: index < 2 ? Math.sin(t * 9) * 0.12 : rolled / 34,
            hook,
            crush: phase === 'warn' || phase === 'fall' ? { ...spot, radiusPx: crushRadiusPx } : null,
            goalPips: null,
        }],
    };
}

const BROKEN_AT = at(11, 8);
const BURSTS = [at(9.5, 11.5), at(14.5, 9)].map((p) => ({ kind: 'circle' as const, ...p, r: KING_FALLING_DARK.radius }));

const BURST_HERO = at(9, 7);
const BURST_AIMS = burstAims(BURSTS, [{ ...BURST_HERO, radius: HERO_RADIUS }], KING);

/** Two lumps come down behind a hero who walks. One line of each points at where the hero was as the marks appeared. */
function bursting(t: number): Pose {
    const walked = Math.min(t, KING_FALLING_DARK.windupSec);
    const hero = between(BURST_HERO, at(12.5, 7), walked / KING_FALLING_DARK.windupSec);
    return {
        king: KING,
        heroes: [hero],
        nightfall: { edge: edgeAt('y', 1.2 * CELL_SIZE) },
        warn: (pen) => {
            const progress = t / KING_FALLING_DARK.windupSec;
            if (progress >= 1) return;
            drawStrikeShapes(pen, BURSTS, { progress, color: KING_RED });
            drawBurstAims(pen, BURSTS, BURST_AIMS, KING_FALLING_DARK.burst, progress);
            drawLumps(pen, KING, BURSTS, progress);
        },
    };
}

/** Every lump of the barrage: where, and when its mark comes up. The last one is for the chandelier itself. */
const LUMPS = [
    ...Array.from({ length: KING_BARRAGE.lumps }, (_, i) => {
        const angle = 0.7 + ((i * KING_BARRAGE.step) / KING_BARRAGE.lumps) * Math.PI * 2;
        const away = KING_BARRAGE.awayPx[i % KING_BARRAGE.awayPx.length]!;
        return {
            shape: { kind: 'circle' as const, x: BROKEN_AT.x + Math.cos(angle) * away, y: BROKEN_AT.y + Math.sin(angle) * away, r: KING_BARRAGE.radius },
            from: i * KING_BARRAGE.everySec,
        };
    }),
    {
        shape: { kind: 'circle' as const, ...BROKEN_AT, r: KING_BARRAGE.last.radius },
        from: (KING_BARRAGE.lumps - 1) * KING_BARRAGE.everySec + KING_BARRAGE.last.afterSec,
    },
];
const BREAKS_AT = LUMPS[LUMPS.length - 1]!.from + KING_BARRAGE.warnSec;

function barrage(t: number): Pose {
    const king = at(4, 8);
    const since = t - BREAKS_AT;
    const isBroken = since >= 0;
    return {
        king,
        nightfall: { edge: edgeAt('x', 2.2 * CELL_SIZE) },
        warn: (pen) => {
            for (const { shape, from } of LUMPS) {
                const progress = (t - from) / KING_BARRAGE.warnSec;
                if (progress < 0 || progress >= 1) continue;
                drawStrikeShapes(pen, [shape], { progress, color: KING_RED });
                drawLumps(pen, king, [shape], progress);
            }
        },
        lamps: [{
            id: 'lamp',
            look: 'chandelier',
            ...BROKEN_AT,
            phase: isBroken ? 'shattered' : 'arrived',
            progress: isBroken ? clamp01(since / LIGHT_SHATTER_SEC) : 0,
            radiusPx: LAMP_LIGHT,
            tilt: 0.4,
            hook: BROKEN_AT,
            crush: null,
            goalPips: null,
        }],
    };
}

/** Every lump knocks sparks out of it. They light the way: here, one spot after another to the right. */
const barrageSparks = (): { effect: Effect; at: number }[] =>
    LUMPS.map(({ from }, i) => ({
        at: from + KING_BARRAGE.warnSec,
        effect: sparkFlight(BROKEN_AT, at(14 + 0.7 * i, i % 2 ? 11 : 5), KING_BARRAGE.sparksFlySec, i * 7),
    }));

const ALTAR = at(13, 8);

function altar(t: number): Pose {
    return {
        king: at(6, 8),
        heroes: [at(11, 10)],
        nightfall: { edge: edgeAt('x', 2.4 * CELL_SIZE) },
        lamps: [{
            id: 'lamp',
            look: 'chandelier',
            x: ALTAR.x - 60,
            y: ALTAR.y,
            phase: 'arrived',
            progress: 0,
            radiusPx: LAMP_LIGHT,
            tilt: 0.4,
            hook: ALTAR,
            crush: null,
            goalPips: { ...ALTAR, lit: Math.min(ALTAR_PULSES_TO_WIN, Math.floor(t)), of: ALTAR_PULSES_TO_WIN },
        }],
    };
}

const DEVOURED = tilePattern('rays', { col: 10, row: 4 }, 1).filter(
    ({ col, row }) => col >= 3 && col <= 18 && row >= 2 && row <= 13,
);

/** Dark floor under the chandelier's whole swing. None of it shows while its light is over it. */
const LIFT_SECONDS = KING_CHANDELIER.swing.periodSec;
const LIFT_SWING = { ...KING_CHANDELIER.swing, hook: { col: 10.5, row: 8 } };
const LIFT_FLOOR = tilePattern('rays', { col: 10, row: 8 }, 1).filter(({ col, row }) => col >= 3 && col <= 18 && row >= 2 && row <= 13);

function lift(t: number): Pose {
    const lit = lightPathSwingAt(LIFT_SWING, t);
    return {
        king: at(10.5, 2.4),
        heroes: [at(6, 11)],
        dark: {
            cells: LIFT_FLOOR,
            until: LIFT_SECONDS + 2,
            lifted: cellsUnderShape({ kind: 'circle', ...lit, r: LAMP_LIGHT }),
        },
        lamps: [{
            id: 'lamp',
            look: 'chandelier',
            ...lit,
            phase: 'swing',
            progress: 0,
            radiusPx: LAMP_LIGHT,
            tilt: Math.sin(t * 9) * 0.12,
            hook: { x: LIFT_SWING.hook.col * CELL_SIZE, y: LIFT_SWING.hook.row * CELL_SIZE },
            crush: null,
            goalPips: null,
        }],
    };
}

const WAVE_SECONDS = KING_WAVE.windupSec + laneSurgeLifeSeconds(KING_WAVE) + 0.6;

const PIECES: readonly Piece[] = [
    {
        id: 'sweep',
        name: 'Sceptre Sweep',
        note: 'He dashes up to a hero, lashes out with tendrils of shadow, and goes back to where he was.',
        seconds: SWEEP_BACK_AT + KING_SWEEP.returnSec + 0.9,
        pose: sweep,
        effects: sweepEffects,
    },
    { id: 'wave', name: 'Shadow Wave', note: 'The lane is the warning. Then the ribbons run out, lie there for about five seconds, let go of him and flow into the far end.', seconds: WAVE_SECONDS, pose: wave([0]) },
    { id: 'cover', name: 'Behind a shield', note: 'A raised shield ends the ribbons in front of it, as a pillar does, and covers whoever stands behind.', seconds: WAVE_SECONDS, pose: wave([0], true) },
    { id: 'waves', name: 'Three Shadows', note: 'Three lanes at once.', seconds: WAVE_SECONDS, pose: wave([-KING_WAVE.fanRad, 0, KING_WAVE.fanRad]) },
    { id: 'feed', name: 'A light is drunk', note: 'Thin ribbons reach for the crystal at the right, drink it, and flow on into it once it has broken.', seconds: DRAIN + 1.8, pose: feed },
    { id: 'edge', name: 'The dark edge', note: 'At rest. The rim moves slowly.', seconds: 6, pose: (t, axis) => ({ king: axis === 'y' ? at(10.5, 7) : at(7, 8), heroes: [at(13, 11)], nightfall: { edge: edgeAt(axis, (4.5 + t * 0.1) * CELL_SIZE) } }) },
    { id: 'rush', name: 'The dark rolls out', note: 'A wave while it runs. Its warning is drawn by Decree, not here.', seconds: RUSH_AT + RUSH_SECONDS + 1.4, pose: rush },
    { id: 'floor', name: 'Devoured floor', note: 'Pitch dark for five seconds. The outline thins over the last one.', seconds: KING_DEVOUR.darkSec + 0.8, pose: () => ({ king: at(10, 2.4), heroes: [HERO], dark: { cells: DEVOURED, until: KING_DEVOUR.darkSec } }) },
    { id: 'torn', name: 'Torn shadows', note: 'They drift slowly back to their owners. The clock empties while they are guarded, and fills while they are won back.', seconds: TORN_SECONDS + 0.5, pose: torn },
    {
        id: 'bite',
        name: 'A ghost reaches a torn shadow',
        note: 'The shadow bursts, and what its owner loses runs to them in ribbons.',
        seconds: BITE_AT + 1.6,
        pose: bite,
        effects: () => shadowBiteEffects({ id: 'shadow0', ...BITTEN }, { id: 'hero0', ...HERO }).map((effect) => ({ at: BITE_AT, effect })),
    },
    { id: 'lamp', name: 'The chandelier', note: 'It swings, warns, falls, lies still, rolls, sticks and arrives.', seconds: LAMP_SECONDS, pose: lamp },
    { id: 'bursting', name: 'Bursting Dark', note: 'The small lines round each mark show where its shots will fly. One of them points at where the nearest hero stood as the mark appeared.', seconds: KING_FALLING_DARK.windupSec + 0.4, pose: bursting },
    { id: 'barrage', name: 'The barrage', note: 'Lump after lump all round the chandelier. Each sends sparks to the next crystal, and the last one breaks it.', seconds: BREAKS_AT + 2, pose: barrage, effects: barrageSparks },
    { id: 'lift', name: 'The chandelier over dark floor', note: 'The dark his blows left on the floor is gone while its light is over it, and comes back behind it.', seconds: LIFT_SECONDS, pose: lift },
    { id: 'altar', name: "The altar's lights", note: 'One more is lit with every pulse.', seconds: ALTAR_PULSES_TO_WIN + 1, pose: altar },
    {
        id: 'reach',
        name: `Effect: ${SHADOW_REACH_EFFECT_TYPE}`,
        note: 'From him to a hero, for as long as the windup of Sever.',
        seconds: KING_SEVER.windupSec + 1.4,
        pose: () => ({ king: KING, heroes: [HERO] }),
        effects: () => {
            const data: ShadowReachEffectData = { fromUnitId: 'king', toUnitId: 'hero0', toX: HERO.x, toY: HERO.y, reachSec: 1, holdSec: KING_SEVER.windupSec };
            return [{ at: 0.1, effect: new Effect({ ...KING, duration: shadowReachSeconds(data), effectType: SHADOW_REACH_EFFECT_TYPE, effectData: { ...data } }) }];
        },
    },
    {
        id: 'burst',
        name: `Effect: ${SHADOW_BURST_EFFECT_TYPE}`,
        note: 'Shadow bursting apart.',
        seconds: 1.2,
        pose: () => ({ heroes: [HERO] }),
        effects: () => [{ at: 0.1, effect: new Effect({ ...at(12, 7), duration: 0.7, effectType: SHADOW_BURST_EFFECT_TYPE, effectRadius: 70 }) }],
    },
];

// --- The stage --------------------------------------------------------------------------

interface Look {
    paused: boolean;
    /** Percent of the loop shown while paused. */
    at: number;
    axis: 'x' | 'y';
    /** 0 to 1: how dark floor without light is. */
    night: number;
}

/** The dark over every cell, with the crystals' and the lamp's light cut out of it. */
function paintNight(g: Graphics, night: number, lights: readonly (Point & { reach: number })[], edge: NightfallScene['edge'] | undefined): void {
    g.clear();
    for (let row = VIEW.row; row < VIEW.row + VIEW.rows; row++) {
        for (let col = VIEW.col; col < VIEW.col + VIEW.cols; col++) {
            const { x, y } = at(col, row);
            const behind = edge && (edge.axis === 'x' ? x : y) < edge.edgePx;
            const lit = behind ? 0 : Math.max(0, ...lights.map((l) => 1 - Math.hypot(l.x - x, l.y - y) / l.reach));
            g.rect(col * CELL_SIZE, row * CELL_SIZE, CELL_SIZE, CELL_SIZE);
            g.fill({ color: 0x140023, alpha: night * (1 - Math.min(1, lit * 1.6)) });
        }
    }
}

function crystalTiles(dead: readonly Point[]): SpecialTile[] {
    return CRYSTALS.map(([col, row]) => {
        const { x, y } = at(col, row);
        const isOut = dead.some((d) => d.x === x && d.y === y);
        return { id: `crystal${col},${row}`, defId: CRYSTAL_KIND, col, row, hp: 1, maxHp: 1, dormant: isOut } as SpecialTile;
    });
}

function KingStage({ piece, zoom, look }: { piece: Piece; zoom: number; look: Look }) {
    const hostRef = useRef<HTMLDivElement>(null);
    const lookRef = useRef(look);
    lookRef.current = look;
    const live = useNearViewport(hostRef, '300px 0px');
    const width = VIEW.cols * CELL_SIZE * zoom;
    const height = VIEW.rows * CELL_SIZE * zoom;

    useEffect(() => {
        const host = hostRef.current;
        if (!host || !live) return;
        const app = new Application();
        let cancelled = false;
        let rafId = 0;
        void app
            .init({ width, height, background: '#000000', antialias: true, resolution: window.devicePixelRatio || 1, autoDensity: true, autoStart: false })
            .then(() => {
                if (cancelled) {
                    app.destroy({ removeView: true }, { children: true });
                    return;
                }
                host.appendChild(app.canvas);
                const world = new Container({ sortableChildren: true });
                world.scale.set(zoom);
                world.position.set(-VIEW.col * CELL_SIZE * zoom, -VIEW.row * CELL_SIZE * zoom);
                app.stage.addChild(world);
                world.addChild(new TerrainRenderer().buildSprite(new TerrainManager(MISSION_MAP[MISSION]!.createTerrain())));
                const night = new Graphics({ zIndex: 5 });
                const warning = new Graphics({ zIndex: 100 });
                world.addChild(night, warning);
                const pen = new LabelledPreviewGraphics(warning);
                const tiles = new SpecialTileRenderer(world, new AssetRegistry());
                const floorDark = new TileDarknessRenderer(world);
                const nightfall = new NightfallRenderer(world);
                const lamps = new LightPathRenderer(world);
                const torn = new TornShadowRenderer(world);
                let nightKey = '';

                const portraits = new Map<string, Texture>();
                for (const id of PORTRAITS) {
                    const url = getPortrait(id)?.battleModel.modelImageUrl;
                    if (url) void Assets.load(url).then((texture) => portraits.set(id, texture as Texture));
                }
                const unitContext: IUnitRenderContext = {
                    localTeamId: 'player',
                    getCharacterTexture: () => null,
                    getPlayerPortraitTexture: (id) => portraits.get(id) ?? null,
                };
                const heroes = PORTRAITS.map((portraitId, i) => {
                    const unit = makeStageUnit(`hero${i}`, 'player', `p${i}`, 'player');
                    unit.portraitId = portraitId;
                    const visual = renderUnit(unit, unitContext);
                    visual.zIndex = 10;
                    world.addChild(visual);
                    return { unit, visual };
                });
                const ghost = renderUnit(makeStageUnit('ghost', KING_GHOST_CHARACTER_ID, 'ai', 'enemy'), unitContext);
                ghost.zIndex = 10;
                world.addChild(ghost);
                const king = new Container({ zIndex: 10 });
                king.addChild(new Graphics().circle(0, 0, KING_RADIUS + 3).stroke({ color: 0xc9b3ff, width: 2, alpha: 0.7 }));
                world.addChild(king);
                void Assets.load(CONCEPT_SPRITES.fallenKing).then((texture) => {
                    if (cancelled) return;
                    const sprite = new Sprite({ texture: texture as Texture, anchor: 0.5 });
                    sprite.width = sprite.height = KING_RADIUS * 2;
                    king.addChild(sprite);
                });

                const spots = new Map<string, Point>();
                const effectContext: IEffectRenderContext = { getEffectTexture: () => null, getUnitPosition: (id) => spots.get(id) };
                const cues = (piece.effects?.() ?? []).flatMap(({ effect, at: from }) => {
                    const visual = createEffectVisual(effect, effectContext);
                    if (!visual) return [];
                    visual.zIndex = effectDrawsUnderUnits(effect.effectType) ? 9.5 : 12;
                    visual.position.set(effect.x, effect.y);
                    world.addChild(visual);
                    return [{ effect, from, visual }];
                });

                const started = performance.now();
                let before = started;
                const draw = () => {
                    if (cancelled) return;
                    const now = performance.now();
                    const { paused, at: percent, axis, night: depth } = lookRef.current;
                    const t = paused ? (percent / 100) * piece.seconds : ((now - started) / 1000) % piece.seconds;
                    const pose = piece.pose(t, axis);
                    const scene: NightfallScene = { edge: null, feeding: null, breaks: [], deadCrystals: [], surges: [], ...pose.nightfall };
                    const { edge } = scene;
                    // What the dark has passed is out, as in the mission.
                    const passed = edge ? CRYSTALS.map(([c, r]) => at(c, r)).filter((p) => p[edge.axis] < edge.edgePx) : [];
                    scene.deadCrystals = [...scene.deadCrystals, ...passed.filter((p) => !scene.deadCrystals.some((d) => d.x === p.x && d.y === p.y)).map(deadCrystal)];

                    ghost.visible = pose.ghost !== undefined;
                    if (pose.ghost) ghost.position.copyFrom(pose.ghost);
                    king.visible = pose.king !== undefined;
                    if (pose.king) {
                        king.position.copyFrom(pose.king);
                        spots.set('king', pose.king);
                    }
                    heroes.forEach(({ unit, visual }, i) => {
                        const spot = pose.heroes?.[i];
                        visual.visible = spot !== undefined;
                        if (!spot) return;
                        syncUnitCharacterSpriteIfNeeded(visual, unit, unitContext);
                        visual.position.copyFrom(spot);
                        spots.set(unit.id, spot);
                    });

                    const burning = CRYSTALS.map(([c, r]) => at(c, r)).filter((p) => !scene.deadCrystals.some((d) => d.x === p.x && d.y === p.y));
                    const lights = [
                        ...burning.map((p) => ({ ...p, reach: CRYSTAL_REACH * CELL_SIZE })),
                        ...(pose.lamps ?? []).map(({ x, y, radiusPx }) => ({ x, y, reach: radiusPx * 1.6 })),
                    ];
                    const key = JSON.stringify([depth, lights.map((l) => [Math.round(l.x / 8), Math.round(l.y / 8)]), Math.round((scene.edge?.edgePx ?? 0) / CELL_SIZE), axis]);
                    if (key !== nightKey) {
                        nightKey = key;
                        paintNight(night, depth, lights, scene.edge ?? undefined);
                    }

                    const liftedDark = new LiftedDark();
                    liftedDark.hold('lamp', pose.dark?.lifted ?? []);
                    const pitchDark = new PitchDarkField(liftedDark);
                    if (pose.dark && t < pose.dark.until) pitchDark.addCells(pose.dark.cells, pose.dark.until);
                    const stand = { state: { pitchDark, tileDarkness: new TileDarknessField() }, gameTime: t } as unknown as GameEngine;
                    floorDark.render(stand, (now - before) / 1000);
                    before = now;

                    tiles.render(crystalTiles(scene.deadCrystals));
                    nightfall.renderScene(scene, t, now / 1000);
                    nightfall.drawDarkFloor(pitchDark, t);
                    lamps.renderViews(pose.lamps ?? [], now / 1000);
                    torn.renderScenes(pose.torn ?? [], now / 1000);
                    pen.clear();
                    pose.warn?.(pen);
                    for (const { effect, from, visual } of cues) {
                        const elapsed = t - from;
                        visual.visible = elapsed >= 0 && elapsed < effect.duration;
                        if (!visual.visible) continue;
                        effect.elapsed = elapsed;
                        updateEffectVisual(visual, effect, effectContext);
                    }
                    app.render();
                    rafId = requestAnimationFrame(draw);
                };
                draw();
            });
        return () => {
            cancelled = true;
            cancelAnimationFrame(rafId);
            if (app.renderer) app.destroy({ removeView: true }, { children: true });
        };
    }, [live, piece, zoom, width, height]);

    return <div ref={hostRef} style={{ width, minHeight: height }} />;
}

export const FALLEN_KING_STORY: StorybookEntry = {
    id: 'fallen-king-effects',
    name: 'Fallen King Effects',
    description: 'What the last boss and his dark look like: ribbons, the dark edge, drunk lights, torn shadows, the chandelier.',
    controls: [
        {
            kind: 'select',
            id: 'piece',
            label: 'Piece',
            options: [{ value: 'all', label: 'Everything' }, ...PIECES.map(({ id, name }) => ({ value: id, label: name }))],
            defaultValue: 'all',
        },
        {
            kind: 'select',
            id: 'axis',
            label: 'The dark comes from',
            options: [{ value: 'y', label: 'the north (throne room)' }, { value: 'x', label: 'the west (chapel)' }],
            defaultValue: 'y',
        },
        { kind: 'range', id: 'zoom', label: 'Zoom', min: 0.5, max: 2, step: 0.25, defaultValue: 0.5, unit: '×' },
        { kind: 'range', id: 'night', label: 'Unlit floor', min: 0, max: 100, step: 5, defaultValue: 85, unit: '% dark' },
        { kind: 'toggle', id: 'paused', label: 'Paused', defaultValue: false },
        { kind: 'range', id: 'at', label: 'Paused at', min: 0, max: 99, defaultValue: 50, unit: '%' },
    ],
    render: (values) => {
        const only = controlString(values, 'piece');
        const zoom = controlNumber(values, 'zoom');
        const look: Look = {
            paused: controlBoolean(values, 'paused'),
            at: controlNumber(values, 'at'),
            axis: controlString(values, 'axis') === 'x' ? 'x' : 'y',
            night: controlNumber(values, 'night') / 100,
        };
        return (
            <div className="flex flex-wrap gap-3">
                {PIECES.filter(({ id }) => only === 'all' || only === id).map((piece) => (
                    <section key={piece.id} className="flex flex-col gap-2 rounded-lg border border-gray-700 bg-gray-800/60 p-3">
                        <h3 className="text-sm font-semibold text-gray-100">{piece.name}</h3>
                        <KingStage piece={piece} zoom={zoom} look={look} />
                        <span className="text-xs text-gray-400" style={{ maxWidth: VIEW.cols * CELL_SIZE * zoom }}>{piece.note}</span>
                    </section>
                ))}
            </div>
        );
    },
};
