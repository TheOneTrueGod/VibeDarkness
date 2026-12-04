/**
 * Grounded nodes (`anchorNodeToGround`): a parentless node whose Stem runs from a fixed ground point. Covers the
 * segment, the leash, serialization, how the Stem breaks on death, chains passing no damage on, and hops staying
 * within the anchor's leash.
 */

import { afterEach, describe, expect, it } from 'vitest';
import {
    buildTinyBattleEngine,
    placeTargetDummy,
    spawnTinyPlayerUnit,
    TINY_BATTLE_PLAYER_ID,
} from '../../../testing/harness/buildTinyBattleEngine';
import type { GameEngine } from '../../GameEngine';
import type { Unit } from '../Unit';
import { CELL_SIZE } from '../../../terrain/TerrainGrid';
import { TerrainType } from '../../../terrain/TerrainType';
import { createUnitFromSpawnConfig } from '../index';
import { serializeUnit } from '../unitToJSON';
import { applySerializedUnitState } from '../unitFromJSON';
import {
    anchorNodeToGround,
    getNodeGroundAnchor,
    linkNodeChild,
    nodeTreeTopPoint,
    type GroundStemDeath,
} from './nodeTree';
import { chooseHopPoint, hopKeepsTethers } from './burrowHopHooks';
import { getTetherSegment, listLiveTethers, STEM_WITHER_EFFECT_TYPE, tetherCoveredTiles } from '../../tethers/tether';
import { GARDEN_NODE_HOP } from '../../../card_defs/16_enemy_garden_heart/gardenHeartConstants';

const cell = (n: number): number => n * CELL_SIZE + CELL_SIZE / 2;
const LEASH = 6 * CELL_SIZE;

let engine: GameEngine;
afterEach(() => engine?.destroy());

function setupEngine(): void {
    engine = buildTinyBattleEngine({ gridW: 30, gridH: 24, localPlayerId: TINY_BATTLE_PLAYER_ID, grass: true });
}

/** A grounded node standing 3 tiles below its anchor at (10, 6). */
function groundedNode(stemDeath?: GroundStemDeath): { node: Unit; anchor: { x: number; y: number } } {
    setupEngine();
    const anchor = { x: cell(10), y: cell(6) };
    const node = placeTargetDummy(engine, { x: cell(10), y: cell(9) }, 'knot');
    anchorNodeToGround(node, anchor, { tetherMaxLength: LEASH, ...(stemDeath ? { stemDeath } : {}) });
    return { node, anchor };
}

function kill(unit: Unit): void {
    unit.takeDamage(unit.maxHp * 10, null, engine.eventBus);
}

function witherEffects(): number {
    return engine.effects.filter((e) => e.effectType === STEM_WITHER_EFFECT_TYPE).length;
}

