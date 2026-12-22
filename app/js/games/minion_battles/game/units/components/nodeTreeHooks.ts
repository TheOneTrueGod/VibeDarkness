/**
 * `nodeTree` component hooks (state and API in `nodeTree.ts`).
 *
 * - `tick`: the leash. A tethered child farther than its allowed length (`effectiveLeashLength`: the leash, burrow
 *   slack or a cast's deliberate stretch) from its parent (or its ground anchor) is pulled back to exactly that length
 *   (covers knockback, nudges and anything else that moved it). A deliberate stretch (`leashStretchPx`) is released
 *   first when the unit has no active cast left, so the node snaps back the same tick.
 * - `onDeath` (per unit, runs on every client from the `unit_died` listener):
 *     1. fires the unit's own `onDeath` callback,
 *     2. if it was tethered, its vine becomes Briar on the tiles it covered (`placeBriar`) or withers (see below),
 *     3. removes it from its parent's living children and, if that emptied the list, fires the parent's
 *        `onLastChildDied` callback,
 *     4. Severance and regrowth (Heart-style roots only).
 *   A parent's death does NOT cascade: its children stay alive, their tethers simply stop existing (a dead end).
 *
 * Grounded trees (the top node has a `groundAnchor`, `nodeTree.ts`): a grounded tree passes no damage on, so
 * Severance never applies in one. A killed node's Stem (to its parent, or to the anchor for the top node) withers when
 * the top's `stemDeath` is `'wither'`, else lays Briar; a dismissal always lays Briar. A node whose parent is already
 * dead has no Stem left, so its death lays nothing.
 *
 * Callbacks are named and resolved from a registry, so defs stay data and nothing is a closure on a unit:
 * `registerNodeTreeCallback('openShell', (unit, ctx, event) => { ... })`. An unknown id does nothing.
 */

import type { Unit } from '../Unit';
import { isUnitBurrowing } from './burrowingNow';
import type { UnitComponentContext, UnitComponentHooks } from './unitComponentHooks';
import {
    getTetherSegment,
    clampToLeash,
    tetherCoveredTiles,
    tetherVinePoints,
    STEM_WITHER_EFFECT_TYPE,
} from '../../tethers/tether';
import {
    findNodeTreeRoot,
    getNodeGroundAnchor,
    nodeTreeOptionsOf,
    peekNodeTreeState,
    rootHasRegrowth,
    effectiveLeashLength,
} from './nodeTree';
import { openNodeRegrowth } from './nodeRegrowthHooks';
import { enemyHealthMultiplierFor } from '../enemyHealthScaling';
import { Effect } from '../../effects/Effect';

export type NodeTreeCallbackEvent = 'onLastChildDied' | 'onDeath';

/** `unit` is the node the callback is registered on (the parent for `onLastChildDied`); `child` is the one that died. */
export type NodeTreeCallback = (
    unit: Unit,
    ctx: UnitComponentContext,
    event: NodeTreeCallbackEvent,
    child?: Unit,
) => void;

const CALLBACKS = new Map<string, NodeTreeCallback>();

/** Register a named callback. Returns an unregister function (for tests). Re-registering an id replaces it. */
export function registerNodeTreeCallback(id: string, handler: NodeTreeCallback): () => void {
    CALLBACKS.set(id, handler);
    return () => {
        if (CALLBACKS.get(id) === handler) CALLBACKS.delete(id);
    };
}

function fire(
    unit: Unit,
    ctx: UnitComponentContext,
    event: NodeTreeCallbackEvent,
    child?: Unit,
): void {
    const id = nodeTreeOptionsOf(unit)?.[event];
    if (id) CALLBACKS.get(id)?.(unit, ctx, event, child);
}

/**
 * Pull one tethered child back inside its leash. Exported for tests.
 *
 * While the PARENT is burrowing (a hop, a round move), the child is not dragged: the Stem stretches and the extra
 * length is kept as slack (`leashSlackPx`) until the child is back within its leash, so a node left behind stays put
 * until it decides to move. Anything that moves the CHILD (a knockback, a nudge) is still clamped.
 * A grounded node is always clamped to its anchor (the anchor never burrows, so there is no slack).
 *
 * A deliberate stretch (`stretchNodeLeash`) lengthens the leash while the cast that set it runs. Safety net: with no
 * active cast left, the stretch is released here, before the clamp.
 */
export function applyLeash(child: Unit, ctx: UnitComponentContext): void {
    const state = peekNodeTreeState(child);
    const seg = getTetherSegment(ctx.engine, child);
    if (!seg || !state || state.tetherMaxLength === null) return;
    if (state.leashStretchPx !== null && child.activeAbilities.length === 0) state.leashStretchPx = null;
    const length = Math.hypot(child.x - seg.ax, child.y - seg.ay);
    if (state.leashSlackPx !== null && (length <= state.tetherMaxLength || seg.parentId === null)) state.leashSlackPx = null;
    const parent = seg.parentId !== null ? ctx.engine.getUnit(seg.parentId) : undefined;
    if (parent && length > (effectiveLeashLength(state) ?? Infinity) && isUnitBurrowing(parent)) {
        state.leashSlackPx = length;
        return;
    }
    const clamped = clampToLeash(seg.ax, seg.ay, child.x, child.y, effectiveLeashLength(state) ?? seg.maxLength);
    if (clamped.x !== child.x || clamped.y !== child.y) {
        child.x = clamped.x;
        child.y = clamped.y;
    }
}

