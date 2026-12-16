/**
 * Deliberate leash stretch on the `nodeTree` component (`stretchNodeLeash` / `releaseNodeLeashStretch`) and the
 * per-kind leash a grower reads (`NodeTreeOptions.leashBeyondSpotPx`). Covers the leash tick honouring a stretch only
 * while a cast runs, serialization, burrow slack staying as it was, and the grower's leash.
 */

import { afterEach, describe, expect, it } from 'vitest';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import type { GameEngine } from '../../GameEngine';
import type { Unit } from '../Unit';
import type { ActiveAbility } from '../../types';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { createUnitFromSpawnConfig } from '../index';
import { serializeUnit } from '../unitToJSON';
import { applySerializedUnitState } from '../unitFromJSON';
import { componentSpec } from './unitComponent';
import type { UnitComponentContext } from './unitComponentHooks';
import {
    anchorNodeToGround,
    effectiveLeashLength,
    getNodeLeashStretch,
    linkNodeChild,
    NODE_TREE_COMPONENT,
    nodeTreeOptionsOf,
    peekNodeTreeState,
    releaseNodeLeashStretch,
    setNodeLeashStretch,
    setNodeTetherMaxLength,
    stretchNodeLeash,
    type NodeTreeOptions,
} from './nodeTree';
import { applyLeash } from './nodeTreeHooks';
import { getTetherSegment } from '../../tethers/tether';
import { getUnitDefEntry } from '../unit_defs/unitDef';
import { CREEPER_ID, STEM_LEASH_PX } from '../../../card_defs/16_enemy_garden_heart/gardenHeartConstants';
import { growGroundedGardenTree, type GardenGrowContext } from '../../gardenHeart/growGardenTree';

const cell = (n: number): number => n * CELL_SIZE + CELL_SIZE / 2;
const LEASH = 2 * CELL_SIZE;

let engine: GameEngine;
afterEach(() => engine?.destroy());

