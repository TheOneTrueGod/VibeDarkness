/**
 * `nodeTree` component: a unit's place in a tree of linked units (a parent and its children), plus an optional Stem
 * tether to its parent. State and the public API; hooks, callbacks and the leash live in `nodeTreeHooks.ts`.
 *
 * Reusable engine piece: nothing here names the Garden Heart. Any boss with sub-units (nodes) can use it.
 *
 * ## Model
 * - `parentId`: the unit this one hangs off, or null for a root.
 * - `childIds`: the LIVING children, in link order. A child removes itself when it dies, so
 *   `childIds.length > 0` IS "has living children" (the condition needs only the unit, never the engine).
 * - `tetherMaxLength`: set on the CHILD when it is linked with a tether. It is the leash (px between the two
 *   unit centres). The tether body itself is derived from the two unit positions (`game/tethers/tether.ts`), so it
 *   serializes with the units and needs no engine-level state.
 * - `groundAnchor`: a node with NO parent may instead be GROUNDED (`anchorNodeToGround`): its Stem runs from a fixed
 *   ground point to the node, with `tetherMaxLength` as the leash. It is drawn, leashed and walk-blocking like any
 *   other Stem. When the node dies its Stem withers (`stemDeath: 'wither'`, default) or lays Briar (`'briar'`).
 *   Children hang off a grounded node exactly as they hang off any parent, so chains work unchanged
 *   (`Bud -> Knot -> ground`). The tree's top (`findNodeTreeRoot`) is then the grounded node, and a grounded tree
 *   passes no damage on: Severance never applies (`nodeTreeHooks.ts`). `nodeTreeTopPoint` is the point a tree hangs
 *   from (the anchor when grounded), e.g. for hop rules.
 * - `leashSlackPx`: burrow slack. The parent burrowed away and left the child past its leash; the Stem stretches
 *   instead of dragging it, and the slack clears itself as soon as the child is back inside its leash.
 * - `leashStretchPx`: a DELIBERATE stretch. A cast lets the node reach past its leash (`stretchNodeLeash`, e.g. a
 *   lunge) and holds it there until the cast lets go (`setNodeLeashStretch` to reel it in, `releaseNodeLeashStretch`).
 *   It is not cleared by coming back inside the leash. Safety net: the leash tick releases it whenever the unit has
 *   no active cast, so a cast that ended some other way never leaves a node over-long.
 * - The Stem's current allowed length is the longest of the three (`effectiveLeashLength`).
 *
 * ## Declaring and linking
 * A def may declare the component to attach callbacks:
 * `componentSpec(NODE_TREE_COMPONENT, { onLastChildDied: 'openShell', onDeath: 'someId' })`.
 * Callback ids are resolved from `registerNodeTreeCallback` (see `nodeTreeHooks.ts`), so defs stay plain data.
 * Units that declare nothing get the component attached lazily when linked.
 *
 * Link two existing units with `linkNodeChild(parent, child, { tetherMaxLength })`, or spawn and link in one go
 * with `spawnNodeChild(ctx, parent, spawnDefinition, { tetherMaxLength })` (`nodeTreeSpawn.ts`).
 *
 * ## Condition
 * Importing this module registers the flat-reduction condition `hasLivingChildren` (`NODE_TREE_HAS_LIVING_CHILDREN`),
 * true while the unit still has a living child. Use it as `flatDamageReductions: [{ amount, floor, condition: ... }]`.
 * It also registers `noLivingChildren` (its inverse), for `damageTakenMultipliers: [{ multiplier, condition }]`.
 */

import type { Unit } from '../Unit';
import { registerFlatReductionCondition } from '../flatDamageReduction';
import { defineUnitComponent, findComponentState, getComponentOptions, getComponentState } from './unitComponent';
import { peekPhaseState } from './phaseComponent';

/** Registered flat-reduction condition id: the unit has at least one living node child. */
export const NODE_TREE_HAS_LIVING_CHILDREN = 'hasLivingChildren';

/** What a node's Stem does when the node is killed (declared on the ROOT's `nodeTree` options). */
export type NodeStemDeath = 'briar' | 'witherWhileRegrowing';

/** Id of the regrowth component (Step 4). A root carrying it "has regrowth": see `rootHasRegrowth`. */
export const NODE_REGROWTH_COMPONENT_ID = 'nodeRegrowth';

export interface NodeSeveranceOptions {
    /** Damage the root takes when one of its descendants is killed. */
    damage: number;
    /** Multiply by the enemy health multiplier for the battle's player count. */
    scaleWithEnemyHealth?: boolean;
}

