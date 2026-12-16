/**
 * CastBehaviours.StretchLeash / ReelToLeash on a grounded tethered unit, driven with hand-built tick contexts:
 * the stretch reaches past the leash, the reel pulls back monotonically to exactly the leash edge and releases
 * the stretch, an interrupt releases it, and an untethered caster is left alone.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { buildTinyBattleEngine, placeTargetDummy, TINY_BATTLE_PLAYER_ID } from '../../testing/harness/buildTinyBattleEngine';
import type { GameEngine } from '../../game/GameEngine';
import type { Unit } from '../../game/units/Unit';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { anchorNodeToGround, getNodeLeashStretch, stretchNodeLeash } from '../../game/units/components/nodeTree';
import type { AbilityEngineContext } from '../AbilityEngineContext';
import type { CastBehaviourInterruptContext, CastBehaviourTickContext } from '../castBehaviourTypes';
import { CastBehaviours } from './index';

const cell = (n: number): number => n * CELL_SIZE + CELL_SIZE / 2;
const LEASH = 2 * CELL_SIZE;
const REACH = 200;

let engine: GameEngine;
afterEach(() => engine?.destroy());

function groundedNode(): { node: Unit; anchor: { x: number; y: number } } {
    engine = buildTinyBattleEngine({ gridW: 30, gridH: 24, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    const anchor = { x: cell(10), y: cell(10) };
    const node = placeTargetDummy(engine, { ...anchor }, 'snap');
    anchorNodeToGround(node, anchor, { tetherMaxLength: LEASH });
    return { node, anchor };
}

function tickCtx(
    caster: Unit,
    windowProgress: number,
    prevWindowProgress: number,
    flags: { first?: boolean; last?: boolean } = {},
): CastBehaviourTickContext {
    return {
        caster,
        abilityId: 'test',
        target: undefined,
        allTargets: [],
        castPayload: null,
        behaviourPayload: null,
        setBehaviourPayload: () => {},
        engine: engine as unknown as AbilityEngineContext,
        windowProgress,
        prevWindowProgress,
        isFirstTick: flags.first ?? false,
        isLastTick: flags.last ?? false,
    } as unknown as CastBehaviourTickContext;
}

const interruptCtx = (caster: Unit): CastBehaviourInterruptContext =>
    ({ ...tickCtx(caster, 0, 0) }) as unknown as CastBehaviourInterruptContext;

const distFrom = (u: Unit, p: { x: number; y: number }): number => Math.hypot(u.x - p.x, u.y - p.y);

describe('StretchLeash', () => {
    it('stretches to current length + reach on the first tick and never below the current length after', () => {
        const { node, anchor } = groundedNode();
        const stretch = CastBehaviours.StretchLeash({ reachPx: REACH });
        stretch.onTick(tickCtx(node, 0, 0, { first: true }));
        expect(getNodeLeashStretch(node)).toBeCloseTo(0 + REACH, 6);
        // The caster lunges past the stretch (e.g. a later interval): the stretch follows its length.
        node.x = anchor.x + REACH + 50;
        stretch.onTick(tickCtx(node, 0.5, 0.25));
        expect(getNodeLeashStretch(node)).toBeCloseTo(REACH + 50, 6);
    });

    it('accepts a function reach', () => {
        const { node } = groundedNode();
        CastBehaviours.StretchLeash({ reachPx: () => 77 }).onTick(tickCtx(node, 0, 0, { first: true }));
        expect(getNodeLeashStretch(node)).toBeCloseTo(77, 6);
    });

    it('an interrupt releases the stretch', () => {
        const { node } = groundedNode();
        const stretch = CastBehaviours.StretchLeash({ reachPx: REACH });
        stretch.onTick(tickCtx(node, 0, 0, { first: true }));
        stretch.onInterrupt(interruptCtx(node));
        expect(getNodeLeashStretch(node)).toBeNull();
    });
});

describe('ReelToLeash', () => {
    it('pulls back monotonically to exactly the leash edge and releases the stretch on the last tick', () => {
        const { node, anchor } = groundedNode();
        node.y = anchor.y;
        node.x = anchor.x + LEASH + 120;
        stretchNodeLeash(node, LEASH + 120);
        const reel = CastBehaviours.ReelToLeash();
        const steps = 10;
        let prevDist = distFrom(node, anchor);
        for (let i = 1; i <= steps; i++) {
            reel.onTick(tickCtx(node, i / steps, (i - 1) / steps, { last: i === steps }));
            const d = distFrom(node, anchor);
            expect(d).toBeLessThanOrEqual(prevDist + 1e-9);
            expect(d).toBeGreaterThanOrEqual(LEASH - 1e-6);
            if (i < steps) expect(getNodeLeashStretch(node)).toBeCloseTo(d, 6);
            prevDist = d;
        }
        expect(distFrom(node, anchor)).toBeCloseTo(LEASH, 6);
        expect(node.y).toBeCloseTo(anchor.y, 6);
        expect(getNodeLeashStretch(node)).toBeNull();
    });

    it('does nothing to a node already inside its leash, apart from releasing on the last tick', () => {
        const { node, anchor } = groundedNode();
        node.x = anchor.x + 10;
        stretchNodeLeash(node, LEASH + 50);
        const reel = CastBehaviours.ReelToLeash();
        reel.onTick(tickCtx(node, 0.5, 0));
        expect(node.x).toBeCloseTo(anchor.x + 10, 6);
        expect(getNodeLeashStretch(node)).toBe(LEASH + 50);
        reel.onTick(tickCtx(node, 1, 0.5, { last: true }));
        expect(node.x).toBeCloseTo(anchor.x + 10, 6);
        expect(getNodeLeashStretch(node)).toBeNull();
    });

    it('an interrupt releases the stretch', () => {
        const { node } = groundedNode();
        stretchNodeLeash(node, LEASH + 50);
        CastBehaviours.ReelToLeash().onInterrupt(interruptCtx(node));
        expect(getNodeLeashStretch(node)).toBeNull();
    });
});

describe('untethered caster', () => {
    it('both behaviours leave it alone', () => {
        engine = buildTinyBattleEngine({ gridW: 30, gridH: 24, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
        const unit = placeTargetDummy(engine, { x: cell(10), y: cell(10) }, 'free');
        const { x, y } = unit;
        CastBehaviours.StretchLeash({ reachPx: REACH }).onTick(tickCtx(unit, 0, 0, { first: true }));
        CastBehaviours.ReelToLeash().onTick(tickCtx(unit, 1, 0.5, { last: true }));
        expect(unit.x).toBe(x);
        expect(unit.y).toBe(y);
        expect(getNodeLeashStretch(unit)).toBeNull();
    });
});