describe('grounded nodes', () => {
    it('has a Stem from the anchor that follows the node', () => {
        const { node, anchor } = groundedNode();
        const seg = getTetherSegment(engine, node)!;
        expect(seg).toMatchObject({ childId: 'knot', parentId: null, ax: anchor.x, ay: anchor.y, bx: node.x, by: node.y });
        expect(seg.maxLength).toBe(LEASH);
        node.x += 20;
        expect(getTetherSegment(engine, node)!.bx).toBe(node.x);
        expect(listLiveTethers(engine)).toHaveLength(1);
        expect(getNodeGroundAnchor(node)).toEqual({ ...anchor, stemDeath: 'wither' });
        expect(nodeTreeTopPoint(node, (id) => engine.getUnit(id))).toEqual(anchor);
    });

    it('cannot ground a node that already has a parent, and linking a grounded node clears its anchor', () => {
        const { node } = groundedNode();
        const other = placeTargetDummy(engine, { x: cell(14), y: cell(9) }, 'other');
        const bud = placeTargetDummy(engine, { x: cell(14), y: cell(12) }, 'bud');
        linkNodeChild(other, bud, { tetherMaxLength: LEASH });
        expect(() => anchorNodeToGround(bud, { x: 0, y: 0 }, { tetherMaxLength: LEASH })).toThrow();
        linkNodeChild(other, node, { tetherMaxLength: LEASH });
        expect(getNodeGroundAnchor(node)).toBeNull();
        expect(getTetherSegment(engine, node)!.parentId).toBe('other');
    });

    it('a node moved past its leash is pulled back to the anchor', () => {
        const { node, anchor } = groundedNode();
        node.x = anchor.x + 12 * CELL_SIZE;
        node.y = anchor.y;
        engine.stepSimulationFixedTicks(1);
        expect(Math.hypot(node.x - anchor.x, node.y - anchor.y)).toBeCloseTo(LEASH, 3);
    });

    it('round-trips: a restored node keeps its anchor and its Stem', () => {
        const { node, anchor } = groundedNode('briar');
        const data = JSON.parse(JSON.stringify(serializeUnit(node, 0))) as Record<string, unknown>;
        const copy = createUnitFromSpawnConfig(
            { id: 'knot2', characterId: node.characterId, name: 'c', hp: 10, x: node.x, y: node.y, teamId: 'enemy', ownerId: 'ai' },
            engine.eventBus,
            engine,
        );
        applySerializedUnitState(copy, data, engine.eventBus, 0);
        expect(getNodeGroundAnchor(copy)).toEqual({ ...anchor, stemDeath: 'briar' });
        const seg = getTetherSegment(engine, copy)!;
        expect(seg.parentId).toBeNull();
        expect(seg.maxLength).toBe(LEASH);
    });

    it('killing a grounded node removes its Stem and withers it (no Briar) by default', () => {
        const { node, anchor } = groundedNode();
        const tiles = tetherCoveredTiles(anchor.x, anchor.y, node.x, node.y);
        kill(node);
        expect(listLiveTethers(engine)).toHaveLength(0);
        expect(witherEffects()).toBe(1);
        for (const t of tiles) expect(engine.terrainManager!.getEffectiveTerrainType(t.col, t.row)).not.toBe(TerrainType.Briar);
    });

    it("with stemDeath 'briar' the Stem lays Briar from the anchor to the node", () => {
        const { node, anchor } = groundedNode('briar');
        const tiles = tetherCoveredTiles(anchor.x, anchor.y, node.x, node.y);
        expect(tiles.length).toBeGreaterThan(2);
        kill(node);
        expect(listLiveTethers(engine)).toHaveLength(0);
        expect(witherEffects()).toBe(0);
        for (const t of tiles) expect(engine.terrainManager!.getEffectiveTerrainType(t.col, t.row)).toBe(TerrainType.Briar);
    });

    describe('a chain Bud -> Knot -> ground', () => {
        function chain(): { knot: Unit; bud: Unit; bystanders: Unit[] } {
            const { node: knot } = groundedNode();
            const bud = placeTargetDummy(engine, { x: cell(10), y: cell(12) }, 'bud');
            linkNodeChild(knot, bud, { tetherMaxLength: LEASH });
            const bystanders = [
                placeTargetDummy(engine, { x: cell(20), y: cell(10) }, 'bystander'),
                spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, x: cell(24), y: cell(18), abilities: [] }),
            ];
            return { knot, bud, bystanders };
        }

        function hpOf(units: Unit[]): number[] {
            return units.map((u) => u.hp);
        }

        it('hitting and killing the Bud and the Knot changes no other unit\'s HP', () => {
            const { knot, bud, bystanders } = chain();
            const before = hpOf(bystanders);
            const knotHp = knot.hp;
            bud.takeDamage(5, null, engine.eventBus);
            kill(bud);
            expect(knot.hp).toBe(knotHp);
            knot.takeDamage(5, null, engine.eventBus);
            kill(knot);
            expect(hpOf(bystanders)).toEqual(before);
            expect(listLiveTethers(engine)).toHaveLength(0);
        });

        it("the Bud's Stem withers with the tree's stemDeath", () => {
            const { bud } = chain();
            kill(bud);
            expect(witherEffects()).toBe(1);
            expect(listLiveTethers(engine)).toHaveLength(1); // the Knot's own Stem to the ground
        });

        it('killing the Knot leaves the Bud alive with no Stem, and its later death lays nothing', () => {
            const { knot, bud } = chain();
            const budHp = bud.hp;
            kill(knot);
            expect(bud.isAlive()).toBe(true);
            expect(bud.hp).toBe(budHp);
            expect(getTetherSegment(engine, bud)).toBeUndefined();
            expect(listLiveTethers(engine)).toHaveLength(0);
            const effects = witherEffects();
            kill(bud);
            expect(witherEffects()).toBe(effects);
        });
    });

    it('a hop target stays within the anchor\'s leash', () => {
        const { node, anchor } = groundedNode();
        spawnTinyPlayerUnit(engine, { playerId: TINY_BATTLE_PLAYER_ID, x: cell(10), y: cell(20), abilities: [] });
        // Near the edge of its leash, so many hop candidates would overshoot it.
        node.y = anchor.y + 5 * CELL_SIZE;
        expect(hopKeepsTethers(node, anchor.x, anchor.y + 7 * CELL_SIZE, engine)).toBe(false);
        expect(hopKeepsTethers(node, anchor.x, anchor.y + 2 * CELL_SIZE, engine)).toBe(true);
        const rng = (min: number, max: number): number => engine.generateRandomInteger(min, max);
        for (let i = 0; i < 8; i++) {
            const p = chooseHopPoint(node, GARDEN_NODE_HOP, engine, rng);
            expect(p).not.toBeNull();
            expect(Math.hypot(p!.x - anchor.x, p!.y - anchor.y)).toBeLessThanOrEqual(LEASH);
        }
    });
});