/** Seconds a withering Stem takes to fade out. */
export const STEM_WITHER_SECONDS = 0.6;

/**
 * Run the death handling for one node. Exported for tests; the dispatcher calls it from `onDeath`.
 * `killerUnitId` is who dealt the killing blow (null for a dismissal or an environmental death); Severance credits it.
 */
export function resolveNodeDeath(unit: Unit, ctx: UnitComponentContext, killerUnitId: string | null = null): void {
    const state = peekNodeTreeState(unit);
    if (!state || state.resolved) return;
    state.resolved = true;

    fire(unit, ctx, 'onDeath');

    const parent = state.parentId !== null ? ctx.engine.getUnit(state.parentId) : undefined;
    const root = findNodeTreeRoot(unit, (id) => ctx.engine.getUnit(id));
    const groundAnchor = getNodeGroundAnchor(root);
    const grounded = groundAnchor !== null;
    const rootOptions = root !== unit ? nodeTreeOptionsOf(root) : undefined;
    const withers = grounded
        ? !state.dismissed && groundAnchor.stemDeath === 'wither'
        : !state.dismissed
            && rootOptions?.stemDeath === 'witherWhileRegrowing'
            && root.isAlive()
            && rootHasRegrowth(root);

    // The Stem's top end: the parent's position (units stay in `units`, so a dead one still has one), or the anchor.
    // In a grounded tree a dead parent's Stem is already gone, so there is nothing to break.
    let stemTop: { x: number; y: number } | null = null;
    if (state.tetherMaxLength !== null) {
        if (parent) {
            if (!grounded || parent.isAlive()) stemTop = { x: parent.x, y: parent.y };
        } else if (state.groundAnchor) {
            stemTop = { x: state.groundAnchor.x, y: state.groundAnchor.y };
        }
    }
    if (stemTop) {
        if (withers) {
            addStemWitherEffect(ctx, stemTop, unit);
        } else if (ctx.engine.terrainManager) {
            // The vine becomes Briar where it lay.
            const tiles = tetherCoveredTiles(stemTop.x, stemTop.y, unit.x, unit.y);
            ctx.engine.terrainManager.placeBriar(tiles);
        }
    }

    const parentState = parent ? peekNodeTreeState(parent) : undefined;
    if (parent && parentState) {
        const had = parentState.childIds.length;
        parentState.childIds = parentState.childIds.filter((id) => id !== unit.id);
        if (had > 0 && parentState.childIds.length === 0) fire(parent, ctx, 'onLastChildDied', unit);
    }

    // Severance: a kill (not a dismissal) costs the root health, ignoring its Shell and any Bared bonus.
    // A grounded tree passes no damage on: its top is a node, never a Heart-style root.
    const severance = grounded ? undefined : rootOptions?.severance;
    if (severance && !state.dismissed && root.isAlive()) {
        const scale = severance.scaleWithEnemyHealth
            ? enemyHealthMultiplierFor(root.characterId, ctx.engine.enemyScalingPlayerCount)
            : 1;
        const amount = Math.max(0, Math.round(severance.damage * scale));
        if (amount > 0) root.takeDamage(amount, killerUnitId ?? unit.id, ctx.eventBus, {
            ignoreTargetModifiers: true,
            source: { kind: 'buff', buffType: 'nodeTree' },
        });
    }

    // Regrowth: the root's last node was killed, so it opens (after Severance, so a hit that sends it into a retreat
    // opens nothing). A dismissal never opens it.
    if (!state.dismissed && parent && parent === root && parentState && parentState.childIds.length === 0) {
        openNodeRegrowth(root, ctx);
    }
}

/** Render-only: the Stem from `top` (its parent's position or ground anchor) to a node that just died fades out. */
function addStemWitherEffect(ctx: UnitComponentContext, top: { x: number; y: number }, child: Unit): void {
    const points = tetherVinePoints(
        { ax: top.x, ay: top.y, bx: child.x, by: child.y, childId: child.id },
        ctx.gameTime,
    );
    ctx.engine.addEffect(
        new Effect({
            x: top.x,
            y: top.y,
            duration: STEM_WITHER_SECONDS,
            effectType: STEM_WITHER_EFFECT_TYPE,
            effectData: { points: points.map((p) => ({ x: p.x - top.x, y: p.y - top.y })) },
        }),
    );
}

export const NODE_TREE_HOOKS: UnitComponentHooks = {
    tick(ctx) {
        for (const unit of ctx.units) {
            if (!unit.isAlive()) continue;
            const state = peekNodeTreeState(unit);
            if (state && state.tetherMaxLength !== null) applyLeash(unit, ctx);
        }
    },
    onDeath(unit, ctx, killerUnitId) {
        resolveNodeDeath(unit, ctx, killerUnitId ?? null);
    },
};
