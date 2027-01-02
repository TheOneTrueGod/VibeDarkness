/**
 * Torn shadows (`tornShadow` component, `game/tornShadows/`): where they come down, being won back and by whom, bites,
 * the owner's weakness, the counts, the hunters that come for them, and the snapshot round trip.
 */
import { afterEach, describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import '../../abilities/AbilityRegistry';
import { getModifiedAbilityDamage } from '../../abilities/damageModifiers';
import { ShieldBuff } from '../../buffs/ShieldBuff';
import { TerrainType } from '../../terrain/TerrainType';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { getBattleVariable, setBattleVariable } from '../battleVariables';
import { FIXED_DT } from '../gameConstants';
import { GameEngine } from '../GameEngine';
import { SHADOW_REACH_EFFECT_TYPE } from '../effect_defs/kingEffects';
import { tornShadowOf, type TornShadowSettings, type TornShadowState } from '../units/components/tornShadow';
import { createUnitFromSpawnConfig } from '../units/index';
import type { Unit } from '../units/Unit';
import { findEnemies } from '../units/unitAI/utils';
import { getUnitDefEntry } from '../units/unit_defs/unitDef';
import { biteTornShadow, listTornShadows, startShadowCount, tearShadow } from './tornShadowOps';

const GRID = { gridW: 30, gridH: 14 };
/** Any harmless body will do: what makes it a torn shadow is the component. */
const SHADOW_CHARACTER = 'target_dummy';
const HUNTER_CHARACTER = 'dark_wolf';
const HUNTER_DEF = getUnitDefEntry(HUNTER_CHARACTER)!;
const HERO_AT = { x: 300, y: 280 };
const FAR_OFF = { x: 60, y: 60 };

/** Nobody comes for it unless a test says so. */
const SETTINGS: TornShadowSettings = {
    characterId: SHADOW_CHARACTER,
    guardSec: 2,
    reclaimSec: 1,
    reclaimReachPx: 66,
    flingPx: 220,
    flingSec: 0.5,
    driftPxPerSec: 10,
    haunt: {
        template: {
            characterId: HUNTER_CHARACTER,
            name: 'Hunter',
            position: { x: 0, y: 0 },
            teamId: 'enemy',
            abilities: [],
            unitAITreeId: 'hunt',
        },
        firstSec: 0.3,
        everySec: 1,
        distancePx: 200,
        maxAlive: 0,
    },
    outVariable: 'test_out',
    homeVariable: 'test_home',
    weakness: 0.5,
};

let engines: GameEngine[] = [];
afterEach(() => {
    delete HUNTER_DEF.prefersPrey;
    engines.forEach((engine) => engine.destroy());
    engines = [];
});

function step(engine: GameEngine, seconds: number, onTick?: () => void): void {
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i++) {
        engine.waitingForOrders = null;
        engine.isPaused = false;
        engine.stepSimulationFixedTicks(1);
        onTick?.();
    }
}

/** Heroes in a wide room, and the one who cuts out of the way. The dark comes from the west, so shadows go east. */
function battle(heroSpots: readonly { x: number; y: number }[] = [HERO_AT]) {
    const engine = buildTinyBattleEngine({ ...GRID, localPlayerId: TINY_BATTLE_PLAYER_ID });
    engines.push(engine);
    engine.setDarkEdge({ axis: 'x', atPx: 0 });
    const heroes = heroSpots.map((at, i) =>
        spawnTinyPlayerUnit(engine, { playerId: `tiny_p${i + 1}`, ...at, abilities: [] }),
    );
    const cutter = placeTargetDummy(engine, { x: 1100, y: 500 }, 'cutter');
    const cut = (hero: Unit, settings: Partial<TornShadowSettings> = {}): Unit =>
        tearShadow(engine, hero, cutter, { ...SETTINGS, ...settings }, 'test_cut')!;
    return { engine, heroes, hero: heroes[0]!, cutter, cut };
}

function addHunter(engine: GameEngine, at: { x: number; y: number }): Unit {
    const hunter = createUnitFromSpawnConfig(
        { ...SETTINGS.haunt.template, ...at, ownerId: 'ai' },
        engine.eventBus,
        engine,
    );
    engine.addUnit(hunter, 'initialGameSpawn');
    return hunter;
}

/** More bites than anybody would let it take. */
const MANY_BITES = 12;

