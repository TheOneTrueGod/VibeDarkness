/**
 * Chains (`chainBind` component, `game/chains/`): whatever moves a chained unit, it ends the tick inside its chain; what
 * ends a chain and takes its stake along; pulling in and paying out; tight chains across a path; the snapshot round trip.
 */
import { describe, expect, it } from 'vitest';
// AbilityRegistry first (avoids the CastBehaviours import cycle).
import '../../abilities/AbilityRegistry';
import { CastBehaviours } from '../../abilities/CastBehaviours';
import { buildPlayerPixelMove } from '../../terrain/playerMovePath';
import { TerrainType } from '../../terrain/TerrainType';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../testing/harness/buildTinyBattleEngine';
import { CHAIN_BREAK_EFFECT_TYPE } from '../effect_defs/jailorEffects';
import { FIXED_DT } from '../gameConstants';
import { GameEngine } from '../GameEngine';
import { chainOn, type ChainBind } from '../units/components/chainBind';
import type { Unit } from '../units/Unit';
import { clampToChain, findChainAcross } from './chainGeometry';
import { chainUnit, releaseChain } from './chainOps';

const LENGTH = 120;
/** Rounding allowance (px) for "inside the length". */
const ROUNDING = 1e-3;
const STAKE = { x: 220, y: 220 };

function step(engine: GameEngine, seconds: number, onTick?: () => void): void {
    for (let i = 0; i < Math.round(seconds / FIXED_DT); i++) {
        engine.waitingForOrders = null;
        engine.isPaused = false;
        (engine as unknown as { fixedUpdate(dt: number): void }).fixedUpdate(FIXED_DT);
        onTick?.();
    }
}

/** A hero 80 px east of a stake, and the one who put the chain on standing well away from both. */
function battle(bind: Partial<ChainBind> = {}) {
    const engine = buildTinyBattleEngine({ gridW: 20, gridH: 14, localPlayerId: TINY_BATTLE_PLAYER_ID });
    const hero = spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, x: 300, y: 220, abilities: [] });
    const stake = placeTargetDummy(engine, STAKE, 'stake');
    const binder = placeTargetDummy(engine, { x: 220, y: 500 }, 'binder');
    chainUnit(engine, hero, {
        anchorUnitId: stake.id,
        sourceUnitId: binder.id,
        abilityId: 'test_chain',
        lengthPx: LENGTH,
        startedAt: engine.gameTime,
        expiresAt: null,
        ...bind,
    });
    return { engine, hero, stake, binder };
}

function walkTo(engine: GameEngine, unit: Unit, to: { x: number; y: number }): void {
    const move = buildPlayerPixelMove(engine.terrainManager!, unit.x, unit.y, to)!;
    unit.setMovement(move.path, undefined, engine.gameTick, move.targetPixel);
}

const out = (unit: Unit, from: { x: number; y: number } = STAKE) => Math.hypot(unit.x - from.x, unit.y - from.y);
const isWalking = (unit: Unit) => unit.movement !== null || unit.walkIntent !== null;
const brokenChains = (engine: GameEngine) => engine.effects.filter((e) => e.effectType === CHAIN_BREAK_EFFECT_TYPE);