export interface NodeTreeOptions {
    /** Callback id fired on THIS unit when its last living child dies (it had at least one). Fires once per emptying. */
    onLastChildDied?: string;
    /** Callback id fired on THIS unit when it dies. */
    onDeath?: string;
    /**
     * ROOT only. Severance: when any descendant is KILLED, the root takes this damage, ignoring its own damage-taken
     * modifiers (Shell, Bared bonus). It goes through the normal damage path, so a phase threshold still clamps it.
     * A dismissal (`markNodeDismissed`) or an unlink is not a kill and never fires it.
     */
    severance?: NodeSeveranceOptions;
    /**
     * ROOT only. `'briar'` (default): a killed node's Stem becomes Briar. `'witherWhileRegrowing'`: while the root is
     * alive and has regrowth (`rootHasRegrowth`) the Stem just fades out and lays no Briar; a dismissal still lays Briar.
     */
    stemDeath?: NodeStemDeath;
    /**
     * For growers (`growGardenTree`): this kind's own leash, measured past the spot it grows at: leash = distance from
     * its parent (or ground anchor) to that spot + this. Unset: the grower's default.
     */
    leashBeyondSpotPx?: number;
}

/** What a grounded node's Stem does when the node dies. */
export type GroundStemDeath = 'wither' | 'briar';

/** A fixed ground point a parentless node is tethered to (see the header). */
export interface NodeGroundAnchor {
    x: number;
    y: number;
    stemDeath: GroundStemDeath;
}

export interface NodeTreeState {
    parentId: string | null;
    /** The ground point this parentless node is tethered to, or null. Never set together with `parentId`. */
    groundAnchor: NodeGroundAnchor | null;
    /** Living children only. */
    childIds: string[];
    /** Leash length in px when this unit is tethered to its parent (or its ground anchor); null when untethered. */
    tetherMaxLength: number | null;
    /**
     * Slack: the parent burrowed away and left this unit farther off than its leash. The Stem stretches to this length
     * instead of dragging it, until the unit is back within `tetherMaxLength` (then null). See `effectiveLeashLength`.
     */
    leashSlackPx: number | null;
    /**
     * A cast is deliberately stretching the Stem past its leash (`stretchNodeLeash`), up to this length, or null.
     * Unlike `leashSlackPx` it is not cleared when the node comes back inside its leash; the cast releases it
     * (`releaseNodeLeashStretch`). Safety net: the leash tick releases it when the unit has no active cast.
     */
    leashStretchPx: number | null;
    /** The death handling already ran (guards a double `unit_died`). */
    resolved: boolean;
    /**
     * Set just before a dismissal kills this node (`markNodeDismissed`): its death is a retreat, not a kill, so it
     * deals no Severance and always lays Briar. Transient (the unit dies in the same call), so never serialized.
     */
    dismissed: boolean;
    /**
     * The key of the layout slot this node fills (set by whatever grew it, e.g. `growGardenTree`), so regrowth can tell
     * which slots are missing. Null for a node that came from no layout.
     */
    layoutKey: string | null;
}

export const NODE_TREE_COMPONENT = defineUnitComponent<NodeTreeState, NodeTreeOptions>({
    id: 'nodeTree',
    create: () => ({
        parentId: null,
        groundAnchor: null,
        childIds: [],
        tetherMaxLength: null,
        leashSlackPx: null,
        leashStretchPx: null,
        resolved: false,
        dismissed: false,
        layoutKey: null,
    }),
    toJSON: (state) => ({
        ...(state.parentId !== null ? { nodeParentId: state.parentId } : {}),
        ...(state.groundAnchor !== null
            ? { nodeGroundAnchor: { x: state.groundAnchor.x, y: state.groundAnchor.y, stemDeath: state.groundAnchor.stemDeath } }
            : {}),
        ...(state.childIds.length > 0 ? { nodeChildIds: [...state.childIds] } : {}),
        ...(state.tetherMaxLength !== null ? { nodeTetherMaxLength: state.tetherMaxLength } : {}),
        ...(state.leashSlackPx !== null ? { nodeLeashSlack: state.leashSlackPx } : {}),
        ...(state.leashStretchPx !== null ? { nodeLeashStretch: state.leashStretchPx } : {}),
        ...(state.resolved ? { nodeResolved: true } : {}),
        ...(state.layoutKey !== null ? { nodeLayoutKey: state.layoutKey } : {}),
    }),
    fromJSON: (state, data) => {
        state.parentId = typeof data.nodeParentId === 'string' ? data.nodeParentId : null;
        state.groundAnchor = parseGroundAnchor(data.nodeGroundAnchor);
        state.childIds = Array.isArray(data.nodeChildIds)
            ? data.nodeChildIds.filter((id): id is string => typeof id === 'string')
            : [];
        state.tetherMaxLength = typeof data.nodeTetherMaxLength === 'number' ? data.nodeTetherMaxLength : null;
        state.leashSlackPx = typeof data.nodeLeashSlack === 'number' ? data.nodeLeashSlack : null;
        state.leashStretchPx = typeof data.nodeLeashStretch === 'number' ? data.nodeLeashStretch : null;
        state.resolved = data.nodeResolved === true;
        state.layoutKey = typeof data.nodeLayoutKey === 'string' ? data.nodeLayoutKey : null;
    },
});