/** A shadow is not bitten while it is in the air. */
function cutAndLanded(engine: GameEngine, cut: () => Unit): Unit {
    const shadow = cut();
    step(engine, 1);
    return shadow;
}

const stateOf = (shadow: Unit): TornShadowState => tornShadowOf(shadow)!;
const standOn = (hero: Unit, shadow: Unit) => (): void => {
    hero.x = shadow.x;
    hero.y = shadow.y;
};
const damageOf = (unit: Unit): number => getModifiedAbilityDamage(unit, 10);
const counts = (engine: GameEngine) => ({
    out: getBattleVariable(engine, SETTINGS.outVariable),
    home: getBattleVariable(engine, SETTINGS.homeVariable),
});
const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('a shadow cut loose', () => {
    it('flies the way the dark moves, and comes home to its owner', () => {
        const { engine, hero, cut } = battle();
        const shadow = cut(hero);
        expect(counts(engine)).toEqual({ out: 1, home: 0 });
        expect(damageOf(hero)).toBe(5);

        step(engine, SETTINGS.flingSec + 0.1);
        expect(stateOf(shadow).phase).toBe('guard');
        expect(shadow.x).toBeGreaterThan(HERO_AT.x + SETTINGS.flingPx - 1);
        expect(shadow.y).toBeCloseTo(HERO_AT.y);

        // Standing there early does not help.
        step(engine, SETTINGS.guardSec - 0.3, standOn(hero, shadow));
        expect(stateOf(shadow).reclaim).toBe(0);

        step(engine, SETTINGS.reclaimSec + 0.5, standOn(hero, shadow));
        expect(listTornShadows(engine)).toEqual([]);
        expect(engine.getUnit(shadow.id)).toBeUndefined();
        expect(counts(engine)).toEqual({ out: 0, home: 1 });
        expect(damageOf(hero)).toBe(10);
    });

    it('is one per owner: a second cut replaces the first and does not count as home', () => {
        const { engine, hero, cut } = battle();
        const first = cut(hero);
        step(engine, 1);
        const second = cut(hero);
        step(engine, 0.1);
        expect(listTornShadows(engine).map(({ unit }) => unit.id)).toEqual([second.id]);
        expect(engine.getUnit(first.id)).toBeUndefined();
        expect(counts(engine)).toEqual({ out: 1, home: 0 });
        expect(damageOf(hero)).toBe(5);
    });

    it('cannot be harmed, and is nobody an ordinary enemy goes for', () => {
        const { engine, hero, cut } = battle();
        const shadow = cut(hero);
        step(engine, 1);
        const health = shadow.hp;
        shadow.takeDamage(1000, null, engine.eventBus);
        expect(shadow.hp).toBe(health);
        expect(findEnemies(addHunter(engine, FAR_OFF), engine.units)).toEqual([hero]);
    });

    it('waits while a story pause holds the battle', () => {
        const { engine, hero, cut } = battle();
        const shadow = cut(hero);
        step(engine, 1);
        const left = stateOf(shadow).readyAt - engine.gameTime;
        const at = { x: shadow.x, y: shadow.y };
        engine.startStoryPause('test', 5);
        step(engine, 1);
        expect(stateOf(shadow).readyAt - engine.gameTime).toBeCloseTo(left);
        expect({ x: shadow.x, y: shadow.y }).toEqual(at);
    });
});

describe('where it comes down', () => {
    const WALL_COL = 10;
    const WALL_X = WALL_COL * 40;

    it('is never behind a wall', () => {
        const { engine, hero, cut } = battle();
        for (let row = 0; row < GRID.gridH; row++) {
            engine.terrainManager!.replaceFloorTile(WALL_COL, row, TerrainType.Brick);
        }
        expect(stateOf(cut(hero)).to.x).toBeLessThan(WALL_X);
    });

    it('is not across water either, when the way round is long', () => {
        const { engine, hero, cut } = battle([{ x: 300, y: 440 }]);
        for (let row = 1; row < GRID.gridH; row++) {
            engine.terrainManager!.replaceFloorTile(WALL_COL, row, TerrainType.Water);
        }
        expect(stateOf(cut(hero)).to.x).toBeLessThan(WALL_X);
    });

    it('may be across water with a short way round', () => {
        const { engine, hero, cut } = battle();
        engine.terrainManager!.replaceFloorTile(WALL_COL, 7, TerrainType.Water);
        const shadow = cut(hero);
        step(engine, SETTINGS.flingSec + 0.1);
        expect(shadow.x).toBeGreaterThan(HERO_AT.x + SETTINGS.flingPx - 1);
    });

    it('is on open floor also for an owner with its back to the end of the room', () => {
        const { engine, hero, cut } = battle([{ x: GRID.gridW * 40 - 30, y: 280 }]);
        const { to } = stateOf(cut(hero));
        expect(engine.terrainManager!.isPassable(to.x, to.y)).toBe(true);
        expect(distance(to, hero)).toBeGreaterThan(90);
    });

});