describe('a chained unit stays inside its chain', () => {
    it('walking: it goes as far as the chain lets it, and the walk is over there', () => {
        const { engine, hero } = battle();
        walkTo(engine, hero, { x: 620, y: 220 });
        step(engine, 3, () => expect(out(hero)).toBeLessThanOrEqual(LENGTH + ROUNDING));
        expect(out(hero)).toBeGreaterThan(LENGTH - 2);
        expect(isWalking(hero)).toBe(false);
    });

    it('walking to a spot out of reach takes it to the nearest one within reach', () => {
        const { engine, hero } = battle();
        walkTo(engine, hero, { x: 220, y: 20 });
        step(engine, 4);
        expect(hero.x).toBeCloseTo(STAKE.x, -1);
        expect(hero.y).toBeCloseTo(STAKE.y - LENGTH, -1);
        expect(isWalking(hero)).toBe(false);
    });

    it('walking within reach is not cut short', () => {
        const { engine, hero } = battle();
        walkTo(engine, hero, { x: 220, y: 300 });
        step(engine, 4);
        expect(Math.hypot(hero.x - 220, hero.y - 300)).toBeLessThan(2);
    });

    it('chasing a unit it cannot get to ends at the end of the chain', () => {
        const { engine, hero } = battle();
        placeTargetDummy(engine, { x: 620, y: 220 }, 'far');
        hero.setMovement([{ col: 15, row: 5 }], 'far', engine.gameTick);
        step(engine, 3);
        expect(out(hero)).toBeGreaterThan(LENGTH - 2);
        expect(isWalking(hero)).toBe(false);
    });

    it('knocked back: it is held at the end', () => {
        const { engine, hero } = battle();
        hero.applyKnockback(
            {
                knockbackVector: { x: 200, y: 60 },
                knockbackAirTime: 0.2,
                knockbackSlideTime: 0.2,
                knockbackSource: { unitId: 'binder', abilityId: 'test_push' },
            },
            engine.eventBus,
        );
        step(engine, 0.6, () => expect(out(hero)).toBeLessThanOrEqual(LENGTH + ROUNDING));
        expect(out(hero)).toBeGreaterThan(LENGTH - 5);
    });

    it('dashing past the end beside a post: the dash stops at the post, not in it', () => {
        const { engine, hero } = battle();
        // The straight way down is open, but where the chain bends it there is a post.
        engine.terrainManager!.replaceFloorTile(6, 8, TerrainType.Brick);
        hero.x = 282;
        hero.y = 195;
        const dash = CastBehaviours.Dash().withMaxDistance(140).resolveDisplacement({ caster: hero, engine }, hero.x, 345);
        const end = { x: hero.x + dash.dx, y: hero.y + dash.dy };
        expect(engine.terrainManager!.isPassable(end.x, end.y)).toBe(true);
        expect(Math.hypot(end.x - STAKE.x, end.y - STAKE.y)).toBeLessThanOrEqual(LENGTH + ROUNDING);
        // It still gets as far as the post.
        expect(end.y).toBeGreaterThan(300);
    });

    it('teleported: it is pulled back the same tick, unharmed', () => {
        const { engine, hero } = battle();
        const hp = hero.hp;
        hero.x = 640;
        hero.y = 340;
        step(engine, FIXED_DT);
        expect(out(hero)).toBeLessThanOrEqual(LENGTH + ROUNDING);
        expect(hero.hp).toBe(hp);
    });

    it('teleported behind a wall: it is set down on open floor on the near side', () => {
        const { engine, hero } = battle();
        for (let row = 0; row < 14; row++) engine.terrainManager!.replaceFloorTile(10, row, TerrainType.Brick);
        hero.x = 500;
        step(engine, FIXED_DT);
        expect(out(hero)).toBeLessThanOrEqual(LENGTH + ROUNDING);
        expect(engine.terrainManager!.isPassable(hero.x, hero.y)).toBe(true);
    });
});

describe('what ends a chain', () => {
    it('its time running out, and the stake that was only there for it goes too', () => {
        const { engine, hero, stake } = battle({ expiresAt: 0.5, dropsAnchor: true });
        step(engine, 0.4);
        expect(chainOn(hero)).not.toBeNull();
        step(engine, 0.2);
        expect(chainOn(hero)).toBeNull();
        expect(brokenChains(engine)).toHaveLength(1);
        expect(engine.getUnit(stake.id)).toBeUndefined();
        expect(engine.getCorpse(stake.id)).toBeUndefined();
    });

    it('the death of its anchor', () => {
        const { engine, hero, stake } = battle();
        stake.takeDamage(100000, hero.id, engine.eventBus);
        step(engine, 2 * FIXED_DT);
        expect(chainOn(hero)).toBeNull();
        expect(brokenChains(engine)).toHaveLength(1);
    });

    it('the death of whoever put it on, stake included', () => {
        const { engine, hero, stake, binder } = battle({ dropsAnchor: true });
        binder.takeDamage(100000, hero.id, engine.eventBus);
        step(engine, 0.1);
        expect(chainOn(hero)).toBeNull();
        expect(engine.getUnit(stake.id)).toBeUndefined();
    });

    it('a stake two units are chained to stays until the last chain is off', () => {
        const { engine, hero, stake } = battle({ dropsAnchor: true });
        const other = placeTargetDummy(engine, { x: 220, y: 300 }, 'other');
        chainUnit(engine, other, chainOn(hero)!);
        releaseChain(engine, hero);
        step(engine, 0.1);
        expect(engine.getUnit(stake.id)).toBe(stake);
        releaseChain(engine, other);
        step(engine, 0.1);
        expect(engine.getUnit(stake.id)).toBeUndefined();
    });

    it('a new chain: the unit carries only that one', () => {
        const { engine, hero, stake, binder } = battle({ dropsAnchor: true });
        chainUnit(engine, hero, { ...chainOn(hero)!, anchorUnitId: binder.id, lengthPx: 400, dropsAnchor: undefined });
        step(engine, 0.1);
        expect(chainOn(hero)?.anchorUnitId).toBe(binder.id);
        expect(engine.getUnit(stake.id)).toBeUndefined();
        expect(engine.getUnit(binder.id)).toBe(binder);
    });
});