function parseGroundAnchor(raw: unknown): NodeGroundAnchor | null {
    if (typeof raw !== 'object' || raw === null) return null;
    const { x, y, stemDeath } = raw as Record<string, unknown>;
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { x, y, stemDeath: stemDeath === 'briar' ? 'briar' : 'wither' };
}

export function peekNodeTreeState(unit: Unit): NodeTreeState | undefined {
    return findComponentState(unit, NODE_TREE_COMPONENT);
}

/**
 * How long the Stem may be right now: the leash, or longer while it has slack or a cast is stretching it. Null when
 * untethered.
 */
export function effectiveLeashLength(
    state: Pick<NodeTreeState, 'tetherMaxLength' | 'leashSlackPx' | 'leashStretchPx'>,
): number | null {
    if (state.tetherMaxLength === null) return null;
    return Math.max(state.tetherMaxLength, state.leashSlackPx ?? 0, state.leashStretchPx ?? 0);
}

/** True when the unit's Stem is stretched past its leash (its parent burrowed away from it). */
export function hasLeashSlack(unit: Unit): boolean {
    return (peekNodeTreeState(unit)?.leashSlackPx ?? null) !== null;
}

/**
 * A cast lets the node's Stem reach up to `lengthPx` (never shortens an existing stretch). No-op for an untethered
 * unit. Release it with `releaseNodeLeashStretch` when the cast is done.
 */
export function stretchNodeLeash(unit: Unit, lengthPx: number): void {
    const state = peekNodeTreeState(unit);
    if (!state || state.tetherMaxLength === null) return;
    state.leashStretchPx = Math.max(state.leashStretchPx ?? 0, lengthPx);
}

/** Set the deliberate stretch to exactly `lengthPx`, which may shorten it (a reel uses this). No-op when untethered. */
export function setNodeLeashStretch(unit: Unit, lengthPx: number): void {
    const state = peekNodeTreeState(unit);
    if (!state || state.tetherMaxLength === null) return;
    state.leashStretchPx = lengthPx;
}

/** Drop any deliberate stretch: the Stem is back to its leash (or burrow slack). */
export function releaseNodeLeashStretch(unit: Unit): void {
    const state = peekNodeTreeState(unit);
    if (state) state.leashStretchPx = null;
}

/** The deliberate stretch length, or null when none. */
export function getNodeLeashStretch(unit: Unit): number | null {
    return peekNodeTreeState(unit)?.leashStretchPx ?? null;
}

/** Change an existing tether's leash (px between the two ends). No-op for an untethered unit. */
export function setNodeTetherMaxLength(unit: Unit, lengthPx: number): void {
    const state = peekNodeTreeState(unit);
    if (!state || state.tetherMaxLength === null) return;
    state.tetherMaxLength = lengthPx;
}

export function nodeTreeOptionsOf(unit: Unit): NodeTreeOptions | undefined {
    return getComponentOptions(unit, NODE_TREE_COMPONENT);
}

/** Mark a node as being dismissed (retreat) rather than killed. Call just before killing it. */
export function markNodeDismissed(unit: Unit): void {
    getComponentState(unit, NODE_TREE_COMPONENT).dismissed = true;
}

/** Record which layout slot a node fills (see `NodeTreeState.layoutKey`). */
export function setNodeLayoutKey(unit: Unit, key: string): void {
    getComponentState(unit, NODE_TREE_COMPONENT).layoutKey = key;
}

/** The layout slot a node fills, or null. */
export function getNodeLayoutKey(unit: Unit): string | null {
    return peekNodeTreeState(unit)?.layoutKey ?? null;
}

/**
 * True when the root carries a regrowth component, so a node killed under it will come back. False while the root is
 * retreating (a burrow in progress): the retreat dismisses the tree and grows a new one, so nothing regrows then.
 */
export function rootHasRegrowth(root: Unit): boolean {
    return root.components.has(NODE_REGROWTH_COMPONENT_ID) && !peekPhaseState(root)?.burrow;
}

/** The top of `unit`'s tree: follows parent links until a unit with no living parent. Returns `unit` itself for a root. */
export function findNodeTreeRoot(unit: Unit, getUnit: (id: string) => Unit | undefined): Unit {
    let current = unit;
    const seen = new Set<string>([unit.id]);
    for (;;) {
        const parentId = peekNodeTreeState(current)?.parentId ?? null;
        const parent = parentId !== null ? getUnit(parentId) : undefined;
        if (!parent || seen.has(parent.id)) return current;
        seen.add(parent.id);
        current = parent;
    }
}