describe('drifting', () => {
    const SPEED = 60;
    /** Long enough from where it comes down, with a way round something too. */
    const ARRIVES_SEC = 8;
    const drifting = { driftPxPerSec: SPEED, guardSec: 60 };

    it('goes slowly to an owner who stays where they are, until it is well within reach', () => {
        const { engine, hero, cut } = battle();
        const shadow = cutAndLanded(engine, () => cut(hero, drifting));
        const far = distance(shadow, hero);
        step(engine, 1);
        expect(far - distance(shadow, hero)).toBeCloseTo(SPEED);
        step(engine, ARRIVES_SEC);
        expect(distance(shadow, hero)).toBeLessThan(SETTINGS.reclaimReachPx);
        const at = { x: shadow.x, y: shadow.y };
        step(engine, 1);
        expect({ x: shadow.x, y: shadow.y }).toEqual(at);
    });

    it('is won back by an owner who never moves', () => {
        const { engine, hero, cut } = battle();
        cut(hero, { driftPxPerSec: SPEED });
        step(engine, ARRIVES_SEC);
        expect(counts(engine)).toEqual({ out: 0, home: 1 });
        expect({ x: hero.x, y: hero.y }).toEqual(HERO_AT);
    });

    it('goes round a wall, and never through it', () => {
        const { engine, hero, cut } = battle();
        const shadow = cutAndLanded(engine, () => cut(hero, drifting));
        for (const row of [5, 6, 7, 8]) engine.terrainManager!.replaceFloorTile(10, row, TerrainType.Brick);
        step(engine, ARRIVES_SEC, () => expect(engine.terrainManager!.isPassable(shadow.x, shadow.y)).toBe(true));
        expect(distance(shadow, hero)).toBeLessThan(SETTINGS.reclaimReachPx);
    });

    it('stays put when there is no way', () => {
        const { engine, hero, cut } = battle();
        const shadow = cutAndLanded(engine, () => cut(hero, drifting));
        for (let row = 0; row < GRID.gridH; row++) engine.terrainManager!.replaceFloorTile(10, row, TerrainType.Brick);
        const at = { x: shadow.x, y: shadow.y };
        step(engine, 1);
        expect({ x: shadow.x, y: shadow.y }).toEqual(at);
    });

    it('goes to the nearest friend while the owner is down', () => {
        const { engine, heroes, cut } = battle([HERO_AT, { x: 300, y: 480 }, { x: 660, y: 480 }]);
        const [owner, , near] = heroes as [Unit, Unit, Unit];
        const shadow = cut(owner, drifting);
        owner.takeDamage(100000, null, engine.eventBus);
        step(engine, ARRIVES_SEC);
        expect(distance(shadow, near)).toBeLessThan(SETTINGS.reclaimReachPx);
    });
});

