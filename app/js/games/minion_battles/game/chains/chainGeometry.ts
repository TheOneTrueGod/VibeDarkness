/**
 * Where the chains are right now (`chainBind` component): pure lookups and geometry shared by the simulation, the AI,
 * previews and the renderer. Nothing here changes state.
 */

import { cellsAlongSegment } from '../../abilities/tileAreaHelpers';
import { CELL_SIZE } from '../../terrain/TerrainGrid';
import { TERRAIN_PROPERTIES, type TerrainType } from '../../terrain/TerrainType';
import { clampToLeash, type TetherUnitLookup } from '../tethers/tether';
import { chainOn, type ChainBind } from '../units/components/chainBind';
import type { Unit } from '../units/Unit';

/** A chain with both ends in the world. `a` is the anchor's end, `b` the chained unit's. */
export interface LiveChain {
    unitId: string;
    bind: ChainBind;
    ax: number;
    ay: number;
    bx: number;
    by: number;
    /** 0 = lying in a heap, 1 = pulled straight. */
    stretch: number;
}

type UnitLookup = Pick<TetherUnitLookup, 'getUnit'>;

/** The chain on `unit`, or null when it has none or its anchor is gone. */
export function liveChainOn(lookup: UnitLookup, unit: Unit): LiveChain | null {
    const bind = chainOn(unit);
    if (!bind || !unit.active || !unit.isAlive()) return null;
    const anchor = lookup.getUnit(bind.anchorUnitId);
    if (!anchor || !anchor.active || !anchor.isAlive()) return null;
    return {
        unitId: unit.id,
        bind,
        ax: anchor.x,
        ay: anchor.y,
        bx: unit.x,
        by: unit.y,
        stretch: bind.lengthPx > 0 ? Math.min(1, Math.hypot(unit.x - anchor.x, unit.y - anchor.y) / bind.lengthPx) : 1,
    };
}

/** Every chain in the battle, in unit order. */
export function listLiveChains(lookup: TetherUnitLookup): LiveChain[] {
    const out: LiveChain[] = [];
    for (const unit of lookup.units) {
        const chain = liveChainOn(lookup, unit);
        if (chain) out.push(chain);
    }
    return out;
}

/** (x, y), or the nearest spot to it the unit's chain lets it reach. Unchanged for a unit without a chain. */
export function clampToChain(lookup: UnitLookup, unit: Unit, x: number, y: number): { x: number; y: number } {
    const chain = liveChainOn(lookup, unit);
    return chain ? clampToLeash(chain.ax, chain.ay, x, y, chain.bind.lengthPx) : { x, y };
}

/**
 * Where a walk to (x, y) would end, for planning a move and showing it: like `clampToChain`, but a chain that is being
 * paid out counts at the length it is going to have.
 */
export function clampWalkToChain(lookup: UnitLookup, unit: Unit, x: number, y: number): { x: number; y: number } {
    const chain = liveChainOn(lookup, unit);
    if (!chain) return { x, y };
    const { lengthPx, change } = chain.bind;
    return clampToLeash(chain.ax, chain.ay, x, y, Math.max(lengthPx, change?.toPx ?? 0));
}

/**
 * One walking step to (x, y), cut so that it never leads farther out than the end of the chain. A unit that is already
 * past the end (something solid keeps the chain from pulling it in) can go round or back, but not farther out.
 */
export function holdStepOnChain(lookup: UnitLookup, unit: Unit, x: number, y: number): { x: number; y: number } {
    const chain = liveChainOn(lookup, unit);
    if (!chain) return { x, y };
    const out = Math.hypot(unit.x - chain.ax, unit.y - chain.ay);
    return clampToLeash(chain.ax, chain.ay, x, y, Math.max(chain.bind.lengthPx, out));
}

/** The chain cuts a walking step to (x, y) short (`holdStepOnChain`), and it is not getting any longer. */
export function isStepHeldByChain(lookup: UnitLookup, unit: Unit, x: number, y: number): boolean {
    const chain = liveChainOn(lookup, unit);
    if (!chain) return false;
    const { lengthPx, change } = chain.bind;
    if (change && change.toPx > lengthPx) return false;
    const held = holdStepOnChain(lookup, unit, x, y);
    return held.x !== x || held.y !== y;
}

export interface ChainCrossing {
    chain: LiveChain;
    /** Where the path meets the chain. */
    x: number;
    y: number;
}

/**
 * The first tight chain across the path from `from` to `to`: stretched at least `minStretch`, and met no closer than
 * `anchorGapPx` to the anchor and `unitGapPx` to the chained unit (so it is the chain in the way, not a body).
 */
export function findChainAcross(
    lookup: TetherUnitLookup,
    from: { x: number; y: number },
    to: { x: number; y: number },
    options: { minStretch: number; anchorGapPx: number; unitGapPx: number },
): ChainCrossing | null {
    let best: (ChainCrossing & { t: number }) | null = null;
    for (const chain of listLiveChains(lookup)) {
        if (chain.stretch < options.minStretch) continue;
        const hit = segmentMeeting(from.x, from.y, to.x, to.y, chain.ax, chain.ay, chain.bx, chain.by);
        if (!hit) continue;
        if (Math.hypot(hit.x - chain.ax, hit.y - chain.ay) < options.anchorGapPx) continue;
        if (Math.hypot(hit.x - chain.bx, hit.y - chain.by) < options.unitGapPx) continue;
        if (!best || hit.t < best.t) best = { chain, x: hit.x, y: hit.y, t: hit.t };
    }
    return best && { chain: best.chain, x: best.x, y: best.y };
}

/** Where segment p meets segment q, with how far along p (0-1). Null when they do not. */
function segmentMeeting(
    p0x: number, p0y: number, p1x: number, p1y: number,
    q0x: number, q0y: number, q1x: number, q1y: number,
): { x: number; y: number; t: number } | null {
    const px = p1x - p0x;
    const py = p1y - p0y;
    const qx = q1x - q0x;
    const qy = q1y - q0y;
    const cross = px * qy - py * qx;
    if (Math.abs(cross) < 1e-9) return null;
    const t = ((q0x - p0x) * qy - (q0y - p0y) * qx) / cross;
    const u = ((q0x - p0x) * py - (q0y - p0y) * px) / cross;
    if (t < 0 || t > 1 || u < 0 || u > 1) return null;
    return { x: p0x + px * t, y: p0y + py * t, t };
}

interface TerrainLookup {
    getEffectiveTerrainType(col: number, row: number): TerrainType;
}

/**
 * The centre of the first solid tile the chain is hung up on (a post or wall between the anchor and the unit), or
 * null when it runs clear. A caught chain cannot pull its unit.
 */
export function chainCaughtOn(chain: LiveChain, terrain: TerrainLookup | null | undefined): { x: number; y: number } | null {
    if (!terrain) return null;
    for (const { col, row } of cellsAlongSegment({ x: chain.ax, y: chain.ay }, { x: chain.bx, y: chain.by })) {
        if (TERRAIN_PROPERTIES[terrain.getEffectiveTerrainType(col, row)]?.blocksProjectiles) {
            return { x: (col + 0.5) * CELL_SIZE, y: (row + 0.5) * CELL_SIZE };
        }
    }
    return null;
}
