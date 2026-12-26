/**
 * The Iron Warden on a real engine: his attacks one by one (a target dummy stands in for him, so nothing but the cast
 * under test happens), then the real one with his script, his flick and his call.
 */
import { afterEach, describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import { getAbility } from '../../abilities/AbilityRegistry';
import { grantAbilityUses } from '../../abilities/abilityUses';
import type { Point, StrikeShape } from '../../abilities/strikeShapes';
import { ENEMY_IRON_WARDEN } from '../../constants/enemyConstants';
import { getBattleVariable } from '../../game/battleVariables';
import { IRON_REACH_EFFECT_TYPE, type IronReachEffectData } from '../../game/effect_defs/ironReachEffects';
import type { GameEngine } from '../../game/GameEngine';
import { resetGameObjectIdCounter } from '../../game/GameObject';
import { createUnitFromSpawnConfig } from '../../game/units';
import { chainOn } from '../../game/units/components/chainBind';
import { HP_STEP_COMPONENT } from '../../game/units/components/hpStepComponent';
import { PROXIMITY_CAST_COMPONENT } from '../../game/units/components/proximityCast';
import { enemyHealthMultiplierFor } from '../../game/units/enemyHealthScaling';
import type { Unit } from '../../game/units/Unit';
import { executeUnitAbility } from '../../game/units/unitAbilityLifecycle';
import { attackScriptAbilityIds } from '../../game/units/unitAI/scriptedBoss/attackScript';
import { getDefaultHp, getUnitComponentSpecs, getUnitDefEntry } from '../../game/units/unit_defs/unitDef';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { TerrainType } from '../../terrain/TerrainType';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { resolveParallelOrderPause } from '../../testing/runner/SimulationRunner';
import { GAOL_STAKE_CHARACTER_ID, JAILOR_TALLY_VARIABLE } from '../19_enemy_jailor/jailorConstants';
import {
    WARDEN_BASE_HP,
    WARDEN_BIG_DAMAGE,
    WARDEN_CALL,
    WARDEN_CALL_VARIABLE,
    WARDEN_CHARACTER_ID,
    WARDEN_FLICK,
    WARDEN_FLICK_ID,
    WARDEN_HP_PER_PLAYER,
    WARDEN_SHACKLE,
    WARDEN_SHACKLE_ID,
    WARDEN_SLAM,
    WARDEN_SLAM_ID,
    WARDEN_STAKE_HITS,
    WARDEN_STRIP,
    WARDEN_STRIP_ID,
} from './wardenConstants';

const GRID_COLS = 30;
const GRID_ROWS = 12;
/** The middle of a row of tiles, so a line along it runs through the middle of each. */
const ROW = 6;
const ROW_Y = (ROW + 0.5) * CELL_SIZE;
/** Enough to be past the tick a window opens or closes on, and past a hit's freeze. */
const A_MOMENT = 0.3;

const engines: GameEngine[] = [];
afterEach(() => {
    for (const engine of engines.splice(0)) engine.destroy();
});

// --- The scene ------------------------------------------------------------------------

function field(): GameEngine {
    resetGameObjectIdCounter(1);
    const engine = buildTinyBattleEngine({ gridW: GRID_COLS, gridH: GRID_ROWS, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    return engine;
}

/** Hard to kill, so a test can watch several rounds. */
function addHero(engine: GameEngine, at: Point, playerId = TINY_BATTLE_PLAYER_ID): Unit {
    const hero = spawnTinyPlayerUnit(engine, { playerId, x: at.x, y: at.y, abilities: [] });
    hero.maxHp = 5000;
    hero.hp = hero.maxHp;
    return hero;
}

function addWarden(engine: GameEngine, at: Point): Unit {
    const warden = createUnitFromSpawnConfig(
        { ...ENEMY_IRON_WARDEN, characterId: WARDEN_CHARACTER_ID, x: at.x, y: at.y, ownerId: 'ai' },
        engine.eventBus,
        engine,
    );
    engine.addUnit(warden, 'initialGameSpawn');
    return warden;
}

function step(engine: GameEngine, seconds: number, each?: () => void): void {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
        resolveParallelOrderPause(engine);
        engine.stepSimulationFixedTicks(1);
        each?.();
    }
}

function cast(engine: GameEngine, caster: Unit, abilityId: string, target: Unit): void {
    grantAbilityUses(caster, abilityId, 1);
    executeUnitAbility(caster, getAbility(abilityId)!, [{ type: 'unit', unitId: target.id }], engine);
}

interface Cast {
    abilityId: string;
    targetId: string | undefined;
    time: number;
}

function recordCasts(engine: GameEngine, casterId: string): Cast[] {
    const casts: Cast[] = [];
    engine.eventBus.on('ability_used', ({ unitId, abilityId }) => {
        if (unitId !== casterId) return;
        const active = engine.getUnit(casterId)?.activeAbilities.find((a) => a.abilityId === abilityId);
        casts.push({ abilityId, targetId: active?.targets[0]?.unitId, time: engine.gameTime });
    });
    return casts;
}

/** What the running cast has marked. */
function marked(caster: Unit): StrikeShape[] {
    return caster.activeAbilities.flatMap((active) =>
        Object.values(active.castBehaviourPayloads ?? {}).flatMap(
            (payload) => (payload as { shapes?: StrikeShape[] } | undefined)?.shapes ?? [],
        ),
    );
}

const stakes = (engine: GameEngine): Unit[] =>
    engine.units.filter((u) => u.characterId === GAOL_STAKE_CHARACTER_ID && u.isAlive());
const chained = (heroes: readonly Unit[]): Unit[] => heroes.filter((hero) => chainOn(hero) !== null);
const calls = (engine: GameEngine): number => getBattleVariable(engine, WARDEN_CALL_VARIABLE);

// --- One attack at a time ---------------------------------------------------------------

describe('shackle', () => {
    const CASTER_AT = { x: 200, y: ROW_Y };
    const NEAR = { x: 380, y: ROW_Y - 60 };
    const FAR = { x: 420, y: ROW_Y + 60 };

    it('chains a hero for as long as it holds', () => {
        const engine = field();
        const caster = placeTargetDummy(engine, CASTER_AT, 'warden');
        const hero = addHero(engine, NEAR);
        cast(engine, caster, WARDEN_SHACKLE_ID, hero);
        step(engine, WARDEN_SHACKLE.windupSec + A_MOMENT);

        const bind = chainOn(hero)!;
        expect(bind.anchorUnitId).toBe(stakes(engine)[0]!.id);
        expect(bind.expiresAt! - bind.startedAt).toBeCloseTo(WARDEN_SHACKLE.holdSec);
        expect(hero.hp).toBe(hero.maxHp);

        step(engine, WARDEN_SHACKLE.holdSec);
        expect(chainOn(hero)).toBeNull();
        expect(stakes(engine)).toEqual([]);
    });

    it.each([1, 2])('holds to a stake that breaks at the third hit, however hard they are (party of %i)', (players) => {
        const engine = field();
        engine.enemyScalingPlayerCount = players;
        const hero = addHero(engine, NEAR);
        cast(engine, placeTargetDummy(engine, CASTER_AT, 'warden'), WARDEN_SHACKLE_ID, hero);
        step(engine, WARDEN_SHACKLE.windupSec + A_MOMENT);
        const [stake] = stakes(engine);
        for (const [i, damage] of [500, 1, 30].entries()) {
            expect(stake!.hp).toBe(WARDEN_STAKE_HITS - i);
            expect(chainOn(hero)).not.toBeNull();
            stake!.takeDamage(damage, hero.id, engine.eventBus);
            step(engine, 0.1);
        }
        expect(stakes(engine)).toEqual([]);
        expect(chainOn(hero)).toBeNull();
    });

    it('takes one hero, however hurt he is', () => {
        const engine = field();
        const caster = placeTargetDummy(engine, CASTER_AT, 'warden');
        const heroes = [addHero(engine, NEAR, 'tiny_p1'), addHero(engine, FAR, 'tiny_p2')];
        caster.hp = Math.floor(caster.maxHp * 0.1);
        cast(engine, caster, WARDEN_SHACKLE_ID, heroes[0]!);
        step(engine, WARDEN_SHACKLE.windupSec + A_MOMENT);
        expect(chained(heroes)).toEqual([heroes[0]]);
    });
});

describe('chain strip', () => {
    const CASTER_AT = { x: 100, y: ROW_Y };
    const AIMED_AT = { x: 260, y: ROW_Y };
    const BEHIND = { x: 500, y: ROW_Y };
    const MAP_EDGE = GRID_COLS * CELL_SIZE;

    it.each([
        { name: 'runs to the edge of the map over open floor', tile: null, end: MAP_EDGE, hit: ['aimed', 'behind'] },
        { name: 'stops at a pillar', tile: { col: 10, type: TerrainType.Brick }, end: 10 * CELL_SIZE, hit: ['aimed'] },
        { name: 'does not reach a hero behind a pillar', tile: { col: 4, type: TerrainType.Brick }, end: 4 * CELL_SIZE, hit: [] },
        { name: 'goes past a sealed gate', tile: { col: 10, type: TerrainType.SealedFloor }, end: MAP_EDGE, hit: ['aimed', 'behind'] },
    ])('$name', ({ tile, end, hit }) => {
        const engine = field();
        if (tile) engine.terrainManager!.replaceFloorTile(tile.col, ROW, tile.type);
        const caster = placeTargetDummy(engine, CASTER_AT, 'warden');
        const heroes = { aimed: addHero(engine, AIMED_AT, 'tiny_p1'), behind: addHero(engine, BEHIND, 'tiny_p2') };
        cast(engine, caster, WARDEN_STRIP_ID, heroes.aimed);
        step(engine, 0.1);

        const [lane] = marked(caster) as Extract<StrikeShape, { kind: 'lane' }>[];
        expect(lane!.x0).toBeCloseTo(CASTER_AT.x);
        expect(lane!.x1).toBeCloseTo(end);
        expect(lane!.y1).toBeCloseTo(ROW_Y);

        step(engine, WARDEN_STRIP.windupSec + A_MOMENT);
        const hurt = Object.entries(heroes).filter(([, hero]) => hero.hp < hero.maxHp);
        expect(hurt.map(([who]) => who)).toEqual(hit);
        for (const [, hero] of hurt) expect(hero.maxHp - hero.hp).toBe(WARDEN_BIG_DAMAGE);
    });
});

describe('slam', () => {
    it.each([['stands still', false], ['walks out', true]])('lands where the hero stood: a hero who %s', (_name, leaves) => {
        const engine = field();
        const caster = placeTargetDummy(engine, { x: 200, y: ROW_Y }, 'warden');
        const hero = addHero(engine, { x: 400, y: ROW_Y });
        cast(engine, caster, WARDEN_SLAM_ID, hero);
        step(engine, A_MOMENT);
        if (leaves) hero.x += WARDEN_SLAM.radius + hero.radius;
        step(engine, WARDEN_SLAM.windupSec);
        expect(hero.maxHp - hero.hp).toBe(leaves ? 0 : WARDEN_BIG_DAMAGE);
        // Nobody keeps a tally of his misses: that is the Jailor's.
        expect(getBattleVariable(engine, JAILOR_TALLY_VARIABLE)).toBe(0);
    });
});

describe('what crosses the gap to the mark', () => {
    it.each([
        [WARDEN_SLAM_ID, WARDEN_SLAM.windupSec, 400],
        [WARDEN_STRIP_ID, WARDEN_STRIP.windupSec, GRID_COLS * CELL_SIZE],
    ])('%s: a weight gets to the mark as the blow lands, and he lunges at it', (abilityId, windupSec, markX) => {
        const engine = field();
        const caster = placeTargetDummy(engine, { x: 200, y: ROW_Y }, 'warden');
        const hero = addHero(engine, { x: 400, y: ROW_Y });
        const reaches: { data: IronReachEffectData; arrivesAt: number }[] = [];
        const addEffect = engine.addEffect.bind(engine);
        engine.addEffect = (effect) => {
            const data = effect.effectData as unknown as IronReachEffectData;
            if (effect.effectType === IRON_REACH_EFFECT_TYPE) reaches.push({ data, arrivesAt: engine.gameTime + effect.duration * data.landAt });
            addEffect(effect);
        };
        cast(engine, caster, abilityId, hero);
        const startedAt = engine.gameTime;
        const ability = getAbility(abilityId)!;
        const lunge = () => ability.getCasterRenderOffset!(caster, caster.activeAbilities[0]!, engine.gameTime, engine)?.x ?? 0;
        step(engine, windupSec / 2);
        expect(lunge()).toBe(0);
        step(engine, windupSec / 2);
        expect(lunge()).toBeGreaterThan(10);
        expect(reaches).toHaveLength(1);
        expect(reaches[0]!.data.toX).toBeCloseTo(markX);
        expect(Math.abs(reaches[0]!.arrivesAt - startedAt - windupSec)).toBeLessThan(0.05);
    });
});

// --- The whole Warden -------------------------------------------------------------------

describe('the Iron Warden', () => {
    const WARDEN_AT = { x: 200, y: ROW_Y };
    const ROUND = [WARDEN_SHACKLE_ID, WARDEN_STRIP_ID, WARDEN_SLAM_ID, WARDEN_SLAM_ID];
    const TWO_ROUNDS_SEC = 26;

    it('has his base health and a share for each hero', () => {
        const hpWith = (players: number) =>
            Math.round(getDefaultHp(WARDEN_CHARACTER_ID) * enemyHealthMultiplierFor(WARDEN_CHARACTER_ID, players));
        for (const players of [1, 2, 4]) expect(hpWith(players)).toBe(WARDEN_BASE_HP + players * WARDEN_HP_PER_PLAYER);
    });

    it('lists what his script and components cast among his abilities, all of them registered', () => {
        const triggers = (getUnitComponentSpecs(WARDEN_CHARACTER_ID) ?? [])
            .filter((spec) => [HP_STEP_COMPONENT.id, PROXIMITY_CAST_COMPONENT.id].includes(spec.type.id))
            .flatMap((spec) => (spec.options as { triggers: { abilityId: string }[] }).triggers);
        const script = getUnitDefEntry(WARDEN_CHARACTER_ID)!.attackScript!;
        const ids = [...attackScriptAbilityIds(script), ...triggers.map((t) => t.abilityId)];
        expect([...ids].sort()).toEqual([...ENEMY_IRON_WARDEN.abilities].sort());
        for (const id of ids) expect(getAbility(id), id).toBeDefined();
    });

    /** Two rounds of his script with nobody moving, and the most heroes on chains at any moment. */
    function watch(spots: readonly Point[]): { rounds: Cast[][]; heroes: Unit[]; mostChained: number } {
        const engine = field();
        const heroes = spots.map((at, i) => addHero(engine, at, `tiny_p${i + 1}`));
        const casts = recordCasts(engine, addWarden(engine, WARDEN_AT).id);
        let mostChained = 0;
        step(engine, TWO_ROUNDS_SEC, () => {
            mostChained = Math.max(mostChained, chained(heroes).length);
        });
        const scripted = casts.filter((c) => c.abilityId !== WARDEN_FLICK_ID);
        return { rounds: [scripted.slice(0, 4), scripted.slice(4, 8)], heroes, mostChained };
    }

    function expectChainHoldsThroughStripAndSlam([shackle, strip, slam]: readonly Cast[]): void {
        const chainEnds = shackle!.time + WARDEN_SHACKLE.windupSec + WARDEN_SHACKLE.holdSec;
        expect(strip!.time + WARDEN_STRIP.windupSec).toBeLessThan(chainEnds);
        expect(slam!.time + WARDEN_SLAM.windupSec).toBeLessThan(chainEnds);
    }

    it('alone with one hero: shackle, strip, slam, slam, and again', () => {
        const { rounds, mostChained } = watch([{ x: 450, y: ROW_Y }]);
        for (const round of rounds) {
            expect(round.map((c) => c.abilityId)).toEqual(ROUND);
            expectChainHoldsThroughStripAndSlam(round);
        }
        expect(mostChained).toBe(1);
    });

    it('with two heroes: chains the farther one, strips that one, and slams them in turn', () => {
        const { rounds, heroes, mostChained } = watch([{ x: 460, y: ROW_Y }, { x: 200, y: ROW_Y + 170 }]);
        for (const round of rounds) {
            expect(round.map((c) => c.abilityId)).toEqual(ROUND);
            expectChainHoldsThroughStripAndSlam(round);
            const [shackle, strip, first, second] = round;
            expect(strip!.targetId).toBe(shackle!.targetId);
            expect(new Set([first!.targetId, second!.targetId])).toEqual(new Set(heroes.map((h) => h.id)));
        }
        expect(rounds[0]![0]!.targetId).toBe(heroes[0]!.id);
        expect(mostChained).toBe(1);
    });

    it('flicks his chain at a hero who stays beside him: a light hit and a shove', () => {
        const engine = field();
        const hero = addHero(engine, { x: WARDEN_AT.x + 60, y: ROW_Y });
        const warden = addWarden(engine, WARDEN_AT);
        const casts = recordCasts(engine, warden.id);
        step(engine, WARDEN_FLICK.lingerSec + WARDEN_FLICK.windupSec + A_MOMENT);
        expect(casts.filter((c) => c.abilityId === WARDEN_FLICK_ID)).toHaveLength(1);
        expect(hero.maxHp - hero.hp).toBe(WARDEN_FLICK.damage);
        expect(hero.x).toBeGreaterThan(WARDEN_AT.x + 60);
    });

    it('calls once, at half health', () => {
        const engine = field();
        addHero(engine, { x: 450, y: ROW_Y });
        const warden = addWarden(engine, WARDEN_AT);
        const callSec = WARDEN_CALL.windupSec + A_MOMENT;

        warden.hp = warden.maxHp * 0.6;
        step(engine, callSec);
        expect(calls(engine)).toBe(0);

        warden.hp = warden.maxHp * 0.5;
        step(engine, callSec);
        expect(calls(engine)).toBe(1);

        // Not again further down, nor when he has been healed and drops a second time.
        for (const share of [0.2, 1, 0.4]) {
            warden.hp = warden.maxHp * share;
            step(engine, callSec);
        }
        expect(calls(engine)).toBe(1);
    });
});