describe('guarding it', () => {
    const quick = { guardSec: 6, guardSpeedNear: 1.5, driftPxPerSec: 0 };
    const guardLeft = (engine: GameEngine, shadow: Unit) => stateOf(shadow).readyAt - engine.gameTime;

    it.each([
        ['its owner', 0],
        ['a friend', 1],
    ])('goes quicker while %s stands beside it, and only then', (_who, index) => {
        const { engine, heroes, cut } = battle([HERO_AT, { x: 300, y: 480 }]);
        const shadow = cutAndLanded(engine, () => cut(heroes[0]!, quick));
        const atFirst = guardLeft(engine, shadow);
        step(engine, 1);
        expect(atFirst - guardLeft(engine, shadow)).toBeCloseTo(1);

        const near = heroes[index]!;
        standOn(near, shadow)();
        const before = guardLeft(engine, shadow);
        step(engine, 2, standOn(near, shadow));
        expect(before - guardLeft(engine, shadow)).toBeCloseTo(3);
        expect(stateOf(shadow).phase).toBe('guard');

        Object.assign(near, FAR_OFF);
        const after = guardLeft(engine, shadow);
        step(engine, 1);
        expect(after - guardLeft(engine, shadow)).toBeCloseTo(1);
    });

    it('does not go quicker for two than for one', () => {
        const { engine, heroes, cut } = battle([HERO_AT, { x: 300, y: 480 }]);
        const shadow = cutAndLanded(engine, () => cut(heroes[0]!, quick));
        const both = () => heroes.forEach((hero) => standOn(hero, shadow)());
        both();
        const before = guardLeft(engine, shadow);
        step(engine, 2, both);
        expect(before - guardLeft(engine, shadow)).toBeCloseTo(3);
    });
});

describe('winning it back', () => {
    it('takes its owner: a friend beside it does nothing', () => {
        const { engine, heroes, cut } = battle([HERO_AT, { x: 300, y: 480 }]);
        const [owner, friend] = heroes as [Unit, Unit];
        const shadow = cut(owner);
        step(engine, 4, standOn(friend, shadow));
        expect(stateOf(shadow).reclaim).toBe(0);
        step(engine, SETTINGS.reclaimSec + 0.1, standOn(owner, shadow));
        expect(counts(engine).home).toBe(1);
    });

    it('slips away at half the speed when the owner leaves', () => {
        const { engine, hero, cut } = battle();
        const shadow = cut(hero, { reclaimSec: 4 });
        step(engine, SETTINGS.flingSec + SETTINGS.guardSec + 2, standOn(hero, shadow));
        const won = stateOf(shadow).reclaim;
        expect(won).toBeGreaterThan(0.4);
        Object.assign(hero, FAR_OFF);
        step(engine, 1);
        expect(stateOf(shadow).reclaim).toBeCloseTo(won - 0.5 / 4);
    });

    it('any friend can do it while the owner is down', () => {
        const { engine, heroes, cut } = battle([HERO_AT, { x: 300, y: 480 }]);
        const [owner, friend] = heroes as [Unit, Unit];
        const shadow = cut(owner);
        owner.takeDamage(100000, null, engine.eventBus);
        expect(owner.isAlive()).toBe(false);
        const total = SETTINGS.flingSec + SETTINGS.guardSec + SETTINGS.reclaimSec;
        step(engine, total + 0.2, standOn(friend, shadow));
        expect(counts(engine)).toEqual({ out: 0, home: 1 });
    });

    it('an owner who is brought back is still weak while it is loose', () => {
        const { engine, heroes, cut } = battle([HERO_AT, { x: 300, y: 480 }]);
        const owner = heroes[0]!;
        cut(owner, { guardSec: 60 });
        owner.takeDamage(100000, null, engine.eventBus);
        step(engine, 0.5);
        engine.reviveCorpse(owner.id);
        step(engine, 0.1);
        expect(owner.isAlive()).toBe(true);
        expect(damageOf(owner)).toBe(5);
    });
});