export function getNodeParentId(unit: Unit): string | null {
    return peekNodeTreeState(unit)?.parentId ?? null;
}

/** Ids of the living children (a copy). */
export function getNodeChildIds(unit: Unit): string[] {
    return [...(peekNodeTreeState(unit)?.childIds ?? [])];
}

/** True while the unit has a living node child. This is what the `hasLivingChildren` condition reads. */
export function hasLivingChildren(unit: Unit): boolean {
    return (peekNodeTreeState(unit)?.childIds.length ?? 0) > 0;
}

registerFlatReductionCondition(NODE_TREE_HAS_LIVING_CHILDREN, hasLivingChildren);

/** Registered condition id: the unit has no living node child (the inverse of `hasLivingChildren`). */
export const NODE_TREE_NO_LIVING_CHILDREN = 'noLivingChildren';

/** True while the unit has no living node child. This is what the `noLivingChildren` condition reads. */
export function hasNoLivingChildren(unit: Unit): boolean {
    return !hasLivingChildren(unit);
}

registerFlatReductionCondition(NODE_TREE_NO_LIVING_CHILDREN, hasNoLivingChildren);

export interface LinkNodeChildOptions {
    /** Tether the child to the parent with this leash (px between centres). Omit for an untethered link. */
    tetherMaxLength?: number;
}

/**
 * Make `child` a node child of `parent`. To re-parent, `unlinkNodeChild(oldParent, child)` first (units only know
 * ids, so this cannot find the old parent itself).
 */
export function linkNodeChild(parent: Unit, child: Unit, options: LinkNodeChildOptions = {}): void {
    if (parent === child) throw new Error('linkNodeChild: a unit cannot be its own parent');
    const childState = getComponentState(child, NODE_TREE_COMPONENT);
    const parentState = getComponentState(parent, NODE_TREE_COMPONENT);
    childState.parentId = parent.id;
    childState.groundAnchor = null; // a node has one Stem up
    childState.tetherMaxLength = options.tetherMaxLength ?? null;
    if (!parentState.childIds.includes(child.id)) parentState.childIds.push(child.id);
}

/** Remove a child from its parent's living list without a death (re-parenting, tests). */
export function unlinkNodeChild(parent: Unit, child: Unit): void {
    const parentState = peekNodeTreeState(parent);
    if (parentState) parentState.childIds = parentState.childIds.filter((id) => id !== child.id);
    const childState = peekNodeTreeState(child);
    if (childState && childState.parentId === parent.id) {
        childState.parentId = null;
        childState.tetherMaxLength = null;
    }
}

export interface AnchorNodeToGroundOptions {
    /** The leash: px between the anchor and the node's centre. */
    tetherMaxLength: number;
    /** How the Stem breaks when the node dies. Default `'wither'`. */
    stemDeath?: GroundStemDeath;
}

/** Tether a parentless node to a fixed ground point. Throws if the unit already has a parent. */
export function anchorNodeToGround(unit: Unit, at: { x: number; y: number }, options: AnchorNodeToGroundOptions): void {
    const state = getComponentState(unit, NODE_TREE_COMPONENT);
    if (state.parentId !== null) throw new Error(`anchorNodeToGround: ${unit.id} already has a parent`);
    state.groundAnchor = { x: at.x, y: at.y, stemDeath: options.stemDeath ?? 'wither' };
    state.tetherMaxLength = options.tetherMaxLength;
    state.leashSlackPx = null;
    state.leashStretchPx = null;
}

/** The node's ground anchor, or null. */
export function getNodeGroundAnchor(unit: Unit): NodeGroundAnchor | null {
    return peekNodeTreeState(unit)?.groundAnchor ?? null;
}

/**
 * The point a tree hangs from: the top node's ground anchor when grounded, else the top unit's position. The top is
 * found by following LIVING parents (a dead parent's Stem no longer holds anything).
 */
export function nodeTreeTopPoint(unit: Unit, getUnit: (id: string) => Unit | undefined): { x: number; y: number } {
    let node = unit;
    const seen = new Set<string>([unit.id]);
    for (;;) {
        const parentId = peekNodeTreeState(node)?.parentId ?? null;
        const parent = parentId !== null ? getUnit(parentId) : undefined;
        if (!parent?.isAlive() || seen.has(parent.id)) break;
        seen.add(parent.id);
        node = parent;
    }
    const anchor = getNodeGroundAnchor(node);
    return anchor ? { x: anchor.x, y: anchor.y } : { x: node.x, y: node.y };
}