/** A grounded node standing on its anchor at (10, 10), with a 2-tile leash. */
function groundedNode(): { node: Unit; anchor: { x: number; y: number } } {
    engine = buildTinyBattleEngine({ gridW: 30, gridH: 24, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
    const anchor = { x: cell(10), y: cell(10) };
    const node = placeTargetDummy(engine, { x: anchor.x, y: anchor.y }, 'snap');
    anchorNodeToGround(node, anchor, { tetherMaxLength: LEASH });
    return { node, anchor };
}

const leashCtx = (): UnitComponentContext => ({ engine } as unknown as UnitComponentContext);

/** A cast-shaped entry, enough for the leash tick's "has an active cast" check. */
function fakeCast(): ActiveAbility {
    return { abilityId: 'test-cast', startTime: 0, targets: [] } as ActiveAbility;
}

function distFrom(unit: Unit, p: { x: number; y: number }): number {
    return Math.hypot(unit.x - p.x, unit.y - p.y);
}

describe('deliberate leash stretch', () => {
    it('a node past its leash but inside the stretch is not clamped while it has an active cast', () => {
        const { node, anchor } = groundedNode();
        stretchNodeLeash(node, 5 * CELL_SIZE);
        expect(getNodeLeashStretch(node)).toBe(5 * CELL_SIZE);
        node.activeAbilities.push(fakeCast());
        node.x = anchor.x + 4 * CELL_SIZE;
        applyLeash(node, leashCtx());
        expect(distFrom(node, anchor)).toBeCloseTo(4 * CELL_SIZE, 6);
        expect(getTetherSegment(engine, node)!.maxLength).toBe(5 * CELL_SIZE);
        // Past the stretch it is still clamped, to the stretch.
        node.x = anchor.x + 8 * CELL_SIZE;
        applyLeash(node, leashCtx());
        expect(distFrom(node, anchor)).toBeCloseTo(5 * CELL_SIZE, 6);
        // Coming back inside the leash does not clear a stretch (unlike burrow slack).
        node.x = anchor.x + CELL_SIZE;
        applyLeash(node, leashCtx());
        expect(getNodeLeashStretch(node)).toBe(5 * CELL_SIZE);
    });

    it('with no active cast the stretch is released and the node is clamped back to its leash', () => {
        const { node, anchor } = groundedNode();
        stretchNodeLeash(node, 5 * CELL_SIZE);
        node.x = anchor.x + 4 * CELL_SIZE;
        applyLeash(node, leashCtx());
        expect(getNodeLeashStretch(node)).toBeNull();
        expect(distFrom(node, anchor)).toBeCloseTo(LEASH, 6);
    });

    it('the engine tick releases a stretch left by no cast', () => {
        const { node, anchor } = groundedNode();
        stretchNodeLeash(node, 5 * CELL_SIZE);
        node.x = anchor.x + 4 * CELL_SIZE;
        engine.stepSimulationFixedTicks(1);
        expect(getNodeLeashStretch(node)).toBeNull();
        expect(distFrom(node, anchor)).toBeCloseTo(LEASH, 3);
    });

    it('stretch never shortens; set does; release clears; untethered units are ignored', () => {
        const { node } = groundedNode();
        stretchNodeLeash(node, 4 * CELL_SIZE);
        stretchNodeLeash(node, 3 * CELL_SIZE);
        expect(getNodeLeashStretch(node)).toBe(4 * CELL_SIZE);
        setNodeLeashStretch(node, 3 * CELL_SIZE);
        expect(getNodeLeashStretch(node)).toBe(3 * CELL_SIZE);
        expect(effectiveLeashLength(peekNodeTreeState(node)!)).toBe(3 * CELL_SIZE);
        releaseNodeLeashStretch(node);
        expect(getNodeLeashStretch(node)).toBeNull();
        expect(effectiveLeashLength(peekNodeTreeState(node)!)).toBe(LEASH);

        const loose = placeTargetDummy(engine, { x: cell(20), y: cell(10) }, 'loose');
        stretchNodeLeash(loose, 100);
        setNodeLeashStretch(loose, 100);
        setNodeTetherMaxLength(loose, 100);
        expect(getNodeLeashStretch(loose)).toBeNull();
        expect(peekNodeTreeState(loose)?.tetherMaxLength ?? null).toBeNull();
    });

    it('round-trips leashStretchPx through toJSON / fromJSON', () => {
        const { node } = groundedNode();
        const fresh = JSON.parse(JSON.stringify(serializeUnit(node, 0))) as Record<string, unknown>;
        expect('nodeLeashStretch' in fresh).toBe(false);

        stretchNodeLeash(node, 3.5 * CELL_SIZE);
        const data = JSON.parse(JSON.stringify(serializeUnit(node, 0))) as Record<string, unknown>;
        expect(data.nodeLeashStretch).toBe(3.5 * CELL_SIZE);
        const copy = createUnitFromSpawnConfig(
            { id: 'snap2', characterId: node.characterId, name: 'c', hp: 10, x: node.x, y: node.y, teamId: 'enemy', ownerId: 'ai' },
            engine.eventBus,
            engine,
        );
        applySerializedUnitState(copy, data, engine.eventBus, 0);
        expect(getNodeLeashStretch(copy)).toBe(3.5 * CELL_SIZE);
        expect(peekNodeTreeState(copy)?.tetherMaxLength).toBe(LEASH);

        const state = NODE_TREE_COMPONENT.create(undefined);
        NODE_TREE_COMPONENT.fromJSON(state, NODE_TREE_COMPONENT.toJSON({ ...state, tetherMaxLength: 10, leashStretchPx: 42 }));
        expect(state.leashStretchPx).toBe(42);
        NODE_TREE_COMPONENT.fromJSON(state, {});
        expect(state.leashStretchPx).toBeNull();
    });

    it('burrow slack still clears once the node is back inside its leash, and a stretch does not', () => {
        engine = buildTinyBattleEngine({ gridW: 30, gridH: 24, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
        const parent = placeTargetDummy(engine, { x: cell(10), y: cell(10) }, 'parent');
        const child = placeTargetDummy(engine, { x: cell(11), y: cell(10) }, 'child');
        linkNodeChild(parent, child, { tetherMaxLength: LEASH });
        const state = peekNodeTreeState(child)!;
        state.leashSlackPx = 6 * CELL_SIZE;
        stretchNodeLeash(child, 5 * CELL_SIZE);
        child.activeAbilities.push(fakeCast());
        applyLeash(child, leashCtx());
        expect(state.leashSlackPx).toBeNull();
        expect(getNodeLeashStretch(child)).toBe(5 * CELL_SIZE);
    });
});

describe('per-kind leash (leashBeyondSpotPx)', () => {
    it('setNodeTetherMaxLength changes an existing tether', () => {
        const { node } = groundedNode();
        setNodeTetherMaxLength(node, 3 * CELL_SIZE);
        expect(getTetherSegment(engine, node)!.maxLength).toBe(3 * CELL_SIZE);
    });

    it('a kind whose nodeTree options set leashBeyondSpotPx grows with leash = spot distance + that value', () => {
        engine = buildTinyBattleEngine({ gridW: 30, gridH: 24, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
        const def = getUnitDefEntry(CREEPER_ID)!;
        const original = def.components;
        const beyond = 2 * CELL_SIZE;
        // Test-only variant of an existing kind: its nodeTree spec also carries a per-kind leash.
        def.components = (original ?? []).map((spec) =>
            spec.type === NODE_TREE_COMPONENT
                ? componentSpec(NODE_TREE_COMPONENT, { ...(spec.options as NodeTreeOptions | undefined), leashBeyondSpotPx: beyond })
                : spec,
        );
        try {
            const anchor = { x: cell(10), y: cell(10) };
            const grown = growGroundedGardenTree(engine as unknown as GardenGrowContext, anchor, [
                { key: 'top', kind: CREEPER_ID, parent: null, angleDeg: 0, distancePx: 0 },
                { key: 'bud', kind: CREEPER_ID, parent: 'top', angleDeg: 0, distancePx: 3 * CELL_SIZE },
            ]);
            const top = grown.get('top')!;
            const bud = grown.get('bud')!;
            expect(nodeTreeOptionsOf(top)?.leashBeyondSpotPx).toBe(beyond);
            // Standing on its anchor: the leash is just the per-kind reach.
            expect(peekNodeTreeState(top)!.tetherMaxLength).toBeCloseTo(distFrom(top, anchor) + beyond, 6);
            expect(peekNodeTreeState(top)!.tetherMaxLength).toBeCloseTo(beyond, 0);
            expect(peekNodeTreeState(bud)!.tetherMaxLength).toBeCloseTo(distFrom(bud, top) + beyond, 6);
        } finally {
            def.components = original;
        }
    });

    it('kinds without it keep the default leash', () => {
        engine = buildTinyBattleEngine({ gridW: 30, gridH: 24, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
        const top = growGroundedGardenTree(engine as unknown as GardenGrowContext, { x: cell(10), y: cell(10) }, [
            { key: 'top', kind: CREEPER_ID, parent: null, angleDeg: 0, distancePx: 0 },
        ]).get('top')!;
        expect(nodeTreeOptionsOf(top)?.leashBeyondSpotPx).toBeUndefined();
        expect(peekNodeTreeState(top)!.tetherMaxLength).toBe(STEM_LEASH_PX);
    });
});