describe('bites', () => {
    it('use up the biter and never end the shadow, which can still be won back', () => {
        const { engine, hero, cut } = battle();
        const shadow = cutAndLanded(engine, () => cut(hero));
        for (let bite = 0; bite < MANY_BITES; bite++) biteTornShadow(engine, shadow, addHunter(engine, FAR_OFF));
        step(engine, 0.1);
        expect(engine.units.filter((u) => u.characterId === HUNTER_CHARACTER)).toEqual([]);
        expect(listTornShadows(engine).map(({ unit }) => unit.id)).toEqual([shadow.id]);
        expect(counts(engine)).toEqual({ out: 1, home: 0 });
        expect(damageOf(hero)).toBe(5);

        step(engine, SETTINGS.guardSec + SETTINGS.reclaimSec, standOn(hero, shadow));
        expect(counts(engine)).toEqual({ out: 0, home: 1 });
        expect(damageOf(hero)).toBe(10);
    });

    it('each take life and max health from its owner only, past a shield', () => {
        const { engine, heroes, cut } = battle([HERO_AT, { x: 300, y: 440 }]);
        const [owner, friend] = heroes as [Unit, Unit];
        const full = owner.hp;
        const shadow = cutAndLanded(engine, () => cut(owner, { biteTakes: { life: 3, injury: 2 } }));
        owner.addBuff(new ShieldBuff(50, 0), engine.gameTime, engine.roundNumber);
        for (let bite = 1; bite <= 4; bite++) {
            biteTornShadow(engine, shadow, addHunter(engine, FAR_OFF));
            expect(owner.hp).toBe(full - 3 * bite);
            expect(owner.getEffectiveMaxHp()).toBe(full - 2 * bite);
        }
        expect(friend.hp).toBe(friend.maxHp);
    });

    it('show ribbons from the shadow to whoever pays for it, and none when nobody does', () => {
        const { engine, hero, cut } = battle();
        const ribbons = () => engine.effects.filter((e) => e.effectType === SHADOW_REACH_EFFECT_TYPE);
        const free = cutAndLanded(engine, () => cut(hero));
        biteTornShadow(engine, free, addHunter(engine, FAR_OFF));
        expect(ribbons()).toEqual([]);

        const shadow = cutAndLanded(engine, () => cut(hero, { biteTakes: { life: 3 } }));
        biteTornShadow(engine, shadow, addHunter(engine, FAR_OFF));
        expect(ribbons().map((e) => e.effectData)).toEqual([expect.objectContaining({ fromUnitId: shadow.id, toUnitId: hero.id })]);
    });

    it('can kill its owner', () => {
        const { engine, heroes, cut } = battle([HERO_AT, { x: 300, y: 440 }]);
        const owner = heroes[0]!;
        const shadow = cutAndLanded(engine, () => cut(owner, { biteTakes: { life: 3 } }));
        owner.hp = 2;
        biteTornShadow(engine, shadow, addHunter(engine, FAR_OFF));
        expect(owner.isAlive()).toBe(false);
        biteTornShadow(engine, shadow, addHunter(engine, FAR_OFF));
        step(engine, 0.1);
        expect(counts(engine).out).toBe(1);
    });

    it('do nothing to one that is still in the air, nor to the biter', () => {
        const { engine, hero, cut } = battle();
        const shadow = cut(hero, { biteTakes: { life: 3 } });
        const hunter = addHunter(engine, FAR_OFF);
        biteTornShadow(engine, shadow, hunter);
        step(engine, 0.1);
        expect(hero.hp).toBe(hero.maxHp);
        expect(engine.getUnit(hunter.id)).toBeDefined();
    });
});

it('a new count starts at none home, and leaves one that is loose alone', () => {
    const { engine, heroes, cut } = battle([HERO_AT, { x: 300, y: 440 }]);
    const [first, second] = heroes as [Unit, Unit];
    const saved = cut(first);
    cut(second);
    step(engine, 4, standOn(first, saved));
    expect(counts(engine)).toEqual({ out: 1, home: 1 });
    startShadowCount(engine, SETTINGS);
    expect(counts(engine)).toEqual({ out: 1, home: 0 });
    expect([damageOf(first), damageOf(second)]).toEqual([10, 5]);
});

describe('a shadow that is free when a variable rises', () => {
    const ROOM = 'test_room';
    const inRoom = (engine: GameEngine, room: number): void => {
        setBattleVariable(engine, ROOM, room);
        step(engine, 0.1);
    };

    it('goes back to its owner with the next rise, and does not count as home', () => {
        const { engine, hero, cut } = battle();
        setBattleVariable(engine, ROOM, 2);
        const shadow = cutAndLanded(engine, () => cut(hero, { freeWhenRises: ROOM }));
        expect(counts(engine).out).toBe(1);
        expect(damageOf(hero)).toBe(5);
        inRoom(engine, 3);
        expect(engine.getUnit(shadow.id)).toBeUndefined();
        expect(counts(engine)).toEqual({ out: 0, home: 0 });
        expect(damageOf(hero)).toBe(10);
    });

    it('stays loose without the setting', () => {
        const { engine, hero, cut } = battle();
        cutAndLanded(engine, () => cut(hero));
        inRoom(engine, 1);
        expect(counts(engine).out).toBe(1);
    });

    it('survives toJSON / fromJSON', () => {
        const { engine, hero, cut } = battle();
        setBattleVariable(engine, ROOM, 2);
        cutAndLanded(engine, () => cut(hero, { freeWhenRises: ROOM }));
        const loaded = GameEngine.fromJSON(JSON.parse(JSON.stringify(engine.toJSON())), TINY_BATTLE_PLAYER_ID, engine.terrainManager);
        engines.push(loaded);
        step(loaded, 0.5);
        expect(counts(loaded).out).toBe(1);
        inRoom(loaded, 3);
        expect(counts(loaded).out).toBe(0);
        expect(damageOf(loaded.getUnit(hero.id)!)).toBe(10);
    });
});