describe('a chain that changes length', () => {
    it('drags its unit along when it is pulled in, without harming it', () => {
        const { engine, hero } = battle({ change: { toPx: 50, pxPerSec: 60 } });
        const hp = hero.hp;
        step(engine, 2);
        expect(chainOn(hero)?.lengthPx).toBe(50);
        expect(chainOn(hero)?.change).toBeUndefined();
        expect(out(hero)).toBeLessThanOrEqual(50 + ROUNDING);
        expect(hero.hp).toBe(hp);
    });

    it('does not get shorter while something solid is in between', () => {
        const { engine, hero } = battle({ change: { toPx: 50, pxPerSec: 60 } });
        engine.terrainManager!.replaceFloorTile(6, 5, TerrainType.Brick);
        step(engine, 2);
        expect(chainOn(hero)?.lengthPx).toBe(LENGTH);
        expect(out(hero)).toBeCloseTo(80, 3);

        engine.terrainManager!.replaceFloorTile(6, 5, TerrainType.Grass);
        step(engine, 2);
        expect(out(hero)).toBeLessThanOrEqual(50 + ROUNDING);
    });

    it('lets a walk go on while it is paid out', () => {
        const { engine, hero } = battle({ lengthPx: 80, change: { toPx: LENGTH, pxPerSec: 30 } });
        walkTo(engine, hero, { x: 620, y: 220 });
        step(engine, 1);
        expect(isWalking(hero)).toBe(true);
        step(engine, 2);
        expect(out(hero)).toBeGreaterThan(LENGTH - 2);
        expect(isWalking(hero)).toBe(false);
    });
});

describe('chain lookups', () => {
    const GAPS = { minStretch: 0.85, anchorGapPx: 15, unitGapPx: 15 };

    it('finds a tight chain across a path and ignores a slack one', () => {
        const { engine, hero } = battle({ lengthPx: 90 });
        const from = { x: 260, y: 100 };
        const to = { x: 260, y: 340 };
        const crossing = findChainAcross(engine, from, to, GAPS);
        expect(crossing?.chain.unitId).toBe(hero.id);
        expect(crossing?.x).toBeCloseTo(260);
        expect(crossing?.y).toBeCloseTo(220);

        chainUnit(engine, hero, { ...chainOn(hero)!, lengthPx: 200 });
        expect(findChainAcross(engine, from, to, GAPS)).toBeNull();
    });

    it('does not count a path that meets the chain at one of its bodies, or not at all', () => {
        const { engine } = battle({ lengthPx: 90 });
        const down = (x: number) => findChainAcross(engine, { x, y: 100 }, { x, y: 340 }, GAPS);
        expect(down(STAKE.x + 5)).toBeNull();
        expect(down(295)).toBeNull();
        expect(down(330)).toBeNull();
    });

    it('leaves a spot alone for a unit without a chain', () => {
        const { engine, binder } = battle();
        expect(clampToChain(engine, binder, 700, 40)).toEqual({ x: 700, y: 40 });
    });
});

describe('snapshots', () => {
    it('a chain survives toJSON / fromJSON and still holds', () => {
        const { engine, hero } = battle({ expiresAt: 10, change: { toPx: 100, pxPerSec: 20 }, dropsAnchor: true });
        step(engine, 0.25);
        const before = structuredClone(chainOn(hero)!);

        const loaded = GameEngine.fromJSON(
            JSON.parse(JSON.stringify(engine.toJSON())),
            TINY_BATTLE_PLAYER_ID,
            engine.terrainManager,
        );
        const loadedHero = loaded.getUnit(hero.id)!;
        expect(chainOn(loadedHero)).toEqual(before);

        loadedHero.x = 640;
        step(loaded, FIXED_DT);
        expect(out(loadedHero)).toBeLessThanOrEqual(LENGTH + ROUNDING);
    });
});