describe('hunters', () => {
    it('one that prefers shadows passes a hero, bites once, and is gone', () => {
        HUNTER_DEF.prefersPrey = 'tornShadow';
        const { engine, hero, cut } = battle();
        const shadow = cut(hero, { guardSec: 60, biteTakes: { life: 3 } });
        step(engine, 1);
        const health = hero.hp;
        const hunter = addHunter(engine, { x: 200, y: 380 });
        step(engine, 0.1);
        expect(hunter.aiContext.targetUnitId).toBe(shadow.id);
        step(engine, 6);
        expect(engine.getUnit(hunter.id)).toBeUndefined();
        expect(hero.hp).toBe(health - 3);
    });

    it('it goes for heroes when no shadow is loose, and leaves them for one', () => {
        HUNTER_DEF.prefersPrey = 'tornShadow';
        const { engine, hero, cut } = battle();
        const hunter = addHunter(engine, FAR_OFF);
        step(engine, 0.1);
        expect(hunter.aiContext.targetUnitId).toBe(hero.id);
        const shadow = cut(hero, { guardSec: 60 });
        step(engine, SETTINGS.flingSec + 0.2);
        expect(hunter.aiContext.targetUnitId).toBe(shadow.id);
    });

    it('keep coming until it is home, never more than allowed at a time', () => {
        // They do not bite here, so they add up.
        const { engine, hero, cut } = battle();
        const shadow = cut(hero, { guardSec: 60, haunt: { ...SETTINGS.haunt, maxAlive: 2 } });
        const hunters = () => engine.units.filter((u) => u.characterId === HUNTER_CHARACTER);
        step(engine, SETTINGS.flingSec + 0.1);
        expect(hunters()).toHaveLength(0);
        step(engine, 0.4);
        expect(hunters()).toHaveLength(1);
        // Out of the dark, which lies to the west.
        expect(hunters()[0]!.x).toBeLessThan(shadow.x);
        step(engine, 4);
        expect(hunters()).toHaveLength(2);
        hunters()[0]!.takeDamage(100000, null, engine.eventBus);
        step(engine, 1.2);
        expect(hunters()).toHaveLength(2);
    });
});

it('a loose shadow does not keep a defeated party in the battle', () => {
    const { engine, hero, cut } = battle();
    const shadow = cut(hero, { guardSec: 60 });
    step(engine, 1);
    hero.takeDamage(100000, null, engine.eventBus);
    step(engine, 0.1);
    expect(shadow.isAlive()).toBe(true);
    expect(engine.state.levelEventManager.getTerminalOutcome()).toEqual({ kind: 'defeat' });
});

describe('snapshots', () => {
    it.each([
        ['fling', 0.2],
        ['guard', 1],
        ['reclaim', SETTINGS.flingSec + SETTINGS.guardSec + 0.5],
    ] as const)('survive toJSON / fromJSON in the %s phase, and it still comes home', (phase, after) => {
        const { engine, hero, cut } = battle();
        const shadow = cut(hero);
        step(engine, after, standOn(hero, shadow));
        const before = structuredClone(stateOf(shadow));
        expect(before.phase).toBe(phase);

        const loaded = GameEngine.fromJSON(
            JSON.parse(JSON.stringify(engine.toJSON())),
            TINY_BATTLE_PLAYER_ID,
            engine.terrainManager,
        );
        engines.push(loaded);
        const loadedHero = loaded.getUnit(hero.id)!;
        const loadedShadow = loaded.getUnit(shadow.id)!;
        expect(stateOf(loadedShadow)).toEqual(before);
        expect(damageOf(loadedHero)).toBe(5);

        step(loaded, 4, standOn(loadedHero, loadedShadow));
        expect(counts(loaded)).toEqual({ out: 0, home: 1 });
        expect(damageOf(loadedHero)).toBe(10);
    });
});
